// SPDX-License-Identifier: AGPL-3.0-or-later

//! Command-level tests (step 42, backlog 6a/6b "Command-level tests"): the commands are invoked
//! through Tauri's IPC on the mock runtime, so argument names, the blocking hand-off and the
//! `{ code, message }` error shape are checked as the UI sees them. The core functions behind
//! them have their own tests; these check the shell. Commands that take the real `AppHandle`
//! (`print_pdf`, opening files) stay with the manual checklist.

use std::sync::Arc;

use maatwerk_core::paths::RelPath;
use maatwerk_core::storage::Expect;
use serde_json::{Value, json};
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder, mock_context};
use tauri::webview::InvokeRequest;
use tauri::{App, WebviewWindow, WebviewWindowBuilder};
use tempfile::TempDir;

use crate::state::{Core, CoreSlot};

struct Rig {
    _tmp: TempDir,
    _app: App<MockRuntime>,
    webview: WebviewWindow<MockRuntime>,
    core: Arc<Core>,
}

impl Rig {
    /// A new (encrypted) data folder whose school has a gastaccount for nat.
    fn new() -> Rig {
        let tmp = tempfile::tempdir().unwrap();
        let core = Core::open(
            tmp.path().join("data"),
            tmp.path().join("session.json"),
            tmp.path().join("output"),
            tmp.path().join("backups"),
            |_| {},
        );
        let slot = Arc::new(CoreSlot::default());
        let core = slot.set(core);
        let school = json!({ "naam": "S", "secties": { "nat": { "gast": true } } });
        core.storage()
            .unwrap()
            .write_json(
                &RelPath::parse("school.json").unwrap(),
                &school,
                Expect::Any,
            )
            .unwrap();
        let app = mock_builder()
            .manage(slot)
            .invoke_handler(tauri::generate_handler![
                crate::commands::read_json,
                crate::commands::write_json,
                crate::auth::login_gast,
                crate::opdrachten::create_opdracht_folder,
                crate::opdrachten::save_opdracht_image,
                crate::opdrachten::list_opdracht_images,
                crate::render::render_assignment_svg,
                crate::commands::read_all_json,
                crate::commands::read_text_file,
                crate::berichten::berichten_post,
                crate::berichten::berichten_thread,
                crate::berichten::berichten_threads,
                crate::berichten::berichten_mark_read,
            ])
            .build(mock_context(tauri::test::noop_assets()))
            .unwrap();
        let webview = WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        Rig {
            _tmp: tmp,
            _app: app,
            webview,
            core,
        }
    }

    /// The command's answer, or its error as the UI gets it (`{ code, message }`).
    fn invoke(&self, cmd: &str, args: Value) -> Result<Value, Value> {
        get_ipc_response(
            &self.webview,
            InvokeRequest {
                cmd: cmd.into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: APP_ORIGIN.parse().unwrap(),
                body: InvokeBody::Json(args),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        )
        .map(|body| body.deserialize::<Value>().unwrap())
    }

    /// Logs in a teacher of `vak` (step 50: opdracht files need a session of their vak).
    fn login_teacher(&self, vak: &str) {
        let storage = self.core.storage().unwrap();
        let id = format!("gebr-{vak}");
        storage
            .write_json(
                &RelPath::parse(&format!("gebruikers/{id}.json")).unwrap(),
                &json!({ "id": id, "actief": true, "vakken": [vak] }),
                Expect::Any,
            )
            .unwrap();
        self.core
            .auth
            .set_first_pin_as(
                storage,
                &id,
                maatwerk_core::rights::Role::Docent(Some(vak.to_owned())),
                "12345",
                std::time::SystemTime::now(),
            )
            .unwrap();
    }

    fn error_code(&self, cmd: &str, args: Value) -> String {
        let err = self.invoke(cmd, args).expect_err("refused");
        err["code"].as_str().unwrap_or_default().to_owned()
    }
}

/// The app's own origin. Any other counts as remote, and the ACL refuses app commands to it
/// ("not allowed. Plugin not found", CI step 42a on macOS and Linux).
const APP_ORIGIN: &str = if cfg!(windows) {
    "http://tauri.localhost"
} else {
    "tauri://localhost"
};

const OPDRACHT: &str = "opdracht_1756713600200";
/// A 1×1 PNG.
const PNG: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

#[test]
fn a_write_and_read_back_go_through_the_ipc_names() {
    let rig = Rig::new();
    rig.login_teacher("nat");
    let hash = rig
        .invoke(
            "write_json",
            json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat" }, "cas": true,
                    "expectedHash": null }),
        )
        .unwrap();
    assert!(hash.as_str().is_some_and(|h| !h.is_empty()), "{hash}");
    let back = rig
        .invoke("read_json", json!({ "relPath": "2025-2026/exams/t.json" }))
        .unwrap();
    assert_eq!(back["id"], "t");
}

/// Paths from the UI (CLAUDE.md): `..`, absolute and drive paths are refused before the core
/// touches a file.
#[test]
fn paths_out_of_the_data_folder_are_refused() {
    let rig = Rig::new();
    for path in [
        "../x.json",
        "/etc/passwd",
        "C:/Windows/win.ini",
        "a/../../x.json",
    ] {
        assert_eq!(
            rig.error_code("read_json", json!({ "relPath": path })),
            "invalid_path",
            "{path}"
        );
        assert_eq!(
            rig.error_code(
                "write_json",
                json!({ "relPath": path, "data": {}, "cas": true, "expectedHash": null }),
            ),
            "invalid_path",
            "{path}"
        );
    }
}

/// Steps 35-36 (decision 81): a gast reads, and every write through a command is refused.
#[test]
fn a_gast_reads_but_writes_nothing() {
    let rig = Rig::new();
    rig.login_teacher("nat");
    rig.invoke(
        "write_json",
        json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat" }, "cas": true,
                "expectedHash": null }),
    )
    .unwrap();
    rig.invoke("create_opdracht_folder", json!({ "opdrachtId": OPDRACHT }))
        .unwrap();
    rig.invoke("login_gast", json!({ "vak": "nat" })).unwrap();

    let read = rig
        .invoke("read_json", json!({ "relPath": "2025-2026/exams/t.json" }))
        .unwrap();
    assert_eq!(read["id"], "t");
    let refused = rig
        .invoke(
            "write_json",
            json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "x" }, "cas": true,
                    "expectedHash": null }),
        )
        .expect_err("a gast writes nothing");
    assert_eq!(refused["code"], "read_only", "{refused}");
    assert_eq!(refused["details"]["found"], "gast", "{refused}");
    let image = rig
        .invoke(
            "save_opdracht_image",
            json!({ "opdrachtId": OPDRACHT, "name": "a", "ext": "png", "base64": PNG,
                    "overwrite": false }),
        )
        .expect_err("a gast saves no image");
    assert_eq!(image["code"], "read_only", "{image}");
    // Nothing changed on disk.
    let stored = rig
        .core
        .storage()
        .unwrap()
        .read_json(&RelPath::parse("2025-2026/exams/t.json").unwrap())
        .unwrap()
        .unwrap();
    assert_eq!(stored["id"], "t");
}

#[test]
fn an_image_is_stored_under_a_clean_name_and_other_types_are_refused() {
    let rig = Rig::new();
    rig.login_teacher("nat");
    rig.invoke("create_opdracht_folder", json!({ "opdrachtId": OPDRACHT }))
        .unwrap();
    let stored = rig
        .invoke(
            "save_opdracht_image",
            json!({ "opdrachtId": OPDRACHT, "name": "Figuur 1!", "ext": "png", "base64": PNG,
                    "overwrite": false }),
        )
        .unwrap();
    let listed = rig
        .invoke("list_opdracht_images", json!({ "opdrachtId": OPDRACHT }))
        .unwrap();
    assert_eq!(stored["status"], "saved", "{stored}");
    assert_eq!(stored["file"], "images/Figuur-1.png", "{stored}");
    assert_eq!(listed.as_array().map(Vec::len), Some(1), "{listed}");
    // Another type is not saved; the teacher gets the Dutch reason (not an error).
    let exe = rig
        .invoke(
            "save_opdracht_image",
            json!({ "opdrachtId": OPDRACHT, "name": "x", "ext": "exe", "base64": PNG,
                    "overwrite": false }),
        )
        .unwrap();
    assert_eq!(exe["status"], "rejected", "{exe}");
    assert_eq!(exe["message"], "Bestandstype .exe wordt niet ondersteund.");
    // The same name again asks first.
    let again = rig
        .invoke(
            "save_opdracht_image",
            json!({ "opdrachtId": OPDRACHT, "name": "figuur 1", "ext": "png", "base64": PNG,
                    "overwrite": false }),
        )
        .unwrap();
    assert_eq!(again["status"], "exists", "{again}");
    assert_eq!(
        rig.error_code(
            "save_opdracht_image",
            json!({ "opdrachtId": "../x", "name": "x", "ext": "png", "base64": PNG,
                    "overwrite": false }),
        ),
        "invalid_argument"
    );
}

#[test]
fn the_preview_renders_pages_and_a_typst_error_comes_back_as_one() {
    let rig = Rig::new();
    rig.invoke("create_opdracht_folder", json!({ "opdrachtId": OPDRACHT }))
        .unwrap();
    let svg = rig
        .invoke(
            "render_assignment_svg",
            json!({ "opdrachtId": OPDRACHT, "title": "Remweg", "previewContent": null }),
        )
        .unwrap();
    let pages = svg["pages"].as_array().expect("pages");
    assert!(!pages.is_empty(), "{svg}");
    assert!(
        pages[0].as_str().is_some_and(|p| p.contains("<svg")),
        "{svg}"
    );
    let escape = format!(
        "{}\n#read(\"../../school.json\")",
        maatwerk_core::assets::BASE_ASSIGNMENT_TYP
    );
    let err = rig
        .invoke(
            "render_assignment_svg",
            json!({ "opdrachtId": OPDRACHT, "title": "Remweg", "previewContent": escape }),
        )
        .expect_err("the sandbox refuses");
    assert_eq!(err["code"], "typst", "{err}");
    assert!(
        err["message"]
            .as_str()
            .is_some_and(|m| m.contains("would escape the project root")),
        "{err}"
    );
}

/// Step 48 (decision 100): `berichten/` is read and written only through the berichten
/// commands; the generic ones refuse it. A teacher of the vak posts and reads an opdracht thread.
#[test]
fn berichten_go_only_through_their_own_commands() {
    let rig = Rig::new();
    let storage = rig.core.storage().unwrap();
    let put = |rel: &str, v: Value| {
        storage
            .write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    put(
        "gebruikers/gebr-a.json",
        json!({ "id": "gebr-a", "actief": true, "vakken": ["nat"] }),
    );
    put(
        &format!("opdrachten/{OPDRACHT}/opdracht.json"),
        json!({ "id": OPDRACHT, "naam": "Eenheden", "vakken": ["nat"] }),
    );
    rig.core
        .auth
        .set_first_pin(storage, "gebr-a", "1234", std::time::SystemTime::now())
        .unwrap();
    let thread = format!("opdracht_{OPDRACHT}");
    let posted = rig
        .invoke(
            "berichten_post",
            json!({ "thread": thread, "input": { "text": "Opgave 2 klopt niet" } }),
        )
        .unwrap();
    assert_eq!(posted["author"], "gebr-a", "{posted}");
    let view = rig
        .invoke("berichten_thread", json!({ "thread": thread }))
        .unwrap();
    assert_eq!(view["messages"][0]["text"], "Opgave 2 klopt niet", "{view}");
    assert_eq!(view["title"], "Eenheden");
    let list = rig.invoke("berichten_threads", json!({})).unwrap();
    assert_eq!(list[0]["thread"], thread.as_str(), "{list}");
    rig.invoke("berichten_mark_read", json!({ "thread": thread }))
        .unwrap();

    let file = format!("berichten/{thread}/{}.json", posted["id"].as_str().unwrap());
    for (cmd, args) in [
        ("read_json", json!({ "relPath": file })),
        ("read_text_file", json!({ "relPath": file })),
        (
            "read_all_json",
            json!({ "dirRelPath": format!("Berichten/{thread}") }),
        ),
    ] {
        assert_eq!(rig.error_code(cmd, args), "forbidden", "{cmd}");
    }
    assert_eq!(
        rig.error_code(
            "write_json",
            json!({ "relPath": file, "data": {}, "cas": true, "expectedHash": null }),
        ),
        "forbidden"
    );
    assert_eq!(
        rig.error_code("berichten_thread", json!({ "thread": "../x" })),
        "invalid_argument"
    );
}

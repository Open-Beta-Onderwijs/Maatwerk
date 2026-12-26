// SPDX-License-Identifier: AGPL-3.0-or-later

//! Command-level tests (step 42, backlog 6a/6b "Command-level tests"): the commands are invoked
//! through Tauri's IPC on the mock runtime, so argument names, the blocking hand-off and the
//! `{ code, message }` error shape are checked as the UI sees them. The core functions behind
//! them have their own tests; these check the shell. Commands that take the real `AppHandle`
//! (`print_pdf`, opening files) stay with the manual checklist.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use maatwerk_core::paths::RelPath;
use maatwerk_core::storage::Expect;
use serde_json::{Value, json};
use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{INVOKE_KEY, MockRuntime, get_ipc_response, mock_builder, mock_context};
use tauri::utils::config::AppDirectoriesOverride;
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
            true,
            &crate::migration::Migration::default(),
            |_| {},
        );
        let slot = Arc::new(CoreSlot::default());
        let core = slot.set(core);
        // The seeded school with its vakken (the locks keep them, M3 decision 70).
        let rel = RelPath::parse("school.json").unwrap();
        let storage = core.storage().unwrap();
        let mut school = storage.read_json(&rel).unwrap().unwrap();
        school["naam"] = json!("S");
        school["secties"]["nat"]["gast"] = json!(true);
        storage.write_json(&rel, &school, Expect::Any).unwrap();
        // The app's own folders (the AI data) in the test's folder, never this PC's.
        let mut context = mock_context(tauri::test::noop_assets());
        context.config_mut().app.app_directories_override =
            Some(AppDirectoriesOverride::Root(tmp.path().join("local")));
        let app = mock_builder()
            .manage(slot)
            .manage(crate::editor::Editors::default())
            .manage(Arc::new(crate::ai::AiState::without_clis()))
            .invoke_handler(tauri::generate_handler![
                crate::commands::read_json,
                crate::commands::write_json,
                crate::auth::login_gast,
                crate::auth::create_admin,
                crate::auth::change_temporary_pin,
                crate::auth::logout,
                crate::opdrachten::create_opdracht_folder,
                crate::opdrachten::save_opdracht_image,
                crate::opdrachten::list_opdracht_images,
                crate::render::render_assignment_svg,
                crate::commands::read_all_json,
                crate::commands::read_opdrachten,
                crate::commands::read_text_file_versioned,
                crate::commands::read_json_versioned,
                crate::commands::read_photo_as_data_url,
                crate::commands::save_photo,
                crate::commands::delete_file,
                crate::berichten::berichten_post,
                crate::berichten::berichten_thread,
                crate::berichten::berichten_threads,
                crate::berichten::berichten_mark_read,
                crate::commands::ensure_year,
                crate::data::vak_numbers,
                crate::data::observatie_usage,
                crate::data::school_usage,
                crate::eindtermen::eindtermen_catalogus,
                crate::eindtermen::eindtermen_lijst,
                crate::eindtermen::leerlijn_lijst,
                crate::eindtermen::eindtermen_gebruik,
                crate::eindtermen::onderwerp_plekken,
                crate::eindtermen::eindtermen_wijzig,
                crate::eindtermen::onderwerp_namen,
                crate::data::exam_has_data,
                crate::data::students_with_data,
                crate::data::validate_data_folder,
                crate::data::accept_stamp,
                crate::auth::list_snapshots,
                crate::migration::migration_report,
                crate::auth::snapshot_for_file,
                crate::auth::rapporten_usage,
                crate::render::open_data_folder,
                crate::render::open_path,
                crate::render::print_pdf,
                crate::render::render_rapport_pdf,
                crate::render::render_po_rapport_pdf,
                crate::render::render_rubric_pdf,
                crate::render::render_rubric_svg,
                crate::ai::ai_detect,
                crate::ai::ai_school_allows,
                crate::ai::ai_save_settings,
                crate::ai::ai_conversations,
                crate::ai::ai_conversation,
                crate::ai::ai_new_conversation,
                crate::ai::ai_context,
                crate::ai::ai_save_context,
                crate::ai::ai_proposal,
                crate::ai::ai_apply,
                crate::ai::ai_proposal_image,
            ])
            .build(context)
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

    /// Logs the teacher of `vak` in again (after a logout; the PIN is set).
    fn login_teacher_again(&self, vak: &str) {
        let check = self
            .core
            .auth
            .verify_pin_as(
                self.core.storage().unwrap(),
                &format!("gebr-{vak}"),
                maatwerk_core::rights::Role::Docent(Some(vak.to_owned())),
                "12345",
                std::time::Instant::now(),
            )
            .unwrap();
        assert_eq!(check, maatwerk_core::auth::Check::Ok);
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
            json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat", "vakken": ["1023"] }, "cas": true,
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
        json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat", "vakken": ["1023"] }, "cas": true,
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
    rig.login_teacher("nat");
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
        .set_first_pin(storage, "gebr-a", "12345", std::time::SystemTime::now())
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
        ("read_text_file_versioned", json!({ "relPath": file })),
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

/// Step 55a.3 (security review M1, M2): the login screen reads only what it needs, user records
/// never carry the PIN fields, and nothing is written before a login.
#[test]
fn security_m2_reads_follow_the_rights_and_hide_the_pin_fields() {
    let rig = Rig::new();
    rig.login_teacher("nat");
    rig.invoke(
        "write_json",
        json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat", "vakken": ["1023"] },
                "cas": true, "expectedHash": null }),
    )
    .unwrap();
    rig.core.auth.logout();

    // Before a login: the user list without PIN fields, no exam, no writes.
    let users = rig
        .invoke("read_all_json", json!({ "dirRelPath": "gebruikers" }))
        .unwrap();
    let teacher = users
        .as_array()
        .unwrap()
        .iter()
        .find(|u| u["id"] == "gebr-nat")
        .unwrap();
    assert_eq!(teacher["hasPin"], true, "{users}");
    assert!(
        users
            .as_array()
            .unwrap()
            .iter()
            .all(|u| u.get("pinHash").is_none() && u.get("recoveryCodeHashes").is_none()),
        "{users}"
    );
    let one = rig
        .invoke(
            "read_json",
            json!({ "relPath": "gebruikers/gebr-nat.json" }),
        )
        .unwrap();
    assert!(
        one.get("pinHash").is_none() && one["hasPin"] == true,
        "{one}"
    );
    assert_eq!(
        rig.error_code("read_json", json!({ "relPath": "2025-2026/exams/t.json" })),
        "forbidden"
    );
    let exams = rig
        .invoke("read_all_json", json!({ "dirRelPath": "2025-2026/exams" }))
        .unwrap();
    assert_eq!(exams, json!([]));
    assert_eq!(
        rig.error_code(
            "write_json",
            json!({ "relPath": "school.json", "data": {}, "cas": true, "expectedHash": null }),
        ),
        "forbidden"
    );
    assert_eq!(
        rig.error_code("delete_file", json!({ "relPath": "sleutels.json" })),
        "forbidden"
    );
    // The text and photo commands no longer read any file.
    for (cmd, path) in [
        ("read_text_file_versioned", "gebruikers/gebr-nat.json"),
        ("read_photo_as_data_url", "gebruikers/gebr-nat.json"),
    ] {
        assert_ne!(
            rig.error_code(cmd, json!({ "relPath": path })),
            "",
            "{cmd} {path}"
        );
    }

    // A teacher's own record comes back without PIN fields and keeps them on disk.
    rig.login_teacher_again("nat");
    let read = rig
        .invoke(
            "read_json_versioned",
            json!({ "relPath": "gebruikers/gebr-nat.json" }),
        )
        .unwrap();
    assert!(read["data"].get("pinHash").is_none(), "{read}");
    let mut data = read["data"].clone();
    data["preferences"] = json!({ "theme": "dark" });
    rig.invoke(
        "write_json",
        json!({ "relPath": "gebruikers/gebr-nat.json", "data": data, "cas": true,
                "expectedHash": read["hash"] }),
    )
    .unwrap();
    let stored = rig
        .core
        .storage()
        .unwrap()
        .read_json(&RelPath::parse("gebruikers/gebr-nat.json").unwrap())
        .unwrap()
        .unwrap();
    assert!(
        stored["pinHash"]
            .as_str()
            .is_some_and(|h| h.starts_with("$argon2id$"))
    );
    assert!(stored.get("hasPin").is_none(), "{stored}");
    assert_eq!(stored["preferences"]["theme"], "dark");
    // Only the own photo.
    assert_eq!(
        rig.error_code(
            "save_photo",
            json!({ "relPath": "afbeeldingen/school-logo.png", "base64Data": PNG }),
        ),
        "forbidden"
    );
    rig.invoke(
        "save_photo",
        json!({ "relPath": "afbeeldingen/gebr-nat.png", "base64Data": PNG }),
    )
    .unwrap();
}

/// Step 55a.3: a gast previews only its own vak's opdrachten; a teacher previews every vak's
/// (decision 136) but changes none of another vak.
#[test]
fn opdracht_reads_follow_the_vak_of_a_gast() {
    let rig = Rig::new();
    let storage = rig.core.storage().unwrap();
    storage
        .write_json(
            &RelPath::parse(&format!("opdrachten/{OPDRACHT}/opdracht.json")).unwrap(),
            &json!({ "id": OPDRACHT, "naam": "Cellen", "vakken": ["bio"] }),
            Expect::Any,
        )
        .unwrap();
    maatwerk_core::typst_svc::create_opdracht_folder(storage, OPDRACHT).unwrap();
    let preview = json!({ "opdrachtId": OPDRACHT, "title": "Cellen", "previewContent": null });
    rig.login_teacher("nat");
    rig.invoke("render_assignment_svg", preview.clone())
        .unwrap();
    assert_eq!(
        rig.error_code(
            "save_opdracht_image",
            json!({ "opdrachtId": OPDRACHT, "name": "a", "ext": "png", "base64": PNG,
                    "overwrite": false }),
        ),
        "forbidden"
    );
    rig.invoke("login_gast", json!({ "vak": "nat" })).unwrap();
    assert_eq!(
        rig.error_code("render_assignment_svg", preview),
        "forbidden"
    );
    assert_eq!(
        rig.error_code("list_opdracht_images", json!({ "opdrachtId": OPDRACHT })),
        "forbidden"
    );
    let all = rig.invoke("read_opdrachten", json!({})).unwrap();
    assert_eq!(all, json!([]), "{all}");
}

/// Step 55b.1 item 28: a gast reads one `opdracht.json` by the rule of the folder read, judged as
/// an exam is: its own vak's yes, another vak's no, a missing file is `null`, a damaged one says
/// what is wrong with it.
#[test]
fn a_gast_reads_one_opdracht_json_of_its_own_vak() {
    let rig = Rig::new();
    let storage = rig.core.storage().unwrap();
    let rel = |id: &str| RelPath::parse(&format!("opdrachten/{id}/opdracht.json")).unwrap();
    for (id, vak) in [("op-nat", "nat"), ("op-bio", "bio"), ("op-stuk", "nat")] {
        let o = json!({ "id": id, "naam": "Kracht", "vakken": [vak] });
        storage.write_json(&rel(id), &o, Expect::Any).unwrap();
    }
    let physical = storage.codec().physical(&rel("op-stuk")).unwrap();
    let damaged = storage
        .codec()
        .seal(&rel("op-stuk"), b"{\"vakken\":")
        .unwrap();
    std::fs::write(storage.data_dir().resolve(&physical).unwrap(), damaged).unwrap();
    rig.invoke("login_gast", json!({ "vak": "nat" })).unwrap();
    for cmd in ["read_json", "read_json_versioned"] {
        let args = |id: &str| json!({ "relPath": rel(id).as_str() });
        let own = rig.invoke(cmd, args("op-nat")).unwrap();
        let own = own.get("data").unwrap_or(&own);
        assert_eq!(own["id"], "op-nat", "{cmd} {own}");
        assert_eq!(rig.error_code(cmd, args("op-bio")), "forbidden", "{cmd}");
        assert_eq!(rig.invoke(cmd, args("op-weg")).unwrap(), Value::Null);
        assert_eq!(rig.error_code(cmd, args("op-stuk")), "corrupt_json");
    }
}

/// Review 1.0 m9: picked files belong to the session; a logout and a login forget them.
#[test]
fn a_logout_and_a_login_forget_the_picked_files() {
    let rig = Rig::new();
    rig.login_teacher("nat");
    let picked = rig.core.picked();
    let token = picked.add("C:/elders/foto.png".into());
    rig.invoke("logout", json!({})).unwrap();
    assert_eq!(picked.get(&token), None, "the logout forgets the pick");

    let token = picked.add("C:/elders/foto.png".into());
    rig.invoke("login_gast", json!({ "vak": "nat" })).unwrap();
    assert_eq!(
        picked.get(&token),
        None,
        "a login forgets the pick of the session before"
    );
}

/// M2.1: an admin adds a second admin with a temporary PIN; that PIN logs nobody in until the
/// new admin chose their own, which brings recovery codes. A teacher may not add an admin.
#[test]
fn m2_1_a_second_admin_starts_with_a_temporary_pin() {
    let rig = Rig::new();
    let storage = rig.core.storage().unwrap();
    let now = std::time::SystemTime::now();
    storage
        .write_json(
            &RelPath::parse("gebruikers/admin.json").unwrap(),
            &json!({ "id": "admin", "actief": true, "isAdmin": true, "vakken": [] }),
            Expect::Any,
        )
        .unwrap();
    rig.core
        .auth
        .set_first_pin_as(
            storage,
            "admin",
            maatwerk_core::rights::Role::Beheer,
            "12345",
            now,
        )
        .unwrap();
    let new_admin = json!({
        "admin": {
            "voornaam": " Bea ",
            "tussenvoegsel": "",
            "achternaam": "Beheer",
            "afkorting": "BB",
            "kleur": "#336699"
        },
        "temporaryPin": "24680"
    });
    let created = rig.invoke("create_admin", new_admin.clone()).unwrap();
    let id = created["id"].as_str().unwrap().to_owned();
    assert_eq!(created["voornaam"], "Bea", "{created}");
    assert_eq!(created["isAdmin"], true);
    assert_eq!(created["hasTemporaryPin"], true);
    for field in ["pinHash", "pinTemporary", "recoveryCodeHashes"] {
        assert!(created.get(field).is_none(), "{field} leaked: {created}");
    }

    let change = |temporary: &str, new_pin: &str| {
        rig.invoke(
            "change_temporary_pin",
            json!({ "userId": id, "temporaryPin": temporary, "newPin": new_pin, "role": null }),
        )
    };
    assert_eq!(change("99999", "13579").unwrap()["outcome"], "wrong");
    assert_eq!(
        rig.error_code(
            "change_temporary_pin",
            json!({
                "userId": id, "temporaryPin": "24680", "newPin": "24680", "role": null
            })
        ),
        "invalid_argument"
    );
    let done = change("24680", "13579").unwrap();
    assert_eq!(done["outcome"], "ok", "{done}");
    assert_eq!(done["recoveryCodes"].as_array().map(Vec::len), Some(10));
    assert_eq!(done["user"]["hasTemporaryPin"], false, "{done}");
    assert_eq!(rig.core.auth.session().as_deref(), Some(id.as_str()));

    rig.invoke("logout", json!({})).unwrap();
    rig.login_teacher("nat");
    assert_eq!(rig.error_code("create_admin", new_admin), "forbidden");
}

/// M5.4 (M5 decisions 50 and 107): logging in, reading eindtermen and saving an ordinary exam
/// writes nothing new in a folder of 1.3 and leaves it open for 1.3. A docent of another sectie
/// gets the names on an opdracht and not the list; a gast not those of an opdracht it may not open.
#[test]
fn eindtermen_raise_nothing_until_they_are_used_and_stay_with_their_sectie() {
    let rig = Rig::new();
    let storage = rig.core.storage().unwrap();
    let rel = |s: &str| RelPath::parse(s).unwrap();
    let min = || storage.read_json(&rel("school.json")).unwrap().unwrap()["minAppVersion"].clone();
    let vraag = json!({ "vak": "1023", "schoolsoort": "Vwo", "schooljaar": "2025-2026" });
    rig.login_teacher("nat");
    for cmd in [
        "eindtermen_catalogus",
        "eindtermen_lijst",
        "eindtermen_gebruik",
    ] {
        rig.invoke(cmd, vraag.clone()).unwrap();
    }
    rig.invoke(
        "write_json",
        json!({ "relPath": "2025-2026/exams/t.json", "data": { "id": "t", "subject": "nat", "vakken": ["1023"] },
                "cas": true, "expectedHash": null }),
    )
    .unwrap();
    assert_eq!(min(), "1.3.0");
    for dir in ["eindtermen", "leerlijn"] {
        assert!(storage.read_all_json(&rel(dir)).unwrap().is_empty());
    }

    let lijst = json!({ "id": "1023_vwo", "vak": "1023", "schoolsoorten": ["Vwo", "Gymnasium"],
        "domeinen": [{ "id": "dom-1", "naam": "Practicum" }],
        "onderwerpen": [{ "id": "ow-1", "onder": "dom-1", "naam": "Meten" }] });
    let path = "eindtermen/1023_vwo.json";
    storage.write_json(&rel(path), &lijst, Expect::Any).unwrap();
    assert_eq!(min(), "1.5.0");
    let o =
        json!({ "id": OPDRACHT, "naam": "Kracht", "vakken": ["1023"], "onderwerpen": ["ow-1"] });
    let opdracht = rel(&format!("opdrachten/{OPDRACHT}/opdracht.json"));
    storage.write_json(&opdracht, &o, Expect::Any).unwrap();
    let bio = json!({ "id": "op-bio", "naam": "Cel", "vakken": ["bio"], "onderwerpen": ["ow-1"] });
    storage
        .write_json(&rel("opdrachten/op-bio/opdracht.json"), &bio, Expect::Any)
        .unwrap();
    let names = json!({ "opdrachten": [OPDRACHT] });
    let expected = json!([{ "opdracht": OPDRACHT,
        "onderwerpen": [{ "id": "ow-1", "naam": "Meten" }] }]);
    let read = json!({ "relPath": path });

    assert_eq!(
        rig.invoke("read_json", read.clone()).unwrap()["id"],
        "1023_vwo"
    );
    let hash = rig.invoke("eindtermen_lijst", vraag.clone()).unwrap()["hash"].clone();
    let write = json!({ "relPath": path, "data": lijst, "cas": true, "expectedHash": hash });
    assert_eq!(rig.error_code("write_json", write), "forbidden");
    rig.login_teacher("bio");
    assert_eq!(
        rig.invoke("onderwerp_namen", names.clone()).unwrap(),
        expected
    );
    assert_eq!(rig.error_code("read_json", read.clone()), "forbidden");
    assert_eq!(
        rig.error_code("eindtermen_lijst", vraag.clone()),
        "forbidden"
    );

    rig.invoke("login_gast", json!({ "vak": "nat" })).unwrap();
    assert_eq!(
        rig.invoke("onderwerp_namen", names.clone()).unwrap(),
        expected
    );
    let of_bio = json!({ "opdrachten": [OPDRACHT, "op-bio"] });
    assert_eq!(rig.invoke("onderwerp_namen", of_bio).unwrap(), expected);

    // A change that is no change the core knows.
    let mut args = vraag;
    args["actie"] = json!({ "soort": "wis" });
    assert_eq!(
        rig.error_code("eindtermen_wijzig", args),
        "invalid_argument"
    );
}

/// Which login may call which session-checked command: `tests/rights/session-commands.json`,
/// shared with the mock backend of the UI tests (`docs/reference/rights.md` "Commands").
#[derive(serde::Deserialize)]
struct SessionCommands {
    /// Role (or `none`) to user id.
    logins: BTreeMap<String, Option<String>>,
    files: BTreeMap<String, Value>,
    cases: Vec<SessionCase>,
}

#[derive(serde::Deserialize)]
struct SessionCase {
    command: String,
    args: Value,
    allowed: Vec<String>,
    /// The error code an allowed call ends in (nothing opened, nothing rendered).
    then: Option<String>,
}

fn session_commands() -> SessionCommands {
    serde_json::from_str(include_str!("../../tests/rights/session-commands.json")).unwrap()
}

/// Review 1.0 m13: every command of the class is in the table, let through for some login and
/// refused without one.
#[test]
fn m13_the_session_command_table_is_complete() {
    let table = session_commands();
    let listed: BTreeSet<&str> = table.cases.iter().map(|c| c.command.as_str()).collect();
    let class: BTreeSet<&str> = crate::tests::SESSION_CHECKED.iter().copied().collect();
    assert_eq!(listed, class);
    for case in &table.cases {
        let name = &case.command;
        assert!(!case.allowed.is_empty(), "{name}: nobody may call it");
        assert!(!case.allowed.contains(&"none".to_owned()), "{name}");
        for role in &case.allowed {
            assert!(table.logins.contains_key(role), "{name}: {role}");
        }
    }
}

/// Review 1.0 m13: each session-checked command through the IPC, without a login, for another
/// vak, as bestuur, gast and admin. An allowed call must end as the table says, so a guard that
/// refuses with something else, or a command that is not registered, fails too.
#[test]
fn m13_session_checked_commands_follow_the_login() {
    let table = session_commands();
    for (role, user) in &table.logins {
        let rig = Rig::new();
        let storage = rig.core.storage().unwrap();
        for (rel, value) in &table.files {
            let rel = RelPath::parse(rel).unwrap();
            let mut value = value.clone();
            if rel.as_str() == "school.json" {
                // Onto the seeded school, whose vakken stay (M3 decision 70).
                let mut school = storage.read_json(&rel).unwrap().unwrap();
                for (key, sectie) in value["secties"].as_object().unwrap() {
                    for (field, v) in sectie.as_object().unwrap() {
                        school["secties"][key][field] = v.clone();
                    }
                }
                value = school;
            }
            storage.write_json(&rel, &value, Expect::Any).unwrap();
        }
        // What `print_pdf` prints: output 1.
        rig.core
            .outputs()
            .unwrap()
            .put("afdruk.pdf", b"%PDF-1.7")
            .unwrap();
        match (user, role.split_once(':')) {
            (None, _) => {}
            (Some(_), Some(("gast", vak))) => {
                rig.invoke("login_gast", json!({ "vak": vak })).unwrap();
            }
            (Some(user), _) => {
                let role = maatwerk_core::rights::Role::parse(role).unwrap();
                let now = std::time::SystemTime::now();
                rig.core
                    .auth
                    .set_first_pin_as(storage, user, role, "12345", now)
                    .unwrap();
            }
        }
        assert_eq!(&rig.core.auth.session(), user, "{role}");
        for case in &table.cases {
            let mut args = case.args.clone();
            if args["gebruiker"] == "$own" {
                args["gebruiker"] = json!(user.as_deref().unwrap_or_default());
            }
            let what = format!("{} {} as {role}", case.command, case.args);
            let got = rig.invoke(&case.command, args);
            let code = got
                .as_ref()
                .err()
                .map(|e| e["code"].as_str().unwrap_or("?"));
            if case.allowed.contains(role) {
                assert_eq!(code, case.then.as_deref(), "{what}: {got:?}");
            } else if role.starts_with("gast:") {
                assert!(
                    matches!(code, Some("forbidden" | "read_only")),
                    "{what}: {got:?}"
                );
            } else {
                assert_eq!(code, Some("forbidden"), "{what}: {got:?}");
            }
        }
    }
}

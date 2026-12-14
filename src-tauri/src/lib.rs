// SPDX-License-Identifier: AGPL-3.0-or-later

//! Tauri shell. Command handlers parse arguments, call `maatwerk_core` and map
//! errors; they hold no business logic.

mod ai;
mod auth;
mod berichten;
#[cfg(test)]
mod command_tests;
mod commands;
mod data;
pub mod debug_env;
mod editor;
mod error;
mod opdrachten;
mod problems;
mod render;
mod scheme;
mod start_error;
mod state;

use std::sync::Arc;

use maatwerk_core::watcher::{Change, ChangeKind};
use serde::Serialize;
use serde_json::Value;
use specta::Type;
use tauri::Manager;
use tauri_specta::{Event, collect_commands, collect_events};

/// Where `npm run bindings` writes the generated TypeScript (relative to `src-tauri/`).
pub const BINDINGS_PATH: &str = "../ui/src/bridge/bindings.ts";

/// `data:changed` item (`ipc-api.md`, "Main -> renderer events").
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DataChange {
    pub rel_path: String,
    pub kind: DataChangeKind,
    pub meta: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum DataChangeKind {
    Added,
    Changed,
    Deleted,
}

/// External changes in the data folder, one batch per event.
#[derive(Debug, Clone, Serialize, Type, Event)]
#[tauri_specta(event_name = "data:changed")]
pub struct DataChanged(pub Vec<DataChange>);

impl From<Change> for DataChange {
    fn from(c: Change) -> DataChange {
        DataChange {
            rel_path: c.rel_path,
            kind: match c.kind {
                ChangeKind::Added => DataChangeKind::Added,
                ChangeKind::Changed => DataChangeKind::Changed,
                ChangeKind::Deleted => DataChangeKind::Deleted,
            },
            meta: c.meta,
        }
    }
}

/// The changes the session may read (step 55a.3): an event names the path and its `_meta`, so
/// it follows the read rules (`docs/reference/rights.md`). An exam, group or rubric that still
/// exists is judged by its vak; a deleted one by its path. Berichten: see below. Without an
/// open core: none.
fn visible_changes(handle: &tauri::AppHandle, batch: Vec<Change>) -> Vec<DataChange> {
    use maatwerk_core::rights::{Access, Kind, kind_of};
    let Some(core) = handle.try_state::<state::Shared>().and_then(|s| s.get()) else {
        return vec![];
    };
    let Ok(storage) = core.storage() else {
        return vec![];
    };
    let Ok(access) = Access::of(storage, core.auth.current().as_ref()) else {
        return vec![];
    };
    batch
        .into_iter()
        .filter(|c| {
            if kind_of(&c.rel_path) == Kind::Berichten {
                // The panel re-reads through the berichten commands, which check the thread
                // (`may_read`); the event itself only says "something changed". A gast has no
                // Berichten; the read state is one's own file only.
                let gast = matches!(access.role(), Some(maatwerk_core::rights::Role::Gast(_)));
                return access.logged_in()
                    && !gast
                    && match c.rel_path.split_once('/') {
                        Some((dir, file)) if dir.eq_ignore_ascii_case("berichten-gelezen") => {
                            access
                                .user_id()
                                .is_some_and(|id| file.eq_ignore_ascii_case(&format!("{id}.json")))
                        }
                        _ => true,
                    };
            }
            let content = match (kind_of(&c.rel_path), &c.kind) {
                (
                    Kind::Exam | Kind::Group | Kind::Rubric,
                    ChangeKind::Added | ChangeKind::Changed,
                ) => maatwerk_core::paths::RelPath::parse(&c.rel_path)
                    .ok()
                    .and_then(|rel| storage.read_json(&rel).ok().flatten()),
                _ => None,
            };
            access
                .may_read(storage, &c.rel_path, content.as_ref())
                .unwrap_or(false)
        })
        .map(DataChange::from)
        .collect()
}

/// Commands and events, for the invoke handler and the bindings export.
pub fn specta_builder() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::read_json,
            commands::read_json_versioned,
            commands::write_json,
            commands::list_years,
            commands::ensure_year,
            commands::read_all_json,
            commands::read_json_dir,
            commands::read_opdrachten,
            commands::delete_file,
            commands::ensure_dir,
            commands::get_data_dir,
            commands::data_folder_status,
            commands::restart_app,
            commands::key_file_copy,
            commands::restore_key_file,
            data::choose_data_folder,
            data::start_new_data_folder,
            commands::read_text_file,
            commands::read_text_file_versioned,
            commands::write_text_file,
            commands::update_presence,
            commands::read_local_session,
            commands::write_local_session,
            commands::read_photo_as_data_url,
            commands::save_photo,
            commands::set_watch_year,
            opdrachten::create_opdracht_folder,
            opdrachten::list_opdracht_images,
            opdrachten::save_opdracht_image,
            opdrachten::pick_image_file,
            opdrachten::import_opdracht_image,
            opdrachten::read_clipboard_image,
            opdrachten::copy_opdracht_folder,
            opdrachten::add_opdracht_version,
            opdrachten::delete_opdracht_folder,
            data::validate_data_folder,
            data::rubric_usage,
            data::exam_has_data,
            data::students_with_data,
            data::save_exam_family,
            data::vak_numbers,
            data::observatie_usage,
            data::tampered_files,
            data::accept_stamp,
            auth::verify_pin,
            auth::set_first_pin,
            auth::change_pin,
            auth::reset_pin,
            auth::recover_with_code,
            auth::renew_recovery_codes,
            auth::logout,
            auth::login_gast,
            auth::copy_opdracht_to_sectie,
            auth::copy_rubric_to_sectie,
            auth::share_observatie_with_sectie,
            auth::save_text_as,
            auth::list_snapshots,
            auth::rapporten_usage,
            auth::rapporten_cleanup,
            auth::snapshot_for_file,
            auth::restore_from_snapshot,
            berichten::berichten_threads,
            berichten::berichten_thread,
            berichten::berichten_post,
            berichten::berichten_edit,
            berichten::berichten_delete,
            berichten::berichten_mark_read,
            render::render_rapport_pdf,
            render::render_po_rapport_pdf,
            render::render_rubric_pdf,
            render::render_rubric_svg,
            render::render_assignment_svg,
            render::render_assignment_batch,
            render::open_path,
            render::open_data_folder,
            render::print_pdf,
            editor::editor_open,
            editor::editor_update,
            editor::editor_unset,
            editor::editor_refresh,
            editor::editor_resend,
            editor::editor_close,
            editor::editor_complete,
            editor::editor_hover,
            editor::editor_definition,
            editor::editor_jump_from_click,
            editor::editor_jump_from_cursor,
            editor::project_files_status,
            editor::restore_project_file,
            editor::bundled_project_file,
            problems::problem_info,
            problems::open_log_folder,
            problems::log_ui_error,
            ai::ai_detect,
            ai::ai_school_allows,
            ai::ai_save_settings,
            ai::ai_send,
            ai::ai_stop,
            ai::ai_conversations,
            ai::ai_conversation,
            ai::ai_new_conversation,
            ai::ai_proposal,
            ai::ai_apply,
            ai::ai_commit_images,
            ai::ai_undo_images,
            ai::ai_proposal_image,
            ai::ai_context,
            ai::ai_save_context,
            ai::ai_syllabus_list,
            ai::ai_open_syllabus_folder,
            ai::ai_presets,
            ai::ai_pick_attachments,
        ])
        .events(collect_events![
            DataChanged,
            render::AssignmentProgress,
            editor::EditorUpdateEvent
        ])
        // `serde_json::Value` numbers are i64/u64/f64 in Rust but plain JS numbers on the wire
        // (they came from the UI as such). No command takes or returns another 64-bit integer.
        .dangerously_cast_bigints_to_number()
        // The types only travel Rust -> UI; one shape each is enough.
        .disable_serde_phases()
}

/// Writes the TypeScript bindings to `path`.
pub fn export_bindings(path: &std::path::Path) -> Result<(), String> {
    let header = "// SPDX-License-Identifier: AGPL-3.0-or-later\n\
                  // Generated by tauri-specta from src-tauri (`npm run bindings`). Do not edit.\n";
    specta_builder()
        .export(
            specta_typescript::Typescript::default().header(header),
            path,
        )
        .map_err(|e| e.to_string())
}

/// Log lines to stderr and to a daily file in the app's log folder (ADR-0002 section 8; on
/// Windows `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\logs`), never in the shared data folder.
/// The last 14 files are kept. No student data goes into log messages.
fn init_logging(log_dir: Option<std::path::PathBuf>) {
    use tracing_appender::rolling::{Builder, Rotation};
    use tracing_subscriber::fmt::writer::MakeWriterExt;

    let file = log_dir.and_then(|dir| {
        // The appender lists the folder to prune old files, before it would create it.
        if let Err(e) = std::fs::create_dir_all(&dir) {
            eprintln!("no log folder: {e}");
        }
        Builder::new()
            .rotation(Rotation::DAILY)
            .filename_prefix("maatwerk")
            .filename_suffix("log")
            .max_log_files(14)
            .build(dir)
            .map_err(|e| eprintln!("no log file: {e}"))
            .ok()
    });
    let subscriber = tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .with_ansi(false);
    let result = match file {
        Some(file) => subscriber.with_writer(std::io::stderr.and(file)).try_init(),
        None => subscriber.with_writer(std::io::stderr).try_init(),
    };
    if let Err(e) = result {
        eprintln!("logging is already set up: {e}");
    }
}

/// The log folder Tauri's `app_log_dir` resolves to, known before the app is built so that
/// start failures are logged too (review 6 M1). Elsewhere logging starts in `setup`.
fn early_log_dir(identifier: &str) -> Option<std::path::PathBuf> {
    use std::path::PathBuf;
    let var = |name: &str| {
        std::env::var_os(name)
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
    };
    // The folders Tauri's `app_log_dir` uses (step 16b: also off Windows).
    if cfg!(windows) {
        var("LOCALAPPDATA").map(|dir| dir.join(identifier).join("logs"))
    } else if cfg!(target_os = "macos") {
        var("HOME").map(|home| home.join("Library/Logs").join(identifier))
    } else {
        var("XDG_DATA_HOME")
            .or_else(|| var("HOME").map(|home| home.join(".local/share")))
            .map(|dir| dir.join(identifier).join("logs"))
    }
}

pub fn run() {
    let context = tauri::generate_context!();
    let early_logs = early_log_dir(&context.config().identifier);
    if early_logs.is_some() {
        init_logging(early_logs);
    }
    start_error::install_panic_hook();
    if cfg!(feature = "perf-probe") {
        tracing::warn!("perf build: the WebView2 debug switches are kept; never ship this exe");
    }
    // Before Tauri: without WebView2 a release build would first show Tauri's English box.
    if let Err(e) = start_error::check_webview() {
        tracing::error!("cannot start: {e}");
        start_error::explain_start_error(&e);
        std::process::exit(1);
    }
    let builder = specta_builder();
    let app = tauri::Builder::default()
        // Used from Rust only (image dialog, clipboard image, opening PDFs): the capabilities
        // grant the UI none of their commands (ADR-0002 section 7).
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        // No click handler for `target=_blank` links in the webview (review 6a n2).
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .register_asynchronous_uri_scheme_protocol(scheme::SCHEME, scheme::handle)
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            let log_dir = app.path().app_log_dir().ok();
            if cfg!(not(windows)) {
                init_logging(log_dir.clone());
            }
            app.manage(problems::LogDir(log_dir));
            builder.mount_events(app);
            let session_file = app.path().app_config_dir()?.join("session.json");
            // `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\output\<pid>`; old runs' folders go after a day.
            let output_dir = app.path().app_cache_dir()?.join("output");
            // Local, outside OneDrive: this PC's copy of the key file (`key_cache_dir`).
            let backup_dir = app.path().app_local_data_dir()?.join("backups");
            let handle = app.handle().clone();
            let slot = Arc::new(state::CoreSlot::default());
            // Where `data::local_config_path` looks: local, not roaming (review 16 n6).
            let local_config = app
                .path()
                .app_local_data_dir()?
                .join(maatwerk_core::data_location::LOCAL_CONFIG_FILE);
            let location = state::locate_data_dir(&local_config);
            let source = location.as_ref().map(|l| l.source);
            let failed_dir = location.as_ref().map(|l| l.dir.clone()).unwrap_or_default();
            let (failed_session, failed_output) = (session_file.clone(), output_dir.clone());
            // Off the main thread (review 6 m6): commands wait for it on their blocking thread.
            slot.open_in_background(
                move || {
                    state::open_located(
                        location,
                        &local_config,
                        session_file,
                        output_dir,
                        backup_dir,
                        move |batch| {
                            let batch = visible_changes(&handle, batch);
                            if batch.is_empty() {
                                return;
                            }
                            if let Err(e) = DataChanged(batch).emit(&handle) {
                                tracing::warn!("emitting data:changed failed: {e}");
                            }
                        },
                    )
                },
                move |e| {
                    state::Core::failed(failed_dir, failed_session, failed_output, e)
                        .located(source)
                },
                |core| core.start_snapshot(),
            );
            app.manage::<state::Shared>(slot);
            app.manage(editor::Editors::default());
            app.manage(data::PendingFolder::default());
            app.manage(std::sync::Arc::new(ai::AiState::default()));
            Ok(())
        })
        .build(context);
    let app = match app {
        Ok(app) => app,
        Err(e) => {
            // E.g. no WebView2 runtime: say so in Dutch instead of exiting silently.
            let error = e.to_string();
            tracing::error!("cannot start: {error}");
            start_error::explain_start_error(&error);
            std::process::exit(1);
        }
    };
    app.run(|handle, event| {
        if let tauri::RunEvent::Ready = event {
            start_error::mark_started();
        }
        let slot = handle.try_state::<state::Shared>();
        if let (tauri::RunEvent::Exit, Some(slot)) = (&event, &slot) {
            // Also before the core is open: it then starts nothing (review 10 n1).
            slot.set_closing();
        }
        // Not open yet: nothing to mark offline or stop.
        let Some(core) = slot.and_then(|slot| slot.get()) else {
            return;
        };
        match event {
            // `window-all-closed` in the reference: offline as soon as the window goes, even
            // if the process takes a moment to exit.
            tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::Destroyed,
                ..
            } if label == "main" => core.mark_offline(),
            // `before-quit`.
            tauri::RunEvent::Exit => {
                if let Some(editors) = handle.try_state::<editor::Editors>() {
                    editors.close_all();
                }
                core.shutdown();
            }
            _ => {}
        }
    });
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    /// Step 36 (decision 81): a gast writes nothing. Every command is listed here by what it
    /// writes, so a new command must be placed: data-folder writes go through `Storage`, which
    /// refuses them for a gast (`Storage::refuse_guest`, tested in
    /// `maatwerk_core::copy_to_sectie`); the few others check `is_guest` themselves.
    #[test]
    fn every_command_is_classified_for_the_gast_guard() {
        // Read-only, or writes only local files of this PC (app data, temp outputs, a file the
        // teacher picks in a save dialog).
        const NO_DATA_WRITE: &[&str] = &[
            "read_json",
            "read_json_versioned",
            "list_years",
            "read_all_json",
            "read_json_dir",
            "read_opdrachten",
            "get_data_dir",
            "data_folder_status",
            "restart_app",
            "key_file_copy",
            "choose_data_folder",
            "start_new_data_folder",
            "read_text_file",
            "read_text_file_versioned",
            "read_local_session",
            "write_local_session",
            "read_photo_as_data_url",
            "set_watch_year",
            "list_opdracht_images",
            "pick_image_file",
            "read_clipboard_image",
            "validate_data_folder",
            "rubric_usage",
            "exam_has_data",
            "students_with_data",
            "vak_numbers",
            "observatie_usage",
            "tampered_files",
            "verify_pin",
            "logout",
            "login_gast",
            "save_text_as",
            "list_snapshots",
            "rapporten_usage",
            "snapshot_for_file",
            "render_rapport_pdf",
            "render_po_rapport_pdf",
            "render_rubric_pdf",
            "render_rubric_svg",
            "render_assignment_svg",
            "render_assignment_batch",
            "open_path",
            "open_data_folder",
            "editor_open",
            "editor_update",
            "editor_unset",
            "editor_refresh",
            "editor_resend",
            "editor_close",
            "editor_complete",
            "editor_hover",
            "editor_definition",
            "editor_jump_from_click",
            "editor_jump_from_cursor",
            "bundled_project_file",
            "problem_info",
            "open_log_folder",
            "log_ui_error",
            "ai_detect",
            "ai_school_allows",
            "ai_save_settings",
            "ai_stop",
            "ai_conversations",
            "ai_conversation",
            "ai_new_conversation",
            "ai_proposal",
            "ai_proposal_image",
            "ai_context",
            "ai_save_context",
            "ai_syllabus_list",
            "ai_open_syllabus_folder",
            "ai_presets",
            "ai_pick_attachments",
            "berichten_threads",
            "berichten_thread",
        ];
        // Write the data folder through `Storage` (refused for a gast; presence excepted).
        const STORAGE_WRITE: &[&str] = &[
            "write_json",
            "delete_file",
            "write_text_file",
            "update_presence",
            "save_photo",
            "create_opdracht_folder",
            "save_opdracht_image",
            "import_opdracht_image",
            "copy_opdracht_folder",
            "add_opdracht_version",
            "delete_opdracht_folder",
            "accept_stamp",
            "reset_pin",
            "restore_from_snapshot",
            "restore_project_file",
            "ai_apply",
            "ai_commit_images",
            "ai_undo_images",
            "print_pdf",
            "save_exam_family",
            "rapporten_cleanup",
            "berichten_post",
            "berichten_edit",
            "berichten_delete",
            // The user file (PIN commands), project file updates, folders (none for a gast).
            "set_first_pin",
            "change_pin",
            "recover_with_code",
            "renew_recovery_codes",
            "project_files_status",
            "ensure_year",
            "ensure_dir",
        ];
        // Check the gast themselves: `ai_send` refuses; `copy_opdracht_to_sectie` and the rubric
        // copy and observatie share of step 50c are the gast's writes, as the teacher who gave
        // their PIN (decision 82); `restore_key_file` writes only while the folder's key file
        // does not open, so before anyone can log in;
        // `berichten_mark_read` keeps no read state for a gast (step 48).
        const OWN_CHECK: &[&str] = &[
            "ai_send",
            "copy_opdracht_to_sectie",
            "copy_rubric_to_sectie",
            "share_observatie_with_sectie",
            "restore_key_file",
            "berichten_mark_read",
        ];

        let source = include_str!("lib.rs");
        let start = source.find("collect_commands![").unwrap();
        let end = start + source[start..].find("])").unwrap();
        let listed: Vec<&str> = source[start..end]
            .lines()
            .skip(1)
            .filter_map(|l| l.trim().trim_end_matches(',').rsplit("::").next())
            .filter(|n| !n.is_empty())
            .collect();
        assert!(listed.len() > 80, "{listed:?}");
        for name in &listed {
            let n = [NO_DATA_WRITE, STORAGE_WRITE, OWN_CHECK]
                .iter()
                .filter(|l| l.contains(name))
                .count();
            assert_eq!(n, 1, "command {name} must be in exactly one gast list");
        }
        for name in NO_DATA_WRITE.iter().chain(STORAGE_WRITE).chain(OWN_CHECK) {
            assert!(listed.contains(name), "{name} is not a command any more");
        }
    }

    /// Step 55a.3 (decision 216, `docs/reference/rights.md` "Commands"): every command is in
    /// exactly one rights class, so a new command is classified on purpose.
    #[test]
    fn every_command_is_classified_for_the_rights() {
        // Read through `rights::Access` (the read rules; folder reads filter).
        const READ_RULES: &[&str] = &[
            "read_json",
            "read_json_versioned",
            "read_all_json",
            "read_json_dir",
            "read_opdrachten",
            "read_text_file",
            "read_text_file_versioned",
            "read_photo_as_data_url",
            "list_opdracht_images",
            "render_assignment_svg",
            "render_assignment_batch",
            "editor_open",
            "project_files_status",
            "rubric_usage",
            "tampered_files",
        ];
        // Write through `rights::check_json_write`, `check_opdracht_folder` or a core check of
        // their own (PIN flows, berichten, Kopieer naar, presence, admin-only core functions).
        const WRITE_RULES: &[&str] = &[
            "write_json",
            "delete_file",
            "write_text_file",
            "save_photo",
            "save_exam_family",
            "create_opdracht_folder",
            "save_opdracht_image",
            "import_opdracht_image",
            "copy_opdracht_folder",
            "add_opdracht_version",
            "delete_opdracht_folder",
            "restore_project_file",
            "update_presence",
            "change_pin",
            "reset_pin",
            "renew_recovery_codes",
            "copy_opdracht_to_sectie",
            "copy_rubric_to_sectie",
            "share_observatie_with_sectie",
            "rapporten_cleanup",
            "restore_from_snapshot",
            "berichten_threads",
            "berichten_thread",
            "berichten_post",
            "berichten_edit",
            "berichten_delete",
            "berichten_mark_read",
            "ai_send",
            "ai_commit_images",
            "ai_undo_images",
        ];
        // `require_login`, `require_vak`, `require_admin`, or the AI data of the logged-in user
        // only (`ai::layout`).
        const SESSION_CHECKED: &[&str] = &[
            "ensure_year",
            "ensure_dir",
            "vak_numbers",
            "observatie_usage",
            "exam_has_data",
            "students_with_data",
            "validate_data_folder",
            "accept_stamp",
            "list_snapshots",
            "snapshot_for_file",
            "rapporten_usage",
            "open_data_folder",
            "open_path",
            "print_pdf",
            "render_rapport_pdf",
            "render_po_rapport_pdf",
            "render_rubric_pdf",
            "render_rubric_svg",
            "ai_detect",
            "ai_school_allows",
            "ai_save_settings",
            "ai_conversations",
            "ai_conversation",
            "ai_new_conversation",
            "ai_context",
            "ai_save_context",
            "ai_proposal",
            "ai_apply",
            "ai_proposal_image",
        ];
        // No data of the shared folder: the login flow itself, the start-up screens, this PC's
        // files, an editor session `editor_open` checked, bundled assets, dialogs.
        const NO_SHARED_DATA: &[&str] = &[
            "list_years",
            "get_data_dir",
            "data_folder_status",
            "restart_app",
            "key_file_copy",
            "restore_key_file",
            "choose_data_folder",
            "start_new_data_folder",
            "read_local_session",
            "write_local_session",
            "set_watch_year",
            "pick_image_file",
            "read_clipboard_image",
            "verify_pin",
            "set_first_pin",
            "recover_with_code",
            "logout",
            "login_gast",
            "save_text_as",
            "editor_update",
            "editor_unset",
            "editor_refresh",
            "editor_resend",
            "editor_close",
            "editor_complete",
            "editor_hover",
            "editor_definition",
            "editor_jump_from_click",
            "editor_jump_from_cursor",
            "bundled_project_file",
            "problem_info",
            "open_log_folder",
            "log_ui_error",
            "ai_stop",
            "ai_syllabus_list",
            "ai_open_syllabus_folder",
            "ai_presets",
            "ai_pick_attachments",
        ];
        let lists = [READ_RULES, WRITE_RULES, SESSION_CHECKED, NO_SHARED_DATA];
        let source = include_str!("lib.rs");
        let start = source.find("collect_commands![").unwrap();
        let end = start + source[start..].find("])").unwrap();
        let listed: Vec<&str> = source[start..end]
            .lines()
            .skip(1)
            .filter_map(|l| l.trim().trim_end_matches(',').rsplit("::").next())
            .filter(|n| !n.is_empty())
            .collect();
        for name in &listed {
            let n = lists.iter().filter(|l| l.contains(name)).count();
            assert_eq!(n, 1, "command {name} must be in exactly one rights list");
        }
        for name in lists.iter().flat_map(|l| l.iter()) {
            assert!(listed.contains(name), "{name} is not a command any more");
        }
    }

    /// CI fails on stale bindings (ADR-0005). `npm run bindings` regenerates them.
    #[test]
    fn bindings_are_up_to_date() {
        let committed = Path::new(env!("CARGO_MANIFEST_DIR")).join(BINDINGS_PATH);
        if std::env::var_os("MAATWERK_UPDATE_BINDINGS").is_some() {
            export_bindings(&committed).unwrap();
            return;
        }
        let tmp = tempfile::tempdir().unwrap();
        let fresh = tmp.path().join("bindings.ts");
        export_bindings(&fresh).unwrap();
        let normalise = |s: String| s.replace("\r\n", "\n");
        let fresh = normalise(std::fs::read_to_string(fresh).unwrap());
        let committed = normalise(std::fs::read_to_string(&committed).unwrap_or_default());
        assert!(
            fresh == committed,
            "ui/src/bridge/bindings.ts is stale: run `npm run bindings`"
        );
    }

    #[test]
    fn data_change_matches_the_reference_payload() {
        let change = Change {
            rel_path: "2025-2026/exams/t1.json".into(),
            kind: ChangeKind::Changed,
            meta: Some(serde_json::json!({"rev": 2})),
        };
        assert_eq!(
            serde_json::to_value(DataChange::from(change)).unwrap(),
            serde_json::json!({
                "relPath": "2025-2026/exams/t1.json",
                "kind": "changed",
                "meta": {"rev": 2},
            })
        );
    }
}

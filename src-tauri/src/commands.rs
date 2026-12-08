// SPDX-License-Identifier: AGPL-3.0-or-later

//! Tauri commands for storage, presence and the local session (`ipc-api.md` methods 1-5, 7-12,
//! 21-25). Each one parses its arguments, calls `maatwerk_core` on a blocking thread and maps
//! the error. Results are typed; `ui/src/bridge/tauri-api.ts` turns them into the reference's
//! result shapes.

use maatwerk_core::paths::{RelPath, display_path};
use maatwerk_core::rights;
use maatwerk_core::storage::{Expect, check_opdracht_typ_path, check_photo_path};
use serde::Serialize;
use serde_json::Value;
use specta::Type;
use tauri::State;

use crate::error::CommandError;
use crate::state::{Core, DataFolderStatus, Shared};

pub(crate) type Res<T> = Result<T, CommandError>;

/// Runs `f` with the core on a blocking thread (all file work blocks).
pub(crate) async fn blocking<T: Send + 'static>(
    state: State<'_, Shared>,
    f: impl FnOnce(&Core) -> Res<T> + Send + 'static,
) -> Res<T> {
    let slot = Shared::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || f(&slot.wait()))
        .await
        .map_err(|e| CommandError::internal(format!("blocking task failed: {e}")))?
}

pub(crate) fn rel(raw: &str) -> Res<RelPath> {
    Ok(RelPath::parse(raw)?)
}

/// A path for a generic read: `berichten/` is refused (`forbidden`), its threads are read only
/// through the berichten commands, which check who may (decision 100).
pub(crate) fn readable(raw: &str) -> Res<RelPath> {
    let rel = rel(raw)?;
    if maatwerk_core::berichten::is_berichten_path(&rel) {
        return Err(maatwerk_core::Error::Forbidden {
            message: "Berichten worden alleen via het berichtenpaneel gelezen.".into(),
        }
        .into());
    }
    Ok(rel)
}

/// A JSON file and the SHA-1 of its bytes, the CAS token for the next write.
#[derive(Serialize, Type)]
pub struct VersionedJson {
    pub data: Value,
    pub hash: String,
}

/// Parsed JSON; `null` if missing; error `corrupt_json` if it does not parse.
#[tauri::command]
#[specta::specta]
pub async fn read_json(state: State<'_, Shared>, rel_path: String) -> Res<Option<Value>> {
    blocking(state, move |c| {
        Ok(c.storage()?.read_json(&readable(&rel_path)?)?)
    })
    .await
}

/// JSON plus hash; `null` if missing.
#[tauri::command]
#[specta::specta]
pub async fn read_json_versioned(
    state: State<'_, Shared>,
    rel_path: String,
) -> Res<Option<VersionedJson>> {
    blocking(state, move |c| {
        let v = c.storage()?.read_json_versioned(&readable(&rel_path)?)?;
        Ok(v.map(|v| VersionedJson {
            data: v.data,
            hash: v.hash,
        }))
    })
    .await
}

/// Writes JSON atomically; returns the hash written. The file must still hash to `expectedHash`
/// (`null`: must not exist), else error `conflict`. A blind write (`cas: false`) is refused:
/// every UI write reads first (review 4a n10; the mock still allows it for test seeding). A
/// score file the session may not change is refused with `forbidden` (step 35,
/// `maatwerk_core::rights`).
#[tauri::command]
#[specta::specta]
pub async fn write_json(
    state: State<'_, Shared>,
    rel_path: String,
    data: Value,
    cas: bool,
    expected_hash: Option<String>,
) -> Res<String> {
    blocking(state, move |c| {
        if !cas {
            return Err(maatwerk_core::Error::InvalidArgument {
                message: format!(
                    "Niet opgeslagen: {rel_path} werd zonder versiecontrole geschreven."
                ),
            }
            .into());
        }
        let expect = match expected_hash.as_deref() {
            None => Expect::Missing,
            Some(h) => Expect::Hash(h),
        };
        let (storage, rel) = (c.storage()?, rel(&rel_path)?);
        rights::check_json_write(storage, c.auth.current().as_ref(), &rel, Some(&data))?;
        Ok(storage.write_json(&rel, &data, expect)?)
    })
    .await
}

/// Year folders, newest first.
#[tauri::command]
#[specta::specta]
pub async fn list_years(state: State<'_, Shared>) -> Res<Vec<String>> {
    blocking(state, |c| Ok(c.storage()?.list_years())).await
}

/// Creates the year's folders; returns the year folder's absolute path.
#[tauri::command]
#[specta::specta]
pub async fn ensure_year(state: State<'_, Shared>, year: String) -> Res<String> {
    blocking(state, move |c| {
        Ok(display_path(&c.storage()?.ensure_year(&year)?))
    })
    .await
}

/// Every parsable `*.json` directly in the folder.
#[tauri::command]
#[specta::specta]
pub async fn read_all_json(state: State<'_, Shared>, dir_rel_path: String) -> Res<Vec<Value>> {
    blocking(state, move |c| {
        Ok(c.storage()?.read_all_json(&readable(&dir_rel_path)?)?)
    })
    .await
}

/// A JSON file of a folder with its name (`readJsonDir`).
#[derive(Serialize, Type)]
pub struct NamedJson {
    pub name: String,
    pub data: Value,
}

/// `readAllJson` with the file names: one call for a folder of records the UI would
/// otherwise read one by one (score files, Step 7c).
#[tauri::command]
#[specta::specta]
pub async fn read_json_dir(state: State<'_, Shared>, dir_rel_path: String) -> Res<Vec<NamedJson>> {
    blocking(state, move |c| {
        let files = c
            .storage()?
            .read_all_json_named(&readable(&dir_rel_path)?)?;
        Ok(files
            .into_iter()
            .map(|(name, data)| NamedJson { name, data })
            .collect())
    })
    .await
}

/// Every `opdrachten/<id>/opdracht.json` (C14).
#[tauri::command]
#[specta::specta]
pub async fn read_opdrachten(state: State<'_, Shared>) -> Res<Vec<Value>> {
    blocking(state, move |c| {
        Ok(maatwerk_core::opdracht_images::read_all(c.storage()?)?)
    })
    .await
}

/// Deletes the file; a missing file is fine. Score files as [`write_json`].
#[tauri::command]
#[specta::specta]
pub async fn delete_file(state: State<'_, Shared>, rel_path: String) -> Res<()> {
    blocking(state, move |c| {
        let (storage, rel) = (c.storage()?, rel(&rel_path)?);
        rights::check_json_write(storage, c.auth.current().as_ref(), &rel, None)?;
        Ok(storage.delete(&rel)?)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn ensure_dir(state: State<'_, Shared>, rel_path: String) -> Res<()> {
    blocking(state, move |c| {
        c.storage()?.ensure_dir(&readable(&rel_path)?)?;
        Ok(())
    })
    .await
}

/// Absolute data folder.
#[tauri::command]
#[specta::specta]
pub async fn get_data_dir(state: State<'_, Shared>) -> Res<String> {
    blocking(state, |c| Ok(display_path(c.storage()?.data_dir().root()))).await
}

/// The data folder and why it could not be opened, if so. Not a reference method: the UI calls
/// it before anything else to show a startup error screen (review 4b m5).
#[tauri::command]
#[specta::specta]
pub async fn data_folder_status(state: State<'_, Shared>) -> Res<DataFolderStatus> {
    blocking(state, |c| Ok(c.data_folder_status())).await
}

/// The copy "Sleutel herstellen" would put back when the folder's `sleutels.json` is missing or
/// does not open (where it was found, in Dutch); `null` when it opens or no copy fits.
#[tauri::command]
#[specta::specta]
pub async fn key_file_copy(state: State<'_, Shared>, app: tauri::AppHandle) -> Res<Option<String>> {
    let cache = key_cache(&app)?;
    blocking(state, move |c| {
        Ok(maatwerk_core::storage::key_file_copy(c.data_dir(), &cache).map(|k| k.source))
    })
    .await
}

/// "Sleutel herstellen" on the startup error screen: puts that copy back (the UI restarts).
#[tauri::command]
#[specta::specta]
pub async fn restore_key_file(state: State<'_, Shared>, app: tauri::AppHandle) -> Res<String> {
    let cache = key_cache(&app)?;
    blocking(state, move |c| {
        Ok(maatwerk_core::storage::restore_key_file(
            c.data_dir(),
            &cache,
        )?)
    })
    .await
}

fn key_cache(app: &tauri::AppHandle) -> Res<std::path::PathBuf> {
    use tauri::Manager as _;
    let local = app
        .path()
        .app_local_data_dir()
        .map_err(|e| CommandError::internal(e.to_string()))?;
    Ok(crate::state::key_cache_dir(&local.join("backups")))
}

/// Restarts the app: "Opnieuw proberen" on the startup error screen opens the folder again.
/// Goes through the normal exit (presence offline, watcher stopped; review 6 m1).
#[tauri::command]
#[specta::specta]
pub fn restart_app(app: tauri::AppHandle) {
    tracing::info!("restart requested from the startup error screen");
    app.request_restart();
}

/// UTF-8 text; `null` if missing.
#[tauri::command]
#[specta::specta]
pub async fn read_text_file(state: State<'_, Shared>, rel_path: String) -> Res<Option<String>> {
    blocking(state, move |c| {
        Ok(c.storage()?.read_text(&readable(&rel_path)?)?)
    })
    .await
}

/// A text file and the SHA-1 of its bytes, the CAS token for [`write_text_file`] (C17).
#[derive(Serialize, Type)]
pub struct VersionedText {
    pub text: String,
    pub hash: String,
}

/// UTF-8 text with its hash; `null` if missing.
#[tauri::command]
#[specta::specta]
pub async fn read_text_file_versioned(
    state: State<'_, Shared>,
    rel_path: String,
) -> Res<Option<VersionedText>> {
    blocking(state, move |c| {
        let bytes = c.storage()?.read_bytes(&readable(&rel_path)?)?;
        Ok(bytes.map(|b| VersionedText {
            hash: maatwerk_core::storage::hash_hex(&b),
            text: String::from_utf8_lossy(&b).into_owned(),
        }))
    })
    .await
}

/// Atomic text write, only `opdrachten/<id>/<name>.typ` (backlog n8, C14). With
/// `expectedHash` the file must still have that hash (`""`: must not exist), else error
/// `conflict` (C17); without it the write is blind. Returns the new hash.
#[tauri::command]
#[specta::specta]
pub async fn write_text_file(
    state: State<'_, Shared>,
    rel_path: String,
    content: String,
    expected_hash: Option<String>,
) -> Res<String> {
    blocking(state, move |c| {
        let rel = rel(&rel_path)?;
        check_opdracht_typ_path(&rel)?;
        if let Some(id) = rights::opdracht_of(rel.as_str()) {
            rights::check_opdracht_folder(c.storage()?, c.auth.current().as_ref(), id)?;
        }
        let expect = match &expected_hash {
            // "" = the editor loaded no file: it must still not exist (review 7a m1).
            Some(h) if h.is_empty() => Expect::Missing,
            Some(h) => Expect::Hash(h),
            None => Expect::Any,
        };
        Ok(c.storage()?.write_text(&rel, &content, expect)?)
    })
    .await
}

/// The school year whose folder the watcher polls (ADR-0003 C7); `null`: `config.json`
/// `activeYear`. Not a reference method.
#[tauri::command]
#[specta::specta]
pub async fn set_watch_year(state: State<'_, Shared>, year: Option<String>) -> Res<()> {
    blocking(state, move |c| {
        c.set_watch_year(year);
        Ok(())
    })
    .await
}

/// Writes `users/<userId>.json`; `null` user = logged out. Write failures are only logged.
#[tauri::command]
#[specta::specta]
pub async fn update_presence(
    state: State<'_, Shared>,
    user_id: Option<String>,
    presence: Option<Value>,
) -> Res<()> {
    blocking(state, move |c| {
        // A gast may write presence only (the storage exemption); keep that to its own file
        // (review 35-36 n2).
        if let (Some(session), Some(uid)) = (c.auth.current(), user_id.as_deref())
            && matches!(session.role, rights::Role::Gast(_))
            && session.user_id != uid
        {
            return Err(maatwerk_core::Error::GuestReadOnly.into());
        }
        Ok(c.presence
            .update(c.storage()?, user_id.as_deref(), presence)?)
    })
    .await
}

/// The machine-local session file; `null` if missing or unreadable.
#[tauri::command]
#[specta::specta]
pub async fn read_local_session(state: State<'_, Shared>) -> Res<Option<Value>> {
    blocking(state, |c| Ok(c.session.read())).await
}

#[tauri::command]
#[specta::specta]
pub async fn write_local_session(state: State<'_, Shared>, data: Value) -> Res<()> {
    blocking(state, move |c| Ok(c.session.write(&data)?)).await
}

/// `data:<mime>;base64,...`; `null` if missing or unreadable.
#[tauri::command]
#[specta::specta]
pub async fn read_photo_as_data_url(
    state: State<'_, Shared>,
    rel_path: String,
) -> Res<Option<String>> {
    blocking(state, move |c| {
        Ok(c.storage()?.read_photo_data_url(&readable(&rel_path)?)?)
    })
    .await
}

/// Only `afbeeldingen/<name>` (backlog n8).
#[tauri::command]
#[specta::specta]
pub async fn save_photo(
    state: State<'_, Shared>,
    rel_path: String,
    base64_data: String,
) -> Res<()> {
    blocking(state, move |c| {
        let rel = rel(&rel_path)?;
        check_photo_path(&rel)?;
        Ok(c.storage()?.save_photo(&rel, &base64_data)?)
    })
    .await
}

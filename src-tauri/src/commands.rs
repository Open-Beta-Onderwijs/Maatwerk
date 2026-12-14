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

/// The rights of the current session for a read (step 55a.3, `docs/reference/rights.md`).
pub(crate) fn access(c: &Core) -> Res<rights::Access> {
    Ok(rights::Access::of(c.storage()?, c.auth.current().as_ref())?)
}

fn forbidden(message: &str) -> CommandError {
    maatwerk_core::Error::Forbidden {
        message: message.to_owned(),
    }
    .into()
}

/// A command for any session whose role holds now (not the login screen, step 55a.3).
pub(crate) fn require_login(c: &Core) -> Res<rights::Access> {
    let access = access(c)?;
    if access.logged_in() {
        Ok(access)
    } else {
        Err(forbidden("Niet ingelogd."))
    }
}

/// A command of the admin's screens (Gegevenscontrole, snapshots; step 55a.3).
pub(crate) fn require_admin(c: &Core) -> Res<rights::Access> {
    let access = access(c)?;
    if access.is_admin() {
        Ok(access)
    } else {
        Err(forbidden("Alleen de beheerder mag dit."))
    }
}

/// A command about one vak's data (scores, numbers): the login vak, or the admin.
pub(crate) fn require_vak(c: &Core, vak: &str) -> Res<rights::Access> {
    let access = require_login(c)?;
    if access.reads_vak(vak) {
        Ok(access)
    } else {
        Err(forbidden("Dit vak hoort niet bij je inlog."))
    }
}

/// The session may read opdracht `id` (preview, print, editor, copy-from; decision 136: every
/// vak's, a gast only its own; step 55a.3).
pub(crate) fn check_opdracht_read(c: &Core, id: &str) -> Res<()> {
    maatwerk_core::opdracht_images::check_opdracht_id(id)?;
    let storage = c.storage()?;
    Ok(require_login(c)?.check_read(storage, &format!("opdrachten/{id}/opdracht.typ"), None)?)
}

/// The session may change opdracht `id` (decision 136, `rights::check_opdracht_folder`).
pub(crate) fn check_opdracht_change(c: &Core, id: &str) -> Res<()> {
    Ok(rights::check_opdracht_folder(
        c.storage()?,
        c.auth.current().as_ref(),
        id,
    )?)
}

/// Refuses a read the session may not do by its path alone, before anything is read (also
/// what an unreadable file would say). A rule that needs the content passes here and is
/// checked again with it ([`check_content`]).
pub(crate) fn check_path(c: &Core, access: &rights::Access, rel: &RelPath) -> Res<()> {
    Ok(access.check_read(c.storage()?, rel.as_str(), None)?)
}

/// The content rule of a single read (an exam, group or rubric of the vak).
fn check_content(
    c: &Core,
    access: &rights::Access,
    rel: &RelPath,
    value: Option<&Value>,
) -> Res<()> {
    Ok(access.check_read(c.storage()?, rel.as_str(), value)?)
}

/// The JSON files of a folder the session may read, as the UI gets them (user records without
/// the PIN fields). Never refused as a whole: what may not be read is left out.
fn readable_files(c: &Core, dir: &RelPath) -> Res<Vec<(String, Value)>> {
    let storage = c.storage()?;
    let access = access(c)?;
    let mut out = vec![];
    for (name, value) in storage.read_all_json_named(dir)? {
        let rel = format!("{}/{name}", dir.as_str());
        if access.may_read(storage, &rel, Some(&value))? {
            out.push((name, rights::outgoing(&rel, value)));
        }
    }
    Ok(out)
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
        let rel = readable(&rel_path)?;
        let access = access(c)?;
        check_path(c, &access, &rel)?;
        let value = c.storage()?.read_json(&rel)?;
        check_content(c, &access, &rel, value.as_ref())?;
        Ok(value.map(|v| rights::outgoing(rel.as_str(), v)))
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
        let rel = readable(&rel_path)?;
        let access = access(c)?;
        check_path(c, &access, &rel)?;
        let v = c.storage()?.read_json_versioned(&rel)?;
        check_content(c, &access, &rel, v.as_ref().map(|v| &v.data))?;
        // The hash is of the stored bytes (PIN fields included): the CAS token of the next
        // write, which takes the PIN fields from disk again.
        Ok(v.map(|v| VersionedJson {
            data: rights::outgoing(rel.as_str(), v.data),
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
        // A user record comes back without PIN fields: they stay as stored (review M2).
        let data = rights::with_stored_pin_fields(storage, &rel, data)?;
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
        require_login(c)?;
        Ok(display_path(&c.storage()?.ensure_year(&year)?))
    })
    .await
}

/// Every parsable `*.json` directly in the folder.
#[tauri::command]
#[specta::specta]
pub async fn read_all_json(state: State<'_, Shared>, dir_rel_path: String) -> Res<Vec<Value>> {
    blocking(state, move |c| {
        let files = readable_files(c, &readable(&dir_rel_path)?)?;
        Ok(files.into_iter().map(|(_, v)| v).collect())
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
        let files = readable_files(c, &readable(&dir_rel_path)?)?;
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
        let (storage, access) = (c.storage()?, access(c)?);
        let mut out = vec![];
        for (id, v) in maatwerk_core::opdracht_images::read_all_with_ids(storage)? {
            if access.may_read(storage, &format!("opdrachten/{id}/opdracht.json"), Some(&v))? {
                out.push(v);
            }
        }
        Ok(out)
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
        require_login(c)?;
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

/// The text commands read the files of an opdracht folder other than `opdracht.json` (the
/// editor's `.typ` files), as far as the session may read the opdracht (step 55a.3). Never a
/// JSON record: a user file's text would hold the PIN fields.
fn text_readable(c: &Core, raw: &str) -> Res<RelPath> {
    let rel = readable(raw)?;
    if !matches!(
        rights::kind_of(rel.as_str()),
        rights::Kind::Opdracht { json: false, .. }
    ) {
        return Err(maatwerk_core::Error::Forbidden {
            message: "Alleen bestanden van een opdracht worden als tekst gelezen.".into(),
        }
        .into());
    }
    check_path(c, &access(c)?, &rel)?;
    Ok(rel)
}

/// UTF-8 text; `null` if missing.
#[tauri::command]
#[specta::specta]
pub async fn read_text_file(state: State<'_, Shared>, rel_path: String) -> Res<Option<String>> {
    blocking(state, move |c| {
        let rel = text_readable(c, &rel_path)?;
        Ok(c.storage()?.read_text(&rel)?)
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
        let rel = text_readable(c, &rel_path)?;
        let bytes = c.storage()?.read_bytes(&rel)?;
        Ok(bytes.map(|b| VersionedText {
            hash: maatwerk_core::storage::hash_hex(&b),
            text: String::from_utf8_lossy(&b).into_owned(),
        }))
    })
    .await
}

/// Atomic text write, only `opdrachten/<id>/<name>.typ` (backlog n8, C14). With
/// `expectedHash` the file must still have that hash (`""`: must not exist), else error
/// `conflict` (C17); a write without it is refused, as in `write_json` (review 1.0 n32).
/// Returns the new hash.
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
            None => {
                return Err(maatwerk_core::Error::InvalidArgument {
                    message: format!(
                        "Niet opgeslagen: {rel_path} werd zonder versiecontrole geschreven."
                    ),
                }
                .into());
            }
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
        let session = c.auth.current();
        Ok(c.presence
            .update_as(c.storage()?, session.as_ref(), user_id.as_deref(), presence)?)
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
        // Only images in `afbeeldingen/` (step 55a.3: any decrypted file came back as base64).
        let rel = readable(&rel_path)?;
        check_photo_path(&rel)?;
        check_path(c, &access(c)?, &rel)?;
        Ok(c.storage()?.read_photo_data_url(&rel)?)
    })
    .await
}

/// Only `afbeeldingen/<name>` (backlog n8); the own photo, or the admin (step 55a.3).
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
        // The own photo, or the admin (logo, watermerk, anyone's photo; step 55a.3).
        let storage = c.storage()?;
        rights::check_json_write(storage, c.auth.current().as_ref(), &rel, Some(&Value::Null))?;
        Ok(storage.save_photo(&rel, &base64_data)?)
    })
    .await
}

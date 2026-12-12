// SPDX-License-Identifier: AGPL-3.0-or-later

//! What the commands share: storage on the data folder, presence, the local session file, the
//! watcher, the PDF output folder and the image files picked in a dialog. Built once in `setup`.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, PoisonError};
use std::time::Duration;

use maatwerk_core::auth::Auth;
use maatwerk_core::data_location::{self, Inputs, LocalConfig, Location, Source};
use maatwerk_core::opdracht_images;
use maatwerk_core::outputs::OutputStore;
use maatwerk_core::paths::display_path;
use maatwerk_core::presence::Presence;
use maatwerk_core::storage::{LocalSession, Storage};
use maatwerk_core::typst_svc::FontStore;
use maatwerk_core::watcher::{Change, WatchOptions, Watcher};
use serde::Serialize;
use specta::Type;

use crate::error::CommandError;

pub struct Core {
    /// The data folder as configured, for the startup error screen when it cannot be opened.
    data_dir: PathBuf,
    /// Why the data folder is where it is; `None` on first run.
    source: Option<DataFolderSource>,
    /// `Err` when the data folder cannot be used (e.g. an unsupported `schema_version`, C1):
    /// every storage command then returns this error, so the UI can show it.
    storage: Result<Arc<Storage>, CommandError>,
    pub presence: Presence,
    pub session: LocalSession,
    /// Who logged in with a PIN on this PC, and the delays after wrong PINs (Step 7b).
    pub auth: Auth,
    watcher: Mutex<Option<Watcher>>,
    /// `Err` when the cache folder cannot be created; only the render commands need it.
    outputs: Result<OutputStore, CommandError>,
    picked: Picked,
    /// Set at quit: background work waiting on it gives up (the snapshot claim, 10 m3).
    stopping: Stop,
    /// The Berichten messages shown on this PC, per user (the grace window, review 48 m3); kept
    /// next to the local session file.
    pub seen: Mutex<maatwerk_core::berichten::Seen>,
}

/// A quit signal that background threads can wait on.
#[derive(Default)]
pub struct Stop {
    stopped: Mutex<bool>,
    changed: Condvar,
}

impl Stop {
    /// Stops; `true` for the first call only.
    pub fn stop(&self) -> bool {
        let first = !std::mem::replace(&mut *lock(&self.stopped), true);
        self.changed.notify_all();
        first
    }

    /// Waits up to `d`; `false` when the app is quitting (at once if it already is).
    pub fn wait(&self, d: Duration) -> bool {
        let (stopped, _) = self
            .changed
            .wait_timeout_while(lock(&self.stopped), d, |stopped| !*stopped)
            .unwrap_or_else(PoisonError::into_inner);
        !*stopped
    }
}

/// What the UI checks first at start (review 4b m5): an unusable folder gets its own screen.
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DataFolderStatus {
    pub data_dir: String,
    /// `null` when the folder opened; else e.g. `unsupported_schema` or `io`.
    pub error: Option<CommandError>,
    /// This app's version.
    pub app_version: String,
    /// `minAppVersion` from `school.json` when it is newer than this app: the app may only read
    /// (PLAN-2 decision 5). Checked again on every write.
    pub read_only: Option<String>,
    /// Why the folder is where it is; `null` on first run. The UI offers "Andere map kiezen"
    /// only for `chosen` and `besideApp` (and on first run).
    pub source: Option<DataFolderSource>,
}

/// [`data_location::Source`] for the UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DataFolderSource {
    Env,
    Dev,
    Chosen,
    BesideApp,
}

impl From<Source> for DataFolderSource {
    fn from(source: Source) -> DataFolderSource {
        match source {
            Source::Env => DataFolderSource::Env,
            Source::Dev => DataFolderSource::Dev,
            Source::Chosen => DataFolderSource::Chosen,
            Source::BesideApp => DataFolderSource::BesideApp,
        }
    }
}

/// Managed Tauri state; cloned into blocking tasks. The core is opened on a background thread
/// (review 6 m6: a slow OneDrive folder must not delay the window), so commands wait for it on
/// their blocking thread with [`CoreSlot::wait`].
pub type Shared = Arc<CoreSlot>;

/// The core once it is open.
#[derive(Default)]
pub struct CoreSlot {
    core: Mutex<Option<Arc<Core>>>,
    opened: Condvar,
    /// The app is quitting (review 10 n1): a core that opens after that starts no background
    /// work.
    closing: AtomicBool,
}

impl CoreSlot {
    /// Opens the core on a thread of its own and fills the slot. A panic while opening still
    /// fills it, with a core whose storage reports an `internal` error (the startup error
    /// screen shows it), so no command waits forever.
    pub fn open_in_background(
        self: &Arc<CoreSlot>,
        open: impl FnOnce() -> Core + Send + 'static,
        failed: impl FnOnce(CommandError) -> Core + Send + 'static,
        then: impl FnOnce(&Arc<Core>) + Send + 'static,
    ) {
        let slot = Arc::clone(self);
        // Failing to start a thread at start is a start error (the panic hook shows it).
        std::thread::Builder::new()
            .name("open-data-folder".into())
            .spawn(move || {
                let started = std::time::Instant::now();
                let core = std::panic::catch_unwind(std::panic::AssertUnwindSafe(open))
                    .unwrap_or_else(|_| {
                        let error = CommandError::internal("opening the data folder panicked");
                        // Review 10 n1: a panic here too must still fill the slot.
                        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                            failed(error.clone())
                        }))
                        .unwrap_or_else(|_| Core::broken(error))
                    });
                tracing::info!("data folder opened in {} ms", started.elapsed().as_millis());
                let core = slot.set(core);
                if slot.is_closing() {
                    core.shutdown();
                } else {
                    then(&core);
                }
            })
            .expect("cannot start the thread that opens the data folder");
    }

    pub(crate) fn set(&self, core: Core) -> Arc<Core> {
        let core = Arc::new(core);
        *lock(&self.core) = Some(Arc::clone(&core));
        self.opened.notify_all();
        core
    }

    /// The core, waiting until it is open. Blocks: call it on a blocking thread only.
    pub fn wait(&self) -> Arc<Core> {
        let guard = self
            .opened
            .wait_while(lock(&self.core), |core| core.is_none())
            .unwrap_or_else(PoisonError::into_inner);
        Arc::clone(guard.as_ref().expect("filled"))
    }

    /// The core if it is open already.
    pub fn get(&self) -> Option<Arc<Core>> {
        lock(&self.core).clone()
    }

    /// At quit, also when the core is not open yet (review 10 n1).
    pub fn set_closing(&self) {
        self.closing.store(true, Ordering::SeqCst);
    }

    pub fn is_closing(&self) -> bool {
        self.closing.load(Ordering::SeqCst)
    }
}

impl Core {
    /// Opens the data folder, seeds it on first run (a new folder is created encrypted), starts
    /// the watcher (which hands each batch of external changes to `on_changes`) and empties the
    /// PDF output folder. A v3 folder is first migrated to the encrypted format, after a backup
    /// zip in `backup_dir` (ADR-0012 item 6: automatic on the first start).
    pub fn open(
        data_dir: PathBuf,
        session_file: PathBuf,
        output_dir: PathBuf,
        backup_dir: PathBuf,
        on_changes: impl Fn(Vec<Change>) + Send + 'static,
    ) -> Core {
        let mut watcher = None;
        // A plain v3 folder is converted before it is opened (the app never runs on one).
        let plain = maatwerk_core::migrate::folder_version(&data_dir)
            .is_ok_and(|v| v == maatwerk_core::storage::PLAIN_VERSION);
        let storage = if plain {
            auto_migrate(&data_dir, &backup_dir).and_then(|()| Storage::open(&data_dir))
        } else {
            Storage::open(&data_dir)
        };
        let storage = storage
            .map(|mut storage| {
                // Before the watcher: seeding a new folder switches it to the encrypted codec.
                if let Err(e) = storage.seed_initial_data() {
                    tracing::warn!("seeding the data folder failed: {e}");
                }
                // Step 44c, once: stamklassen upper case (before the watcher: own writes).
                if storage.codec().is_encrypted() {
                    let who = maatwerk_core::machine::machine_name_or_unknown();
                    let now = maatwerk_core::typst_svc::local_now();
                    if let Err(e) = maatwerk_core::migrate::uppercase_stamklassen(
                        &storage,
                        &backup_dir,
                        &who,
                        now,
                    ) {
                        tracing::warn!("upper-casing the stamklassen failed: {e}");
                    }
                    // Step 53d, once (decision 189): every wiskunde exam has a subcategory.
                    if let Err(e) =
                        maatwerk_core::migrate::fill_wis_subs(&storage, &backup_dir, &who, now)
                    {
                        tracing::warn!("filling the wiskunde subcategories failed: {e}");
                    }
                    // Step 53e, once (decision 192): numeric score texts become numbers.
                    if let Err(e) = maatwerk_core::migrate::convert_score_numbers(
                        &storage,
                        &backup_dir,
                        &who,
                        now,
                    ) {
                        tracing::warn!("converting score texts to numbers failed: {e}");
                    }
                    // Step 54a, once (decisions 103, 209): every file in the current shape,
                    // after the datafixes (it waits for their markers).
                    if let Err(e) =
                        maatwerk_core::migrate::normalise(&storage, &backup_dir, &who, now)
                    {
                        tracing::warn!("normalising the data folder failed: {e}");
                    }
                }
                // This PC's copy of the key file ("Sleutel herstellen", layout report Q5).
                if storage.codec().is_encrypted()
                    && let Err(e) = maatwerk_core::storage::cache_key_file(
                        &data_dir,
                        &key_cache_dir(&backup_dir),
                    )
                {
                    tracing::warn!("caching the key file failed: {e}");
                }
                let w = Watcher::start(
                    storage.data_dir().clone(),
                    storage.codec().clone(),
                    WatchOptions::default(),
                    on_changes,
                );
                storage.set_observer(w.observer());
                watcher = Some(w);
                if let Err(e) = opdracht_images::remove_empty_dirs(&storage) {
                    tracing::warn!("removing empty image folders failed: {e}");
                }
                let stale =
                    maatwerk_core::presence::prune_stale(&storage, std::time::SystemTime::now());
                if stale > 0 {
                    tracing::info!("removed {stale} stale presence files");
                }
                // Decision 180: conflict copies, broken and unknown files go too.
                let odd = maatwerk_core::presence::tidy(&storage);
                if odd > 0 {
                    tracing::info!("removed {odd} unexpected presence files");
                }
                Arc::new(storage)
            })
            .map_err(|e| {
                tracing::error!("cannot open the data folder {}: {e}", data_dir.display());
                CommandError::from(e)
            });
        let outputs = OutputStore::open(output_dir).map_err(|e| {
            tracing::error!("cannot create the PDF output folder: {e}");
            CommandError::internal(format!("cannot create the PDF output folder: {e}"))
        });
        Core::with(data_dir, storage, session_file, outputs, watcher)
    }

    /// A core with nothing but the error, built without any I/O: the last resort when even
    /// [`Core::failed`] panics (review 10 n1), so no command waits forever.
    pub fn broken(error: CommandError) -> Core {
        Core::with(
            PathBuf::new(),
            Err(error.clone()),
            PathBuf::new(),
            Err(error),
            None,
        )
    }

    /// A core whose data folder could not be opened at all (a panic while opening).
    pub fn failed(
        data_dir: PathBuf,
        session_file: PathBuf,
        output_dir: PathBuf,
        error: CommandError,
    ) -> Core {
        let outputs = OutputStore::open(output_dir).map_err(|e| {
            CommandError::internal(format!("cannot create the PDF output folder: {e}"))
        });
        Core::with(data_dir, Err(error), session_file, outputs, None)
    }

    fn with(
        data_dir: PathBuf,
        storage: Result<Arc<Storage>, CommandError>,
        session_file: PathBuf,
        outputs: Result<OutputStore, CommandError>,
        watcher: Option<Watcher>,
    ) -> Core {
        let seen = if session_file.as_os_str().is_empty() {
            maatwerk_core::berichten::Seen::in_memory()
        } else {
            maatwerk_core::berichten::Seen::load(
                session_file.with_file_name("berichten-gezien.json"),
            )
        };
        Core {
            data_dir,
            source: None,
            storage,
            presence: Presence::new(),
            seen: Mutex::new(seen),
            session: LocalSession::new(session_file),
            auth: Auth::new(),
            watcher: Mutex::new(watcher),
            outputs,
            picked: Picked::default(),
            stopping: Stop::default(),
        }
    }

    pub fn storage(&self) -> Result<&Storage, CommandError> {
        self.storage.as_deref().map_err(Clone::clone)
    }

    /// Records why the data folder is where it is (for the status).
    pub fn located(mut self, source: Option<Source>) -> Core {
        self.source = source.map(DataFolderSource::from);
        self
    }

    pub fn source(&self) -> Option<DataFolderSource> {
        self.source
    }

    /// The data folder as configured (also when it could not be opened).
    pub fn data_dir(&self) -> &std::path::Path {
        &self.data_dir
    }

    /// The data folder (the opened root when it opened) and why it could not be opened.
    pub fn data_folder_status(&self) -> DataFolderStatus {
        match &self.storage {
            Ok(storage) => DataFolderStatus {
                data_dir: display_path(storage.data_dir().root()),
                error: None,
                app_version: storage.app_version().to_owned(),
                read_only: storage.read_only(),
                source: self.source,
            },
            Err(e) => DataFolderStatus {
                data_dir: display_path(&self.data_dir),
                error: Some(e.clone()),
                app_version: maatwerk_core::app_version::APP_VERSION.to_owned(),
                read_only: None,
                source: self.source,
            },
        }
    }

    pub fn outputs(&self) -> Result<&OutputStore, CommandError> {
        self.outputs.as_ref().map_err(Clone::clone)
    }

    /// Template fonts plus the system fonts, searched once on first use.
    pub fn fonts(&self) -> Arc<FontStore> {
        FontStore::shared()
    }

    pub fn picked(&self) -> &Picked {
        &self.picked
    }

    /// The year the watcher's poll covers (ADR-0003 C7); `None`: `config.json` `activeYear`.
    pub fn set_watch_year(&self, year: Option<String>) {
        if let Some(watcher) = lock(&self.watcher).as_ref() {
            watcher.set_scope_year(year);
        }
    }

    /// On window close: marks the teacher offline (`window-all-closed`). Later updates are
    /// ignored.
    pub fn mark_offline(&self) {
        if let Ok(storage) = self.storage() {
            self.presence.close(storage);
        }
    }

    /// At start, on a background thread so it never delays the start: writes a snapshot when
    /// the newest one is older than the interval in `instellingen.json` (Step 7b).
    pub fn start_snapshot(self: &Arc<Core>) {
        let core = Arc::clone(self);
        let spawned = std::thread::Builder::new()
            .name("snapshot".into())
            .spawn(move || {
                let Ok(storage) = core.storage() else { return };
                let who = maatwerk_core::machine::machine_name_or_unknown();
                match maatwerk_core::snapshots::run_if_due(
                    storage,
                    maatwerk_core::typst_svc::local_now(),
                    &who,
                    &|d| core.stopping.wait(d),
                ) {
                    Ok(outcome) => tracing::info!("snapshot: {outcome:?}"),
                    Err(e) => tracing::warn!("snapshot failed: {e}"),
                }
            });
        if let Err(e) = spawned {
            tracing::warn!("cannot start the snapshot thread: {e}");
        }
    }

    /// On quit: stops background work (a snapshot still settling releases its claim, 10 m3),
    /// marks the teacher offline and stops the watcher.
    pub fn shutdown(&self) {
        // Once: the opener thread and the `Exit` handler can both get here when the quit and
        // the open meet (review 41 n8).
        if !self.stopping.stop() {
            return;
        }
        self.mark_offline();
        let watcher = lock(&self.watcher).take();
        if let Some(watcher) = watcher {
            watcher.close();
        }
    }
}

/// Files chosen in the image dialog, by token: the absolute path never reaches the UI
/// (`pickedImages`, `main.js:243-245`). Tokens live until imported or the app quits; they are
/// random, so no earlier pick can be named by guessing (review 32 n1). AI attachment tokens
/// stay for "Opnieuw proberen", which sends the same request again.
#[derive(Default)]
pub struct Picked {
    paths: Mutex<HashMap<String, PathBuf>>,
}

impl Picked {
    pub fn add(&self, path: PathBuf) -> String {
        let token = uuid::Uuid::new_v4().simple().to_string();
        lock(&self.paths).insert(token.clone(), path);
        token
    }

    pub fn get(&self, token: &str) -> Option<PathBuf> {
        lock(&self.paths).get(token).cloned()
    }

    pub fn remove(&self, token: &str) {
        lock(&self.paths).remove(token);
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// This PC's key file copies (`<app_local_data>/sleutels`), beside the backups folder.
pub(crate) fn key_cache_dir(backup_dir: &std::path::Path) -> PathBuf {
    backup_dir.with_file_name("sleutels")
}

/// The v3 -> v4 migration at start: backup zip, convert, check, report file next to the backups.
/// An error (blocked, a claim by another PC) leaves the folder v3 and is shown at start.
fn auto_migrate(
    data_dir: &std::path::Path,
    backup_dir: &std::path::Path,
) -> maatwerk_core::Result<()> {
    use maatwerk_core::{migrate, validate};
    let now = maatwerk_core::typst_svc::local_now();
    let who = maatwerk_core::machine::machine_name_or_unknown();
    tracing::info!(
        "migrating {} to the encrypted format",
        display_path(data_dir)
    );
    let report = migrate::migrate(data_dir, Some(backup_dir), now, &who)?;
    let check = validate::validate(data_dir).ok();
    tracing::info!(
        "migration of {} from v{} done (backup {:?}, {} changes, check: {:?} errors)",
        display_path(data_dir),
        report.from_version,
        report.backup,
        report.changes.len(),
        check.as_ref().map(validate::ValidationReport::errors)
    );
    if let Err(e) = migrate::save_report(&report, check.as_ref(), &display_path(data_dir), now) {
        tracing::warn!("migration report not written: {e}");
    }
    Ok(())
}

/// Opens the located data folder (setup, off the main thread). Nothing located: first run, the
/// UI asks for the folder. A folder chosen on this PC must exist: creating it would start an
/// empty school while OneDrive is signed out or a sync has not run yet (review 16 M1). The
/// folder beside the program and `$MAATWERK_DATA_DIR` are created as before.
pub fn open_located(
    location: Option<Location>,
    session_file: PathBuf,
    output_dir: PathBuf,
    backup_dir: PathBuf,
    on_changes: impl Fn(Vec<Change>) + Send + 'static,
) -> Core {
    let Some(Location { dir, source }) = location else {
        let none = CommandError::no_data_folder();
        return Core::failed(PathBuf::new(), session_file, output_dir, none);
    };
    if source == Source::Chosen && !dir.is_dir() {
        tracing::warn!("the chosen data folder {} is missing", dir.display());
        let missing = CommandError::from(maatwerk_core::Error::NotFound {
            path: display_path(&dir),
        });
        return Core::failed(dir, session_file, output_dir, missing).located(Some(source));
    }
    Core::open(dir, session_file, output_dir, backup_dir, on_changes).located(Some(source))
}

/// The data folder and why (`data_location::locate`): `$MAATWERK_DATA_DIR`, `data/` in the
/// project folder for a debug build, the folder chosen on this PC (`local_config`), `data/`
/// beside the exe if it exists; `None` on first run.
pub fn locate_data_dir(local_config: &std::path::Path) -> Option<Location> {
    let exe = data_location::program_path(
        std::env::current_exe().unwrap_or_default(),
        std::env::var_os("APPIMAGE"),
    );
    let project =
        cfg!(debug_assertions).then(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."));
    let config = LocalConfig::load(local_config);
    data_location::locate(&Inputs {
        env_override: data_location::env_override(),
        dev_project_dir: project.as_deref(),
        chosen: config.data_dir.as_deref(),
        exe: &exe,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    fn open(data_dir: PathBuf, tmp: &std::path::Path) -> Core {
        Core::open(
            data_dir,
            tmp.join("session.json"),
            tmp.join("output"),
            tmp.join("backups"),
            |_| {},
        )
    }

    #[test]
    fn this_pc_has_a_name_on_every_platform() {
        let name =
            maatwerk_core::machine::machine_name().expect("COMPUTERNAME, scutil or /proc hostname");
        assert_eq!(name, name.trim());
    }

    /// Review 16 M1: a folder chosen on this PC that is gone (OneDrive signed out, renamed, a
    /// Linux sync not run yet) is an error to fix, never a new empty school.
    #[test]
    fn a_missing_chosen_folder_is_an_error_and_is_not_created() {
        let tmp = tempfile::tempdir().unwrap();
        let gone = tmp.path().join("OneDrive").join("Maatwerk");
        let location = Location {
            dir: gone.clone(),
            source: Source::Chosen,
        };
        let core = open_located(
            Some(location),
            tmp.path().join("session.json"),
            tmp.path().join("output"),
            tmp.path().join("backups"),
            |_| {},
        );
        let status = core.data_folder_status();
        assert_eq!(status.error.map(|e| e.code), Some(ErrorCode::NotFound));
        assert_eq!(status.source, Some(DataFolderSource::Chosen));
        assert!(!gone.exists(), "nothing created");
        assert!(!tmp.path().join("OneDrive").exists());
    }

    #[test]
    fn a_usable_data_folder_reports_no_error() {
        let tmp = tempfile::tempdir().unwrap();
        let core = open(tmp.path().join("data"), tmp.path());
        let status = core.data_folder_status();
        assert!(status.error.is_none());
        assert!(status.data_dir.ends_with("data"), "{}", status.data_dir);
        // Step 41b: a new folder is created encrypted.
        assert!(core.storage().unwrap().codec().is_encrypted());
        assert!(tmp.path().join("data/sleutels.json").is_file());
        core.shutdown();
    }

    /// Step 41b (ADR-0012 item 6): a v3 folder is migrated at the first start, after a backup.
    #[test]
    fn a_v3_folder_is_encrypted_at_start() {
        let tmp = tempfile::tempdir().unwrap();
        // The backups (`tmp/backups`) must be outside the shared folder (`tmp/shared`).
        let data = tmp.path().join("shared/data");
        std::fs::create_dir_all(data.join("gebruikers")).unwrap();
        std::fs::write(data.join("config.json"), r#"{"schema_version":3}"#).unwrap();
        std::fs::write(data.join("gebruikers/jan.json"), r#"{"id":"jan"}"#).unwrap();
        std::fs::create_dir_all(data.join("2025-2026")).unwrap();
        std::fs::write(
            data.join("2025-2026/students-2025-2026.json"),
            r#"{"students":[{"id":"1","achternaam":"Abbing","stamklas":"3a"}]}"#,
        )
        .unwrap();
        let core = open(data.clone(), tmp.path());
        let error = core.data_folder_status().error;
        assert!(error.is_none(), "{error:?}");
        let storage = core.storage().unwrap();
        assert!(storage.codec().is_encrypted());
        assert!(
            !data.join("gebruikers/jan.json").exists(),
            "no plain file left"
        );
        let jan = maatwerk_core::paths::RelPath::parse("gebruikers/jan.json").unwrap();
        assert_eq!(storage.read_json(&jan).unwrap().unwrap()["id"], "jan");
        // Step 44c: the stamklas fix ran after the migration, once.
        let students =
            maatwerk_core::paths::RelPath::parse("2025-2026/students-2025-2026.json").unwrap();
        let students = storage.read_json(&students).unwrap().unwrap();
        assert_eq!(students["students"][0]["stamklas"], "3A");
        assert!(maatwerk_core::migrate::stamklas_done(storage).unwrap());
        // Step 53d: the wiskunde subcategory fix ran too.
        assert!(maatwerk_core::migrate::wis_subs_done(storage).unwrap());
        // Step 53e: and the score number fix.
        assert!(maatwerk_core::migrate::score_numbers_done(storage).unwrap());
        // Step 54a: then the normalise run, which sets its marker.
        assert!(maatwerk_core::migrate::normalised(storage).unwrap());
        let backups: Vec<_> = std::fs::read_dir(tmp.path().join("backups"))
            .unwrap()
            .flatten()
            .collect();
        assert!(!backups.is_empty(), "a backup zip before the migration");
        core.shutdown();
    }

    /// Review 6 m6: commands wait for the core opened in the background; a panic while
    /// opening still fills the slot.
    #[test]
    fn m6_commands_wait_for_the_core_and_a_panic_still_fills_the_slot() {
        let tmp = tempfile::tempdir().unwrap();
        let slot = Arc::new(CoreSlot::default());
        assert!(slot.get().is_none());
        let (gate_tx, gate_rx) = std::sync::mpsc::channel::<()>();
        let session = tmp.path().join("session.json");
        let output = tmp.path().join("output");
        let data = tmp.path().join("data");
        let (s2, o2, d2) = (session.clone(), output.clone(), data.clone());
        slot.open_in_background(
            move || {
                gate_rx.recv().unwrap();
                panic!("slow OneDrive, then a bug");
            },
            move |e| Core::failed(d2, s2, o2, e),
            |_| {},
        );
        let waiter = {
            let slot = Arc::clone(&slot);
            std::thread::spawn(move || slot.wait().data_folder_status())
        };
        std::thread::sleep(std::time::Duration::from_millis(50));
        assert!(!waiter.is_finished(), "waits while the folder opens");
        gate_tx.send(()).unwrap();
        let status = waiter.join().unwrap();
        assert_eq!(status.error.unwrap().code, ErrorCode::Internal);
        assert_eq!(status.data_dir, display_path(&data));
    }

    /// Review 10 n1: a panic in `Core::failed` too still fills the slot (with the error).
    #[test]
    fn n1_a_panic_in_the_failed_core_still_fills_the_slot() {
        let slot = Arc::new(CoreSlot::default());
        slot.open_in_background(
            || panic!("opening panics"),
            |_| panic!("and so does the fallback"),
            |_| {},
        );
        let status = slot.wait().data_folder_status();
        assert_eq!(status.error.unwrap().code, ErrorCode::Internal);
    }

    /// Review 10 n1: a quit before the folder opened: no background work starts after it.
    #[test]
    fn n1_a_core_opened_after_quit_starts_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let slot = Arc::new(CoreSlot::default());
        slot.set_closing();
        let (tx, rx) = std::sync::mpsc::channel();
        let data = tmp.path().join("data");
        let dir = tmp.path().to_path_buf();
        slot.open_in_background(
            move || open(data, &dir),
            Core::broken,
            move |_| tx.send(()).unwrap(),
        );
        let core = slot.wait();
        assert!(
            rx.recv_timeout(Duration::from_millis(200)).is_err(),
            "`then` ran"
        );
        assert!(
            !core.stopping.wait(Duration::from_secs(5)),
            "stopped at once"
        );
    }

    /// Review 10 m3: the settle wait ends at quit.
    #[test]
    fn m3_stop_ends_a_wait() {
        let stop = Arc::new(Stop::default());
        let waiter = {
            let stop = Arc::clone(&stop);
            std::thread::spawn(move || stop.wait(Duration::from_secs(30)))
        };
        std::thread::sleep(Duration::from_millis(30));
        stop.stop();
        assert!(!waiter.join().unwrap(), "false: quitting");
        assert!(
            Stop::default().wait(Duration::from_millis(1)),
            "true: timed out, go on"
        );
    }

    /// Review 4b m5: the UI shows the reason and the folder instead of an empty app.
    #[test]
    fn an_unsupported_schema_reports_the_folder_and_the_code() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("data");
        std::fs::create_dir_all(&data).unwrap();
        std::fs::write(data.join("config.json"), r#"{"schema_version": 99}"#).unwrap();
        let core = open(data.clone(), tmp.path());
        let status = core.data_folder_status();
        let error = status.error.expect("an error");
        assert_eq!(error.code, ErrorCode::UnsupportedSchema);
        assert_eq!(error.details.found.as_deref(), Some("99"));
        assert_eq!(status.data_dir, display_path(&data));
        assert!(core.storage().is_err());
    }
}

// SPDX-License-Identifier: AGPL-3.0-or-later

//! The migration to 1.3 at start (`maatwerk_core::migrate_13`, M3 decisions 36, 65, 66) and what
//! its screen shows (board 117). It runs while the data folder opens, when every other command
//! still waits for the core, so its status is kept here and read without waiting.

use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use maatwerk_core::migrate_13::{self, Outcome, Progress, Report, Step};
use maatwerk_core::paths::display_path;
use maatwerk_core::storage::Storage;
use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Runtime, State};
use tauri_specta::Event;

use crate::commands::{blocking, require_admin};
use crate::data::{DataCheck, data_check};
use crate::error::CommandError;
use crate::state::{Shared, Stop};

type Res<T> = Result<T, CommandError>;

/// How often a PC that waits for another one looks again.
const RETRY: Duration = Duration::from_secs(5);
/// Progress within a step is shown at most this often.
const EVERY: Duration = Duration::from_millis(100);

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MigrationState {
    /// Nothing to do, or not known yet.
    #[default]
    Geen,
    Bezig,
    /// Another PC does it (`by`).
    Wachten,
    Klaar,
    /// The folder stays closed.
    Fout,
}

/// The rows of the screen, in order (`migrate_13::Step`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum MigrationStep {
    Backup,
    Vakken,
    Toetsen,
    Items,
    Controle,
}

impl From<Step> for MigrationStep {
    fn from(s: Step) -> MigrationStep {
        match s {
            Step::Backup => MigrationStep::Backup,
            Step::Vakken => MigrationStep::Vakken,
            Step::Toetsen => MigrationStep::Toetsen,
            Step::Items => MigrationStep::Items,
            Step::Controle => MigrationStep::Controle,
        }
    }
}

/// One exam in the list of old and new numbers.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MigrationNumber {
    pub year: String,
    pub heading: String,
    pub title: String,
    pub before: String,
    pub after: String,
}

/// What a finished run did.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MigrationReport {
    /// The name of the file in `snapshots/`.
    pub backup: String,
    pub groepen: u32,
    pub toetsen: u32,
    pub observaties: u32,
    pub opdrachten: u32,
    pub nummers: Vec<MigrationNumber>,
    /// To look at, a Dutch sentence each (M3 decision 87).
    pub meldingen: Vec<String>,
}

impl From<Report> for MigrationReport {
    fn from(r: Report) -> MigrationReport {
        MigrationReport {
            backup: r.backup,
            groepen: r.plan.groups.len() as u32,
            toetsen: r.plan.exams.len() as u32,
            observaties: r.plan.observaties.len() as u32,
            opdrachten: r.plan.opdrachten.len() as u32,
            nummers: (r.plan.exams.into_iter())
                .map(|e| MigrationNumber {
                    year: e.year,
                    heading: e.heading,
                    title: e.title,
                    before: e.before,
                    after: e.after,
                })
                .collect(),
            meldingen: r.plan.notices,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MigrationStatus {
    pub state: MigrationState,
    /// `bezig`, and where a `fout` stopped.
    pub step: Option<MigrationStep>,
    pub done: u32,
    pub total: u32,
    /// `wachten`: the name of the other PC.
    pub by: Option<String>,
    /// `fout`: what is wrong, one per line.
    pub errors: Vec<String>,
    /// `fout`: whether files were changed already (the next try goes on from there).
    pub begun: bool,
    /// `klaar`.
    pub report: Option<MigrationReport>,
    pub data_dir: String,
}

/// A new status of the migration.
#[derive(Debug, Clone, Serialize, Type, Event)]
#[tauri_specta(event_name = "migration:changed")]
pub struct MigrationChanged(pub MigrationStatus);

/// The status and the quit signal of the migration.
pub struct Migration {
    status: Mutex<MigrationStatus>,
    stop: Stop,
    on_change: Box<dyn Fn(&MigrationStatus) + Send + Sync>,
}

impl Default for Migration {
    fn default() -> Migration {
        Migration::new(|_| {})
    }
}

impl Migration {
    pub fn new(on_change: impl Fn(&MigrationStatus) + Send + Sync + 'static) -> Migration {
        Migration {
            status: Mutex::default(),
            stop: Stop::default(),
            on_change: Box::new(on_change),
        }
    }

    pub fn status(&self) -> MigrationStatus {
        let status = self.status.lock().unwrap_or_else(PoisonError::into_inner);
        status.clone()
    }

    /// At quit: a run that has not changed anything yet stops.
    pub fn stop(&self) {
        self.stop.stop();
    }

    fn set(&self, change: impl FnOnce(&mut MigrationStatus)) {
        let status = {
            let mut status = self.status.lock().unwrap_or_else(PoisonError::into_inner);
            change(&mut status);
            status.clone()
        };
        (self.on_change)(&status);
    }

    /// Migrates `storage` when it is in the 1.2 format, waiting for another PC that does it. An
    /// error keeps the folder closed.
    pub fn run(&self, storage: &Storage) -> Res<()> {
        let who = maatwerk_core::machine::machine_name_or_unknown();
        self.run_with(storage, |progress| {
            migrate_13::run(
                storage,
                maatwerk_core::typst_svc::local_now(),
                &who,
                &|d| self.stop.wait(d),
                progress,
            )
        })
    }

    fn run_with(
        &self,
        storage: &Storage,
        try_once: impl Fn(&mut dyn FnMut(Progress)) -> maatwerk_core::Result<Outcome>,
    ) -> Res<()> {
        if !migrate_13::needed(storage)? {
            return Ok(());
        }
        let data_dir = display_path(storage.data_dir().root());
        loop {
            self.set(|s| {
                // A PC that waited keeps its screen until its own run changes something.
                if s.state != MigrationState::Wachten {
                    s.state = MigrationState::Bezig;
                    s.step = Some(MigrationStep::Backup);
                }
                s.data_dir.clone_from(&data_dir);
            });
            let mut shown = Instant::now();
            let outcome = try_once(&mut |p| {
                let step = MigrationStep::from(p.step);
                let new = self.status().step != Some(step) || p.done == p.total;
                if new || shown.elapsed() >= EVERY {
                    shown = Instant::now();
                    self.set(|s| {
                        s.state = MigrationState::Bezig;
                        (s.step, s.by) = (Some(step), None);
                        (s.done, s.total) = (p.done as u32, p.total as u32);
                    });
                }
            });
            match outcome {
                Ok(Outcome::NotNeeded) => {
                    // The other PC finished it.
                    self.set(|s| *s = MigrationStatus::default());
                    return Ok(());
                }
                Ok(Outcome::Done(report)) => {
                    tracing::info!(
                        "migrated to 1.3, backup {}, {} notices",
                        report.backup,
                        report.plan.notices.len()
                    );
                    self.set(|s| {
                        s.state = MigrationState::Klaar;
                        s.report = Some((*report).into());
                    });
                    return Ok(());
                }
                Ok(Outcome::Busy(by)) => {
                    self.set(|s| {
                        s.state = MigrationState::Wachten;
                        (s.step, s.by) = (None, Some(by));
                    });
                    if !self.stop.wait(RETRY) {
                        return Err(CommandError::migration("Maatwerk wordt afgesloten."));
                    }
                }
                Ok(Outcome::Stopped) => {
                    return Err(CommandError::migration("Maatwerk wordt afgesloten."));
                }
                Ok(Outcome::Blocked(errors)) => return Err(self.fail(errors, false)),
                Err(e) => {
                    return Err(self.fail(vec![e.to_string()], migrate_13::begun(storage)));
                }
            }
        }
    }

    fn fail(&self, errors: Vec<String>, begun: bool) -> CommandError {
        tracing::error!("the migration to 1.3 failed: {}", errors.join("; "));
        let error = CommandError::migration(errors.join("\n"));
        self.set(|s| {
            s.state = MigrationState::Fout;
            (s.errors, s.begun) = (errors, begun);
        });
        error
    }

    /// The folder of a failed migration. The screen's buttons work before anyone can log in, so
    /// only then.
    fn failed_folder(&self) -> Res<PathBuf> {
        let status = self.status();
        if status.state != MigrationState::Fout {
            return Err(maatwerk_core::Error::Forbidden {
                message: "Dit kan alleen als het bijwerken niet is gelukt.".into(),
            }
            .into());
        }
        Ok(PathBuf::from(status.data_dir))
    }
}

/// The migration to 1.3 as it is now; does not wait for the data folder.
#[tauri::command]
#[specta::specta]
pub fn migration_status(state: State<'_, Shared>) -> MigrationStatus {
    state.migration.status()
}

/// What the migration of this folder did, to look up later (Instellingen › Snapshots, M3 decision
/// 87); `null` for a folder that started in 1.3. The admin only.
#[tauri::command]
#[specta::specta]
pub async fn migration_report(state: State<'_, Shared>) -> Res<Option<MigrationReport>> {
    blocking(state, |c| {
        require_admin(c)?;
        Ok(migrate_13::finished(c.storage()?)?.map(Into::into))
    })
    .await
}

/// "Gegevenscontrole" on the screen of a failed migration.
#[tauri::command]
#[specta::specta]
pub async fn migration_check(state: State<'_, Shared>) -> Res<DataCheck> {
    let folder = state.migration.failed_folder()?;
    tauri::async_runtime::spawn_blocking(move || {
        Ok(data_check(maatwerk_core::validate::validate(&folder)?))
    })
    .await
    .map_err(|e| CommandError::internal(format!("blocking task failed: {e}")))?
}

/// "Map openen" on the screen of a failed migration.
#[tauri::command]
#[specta::specta]
pub async fn migration_open_folder<R: Runtime>(
    state: State<'_, Shared>,
    app: AppHandle<R>,
) -> Res<()> {
    let folder = state.migration.failed_folder()?;
    crate::render::open_with_os(app, folder).await
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::sync::Arc;

    use super::*;

    /// A folder that still has `schema_version` 4.
    fn old_folder() -> (tempfile::TempDir, Storage) {
        let tmp = tempfile::tempdir().unwrap();
        let mut storage = Storage::open(tmp.path().join("data")).unwrap();
        storage.seed_initial_data().unwrap();
        let rel = maatwerk_core::paths::RelPath::parse("config.json").unwrap();
        let mut config = storage.read_json(&rel).unwrap().unwrap();
        config["schema_version"] = 4.into();
        storage
            .write_json(&rel, &config, maatwerk_core::storage::Expect::Any)
            .unwrap();
        (tmp, storage)
    }

    fn watched() -> (Migration, Arc<Mutex<Vec<MigrationState>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = Arc::clone(&seen);
        let m = Migration::new(move |s| log.lock().unwrap().push(s.state));
        (m, seen)
    }

    #[test]
    fn a_new_folder_shows_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let mut storage = Storage::open(tmp.path().join("data")).unwrap();
        storage.seed_initial_data().unwrap();
        let (m, seen) = watched();
        m.run(&storage).unwrap();
        assert!(seen.lock().unwrap().is_empty());
        assert_eq!(m.status(), MigrationStatus::default());
    }

    #[test]
    fn a_failed_run_keeps_the_errors_and_opens_its_buttons() {
        let (_tmp, storage) = old_folder();
        let (m, _) = watched();
        assert!(m.failed_folder().is_err());
        let e = m
            .run_with(&storage, |_| {
                Ok(Outcome::Blocked(vec!["a".into(), "b".into()]))
            })
            .unwrap_err();
        assert_eq!(e.code, crate::error::ErrorCode::Migration);
        let status = m.status();
        assert_eq!(status.state, MigrationState::Fout);
        assert_eq!(status.errors, ["a", "b"]);
        assert!(!status.begun);
        assert!(m.failed_folder().unwrap().ends_with("data"));
    }

    /// Review M3.2 m2: also when this try failed at its first step, or its screen waited.
    #[test]
    fn an_error_says_whether_files_can_have_changed() {
        let (_tmp, storage) = old_folder();
        let fails =
            |_: &mut dyn FnMut(Progress)| Err(maatwerk_core::Error::NotFound { path: "x".into() });
        let m = Migration::default();
        m.run_with(&storage, fails).unwrap_err();
        assert!(!m.status().begun);

        // An earlier try stored its plan and stopped halfway.
        let rel = maatwerk_core::paths::RelPath::parse("snapshots/migratie-1.3.json").unwrap();
        let state = serde_json::json!({ "plan": {} });
        storage
            .write_json(&rel, &state, maatwerk_core::storage::Expect::Any)
            .unwrap();
        let m = Migration::default();
        m.run_with(&storage, fails).unwrap_err();
        assert!(m.status().begun);
        assert_eq!(m.status().step, Some(MigrationStep::Backup));
    }

    #[test]
    fn a_pc_that_waits_stops_at_quit() {
        let (_tmp, storage) = old_folder();
        let (m, seen) = watched();
        m.stop();
        m.run_with(&storage, |_| Ok(Outcome::Busy("LOK-214".into())))
            .unwrap_err();
        assert_eq!(m.status().by.as_deref(), Some("LOK-214"));
        assert_eq!(
            *seen.lock().unwrap(),
            [MigrationState::Bezig, MigrationState::Wachten]
        );
    }

    #[test]
    fn a_finished_run_reports_the_numbers() {
        let (_tmp, storage) = old_folder();
        let m = Migration::default();
        let report = RefCell::new(Some(Report {
            backup: "voor-1.3.zip".into(),
            plan: migrate_13::Plan {
                notices: vec!["Let op.".into()],
                ..Default::default()
            },
        }));
        m.run_with(&storage, |_| {
            Ok(Outcome::Done(Box::new(report.take().unwrap())))
        })
        .unwrap();
        let status = m.status();
        assert_eq!(status.state, MigrationState::Klaar);
        let report = status.report.unwrap();
        assert_eq!(report.backup, "voor-1.3.zip");
        assert_eq!(report.meldingen, ["Let op."]);
    }
}

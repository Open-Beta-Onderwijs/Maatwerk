// SPDX-License-Identifier: AGPL-3.0-or-later

//! Data format commands (Step 7a): the admin's data check (`validate-data`) and the integrity
//! stamps (ADR-0003 C1, C19). Not reference methods. The migration offered on the startup screen
//! went in step 54b.

use std::path::{Path, PathBuf};

use maatwerk_core::data_location::{self, LOCAL_CONFIG_FILE, LocalConfig};
use maatwerk_core::paths::display_path;
use maatwerk_core::validate::{self, IssueKind, Severity};
use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State, Window};
use tauri_plugin_dialog::DialogExt;

use crate::commands::{Res, access, blocking, rel, require_admin, require_login, require_vak};
use crate::error::CommandError;
use crate::state::{DataFolderSource, Shared};

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DataCheck {
    pub files_checked: u32,
    pub issues: Vec<DataIssue>,
}

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DataIssue {
    /// `error` or `warning`.
    pub severity: String,
    /// `version`, `corrupt`, `stamp`, `tampered`, `shape`, `placement`, `reference`, `stray`.
    pub kind: String,
    pub path: String,
    /// Dutch.
    pub message: String,
}

fn camel<T: Serialize>(v: T) -> String {
    serde_json::to_value(v)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_default()
}

pub(crate) fn data_check(report: validate::ValidationReport) -> DataCheck {
    DataCheck {
        files_checked: report.files_checked as u32,
        issues: report
            .issues
            .into_iter()
            .map(|i| DataIssue {
                severity: camel::<Severity>(i.severity),
                kind: camel::<IssueKind>(i.kind),
                path: i.path,
                message: i.message,
            })
            .collect(),
    }
}

/// `validate-data` on the open data folder (admin screen).
#[tauri::command]
#[specta::specta]
pub async fn validate_data_folder(state: State<'_, Shared>) -> Res<DataCheck> {
    blocking(state, move |c| {
        // Every file's state, every vak (step 55a.3).
        require_admin(c)?;
        let storage = c.storage()?;
        let root = storage.data_dir().root().to_path_buf();
        // Decision 180: problem files in aanwezigheid/ are deleted, not reported.
        let report = maatwerk_core::presence::tidy_report(storage, validate::validate(&root)?);
        Ok(data_check(report))
    })
    .await
}

/// One PO that uses a rubric (step 21). The bindings' copy of `maatwerk_core::rubrics::RubricUse`:
/// the core has no specta (review 21 n8 keeps it, with a `From`).
#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RubricUse {
    pub year: String,
    pub exam_id: String,
    pub naam: String,
    /// The PO's jaarlaag and schoolsoorten, which stay in the rubric (step 41).
    pub jaarlaag: String,
    pub schoolsoort: Vec<String>,
}

impl From<maatwerk_core::rubrics::RubricUse> for RubricUse {
    fn from(u: maatwerk_core::rubrics::RubricUse) -> Self {
        Self {
            year: u.year,
            exam_id: u.exam_id,
            naam: u.naam,
            jaarlaag: u.jaarlaag,
            schoolsoort: u.schoolsoort,
        }
    }
}

/// Whether any student has data for the exam (step 41, `maatwerk_core::locks::has_data`): the
/// same rule the write guards use. An unreadable score file is an `edit_locked` error.
#[tauri::command]
#[specta::specta]
pub async fn exam_has_data(
    state: State<'_, Shared>,
    year: String,
    vak: String,
    exam_id: String,
) -> Res<bool> {
    blocking(state, move |c| {
        require_vak(c, &vak)?;
        Ok(maatwerk_core::locks::exam_has_data(
            c.storage()?,
            &year,
            &vak,
            &exam_id,
        )?)
    })
    .await
}

/// Saves a herkansing family at once (step 41, decision 5): the original and every attempt,
/// each with its own `_meta.rev` as the version the edit started from. Returns the saved exams
/// (attempts first, the original last). See `maatwerk_core::locks::save_exam_family`.
#[tauri::command]
#[specta::specta]
pub async fn save_exam_family(
    state: State<'_, Shared>,
    year: String,
    exams: Vec<serde_json::Value>,
) -> Res<Vec<serde_json::Value>> {
    blocking(state, move |c| {
        Ok(maatwerk_core::locks::save_exam_family_as(
            c.storage()?,
            c.auth.current().as_ref(),
            &year,
            &exams,
            std::time::SystemTime::now(),
        )?)
    })
    .await
}

/// The students with data in the school year, in any vak (step 41: who cannot be deleted).
#[tauri::command]
#[specta::specta]
pub async fn students_with_data(state: State<'_, Shared>, year: String) -> Res<Vec<String>> {
    blocking(state, move |c| {
        let ids = maatwerk_core::locks::students_with_data_for(c.storage()?, &access(c)?, &year)?;
        Ok(ids.into_iter().collect())
    })
    .await
}

/// Per rubric id, the PO's in any school year that use it ("In gebruik bij n PO's"; decision 20
/// locks max and soort while this is not empty).
#[tauri::command]
#[specta::specta]
pub async fn rubric_usage(
    state: State<'_, Shared>,
) -> Res<std::collections::BTreeMap<String, Vec<RubricUse>>> {
    blocking(state, move |c| {
        let used = maatwerk_core::rubrics::usage_for(c.storage()?, &require_login(c)?)?;
        Ok(used
            .into_iter()
            .map(|(id, uses)| (id, uses.into_iter().map(RubricUse::from).collect()))
            .collect())
    })
    .await
}

/// Everything the list screens show for one school year and vak (step 38,
/// `maatwerk_core::numbers`): cards, Verzamelkaarten, group statistics, shown r/SE under the
/// school's Cijfergemiddelden. Typed in the UI as `VakNumbers` (`ui/src/domain/numbers.ts`).
#[tauri::command]
#[specta::specta]
pub async fn vak_numbers(
    state: State<'_, Shared>,
    year: String,
    vak: String,
) -> Res<serde_json::Value> {
    blocking(state, move |c| {
        require_vak(c, &vak)?;
        let numbers = maatwerk_core::numbers::vak_numbers(c.storage()?, &year, &vak)?;
        serde_json::to_value(numbers).map_err(|e| CommandError::internal(e.to_string()))
    })
    .await
}

/// Where every observatie is used, in every vak and year (decision 217): only the scopes the
/// Observaties tab's Toets/PO lock, delete guard and kept chips need, never another vak's exams
/// or rubrics themselves. Typed in the UI as `ObsUsage` (`ui/src/domain/obs-locks.ts`).
#[tauri::command]
#[specta::specta]
pub async fn observatie_usage(state: State<'_, Shared>) -> Res<serde_json::Value> {
    blocking(state, move |c| {
        require_login(c)?;
        let usage = maatwerk_core::locks::usage::observatie_usage(c.storage()?)?;
        serde_json::to_value(usage).map_err(|e| CommandError::internal(e.to_string()))
    })
    .await
}

/// Bijlage VI and the vak pairs that never go together, for Instellingen › Vakken and
/// Combinatievakken (M3 decisions 33, 61). Shipped with the app, nothing of the school. Typed in the
/// UI as `VakCatalogue` (`ui/src/domain/vak-catalogue.ts`).
#[tauri::command]
#[specta::specta]
pub async fn vak_catalogue() -> Res<serde_json::Value> {
    let view = maatwerk_core::vakken::catalogue::catalogue().view();
    serde_json::to_value(view).map_err(|e| CommandError::internal(e.to_string()))
}

/// The new toetsnummers of this school year when `school.json` becomes `school`, or those that put
/// double numbers right (`school` null): the list to confirm (M3 decision 90). Writes nothing.
/// Typed in the UI as `HernummerPlan`.
#[tauri::command]
#[specta::specta]
pub async fn renumber_plan(
    state: State<'_, Shared>,
    school: Option<serde_json::Value>,
) -> Res<serde_json::Value> {
    blocking(state, move |c| {
        let plan = maatwerk_core::renumber::plan(
            c.storage()?,
            c.auth.current().as_ref(),
            school.as_ref(),
            std::time::SystemTime::now(),
        )?;
        serde_json::to_value(plan).map_err(|e| CommandError::internal(e.to_string()))
    })
    .await
}

/// Saves `school` and the confirmed numbers; nothing when `controle` is no longer that of the list
/// (then the new list comes back). Typed in the UI as `HernummerUitkomst`.
#[tauri::command]
#[specta::specta]
pub async fn renumber_apply(
    state: State<'_, Shared>,
    school: Option<serde_json::Value>,
    controle: String,
) -> Res<serde_json::Value> {
    blocking(state, move |c| {
        let done = maatwerk_core::renumber::apply(
            c.storage()?,
            c.auth.current().as_ref(),
            school.as_ref(),
            &controle,
            std::time::SystemTime::now(),
        )?;
        serde_json::to_value(done).map_err(|e| CommandError::internal(e.to_string()))
    })
    .await
}

/// What uses each vak and sectie, over every year (M3 decision 70): counts only, for the admin's
/// Instellingen › Vakken and Secties. Typed in the UI as `SchoolUsage`.
#[tauri::command]
#[specta::specta]
pub async fn school_usage(state: State<'_, Shared>) -> Res<serde_json::Value> {
    blocking(state, move |c| {
        require_admin(c)?;
        let usage = maatwerk_core::locks::school::school_usage(c.storage()?)?;
        serde_json::to_value(usage).map_err(|e| CommandError::internal(e.to_string()))
    })
    .await
}

/// Encrypted files that did not open since start ("Gewijzigd buiten Maatwerk", ADR-0012 item 7):
/// listings skip them and writes to them are refused until the admin restores them.
#[tauri::command]
#[specta::specta]
pub async fn tampered_files(state: State<'_, Shared>) -> Res<Vec<String>> {
    blocking(state, move |c| {
        // Only paths the session may read (step 55a.3; score paths hold student ids).
        let (storage, access) = (c.storage()?, require_login(c)?);
        Ok(access.visible_unreadable(storage, storage.tampered_files())?)
    })
    .await
}

/// "Accepteren": re-stamps the file as it is now.
#[tauri::command]
#[specta::specta]
pub async fn accept_stamp(state: State<'_, Shared>, rel_path: String) -> Res<()> {
    blocking(state, move |c| {
        require_admin(c)?;
        let rel = rel(&rel_path)?;
        if rel.extension().as_deref() != Some("json") {
            return Err(maatwerk_core::Error::InvalidPath {
                path: rel_path,
                reason: "only JSON files carry a stamp",
            }
            .into());
        }
        Ok(c.storage()?.accept_stamp(&rel)?)
    })
    .await
}

/// `local-config.json` in the app's config folder (beside `session.json`), local to this PC.
pub(crate) fn local_config_path(app: &AppHandle) -> Res<PathBuf> {
    // The local (not roaming) folder: the choice is for this PC only (review 16 n6).
    app.path()
        .app_local_data_dir()
        .map(|d| d.join(LOCAL_CONFIG_FILE))
        .map_err(|e| CommandError::internal(format!("no local app folder: {e}")))
}

/// The folder the teacher picked, as `choose_data_folder` reports it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChosenFolder {
    /// The data folder, for display.
    pub dir: String,
    /// The folder is empty: nothing is stored yet. The UI asks whether to start a new school
    /// there and then calls `start_new_data_folder` (review 1.0 M1).
    pub empty: bool,
}

/// The empty folder `choose_data_folder` picked last, waiting for `start_new_data_folder`: the
/// path never comes back from the UI.
#[derive(Default)]
pub struct PendingFolder(std::sync::Mutex<Option<PathBuf>>);

impl PendingFolder {
    fn set(&self, dir: Option<PathBuf>) {
        *self
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = dir;
    }

    fn take(&self) -> Option<PathBuf> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .take()
    }
}

/// Opens the folder dialog and stores the chosen data folder on this PC (step 16a); `null` if
/// cancelled. The UI restarts the app afterwards. Refused when `$MAATWERK_DATA_DIR` or a dev
/// build fixes the folder. An empty folder is not stored but kept for `start_new_data_folder`:
/// a shared folder that has not synced yet looks empty too (review 1.0 M1).
#[tauri::command]
#[specta::specta]
pub async fn choose_data_folder(
    state: State<'_, Shared>,
    pending: State<'_, PendingFolder>,
    app: AppHandle,
    window: Window,
) -> Res<Option<ChosenFolder>> {
    let source = blocking(state, |c| Ok(c.source())).await?;
    if matches!(source, Some(DataFolderSource::Env | DataFolderSource::Dev)) {
        return Err(maatwerk_core::Error::InvalidArgument {
            message: "De gegevensmap ligt vast (MAATWERK_DATA_DIR of een ontwikkelversie)."
                .to_owned(),
        }
        .into());
    }
    pending.set(None);
    let config = local_config_path(&app)?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Gegevensmap van Maatwerk kiezen")
            .set_parent(&window)
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| CommandError::internal(format!("dialog task failed: {e}")))?;
    let Some(picked) = picked.and_then(|p| p.into_path().ok()) else {
        return Ok(None);
    };
    let choice = tauri::async_runtime::spawn_blocking(move || save_choice(&config, &picked))
        .await
        .map_err(|e| CommandError::internal(format!("blocking task failed: {e}")))??;
    let dir = display_path(choice.dir());
    Ok(Some(match choice {
        Choice::Saved(_) => ChosenFolder { dir, empty: false },
        Choice::Empty(path) => {
            pending.set(Some(path));
            ChosenFolder { dir, empty: true }
        }
    }))
}

/// "Nieuwe gegevens beginnen": stores the empty folder `choose_data_folder` picked last as this
/// PC's data folder, confirmed as new, so the next start seeds it (review 1.0 M1). Refused when
/// no empty folder was picked or it is no longer empty (it synced meanwhile).
#[tauri::command]
#[specta::specta]
pub async fn start_new_data_folder(
    pending: State<'_, PendingFolder>,
    app: AppHandle,
) -> Res<String> {
    let config = local_config_path(&app)?;
    let Some(dir) = pending.take() else {
        return Err(maatwerk_core::Error::InvalidArgument {
            message: "Kies eerst een lege map.".to_owned(),
        }
        .into());
    };
    let dir = tauri::async_runtime::spawn_blocking(move || save_new(&config, &dir))
        .await
        .map_err(|e| CommandError::internal(format!("blocking task failed: {e}")))??;
    Ok(display_path(&dir))
}

/// What [`save_choice`] did with a picked folder.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Choice {
    /// A data folder: stored in the local config.
    Saved(PathBuf),
    /// An empty folder: nothing stored ([`save_new`] after the teacher's confirmation).
    Empty(PathBuf),
}

impl Choice {
    fn dir(&self) -> &Path {
        match self {
            Choice::Saved(dir) | Choice::Empty(dir) => dir,
        }
    }
}

/// Checks the picked folder (`data_location::check_chosen`) and stores the data folder it
/// stands for in the local config; an empty folder is only reported.
pub(crate) fn save_choice(config: &Path, picked: &Path) -> Res<Choice> {
    let dir = data_location::check_chosen(picked)?;
    if data_location::is_empty_folder(&dir)? {
        return Ok(Choice::Empty(dir));
    }
    let mut local = LocalConfig::load(config);
    local.data_dir = Some(dir.clone());
    local.new_data_dir = None;
    local.save(config)?;
    tracing::info!("data folder chosen: {}", dir.display());
    Ok(Choice::Saved(dir))
}

/// Stores the empty folder `dir` as the data folder, confirmed as new.
pub(crate) fn save_new(config: &Path, dir: &Path) -> Res<PathBuf> {
    let dir = data_location::check_chosen(dir)?;
    if !data_location::is_empty_folder(&dir)? {
        return Err(maatwerk_core::Error::InvalidArgument {
            message: "Deze map is niet meer leeg. Kies de map opnieuw.".to_owned(),
        }
        .into());
    }
    let mut local = LocalConfig::load(config);
    local.data_dir = Some(dir.clone());
    local.new_data_dir = Some(dir.clone());
    local.save(config)?;
    tracing::info!("new data folder chosen: {}", dir.display());
    Ok(dir)
}

#[cfg(test)]
mod choose_tests {
    use super::*;
    use crate::error::ErrorCode;

    #[test]
    fn a_choice_is_stored_and_a_wrong_folder_is_refused() {
        let tmp = tempfile::tempdir().unwrap();
        let config = tmp.path().join("cfg").join(LOCAL_CONFIG_FILE);
        let shared = tmp.path().join("gedeeld");
        std::fs::create_dir_all(shared.join("data").join("gebruikers")).unwrap();
        assert_eq!(
            save_choice(&config, &shared).unwrap(),
            Choice::Saved(shared.join("data"))
        );
        assert_eq!(
            LocalConfig::load(&config).data_dir,
            Some(shared.join("data"))
        );

        let other = tmp.path().join("anders");
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(other.join("brief.txt"), b"").unwrap();
        let err = save_choice(&config, &other).unwrap_err();
        assert_eq!(err.code, ErrorCode::InvalidArgument);
        assert_eq!(
            LocalConfig::load(&config).data_dir,
            Some(shared.join("data")),
            "a refused folder keeps the earlier choice"
        );
    }

    /// Review 1.0 M1: an empty folder is stored only after the confirmation, marked as new; a
    /// folder that synced meanwhile is refused then.
    #[test]
    fn review_1_0_m1_an_empty_folder_needs_the_confirmation() {
        let tmp = tempfile::tempdir().unwrap();
        let config = tmp.path().join("cfg").join(LOCAL_CONFIG_FILE);
        let empty = tmp.path().join("leeg");
        std::fs::create_dir_all(&empty).unwrap();
        assert_eq!(
            save_choice(&config, &empty).unwrap(),
            Choice::Empty(empty.clone())
        );
        assert_eq!(
            LocalConfig::load(&config),
            LocalConfig::default(),
            "nothing stored"
        );

        assert_eq!(save_new(&config, &empty).unwrap(), empty);
        let local = LocalConfig::load(&config);
        assert_eq!(local.data_dir.as_ref(), Some(&empty));
        assert_eq!(local.new_data_dir.as_ref(), Some(&empty));

        // Choosing a data folder drops the confirmation.
        let shared = tmp.path().join("gedeeld");
        std::fs::create_dir_all(&shared).unwrap();
        std::fs::write(shared.join("config.json"), b"{}").unwrap();
        save_choice(&config, &shared).unwrap();
        assert_eq!(LocalConfig::load(&config).new_data_dir, None);

        std::fs::write(empty.join("config.json"), b"{}").unwrap();
        let err = save_new(&config, &empty).unwrap_err();
        assert_eq!(err.code, ErrorCode::InvalidArgument);
        assert_eq!(LocalConfig::load(&config).data_dir, Some(shared));
    }
}

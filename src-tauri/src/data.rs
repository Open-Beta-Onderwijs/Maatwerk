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

use crate::commands::{Res, blocking, rel, require_admin, require_login, require_vak};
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

fn data_check(report: validate::ValidationReport) -> DataCheck {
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
        // Every exam of the family as a write of its own (step 55a.3: the login vak's).
        let (storage, session) = (c.storage()?, c.auth.current());
        for exam in &exams {
            let id = exam
                .get("id")
                .and_then(serde_json::Value::as_str)
                .unwrap_or("");
            let rel = rel(&format!("{year}/exams/{id}.json"))?;
            maatwerk_core::rights::check_json_write(storage, session.as_ref(), &rel, Some(exam))?;
        }
        let user = session.map(|s| s.user_id);
        Ok(maatwerk_core::locks::save_exam_family(
            c.storage()?,
            &year,
            &exams,
            user.as_deref(),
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
        // Every vak's score folders (ids only): the group edit of the bestuur, the admin's
        // student delete (step 55a.3).
        let access = require_login(c)?;
        if !matches!(
            access.role(),
            Some(maatwerk_core::rights::Role::Beheer | maatwerk_core::rights::Role::Bestuur(_))
        ) {
            return Err(maatwerk_core::Error::Forbidden {
                message: "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder mag \
                          dit."
                    .into(),
            }
            .into());
        }
        Ok(
            maatwerk_core::locks::students_with_data(c.storage()?, &year)?
                .into_iter()
                .collect(),
        )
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
        // Only the PO's the session may read (step 55a.3: the login vak's).
        let (storage, access) = (c.storage()?, require_login(c)?);
        let mut out = std::collections::BTreeMap::new();
        for (id, uses) in maatwerk_core::rubrics::usage(storage)? {
            let mut kept = vec![];
            for u in uses {
                let path = format!("{}/exams/{}.json", u.year, u.exam_id);
                let exam = rel(&path)
                    .ok()
                    .and_then(|r| storage.read_json(&r).ok().flatten());
                if exam.is_some() && access.may_read(storage, &path, exam.as_ref())? {
                    kept.push(RubricUse::from(u));
                }
            }
            if !kept.is_empty() {
                out.insert(id, kept);
            }
        }
        Ok(out)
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

/// Encrypted files that did not open since start ("Gewijzigd buiten Maatwerk", ADR-0012 item 7):
/// listings skip them and writes to them are refused until the admin restores them.
#[tauri::command]
#[specta::specta]
pub async fn tampered_files(state: State<'_, Shared>) -> Res<Vec<String>> {
    blocking(state, move |c| {
        // Only paths the session may read (step 55a.3; score paths hold student ids).
        let (storage, access) = (c.storage()?, require_login(c)?);
        let mut out = vec![];
        for path in storage.tampered_files() {
            if access.may_read(storage, &path, None)? {
                out.push(path);
            }
        }
        Ok(out)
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

/// Opens the folder dialog and stores the chosen data folder on this PC (step 16a); `null` if
/// cancelled. The UI restarts the app afterwards. Refused when `$MAATWERK_DATA_DIR` or a dev
/// build fixes the folder.
#[tauri::command]
#[specta::specta]
pub async fn choose_data_folder(
    state: State<'_, Shared>,
    app: AppHandle,
    window: Window,
) -> Res<Option<String>> {
    let source = blocking(state, |c| Ok(c.source())).await?;
    if matches!(source, Some(DataFolderSource::Env | DataFolderSource::Dev)) {
        return Err(maatwerk_core::Error::InvalidArgument {
            message: "De gegevensmap ligt vast (MAATWERK_DATA_DIR of een ontwikkelversie)."
                .to_owned(),
        }
        .into());
    }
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
    let dir = tauri::async_runtime::spawn_blocking(move || save_choice(&config, &picked))
        .await
        .map_err(|e| CommandError::internal(format!("blocking task failed: {e}")))??;
    Ok(Some(display_path(&dir)))
}

/// Checks the picked folder (`data_location::check_chosen`) and stores the data folder it
/// stands for in the local config.
pub(crate) fn save_choice(config: &Path, picked: &Path) -> Res<PathBuf> {
    let dir = data_location::check_chosen(picked)?;
    let mut local = LocalConfig::load(config);
    local.data_dir = Some(dir.clone());
    local.save(config)?;
    tracing::info!("data folder chosen: {}", dir.display());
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
        assert_eq!(save_choice(&config, &shared).unwrap(), shared.join("data"));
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
}

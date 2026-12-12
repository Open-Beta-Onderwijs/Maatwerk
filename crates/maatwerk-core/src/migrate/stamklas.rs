// SPDX-License-Identifier: AGPL-3.0-or-later

//! One-time data fix: stored stamklassen in upper case (step 44c, PLAN-2 decision 108: "3a" and
//! "3A" are the stamklas "3A"). Not a format step (user, 2026-12-02): `schema_version` stays 4
//! and older apps can read the result, but `minAppVersion` rises to this app's version so an
//! older app (which writes lower case again) opens the folder read-only. Runs at start on an
//! encrypted folder, through [`Storage`] (encrypted, CAS), in this order:
//!
//! 1. Nothing to do when `config.json` has [`STAMKLAS_MARKER`] or is missing (not synced yet),
//!    or this app may not write.
//! 2. **Claim** `migratie.json`, as the v4 step (another PC's fresh claim blocks).
//! 3. **Backup zip** of the folder outside it, when a stamklas will change.
//! 4. **`minAppVersion`** raised to this app's version.
//! 5. **Students files**, one per school year, each rewritten when a stamklas changes.
//! 6. **Marker** in `config.json`, then the claim is removed.
//!
//! Every step is safe to repeat, so a crash only means the next start continues. Removed with
//! the other migrations in step 49b.

use std::path::Path;
use std::time::SystemTime;

use serde::Serialize;
use serde_json::Value;
use time::OffsetDateTime;

use super::v4::{CLAIM_FILE, claim};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::storage::{Expect, Storage, stamp_meta};

/// `config.json` field set once the stamklassen are upper case.
pub const STAMKLAS_MARKER: &str = "stamklasUpper";

/// How often a write that lost a race (CAS) is tried again.
const ATTEMPTS: usize = 5;

/// What the fix did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StamklasFix {
    /// The backup zip, when a stamklas changed.
    pub backup: Option<String>,
    /// Per changed students file: its path and the number of students whose stamklas changed.
    pub files: Vec<(String, usize)>,
}

/// Whether `config.json` says the fix is done.
pub fn stamklas_done(storage: &Storage) -> Result<bool> {
    let config = storage.read_json(&RelPath::parse("config.json")?)?;
    Ok(config
        .as_ref()
        .and_then(|c| c.get(STAMKLAS_MARKER))
        .and_then(Value::as_bool)
        .unwrap_or(false))
}

/// Runs the fix (steps 1-6 above) on the folder of `storage`. `backup_dir` gets the backup zip
/// (outside the shared folder, as for the migrations); `who` names this PC in the claim. `None`
/// when there was nothing to do (done before, or a read-only app).
pub fn uppercase_stamklassen(
    storage: &Storage,
    backup_dir: &Path,
    who: &str,
    now: OffsetDateTime,
) -> Result<Option<StamklasFix>> {
    if storage.read_only().is_some() || stamklas_done(storage)? {
        return Ok(None);
    }
    // No `config.json` yet (still syncing): the marker has nowhere to go, so wait for a later
    // start instead of running every time (review 44c m2).
    if storage
        .read_json(&RelPath::parse("config.json")?)?
        .is_none()
    {
        return Ok(None);
    }
    let root = storage.data_dir().root().to_path_buf();
    let years = storage.try_list_years()?;
    let changes_any = years.iter().try_fold(false, |any, year| {
        Ok::<_, Error>(any || stamklas_changes(storage, year)? > 0)
    })?;
    claim(&root, who, now)?;
    let mut fix = StamklasFix::default();
    if changes_any {
        let version = super::folder_version(&root)?;
        let zip = super::backup::write(&root, backup_dir, version, now)?;
        fix.backup = Some(crate::paths::display_path(&zip));
    }
    crate::rubrics::ensure_min_app_version(storage, crate::app_version::APP_VERSION)?;
    for year in &years {
        let changed = fix_year(storage, year)?;
        if changed > 0 {
            fix.files.push((students_rel(year), changed));
        }
    }
    update(storage, "config.json", |config| {
        let already = config.get(STAMKLAS_MARKER) == Some(&Value::Bool(true));
        config.insert(STAMKLAS_MARKER.into(), Value::Bool(true));
        usize::from(!already)
    })?;
    super::remove_file(&root.join(CLAIM_FILE)).map_err(|e| Error::io(CLAIM_FILE, e))?;
    tracing::info!("stamklassen upper case: {:?}", fix.files);
    Ok(Some(fix))
}

fn students_rel(year: &str) -> String {
    format!("{year}/students-{year}.json")
}

/// The number of students of `year` whose stamklas is not upper case yet.
fn stamklas_changes(storage: &Storage, year: &str) -> Result<usize> {
    let rel = RelPath::parse(&students_rel(year))?;
    let Some(Value::Object(mut file)) = storage.read_json(&rel)? else {
        return Ok(0);
    };
    Ok(upper(&mut file))
}

/// Upper-cases the stamklas of every student in a students file; returns how many changed.
pub(super) fn upper(file: &mut serde_json::Map<String, Value>) -> usize {
    let Some(Value::Array(students)) = file.get_mut("students") else {
        return 0;
    };
    let mut changed = 0;
    for student in students {
        if let Some(Value::String(klas)) = student.get_mut("stamklas") {
            let up = klas.trim().to_uppercase();
            if up != *klas {
                *klas = up;
                changed += 1;
            }
        }
    }
    changed
}

/// Step 5 for one school year; returns how many students changed.
fn fix_year(storage: &Storage, year: &str) -> Result<usize> {
    update(storage, &students_rel(year), upper)
}

/// Reads the JSON object at `rel`, applies `change` and writes it back (CAS, stamped by the app,
/// not a teacher) when it reports a change. A missing file or another shape is left alone.
/// Returns what `change` returned.
pub(super) fn update(
    storage: &Storage,
    rel: &str,
    change: impl Fn(&mut serde_json::Map<String, Value>) -> usize,
) -> Result<usize> {
    let rel = RelPath::parse(rel)?;
    for _ in 0..ATTEMPTS {
        let Some(read) = storage.read_json_versioned(&rel)? else {
            return Ok(0);
        };
        let Value::Object(mut obj) = read.data.clone() else {
            return Ok(0);
        };
        let n = change(&mut obj);
        if n == 0 {
            return Ok(0);
        }
        let stamped = stamp_meta(obj, Some(&read.data), None, SystemTime::now());
        match storage.write_json(&rel, &stamped, Expect::Hash(&read.hash)) {
            Ok(_) => return Ok(n),
            Err(Error::Conflict { .. }) => continue,
            Err(e) => return Err(e),
        }
    }
    Err(Error::Conflict {
        path: rel.to_string(),
        updated_by: None,
    })
}

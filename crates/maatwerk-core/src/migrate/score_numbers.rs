// SPDX-License-Identifier: AGPL-3.0-or-later

//! One-time data fix (step 53e, decision 192): a score stored as text that the grade rules read
//! as a number (`"2,0"`, `"1.5"`) becomes that number. Such a text was stored when a number was
//! typed or pasted over the question's maximum (the reference kept it as typed); after the
//! maximum was raised, the score grid counted it but the crate did not (it read no comma). The
//! crate reads the comma now as well, and the app stores such a number as a number; this fix
//! makes the files say so too. Anything else (`"abc"`, `"N"`) stays. Not a format step:
//! `schema_version` stays; when a file changes, `minAppVersion` rises to this app's version, as the wiskunde fix
//! (`wis_subs.rs`, decision 189), whose order this follows:
//!
//! 1. Nothing to do when `config.json` has [`SCORE_NUMBERS_MARKER`] or is missing (not synced
//!    yet), or this app may not write.
//! 2. **Claim** `migratie.json`, as the v4 step (another PC's fresh claim blocks).
//! 3. **Backup zip** of the folder outside it, only when a score file will change.
//! 4. **`minAppVersion`** raised to this app's version, also only then (decision 194).
//! 5. **Score files**, one at a time, compare-and-swap; a score file has no `_meta`.
//! 6. **Marker** in `config.json`, then the claim is removed.
//!
//! Every step is safe to repeat. A file that cannot be written is logged and left; the marker is
//! set anyway (the crate reads the text the same way, so nothing counts differently).

use std::path::Path;

use maatwerk_grades::ScoreValue;
use serde::Serialize;
use serde_json::{Map, Number, Value};
use time::OffsetDateTime;

use super::stamklas::update;
use super::v4::{CLAIM_FILE, claim};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// `config.json` field set once every numeric score text is a number.
pub const SCORE_NUMBERS_MARKER: &str = "scoresAlsGetal";

/// Compare-and-swap attempts per file before it is left for the next start.
const ATTEMPTS: usize = 5;

/// What the fix did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreNumbersFix {
    /// The backup zip, when a file changed.
    pub backup: Option<String>,
    /// Per changed score file: its path and the number of scores it converted.
    pub files: Vec<(String, usize)>,
    /// Per file that could not be written: its path and why.
    pub failed: Vec<(String, String)>,
}

/// Whether `config.json` says the fix is done.
pub fn score_numbers_done(storage: &Storage) -> Result<bool> {
    let config = storage.read_json(&RelPath::parse("config.json")?)?;
    Ok(config
        .as_ref()
        .and_then(|c| c.get(SCORE_NUMBERS_MARKER))
        .and_then(Value::as_bool)
        .unwrap_or(false))
}

/// The number a stored score text stands for, as the grade rules read it; `None` for a number,
/// `N`, `null` and text that is no number.
fn number_for(value: &Value) -> Option<Value> {
    let Value::String(_) = value else {
        return None;
    };
    let ScoreValue::Points(p) = ScoreValue::of(value) else {
        return None;
    };
    // A whole number as the app writes it (`2`, not `2.0`); -0 is 0.
    if p.fract() == 0.0 && p.abs() < 9_007_199_254_740_992.0 {
        #[expect(clippy::cast_possible_truncation, reason = "whole and within 2^53")]
        return Some(Value::from(p as i64));
    }
    Number::from_f64(p).map(Value::Number)
}

/// Converts the numeric texts under `scores` of one score file; returns how many.
pub(super) fn convert(record: &mut Map<String, Value>) -> usize {
    let Some(Value::Object(exams)) = record.get_mut("scores") else {
        return 0;
    };
    let mut n = 0;
    for questions in exams.values_mut() {
        let Value::Object(questions) = questions else {
            continue;
        };
        for value in questions.values_mut() {
            if let Some(number) = number_for(value) {
                *value = number;
                n += 1;
            }
        }
    }
    n
}

/// Every score file (`<year>/scores/<vak>/<id>.json`) with a numeric text.
fn plan(storage: &Storage) -> Result<Vec<RelPath>> {
    let mut out = Vec::new();
    for year in storage.try_list_years()? {
        let scores = RelPath::parse(&format!("{year}/scores"))?;
        for vak in storage.list_dir(&scores, true)? {
            let dir = scores.join(&vak)?;
            for name in storage.list_dir(&dir, false)? {
                if !name.ends_with(".json") {
                    continue;
                }
                let rel = dir.join(&name)?;
                // An unreadable file is Gegevenscontrole's, not this fix's.
                let Ok(Some(Value::Object(mut record))) = storage.read_json(&rel) else {
                    continue;
                };
                if convert(&mut record) > 0 {
                    out.push(rel);
                }
            }
        }
    }
    Ok(out)
}

/// Step 5 for one file: read, convert, write back unless it changed meanwhile.
fn apply(storage: &Storage, rel: &RelPath) -> Result<usize> {
    for _ in 0..ATTEMPTS {
        let Some(read) = storage.read_json_versioned(rel)? else {
            return Ok(0);
        };
        let Value::Object(mut record) = read.data.clone() else {
            return Ok(0);
        };
        let n = convert(&mut record);
        if n == 0 {
            return Ok(0);
        }
        match storage.write_json(rel, &Value::Object(record), Expect::Hash(&read.hash)) {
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

/// Runs the fix (steps 1-6 above) on the folder of `storage`. `backup_dir` gets the backup zip;
/// `who` names this PC in the claim. `None` when there was nothing to do (done before, not
/// synced yet, or a read-only app).
pub fn convert_score_numbers(
    storage: &Storage,
    backup_dir: &Path,
    who: &str,
    now: OffsetDateTime,
) -> Result<Option<ScoreNumbersFix>> {
    if storage.read_only().is_some() || score_numbers_done(storage)? {
        return Ok(None);
    }
    if storage
        .read_json(&RelPath::parse("config.json")?)?
        .is_none()
    {
        return Ok(None);
    }
    let root = storage.data_dir().root().to_path_buf();
    let files = plan(storage)?;
    claim(&root, who, now)?;
    let mut fix = ScoreNumbersFix::default();
    if !files.is_empty() {
        let version = super::folder_version(&root)?;
        let zip = super::backup::write(&root, backup_dir, version, now)?;
        fix.backup = Some(crate::paths::display_path(&zip));
        // Only when a file changes (decision 194): with nothing to convert, a colleague's older
        // app may keep writing (the crate reads a comma text the same way).
        crate::rubrics::ensure_min_app_version(storage, crate::app_version::APP_VERSION)?;
    }
    for rel in &files {
        match apply(storage, rel) {
            Ok(0) => {}
            Ok(n) => fix.files.push((rel.to_string(), n)),
            Err(e) => {
                tracing::warn!("score numbers in {rel} failed: {e}");
                fix.failed.push((rel.to_string(), e.to_string()));
            }
        }
    }
    update(storage, "config.json", |config| {
        let already = config.get(SCORE_NUMBERS_MARKER) == Some(&Value::Bool(true));
        config.insert(SCORE_NUMBERS_MARKER.into(), Value::Bool(true));
        usize::from(!already)
    })?;
    super::remove_file(&root.join(CLAIM_FILE)).map_err(|e| Error::io(CLAIM_FILE, e))?;
    tracing::info!("score numbers: {:?}", fix.files);
    Ok(Some(fix))
}

#[cfg(test)]
#[path = "score_numbers_tests.rs"]
mod tests;

// SPDX-License-Identifier: AGPL-3.0-or-later

//! The fields of 1.6 about how a toets is graded: its taxonomie, its cijferbepaling and two marks
//! (`docs/reference/data-files-v3.md`, "Beoordeling (1.6)"; M6 decisions 85 to 88). This module
//! knows which files hold one of them, so the first one raises `minAppVersion`.

pub(crate) mod mix;

use maatwerk_grades::Taxonomie;
use serde_json::Value;

use crate::error::Result;
use crate::paths::RelPath;
use crate::storage::Storage;

/// The first app version that knows these fields (M6 decision 87): an older one would calculate
/// another cijfer, or show an analysis in RTTI.
pub(crate) const MIN_APP_VERSION: &str = "1.6.0";

/// The folders below `templates/` with the uitleg and leeradvies of a taxonomie.
pub(crate) const UITLEG_DIRS: [&str; 3] = ["rtti", "obit", "bloom"];

/// The taxonomie of an [`UITLEG_DIRS`] folder, in any ASCII case.
pub(crate) fn uitleg_taxonomie(dir: &str) -> Option<Taxonomie> {
    let at = UITLEG_DIRS
        .iter()
        .position(|d| d.eq_ignore_ascii_case(dir))?;
    Some(Taxonomie::MET_NIVEAUS[at])
}

fn has(item: &Value, key: &str) -> bool {
    item.get(key).is_some_and(|v| !v.is_null())
}

fn any_in(item: &Value, list: &str, key: &str) -> bool {
    item.get(list)
        .and_then(Value::as_array)
        .is_some_and(|a| a.iter().any(|x| has(x, key)))
}

/// An exam with another taxonomie or cijferbepaling than 1.5 knows, or with two marks.
fn exam_needs_1_6(exam: &Value) -> bool {
    has(exam, "taxonomie")
        || has(exam, "norm")
        || any_in(exam, "questions", "niveau")
        || any_in(exam, "opdrachtenCijfer", "voor")
}

/// A score file with an overwritten mark per level.
fn scores_need_1_6(record: &Value) -> bool {
    record
        .get("overrides")
        .and_then(Value::as_object)
        .is_some_and(|o| o.values().any(|x| has(x, "apart")))
}

/// Whether a file at `rel` with content `value` holds something that 1.5 does not know. Not the
/// choice of a sectie in `school.json`, nor the texts of a taxonomie: 1.5 keeps the one and does
/// not open the other (M6 decision 87).
pub(crate) fn needs_1_6(rel: &str, value: &Value) -> bool {
    let parts: Vec<&str> = rel.split('/').collect();
    let dir = |at: usize, name: &str| parts[at].eq_ignore_ascii_case(name);
    match parts.len() {
        3 if dir(1, "exams") => exam_needs_1_6(value),
        3 if dir(0, crate::berichten::DIR) => any_in(value, "tags", "niveau"),
        4 if dir(1, "scores") => scores_need_1_6(value),
        _ => false,
    }
}

/// Whether the folder holds something that 1.5 does not know. `verloren`: `school.json` does not
/// say which version the folder needs. Then the score files and berichten are read too, and a file
/// that cannot be read counts as one that does.
pub(crate) fn folder_needs_1_6(storage: &Storage, verloren: bool) -> Result<bool> {
    let mut dirs = Vec::new();
    let years = storage.try_list_years()?;
    for year in &years {
        dirs.push(format!("{year}/exams"));
    }
    if verloren {
        let scores = years.iter().map(|year| format!("{year}/scores"));
        for parent in scores.chain([crate::berichten::DIR.to_owned()]) {
            let below = storage.list_dir(&RelPath::parse(&parent)?, true)?;
            dirs.extend(below.into_iter().map(|name| format!("{parent}/{name}")));
        }
    }
    for dir in dirs {
        let (files, skipped) = storage.read_all_json_counted(&RelPath::parse(&dir)?)?;
        let found = |(name, value): &(String, Value)| needs_1_6(&format!("{dir}/{name}"), value);
        if files.iter().any(found) || (verloren && skipped > 0) {
            return Ok(true);
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests;

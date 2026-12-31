// SPDX-License-Identifier: AGPL-3.0-or-later

//! Rubrics (step 21, PLAN-2 decisions 16, 20, 21, 23): `rubrics/<id>.json`, shared per vak like
//! observaties, saved by the UI through the ordinary CAS write. This module is the core's side:
//!
//! - [`usage`]: which exams (PO's) use each rubric, over every school year ("in gebruik").
//! - [`guard_write`] runs inside `Storage::write_json` before the commit: a rubric must pass
//!   `check_rubric`, its id must match the file name, and a rubric in use may not change what
//!   decision 20 locks. The first rubric, or the first observatie of toetstype PO, raises
//!   `school.json` `minAppVersion` to [`PO_MIN_APP_VERSION`] first (an additive change within v3:
//!   an older app would list PO observaties in its test screens and know nothing of rubrics).
//!   Since decision 228 every folder this app opens has `minAppVersion` 0.47.0 at least, so
//!   these raises (0.12-0.45) are skipped: [`ensure_min_app_version`] acts only above it. The
//!   raise above it is that of 1.5: the first list of eindtermen, leerlijn, link to an onderwerp,
//!   MC question or eleventh opgave (M5 decision 107); and that of 1.6: the first toets with a
//!   taxonomie or a norm (`beoordeling`, M6 decision 87).
//! - [`guard_delete`]: a rubric in use cannot be deleted.
//!
//! The rules themselves are in `maatwerk_grades::rubric` (also compiled for the UI).

use std::collections::BTreeMap;
use std::time::SystemTime;

use maatwerk_grades::rubric::{self, Rubric};
use serde::Serialize;
use serde_json::Value;

use crate::app_version::{self, MIN_APP_VERSION_FIELD};
use crate::ids::{text, text_or_number};
use crate::paths::RelPath;
use crate::rights::Access;
use crate::storage::{Expect, Storage, stamp_meta};
use crate::total_exam;
use crate::{Error, Result};

/// The folder of the rubric files.
pub const RUBRICS_DIR: &str = "rubrics";

/// The first app version that knows rubrics and observatie toetstypes.
pub(crate) const PO_MIN_APP_VERSION: &str = "0.12.0";

/// The first app version that knows PO exams (`kind: "po"`, `rubric_id`, `projectgroepen`; step
/// 22): an older one would show a PO as a test without questions and could save it as one.
pub(crate) const PO_EXAM_MIN_APP_VERSION: &str = "0.13.0";

/// The first app version that grades PO's (`po[examId]` in a score file, step 23): an older one
/// would show PO grades without the bonus/malus lines and regroup without copying the grading.
pub(crate) const PO_GRADING_MIN_APP_VERSION: &str = "0.14.0";

/// The observatie field that says where an observatie is offered (decision 23).
pub(crate) const TOETSTYPES_FIELD: &str = "toetstypes";

/// One exam that uses a rubric.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RubricUse {
    pub year: String,
    pub exam_id: String,
    pub naam: String,
    /// The PO's jaarlaag and schoolsoorten: these stay in the rubric (decision 9, step 41).
    pub jaarlaag: String,
    pub schoolsoort: Vec<String>,
}

/// `rel` split as `<dir>/<stem>.json`, the folder and extension in any ASCII case: Windows and
/// macOS find `Rubrics/X.JSON` as `rubrics/X.json` (review 21 m4).
fn json_in<'a>(rel: &'a str, dir: &str) -> Option<&'a str> {
    let (first, file) = rel.split_once('/')?;
    if !first.eq_ignore_ascii_case(dir) || file.contains('/') || file.len() <= 5 {
        return None;
    }
    let (stem, ext) = file.split_at(file.len() - 5);
    ext.eq_ignore_ascii_case(".json").then_some(stem)
}

/// The id of a rubric file path (`rubrics/<id>.json`).
pub(crate) fn rubric_id_of(rel: &str) -> Option<&str> {
    json_in(rel, RUBRICS_DIR)
}

/// The rubric an exam uses, if any (`rubric_id`, step 22).
pub(crate) fn exam_rubric_id(exam: &Value) -> Option<&str> {
    exam.get("rubric_id")
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty())
}

/// Every exam in every year that names a rubric, per rubric id. Unreadable exam files are skipped
/// (they show up in Gegevenscontrole).
pub fn usage(storage: &Storage) -> Result<BTreeMap<String, Vec<RubricUse>>> {
    usage_where(storage, |_, _| Ok(true))
}

/// [`usage`] with only the PO's `access` may read (the login vak's; step 55a.3, review 1.0
/// m12): what the Rubrics tab shows.
pub fn usage_for(storage: &Storage, access: &Access) -> Result<BTreeMap<String, Vec<RubricUse>>> {
    usage_where(storage, |rel, exam| {
        access.may_read(storage, rel, Some(exam))
    })
}

fn usage_where(
    storage: &Storage,
    keep: impl Fn(&str, &Value) -> Result<bool>,
) -> Result<BTreeMap<String, Vec<RubricUse>>> {
    let mut out: BTreeMap<String, Vec<RubricUse>> = BTreeMap::new();
    for year in storage.list_years() {
        let dir = RelPath::parse(&format!("{year}/exams"))?;
        for (name, exam) in storage.read_all_json_named(&dir)? {
            let Some(id) = exam_rubric_id(&exam) else {
                continue;
            };
            if !keep(&format!("{dir}/{name}"), &exam)? {
                continue;
            }
            out.entry(id.to_owned()).or_default().push(RubricUse {
                year: year.clone(),
                exam_id: text(&exam, "id"),
                // An exam's name is its `title`.
                naam: text(&exam, "title"),
                jaarlaag: exam
                    .get("jaarlaag")
                    .and_then(text_or_number)
                    .unwrap_or_default(),
                schoolsoort: exam
                    .get("schoolsoort")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                    .map(str::to_owned)
                    .collect(),
            });
        }
    }
    Ok(out)
}

/// Whether `po` is of another vak than its rubric (`subject`). Such a PO counts for the guards,
/// but the session's rubric usage shows only its own vak's PO's (review 1.0 n27).
fn of_other_vak(po: &Value, subject: Option<&str>) -> bool {
    let po_subject = po.get("subject").and_then(Value::as_str);
    matches!((po_subject, subject), (Some(a), Some(b)) if !a.is_empty() && !b.is_empty() && a != b)
}

/// "1 PO", "2 PO's", "1 PO van een ander vak", "3 PO's (waarvan 1 van een ander vak)": the PO's
/// that use a rubric of vak `subject`, so a refusal makes sense next to the editor's "not in use"
/// when they are all of another vak (review 1.0 n27). Empty for none.
fn pos_text(pos: &[Value], subject: Option<&str>) -> String {
    let n = pos.len();
    let other = pos.iter().filter(|p| of_other_vak(p, subject)).count();
    let pos = if n == 1 { "PO" } else { "PO's" };
    match other {
        0 => format!("{n} {pos}"),
        k if k == n => format!("{n} {pos} van een ander vak"),
        k => format!("{n} {pos} (waarvan {k} van een ander vak)"),
    }
}

/// The exams that use rubric `id`, for the guards: fails closed (review 21 m2). A year folder
/// that cannot be listed or an exam file that cannot be read is a refusal naming it, not a skip:
/// a skipped file could be the PO that locks the rubric.
fn pos_using(storage: &Storage, id: &str) -> Result<Vec<Value>> {
    let unreadable = |what: &str, e: &dyn std::fmt::Display| {
        refuse(format!(
            "Kan niet nagaan of deze rubric in gebruik is: {what} is onleesbaar ({e}). Herstel het \
             via Gegevenscontrole en probeer het opnieuw."
        ))
    };
    let mut out = Vec::new();
    for year in storage
        .try_list_years()
        .map_err(|e| unreadable("de gedeelde map", &e))?
    {
        let dir = RelPath::parse(&format!("{year}/exams"))?;
        let names = storage
            .list_dir(&dir, false)
            .map_err(|e| unreadable(dir.as_str(), &e))?;
        for name in names {
            if !name.to_ascii_lowercase().ends_with(".json") {
                continue;
            }
            let file = RelPath::parse(&format!("{}/{name}", dir.as_str()))?;
            match storage.read_json(&file) {
                Ok(Some(exam)) if exam_rubric_id(&exam) == Some(id) => out.push(exam),
                Ok(Some(_)) => {}
                Ok(None) => {} // gone meanwhile, or `null`
                Err(e) => return Err(unreadable(file.as_str(), &e)),
            }
        }
    }
    Ok(out)
}

/// Decision 9 (step 41): the jaarlagen and schoolsoorten that `new` drops but a PO using the
/// rubric has. Adding, and dropping values no PO has, is free.
fn scope_in_use(storage: &Storage, id: &str, old: &Rubric, new: &Rubric) -> Result<Vec<String>> {
    let dropped_jl: Vec<&String> = old
        .jaarlagen
        .iter()
        .filter(|j| !new.jaarlagen.contains(j))
        .collect();
    let dropped_ss: Vec<&String> = old
        .schoolsoort
        .iter()
        .filter(|s| !new.schoolsoort.contains(s))
        .collect();
    if dropped_jl.is_empty() && dropped_ss.is_empty() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for po in pos_using(storage, id)? {
        // A PO of another vak is not the session's to name (review 1.0 n27).
        let naam = if of_other_vak(&po, Some(&old.subject)) {
            "een PO van een ander vak"
        } else {
            po.get("title").and_then(Value::as_str).unwrap_or("een PO")
        };
        if let Some(jl) = po.get("jaarlaag").and_then(text_or_number)
            && dropped_jl.iter().any(|j| **j == jl)
        {
            out.push(format!("jaarlaag {jl} (gebruikt door {naam})"));
        }
        for ss in po
            .get("schoolsoort")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
        {
            if dropped_ss.iter().any(|d| d.as_str() == ss) {
                out.push(format!("{ss} (gebruikt door {naam})"));
            }
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}

fn refuse(message: String) -> Error {
    Error::InvalidArgument { message }
}

/// Whether an observatie is offered for PO's (`toetstypes` contains `po`).
pub(crate) fn is_po_observatie(obs: &Value) -> bool {
    obs.get(TOETSTYPES_FIELD)
        .and_then(Value::as_array)
        .is_some_and(|a| a.iter().any(|t| t.as_str() == Some("po")))
}

/// Checks a JSON write before it is committed (see the module docs). Called by
/// `Storage::write_json`; `school.json` itself is never guarded. The rubric's lock (decision 20)
/// is checked later, under the commit lock: [`guard_under_lock`].
pub(crate) fn guard_write(
    storage: &Storage,
    rel: &RelPath,
    value: &Value,
    expect: Expect<'_>,
) -> Result<()> {
    let raise = if let Some(id) = rubric_id_of(rel.as_str()) {
        check_rubric_valid(id, value)?;
        Some(PO_MIN_APP_VERSION)
    } else if json_in(rel.as_str(), "observaties").is_some() && is_po_observatie(value) {
        Some(PO_MIN_APP_VERSION)
    } else if is_exam_path(rel.as_str()) && total_exam::is_total_exam(value) {
        if let Some(problem) = total_exam::total_exam_problem(value) {
            return Err(refuse(problem));
        }
        Some(total_exam::TOTAL_EXAM_MIN_APP_VERSION)
    } else if is_exam_path(rel.as_str()) && is_po_exam(value) {
        Some(PO_EXAM_MIN_APP_VERSION)
    } else if is_score_path(rel.as_str()) && has_po_grading(value) {
        Some(PO_GRADING_MIN_APP_VERSION)
    } else if let Some(id) = crate::versies::opdracht_json_id(rel.as_str()) {
        crate::versies::guard_opdracht_write(storage, id, value)?
            .then_some(crate::versies::VERSIES_MIN_APP_VERSION)
    } else {
        None
    };
    let needs_1_5 = crate::eindtermen::bestand::check_write(storage, rel, value)?
        || (is_exam_path(rel.as_str()) && crate::eindtermen::bestand::exam_needs_1_5(value))
        || (crate::versies::opdracht_json_id(rel.as_str()).is_some()
            && crate::eindtermen::bestand::has_onderwerpen(value));
    let raise = if crate::beoordeling::needs_1_6(rel.as_str(), value) {
        Some(crate::beoordeling::MIN_APP_VERSION)
    } else if needs_1_5 {
        Some(crate::eindtermen::bestand::MIN_APP_VERSION)
    } else {
        raise
    };
    // Every other raise is below the folder floor (decision 228): no CAS check, no
    // `school.json` read (review 1.0 m31).
    if let Some(min) = raise.filter(|min| app_version::above_floor(min)) {
        // A write that will fail its CAS raises nothing (review 21 m1); the commit checks again.
        if !storage.expect_holds(rel, expect)? {
            return Err(Error::Conflict {
                path: rel.to_string(),
                updated_by: None,
            });
        }
        if raises(storage, min)? {
            // The raise cannot be undone: what the commit refuses under its lock is asked before it
            // too (review M5.4 M1). The commit checks again.
            if expect != Expect::Unreadable
                && let Err(e @ Error::Tampered { .. }) = storage.read_bytes(rel)
            {
                return Err(e);
            }
            guard_under_lock(storage, rel, value, expect)?;
            crate::locks::guard_write(storage, rel, value)?;
            ensure_min_app_version(storage, min)?;
        }
    }
    Ok(())
}

/// `<year>/exams/<id>.json`, the folder and extension in any ASCII case.
fn is_exam_path(rel: &str) -> bool {
    rel.split_once('/')
        .is_some_and(|(_, rest)| json_in(rest, "exams").is_some())
}

/// `<year>/scores/<subject>/<id>.json`, the folders and extension in any ASCII case.
fn is_score_path(rel: &str) -> bool {
    let mut parts = rel.splitn(3, '/');
    let (Some(_year), Some(dir), Some(rest)) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    dir.eq_ignore_ascii_case("scores")
        && rest
            .split_once('/')
            .is_some_and(|(subject, _)| !subject.is_empty() && json_in(rest, subject).is_some())
}

/// A score file that holds a PO's grading (a non-empty `po` object, step 23).
pub(crate) fn has_po_grading(record: &Value) -> bool {
    record
        .get("po")
        .and_then(Value::as_object)
        .is_some_and(|po| !po.is_empty())
}

/// A practical assignment (`kind: "po"`, step 22).
pub(crate) fn is_po_exam(exam: &Value) -> bool {
    exam.get("kind").and_then(Value::as_str) == Some("po")
}

/// The rubric's own rules: its id matches the file, and `check_rubric` passes.
fn check_rubric_valid(id: &str, value: &Value) -> Result<()> {
    if value.get("id").and_then(Value::as_str) != Some(id) {
        return Err(refuse(format!(
            "Rubric niet opgeslagen: het id hoort {id} te zijn"
        )));
    }
    let new: Rubric = serde_json::from_value(value.clone())
        .map_err(|e| refuse(format!("Rubric niet opgeslagen: {e}")))?;
    let check = rubric::check_rubric(&new);
    if !check.valid {
        let mut problems = check.errors;
        for (cat, c) in new.categories.iter().zip(&check.categories) {
            if !c.errors.is_empty() {
                problems.push(format!("{}: {}", cat.naam, c.errors.join(" · ")));
            }
        }
        return Err(refuse(format!(
            "Rubric niet opgeslagen: {}",
            problems.join("; ")
        )));
    }
    Ok(())
}

/// The part of the guard that runs under `Storage`'s commit lock, right before the rename
/// (review 21 m3): a rubric in use may not change what decision 20 locks. Under the lock no PO
/// from this PC can start using the rubric between this check and the write. It only reads: the
/// usage scan runs only when the change touches a locked field.
///
/// A write with [`Expect::Unreadable`] (a restore from a snapshot, ADR-0012 item 7) replaces an
/// encrypted file that does not open: there is no old version to compare, so `Tampered` counts
/// as none (review 1.0 M4). Any other write keeps refusing it.
pub(crate) fn guard_under_lock(
    storage: &Storage,
    rel: &RelPath,
    value: &Value,
    expect: Expect<'_>,
) -> Result<()> {
    let Some(id) = rubric_id_of(rel.as_str()) else {
        return Ok(());
    };
    let old = match storage.read_json(rel) {
        Err(Error::Tampered { .. }) if expect == Expect::Unreadable => return Ok(()),
        other => other?,
    };
    let Some(old) = old else {
        return Ok(());
    };
    // Valid: guard_write checked it.
    let new: Rubric = serde_json::from_value(value.clone())
        .map_err(|e| refuse(format!("Rubric niet opgeslagen: {e}")))?;
    let Ok(old) = serde_json::from_value::<Rubric>(old) else {
        let pos = pos_using(storage, id)?;
        return match pos.len() {
            0 => Ok(()),
            _ => Err(refuse(format!(
                "Rubric niet opgeslagen: de rubric op schijf is onleesbaar en in gebruik bij {}. \
                 Herstel het bestand via Gegevenscontrole.",
                pos_text(&pos, Some(&new.subject))
            ))),
        };
    };
    let in_use = scope_in_use(storage, id, &old, &new)?;
    if !in_use.is_empty() {
        return Err(Error::EditLocked {
            path: rel.to_string(),
            message: format!(
                "Rubric niet opgeslagen: een PO gebruikt deze rubric, dus blijft erin: {}",
                in_use.join("; ")
            ),
        });
    }
    let locked = rubric::locked_changes(&old, &new);
    if locked.is_empty() {
        return Ok(());
    }
    let pos = pos_using(storage, id)?;
    if pos.is_empty() {
        return Ok(());
    }
    Err(refuse(format!(
        "Rubric niet opgeslagen: in gebruik bij {}, dus maxima en soort liggen vast. {}",
        pos_text(&pos, Some(&old.subject)),
        locked.join("; ")
    )))
}

/// Refuses deleting a rubric that a PO uses (decision 20). Runs under the commit lock (m3).
pub(crate) fn guard_delete(storage: &Storage, rel: &RelPath) -> Result<()> {
    let Some(id) = rubric_id_of(rel.as_str()) else {
        return Ok(());
    };
    let pos = pos_using(storage, id)?;
    if pos.is_empty() {
        return Ok(());
    }
    // The rubric's vak, for naming PO's of another vak; an unreadable rubric names none.
    let rubric = storage.read_json(rel).ok().flatten();
    let subject = rubric
        .as_ref()
        .and_then(|r| r.get("subject"))
        .and_then(Value::as_str);
    Err(refuse(format!(
        "Deze rubric is in gebruik bij {} en kan niet verwijderd worden",
        pos_text(&pos, subject)
    )))
}

/// Whether [`ensure_min_app_version`] would write now.
fn raises(storage: &Storage, min: &str) -> Result<bool> {
    let school = storage.read_json(&RelPath::parse("school.json")?)?;
    Ok(match school {
        Some(Value::Object(school)) => app_version::below(&school, min),
        // Missing: it says so in the log.
        school => school.is_none(),
    })
}

/// Raises `school.json` `minAppVersion` to `min` when it is absent, empty or lower. A missing
/// `school.json` (not synced yet) is left alone. Retries on a concurrent write. A `min` at or
/// below [`app_version::FOLDER_MIN_APP_VERSION`] does nothing: every folder this app opens has
/// that floor (decision 228, review 1.0 m31).
pub(crate) fn ensure_min_app_version(storage: &Storage, min: &str) -> Result<()> {
    if !app_version::above_floor(min) {
        return Ok(());
    }
    let rel = RelPath::parse("school.json")?;
    for _ in 0..5 {
        let Some(read) = storage.read_json_versioned(&rel)? else {
            tracing::warn!("school.json missing: minAppVersion not raised to {min}");
            return Ok(());
        };
        let Value::Object(mut school) = read.data.clone() else {
            return Ok(());
        };
        if !app_version::below(&school, min) {
            return Ok(());
        }
        school.insert(MIN_APP_VERSION_FIELD.into(), min.into());
        // `updatedBy` null: the app did this, not a teacher.
        let school = stamp_meta(school, Some(&read.data), None, SystemTime::now());
        match storage.write_json(&rel, &school, Expect::Hash(&read.hash)) {
            Ok(_) => {
                tracing::info!("school.json minAppVersion raised to {min}");
                return Ok(());
            }
            Err(Error::Conflict { .. }) => continue,
            Err(e) => return Err(e),
        }
    }
    Err(Error::Conflict {
        path: rel.to_string(),
        updated_by: None,
    })
}

#[cfg(test)]
mod tests;

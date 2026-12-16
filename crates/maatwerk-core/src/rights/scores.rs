// SPDX-License-Identifier: AGPL-3.0-or-later

//! The score lock (step 35, decisions 78-79): which changes to a score file a teacher may write
//! for a student outside their own groups. Split from `rights.rs` (review 50 m6).

use std::collections::BTreeSet;

use serde_json::{Map, Value};

use super::{Role, Session, effective_role, forbidden};
use crate::error::{Error, Result};
use crate::ids::text_list;
use crate::paths::RelPath;
use crate::storage::Storage;

/// The score file keys that hold per-exam entries.
const EXAM_KEYS: [&str; 4] = ["scores", "overrides", "observations", "po"];
/// Score file keys that never need a right (bookkeeping).
const FREE_KEYS: [&str; 2] = ["_meta", "student_id"];

/// The score-file part of [`super::check_json_write`]: `(year, vak, student)` from the path.
pub(super) fn check_score_write(
    storage: &Storage,
    session: Option<&Session>,
    rel: &RelPath,
    (year, vak, student): (&str, &str, &str),
    new: Option<&Value>,
) -> Result<()> {
    let session = session.ok_or_else(|| forbidden("Niet ingelogd."))?;
    let role = effective_role(storage, session)?
        .ok_or_else(|| forbidden("Deze gebruiker is gedeactiveerd."))?;
    match role {
        Role::Beheer => return Ok(()),
        Role::Gast(_) => return Err(Error::GuestReadOnly),
        // Decision 218: only the login vak's score files (a teacher of two vakken logs in per
        // vak); a bare `docent` login has none.
        Role::Bestuur(ref v) | Role::Docent(Some(ref v)) if !v.eq_ignore_ascii_case(vak) => {
            return Err(forbidden(format!(
                "Je bent ingelogd voor een ander vak: log in voor {vak} om deze scores te \
                 wijzigen."
            )));
        }
        Role::Docent(None) => {
            return Err(forbidden(
                "Log opnieuw in en kies je vak: deze inlog kent je vak niet.",
            ));
        }
        Role::Bestuur(_) => return Ok(()),
        Role::Docent(Some(_)) => {}
    }
    // Fail closed: an unreadable file is not "empty" (review 35-36 m6). A colleague's change
    // between this read and the write is caught by the write's own compare-and-swap: the UI
    // writes with the hash it read, so a file that changed since then is refused.
    let old = storage.read_json(rel)?.unwrap_or(Value::Null);
    let empty = Value::Null;
    let new = new.unwrap_or(&empty);
    let changed = changed_entries(&old, new);
    if changed.is_empty() {
        return Ok(());
    }
    let year_ctx = YearGroups::read(storage, year, vak, &session.user_id)?;
    // Per exam: a wiskunde bovenbouw exam counts only the groups of its subcategories (user,
    // 2026-12-09: teaching a student in 4wisD1 is no right to their 4wisB scores).
    for entry in &changed {
        let ok = match entry {
            Changed::Other => year_ctx.teaches(student, None),
            Changed::Exam(exam_id) => {
                // Fail closed as for the score file: an exam OneDrive holds or a damaged file
                // is an error, not "no subcategory" (review 53 m1). A missing exam: any group.
                let rel = RelPath::parse(&format!("{year}/exams/{exam_id}.json"))?;
                let exam = storage.read_json(&rel)?;
                year_ctx.teaches(student, exam.as_ref())
                    || exam_change_allowed(
                        storage,
                        (year, vak),
                        &year_ctx,
                        student,
                        (exam_id, exam.as_ref()),
                        &old,
                        new,
                    )?
            }
        };
        if !ok {
            // In an own group that does not fit this exam (4wisD1 for a wisB exam): say so;
            // "not in your groups" would be wrong (review 53 m2).
            let which = if year_ctx.teaches(student, None) {
                "die leerling zit niet in een van je groepen voor deze toets"
            } else {
                "die leerling zit niet in een van je groepen"
            };
            return Err(forbidden(format!(
                "Je mag de scores van leerling {student} niet wijzigen: {which}. De docent van \
                 de leerling, de sectievoorzitter of de sectiesecretaris kan dat wel."
            )));
        }
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum Changed {
    Exam(String),
    /// A key outside the per-exam ones.
    Other,
}

fn obj(v: &Value) -> Option<&Map<String, Value>> {
    v.as_object()
}

/// The entry of `key` for `exam` (absent = `None`).
fn entry<'a>(rec: &'a Value, key: &str, exam: &str) -> Option<&'a Value> {
    rec.get(key).and_then(|m| m.get(exam))
}

/// What differs between two score records, per exam.
fn changed_entries(old: &Value, new: &Value) -> BTreeSet<Changed> {
    let mut out = BTreeSet::new();
    let empty = Map::new();
    let (o, n) = (obj(old).unwrap_or(&empty), obj(new).unwrap_or(&empty));
    let keys: BTreeSet<&String> = o.keys().chain(n.keys()).collect();
    for key in keys {
        if FREE_KEYS.contains(&key.as_str()) {
            continue;
        }
        let (a, b) = (o.get(key.as_str()), n.get(key.as_str()));
        if !EXAM_KEYS.contains(&key.as_str()) {
            if !same(a, b) {
                out.insert(Changed::Other);
            }
            continue;
        }
        let (am, bm) = (
            a.and_then(obj).unwrap_or(&empty),
            b.and_then(obj).unwrap_or(&empty),
        );
        if a.is_some_and(|v| !v.is_object()) || b.is_some_and(|v| !v.is_object()) {
            if !same(a, b) {
                out.insert(Changed::Other);
            }
            continue;
        }
        for exam in am.keys().chain(bm.keys()) {
            if !same(am.get(exam), bm.get(exam)) {
                out.insert(Changed::Exam(exam.clone()));
            }
        }
    }
    out
}

/// True when `new` holds nothing for the exam: everything was removed.
fn nothing_for(rec: &Value, exam: &str) -> bool {
    EXAM_KEYS.iter().all(|k| entry(rec, k, exam).is_none())
}

/// The student's own lines for the exam; absent, `null` and `[]` are the same (none).
fn own_lines<'a>(rec: &'a Value, exam: &str) -> Option<&'a Value> {
    entry(rec, "po", exam)
        .and_then(|p| p.get("ownLines"))
        .filter(|v| !v.is_null() && v.as_array().is_none_or(|a| !a.is_empty()))
}

/// Equal as the UI compares JSON (`same` in `ui/src/domain/rights.ts`): `7` and `7.0` are one
/// number, the key order does not matter (review 1.0 n41).
fn same_json(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x == y || x.as_f64() == y.as_f64(),
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| same_json(p, q))
        }
        (Value::Object(x), Value::Object(y)) => same_map(x, y),
        _ => a == b,
    }
}

fn same_map(a: &Map<String, Value>, b: &Map<String, Value>) -> bool {
    a.len() == b.len()
        && a.iter()
            .all(|(k, v)| b.get(k).is_some_and(|w| same_json(v, w)))
}

/// [`same_json`] of two entries; a missing one is only like a missing one.
fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => same_json(a, b),
        (a, b) => a.is_none() && b.is_none(),
    }
}

/// A change to one exam's entries of a student the user does not teach. Allowed only as the
/// consequence of an exam edit (any teacher of the vak may edit exams) or, for a PO, through a
/// projectgroep the user has a student in (decision 79):
///
/// - the exam is gone, or the student is in no projectgroep of the PO: only removing everything;
/// - a test: only removing observaties the exam no longer lists (`obs_ids`);
/// - a PO: a projectgroep with one of the user's students may be graded (not the student's own
///   lines); any other projectgroep only by the move of the student into it (taking the new
///   group's grading, decision 19), own lines unchanged.
fn exam_change_allowed(
    storage: &Storage,
    (year, vak): (&str, &str),
    groups: &YearGroups,
    student: &str,
    (exam_id, exam): (&str, Option<&Value>),
    old: &Value,
    new: &Value,
) -> Result<bool> {
    let Some(exam) = exam else {
        return Ok(nothing_for(new, exam_id));
    };
    if exam.get("kind").and_then(Value::as_str) != Some("po") {
        let kept = |k| same(entry(old, k, exam_id), entry(new, k, exam_id));
        if !(kept("scores") && kept("overrides") && kept("po")) {
            return Ok(false);
        }
        let before = text_list(entry(old, "observations", exam_id));
        let after = text_list(entry(new, "observations", exam_id));
        let listed = text_list(exam.get("obs_ids"));
        return Ok(after.iter().all(|o| before.contains(o))
            && before
                .iter()
                .filter(|o| !after.contains(o))
                .all(|o| !listed.contains(o)));
    }
    let group = exam
        .get("projectgroepen")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|g| text_list(g.get("student_ids")).iter().any(|s| s == student));
    let Some(group) = group else {
        return Ok(nothing_for(new, exam_id));
    };
    if !same(own_lines(old, exam_id), own_lines(new, exam_id)) {
        return Ok(false);
    }
    if text_list(group.get("student_ids"))
        .iter()
        .any(|m| groups.teaches(m, Some(exam)))
    {
        return Ok(true);
    }
    // The move (`takeNewGroupGrading`): from another projectgroep (or none) into this one, taking
    // a staying member's grading, or none when the group has no grading yet.
    let Some(group_id) = group.get("id").and_then(Value::as_str) else {
        return Ok(false);
    };
    let pg = |rec: &Value| {
        entry(rec, "po", exam_id)
            .and_then(|p| p.get("projectgroep"))
            .and_then(Value::as_str)
            .map(str::to_owned)
    };
    if pg(old).as_deref() == Some(group_id) {
        return Ok(false);
    }
    let grading = group_grading(new, exam_id);
    if grading.is_empty() {
        // Clearing is a move only out of another projectgroep, or when there was nothing: a
        // grading without `projectgroep` stays the student's teacher's (review m3).
        return Ok(pg(old).is_some() || group_grading(old, exam_id).is_empty());
    }
    if pg(new).as_deref() != Some(group_id) {
        return Ok(false);
    }
    for member in text_list(group.get("student_ids")) {
        if member == student {
            continue;
        }
        let Ok(rel) = RelPath::parse(&format!("{year}/scores/{vak}/{member}.json")) else {
            continue;
        };
        if let Some(rec) = storage.read_json(&rel).ok().flatten()
            && same_map(&group_grading(&rec, exam_id), &grading)
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The projectgroep's part of a student's PO entries (decision 19: the same in every member's
/// file), with empty values left out so that equal gradings compare equal: the category scores,
/// the general observaties, and `po` without `projectgroep` and `ownLines`.
fn group_grading(rec: &Value, exam: &str) -> Map<String, Value> {
    let mut out = Map::new();
    let keep = |v: &Value| match v {
        Value::Null => false,
        Value::String(s) => !s.trim().is_empty(),
        Value::Array(a) => !a.is_empty(),
        Value::Object(o) => !o.is_empty(),
        _ => true,
    };
    let clean = |v: &Value| -> Value {
        match v {
            Value::Object(o) => Value::Object(
                o.iter()
                    .filter(|(_, v)| keep(v))
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
            ),
            other => other.clone(),
        }
    };
    if let Some(scores) = entry(rec, "scores", exam).map(clean).filter(keep) {
        out.insert("scores".into(), scores);
    }
    if let Some(obs) = entry(rec, "observations", exam).filter(|v| keep(v)) {
        out.insert("observations".into(), obs.clone());
    }
    if let Some(Value::Object(po)) = entry(rec, "po", exam) {
        for (k, v) in po {
            if k != "projectgroep" && k != "ownLines" && keep(v) {
                out.insert(format!("po.{k}"), clean(v));
            }
        }
    }
    out.retain(|_, v| keep(v));
    out
}

/// The wiskunde bovenbouw subcategories: an exam with one of these counts only the groups of it.
pub(crate) const WIS_SUBS: [&str; 4] = ["wisa", "wisb", "wisc", "wisd"];

/// An exam's wiskunde bovenbouw subcategories, lower case, in A-D order (empty: any group
/// counts). Several are written as `subcategories: ["wisa", "wisc"]`, one as `subcategory:
/// "wisa"` (decision 188); the list wins when it names any.
pub(crate) fn exam_wis_subs(exam: &Value) -> Vec<String> {
    let lower = |v: &Value| v.as_str().map(str::to_ascii_lowercase);
    let listed: Vec<String> = exam
        .get("subcategories")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(lower)
        .collect();
    let named: Vec<String> = if listed.iter().any(|s| WIS_SUBS.contains(&s.as_str())) {
        listed
    } else {
        exam.get("subcategory")
            .and_then(lower)
            .into_iter()
            .collect()
    };
    WIS_SUBS
        .iter()
        .filter(|w| named.iter().any(|s| s == *w))
        .map(|s| (*s).to_owned())
        .collect()
}

/// The wiskunde variant codes (`wisob`, `wisa`-`wisd`) an observatie or opdracht must name one of
/// to fit `exam` (decision 188): a bovenbouw exam's subcategories, `wisob` for an onderbouw exam.
/// Empty: any wiskunde variant fits (another vak).
pub(crate) fn exam_wi_variants(exam: &Value) -> Vec<String> {
    let subs = exam_wis_subs(exam);
    if !subs.is_empty() {
        return subs;
    }
    let onderbouw = exam
        .get("subcategory")
        .and_then(Value::as_str)
        .is_some_and(|s| s.eq_ignore_ascii_case("onderbouw"));
    if onderbouw {
        vec!["wisob".to_owned()]
    } else {
        vec![]
    }
}

/// A group's wiskunde subcategory: the `subcategory` field, else read from the name as the UI's
/// `parseGroupName` does ("4wisB2" -> `wisb`). `None`: unknown.
pub(crate) fn group_wis_sub(group: &Value) -> Option<String> {
    let field = group
        .get("subcategory")
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase)
        .filter(|s| !s.is_empty());
    if field.is_some() {
        return field;
    }
    let name = group
        .get("name")
        .and_then(Value::as_str)?
        .to_ascii_lowercase();
    ["wisd", "wisc", "wisb", "wisa"]
        .into_iter()
        .find(|s| name.contains(s))
        .map(str::to_owned)
}

/// The students of the user's groups of one vak in one school year, with each group's
/// wiskunde subcategory.
struct YearGroups {
    groups: Vec<(Option<String>, BTreeSet<String>)>,
}

impl YearGroups {
    fn read(storage: &Storage, year: &str, vak: &str, user_id: &str) -> Result<YearGroups> {
        let dir = RelPath::parse(&format!("{year}/groups"))?;
        let mut groups = Vec::new();
        for group in storage.read_all_json(&dir)? {
            let subject = group.get("subject").and_then(Value::as_str);
            if !subject.is_some_and(|s| s.eq_ignore_ascii_case(vak)) {
                continue;
            }
            if !text_list(group.get("docenten"))
                .iter()
                .any(|d| d == user_id)
            {
                continue;
            }
            let students = text_list(group.get("student_ids")).into_iter().collect();
            groups.push((group_wis_sub(&group), students));
        }
        Ok(YearGroups { groups })
    }

    /// Whether `student` is in one of the user's groups that fit `exam` (`None`: any group). A
    /// group whose subcategory is unknown fits every exam (lenient, user 2026-12-09, review 53
    /// M2: a CSV-imported "4awi" stays listed and editable as before step 53).
    fn teaches(&self, student: &str, exam: Option<&Value>) -> bool {
        let want = exam.map(exam_wis_subs).unwrap_or_default();
        self.groups.iter().any(|(sub, students)| {
            students.contains(student)
                && (want.is_empty() || sub.as_ref().is_none_or(|s| want.contains(s)))
        })
    }
}

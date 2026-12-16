// SPDX-License-Identifier: AGPL-3.0-or-later

//! Edit locks (step 41, `docs/reference/edit-locks.md`): what may no longer change or go once
//! data depends on it. This module holds the one "has data" rule (decision 14) that the UI and
//! the write guards share; the guards themselves follow in the same module.

use std::collections::BTreeSet;

use serde_json::Value;

use crate::paths::{RelPath, is_year_name};
use crate::rights::scores::{exam_wi_variants, exam_wis_subs, group_wis_sub};
use crate::rights::{self, Access, Session};
use crate::storage::Storage;
use crate::total_exam::is_total_exam;
use crate::{Error, Result};

pub mod usage;

/// Whether a score record holds anything for `exam` (decision 14): an entry in `scores[exam]`
/// (`"N"`, niet gemaakt, counts: the teacher entered it), an override, a ticked observatie or
/// PO grading.
pub fn has_data(record: &Value, exam: &str) -> bool {
    let entry = |key: &str| record.get(key).and_then(|m| m.get(exam));
    let scores = entry("scores")
        .and_then(Value::as_object)
        .is_some_and(|s| !s.is_empty());
    let override_ = entry("overrides").is_some_and(|o| !o.is_null());
    let observations = entry("observations")
        .and_then(Value::as_array)
        .is_some_and(|a| !a.is_empty());
    let po = entry("po")
        .and_then(Value::as_object)
        .is_some_and(|p| !p.is_empty());
    scores || override_ || observations || po
}

/// Whether a score record holds data for any exam.
pub fn has_any_data(record: &Value) -> bool {
    ["scores", "overrides", "observations", "po"]
        .iter()
        .filter_map(|key| record.get(*key).and_then(Value::as_object))
        .flat_map(|m| m.keys())
        .any(|exam| has_data(record, exam))
}

/// A refusal because a file that could hold data cannot be read: a skipped file could be the
/// one that locks the change (fail closed, as `rubrics::uses_of`).
pub(crate) fn unreadable(what: &str, e: &dyn std::fmt::Display) -> Error {
    Error::EditLocked {
        path: what.to_owned(),
        message: format!(
            "Kan niet nagaan of hier al gegevens bij horen: {what} is onleesbaar ({e}). Herstel \
             het via Gegevenscontrole en probeer het opnieuw."
        ),
    }
}

/// Every score file of one school year and vak, `(student id, record)`; fails closed.
pub(crate) fn score_records(
    storage: &Storage,
    year: &str,
    vak: &str,
) -> Result<Vec<(String, Value)>> {
    let dir = RelPath::parse(&format!("{year}/scores/{vak}"))?;
    let mut out = Vec::new();
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        let Some(id) = name.strip_suffix(".json") else {
            continue;
        };
        let rel = dir.join(&name)?;
        match storage.read_json(&rel) {
            Ok(Some(record)) => out.push((id.to_owned(), record)),
            Ok(None) => {}
            Err(e) => return Err(unreadable(rel.as_str(), &e)),
        }
    }
    Ok(out)
}

/// Whether any student has data for `exam` of `vak` in `year` (one folder read).
pub fn exam_has_data(storage: &Storage, year: &str, vak: &str, exam: &str) -> Result<bool> {
    Ok(score_records(storage, year, vak)?
        .iter()
        .any(|(_, record)| has_data(record, exam)))
}

/// [`students_with_data`] for the bestuur's group edit and the admin's student delete (step
/// 55a.3, review 1.0 m12): ids of every vak, so a docent or gast is refused.
pub fn students_with_data_for(
    storage: &Storage,
    access: &Access,
    year: &str,
) -> Result<BTreeSet<String>> {
    access.require_bestuur_or_admin()?;
    students_with_data(storage, year)
}

/// The students with data in `year`, in any vak.
pub(crate) fn students_with_data(storage: &Storage, year: &str) -> Result<BTreeSet<String>> {
    if !is_year_name(year) {
        return Err(Error::InvalidArgument {
            message: format!("Geen schooljaar: {year:?}"),
        });
    }
    let dir = RelPath::parse(&format!("{year}/scores"))?;
    let mut out = BTreeSet::new();
    for vak in storage
        .list_dir(&dir, true)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        for (id, record) in score_records(storage, year, &vak)? {
            if has_any_data(&record) {
                out.insert(id);
            }
        }
    }
    Ok(out)
}

// ── Guards ─────────────────────────────────────────────────────────────────────────────────

thread_local! {
    /// Set while [`unlocked`] runs on this thread.
    static UNLOCKED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    /// Set while [`save_exam_family`] writes the members it checked together.
    static FAMILY: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Runs `f` with the edit locks lifted on this thread: "Herstellen uit snapshot" is a repair
/// (it puts back a version that existed), not an edit. Nothing else may call it (tests set up
/// older shapes with it).
pub fn unlocked<T>(f: impl FnOnce() -> Result<T>) -> Result<T> {
    struct Reset(bool);
    impl Drop for Reset {
        fn drop(&mut self) {
            UNLOCKED.with(|c| c.set(self.0));
        }
    }
    let _reset = Reset(UNLOCKED.with(|c| c.replace(true)));
    f()
}

fn refuse(rel: &RelPath, message: String) -> Error {
    Error::EditLocked {
        path: rel.to_string(),
        message,
    }
}

/// What kind of file a path is, for the guards.
enum Kind<'a> {
    Students { year: &'a str },
    Group,
    Exam { year: &'a str, id: &'a str },
    Observatie { id: &'a str },
    Other,
}

fn kind(rel: &str) -> Kind<'_> {
    let parts: Vec<&str> = rel.split('/').collect();
    match parts.as_slice() {
        [year, file] if is_year_name(year) && *file == format!("students-{year}.json") => {
            Kind::Students { year }
        }
        [year, "groups", file] if is_year_name(year) && file.ends_with(".json") => Kind::Group,
        [year, "exams", file] if is_year_name(year) => match file.strip_suffix(".json") {
            Some(id) if !id.is_empty() => Kind::Exam { year, id },
            _ => Kind::Other,
        },
        ["observaties", file] => match file.strip_suffix(".json") {
            Some(id) if !id.is_empty() => Kind::Observatie { id },
            _ => Kind::Other,
        },
        _ => Kind::Other,
    }
}

/// Runs under the commit lock, before a JSON write (`Storage::write_json`).
pub(crate) fn guard_write(storage: &Storage, rel: &RelPath, new: &Value) -> Result<()> {
    if UNLOCKED.with(std::cell::Cell::get) {
        return Ok(());
    }
    match kind(rel.as_str()) {
        Kind::Students { year } => guard_students(storage, rel, year, new),
        Kind::Group => guard_group(storage, rel, Some(new)),
        Kind::Exam { year, id } => guard_exam(storage, rel, year, id, new),
        Kind::Observatie { id } => guard_obs(storage, rel, id, new),
        Kind::Other => Ok(()),
    }
}

/// Runs under the commit lock, before a delete (`Storage::delete`).
pub(crate) fn guard_delete(storage: &Storage, rel: &RelPath) -> Result<()> {
    if UNLOCKED.with(std::cell::Cell::get) {
        return Ok(());
    }
    match kind(rel.as_str()) {
        Kind::Group => guard_group(storage, rel, None),
        Kind::Exam { year, id } => guard_exam_delete(storage, rel, year, id),
        Kind::Observatie { id } => guard_obs_delete(storage, rel, id),
        Kind::Students { .. } => Err(refuse(
            rel,
            "Het leerlingenbestand van een schooljaar wordt niet verwijderd.".into(),
        )),
        Kind::Other => Ok(()),
    }
}

/// An id as text (student and question ids are strings; 0.47 turned older numbers into text).
fn id_text(v: &Value) -> Option<String> {
    v.as_str().map(str::to_owned)
}

/// A jaarlaag as text: `"3"` and `3` are the same jaarlaag (see [`same`]).
fn jaarlaag_text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn student_ids(file: &Value) -> BTreeSet<String> {
    file.get("students")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.get("id").and_then(id_text))
        .collect()
}

/// "Jan de Vries (123)" from the year's students file, else "Leerling 123" (review 41 n7).
fn student_label(file: &Value, id: &str) -> String {
    let name = file
        .get("students")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|s| s.get("id").and_then(id_text).as_deref() == Some(id))
        .map(|r| {
            ["voornaam", "tussenvoegsel", "achternaam"]
                .iter()
                .filter_map(|k| r.get(*k).and_then(Value::as_str))
                .map(str::trim)
                .filter(|p| !p.is_empty())
                .collect::<Vec<_>>()
                .join(" ")
        })
        .unwrap_or_default();
    if name.is_empty() {
        format!("Leerling {id}")
    } else {
        format!("{name} ({id})")
    }
}

/// 2.1: a student removed from a year's list must have no data in that year and be in none of
/// its groups.
fn guard_students(storage: &Storage, rel: &RelPath, year: &str, new: &Value) -> Result<()> {
    let old = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?
        .unwrap_or(Value::Null);
    let kept = student_ids(new);
    let removed: Vec<String> = student_ids(&old)
        .into_iter()
        .filter(|id| !kept.contains(id))
        .collect();
    if removed.is_empty() {
        return Ok(());
    }
    let with_data = students_with_data(storage, year)?;
    if let Some(id) = removed.iter().find(|id| with_data.contains(*id)) {
        return Err(refuse(
            rel,
            format!(
                "{} niet verwijderd: er zijn scores ingevoerd voor deze leerling in {year}.",
                student_label(&old, id)
            ),
        ));
    }
    let in_group = groups_of(storage, year)?
        .into_iter()
        .flat_map(|g| group_students(&g))
        .collect::<BTreeSet<_>>();
    if let Some(id) = removed.iter().find(|id| in_group.contains(*id)) {
        return Err(refuse(
            rel,
            format!(
                "{} niet verwijderd: de leerling zit in een groep van {year}.",
                student_label(&old, id)
            ),
        ));
    }
    Ok(())
}

/// Every group file of a year; fails closed.
pub(crate) fn groups_of(storage: &Storage, year: &str) -> Result<Vec<Value>> {
    let dir = RelPath::parse(&format!("{year}/groups"))?;
    let mut out = Vec::new();
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        if !name.ends_with(".json") {
            continue;
        }
        let file = dir.join(&name)?;
        match storage.read_json(&file) {
            Ok(Some(g)) => out.push(g),
            Ok(None) => {}
            Err(e) => return Err(unreadable(file.as_str(), &e)),
        }
    }
    Ok(out)
}

pub(crate) fn group_students(group: &Value) -> Vec<String> {
    group
        .get("student_ids")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(id_text)
        .collect()
}

/// The group fields that stay while a group has students (2.2).
const GROUP_FIELDS: [(&str, &str); 4] = [
    ("name", "naam"),
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("subject", "vak"),
];

/// A value compared as the UI writes it: `"3"` and `3` are the same jaarlaag.
fn same(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (Some(Value::Number(n)), Some(Value::String(s)))
        | (Some(Value::String(s)), Some(Value::Number(n))) => n.to_string() == *s,
        (None | Some(Value::Null), None | Some(Value::Null)) => true,
        _ => a == b,
    }
}

/// 2.2: a group with students keeps its name, jaarlaag, schoolsoort and vak, and is not deleted.
fn guard_group(storage: &Storage, rel: &RelPath, new: Option<&Value>) -> Result<()> {
    let Some(old) = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?
    else {
        return Ok(());
    };
    let members = group_students(&old).len();
    if members == 0 {
        return Ok(());
    }
    let Some(new) = new else {
        return Err(refuse(
            rel,
            format!("Deze groep heeft {members} leerling(en) en kan dus niet worden verwijderd."),
        ));
    };
    // A write that empties the group may change its fields too (the CSV import that replaces a
    // group, D34): no student's scores stay with it.
    if group_students(new).is_empty() {
        return Ok(());
    }
    let changed: Vec<&str> = GROUP_FIELDS
        .iter()
        .filter(|(key, _)| !same(old.get(*key), new.get(*key)))
        .map(|(_, label)| *label)
        .collect();
    if changed.is_empty() {
        return Ok(());
    }
    Err(refuse(
        rel,
        format!(
            "Deze groep heeft leerlingen: {} ligt vast. Haal eerst de leerlingen uit de groep.",
            changed.join(", ")
        ),
    ))
}

// ── Exams and herkansing families ─────────────────────────────────────────────────────────

/// The fields every member of a herkansing family shares (decision 5): changed for all at once
/// (the verzamelkaart) or not at all. The Dutch name is for the message.
const FAMILY_FIELDS: [(&str, &str); 12] = [
    ("type", "PTA"),
    ("diagnostic", "diagnostisch"),
    ("weging", "weging"),
    ("weging_se", "weging SE"),
    ("periode", "periode"),
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("subject", "vak"),
    ("subcategory", "subcategorie"),
    ("subcategories", "subcategorie"),
    ("kind", "soort toets"),
    ("rubric_id", "rubric"),
];

/// The PO fields that stay once its family has data (decision 8). The subcategories have their
/// own rule for every exam (decision 188, `guard_wis_subs`).
const PO_SCOPE_FIELDS: [(&str, &str); 3] = [
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("rubric_id", "rubric"),
];

fn text_of<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

fn parent_of(exam: &Value) -> Option<&str> {
    text_of(exam, "parent_id")
}

fn ids_of(v: &Value, key: &str) -> BTreeSet<String> {
    v.get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(id_text)
        .collect()
}

fn question_ids(exam: &Value) -> BTreeSet<String> {
    exam.get("questions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|q| q.get("id").and_then(id_text))
        .collect()
}

fn exam_path(year: &str, id: &str) -> Result<RelPath> {
    RelPath::parse(&format!("{year}/exams/{id}.json"))
}

fn read_exam(storage: &Storage, year: &str, id: &str) -> Result<Option<Value>> {
    let rel = exam_path(year, id)?;
    storage
        .read_json(&rel)
        .map_err(|e| unreadable(rel.as_str(), &e))
}

/// The ids of the exams of `year` whose `parent_id` is `root` (its herkansingen and inhaal).
fn attempts_of(storage: &Storage, year: &str, root: &str) -> Result<Vec<String>> {
    let dir = RelPath::parse(&format!("{year}/exams"))?;
    let mut out = Vec::new();
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        let Some(id) = name.strip_suffix(".json") else {
            continue;
        };
        if let Some(exam) = read_exam(storage, year, id)?
            && parent_of(&exam) == Some(root)
        {
            out.push(id.to_owned());
        }
    }
    Ok(out)
}

fn vak_of<'a>(old: Option<&'a Value>, new: &'a Value) -> &'a str {
    text_of(new, "subject")
        .or_else(|| old.and_then(|o| text_of(o, "subject")))
        .unwrap_or("")
}

/// The score records of one year and vak, read at most once per guard call: each read decrypts
/// every score file of the vak, under the commit lock (review 1.0 m34).
struct Scores<'a> {
    storage: &'a Storage,
    year: &'a str,
    vak: &'a str,
    records: std::cell::OnceCell<Vec<(String, Value)>>,
}

impl<'a> Scores<'a> {
    fn new(storage: &'a Storage, year: &'a str, vak: &'a str) -> Scores<'a> {
        Scores {
            storage,
            year,
            vak,
            records: std::cell::OnceCell::new(),
        }
    }

    fn records(&self) -> Result<&[(String, Value)]> {
        if let Some(records) = self.records.get() {
            return Ok(records);
        }
        let records = score_records(self.storage, self.year, self.vak)?;
        Ok(self.records.get_or_init(|| records))
    }

    /// Whether any student has data for one of `exams`.
    fn any_data(&self, exams: &[&str]) -> Result<bool> {
        Ok(self
            .records()?
            .iter()
            .any(|(_, record)| exams.iter().any(|e| has_data(record, e))))
    }
}

/// Whether any member of the family of `root` has data (one pass over the records).
fn family_has_data(scores: &Scores<'_>, root: &str) -> Result<bool> {
    if scores.any_data(&[root])? {
        return Ok(true);
    }
    let attempts = attempts_of(scores.storage, scores.year, root)?;
    let ids: Vec<&str> = attempts.iter().map(String::as_str).collect();
    scores.any_data(&ids)
}

fn labels_changed(fields: &[(&str, &str)], old: &Value, new: &Value) -> Vec<String> {
    let mut out: Vec<String> = fields
        .iter()
        .filter(|(key, _)| !same(old.get(*key), new.get(*key)))
        .map(|(_, label)| (*label).to_owned())
        .collect();
    out.dedup(); // `subcategory` and `subcategories` share a label
    out
}

/// Decision 189: every wiskunde test or PO has a subcategory: jaarlaag 1-3 `onderbouw` (set by
/// the app), 4-6 at least one of A-D. Why `exam` breaks that, or `None` (also without a jaarlaag:
/// Gegevenscontrole's).
pub(crate) fn wis_sub_problem(exam: &Value) -> Option<&'static str> {
    if text_of(exam, "subject") != Some("wi") {
        return None;
    }
    let jaarlaag: u32 = exam
        .get("jaarlaag")
        .and_then(jaarlaag_text)
        .and_then(|j| j.trim().parse().ok())?;
    if jaarlaag >= 4 {
        exam_wis_subs(exam).is_empty().then_some(
            "Een wiskundetoets van jaarlaag 4-6 heeft minstens één subcategorie nodig (A, B, C \
             of D).",
        )
    } else {
        let onderbouw = text_of(exam, "subcategory")
            .is_some_and(|s| s.eq_ignore_ascii_case("onderbouw"))
            && exam_wis_subs(exam).is_empty();
        (!onderbouw)
            .then_some("Een wiskundetoets van jaarlaag 1-3 heeft de subcategorie onderbouw.")
    }
}

/// Decision 188: a wiskunde subcategory can always be added to an exam; one is removed only while
/// no student of its groups has data for the exam's family.
fn guard_wis_subs(
    scores: &Scores<'_>,
    rel: &RelPath,
    id: &str,
    old: &Value,
    new: &Value,
) -> Result<()> {
    let after = exam_wis_subs(new);
    let removed: Vec<String> = exam_wis_subs(old)
        .into_iter()
        .filter(|s| !after.contains(s))
        .collect();
    if removed.is_empty() {
        return Ok(());
    }
    let (storage, year, vak) = (scores.storage, scores.year, scores.vak);
    let mut students = BTreeSet::new();
    for g in groups_of(storage, year)? {
        let subject = text_of(&g, "subject").unwrap_or("");
        if subject.eq_ignore_ascii_case(vak)
            && group_wis_sub(&g).is_some_and(|s| removed.contains(&s))
        {
            students.extend(group_students(&g));
        }
    }
    if students.is_empty() {
        return Ok(());
    }
    let root = parent_of(new).or(parent_of(old)).unwrap_or(id).to_owned();
    let mut family = attempts_of(storage, year, &root)?;
    family.push(root);
    let scored = scores
        .records()?
        .iter()
        .any(|(s, rec)| students.contains(s) && family.iter().any(|e| has_data(rec, e)));
    if !scored {
        return Ok(());
    }
    let letters: Vec<String> = removed
        .iter()
        .map(|s| s.trim_start_matches("wis").to_ascii_uppercase())
        .collect();
    Err(refuse(
        rel,
        format!(
            "Er zijn al scores van leerlingen in subcategorie {}: die kan niet meer worden \
             verwijderd.",
            letters.join(", ")
        ),
    ))
}

/// 2.3, 2.4 and the family rule for one exam write.
fn guard_exam(storage: &Storage, rel: &RelPath, year: &str, id: &str, new: &Value) -> Result<()> {
    if let Some(problem) = wis_sub_problem(new) {
        return Err(refuse(rel, problem.into()));
    }
    let old = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?;
    // The scores lie in the saved vak's folder: a write that moves the exam must not look in the
    // new one (review 41 m3).
    let vak = old
        .as_ref()
        .and_then(|o| text_of(o, "subject"))
        .unwrap_or_else(|| vak_of(None, new));
    if let Some(old) = &old {
        let scores = Scores::new(storage, year, vak);
        // 2.3: a test with data keeps its vak (its scores stay under scores/<vak>/).
        if !same(old.get("subject"), new.get("subject")) && scores.any_data(&[id])? {
            return Err(refuse(
                rel,
                "Er zijn scores ingevoerd voor deze toets: het vak ligt vast.".into(),
            ));
        }
        // 2.3: a question of an exam with data stays.
        let kept = question_ids(new);
        let removed = question_ids(old).into_iter().any(|q| !kept.contains(&q));
        if removed && scores.any_data(&[id])? {
            return Err(refuse(
                rel,
                "Er zijn scores ingevoerd voor deze toets: een bestaande vraag kan niet meer \
                 worden verwijderd."
                    .into(),
            ));
        }
        // Decision 99: "alleen puntentotaal" is chosen or dropped only while the exam has no data.
        if is_total_exam(old) != is_total_exam(new) && scores.any_data(&[id])? {
            return Err(refuse(
                rel,
                "Er zijn scores ingevoerd voor deze toets: \"Alleen puntentotaal\" ligt vast."
                    .into(),
            ));
        }
        // Decision 188: a subcategory is removed only while none of its students has data.
        guard_wis_subs(&scores, rel, id, old, new)?;
        // Decision 8: a PO's scope and rubric stay once its family has data.
        if text_of(new, "kind") == Some("po") || text_of(old, "kind") == Some("po") {
            let changed = labels_changed(&PO_SCOPE_FIELDS, old, new);
            let root = parent_of(new).or(parent_of(old)).unwrap_or(id);
            if !changed.is_empty() && family_has_data(&scores, root)? {
                return Err(refuse(
                    rel,
                    format!(
                        "Er zijn al scores voor deze PO: {} ligt vast.",
                        changed.join(", ")
                    ),
                ));
            }
        }
    }
    if FAMILY.with(std::cell::Cell::get) {
        return Ok(());
    }
    guard_family_member(storage, rel, year, id, old.as_ref(), new)
}

/// Decision 5 for a write of one member on its own.
fn guard_family_member(
    storage: &Storage,
    rel: &RelPath,
    year: &str,
    id: &str,
    old: Option<&Value>,
    new: &Value,
) -> Result<()> {
    if let Some(root_id) = parent_of(new) {
        // An attempt: what it changes must agree with its original.
        let Some(root) = read_exam(storage, year, root_id)? else {
            return Ok(()); // an orphan: Gegevenscontrole reports it
        };
        let mut changed: Vec<String> = FAMILY_FIELDS
            .iter()
            .filter(|(key, _)| {
                let was = old.and_then(|o| o.get(*key));
                (old.is_none() || !same(was, new.get(*key))) && !same(new.get(*key), root.get(*key))
            })
            .map(|(_, label)| (*label).to_owned())
            .collect();
        changed.dedup(); // `subcategory` and `subcategories` share a label
        if !changed.is_empty() {
            return Err(refuse(
                rel,
                format!(
                    "{} hoort bij de verzamelkaart: pas het daar aan, voor alle pogingen tegelijk.",
                    changed.join(", ")
                ),
            ));
        }
        let (root_obs, new_obs) = (ids_of(&root, "obs_ids"), ids_of(new, "obs_ids"));
        let had = old.map(|o| ids_of(o, "obs_ids")).unwrap_or_default();
        let dropped = root_obs.iter().any(|o| !new_obs.contains(o));
        // Decision 207: never one the original lacks, not even one the attempt had.
        let gained = new_obs.iter().any(|o| !root_obs.contains(o));
        if (old.is_none() || had != new_obs) && (dropped || gained) {
            return Err(refuse(
                rel,
                "De observaties van een herkansing of inhaaltoets zijn die van het origineel: pas \
                 ze aan bij het origineel."
                    .into(),
            ));
        }
        return Ok(());
    }
    // An original: family fields and observaties go through save_exam_family once it has
    // attempts.
    let Some(old) = old else { return Ok(()) };
    let mut changed = labels_changed(&FAMILY_FIELDS, old, new);
    if ids_of(old, "obs_ids") != ids_of(new, "obs_ids") {
        changed.push("observaties".into());
    }
    if changed.is_empty() || attempts_of(storage, year, id)?.is_empty() {
        return Ok(());
    }
    Err(refuse(
        rel,
        format!(
            "Deze toets heeft herkansingen: {} pas je aan via de verzamelkaart, voor alle \
             pogingen tegelijk.",
            changed.join(", ")
        ),
    ))
}

/// 2.3, 10 m6: an exam with data or with attempts is not deleted.
fn guard_exam_delete(storage: &Storage, rel: &RelPath, year: &str, id: &str) -> Result<()> {
    let Some(old) = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?
    else {
        return Ok(());
    };
    if !attempts_of(storage, year, id)?.is_empty() {
        return Err(refuse(
            rel,
            "Er zijn herkansingen gekoppeld aan deze toets. Verwijder die eerst.".into(),
        ));
    }
    if exam_has_data(storage, year, vak_of(Some(&old), &old), id)? {
        return Err(refuse(
            rel,
            "Er zijn scores ingevoerd voor deze toets, de toets kan dus niet worden verwijderd."
                .into(),
        ));
    }
    Ok(())
}

/// [`save_exam_family`] for a session (review 1.0 m12): every exam of the family must be a write
/// the session may do on its own (step 55a.3: the login vak's). Nothing is saved when one is
/// refused.
pub fn save_exam_family_as(
    storage: &Storage,
    session: Option<&Session>,
    year: &str,
    exams: &[Value],
    now: std::time::SystemTime,
) -> Result<Vec<Value>> {
    for exam in exams {
        let id = text_of(exam, "id").unwrap_or_default();
        let rel = RelPath::parse(&format!("{year}/exams/{id}.json"))?;
        rights::check_json_write(storage, session, &rel, Some(exam))?;
    }
    let user = session.map(|s| s.user_id.as_str());
    save_exam_family(storage, year, exams, user, now)
}

/// Saves a whole herkansing family at once (decision 5): the original and every attempt, as
/// the verzamelkaart and the test editor change them. Checks that the members agree on the
/// family fields and that every attempt keeps the original's observaties, then saves the
/// attempts and the original last (a failure halfway leaves the original as it was, so saving
/// again repeats it), each with its own `_meta.rev` check (`Storage::save_entity`). The other
/// locks still apply to each member.
pub(crate) fn save_exam_family(
    storage: &Storage,
    year: &str,
    exams: &[Value],
    user_id: Option<&str>,
    now: std::time::SystemTime,
) -> Result<Vec<Value>> {
    let bad = |message: String| Error::InvalidArgument { message };
    if !is_year_name(year) {
        return Err(bad(format!("Geen schooljaar: {year:?}")));
    }
    let roots: Vec<&Value> = exams.iter().filter(|e| parent_of(e).is_none()).collect();
    let [root] = roots.as_slice() else {
        return Err(bad("Een toetsfamilie heeft precies één origineel.".into()));
    };
    let root_id = text_of(root, "id").ok_or_else(|| bad("Toets zonder id.".into()))?;
    let root_rel = exam_path(year, root_id)?;
    let mut given = BTreeSet::new();
    for e in exams {
        let id = text_of(e, "id").ok_or_else(|| bad("Toets zonder id.".into()))?;
        // The id becomes a file name: a nested path would miss the guards (review 41 n6).
        if id.contains(['/', '\\']) || id.starts_with('.') {
            return Err(bad(format!("Ongeldig toets-id: {id:?}")));
        }
        if e != *root && parent_of(e) != Some(root_id) {
            return Err(bad(format!("{id} hoort niet bij {root_id}.")));
        }
        given.insert(id.to_owned());
    }
    // Every attempt on disk must be in it, or it would no longer agree.
    if let Some(missing) = attempts_of(storage, year, root_id)?
        .into_iter()
        .find(|id| !given.contains(id))
    {
        return Err(refuse(
            &root_rel,
            format!("Poging {missing} ontbreekt. Open de verzamelkaart opnieuw."),
        ));
    }
    let root_obs = ids_of(root, "obs_ids");
    for e in exams.iter().filter(|e| parent_of(e).is_some()) {
        let changed = labels_changed(&FAMILY_FIELDS, root, e);
        if !changed.is_empty() {
            return Err(refuse(
                &root_rel,
                format!("De pogingen verschillen in {}.", changed.join(", ")),
            ));
        }
        if root_obs.iter().any(|o| !ids_of(e, "obs_ids").contains(o)) {
            return Err(refuse(
                &root_rel,
                "Een poging mist een observatie van het origineel.".into(),
            ));
        }
        // An attempt has exactly the original's observaties (decision 5; 0.47 gave the
        // original those only a resit had, decision 207).
        if ids_of(e, "obs_ids").iter().any(|o| !root_obs.contains(o)) {
            return Err(refuse(
                &root_rel,
                "De observaties van een herkansing of inhaaltoets zijn die van het origineel: pas \
                 ze aan bij het origineel."
                    .into(),
            ));
        }
    }
    struct Reset(bool);
    impl Drop for Reset {
        fn drop(&mut self) {
            FAMILY.with(|c| c.set(self.0));
        }
    }
    let _reset = Reset(FAMILY.with(|c| c.replace(true)));
    let mut saved = Vec::new();
    for e in exams
        .iter()
        .filter(|e| parent_of(e).is_some())
        .chain(std::iter::once(*root))
    {
        let id = text_of(e, "id").unwrap_or_default();
        let base_rev = e
            .get("_meta")
            .and_then(|m| m.get("rev"))
            .and_then(Value::as_i64);
        saved.push(storage.save_entity(&exam_path(year, id)?, e, base_rev, false, user_id, now)?);
    }
    Ok(saved)
}

// ── Observaties ───────────────────────────────────────────────────────────────────────────

/// A test that links an observatie, as the rules read it.
struct LinkedTest {
    title: String,
    jaarlaag: String,
    schoolsoort: Vec<String>,
    subject: String,
    /// `exam_wi_variants`: empty when any wiskunde variant fits.
    variants: Vec<String>,
}

/// What links an observatie: tests (any year), rubrics and opdrachten.
#[derive(Default)]
struct ObsLinks {
    tests: Vec<LinkedTest>,
    /// `(naam, jaarlagen, schoolsoorten, vak)` of each linked rubric.
    rubrics: Vec<(String, Vec<String>, Vec<String>, String)>,
    opdrachten: Vec<String>,
}

fn texts(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(id_text)
        .collect()
}

fn links_of(storage: &Storage, id: &str) -> Result<ObsLinks> {
    let mut out = ObsLinks::default();
    let label = |v: &Value, key: &str| text_of(v, key).unwrap_or("?").to_owned();
    for year in storage
        .try_list_years()
        .map_err(|e| unreadable("de gedeelde map", &e))?
    {
        let dir = RelPath::parse(&format!("{year}/exams"))?;
        for name in storage
            .list_dir(&dir, false)
            .map_err(|e| unreadable(dir.as_str(), &e))?
        {
            let Some(exam_id) = name.strip_suffix(".json") else {
                continue;
            };
            let Some(exam) = read_exam(storage, &year, exam_id)? else {
                continue;
            };
            if ids_of(&exam, "obs_ids").contains(id) {
                out.tests.push(LinkedTest {
                    title: format!("{} ({year})", label(&exam, "title")),
                    jaarlaag: exam
                        .get("jaarlaag")
                        .and_then(jaarlaag_text)
                        .unwrap_or_default(),
                    schoolsoort: texts(&exam, "schoolsoort"),
                    subject: label(&exam, "subject"),
                    variants: exam_wi_variants(&exam),
                });
            }
        }
    }
    let dir = RelPath::parse(crate::rubrics::RUBRICS_DIR)?;
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        if !name.ends_with(".json") {
            continue;
        }
        let file = dir.join(&name)?;
        let Some(rubric) = storage
            .read_json(&file)
            .map_err(|e| unreadable(file.as_str(), &e))?
        else {
            continue;
        };
        let in_categories = rubric
            .get("categories")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .any(|c| ids_of(c, "obs_ids").contains(id));
        if ids_of(&rubric, "obs_ids").contains(id) || in_categories {
            out.rubrics.push((
                label(&rubric, "naam"),
                texts(&rubric, "jaarlagen"),
                texts(&rubric, "schoolsoort"),
                label(&rubric, "subject"),
            ));
        }
    }
    for opdracht in crate::opdracht_images::read_all(storage)? {
        if ids_of(&opdracht, "observaties").contains(id) {
            out.opdrachten.push(label(&opdracht, "naam"));
        }
    }
    Ok(out)
}

/// Decision 13, 2.6: a linked observatie is not deleted; the message names what links it.
fn guard_obs_delete(storage: &Storage, rel: &RelPath, id: &str) -> Result<()> {
    let links = links_of(storage, id)?;
    let mut names: Vec<String> = Vec::new();
    names.extend(links.tests.iter().map(|t| format!("toets {}", t.title)));
    names.extend(links.rubrics.iter().map(|r| format!("rubric {}", r.0)));
    names.extend(links.opdrachten.iter().map(|o| format!("opdracht {o}")));
    if names.is_empty() {
        return Ok(());
    }
    Err(refuse(
        rel,
        format!(
            "Deze observatie is gekoppeld en kan dus niet worden verwijderd: {}.",
            names.join(", ")
        ),
    ))
}

/// The vakken of an observatie (`subjects`).
fn obs_vakken(obs: &Value) -> Vec<String> {
    texts(obs, "subjects")
}

/// Toetstypes (decision 23; 0.47 gave every observatie the list).
fn toetstypes(obs: &Value) -> Vec<String> {
    texts(obs, crate::rubrics::TOETSTYPES_FIELD)
}

/// Whether `value` is allowed by `list`, where an empty list allows everything (an observatie
/// without jaarlagen or schoolsoort passes the Observaties tab's filters too).
fn allows(list: &[String], value: &str) -> bool {
    list.is_empty() || list.iter().any(|v| v == value)
}

/// The wiskunde variants an observatie names; a test or rubric of vak `wi` fits any of them (the
/// UI's `obsMatchesSubject`, `WI_VARIANTS`).
const WI_VARIANTS: [&str; 5] = ["wisob", "wisa", "wisb", "wisc", "wisd"];

/// Whether an observatie with vakken `vak` fits a test or rubric of `subject`.
fn fits_vak(vak: &[String], subject: &str) -> bool {
    if subject == "wi" {
        vak.iter().any(|v| WI_VARIANTS.contains(&v.as_str()))
    } else {
        vak.iter().any(|v| v == subject)
    }
}

/// Whether an observatie with vakken `vak` fits a test of `subject` whose observaties must name
/// one of `variants` (decision 188; empty: `fits_vak`).
fn fits_test_vak(vak: &[String], subject: &str, variants: &[String]) -> bool {
    if subject != "wi" || variants.is_empty() {
        return fits_vak(vak, subject);
    }
    vak.iter()
        .any(|v| variants.iter().any(|w| w.eq_ignore_ascii_case(v)))
}

/// The variants as a refusal names them: `WisA/WisC`, `Wis OB`.
fn variants_label(variants: &[String]) -> String {
    variants
        .iter()
        .map(|v| match v.as_str() {
            "wisob" => "Wis OB".to_owned(),
            other => format!(
                "Wis{}",
                other.trim_start_matches("wis").to_ascii_uppercase()
            ),
        })
        .collect::<Vec<_>>()
        .join("/")
}

/// A vak as the refusal names it.
fn vak_label(subject: &str) -> &str {
    if subject == "wi" { "wiskunde" } else { subject }
}

/// What one linked test (`jaarlaag`, `schoolsoort`, `subject`, `variants`) uses that `obs` does
/// not allow.
fn test_misfits(
    obs: &Value,
    jaarlaag: &str,
    schoolsoort: &[String],
    subject: &str,
    variants: &[String],
) -> Vec<String> {
    let (jl, ss, vak) = (
        texts(obs, "jaarlagen"),
        texts(obs, "schoolsoort"),
        obs_vakken(obs),
    );
    let mut out = Vec::new();
    if !allows(&jl, jaarlaag) {
        out.push(format!("jaarlaag {jaarlaag}"));
    }
    out.extend(schoolsoort.iter().filter(|s| !allows(&ss, s)).cloned());
    out.extend(vak_misfit(&vak, subject, variants));
    out
}

/// "vak ..." when `vak` does not fit a test of `subject` and `variants`.
fn vak_misfit(vak: &[String], subject: &str, variants: &[String]) -> Option<String> {
    if fits_test_vak(vak, subject, variants) {
        None
    } else if subject == "wi" && !variants.is_empty() {
        Some(format!("vak {}", variants_label(variants)))
    } else {
        Some(format!("vak {}", vak_label(subject)))
    }
}

/// What one linked rubric uses that `obs` does not allow.
fn rubric_misfits(
    obs: &Value,
    jaarlagen: &[String],
    schoolsoort: &[String],
    subject: &str,
) -> Vec<String> {
    let (jl, ss, vak) = (
        texts(obs, "jaarlagen"),
        texts(obs, "schoolsoort"),
        obs_vakken(obs),
    );
    let mut out: Vec<String> = jaarlagen
        .iter()
        .filter(|j| !allows(&jl, j))
        .map(|j| format!("jaarlaag {j}"))
        .collect();
    out.extend(schoolsoort.iter().filter(|s| !allows(&ss, s)).cloned());
    if !fits_vak(&vak, subject) {
        out.push(format!("vak {}", vak_label(subject)));
    }
    out
}

/// Whether two schoolsoort lists share one; an empty list stands for all of them.
fn shares(a: &[String], b: &[String]) -> bool {
    a.is_empty() || b.is_empty() || a.iter().any(|s| b.contains(s))
}

/// Gegevenscontrole (other PCs, edit-locks.md section 5): why the test `exam` should not have the
/// observatie `obs`, by the rule the test editor offers observaties with (`toets-edit.ts`:
/// toetstype Toets, the jaarlaag, a shared schoolsoort, the vak). A link that rule never makes
/// came from elsewhere. Empty when it fits. The write guard is stricter (decision 12: no value
/// in use is removed), so the app cannot make what this reports.
pub(crate) fn obs_misfits_test(obs: &Value, exam: &Value) -> Vec<String> {
    let jaarlaag = exam
        .get("jaarlaag")
        .and_then(jaarlaag_text)
        .unwrap_or_default();
    let (ss, mine) = (texts(exam, "schoolsoort"), texts(obs, "schoolsoort"));
    let subject = text_of(exam, "subject").unwrap_or("?");
    let mut out = Vec::new();
    if !allows(&texts(obs, "jaarlagen"), &jaarlaag) {
        out.push(format!("jaarlaag {jaarlaag}"));
    }
    if !shares(&ss, &mine) {
        out.push(ss.join("/"));
    }
    out.extend(vak_misfit(
        &obs_vakken(obs),
        subject,
        &exam_wi_variants(exam),
    ));
    if !toetstypes(obs).iter().any(|t| t == "toets") {
        out.push("toetstype Toets".into());
    }
    out
}

/// Gegevenscontrole: why PO `po` should not have its rubric, by the rule the PO form offers
/// rubrics with (`matchingRubrics`: the vak, a shared schoolsoort, the jaarlaag). Empty when it
/// fits. The rubric's write guard is stricter (decision 9).
pub(crate) fn po_misfits_rubric(po: &Value, rubric: &Value) -> Vec<String> {
    let (ss, theirs) = (texts(po, "schoolsoort"), texts(rubric, "schoolsoort"));
    let mut out = Vec::new();
    if let Some(j) = po.get("jaarlaag").and_then(jaarlaag_text)
        && !texts(rubric, "jaarlagen").contains(&j)
    {
        out.push(format!("jaarlaag {j}"));
    }
    if !shares(&ss, &theirs) {
        out.push(ss.join("/"));
    }
    if let (Some(m), Some(t)) = (text_of(po, "subject"), text_of(rubric, "subject"))
        && m != t
    {
        out.push(format!("vak {m}"));
    }
    out
}

/// What a linked test or rubric uses that `obs` does not allow.
fn misfits(links: &ObsLinks, obs: &Value) -> Vec<String> {
    let tt = toetstypes(obs);
    let mut out = Vec::new();
    for t in &links.tests {
        for m in test_misfits(obs, &t.jaarlaag, &t.schoolsoort, &t.subject, &t.variants) {
            out.push(format!("{m} (toets {})", t.title));
        }
    }
    if !links.tests.is_empty() && !tt.iter().any(|t| t == "toets") {
        out.push("toetstype Toets".into());
    }
    for (naam, jaarlagen, schoolsoort, subject) in &links.rubrics {
        for m in rubric_misfits(obs, jaarlagen, schoolsoort, subject) {
            out.push(format!("{m} (rubric {naam})"));
        }
    }
    if !links.rubrics.is_empty() && !tt.iter().any(|t| t == "po") {
        out.push("toetstype PO".into());
    }
    out
}

/// Decision 12 and the toetstype rule (2.6): what a linked test or rubric uses stays. Only what
/// this write takes away counts: a link that already did not fit is Gegevenscontrole's.
fn guard_obs(storage: &Storage, rel: &RelPath, id: &str, new: &Value) -> Result<()> {
    let Some(old) = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?
    else {
        return Ok(());
    };
    // The vakken as the rules read them, so an older single `subject` that becomes the same
    // `subjects` list starts no link scan (review 41 n11).
    let narrowed = ["jaarlagen", "schoolsoort"]
        .iter()
        .any(|f| old.get(*f) != new.get(*f))
        || obs_vakken(&old) != obs_vakken(new)
        || toetstypes(&old) != toetstypes(new);
    if !narrowed {
        return Ok(());
    }
    let links = links_of(storage, id)?;
    let before = misfits(&links, &old);
    let mut taken: Vec<String> = misfits(&links, new)
        .into_iter()
        .filter(|m| !before.contains(m))
        .collect();
    taken.sort();
    taken.dedup();
    if taken.is_empty() {
        return Ok(());
    }
    Err(refuse(
        rel,
        format!(
            "Deze observatie is gekoppeld, dus dit blijft erin: {}.",
            taken.join("; ")
        ),
    ))
}

#[cfg(test)]
mod tests;

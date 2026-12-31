// SPDX-License-Identifier: AGPL-3.0-or-later

//! Edit locks (step 41, `docs/reference/edit-locks.md`): what may no longer change or go once
//! data depends on it. This module holds the one "has data" rule (decision 14) that the UI and
//! the write guards share; the guards themselves follow in the same module.

use std::collections::BTreeSet;

use serde_json::Value;

use crate::ids::{id_text, text_list, text_of, text_or_number};
use crate::paths::{RelPath, is_year_name};
use crate::rights::{self, Access, Session};
use crate::storage::Storage;
use crate::total_exam::is_total_exam;
use crate::vakken::items::{exam_categorie, exam_vakken, group_vak, names_groups, takes};
use crate::vakken::model::{SchoolVakken, item_problems};
use crate::{Error, Result};

mod combined;
pub mod school;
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
pub(crate) fn has_any_data(record: &Value) -> bool {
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
/// (it puts back a version that existed), not an edit, and so is `maatwerk-cli admin reset-pin`
/// (the admin guard, M2.1), and the migration to 1.3 (`migrate_13::run`, M3.2). Nothing else may
/// call it (tests set up older shapes with it).
pub(crate) fn unlocked<T>(f: impl FnOnce() -> Result<T>) -> Result<T> {
    struct Reset(bool);
    impl Drop for Reset {
        fn drop(&mut self) {
            UNLOCKED.with(|c| c.set(self.0));
        }
    }
    let _reset = Reset(UNLOCKED.with(|c| c.replace(true)));
    f()
}

pub(crate) fn is_unlocked() -> bool {
    UNLOCKED.with(std::cell::Cell::get)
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
    School,
    Eindtermen,
    Other,
}

fn kind(rel: &str) -> Kind<'_> {
    let parts: Vec<&str> = rel.split('/').collect();
    match parts.as_slice() {
        ["school.json"] => Kind::School,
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
        _ if crate::eindtermen::bestand::LijstNaam::of_path(rel).is_some() => Kind::Eindtermen,
        _ => Kind::Other,
    }
}

/// Runs under the commit lock, before a JSON write (`Storage::write_json`).
pub(crate) fn guard_write(storage: &Storage, rel: &RelPath, new: &Value) -> Result<()> {
    if is_unlocked() {
        return Ok(());
    }
    crate::auth::admins::guard_write(storage, rel, new)?;
    match kind(rel.as_str()) {
        Kind::Students { year } => guard_students(storage, rel, year, new),
        Kind::Group => guard_group(storage, rel, Some(new)),
        Kind::Exam { year, id } => guard_exam(storage, rel, year, id, new),
        Kind::Observatie { id } => guard_obs(storage, rel, id, new),
        Kind::School => school::guard_school(storage, rel, new),
        Kind::Eindtermen => match crate::eindtermen::gebruik::guard_lijst(storage, rel, new)? {
            Some(message) => Err(refuse(rel, message)),
            None => Ok(()),
        },
        Kind::Other => Ok(()),
    }
}

/// Runs under the commit lock, before a delete (`Storage::delete`).
pub(crate) fn guard_delete(storage: &Storage, rel: &RelPath) -> Result<()> {
    if is_unlocked() {
        return Ok(());
    }
    crate::auth::admins::guard_delete(storage, rel)?;
    match kind(rel.as_str()) {
        Kind::Group => guard_group(storage, rel, None),
        Kind::Exam { year, id } => guard_exam_delete(storage, rel, year, id),
        Kind::Observatie { id } => guard_obs_delete(storage, rel, id),
        Kind::Students { .. } => Err(refuse(
            rel,
            "Het leerlingenbestand van een schooljaar wordt niet verwijderd.".into(),
        )),
        // `rights::check_school_write` refuses a delete once the school has vakken.
        // A list is never deleted (`rights::check_json_write`).
        Kind::School | Kind::Eindtermen | Kind::Other => Ok(()),
    }
}

fn student_ids(file: &Value) -> BTreeSet<String> {
    file.get("students")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.get("id").and_then(id_text))
        .map(str::to_owned)
        .collect()
}

/// "Jan de Vries (123)" from the year's students file, else "Leerling 123" (review 41 n7).
fn student_label(file: &Value, id: &str) -> String {
    let name = file
        .get("students")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|s| s.get("id").and_then(id_text) == Some(id))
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
    text_list(group.get("student_ids"))
}

/// The group fields that stay while a group has students (2.2).
const GROUP_FIELDS: [(&str, &str); 5] = [
    ("name", "naam"),
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("subject", "sectie"),
    ("vak", "vak"),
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

/// 2.2: a group with students keeps its name, jaarlaag, schoolsoort and vak, and is not deleted. No
/// student gets both vakken of a combination ([`combined`]).
fn guard_group(storage: &Storage, rel: &RelPath, new: Option<&Value>) -> Result<()> {
    let old = storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?;
    if let Some(old) = &old {
        guard_group_fields(rel, old, new)?;
    }
    match new {
        Some(new) => combined::guard_group(storage, rel, old.as_ref(), new),
        None => Ok(()),
    }
}

fn guard_group_fields(rel: &RelPath, old: &Value, new: Option<&Value>) -> Result<()> {
    let members = group_students(old).len();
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
        // An unknown vak may be filled in (M3 decision 63).
        .filter(|(key, _)| *key != "vak" || group_vak(old).is_some())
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
const FAMILY_FIELDS: [(&str, &str); 13] = [
    ("type", "PTA"),
    ("diagnostic", "diagnostisch"),
    ("weging", "weging"),
    ("weging_se", "weging SE"),
    ("periode", "periode"),
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("subject", "sectie"),
    ("vakken", "vak"),
    ("groepen", "groepen"),
    ("kind", "soort toets"),
    ("rubric_id", "rubric"),
    ("taxonomie", "taxonomie"),
];

/// The PO fields that stay once its family has data (decision 8). The vakken have their own
/// rule for every exam (decision 188, `guard_vakken`).
const PO_SCOPE_FIELDS: [(&str, &str); 3] = [
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("rubric_id", "rubric"),
];

fn parent_of(exam: &Value) -> Option<&str> {
    text_of(exam, "parent_id")
}

fn ids_of(v: &Value, key: &str) -> BTreeSet<String> {
    text_list(v.get(key)).into_iter().collect()
}

fn question_ids(exam: &Value) -> BTreeSet<String> {
    exam.get("questions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|q| q.get("id").and_then(id_text))
        .map(str::to_owned)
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
    fields
        .iter()
        .filter(|(key, _)| !same_field(key, old, new))
        .map(|(_, label)| (*label).to_owned())
        .collect()
}

/// [`same`] for one field of an exam; the order of its `groepen` says nothing.
fn same_field(key: &str, a: &Value, b: &Value) -> bool {
    if key == "groepen" && names_groups(a) && names_groups(b) {
        return ids_of(a, key) == ids_of(b, key);
    }
    same(a.get(key), b.get(key))
}

/// Decision 189, M3 decision 58: an exam has at least one vak, each of its own sectie. Why `exam`
/// breaks that, or `None` (also when the sectie has no vakken in `school.json`).
pub(crate) fn exam_vak_problem(school: &SchoolVakken, exam: &Value) -> Option<String> {
    let sectie = text_of(exam, "subject").unwrap_or("");
    if school.vakken_of(sectie).is_empty() {
        return None;
    }
    let vakken = exam_vakken(exam);
    if vakken.is_empty() {
        return Some("Een toets heeft minstens één vak nodig.".into());
    }
    let keys: Vec<&str> = vakken.iter().map(String::as_str).collect();
    item_problems(school, sectie, &keys).into_iter().next()
}

/// Decision 188: a vak can always be added to an exam; one is removed only while no student of its
/// groups has data for the exam's family.
fn guard_vakken(
    school: &SchoolVakken,
    scores: &Scores<'_>,
    rel: &RelPath,
    id: &str,
    old: &Value,
    new: &Value,
) -> Result<()> {
    let after = exam_vakken(new);
    let removed: Vec<String> = exam_vakken(old)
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
        if subject.eq_ignore_ascii_case(vak) && group_vak(&g).is_some_and(|s| removed.contains(&s))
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
    let names: Vec<&str> = removed.iter().map(|v| school.naam(v)).collect();
    Err(refuse(
        rel,
        format!(
            "Er zijn al scores van leerlingen van {}: dat vak kan niet meer worden verwijderd.",
            names.join(", ")
        ),
    ))
}

/// The fields that decide which groups fit an exam.
const SCOPE_FIELDS: [(&str, &str); 3] = [
    ("jaarlaag", "jaarlaag"),
    ("schoolsoort", "schoolsoort"),
    ("vakken", "vak"),
];

fn group_names(groups: &[&Value]) -> String {
    let names: Vec<&str> = groups
        .iter()
        .map(|g| text_of(g, "name").or(text_of(g, "id")).unwrap_or("?"))
        .collect();
    names.join(", ")
}

/// Refuses when a student in a projectgroep of the PO `new` has a group in `unticked` and none that
/// takes it.
fn guard_placed(rel: &RelPath, new: &Value, groups: &[Value], unticked: &[&Value]) -> Result<()> {
    let stay: BTreeSet<String> = groups
        .iter()
        .filter(|g| takes(new, g))
        .flat_map(group_students)
        .collect();
    let placed: BTreeSet<String> = new
        .get("projectgroepen")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .flat_map(group_students)
        .filter(|s| !stay.contains(s))
        .collect();
    match unticked
        .iter()
        .find(|g| group_students(g).iter().any(|s| placed.contains(s)))
    {
        None => Ok(()),
        Some(g) => Err(refuse(
            rel,
            format!(
                "Leerlingen van groep {} zitten nog in een projectgroep. Haal ze daar eerst uit.",
                group_names(&[g])
            ),
        )),
    }
}

/// 2.3, M3 decisions 47, 62: the groups an exam names fit it and are of one category, there is at
/// least one, and one that has scores for the exam's family stays. Only what this write changes
/// counts: an exam that had no groups, or groups of two categories, stays savable. A new
/// herkansing is compared with its original, whose groups it has to have.
fn guard_groepen(
    school: &SchoolVakken,
    scores: &Scores<'_>,
    rel: &RelPath,
    id: &str,
    old: Option<&Value>,
    new: &Value,
) -> Result<()> {
    let moved = old.is_none_or(|o| !labels_changed(&SCOPE_FIELDS, o, new).is_empty());
    let unchanged = old.is_some_and(|o| same_field("groepen", o, new));
    if !names_groups(new) && old.is_none_or(|o| !names_groups(o)) || (unchanged && !moved) {
        return Ok(());
    }
    let (storage, year) = (scores.storage, scores.year);
    let subject = vak_of(old, new);
    let mut groups = groups_of(storage, year)?;
    groups.retain(|g| {
        text_of(g, "subject")
            .unwrap_or("")
            .eq_ignore_ascii_case(subject)
    });

    let original = match (old, parent_of(new)) {
        (None, Some(root)) => read_exam(storage, year, root)?,
        _ => None,
    };
    let before = old.or(original.as_ref());
    // `e` as if it named no groups; a schoolsoort combined with its own fits too.
    let anyone = |e: &Value| {
        let mut e = e.clone();
        let soorten = exam_categorie(school, &e, &[]).1.schoolsoorten;
        if let Some(fields) = e.as_object_mut() {
            fields.remove("groepen");
            fields.insert("schoolsoort".into(), soorten.into());
        }
        e
    };
    let fitting = anyone(new);

    if let Some(old) = old {
        let gone: Vec<&Value> = groups
            .iter()
            .filter(|g| takes(old, g) && !takes(new, g))
            .collect();
        let root = parent_of(new).or(parent_of(old)).unwrap_or(id).to_owned();
        let family = if gone.is_empty() {
            Vec::new()
        } else {
            let mut family = attempts_of(storage, year, &root)?;
            family.push(root);
            family
        };
        for g in &gone {
            let students = group_students(g);
            let scored = scores
                .records()?
                .iter()
                .any(|(s, rec)| students.contains(s) && family.iter().any(|e| has_data(rec, e)));
            if scored {
                return Err(refuse(
                    rel,
                    format!(
                        "Groep {} heeft al scores voor deze toets en kan er niet uit.",
                        group_names(&[g])
                    ),
                ));
            }
        }
        // A PO that stays where it is: whoever is in a projectgroep keeps a group.
        if !moved {
            guard_placed(rel, new, &groups, &gone)?;
        }
    } else if parent_of(new).is_none() {
        let unticked: Vec<&Value> = groups
            .iter()
            .filter(|g| takes(&fitting, g) && !takes(new, g))
            .collect();
        guard_placed(rel, new, &groups, &unticked)?;
    }

    if !names_groups(new) {
        return Ok(());
    }
    let had = before.map(|o| ids_of(o, "groepen")).unwrap_or_default();
    let named = ids_of(new, "groepen");
    // A herkansing has what its original has, also when that is nothing.
    if named.is_empty() && parent_of(new).is_none() && (old.is_none() || !had.is_empty()) {
        return Err(refuse(
            rel,
            "Kies minstens één groep voor deze toets.".into(),
        ));
    }
    // Also refused: a group that fitted the exam before it moved, and no longer does.
    let fitted = before.map(&anyone);
    for g in &named {
        let group = groups.iter().find(|x| text_of(x, "id") == Some(g));
        let checked =
            !had.contains(g) || group.is_some_and(|x| fitted.as_ref().is_some_and(|e| takes(e, x)));
        if checked && !group.is_some_and(|x| takes(&fitting, x)) {
            return Err(refuse(
                rel,
                format!(
                    "Groep {} past niet bij de schoolsoort, de jaarlaag en het vak van deze toets.",
                    group.map_or_else(|| g.clone(), |x| group_names(&[x]))
                ),
            ));
        }
    }
    let spans = |e: &Value| school::categories(school, e, &groups).len();
    let after = spans(new);
    if after > 1 && before.is_none_or(|o| after > spans(o)) {
        return Err(refuse(
            rel,
            "De groepen en vakken van één toets horen bij één categorie. Kies groepen van één \
             schoolsoort en vak, of van een combinatie in Vakken & secties."
                .into(),
        ));
    }
    Ok(())
}

/// 2.3, 2.4 and the family rule for one exam write.
fn guard_exam(storage: &Storage, rel: &RelPath, year: &str, id: &str, new: &Value) -> Result<()> {
    let school = SchoolVakken::of(storage);
    if let Some(problem) = exam_vak_problem(&school, new) {
        return Err(refuse(rel, problem));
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
    let scores = Scores::new(storage, year, vak);
    if let Some(old) = &old {
        // 2.3: a test with data keeps its vak (its scores stay under scores/<vak>/).
        if !same(old.get("subject"), new.get("subject")) && scores.any_data(&[id])? {
            return Err(refuse(
                rel,
                "Er zijn scores ingevoerd voor deze toets: de sectie ligt vast.".into(),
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
        // Decision 188: a vak is removed only while none of its students has data.
        guard_vakken(&school, &scores, rel, id, old, new)?;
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
    guard_groepen(&school, &scores, rel, id, old.as_ref(), new)?;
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
        let changed: Vec<String> = FAMILY_FIELDS
            .iter()
            .filter(|(key, _)| {
                old.is_none_or(|o| !same_field(key, o, new)) && !same_field(key, new, &root)
            })
            .map(|(_, label)| (*label).to_owned())
            .collect();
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
    /// Empty: any vak of the sectie fits.
    vakken: Vec<String>,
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
    text_list(v.get(key))
}

/// The `jaarlagen` of a rubric or an observatie; a number counts as its text.
fn jaarlagen_of(v: &Value) -> Vec<String> {
    v.get("jaarlagen")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(text_or_number)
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
                        .and_then(text_or_number)
                        .unwrap_or_default(),
                    schoolsoort: texts(&exam, "schoolsoort"),
                    subject: label(&exam, "subject"),
                    vakken: exam_vakken(&exam),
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
                jaarlagen_of(&rubric),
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

/// Whether an observatie with vakken `vak` fits a test of `sectie` with these vakken: one in
/// common (decision 188); a test without vakken takes any vak of the sectie.
fn fits_test(school: &SchoolVakken, vak: &[String], sectie: &str, vakken: &[String]) -> bool {
    if vakken.is_empty() {
        school.owns(sectie, vak)
    } else {
        vak.iter().any(|v| vakken.contains(v))
    }
}

/// The name of a sectie for a message.
fn sectie_label<'a>(school: &'a SchoolVakken, sectie: &'a str) -> &'a str {
    school
        .secties
        .get(sectie)
        .map_or(sectie, |s| s.naam.as_str())
}

/// What one linked test uses that `obs` does not allow.
fn test_misfits(school: &SchoolVakken, obs: &Value, test: &LinkedTest) -> Vec<String> {
    let (jl, ss, vak) = (
        jaarlagen_of(obs),
        texts(obs, "schoolsoort"),
        obs_vakken(obs),
    );
    let mut out = Vec::new();
    if !allows(&jl, &test.jaarlaag) {
        out.push(format!("jaarlaag {}", test.jaarlaag));
    }
    out.extend(test.schoolsoort.iter().filter(|s| !allows(&ss, s)).cloned());
    out.extend(vak_misfit(school, &vak, &test.subject, &test.vakken));
    out
}

/// "vak ..." when `vak` does not fit a test of `sectie` with these vakken.
fn vak_misfit(
    school: &SchoolVakken,
    vak: &[String],
    sectie: &str,
    vakken: &[String],
) -> Option<String> {
    if fits_test(school, vak, sectie, vakken) {
        return None;
    }
    if vakken.is_empty() {
        return Some(format!("vak {}", sectie_label(school, sectie)));
    }
    let names: Vec<&str> = vakken.iter().map(|v| school.naam(v)).collect();
    Some(format!("vak {}", names.join("/")))
}

/// What one linked rubric uses that `obs` does not allow.
fn rubric_misfits(
    school: &SchoolVakken,
    obs: &Value,
    jaarlagen: &[String],
    schoolsoort: &[String],
    subject: &str,
) -> Vec<String> {
    let (jl, ss, vak) = (
        jaarlagen_of(obs),
        texts(obs, "schoolsoort"),
        obs_vakken(obs),
    );
    let mut out: Vec<String> = jaarlagen
        .iter()
        .filter(|j| !allows(&jl, j))
        .map(|j| format!("jaarlaag {j}"))
        .collect();
    out.extend(schoolsoort.iter().filter(|s| !allows(&ss, s)).cloned());
    if !school.owns(subject, &vak) {
        out.push(format!("vak {}", sectie_label(school, subject)));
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
pub(crate) fn obs_misfits_test(school: &SchoolVakken, obs: &Value, exam: &Value) -> Vec<String> {
    let jaarlaag = exam
        .get("jaarlaag")
        .and_then(text_or_number)
        .unwrap_or_default();
    let (ss, mine) = (texts(exam, "schoolsoort"), texts(obs, "schoolsoort"));
    let subject = text_of(exam, "subject").unwrap_or("?");
    let mut out = Vec::new();
    if !allows(&jaarlagen_of(obs), &jaarlaag) {
        out.push(format!("jaarlaag {jaarlaag}"));
    }
    if !shares(&ss, &mine) {
        out.push(ss.join("/"));
    }
    out.extend(vak_misfit(
        school,
        &obs_vakken(obs),
        subject,
        &exam_vakken(exam),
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
    if let Some(j) = po.get("jaarlaag").and_then(text_or_number)
        && !jaarlagen_of(rubric).contains(&j)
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
fn misfits(school: &SchoolVakken, links: &ObsLinks, obs: &Value) -> Vec<String> {
    let tt = toetstypes(obs);
    let mut out = Vec::new();
    for t in &links.tests {
        for m in test_misfits(school, obs, t) {
            out.push(format!("{m} (toets {})", t.title));
        }
    }
    if !links.tests.is_empty() && !tt.iter().any(|t| t == "toets") {
        out.push("toetstype Toets".into());
    }
    for (naam, jaarlagen, schoolsoort, subject) in &links.rubrics {
        for m in rubric_misfits(school, obs, jaarlagen, schoolsoort, subject) {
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
    let school = SchoolVakken::of(storage);
    let before = misfits(&school, &links, &old);
    let mut taken: Vec<String> = misfits(&school, &links, new)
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

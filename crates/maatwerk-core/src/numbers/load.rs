// SPDX-License-Identifier: AGPL-3.0-or-later

//! Reading what the list screens' numbers need, as the UI's `Store` reads it: a year's exams of
//! one vak (a PO with its rubric attached, as `forGrading`), the score files, the students and
//! the groups. A damaged exam, score or group file is skipped, as the UI does; an unreadable
//! students file (one per year, which every number needs) fails the call (review 38 n1).

use std::collections::{HashMap, HashSet};

use serde_json::{Map, Value};

use crate::error::Result;
use crate::grades::{Exam, Group};
use crate::ids::{text_list, text_of, text_or_number};
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::items::{exam_takers, exam_vakken, group_vak};

/// One school year of one vak.
#[derive(Debug, Clone, Default)]
pub struct YearData {
    pub year: String,
    /// The vak's exams, `academic_year` set to the folder's year, a PO's rubric attached.
    pub exams: Vec<Exam>,
    /// Student id -> score file, as stored (key order kept: the history order depends on it).
    pub records: HashMap<String, Value>,
    /// Exam id -> its vakcodes, for the exams that have any (the crate's `Exam` has none).
    pub vakken: HashMap<String, Vec<String>>,
    /// Exam id -> the students whose grades count in its card (`exam_takers`); an exam that is not
    /// here counts everyone. Only for the year that is shown.
    pub takers: HashMap<String, HashSet<String>>,
    /// Of another year with a SE-toets with two marks ([`load_classes`]): its students and classes,
    /// for the level of a student in that year (M6 decision 80). Else empty.
    pub students: Vec<Student>,
    pub groups: Vec<Group>,
    /// Group id -> its vakcode, for those `groups` that have one.
    pub group_vakken: HashMap<String, String>,
}

/// A student of the year's list.
#[derive(Debug, Clone, PartialEq)]
pub struct Student {
    pub id: String,
    /// [`is_upper`] of [`student_jaarlaag`] and the student's schoolsoorten.
    pub upper: bool,
    /// The levels of a student without a class (M6 decision 82).
    pub schoolsoorten: Vec<String>,
}

/// `Number(x)` of the UI for a jaarlaag: a number, or a trimmed numeric string; empty is 0.
fn js_number(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) if s.trim().is_empty() => Some(0.0),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

/// Years 4-6, on the vmbo 3-6 (`isUpperSchool`, M5 decisions 173 and 176). Vmbo with havo in it
/// counts as havo.
pub(crate) fn is_upper(jaarlaag: Option<&Value>, schoolsoorten: &[String]) -> bool {
    let vmbo = !schoolsoorten.is_empty() && schoolsoorten.iter().all(|s| s.starts_with("Vmbo-"));
    let from = if vmbo { 3.0 } else { 4.0 };
    jaarlaag
        .and_then(js_number)
        .is_some_and(|n| (from..=6.0).contains(&n))
}

/// [`is_upper`] of a group.
pub(crate) fn group_is_upper(g: &Group) -> bool {
    is_upper(
        g.jaarlaag.clone().map(Value::String).as_ref(),
        &g.schoolsoort,
    )
}

/// The leading digits of a stamklas (`jaarlaagFromStamklas`): "4h2" is "4"; a number counts as
/// its text, as the UI's `String(stamklas)`.
fn jaarlaag_from_stamklas(stamklas: Option<&Value>) -> Value {
    let text = stamklas.and_then(text_or_number).unwrap_or_default();
    Value::String(text.chars().take_while(char::is_ascii_digit).collect())
}

/// A student's jaarlaag (`studentJaarlaag`, decision 230): the leading digits of `jaarlaag`,
/// else, when it has none (missing, null, empty, blank, " 5", "x"), those of the stamklas.
fn student_jaarlaag(student: &Value) -> Value {
    match jaarlaag_from_stamklas(student.get("jaarlaag")) {
        Value::String(s) if s.is_empty() => jaarlaag_from_stamklas(student.get("stamklas")),
        digits => digits,
    }
}

fn rel(path: &str) -> Result<RelPath> {
    RelPath::parse(path)
}

/// Every rubric file, as stored.
pub(crate) fn load_rubrics(storage: &Storage) -> Result<Vec<Value>> {
    storage.read_all_json(&rel("rubrics")?)
}

/// The rubric a PO is graded with: same id and the exam's vak (`rubricOf`), else none.
fn attach_rubric(exam: &mut Map<String, Value>, rubrics: &[Value]) {
    if exam.get("kind").and_then(Value::as_str) != Some("po") {
        return;
    }
    let subject = exam.get("subject").cloned();
    let rubric = exam
        .get("rubric_id")
        .and_then(Value::as_str)
        .and_then(|id| {
            rubrics.iter().find(|r| {
                r.get("id").and_then(Value::as_str) == Some(id)
                    && r.get("subject") == subject.as_ref()
            })
        })
        .cloned()
        .unwrap_or(Value::Null);
    exam.insert("rubric".into(), rubric);
}

/// One year of one vak; `groups` its group files, for `YearData::takers`.
pub(crate) fn load_year(
    storage: &Storage,
    year: &str,
    vak: &str,
    rubrics: &[Value],
    groups: &[Value],
) -> Result<YearData> {
    let mut vakken = HashMap::new();
    let mut takers = HashMap::new();
    let exams = storage
        .read_all_json(&rel(&format!("{year}/exams"))?)?
        .into_iter()
        .filter(|e| e.get("subject").and_then(Value::as_str) == Some(vak))
        .filter_map(|e| {
            let codes = exam_vakken(&e);
            if let Some(id) = text_of(&e, "id") {
                if !codes.is_empty() {
                    vakken.insert(id.to_owned(), codes);
                }
                if let Some(students) = exam_takers(&e, groups) {
                    takers.insert(id.to_owned(), students);
                }
            }
            let Value::Object(mut map) = e else {
                return None;
            };
            map.insert("academic_year".into(), Value::String(year.into()));
            attach_rubric(&mut map, rubrics);
            serde_json::from_value::<Exam>(Value::Object(map)).ok()
        })
        .collect();
    let records = storage
        .read_all_json_named(&rel(&format!("{year}/scores/{vak}"))?)?
        .into_iter()
        .filter_map(|(name, v)| {
            let id = name.strip_suffix(".json")?;
            (v.is_object() && !id.is_empty()).then(|| (id.to_owned(), v))
        })
        .collect();
    Ok(YearData {
        year: year.into(),
        exams,
        records,
        vakken,
        takers,
        ..YearData::default()
    })
}

/// Adds the students and classes of `year` when the SE averages need them.
pub(crate) fn load_classes(storage: &Storage, year: &mut YearData, vak: &str) -> Result<()> {
    if year
        .exams
        .iter()
        .any(|e| e.is_pta() && e.niveaus().is_some())
    {
        year.students = load_students(storage, &year.year)?;
        (year.groups, year.group_vakken) =
            read_groups(&load_group_files(storage, &year.year, vak)?);
    }
    Ok(())
}

/// The year's students (`students-<year>.json`), in file order.
pub(crate) fn load_students(storage: &Storage, year: &str) -> Result<Vec<Student>> {
    let list = storage.read_json(&rel(&format!("{year}/students-{year}.json"))?)?;
    // `{ "students": [...] }`; any other shape (the v1 bare array too) has no students.
    let Some(Value::Array(items)) = list.as_ref().and_then(|v| v.get("students")) else {
        return Ok(vec![]);
    };
    Ok(items
        .iter()
        .filter_map(|s| {
            let id = text_of(s, "id")?.to_owned();
            let schoolsoorten = text_list(s.get("schoolsoort"));
            let upper = is_upper(Some(&student_jaarlaag(s)), &schoolsoorten);
            Some(Student {
                id,
                upper,
                schoolsoorten,
            })
        })
        .collect())
}

/// The vak's group files of the year (`subject` = `vak`).
pub(crate) fn load_group_files(storage: &Storage, year: &str, vak: &str) -> Result<Vec<Value>> {
    let mut groups = storage.read_all_json(&rel(&format!("{year}/groups"))?)?;
    groups.retain(|v| v.get("subject").and_then(Value::as_str) == Some(vak));
    Ok(groups)
}

/// Those of `files` that have students, and per group id its vakcode when it has one.
pub(crate) fn read_groups(files: &[Value]) -> (Vec<Group>, HashMap<String, String>) {
    let mut vakken = HashMap::new();
    let groups = files
        .iter()
        .filter_map(|v| {
            let g = serde_json::from_value::<Group>(v.clone()).ok()?;
            if let Some(code) = group_vak(v) {
                vakken.insert(g.id.clone(), code);
            }
            Some(g)
        })
        .filter(|g| !g.student_ids.is_empty())
        .collect();
    (groups, vakken)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn upper_school_as_the_cards() {
        let is_upper = |j: Option<Value>| super::is_upper(j.as_ref(), &["Havo".to_owned()]);
        assert!(is_upper(Some(json!("4"))));
        assert!(is_upper(Some(json!(6))));
        assert!(is_upper(Some(json!(" 5 "))));
        assert!(!is_upper(Some(json!("3"))));
        assert!(!is_upper(Some(json!(""))));
        assert!(!is_upper(Some(json!("4a"))));
        assert!(!is_upper(None));
        assert_eq!(jaarlaag_from_stamklas(Some(&json!("4h2"))), json!("4"));
        assert_eq!(jaarlaag_from_stamklas(Some(&json!("h4"))), json!(""));
        // `String(stamklas)` of the UI: a number counts as its text (review 38 m2).
        assert_eq!(jaarlaag_from_stamklas(Some(&json!(4))), json!("4"));
        assert_eq!(jaarlaag_from_stamklas(Some(&json!(null))), json!(""));
    }

    /// M5 decisions 173, 175 and 176, as `isUpperSchool`.
    #[test]
    fn on_the_vmbo_klas_3_is_upper_school() {
        let upper = |soorten: &[&str]| -> String {
            let soorten: Vec<String> = soorten.iter().map(|s| (*s).to_owned()).collect();
            (0..=7)
                .filter(|j| is_upper(Some(&json!(j)), &soorten))
                .map(|j| j.to_string())
                .collect()
        };
        for vmbo in ["Vmbo-bb", "Vmbo-kb", "Vmbo-gl", "Vmbo-tl"] {
            assert_eq!(upper(&[vmbo]), "3456");
        }
        assert_eq!(upper(&["Vmbo-gl", "Vmbo-tl"]), "3456");
        // With havo in the same year havo counts.
        for other in [
            &["Vmbo-tl", "Havo"][..],
            &["Havo"],
            &["Vwo"],
            &["Gymnasium"],
            &[],
        ] {
            assert_eq!(upper(other), "456", "{other:?}");
        }
    }

    #[test]
    fn students_only_from_the_students_list() {
        let tmp = tempfile::tempdir().unwrap();
        let storage =
            Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
                .unwrap();
        storage.ensure_year("2025-2026").unwrap();
        let rel = RelPath::parse("2025-2026/students-2025-2026.json").unwrap();
        let file = storage.physical_path(&rel).unwrap();
        // Written behind Storage's back, sealed as Maatwerk would.
        let write = |text: &str| {
            let sealed = storage.codec().seal(&rel, text.as_bytes()).unwrap();
            std::fs::write(&file, sealed).unwrap();
        };
        let ids = |s: &Storage| -> Vec<String> {
            load_students(s, "2025-2026")
                .unwrap()
                .into_iter()
                .map(|s| s.id)
                .collect()
        };
        // Review 1.0 m14: an id is a text (0.47), not a number and not empty.
        write(r#"{"students": [{"id": 900001}, {"id": ""}, {"id": "s2"}]}"#);
        assert_eq!(ids(&storage), ["s2"]);
        // The v1 bare array is no longer read (step 42, the user's OK).
        write(r#"[{"id": "s1"}]"#);
        assert!(ids(&storage).is_empty());
    }

    /// Review 1.0 m46 (decision 225, quirk B36): an "H4a" stamklas has no leading digit, but the
    /// student's `jaarlaag` (the CSV column) still makes the student a bovenbouw student here;
    /// the stamklas digits count only when the student has no jaarlaag.
    #[test]
    fn a_stamklas_without_a_leading_digit_uses_the_students_jaarlaag() {
        let tmp = tempfile::tempdir().unwrap();
        let storage =
            Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
                .unwrap();
        storage.ensure_year("2025-2026").unwrap();
        let rel = RelPath::parse("2025-2026/students-2025-2026.json").unwrap();
        let list = json!({ "students": [
            { "id": "h4a", "stamklas": "H4a", "jaarlaag": "4" },
            { "id": "v5b", "stamklas": "V5b", "jaarlaag": 5 },
            { "id": "4h2", "stamklas": "4h2" },
            { "id": "3a", "stamklas": "3a", "jaarlaag": "3" },
            { "id": "h4b", "stamklas": "H4b" },
            // Decision 230: a jaarlaag without leading digits (`studentJaarlaag`) is missing too,
            // e.g. '' from a student CSV without the Jaarlaag column; the stamklas counts.
            { "id": "empty", "stamklas": "4a", "jaarlaag": "" },
            { "id": "blank", "stamklas": "5b", "jaarlaag": "  " },
            { "id": "text", "stamklas": "6c", "jaarlaag": "x" },
            { "id": "null", "stamklas": "4d", "jaarlaag": null },
            { "id": "digits", "stamklas": "3b", "jaarlaag": "4a" },
            { "id": "spaced", "stamklas": "3c", "jaarlaag": " 5" },
        ]});
        storage
            .write_json(&rel, &list, crate::storage::Expect::Any)
            .unwrap();
        let upper: Vec<(String, bool)> = load_students(&storage, "2025-2026")
            .unwrap()
            .into_iter()
            .map(|s| (s.id, s.upper))
            .collect();
        let want = [
            ("h4a", true),
            ("v5b", true),
            ("4h2", true),
            ("3a", false),
            ("h4b", false),
            ("empty", true),
            ("blank", true),
            ("text", true),
            ("null", true),
            ("digits", true),
            ("spaced", false),
        ]
        .map(|(id, u)| (id.to_owned(), u));
        assert_eq!(upper, want);
    }

    #[test]
    fn a_po_gets_the_rubric_of_its_vak_only() {
        let rubrics = vec![
            json!({"id": "r1", "subject": "bio", "categories": []}),
            json!({"id": "r1", "subject": "nat", "categories": [{"id": "c"}]}),
        ];
        let mut po = json!({"kind": "po", "subject": "nat", "rubric_id": "r1"});
        attach_rubric(po.as_object_mut().unwrap(), &rubrics);
        assert_eq!(po["rubric"]["categories"][0]["id"], "c");
        let mut other = json!({"kind": "po", "subject": "wi", "rubric_id": "r1"});
        attach_rubric(other.as_object_mut().unwrap(), &rubrics);
        assert_eq!(other["rubric"], Value::Null);
        let mut toets = json!({"subject": "nat", "rubric_id": "r1"});
        attach_rubric(toets.as_object_mut().unwrap(), &rubrics);
        assert!(toets.get("rubric").is_none());
    }
}

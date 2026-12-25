// SPDX-License-Identifier: AGPL-3.0-or-later

//! The vak of a group and the vakken of an exam, observatie or opdracht (M3 decisions 58, 59),
//! and the sectie they belong to.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde_json::Value;

use super::model::SchoolVakken;
use crate::categories::{Categorie, Item, categorie};
use crate::ids::{text, text_list, text_of, text_or_number};
use crate::paths::RelPath;
use crate::storage::Storage;

/// The vakcodes of an exam (`vakken`); empty: any group of the sectie counts.
pub(crate) fn exam_vakken(exam: &Value) -> Vec<String> {
    text_list(exam.get("vakken"))
}

/// The vakcode of a group; `None`: unknown (M3 decision 63).
pub(crate) fn group_vak(group: &Value) -> Option<String> {
    text_of(group, "vak").map(str::to_owned)
}

/// Whether a group with `vak` takes an exam of `vakken`. A group whose vak is unknown fits every
/// exam of the sectie (M3 decision 63).
pub(crate) fn group_fits(vak: Option<&str>, vakken: &[String]) -> bool {
    vakken.is_empty() || vak.is_none_or(|v| vakken.iter().any(|x| x == v))
}

/// Who takes both `a` and `b` of `sectie` in one jaarlaag of these groups, as `(jaarlaag, student)`:
/// combined, they would be on the verzamelkaart twice (M3 decision 61; the UI's `beideGevolgd`).
pub(crate) fn takers_of_both(
    groups: &[&Value],
    sectie: &str,
    a: &str,
    b: &str,
) -> BTreeSet<(String, String)> {
    let mut taken: BTreeMap<(String, String), [bool; 2]> = BTreeMap::new();
    for g in groups {
        let vak = group_vak(g);
        let i = match vak.as_deref() {
            _ if !text(g, "subject").eq_ignore_ascii_case(sectie) => continue,
            Some(v) if v == a => 0,
            Some(v) if v == b => 1,
            _ => continue,
        };
        let jaarlaag = g
            .get("jaarlaag")
            .and_then(text_or_number)
            .unwrap_or_default();
        for s in text_list(g.get("student_ids")) {
            taken.entry((jaarlaag.clone(), s)).or_default()[i] = true;
        }
    }
    taken
        .into_iter()
        .filter(|(_, t)| t[0] && t[1])
        .map(|(key, _)| key)
        .collect()
}

/// How many students [`takers_of_both`] finds.
pub(crate) fn students_take_both(groups: &[&Value], sectie: &str, a: &str, b: &str) -> usize {
    takers_of_both(groups, sectie, a, b).len()
}

/// The sectie and category of an exam (M3 decisions 41, 47): that of its groups, else of its own
/// schoolsoorten, with the vakken its badge names (M3 decision 54: those of its groups). As
/// `examCategorie` in `ui/src/domain/vakken.ts`.
pub(crate) fn exam_categorie(
    school: &SchoolVakken,
    exam: &Value,
    groups: &[Value],
) -> (String, Categorie, Vec<String>) {
    let own = exam_groups(exam, groups);
    let schoolsoorten = own.first().map_or(exam, |g| *g).get("schoolsoort");
    let item = Item {
        jaarlaag: exam
            .get("jaarlaag")
            .and_then(text_or_number)
            .unwrap_or_default(),
        schoolsoorten: text_list(schoolsoorten),
        vakken: exam_vakken(exam),
    };
    let mut letters: Vec<String> = item.vakken.clone();
    letters.retain(|v| own.iter().any(|g| group_vak(g).as_ref() == Some(v)));
    if letters.is_empty() {
        letters.clone_from(&item.vakken);
    }
    let sectie = text(exam, "subject");
    let categorie = categorie(school, &sectie, &item);
    (sectie, categorie, letters)
}

/// The groups of `groups` that `exam` names in `groepen`.
pub(crate) fn exam_groups<'a>(exam: &Value, groups: &'a [Value]) -> Vec<&'a Value> {
    let chosen = text_list(exam.get("groepen"));
    groups
        .iter()
        .filter(|g| chosen.contains(&text(g, "id")))
        .collect()
}

/// Whether `exam` names its groups. One that does not is taken by every matching group (M3
/// decision 78): the migration and the app always write them.
pub(crate) fn names_groups(exam: &Value) -> bool {
    exam.get("groepen").is_some_and(Value::is_array)
}

/// Whether `group` (of the exam's sectie) takes `exam` (M3 decision 47): it is one of its `groepen`.
/// An exam without them: its jaarlaag and vak, and a schoolsoort in common; what the exam does not
/// say fits every group. As `takesExam` in `ui/src/domain/vakken.ts`.
pub(crate) fn takes(exam: &Value, group: &Value) -> bool {
    if names_groups(exam) {
        return text_list(exam.get("groepen")).contains(&text(group, "id"));
    }
    let jaarlaag = |v: &Value| v.get("jaarlaag").and_then(text_or_number);
    let soorten = text_list(exam.get("schoolsoort"));
    jaarlaag(exam).is_none_or(|j| jaarlaag(group).as_ref() == Some(&j))
        && group_fits(group_vak(group).as_deref(), &exam_vakken(exam))
        && (soorten.is_empty()
            || text_list(group.get("schoolsoort"))
                .iter()
                .any(|s| soorten.contains(s)))
}

/// The students whose grades count in the numbers of `exam` (M3 decision 47): those of its groups
/// among `groups` (the year's, of its sectie), and for a PO those in a projectgroep. `None`: it has
/// no such student, so nobody is left out. As `examTakers` in `ui/src/domain/vakken.ts`.
pub(crate) fn exam_takers(exam: &Value, groups: &[Value]) -> Option<HashSet<String>> {
    let of = |list: Option<&Value>| text_list(list.and_then(|g| g.get("student_ids")));
    let mut out: HashSet<String> = groups
        .iter()
        .filter(|g| takes(exam, g))
        .flat_map(|g| of(Some(g)))
        .collect();
    if out.is_empty() {
        return None;
    }
    if text(exam, "kind") == "po" {
        let groepen = exam.get("projectgroepen").and_then(Value::as_array);
        out.extend(groepen.into_iter().flatten().flat_map(|g| of(Some(g))));
    }
    Some(out)
}

impl SchoolVakken {
    /// Those of the data folder; empty when `school.json` cannot be read (still syncing): then no
    /// vakcode belongs to a sectie.
    pub(crate) fn of(storage: &Storage) -> SchoolVakken {
        RelPath::parse("school.json")
            .and_then(|rel| storage.read_json(&rel))
            .ok()
            .flatten()
            .map(|school| SchoolVakken::read(&school))
            .unwrap_or_default()
    }

    /// Whether an item with these `vakken` belongs to `sectie` (decision 136): one of them is a vak
    /// of it, or names the sectie itself (the `subject` of a rubric). An item without vakken
    /// belongs to no sectie (the admin's, decision 137).
    pub(crate) fn owns(&self, sectie: &str, vakken: &[String]) -> bool {
        vakken.iter().any(|v| {
            v.eq_ignore_ascii_case(sectie)
                || self
                    .sectie_of(v)
                    .is_some_and(|s| s.eq_ignore_ascii_case(sectie))
        })
    }

    /// Whether `vak` is one of the vakken of `sectie`; unlike [`Self::owns`] never by the name of
    /// the sectie itself.
    pub(crate) fn is_van(&self, sectie: &str, vak: &str) -> bool {
        self.sectie_of(vak)
            .is_some_and(|s| s.eq_ignore_ascii_case(sectie))
    }

    /// The name of a vak for a message; an unknown one is named by its key.
    pub(crate) fn naam<'a>(&'a self, vak: &'a str) -> &'a str {
        self.vakken.get(vak).map_or(vak, |v| v.naam.as_str())
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use serde_json::{Value, json};

    use super::*;

    /// `school.json` of the shared golden: `wi` (`x-wisob`, 1024-1027), `nat` (1023) and more.
    pub(crate) fn school_json() -> Value {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../tests/golden/logic/categories.json");
        let golden: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        golden["school"].clone()
    }

    pub(crate) fn school() -> SchoolVakken {
        SchoolVakken::read(&school_json())
    }

    fn v(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn a_sectie_owns_the_items_of_its_vakken() {
        let s = school();
        assert!(s.owns("wi", &v(&["1024"])));
        assert!(s.owns("WI", &v(&["x-wisob", "1023"])));
        assert!(s.owns("wi", &v(&["wi"])));
        assert!(!s.owns("nat", &v(&["1024"])));
        assert!(!s.owns("wi", &v(&["wisa"])));
        assert!(!s.owns("wi", &[]));
        // No school.json: only the sectie itself.
        assert!(!SchoolVakken::default().owns("wi", &v(&["1024"])));
    }

    #[test]
    fn a_student_of_two_groups_takes_both_vakken() {
        let g = |vak: &str, jaarlaag: &str, students: &[&str]| json!({ "subject": "wi", "vak": vak, "jaarlaag": jaarlaag, "student_ids": students });
        let groups = [
            g("1025", "5", &["s1", "s2"]),
            g("1027", "5", &["s2", "s3"]),
            g("1024", "4", &["s1"]),
        ];
        let groups: Vec<&Value> = groups.iter().collect();
        assert_eq!(students_take_both(&groups, "WI", "1025", "1027"), 1);
        assert_eq!(students_take_both(&groups, "wi", "1024", "1025"), 0);
        assert_eq!(students_take_both(&groups, "nat", "1025", "1027"), 0);
    }

    /// As `exam-groepen.test.ts` in the UI.
    #[test]
    fn the_students_of_the_exams_groups_count() {
        let g = |id: &str, vak: &str, soort: &str, students: &[&str]| json!({ "id": id, "subject": "wi", "vak": vak, "jaarlaag": "5", "schoolsoort": [soort], "student_ids": students });
        let groups = [
            g("a1", "1024", "Vwo", &["1", "2"]),
            g("a2", "1024", "Gymnasium", &["3"]),
            g("b1", "1025", "Vwo", &["4"]),
            g("leeg", "1024", "Vwo", &[]),
        ];
        let mut exam = json!({ "id": "e", "subject": "wi", "vakken": ["1024"], "jaarlaag": "5",
                               "schoolsoort": ["Vwo"] });
        let of = |e: &Value| {
            exam_takers(e, &groups).map(|t| {
                let mut t: Vec<_> = t.into_iter().collect();
                t.sort();
                t
            })
        };
        // M3 decision 78: without `groepen` every matching group.
        assert_eq!(of(&exam), Some(v(&["1", "2"])));
        exam["groepen"] = json!(["a2", "weg"]);
        assert_eq!(of(&exam), Some(v(&["3"])));
        // No student in its groups: nobody is left out.
        for none in [json!([]), json!(["weg"]), json!(["leeg"])] {
            exam["groepen"] = none;
            assert_eq!(of(&exam), None);
        }
        // A PO also has the students of its projectgroepen.
        exam["groepen"] = json!(["a2"]);
        exam["kind"] = json!("po");
        exam["projectgroepen"] = json!([{ "id": "p", "student_ids": ["4"] }]);
        assert_eq!(of(&exam), Some(v(&["3", "4"])));
    }

    #[test]
    fn a_group_without_a_vak_fits_every_exam() {
        assert!(group_fits(None, &v(&["1024"])));
        assert!(group_fits(Some("1025"), &[]));
        assert!(group_fits(Some("1024"), &v(&["1024", "1026"])));
        assert!(!group_fits(Some("1025"), &v(&["1024", "1026"])));
        assert_eq!(group_vak(&json!({ "vak": "" })), None);
        assert_eq!(exam_vakken(&json!({ "vakken": ["1024"] })), v(&["1024"]));
    }
}

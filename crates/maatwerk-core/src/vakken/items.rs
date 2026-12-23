// SPDX-License-Identifier: AGPL-3.0-or-later

//! The vak of a group and the vakken of an exam, observatie or opdracht (M3 decisions 58, 59),
//! and the sectie they belong to.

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
    fn a_group_without_a_vak_fits_every_exam() {
        assert!(group_fits(None, &v(&["1024"])));
        assert!(group_fits(Some("1025"), &[]));
        assert!(group_fits(Some("1024"), &v(&["1024", "1026"])));
        assert!(!group_fits(Some("1025"), &v(&["1024", "1026"])));
        assert_eq!(group_vak(&json!({ "vak": "" })), None);
        assert_eq!(exam_vakken(&json!({ "vakken": ["1024"] })), v(&["1024"]));
    }
}

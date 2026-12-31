// SPDX-License-Identifier: AGPL-3.0-or-later

//! The one rule for "the student's group" (decision 17, B19, B31), and the levels that a student
//! has marks for (M6 decisions 80 to 82).

use std::collections::BTreeSet;

use crate::model::{Exam, Group};
use crate::norm::Niveau;

fn matches_exam(group: &Group, exam: &Exam) -> bool {
    let same_vak = match (&group.subject, &exam.subject) {
        (Some(g), Some(e)) => g == e,
        _ => true,
    };
    let same_jaarlaag = group.jaarlaag == exam.jaarlaag;
    let shared_soort = exam.schoolsoort.is_empty()
        || group
            .schoolsoort
            .iter()
            .any(|s| exam.schoolsoort.contains(s));
    same_vak && same_jaarlaag && shared_soort
}

/// Name order that does not depend on the files' order or on upper and lower case.
fn name_key(group: &Group) -> (String, &str) {
    (group.name.to_lowercase(), group.id.as_str())
}

/// The student's group for `exam`: among groups with the exam's vak, jaarlaag and an overlapping
/// schoolsoort, the first by name; if none, the first of all the student's groups by name.
pub fn student_group<'a>(student_id: &str, exam: &Exam, groups: &'a [Group]) -> Option<&'a Group> {
    let mut own: Vec<&Group> = groups
        .iter()
        .filter(|g| g.student_ids.iter().any(|id| id == student_id))
        .collect();
    own.sort_by_cached_key(|g| name_key(g));
    own.iter()
        .find(|g| matches_exam(g, exam))
        .or_else(|| own.first())
        .copied()
}

/// Of more than two levels the two highest (M6 decision 82), the lower first.
fn two_highest(niveaus: impl IntoIterator<Item = Niveau>) -> Vec<Niveau> {
    let mut out: Vec<Niveau> = niveaus
        .into_iter()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    out.drain(..out.len().saturating_sub(2));
    out
}

/// The levels of a class or a student with these schoolsoorten, the lower first.
pub fn schoolsoort_niveaus(schoolsoorten: &[String]) -> Vec<Niveau> {
    let known = schoolsoorten.iter();
    two_highest(known.filter_map(|s| Niveau::of_schoolsoort(s)))
}

/// The levels of a student for one vak and school year, the lower first: those of all the student's
/// classes in `groups`; without a class, or when no class has a known level, those of the student's
/// own `schoolsoort`. Empty when that says nothing either: then every mark counts.
///
/// `groups`: the classes of the vak in that year.
pub fn student_niveaus<'a>(
    student_id: &str,
    schoolsoort: &[String],
    groups: impl IntoIterator<Item = &'a Group>,
) -> Vec<Niveau> {
    let own: Vec<String> = groups
        .into_iter()
        .filter(|g| g.student_ids.iter().any(|id| id == student_id))
        .flat_map(|g| g.schoolsoort.iter().cloned())
        .collect();
    let of_classes = schoolsoort_niveaus(&own);
    if of_classes.is_empty() {
        schoolsoort_niveaus(schoolsoort)
    } else {
        of_classes
    }
}

/// The marks that a student of these levels ([`student_niveaus`]) has for `exam`, the lower first:
/// per level the nearest one (M6 decision 81), both without a level. Empty for a toets with one
/// mark, which counts for every level.
pub fn exam_niveaus(niveaus: &[Niveau], exam: &Exam) -> Vec<Niveau> {
    match exam.niveaus() {
        None => Vec::new(),
        Some(two) if niveaus.is_empty() => two.into(),
        Some(two) => two_highest(niveaus.iter().map(|n| n.nearest(two))),
    }
}

/// The levels that a student of these levels has an average for, the lower first: their own, and
/// without one those of the toetsen in `exams` with two marks. At most two; empty when there is no
/// such toets either, and with fewer than two there is one average.
///
/// The attempt that counts for the last one, the highest, gives the student's levels of the
/// taxonomie, onderwerpen and observaties (M6 decision 78).
pub fn average_niveaus(niveaus: &[Niveau], exams: &[Exam]) -> Vec<Niveau> {
    if niveaus.is_empty() {
        two_highest(exams.iter().filter_map(Exam::niveaus).flatten())
    } else {
        niveaus.to_vec()
    }
}

/// The level whose average counts when students are compared as `seen` (M6 decision 84): the nearest
/// of the student's own, so someone with one average counts with that one. `None` without a level.
pub fn niveau_seen_as(niveaus: &[Niveau], seen: Niveau) -> Option<Niveau> {
    let (low, high) = (*niveaus.first()?, *niveaus.last()?);
    Some(seen.nearest([low, high]))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn group(name: &str, jaarlaag: u32, soort: &str, students: &[&str]) -> Group {
        serde_json::from_value(json!({
            "id": name, "name": name, "subject": "nat", "jaarlaag": jaarlaag,
            "schoolsoort": [soort], "student_ids": students
        }))
        .unwrap()
    }

    fn exam() -> Exam {
        serde_json::from_value(json!({
            "id": "e", "subject": "nat", "jaarlaag": "4", "schoolsoort": ["Vwo"]
        }))
        .unwrap()
    }

    #[test]
    fn the_approved_examples() {
        let groups = [
            group("4vB", 4, "Vwo", &["1"]),
            group("4vA", 4, "Vwo", &["1"]),
            group("3hB", 3, "Havo", &["2"]),
        ];
        assert_eq!(student_group("1", &exam(), &groups).unwrap().name, "4vA");
        assert_eq!(student_group("2", &exam(), &groups).unwrap().name, "3hB");
        assert!(student_group("3", &exam(), &groups).is_none());
    }

    #[test]
    fn a_matching_group_wins_over_an_earlier_name() {
        let groups = [group("3a", 3, "Vwo", &["1"]), group("4v", 4, "Vwo", &["1"])];
        assert_eq!(student_group("1", &exam(), &groups).unwrap().name, "4v");
    }

    #[test]
    fn the_file_order_does_not_matter() {
        let (a, b) = (
            group("4vA", 4, "Vwo", &["1"]),
            group("4vB", 4, "Vwo", &["1"]),
        );
        let first = [a.clone(), b.clone()];
        let second = [b, a];
        assert_eq!(student_group("1", &exam(), &first).unwrap().name, "4vA");
        assert_eq!(student_group("1", &exam(), &second).unwrap().name, "4vA");
    }

    #[test]
    fn schoolsoort_and_vak_must_fit() {
        let other_soort = group("4hA", 4, "Havo", &["1"]);
        let mut other_vak = group("4vA", 4, "Vwo", &["1"]);
        other_vak.subject = Some("bio".to_owned());
        let right = group("4vZ", 4, "Vwo", &["1"]);
        let groups = [other_soort, other_vak, right];
        assert_eq!(student_group("1", &exam(), &groups).unwrap().name, "4vZ");
    }
}

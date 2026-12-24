// SPDX-License-Identifier: AGPL-3.0-or-later

//! A student is not in groups of both vakken of a combination (M3 decision 109): they would be on
//! the verzamelkaart of that combination twice. Refused both ways: a group change that puts a
//! student in both, and a combination of two vakken that a student takes both of (M3 decision 61).
//! Whoever is in both already (older data, the migration, a restored snapshot) blocks nothing else.

use std::collections::BTreeSet;

use serde_json::Value;

use super::school::Year;
use super::{group_students, groups_of, refuse, student_label, unreadable};
use crate::Result;
use crate::ids::text;
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::items::{group_vak, takers_of_both};
use crate::vakken::model::SchoolVakken;

/// Refuses `new` in place of `old` at `rel` when a student gets both vakken of a combination by it.
pub(super) fn guard_group(
    storage: &Storage,
    rel: &RelPath,
    old: Option<&Value>,
    new: &Value,
) -> Result<()> {
    let Some(vak) = group_vak(new) else {
        return Ok(());
    };
    // Who was in the group with the same vak, sectie and jaarlaag gets no other vak by this write.
    let same = |key| super::same(old.and_then(|o| o.get(key)), new.get(key));
    let was: Vec<String> = match old {
        Some(old) if ["vak", "subject", "jaarlaag"].into_iter().all(same) => group_students(old),
        _ => Vec::new(),
    };
    if group_students(new).iter().all(|s| was.contains(s)) {
        return Ok(());
    }
    // Not `SchoolVakken::of`: a file that cannot be read would lift the rule.
    let school = RelPath::parse("school.json")
        .and_then(|rel| storage.read_json(&rel))
        .map_err(|e| unreadable("school.json", &e))?
        .map(|school| SchoolVakken::read(&school))
        .unwrap_or_default();
    let subject = text(new, "subject").to_lowercase();
    let Some(set) = school
        .secties
        .get(&subject)
        .and_then(|s| s.combinaties.vakken.iter().find(|set| set.contains(&vak)))
    else {
        return Ok(());
    };
    let mut parts = rel.as_str().split('/');
    let year = parts.next().unwrap_or_default();
    let id = parts
        .next_back()
        .unwrap_or_default()
        .trim_end_matches(".json");
    let mut others = groups_of(storage, year)?;
    others.retain(|g| text(g, "id") != id);
    let before: Vec<&Value> = others.iter().chain(old).collect();
    let after: Vec<&Value> = others.iter().chain([new]).collect();
    for other in set.iter().filter(|v| **v != vak) {
        let had = takers_of_both(&before, &subject, &vak, other);
        let both: BTreeSet<String> = takers_of_both(&after, &subject, &vak, other)
            .difference(&had)
            .map(|(_, student)| student.clone())
            .collect();
        if both.is_empty() {
            continue;
        }
        let [a, b] = in_order(set, &vak, other).map(|v| school.naam(v));
        return Err(refuse(
            rel,
            format!(
                "{a} en {b} zijn gecombineerd: een leerling kan niet in groepen van beide vakken \
                 zitten. Dat zou nu gelden voor {}. Wijzig de groepen, of laat eerst de combinatie \
                 opheffen bij Instellingen › Combinatievakken / -groepen.",
                names(storage, year, &both)?
            ),
        ));
    }
    Ok(())
}

/// Why `new` may not combine two vakken: a student of `year` (the current one) takes both. As the
/// picker's `beideGevolgd`; a combination that was there already is not looked at.
pub(super) fn problem(
    storage: &Storage,
    old: &SchoolVakken,
    new: &SchoolVakken,
    year: Option<&Year>,
) -> Result<Option<String>> {
    let Some(year) = year else { return Ok(None) };
    let groups: Vec<&Value> = year.groups.iter().collect();
    for (key, sectie) in &new.secties {
        let had = |a: &str, b: &str| {
            old.secties.get(key).is_some_and(|s| {
                let mut sets = s.combinaties.vakken.iter();
                sets.any(|set| set.iter().any(|v| v == a) && set.iter().any(|v| v == b))
            })
        };
        for set in &sectie.combinaties.vakken {
            for (i, a) in set.iter().enumerate() {
                for b in set[i + 1..].iter().filter(|b| !had(a, b)) {
                    let both: BTreeSet<String> = takers_of_both(&groups, key, a, b)
                        .into_iter()
                        .map(|(_, student)| student)
                        .collect();
                    if both.is_empty() {
                        continue;
                    }
                    let volgt = if both.len() == 1 { "volgt" } else { "volgen" };
                    return Ok(Some(format!(
                        "{} en {} kunnen niet worden gecombineerd: {} {volgt} in {} beide vakken. \
                         Wijzig eerst de groepen.",
                        new.naam(a),
                        new.naam(b),
                        names(storage, &year.name, &both)?,
                        year.name,
                    )));
                }
            }
        }
    }
    Ok(None)
}

/// The two vakken in the order of their combination.
fn in_order<'a>(set: &[String], a: &'a str, b: &'a str) -> [&'a str; 2] {
    let at = |v: &str| set.iter().position(|x| x == v);
    if at(a) < at(b) { [a, b] } else { [b, a] }
}

/// "Jan de Vries (101), Els Bos (102)"; at most five, then "en 3 anderen".
fn names(storage: &Storage, year: &str, ids: &BTreeSet<String>) -> Result<String> {
    let rel = RelPath::parse(&format!("{year}/students-{year}.json"))?;
    let file = storage
        .read_json(&rel)
        .map_err(|e| unreadable(rel.as_str(), &e))?
        .unwrap_or(Value::Null);
    let shown: Vec<String> = ids
        .iter()
        .take(5)
        .map(|id| student_label(&file, id))
        .collect();
    let more = match ids.len().saturating_sub(5) {
        0 => String::new(),
        1 => " en 1 ander".to_owned(),
        n => format!(" en {n} anderen"),
    };
    Ok(format!("{}{more}", shown.join(", ")))
}

// SPDX-License-Identifier: AGPL-3.0-or-later

//! Reading for the plan: [`Folder::read`] reads a 1.2 folder, `read_group` and `read_exams` take
//! from its values what the plan needs.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::derive::{WIS_OB, WIS_VMBO, vak_code};
use super::{Exam, Group, Plan};
use crate::error::Result;
use crate::ids::{text, text_list, text_of, text_or_number};
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::model::DEFAULT_SECTIES;

/// One school year as read.
#[derive(Debug, Clone, Default)]
pub struct Year {
    pub name: String,
    pub groups: Vec<Value>,
    pub exams: Vec<Value>,
    /// Exam id -> the students with a score, a typed grade or a PO grading for it.
    pub scored: BTreeMap<String, BTreeSet<String>>,
}

/// What the plan needs of a data folder.
#[derive(Debug, Clone, Default)]
pub struct Folder {
    pub school: Value,
    pub years: Vec<Year>,
    pub observaties: Vec<Value>,
    pub opdrachten: Vec<Value>,
    /// File names in `templates/rtti/`.
    pub rtti: Vec<String>,
    /// Paths that could not be read.
    pub unreadable: Vec<String>,
}

/// The JSON files of `dir` with their names; one that cannot be read goes to `unreadable`.
fn files(
    storage: &Storage,
    dir: &str,
    unreadable: &mut Vec<String>,
) -> Result<Vec<(String, Value)>> {
    let dir = RelPath::parse(dir)?;
    let mut names = storage.list_dir(&dir, false)?;
    names.sort();
    let mut out = Vec::new();
    for name in names.into_iter().filter(|n| n.ends_with(".json")) {
        let rel = dir.join(&name)?;
        match storage.read_json(&rel) {
            Ok(Some(v)) => out.push((name, v)),
            Ok(None) => {}
            Err(_) => unreadable.push(rel.as_str().to_owned()),
        }
    }
    Ok(out)
}

fn has_entry(record: &Value, field: &str, exam: &str) -> bool {
    match record.get(field).and_then(|v| v.get(exam)) {
        Some(Value::Object(o)) => o.values().any(|v| !v.is_null() && v.as_str() != Some("")),
        _ => false,
    }
}

impl Folder {
    pub fn read(storage: &Storage) -> Result<Folder> {
        let mut out = Folder::default();
        let bad = &mut out.unreadable;
        out.school = match storage.read_json(&RelPath::parse("school.json")?) {
            Ok(v) => v.unwrap_or(Value::Null),
            Err(_) => {
                bad.push("school.json".into());
                Value::Null
            }
        };
        let values =
            |list: Vec<(String, Value)>| list.into_iter().map(|(_, v)| v).collect::<Vec<_>>();
        out.observaties = values(files(storage, "observaties", bad)?);
        for id in storage.list_dir(&RelPath::parse("opdrachten")?, true)? {
            let rel = format!("opdrachten/{id}/opdracht.json");
            match RelPath::parse(&rel).and_then(|r| storage.read_json(&r)) {
                Ok(v) => out.opdrachten.extend(v),
                Err(_) => bad.push(rel),
            }
        }
        out.rtti = storage.list_dir(&RelPath::parse("templates/rtti")?, false)?;
        out.rtti.sort();
        let mut years = storage.try_list_years()?;
        years.sort();
        for name in years {
            let mut year = Year {
                groups: values(files(storage, &format!("{name}/groups"), bad)?),
                exams: values(files(storage, &format!("{name}/exams"), bad)?),
                ..Year::default()
            };
            for sectie in DEFAULT_SECTIES {
                for (file, record) in files(storage, &format!("{name}/scores/{sectie}"), bad)? {
                    let student = file.trim_end_matches(".json");
                    let ids = ["scores", "overrides", "po"]
                        .iter()
                        .filter_map(|f| Some((*f, record.get(*f)?.as_object()?)))
                        .flat_map(|(f, o)| o.keys().map(move |k| (f, k)));
                    for (field, exam) in ids {
                        if has_entry(&record, field, exam) {
                            let students = year.scored.entry(exam.clone()).or_default();
                            students.insert(student.to_owned());
                        }
                    }
                }
            }
            year.name = name;
            out.years.push(year);
        }
        Ok(out)
    }
}

pub(super) fn jaarlaag(v: &Value) -> String {
    v.get("jaarlaag")
        .and_then(text_or_number)
        .unwrap_or_default()
        .trim()
        .to_owned()
}

pub(super) fn onderbouw(jaarlaag: &str) -> bool {
    matches!(jaarlaag, "1" | "2" | "3")
}

/// Wiskunde in jaarlaag 4 of only the vmbo: [`WIS_VMBO`], whatever letter 1.2 has (M3 decision 82).
fn vmbo_wiskunde(sectie: &str, jaarlaag: &str, soorten: &[String]) -> bool {
    sectie == "wi"
        && jaarlaag == "4"
        && !soorten.is_empty()
        && soorten.iter().all(|s| s.starts_with("Vmbo-"))
}

pub(super) fn read_group(year: &str, v: &Value, plan: &mut Plan) -> Option<Group> {
    let g = Group {
        id: text(v, "id"),
        name: text(v, "name"),
        sectie: text(v, "subject").to_lowercase(),
        jaarlaag: jaarlaag(v),
        schoolsoorten: text_list(v.get("schoolsoort")),
        vak: None,
        students: text_list(v.get("student_ids")).into_iter().collect(),
    };
    if !DEFAULT_SECTIES.contains(&g.sectie.as_str()) {
        plan.errors.push(format!(
            "{year}: groep {} heeft een onbekend vak ({:?})",
            g.name, g.sectie
        ));
        return None;
    }
    let vak = if vmbo_wiskunde(&g.sectie, &g.jaarlaag, &g.schoolsoorten) {
        Some(WIS_VMBO.to_owned())
    } else if g.sectie == "wi" {
        match crate::rights::scores::group_wis_sub(v).as_deref() {
            Some("onderbouw") => Some(WIS_OB.to_owned()),
            Some(sub) => vak_code(sub).map(str::to_owned),
            None if onderbouw(&g.jaarlaag) => Some(WIS_OB.to_owned()),
            None => None,
        }
    } else {
        vak_code(&g.sectie).map(str::to_owned)
    };
    Some(Group { vak, ..g })
}

/// The id of the original of exam `id`; the exam itself when the chain is broken.
pub(super) fn root<'a>(parents: &BTreeMap<&'a str, Option<&'a str>>, id: &'a str) -> &'a str {
    let mut at = id;
    for _ in 0..100 {
        match parents.get(at) {
            Some(Some(p)) if parents.contains_key(p) => at = p,
            _ => return at,
        }
    }
    id
}

/// The original exams of year `y`.
pub(super) fn read_exams(
    folder: &Folder,
    y: usize,
    groups: &[Group],
    plan: &mut Plan,
) -> Vec<Exam> {
    let year = &folder.years[y];
    let parents = parents(year);
    let mut out = Vec::new();
    for (index, v) in year.exams.iter().enumerate() {
        let Some(id) = text_of(v, "id") else {
            plan.errors
                .push(format!("{}: een toets heeft geen id", year.name));
            continue;
        };
        if root(&parents, id) != id {
            continue;
        }
        let sectie = text(v, "subject").to_lowercase();
        let title = text(v, "title");
        if !DEFAULT_SECTIES.contains(&sectie.as_str()) {
            plan.errors.push(format!(
                "{}: toets \"{title}\" heeft een onbekend vak ({sectie:?})",
                year.name
            ));
            continue;
        }
        let jaarlaag = jaarlaag(v);
        let schoolsoorten = text_list(v.get("schoolsoort"));
        let mut vakken: Vec<String> = if vmbo_wiskunde(&sectie, &jaarlaag, &schoolsoorten) {
            vec![WIS_VMBO.to_owned()]
        } else if sectie == "wi" {
            crate::rights::scores::exam_wi_variants(v)
                .iter()
                .filter_map(|c| vak_code(c))
                .map(str::to_owned)
                .collect()
        } else {
            vak_code(&sectie).into_iter().map(str::to_owned).collect()
        };
        if vakken.is_empty() && onderbouw(&jaarlaag) {
            vakken.push(WIS_OB.to_owned());
        }
        let near = |g: &Group| {
            g.sectie == sectie
                && g.jaarlaag == jaarlaag
                && (schoolsoorten.is_empty()
                    || g.schoolsoorten.iter().any(|s| schoolsoorten.contains(s)))
        };
        if vakken.is_empty() {
            let known: BTreeSet<&String> = groups
                .iter()
                .filter(|g| near(g))
                .filter_map(|g| g.vak.as_ref())
                .collect();
            if known.len() == 1 {
                vakken.extend(known.into_iter().cloned());
            } else {
                plan.errors.push(format!(
                    "{}: toets \"{title}\" (jaarlaag {jaarlaag}) heeft geen vak: kies eerst \
                     wiskunde A, B, C of D",
                    year.name
                ));
                continue;
            }
        }
        let matching: Vec<usize> = (0..groups.len())
            .filter(|&i| {
                near(&groups[i]) && groups[i].vak.as_ref().is_none_or(|k| vakken.contains(k))
            })
            .collect();
        // A student who only made the inhaal or herkansing took the exam too.
        let scored: BTreeSet<String> = year
            .scored
            .iter()
            .filter(|(e, _)| root(&parents, e) == id)
            .flat_map(|(_, students)| students.iter().cloned())
            .collect();
        let count = |i: usize| groups[i].students.intersection(&scored).count();
        let takers = matching
            .iter()
            .copied()
            .filter(|&i| count(i) > 0 && count(i) * 2 >= groups[i].students.len())
            .collect();
        let unscored = matching
            .iter()
            .copied()
            .filter(|&i| count(i) == 0)
            .collect();
        out.push(Exam {
            year: y,
            index,
            id: id.to_owned(),
            sectie,
            jaarlaag,
            schoolsoorten,
            vakken,
            matching,
            takers,
            unscored,
            scored,
        });
    }
    out
}

pub(super) fn parents(year: &Year) -> BTreeMap<&str, Option<&str>> {
    year.exams
        .iter()
        .filter_map(|e| Some((text_of(e, "id")?, text_of(e, "parent_id"))))
        .collect()
}

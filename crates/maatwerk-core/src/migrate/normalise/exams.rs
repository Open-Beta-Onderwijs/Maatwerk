// SPDX-License-Identifier: AGPL-3.0-or-later

//! The exam rules, per school year: N5 (`structureMode`), N6 (`kind`, `diagnostic`), N11
//! (question and projectgroep ids), N20 (a resit's own observaties go to the whole family),
//! N4 (wiskunde bovenbouw numbered per variant) and N14 (a PO grading names its projectgroep).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use super::rules::{id_to_text, ids_to_text};
use super::{Folder, NormaliseReport};
use crate::rights::scores::exam_wis_subs;

/// `ui/src/domain/question-structure.ts` `SEC_ROMAN` / `SEC_ALPHA2`.
const SEC_ROMAN: [&str; 10] = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const SEC_ALPHA2: [&str; 10] = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];

pub(super) fn apply(folder: &mut Folder, report: &mut NormaliseReport) {
    let years: BTreeSet<String> = folder
        .files
        .keys()
        .filter(|k| k.contains("/exams/"))
        .filter_map(|k| k.split('/').next().map(str::to_owned))
        .collect();
    for year in years {
        let rels = folder.under(&format!("{year}/exams/"));
        for rel in &rels {
            if let Some(Value::Object(e)) = folder.get_mut(rel) {
                shape(e, report);
            }
            // N2 (decision 211): the run redoes the wiskunde datafix before it plans, so this
            // lists what a dry run would fill, or a family the fix could not save.
            if let Some(e) = folder.get(rel)
                && crate::locks::wis_sub_problem(e).is_some()
            {
                report.note(format!(
                    "{rel}: wiskunde zonder subcategorie (wordt ingevuld)"
                ));
            }
        }
        families(folder, &rels, report);
        renumber(folder, &year, &rels, report);
        po_groups(folder, &year, &rels, report);
    }
}

fn text<'a>(e: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    e.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}

/// N5, N6, N11 on one exam.
fn shape(e: &mut Map<String, Value>, report: &mut NormaliseReport) {
    if e.get("structureMode").is_none_or(Value::is_null) {
        // A number section is text to the UI's rule (`"1"`: alpha; review 54a n4).
        let first = match e
            .get("questions")
            .and_then(|q| q.get(0))
            .and_then(|q| q.get("section"))
        {
            Some(Value::String(s)) => s.clone(),
            Some(Value::Number(n)) => n.to_string(),
            _ => String::new(),
        };
        e.insert(
            "structureMode".into(),
            Value::String(guess_mode(&first).into()),
        );
        report.hit("N5 structureMode");
    }
    if e.get("kind").is_none_or(Value::is_null) {
        e.insert("kind".into(), Value::String("toets".into()));
        report.hit("N6 kind");
    }
    if e.get("diagnostic").is_none_or(Value::is_null) {
        e.insert("diagnostic".into(), Value::Bool(false));
        report.hit("N6 diagnostic");
    }
    let mut ids = false;
    if let Some(Value::Array(questions)) = e.get_mut("questions") {
        for q in questions.iter_mut() {
            ids |= id_to_text(q.get_mut("id"));
        }
    }
    if let Some(Value::Array(groups)) = e.get_mut("projectgroepen") {
        for g in groups.iter_mut() {
            ids |= id_to_text(g.get_mut("id"));
            ids |= ids_to_text(g.get_mut("student_ids"));
        }
    }
    if ids {
        report.hit("N11 ids");
    }
}

/// `guessStructureMode`: the first question's section decides.
pub(super) fn guess_mode(first: &str) -> &'static str {
    if SEC_ROMAN.contains(&first) {
        "roman"
    } else if SEC_ALPHA2.contains(&first) {
        "alpha2"
    } else if first.is_empty() {
        "seq"
    } else {
        "alpha"
    }
}

/// The original of every exam of the year: its `parent_id` chain up to an exam without one
/// (a missing parent: the exam is its own).
fn roots(folder: &Folder, rels: &[String]) -> BTreeMap<String, String> {
    let parent: BTreeMap<String, Option<String>> = rels
        .iter()
        .filter_map(|rel| {
            let e = folder.get(rel)?.as_object()?;
            Some((
                text(e, "id")?.to_owned(),
                text(e, "parent_id").map(str::to_owned),
            ))
        })
        .collect();
    parent
        .keys()
        .map(|id| {
            let mut at = id.clone();
            for _ in 0..parent.len() {
                match parent.get(&at).cloned().flatten() {
                    Some(p) if parent.contains_key(&p) => at = p,
                    _ => break,
                }
            }
            (id.clone(), at)
        })
        .collect()
}

fn rel_of(rels: &[String], folder: &Folder, id: &str) -> Option<String> {
    rels.iter()
        .find(|r| {
            folder
                .get(r)
                .and_then(|e| e.get("id"))
                .and_then(Value::as_str)
                == Some(id)
        })
        .cloned()
}

fn obs_ids(folder: &Folder, rel: &str) -> Vec<Value> {
    folder
        .get(rel)
        .and_then(|e| e.get("obs_ids"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

/// N20 (decision 207): every attempt of a family gets the union of the family's observaties,
/// the original's first, so a resit's own (Electron era) is the original's too.
fn families(folder: &mut Folder, rels: &[String], report: &mut NormaliseReport) {
    let roots = roots(folder, rels);
    let mut members: BTreeMap<&String, Vec<&String>> = BTreeMap::new();
    for (id, root) in &roots {
        members.entry(root).or_default().push(id);
    }
    for (root, ids) in members {
        if ids.len() < 2 {
            continue;
        }
        let Some(root_rel) = rel_of(rels, folder, root) else {
            continue;
        };
        let mut union = obs_ids(folder, &root_rel);
        let mut member_rels = Vec::new();
        for id in ids {
            let Some(rel) = rel_of(rels, folder, id) else {
                continue;
            };
            for o in obs_ids(folder, &rel) {
                if !union.contains(&o) {
                    if rel != root_rel {
                        report.note(format!(
                            "{root_rel}: observatie {o} van poging {id} ook bij het origineel"
                        ));
                    }
                    union.push(o);
                }
            }
            member_rels.push(rel);
        }
        let mut changed = false;
        for rel in member_rels {
            if obs_ids(folder, &rel) != union
                && let Some(Value::Object(e)) = folder.get_mut(&rel)
            {
                e.insert("obs_ids".into(), Value::Array(union.clone()));
                changed = true;
            }
        }
        if changed {
            report.hit("N20 observaties");
        }
    }
}

fn jaarlaag(e: &Value) -> Option<u64> {
    match e.get("jaarlaag")? {
        Value::String(s) => s.trim().parse().ok(),
        Value::Number(n) => n.as_u64(),
        _ => None,
    }
}

/// N4 (decisions 185, 198): wiskunde bovenbouw originals renumbered per jaarlaag in their
/// order (volgnummer, then id), each one after the highest number of an earlier exam that
/// shares a variant with it (what `nextVolgnummer` gives a new exam); resits take their
/// original's number.
fn renumber(folder: &mut Folder, year: &str, rels: &[String], report: &mut NormaliseReport) {
    let roots = roots(folder, rels);
    // (jaarlaag, volgnummer, id, variants) of every numbered wiskunde 4-6 original.
    let mut originals: Vec<(u64, f64, String, BTreeSet<String>)> = Vec::new();
    for rel in rels {
        let Some(e) = folder.get(rel) else { continue };
        let Some(id) = e.get("id").and_then(Value::as_str) else {
            continue;
        };
        let Some(jl) = jaarlaag(e).filter(|j| *j >= 4) else {
            continue;
        };
        let is_original = roots.get(id).is_some_and(|r| r == id);
        let variants: BTreeSet<String> = exam_wis_subs(e).into_iter().collect();
        let vol = e.get("volgnummer").and_then(Value::as_f64);
        if e.get("subject").and_then(Value::as_str) != Some("wi") || !is_original {
            continue;
        }
        if let (Some(vol), false) = (vol, variants.is_empty()) {
            originals.push((jl, vol, id.to_owned(), variants));
        }
    }
    originals.sort_by(|a, b| {
        (a.0, a.1)
            .partial_cmp(&(b.0, b.1))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.2.cmp(&b.2))
    });
    // The final number of every original, changed or not: its resits follow it even when the
    // original was written by an earlier, interrupted run (review 54a M2).
    let mut finals: BTreeMap<String, u64> = BTreeMap::new();
    let mut done: Vec<(u64, &BTreeSet<String>, u64)> = Vec::new();
    for (jl, vol, id, variants) in &originals {
        let seq = done
            .iter()
            .filter(|(j, v, _)| j == jl && !v.is_disjoint(variants))
            .map(|(_, _, s)| *s)
            .max()
            .unwrap_or(0)
            + 1;
        done.push((*jl, variants, seq));
        let new = jl * 100 + seq;
        finals.insert(id.clone(), new);
        if (new as f64 - vol).abs() > f64::EPSILON {
            let letters: String = variants
                .iter()
                .filter_map(|v| v.strip_prefix("wis"))
                .map(str::to_uppercase)
                .collect();
            let title = rel_of(rels, folder, id)
                .and_then(|r| folder.get(&r)?.get("title")?.as_str().map(str::to_owned))
                .unwrap_or_default();
            report.note(format!(
                "{year}: \"{title}\" ({letters}) volgnummer {vol} wordt {new} ({jl}{letters}{seq:02})"
            ));
        }
    }
    for rel in rels {
        let Some(e) = folder.get(rel) else { continue };
        let Some(id) = e.get("id").and_then(Value::as_str) else {
            continue;
        };
        let Some(new) = roots.get(id).and_then(|r| finals.get(r)).copied() else {
            continue;
        };
        let same = e
            .get("volgnummer")
            .and_then(Value::as_f64)
            .is_some_and(|v| (v - new as f64).abs() <= f64::EPSILON);
        if !same && let Some(Value::Object(e)) = folder.get_mut(rel) {
            e.insert("volgnummer".into(), Value::from(new));
            report.hit("N4 volgnummer");
        }
    }
}

/// N14: a PO grading that names no projectgroep gets the student's projectgroep in that PO; a
/// student in none keeps the record as it is and is listed.
fn po_groups(folder: &mut Folder, year: &str, rels: &[String], report: &mut NormaliseReport) {
    for rel in rels {
        let Some(exam) = folder.get(rel).and_then(Value::as_object) else {
            continue;
        };
        if text(exam, "kind") != Some("po") {
            continue;
        }
        let (Some(exam_id), Some(vak)) = (text(exam, "id"), text(exam, "subject")) else {
            continue;
        };
        let exam_id = exam_id.to_owned();
        let groups: Vec<(String, Vec<String>)> = exam
            .get("projectgroepen")
            .and_then(Value::as_array)
            .map(|list| {
                list.iter()
                    .filter_map(|g| {
                        let id = g.get("id").and_then(Value::as_str)?.to_owned();
                        let students = g
                            .get("student_ids")
                            .and_then(Value::as_array)
                            .map(|s| {
                                s.iter()
                                    .filter_map(|v| v.as_str().map(str::to_owned))
                                    .collect()
                            })
                            .unwrap_or_default();
                        Some((id, students))
                    })
                    .collect()
            })
            .unwrap_or_default();
        for score_rel in folder.under(&format!("{year}/scores/{vak}/")) {
            let student = score_rel
                .rsplit('/')
                .next()
                .and_then(|f| f.strip_suffix(".json"))
                .unwrap_or_default()
                .to_owned();
            let Some(Value::Object(record)) = folder.get_mut(&score_rel) else {
                continue;
            };
            let filled = |key: &str| {
                record
                    .get(key)
                    .and_then(|m| m.get(&exam_id))
                    .is_some_and(|v| match v {
                        Value::Object(m) => !m.is_empty(),
                        Value::Array(a) => !a.is_empty(),
                        Value::Null => false,
                        _ => true,
                    })
            };
            let entry = record.get("po").and_then(|p| p.get(&exam_id));
            // A grading without a `po` entry (scores or observaties only) counts too, as
            // `groupSource` (review 54a m4).
            if !entry.is_some_and(Value::is_object) && !filled("scores") && !filled("observations")
            {
                continue;
            }
            let named = entry
                .and_then(|g| g.get("projectgroep"))
                .and_then(Value::as_str)
                .is_some_and(|g| !g.is_empty());
            if named {
                continue;
            }
            match groups.iter().find(|(_, s)| s.contains(&student)) {
                Some((group, _)) => {
                    let po = record
                        .entry("po")
                        .or_insert_with(|| Value::Object(Map::new()));
                    if !po.is_object() {
                        *po = Value::Object(Map::new());
                    }
                    let entry = po
                        .as_object_mut()
                        .expect("just made an object")
                        .entry(exam_id.clone())
                        .or_insert_with(|| Value::Object(Map::new()));
                    if !entry.is_object() {
                        *entry = Value::Object(Map::new());
                    }
                    if let Value::Object(entry) = entry {
                        entry.insert("projectgroep".into(), Value::String(group.clone()));
                    }
                    report.hit("N14 projectgroep");
                }
                None => report.note(format!(
                    "{score_rel}: PO {exam_id} beoordeeld zonder projectgroep; de leerling zit \
                     in geen projectgroep (ongewijzigd)"
                )),
            }
        }
    }
}

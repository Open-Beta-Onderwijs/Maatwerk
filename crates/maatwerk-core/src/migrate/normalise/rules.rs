// SPDX-License-Identifier: AGPL-3.0-or-later

//! The rules that look at one file at a time (the gebruikers for N16 and N17 excepted): N1, N3,
//! N7-N13, N15-N17, N21 of the inventory, and the student-id half of N11. The exam rules are in
//! `exams.rs`.

use serde_json::{Map, Value, json};

use super::{Folder, NormaliseReport};

/// N17 (decision 199): the Berichten read state, one file per gebruiker.
pub(crate) const READ_STATE_DIR: &str = crate::berichten::READ_DIR;
const READ_STATE_FIELD: &str = crate::berichten::READ_FIELD;

/// `berichtenGelezen` in `gebruikers/<id>.json` before 0.47.
const OLD_READ_FIELD: &str = crate::berichten::OLD_READ_FIELD;

/// The wiskunde vak codes of an observatie (`ui/src/domain/vakken.ts`).
const WIS_ONDERBOUW: &str = "wisob";
const WIS_BOVENBOUW: [&str; 4] = ["wisa", "wisb", "wisc", "wisd"];

/// N10: every jaarlaag.
const JAARLAGEN: [&str; 6] = ["1", "2", "3", "4", "5", "6"];

/// N15: the RTTI categories and the default boundaries (decision 172, `Grenzen::default`).
const RTTI: [&str; 4] = ["R", "T1", "T2", "I"];
const LAAG_MIDDEN: u32 = 40;
const MIDDEN_HOOG: u32 = 70;

pub(super) fn apply(folder: &mut Folder, report: &mut NormaliseReport) {
    let schoolsoorten = folder
        .get("school.json")
        .and_then(|s| s.get("schoolsoort"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for rel in folder.under("observaties/") {
        if let Some(Value::Object(o)) = folder.get_mut(&rel) {
            observatie(o, &schoolsoorten, &rel, report);
        }
    }
    for rel in folder.under("opdrachten/") {
        if let Some(Value::Object(o)) = folder.get_mut(&rel)
            && o.remove("typFile").is_some()
        {
            report.hit("N13 typFile");
        }
    }
    for rel in folder.under("templates/rtti/") {
        if let Some(Value::Object(t)) = folder.get_mut(&rel)
            && grenswaarden(t)
        {
            report.hit("N15 grenswaarden");
        }
    }
    if let Some(Value::Object(school)) = folder.get_mut("school.json") {
        watermerk(school, report);
    }
    let rels: Vec<String> = folder.files.keys().cloned().collect();
    for rel in rels {
        let Some(Value::Object(o)) = folder.get_mut(&rel) else {
            continue;
        };
        if is_students(&rel) {
            // N1 (decision 211): the stamklas datafix again.
            report.add("N1 stamklas", super::super::stamklas::upper(o));
            students(o, &rel, report);
        } else if rel.contains("/groups/") {
            if ids_to_text(o.get_mut("student_ids")) {
                report.hit("N11 ids");
            }
        } else if rel.contains("/scores/") {
            // N3 (decision 211): the score-text datafix again.
            report.add("N3 scores", super::super::score_numbers::convert(o));
            if id_to_text(o.get_mut("student_id")) {
                report.hit("N11 ids");
            }
        }
    }
    colleague_labels(folder, report);
    read_state(folder, report);
}

fn is_students(rel: &str) -> bool {
    rel.split('/')
        .nth(1)
        .is_some_and(|f| f.starts_with("students-"))
}

/// A number id as text (N11); `true` when it changed.
pub(super) fn id_to_text(v: Option<&mut Value>) -> bool {
    match v {
        Some(v @ Value::Number(_)) => {
            *v = Value::String(v.to_string());
            true
        }
        _ => false,
    }
}

/// [`id_to_text`] for every entry of a list; `true` when one changed.
pub(super) fn ids_to_text(v: Option<&mut Value>) -> bool {
    let Some(Value::Array(list)) = v else {
        return false;
    };
    let mut changed = false;
    for id in list.iter_mut() {
        changed |= id_to_text(Some(id));
    }
    changed
}

fn text<'a>(o: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    o.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

/// N7-N10 for one observatie.
fn observatie(
    o: &mut Map<String, Value>,
    schoolsoorten: &[Value],
    rel: &str,
    report: &mut NormaliseReport,
) {
    // N8: a lone `subject` becomes `subjects`; next to a non-empty `subjects` it was ignored by
    // every reader, so it only goes (review 54a m3).
    if let Some(old) = o.remove("subject") {
        let has_subjects = o
            .get("subjects")
            .and_then(Value::as_array)
            .is_some_and(|s| !s.is_empty());
        if !has_subjects {
            let subjects: Vec<Value> = old
                .as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|code| Value::String(code.to_owned()))
                .into_iter()
                .collect();
            o.insert("subjects".into(), Value::Array(subjects));
        }
        report.hit("N8 subject");
    }
    // N9: a pre-step-30 `wi` becomes the wiskunde codes its jaarlagen cover.
    let has_wi = o
        .get("subjects")
        .and_then(Value::as_array)
        .is_some_and(|s| s.iter().any(is_wi));
    if has_wi {
        let codes = wi_codes(o.get("jaarlagen"));
        let old = o["subjects"].as_array().cloned().unwrap_or_default();
        let mut new: Vec<Value> = Vec::new();
        for code in old {
            let add: Vec<Value> = if is_wi(&code) {
                codes
                    .iter()
                    .map(|c| Value::String((*c).to_owned()))
                    .collect()
            } else {
                vec![code]
            };
            for c in add {
                if !new.contains(&c) {
                    new.push(c);
                }
            }
        }
        let name = text(o, "naam").unwrap_or(rel);
        report.note(format!(
            "Observatie \"{name}\": vak wi wordt {}",
            codes.join(", ")
        ));
        o.insert("subjects".into(), Value::Array(new));
        report.hit("N9 wi");
    }
    // N7: toetstypes.
    if !o.get("toetstypes").is_some_and(Value::is_array) {
        o.insert("toetstypes".into(), json!(["toets"]));
        report.hit("N7 toetstypes");
    }
    // N10: no jaarlagen / schoolsoort meant all of them.
    let empty = |v: Option<&Value>| v.and_then(Value::as_array).is_none_or(Vec::is_empty);
    if empty(o.get("jaarlagen")) {
        o.insert("jaarlagen".into(), json!(JAARLAGEN));
        report.hit("N10 jaarlagen");
    }
    if empty(o.get("schoolsoort")) && !schoolsoorten.is_empty() {
        o.insert("schoolsoort".into(), Value::Array(schoolsoorten.to_vec()));
        report.hit("N10 schoolsoort");
    }
}

/// A pre-step-30 `wi` vak code (any case, as `vakkenFit`).
fn is_wi(code: &Value) -> bool {
    code.as_str()
        .is_some_and(|c| c.trim().eq_ignore_ascii_case("wi"))
}

/// N9: jaarlagen 1-3 only -> `wisob`; 4-6 only -> `wisa`..`wisd`; both or none -> all five.
pub(super) fn wi_codes(jaarlagen: Option<&Value>) -> Vec<&'static str> {
    let levels: Vec<u64> = jaarlagen
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|j| match j {
                    Value::Number(n) => n.as_u64(),
                    Value::String(s) => s.trim().parse().ok(),
                    _ => None,
                })
                .collect()
        })
        .unwrap_or_default();
    let lower = levels.iter().any(|j| *j <= 3);
    let upper = levels.iter().any(|j| *j >= 4);
    let mut out = Vec::new();
    if lower || !upper {
        out.push(WIS_ONDERBOUW);
    }
    if upper || !lower {
        out.extend(WIS_BOVENBOUW);
    }
    out
}

/// N15: every RTTI category has its boundaries; `true` when something was added.
fn grenswaarden(t: &mut Map<String, Value>) -> bool {
    if !t.get("grenswaarden").is_some_and(Value::is_object) {
        t.insert("grenswaarden".into(), Value::Object(Map::new()));
    }
    let Some(Value::Object(g)) = t.get_mut("grenswaarden") else {
        return false;
    };
    let mut changed = false;
    for cat in RTTI {
        if !g.get(cat).is_some_and(Value::is_object) {
            g.insert(
                cat.into(),
                json!({ "laag_midden": LAAG_MIDDEN, "midden_hoog": MIDDEN_HOOG }),
            );
            changed = true;
        }
    }
    changed
}

/// N21: a PNG watermark (D29) is cleared; the default SVG name applies.
fn watermerk(school: &mut Map<String, Value>, report: &mut NormaliseReport) {
    let png = school
        .get("watermerk")
        .and_then(Value::as_str)
        .map(str::trim)
        .is_some_and(|w| !w.is_empty() && !w.to_ascii_lowercase().ends_with(".svg"));
    if png {
        let old = school.remove("watermerk").unwrap_or(Value::Null);
        report.note(format!(
            "Watermerk {old} gewist: alleen SVG wordt getoond; upload een SVG-watermerk in \
             Instellingen › School."
        ));
        report.hit("N21 watermerk");
    }
}

/// N11 (ids) and N12 (legacy `name`) in a students file.
fn students(o: &mut Map<String, Value>, rel: &str, report: &mut NormaliseReport) {
    let Some(Value::Array(list)) = o.get_mut("students") else {
        return;
    };
    for s in list.iter_mut() {
        let Value::Object(s) = s else { continue };
        if id_to_text(s.get_mut("id")) {
            report.hit("N11 ids");
        }
        let Some(name) = s.remove("name") else {
            continue;
        };
        report.hit("N12 name");
        if text(s, "voornaam").is_some() || text(s, "achternaam").is_some() {
            continue; // the parts win already (`fullName`)
        }
        if let Some(name) = name.as_str().map(str::trim).filter(|n| !n.is_empty()) {
            s.insert("achternaam".into(), Value::String(name.to_owned()));
            let id = s.get("id").and_then(Value::as_str).unwrap_or("?");
            report.note(format!(
                "{rel}: leerling {id} \"{name}\" heeft alleen een naam; die staat nu als \
                 achternaam (voornaam leeg)"
            ));
        }
    }
}

/// "voornaam tussenvoegsel achternaam" of a gebruiker, as `fullName` (`ui/src/domain/ids.ts`)
/// names a colleague: the non-empty parts as stored, when there is a voornaam or achternaam;
/// else `None` (the stored label stays; review 54a n2).
fn full_name(user: &Value) -> Option<String> {
    let part = |k: &str| {
        user.get(k)
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
    };
    part("voornaam").or(part("achternaam"))?;
    let parts: Vec<&str> = ["voornaam", "tussenvoegsel", "achternaam"]
        .iter()
        .filter_map(|k| part(k))
        .collect();
    Some(parts.join(" "))
}

/// N16 (decision 200): the label of a `collega` tag is the colleague's full name.
fn colleague_labels(folder: &mut Folder, report: &mut NormaliseReport) {
    let names: Vec<(String, String)> = folder
        .under("gebruikers/")
        .iter()
        .filter_map(|rel| {
            let user = folder.get(rel)?;
            let id = user.get("id").and_then(Value::as_str)?.to_owned();
            Some((id, full_name(user)?))
        })
        .collect();
    let prefix = format!("{}/", crate::berichten::DIR);
    for rel in folder.under(&prefix) {
        let Some(Value::Array(tags)) = folder.get_mut(&rel).and_then(|m| m.get_mut("tags")) else {
            continue;
        };
        let mut changed = false;
        for tag in tags.iter_mut() {
            if tag.get("kind").and_then(Value::as_str) != Some("collega") {
                continue;
            }
            let id = tag.get("id").and_then(Value::as_str).unwrap_or_default();
            let Some((_, name)) = names.iter().find(|(u, _)| u == id) else {
                continue; // a removed colleague keeps the stored label
            };
            if tag.get("label").and_then(Value::as_str) != Some(name) {
                tag["label"] = Value::String(name.clone());
                changed = true;
            }
        }
        if changed {
            report.hit("N16 tags");
        }
    }
}

/// N17 (decision 199): `berichtenGelezen` moves from the user file to
/// `berichten-gelezen/<id>.json`; an existing file is merged (the later time wins).
fn read_state(folder: &mut Folder, report: &mut NormaliseReport) {
    for rel in folder.under("gebruikers/") {
        let Some(Value::Object(user)) = folder.get_mut(&rel) else {
            continue;
        };
        let Some(old) = user.remove(OLD_READ_FIELD) else {
            continue;
        };
        report.hit("N17 gelezen");
        let Some(old) = old.as_object().filter(|m| !m.is_empty()).cloned() else {
            continue;
        };
        let file = rel.trim_start_matches("gebruikers/");
        let target = format!("{READ_STATE_DIR}/{file}");
        if folder.get(&target).is_none() {
            folder.create(target.clone(), json!({ READ_STATE_FIELD: {} }));
        }
        let Some(Value::Object(state)) = folder.get_mut(&target) else {
            continue;
        };
        let read = state
            .entry(READ_STATE_FIELD)
            .or_insert_with(|| Value::Object(Map::new()));
        if !read.is_object() {
            *read = Value::Object(Map::new());
        }
        let Value::Object(read) = read else { continue };
        for (thread, time) in old {
            let later = match (read.get(&thread).and_then(Value::as_str), time.as_str()) {
                (Some(have), Some(new)) => new > have,
                (None, Some(_)) => true,
                _ => false,
            };
            if later {
                read.insert(thread, time);
            }
        }
    }
}

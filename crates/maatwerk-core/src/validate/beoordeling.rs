// SPDX-License-Identifier: AGPL-3.0-or-later

//! Gegevenscontrole for the taxonomie, the cijferbepaling and two marks (1.6, M6 decisions 52, 68
//! and 71-88), and for the mix of schoolsoorten of a class. An error is a mark that is gone; a
//! warning is what counts otherwise than the file seems to say.

use std::collections::BTreeMap;

use maatwerk_grades::{Niveau, Norm, Normering, Taxonomie};
use serde_json::{Map, Value};

use super::{ExamsById, Found, IssueKind, brief};
use crate::beoordeling::mix;
use crate::berichten::DIR;
use crate::ids::{text_list, text_or_number};
use crate::paths::is_year_name;
use crate::vakken::model::SchoolVakken;

pub(super) fn check(
    json: &BTreeMap<&str, Value>,
    model: Option<&SchoolVakken>,
    exams: &ExamsById<'_>,
    out: &mut Found,
) {
    if let (Some(school), Some(model)) = (json.get("school.json"), model) {
        check_sectie_keuze(school, model, out);
    }
    for (&rel, value) in json {
        let parts: Vec<&str> = rel.split('/').collect();
        match parts.as_slice() {
            [year, "exams", _] if is_year_name(year) => check_exam(rel, year, value, exams, out),
            [year, "groups", _] if is_year_name(year) => check_group(rel, value, out),
            [year, "scores", _, _] if is_year_name(year) => check_overrides(rel, value, out),
            [DIR, _, _] => check_tags(rel, value, out),
            _ => {}
        }
    }
}

/// A field that is there: `null` is absent.
fn field<'a>(item: &'a Value, key: &str) -> Option<&'a Value> {
    item.get(key).filter(|v| !v.is_null())
}

fn naam(taxonomie: Taxonomie) -> &'static str {
    match taxonomie {
        Taxonomie::Rtti => "RTTI",
        Taxonomie::Obit => "OBIT",
        Taxonomie::Bloom => "Bloom",
        Taxonomie::Geen => "Geen",
        Taxonomie::Onbekend => "onbekend",
    }
}

/// The taxonomie as the grade rules read it; anything that is not a text is unknown.
fn taxonomie_of(exam: &Value) -> Taxonomie {
    field(exam, "taxonomie").map_or(Taxonomie::Rtti, |t| {
        Taxonomie::of(Some(t.as_str().unwrap_or("")))
    })
}

/// "Staat voorop" (M6 decision 86) for a vak that the sectie does not have. The values themselves:
/// `vakken::model::instelling_problems`.
fn check_sectie_keuze(school: &Value, model: &SchoolVakken, out: &mut Found) {
    for (key, sectie) in &model.secties {
        let keuzes = school["secties"][key]["taxonomie"].as_object();
        for vak in keuzes.into_iter().flat_map(Map::keys) {
            if !sectie.vakken.contains(vak) {
                out.warn(
                    IssueKind::Reference,
                    "school.json",
                    format!("Sectie {key}: taxonomie voor vak {vak}, dat niet bij de sectie hoort"),
                );
            }
        }
    }
}

fn check_exam(rel: &str, year: &str, exam: &Value, exams: &ExamsById<'_>, out: &mut Found) {
    let mut warn = |message: String| out.warn(IssueKind::Shape, rel, message);
    if exam.get("kind").and_then(Value::as_str) == Some("po") {
        // M6 decision 59.
        for (key, what) in [("taxonomie", "taxonomie"), ("norm", "cijferbepaling")] {
            if field(exam, key).is_some() {
                warn(format!("PO met een {what}: die telt niet"));
            }
        }
        return;
    }
    let taxonomie = taxonomie_of(exam);
    if taxonomie == Taxonomie::Onbekend {
        warn(format!(
            "Onbekende taxonomie {}: de vragen tellen mee voor het cijfer, niet voor een niveau",
            brief(&exam["taxonomie"])
        ));
    }
    let original = exam.get("parent_id").and_then(Value::as_str);
    if let Some(original) = original.and_then(|id| exams.get(&(year, id)))
        && field(original, "taxonomie") != field(exam, "taxonomie")
    {
        warn(format!(
            "De taxonomie is {}, die van het origineel {}",
            naam(taxonomie),
            naam(taxonomie_of(original))
        ));
    }
    let questions = exam.get("questions").and_then(Value::as_array);
    for q in questions.into_iter().flatten() {
        if let Some(problem) = level_problem(taxonomie, q) {
            let id = q.get("id").and_then(Value::as_str).unwrap_or("?");
            warn(format!("Vraag {id}: {problem}"));
        }
    }
    let marks = field(exam, "norm").map(Normering::read);
    if let Some(norm) = marks {
        check_norm(rel, exam, norm, out);
    }
    check_voor(rel, exam, marks, out);
}

fn level_problem(taxonomie: Taxonomie, q: &Value) -> Option<String> {
    let niveau = field(q, "niveau").map(|v| (v.as_str(), brief(v)));
    let rtti = field(q, "rtti").and_then(Value::as_str).unwrap_or("");
    match (taxonomie, niveau) {
        // Its questions count in no level; the toets was told of already.
        (Taxonomie::Onbekend, _) => None,
        (Taxonomie::Rtti | Taxonomie::Geen, Some((_, shown))) => Some(format!(
            "niveau {shown} bij een toets met taxonomie {}: telt niet",
            naam(taxonomie)
        )),
        (_, Some((level, shown))) if !level.is_some_and(|l| taxonomie.niveaus().contains(&l)) => {
            Some(format!(
                "onbekend niveau {shown} voor {}: telt wel mee voor het cijfer, niet voor een niveau",
                naam(taxonomie)
            ))
        }
        (Taxonomie::Obit | Taxonomie::Bloom | Taxonomie::Geen, _) if !rtti.is_empty() => {
            Some(format!(
                "RTTI-categorie {rtti} bij een toets met taxonomie {}: telt niet",
                naam(taxonomie)
            ))
        }
        _ => None,
    }
}

fn check_norm(rel: &str, exam: &Value, norm: Normering, out: &mut Found) {
    for (level, norm) in norm.marks() {
        let whose = level.map_or(String::new(), |l| format!(" voor {}", l.key()));
        match norm {
            // M6 decision 75.
            None => out.error(
                IssueKind::Shape,
                rel,
                format!("De cijferbepaling{whose} is beschadigd: geen cijfer{whose}"),
            ),
            Some(norm) if !norm.within_limits() => out.warn(
                IssueKind::Shape,
                rel,
                format!(
                    "Cijferbepaling{whose} buiten de grenzen: {}; telt wel mee",
                    norm_text(norm)
                ),
            ),
            Some(_) => {}
        }
    }
    // M6 decision 68.
    let Normering::Apart(two) = norm else { return };
    let soorten = text_list(exam.get("schoolsoort"));
    let jaarlaag = exam.get("jaarlaag").and_then(text_or_number);
    let levels = two.map(|(level, _)| level);
    if mix::two_marks(&soorten, jaarlaag.as_deref().unwrap_or("")) != Some(levels) {
        out.warn(
            IssueKind::Shape,
            rel,
            format!(
                "Twee cijfers ({} en {}) bij een toets voor {} in klas {}: dat past niet bij elkaar",
                levels[0].key(),
                levels[1].key(),
                soorten.join(", "),
                jaarlaag.as_deref().unwrap_or("?")
            ),
        );
    }
}

fn norm_text(norm: Norm) -> String {
    let nl = |v: f64| v.to_string().replace('.', ",");
    match norm {
        Norm::Nterm { n_term } => format!("N-term {}", nl(n_term)),
        Norm::Cesuur { percentage, cijfer } => {
            format!("cesuur {}% = {}", nl(percentage), nl(cijfer))
        }
        Norm::Goed { punten } => format!("goed per punt {}", nl(punten)),
        Norm::Fout { punten } => format!("fout per punt {}", nl(punten)),
    }
}

/// `voor` of a "Cijfer onder" rule (M6 decision 88). On a toets with one mark it is no
/// problem: there the app leaves `voor` out (`cijferRegels` in `ui/src/domain/opdrachten.ts`).
fn check_voor(rel: &str, exam: &Value, marks: Option<Normering>, out: &mut Found) {
    let rules = exam.get("opdrachtenCijfer").and_then(Value::as_array);
    for voor in rules.into_iter().flatten().filter_map(|r| field(r, "voor")) {
        let level = voor.as_str().and_then(Niveau::of);
        let known = match (level, marks) {
            (None, _) => false,
            (Some(l), Some(Normering::Apart(two))) => two.iter().any(|(x, _)| *x == l),
            (Some(_), _) => true,
        };
        if !known {
            out.warn(
                IssueKind::Shape,
                rel,
                format!(
                    "Opdrachten bij een cijfer voor {}: dat cijfer heeft de toets niet",
                    brief(voor)
                ),
            );
        }
    }
}

/// M6 decision 52.
fn check_group(rel: &str, group: &Value, out: &mut Found) {
    let soorten = text_list(group.get("schoolsoort"));
    let jaarlaag = group.get("jaarlaag").and_then(text_or_number);
    let jaarlaag = jaarlaag.as_deref().unwrap_or("?");
    if !mix::allowed(&soorten, jaarlaag) {
        out.warn(
            IssueKind::Shape,
            rel,
            format!(
                "Groep met {} in klas {jaarlaag}: die kunnen niet samen in één groep",
                soorten.join(", ")
            ),
        );
    }
}

/// The overwritten marks per level (M6 decision 79).
fn check_overrides(rel: &str, record: &Value, out: &mut Found) {
    let overrides = record.get("overrides").and_then(Value::as_object);
    for (exam_id, over) in overrides.into_iter().flatten() {
        let Some(apart) = field(over, "apart") else {
            continue;
        };
        let mut warn = |message: String| {
            out.warn(
                IssueKind::Shape,
                rel,
                format!("Overschreven cijfer van toets {exam_id}{message}"),
            );
        };
        let Some(levels) = apart.as_object() else {
            warn(": apart is geen object, telt niet".into());
            continue;
        };
        for (key, entry) in levels {
            if Niveau::of(key).is_none() {
                warn(format!(" voor {key}: onbekend niveau, telt niet"));
                continue;
            }
            match entry.get("cijfer").and_then(Value::as_f64) {
                None => warn(format!(" voor {key}: geen getal, telt niet")),
                Some(c) if !(1.0..=10.0).contains(&c) => warn(format!(
                    " voor {key}: {} ligt buiten 1,0 tot 10,0, telt wel mee",
                    c.to_string().replace('.', ",")
                )),
                Some(_) => {}
            }
        }
    }
}

/// The level in a tag (M6 decision 88). It is that of when the bericht was written, so it is not
/// compared with the toets.
fn check_tags(rel: &str, message: &Value, out: &mut Found) {
    let tags = message.get("tags").and_then(Value::as_array);
    for tag in tags.into_iter().flatten() {
        let Some(niveau) = field(tag, "niveau") else {
            continue;
        };
        let known = [Taxonomie::Obit, Taxonomie::Bloom]
            .iter()
            .any(|t| niveau.as_str().is_some_and(|n| t.niveaus().contains(&n)));
        let vraag = tag.get("kind").and_then(Value::as_str) == Some("vraag");
        if !known || !vraag {
            out.warn(
                IssueKind::Shape,
                rel,
                format!("Tag met onbekend niveau {}", brief(niveau)),
            );
        }
    }
}

#[cfg(test)]
mod tests;

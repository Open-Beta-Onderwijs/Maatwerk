// SPDX-License-Identifier: AGPL-3.0-or-later

//! The exams of the plan: which groups take them, their category and their new number.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::read::{Year, parents, root};
use super::{Exam, ExamPlan, Group, Plan};
use crate::categories::{Categorie, Item, categorie};
use crate::ids::{text, text_of, text_or_number};
use crate::vakken::model::{DEFAULT_SECTIES, SchoolVakken};

/// The category of `exam` with these schoolsoorten and vakken.
fn category(
    school: &SchoolVakken,
    exam: &Exam,
    soorten: &[String],
    vakken: &[String],
) -> Categorie {
    let item = Item {
        jaarlaag: exam.jaarlaag.clone(),
        schoolsoorten: soorten.to_vec(),
        vakken: vakken.to_vec(),
    };
    categorie(school, &exam.sectie, &item)
}

/// `soorten` as the category of `exam` has them.
fn category_soorten(school: &SchoolVakken, exam: &Exam, soorten: &[String]) -> Vec<String> {
    category(school, exam, soorten, &exam.vakken).schoolsoorten
}

/// The groups that take `exam`, and its category; an error text when it has more than one.
fn settle(
    school: &SchoolVakken,
    exam: &Exam,
    groups: &[Group],
) -> (Vec<usize>, std::result::Result<Categorie, String>) {
    let soorten_of = |g: usize| category_soorten(school, exam, &groups[g].schoolsoorten);
    let own = category_soorten(school, exam, &exam.schoolsoorten);
    let fitting: Vec<usize> = exam
        .matching
        .iter()
        .copied()
        .filter(|&g| soorten_of(g) == own)
        .collect();
    let mut chosen = if !fitting.is_empty() {
        fitting
    } else if !exam.takers.is_empty() {
        exam.takers.clone()
    } else {
        exam.matching.clone()
    };
    for &g in &exam.takers {
        if !chosen.contains(&g) {
            chosen.push(g);
        }
    }
    chosen.sort_unstable();
    let mut soorten: Vec<Vec<String>> = Vec::new();
    for &g in &chosen {
        let s = soorten_of(g);
        if !soorten.contains(&s) {
            soorten.push(s);
        }
    }
    if soorten.len() > 1 {
        let names: Vec<&str> = chosen.iter().map(|&g| groups[g].name.as_str()).collect();
        let sets: Vec<String> = soorten.iter().map(|s| s.join("/").to_lowercase()).collect();
        let text = format!(
            "groepen van {} die niet gecombineerd zijn: {}",
            sets.join(" en "),
            names.join(", ")
        );
        return (chosen, Err(text));
    }
    let soorten = chosen
        .first()
        .map_or(&exam.schoolsoorten, |&g| &groups[g].schoolsoorten);
    let all = category(school, exam, soorten, &exam.vakken);
    if exam
        .vakken
        .iter()
        .any(|v| category(school, exam, soorten, std::slice::from_ref(v)).key() != all.key())
    {
        let names: Vec<&str> = exam
            .vakken
            .iter()
            .map(|k| school.vakken.get(k).map_or(k.as_str(), |v| v.naam.as_str()))
            .collect();
        return (
            chosen,
            Err(format!(
                "vakken die niet gecombineerd zijn: {}",
                names.join(", ")
            )),
        );
    }
    (chosen, Ok(all))
}

/// A periode for the order: numbers first, then text, none last.
fn periode(v: &Value) -> (u8, i64, String) {
    let text = v
        .get("periode")
        .and_then(text_or_number)
        .unwrap_or_default();
    match text.trim().parse::<i64>() {
        Ok(n) => (0, n, String::new()),
        Err(_) if text.trim().is_empty() => (2, 0, String::new()),
        Err(_) => (1, 0, text),
    }
}

pub(crate) fn stored_number(v: &Value) -> Option<i64> {
    let n = v.get("volgnummer")?;
    n.as_i64().or_else(|| n.as_str()?.trim().parse().ok())
}

/// The order of the numbers within a category (M3 decision 68): periode, the old number, when it
/// was made; the id settles a tie. Also for a combination that changes later (`crate::renumber`).
pub(crate) fn number_order(v: &Value) -> impl Ord + use<> {
    let made = v
        .pointer("/_meta/createdAt")
        .and_then(Value::as_str)
        .unwrap_or_default();
    (
        periode(v),
        stored_number(v).unwrap_or(i64::MAX),
        made.to_owned(),
        text(v, "id"),
    )
}

/// An exam with its groups; no category when it has an error.
struct Settled<'a> {
    exam: &'a Exam,
    groepen: Vec<usize>,
    category: Option<Categorie>,
}

pub(super) fn plan_exams(plan: &mut Plan, year: &Year, groups: &[Group], exams: &[Exam]) {
    let mut settled = settle_all(plan, year, groups, exams);
    sort(&mut settled, year, &plan.school);
    number(plan, year, groups, &settled);
}

/// Settles every exam, with the errors and notices.
fn settle_all<'a>(
    plan: &mut Plan,
    year: &Year,
    groups: &[Group],
    exams: &'a [Exam],
) -> Vec<Settled<'a>> {
    let mut settled: Vec<Settled> = Vec::new();
    for exam in exams {
        let title = text(&year.exams[exam.index], "title");
        let code = super::old::attempt_code(&year.exams[exam.index]);
        let (groepen, category) = settle(&plan.school, exam, groups);
        if exam.jaarlaag.parse::<i64>().is_err() {
            plan.errors.push(format!(
                "{}: toets \"{title}\" heeft geen jaarlaag",
                year.name
            ));
        }
        if let Err(e) = &category {
            plan.errors
                .push(format!("{}: toets {code} \"{title}\" heeft {e}", year.name));
        }
        if groepen.is_empty() {
            plan.notices.push(format!(
                "{}: toets \"{title}\" (oud nummer {code}) past bij geen enkele groep.",
                year.name
            ));
        }
        left_out(plan, year, groups, exam, &groepen);
        settled.push(Settled {
            exam,
            groepen,
            category: category.ok(),
        });
    }
    settled
}

/// The notices about matching groups that do not get the exam.
fn left_out(plan: &mut Plan, year: &Year, groups: &[Group], exam: &Exam, groepen: &[usize]) {
    let title = text(&year.exams[exam.index], "title");
    let code = super::old::attempt_code(&year.exams[exam.index]);
    // Students whose scores would fall outside the exam's groups; and, when no group has the
    // exam's own category, the groups that lose it without having a score.
    let inside: BTreeSet<&String> = groepen.iter().flat_map(|&g| &groups[g].students).collect();
    let soorten = |list: &[String]| category_soorten(&plan.school, exam, list);
    let own = soorten(&exam.schoolsoorten);
    let fits = groepen
        .iter()
        .any(|&g| soorten(&groups[g].schoolsoorten) == own);
    for &g in exam.matching.iter().filter(|g| !groepen.contains(g)) {
        let Group { name, students, .. } = &groups[g];
        let n = students
            .iter()
            .filter(|s| exam.scored.contains(*s) && !inside.contains(s))
            .count();
        let toets = format!("{}: toets \"{title}\" (oud nummer {code})", year.name);
        if n > 0 {
            plan.notices.push(format!(
                "{toets} is niet gekoppeld aan groep {name}, maar {n} van de {} leerlingen uit \
                 die groep {} er wel een score voor. Die scores blijven bewaard.",
                students.len(),
                if n == 1 { "heeft" } else { "hebben" }
            ));
        } else if !fits && exam.unscored.contains(&g) {
            plan.notices.push(format!(
                "{toets} is niet gekoppeld aan groep {name}: die groep heeft er nog geen scores \
                 voor, en heeft een andere schoolsoort dan de groepen die de toets wel maken."
            ));
        }
    }
}

/// Per sectie and category, in the order of the new numbers.
fn sort(settled: &mut [Settled], year: &Year, school: &SchoolVakken) {
    settled.sort_by_cached_key(|s| number_order(&year.exams[s.exam.index]));
    settled.sort_by(|a, b| {
        let sectie = |s: &Settled| DEFAULT_SECTIES.iter().position(|x| *x == s.exam.sectie);
        sectie(a)
            .cmp(&sectie(b))
            .then_with(|| match (&a.category, &b.category) {
                (Some(x), Some(y)) => x.compare(y, school, &a.exam.sectie),
                (x, y) => x.is_none().cmp(&y.is_none()),
            })
    });
}

/// Numbers the exams per category and adds them, each with its resits, to the plan.
fn number(plan: &mut Plan, year: &Year, groups: &[Group], settled: &[Settled]) {
    let parents = parents(year);
    let mut counts: BTreeMap<(String, String), i64> = BTreeMap::new();
    for s in settled {
        let number = s.category.as_ref().and_then(|c| {
            let j: i64 = c.jaarlaag.parse().ok()?;
            let n = counts
                .entry((s.exam.sectie.clone(), c.key()))
                .and_modify(|n| *n += 1)
                .or_insert(1);
            Some(j * 100 + *n)
        });
        // The original, then its resits: the same number, vakken and groups.
        let mut family: Vec<&Value> = year
            .exams
            .iter()
            .filter(|v| {
                text_of(v, "id")
                    .is_some_and(|id| id != s.exam.id && root(&parents, id) == s.exam.id)
            })
            .collect();
        family.sort_by_key(|v| (v.get("attempt").and_then(Value::as_i64), text(v, "id")));
        family.insert(0, &year.exams[s.exam.index]);
        // The badge has the letters of the groups' vakken (M3 decision 54).
        let of_groups: Vec<String> = s
            .exam
            .vakken
            .iter()
            .filter(|v| s.groepen.iter().any(|&g| groups[g].vak.as_ref() == Some(v)))
            .cloned()
            .collect();
        let letters = if of_groups.is_empty() {
            &s.exam.vakken
        } else {
            &of_groups
        };
        for v in family {
            let before = super::old::attempt_code(v);
            let after = match (&s.category, number) {
                (Some(c), Some(n)) => c.badge(
                    &plan.school,
                    &s.exam.sectie,
                    letters,
                    n,
                    crate::berichten::attempt_letter(v).as_deref(),
                ),
                _ => before.clone(),
            };
            plan.exams.push(ExamPlan {
                year: year.name.clone(),
                id: text(v, "id"),
                title: text(v, "title"),
                sectie: s.exam.sectie.clone(),
                vakken: s.exam.vakken.clone(),
                groepen: s.groepen.iter().map(|&g| groups[g].id.clone()).collect(),
                volgnummer: number.or_else(|| stored_number(v)),
                heading: s
                    .category
                    .as_ref()
                    .map(|c| c.heading(&plan.school, &s.exam.sectie))
                    .unwrap_or_default(),
                before,
                after,
            });
        }
    }
}

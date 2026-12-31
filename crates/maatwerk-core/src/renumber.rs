// SPDX-License-Identifier: AGPL-3.0-or-later

//! New toetsnummers when a combination changes (M3 decision 90). Exam numbers count per category
//! (M3 decision 41), so a combination that is added or removed merges or splits categories: V401
//! and G401 would both show as VG401. The school year of today is numbered again, per category
//! that changed, in the order of M3 decision 68; earlier (and later) years keep their files.
//!
//! [`plan`] makes the list without writing; [`apply`] writes it only when it is still the list the
//! user confirmed. `school.json` goes first, then the exams one by one (only `volgnummer`; every
//! link to an exam is by its id). Stopped halfway, the combination holds. After a merge some numbers
//! are double: [`plan`] without a school finds those, and [`apply`] finishes the work. After a split
//! the numbers may only have gaps, as after a removed exam; those stay. No state file.

use std::collections::{BTreeMap, BTreeSet};
use std::time::SystemTime;

use serde::Serialize;
use serde_json::Value;
use time::{OffsetDateTime, UtcOffset};

use crate::error::{Error, Result};
use crate::ids::{text, text_of};
use crate::locks::exam_vak_problem;
use crate::locks::school::{Year, badge, category_key, changes, problem, renumbering, years};
use crate::migrate_13::exams::{number_order, stored_number};
use crate::paths::RelPath;
use crate::rights::{self, Role, Session};
use crate::storage::{Storage, stamp_meta};
use crate::vakken::items::exam_categorie;
use crate::vakken::model::SchoolVakken;

/// One exam or resit whose number changes, as shown before and after.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Row {
    pub id: String,
    pub titel: String,
    /// The heading of its category after the change ("Vwo & gymnasium 4 wiskunde A").
    pub kop: String,
    pub oud: String,
    pub nieuw: String,
}

/// The list to confirm (`HernummerPlan` in `ui/src/domain/vak-catalogue.ts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub schooljaar: String,
    pub toetsen: Vec<Row>,
    /// Exams of other school years that keep their number but show another badge.
    pub andere_jaren: u32,
    /// What [`apply`] gets back: it names this list and the data it was made from.
    pub controle: String,
}

/// What [`apply`] did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Outcome {
    /// `false`: the data changed since the list was made; nothing is written, `plan` is the new
    /// list.
    pub toegepast: bool,
    pub plan: Plan,
}

struct Draft {
    plan: Plan,
    writes: Vec<NewNumber>,
    /// The school with the change, and the groups of the plan's year: they give the category.
    school: SchoolVakken,
    groups: Vec<Value>,
}

/// An exam file with its new `volgnummer`.
struct NewNumber {
    rel: RelPath,
    /// As it was when the list was made.
    exam: Value,
    number: i64,
}

impl NewNumber {
    /// Writes the number, and only that, on what is there now: a colleague may just have saved the
    /// exam. `false`: it was deleted, or has another number or category than in the list; then what
    /// is there stays (review M3.3 m2).
    fn write(
        &self,
        storage: &Storage,
        draft: &Draft,
        user: Option<&str>,
        now: SystemTime,
    ) -> Result<bool> {
        let seen = |e: &Value| {
            (
                stored_number(e),
                category_key(&draft.school, e, &draft.groups),
            )
        };
        let mut same = true;
        let written = storage.update(
            &self.rel,
            || Value::Null,
            |_, on_disk| {
                same = on_disk.is_some_and(|e| seen(e) == seen(&self.exam));
                match on_disk {
                    Some(Value::Object(exam)) if same => {
                        let mut exam = exam.clone();
                        exam.insert("volgnummer".into(), self.number.into());
                        Ok(stamp_meta(exam, on_disk, user, now))
                    }
                    _ => Err(Error::NotFound {
                        path: self.rel.to_string(),
                    }),
                }
            },
        );
        match written {
            Err(_) if !same => Ok(false),
            other => other.map(|_| true),
        }
    }
}

fn bad(message: impl Into<String>) -> Error {
    Error::InvalidArgument {
        message: message.into(),
    }
}

/// The school year of `now`: it turns over on 1 August, local time of the PC (`currentSchoolYear`
/// in the UI); UTC where the offset cannot be determined.
pub(crate) fn school_year(now: SystemTime) -> String {
    let now = OffsetDateTime::from(now);
    school_year_at(
        now,
        UtcOffset::local_offset_at(now).unwrap_or(UtcOffset::UTC),
    )
}

fn school_year_at(now: OffsetDateTime, local: UtcOffset) -> String {
    let now = now.to_offset(local);
    let from = now.year() - i32::from(u8::from(now.month()) < 8);
    format!("{from}-{}", from + 1)
}

/// The list of new numbers when `school.json` becomes `school`; `None`: the school stays, and
/// the numbers that are double (an interrupted [`apply`]) are put right. Checks the rights and
/// the locks, writes nothing.
pub fn plan(
    storage: &Storage,
    session: Option<&Session>,
    school: Option<&Value>,
    now: SystemTime,
) -> Result<Plan> {
    Ok(draft(storage, session, school, now)?.plan)
}

fn draft(
    storage: &Storage,
    session: Option<&Session>,
    school: Option<&Value>,
    now: SystemTime,
) -> Result<Draft> {
    let own = match session.map(|s| &s.role) {
        Some(Role::Beheer) => None,
        Some(Role::Bestuur(sectie)) => Some(sectie.as_str()),
        _ => {
            return Err(Error::Forbidden {
                message: "Alleen de beheerder, de sectievoorzitter en de secretaris wijzigen \
                          combinaties."
                    .into(),
            });
        }
    };
    let rel = RelPath::parse("school.json")?;
    let old = SchoolVakken::read(&storage.read_json(&rel)?.unwrap_or_default());
    let current = school_year(now);
    if let Some(school) = school {
        rights::check_json_write(storage, session, &rel, Some(school))?;
        // A name or a role moves no exam: an unreadable file elsewhere must not stop it (review
        // M3.3 M2).
        let new = SchoolVakken::read(school);
        if !changes(&old, &new) {
            let plan = Plan {
                andere_jaren: 0,
                schooljaar: current,
                toetsen: Vec::new(),
                controle: String::new(),
            };
            return sealed(plan, Vec::new(), new, Vec::new());
        }
    }
    let years = years(storage)?;
    let new = match school {
        Some(school) => {
            let new = SchoolVakken::read(school);
            if let Some(message) = problem(storage, &old, &new, &years, &current)? {
                return Err(Error::EditLocked {
                    path: rel.to_string(),
                    message,
                });
            }
            new
        }
        None => old.clone(),
    };
    let mut plan = Plan {
        andere_jaren: years
            .iter()
            .filter(|y| y.name != current)
            .map(|y| shown_differently(&old, &new, y))
            .sum(),
        schooljaar: current,
        toetsen: Vec::new(),
        controle: String::new(),
    };
    let mut writes = Vec::new();
    let mut groups = Vec::new();
    if let Some(year) = years.iter().find(|y| y.name == plan.schooljaar) {
        groups.clone_from(&year.groups);
        for (exam, number) in numbers(&old, &new, year, school.is_none(), own) {
            let before = badge(&old, exam, &year.groups, stored_number(exam));
            let after = badge(&new, exam, &year.groups, Some(number));
            if before != after {
                let (sectie, categorie, _) = exam_categorie(&new, exam, &year.groups);
                plan.toetsen.push(Row {
                    id: text(exam, "id"),
                    titel: text(exam, "title"),
                    kop: categorie.heading(&new, &sectie),
                    oud: before,
                    nieuw: after,
                });
            }
            if stored_number(exam) == Some(number) {
                continue;
            }
            // The write would be refused: then nothing starts.
            if let Some(problem) = exam_vak_problem(&new, exam) {
                return Err(bad(format!(
                    "Toets \"{}\" kan geen nieuw nummer krijgen: {problem}. Pas eerst de toets \
                     aan.",
                    text(exam, "title")
                )));
            }
            let id = text(exam, "id");
            writes.push(NewNumber {
                rel: RelPath::parse(&format!("{}/exams/{id}.json", year.name))?,
                exam: exam.clone(),
                number,
            });
        }
    }
    sealed(plan, writes, new, groups)
}

/// The draft with the `controle` of its list.
fn sealed(
    mut plan: Plan,
    writes: Vec<NewNumber>,
    school: SchoolVakken,
    groups: Vec<Value>,
) -> Result<Draft> {
    let seen: Vec<_> = writes
        .iter()
        .map(|w| (w.rel.as_str(), stored_number(&w.exam), w.number))
        .collect();
    let bytes = serde_json::to_vec(&(&plan, seen)).map_err(|e| bad(e.to_string()))?;
    plan.controle = crate::storage::hash_hex(&bytes);
    Ok(Draft {
        plan,
        writes,
        school,
        groups,
    })
}

/// The originals of a year that show another badge with `new`.
fn shown_differently(old: &SchoolVakken, new: &SchoolVakken, year: &Year) -> u32 {
    year.exams
        .iter()
        .filter(|e| text_of(e, "parent_id").is_none())
        .filter(|e| {
            let shown = |school| badge(school, e, &year.groups, stored_number(e));
            shown(old) != shown(new)
        })
        .count() as u32
}

/// An original with its resits, which share its number.
struct Family<'a> {
    original: &'a Value,
    resits: Vec<&'a Value>,
}

fn families(year: &Year) -> Vec<Family<'_>> {
    let ids: BTreeMap<&str, &Value> = year
        .exams
        .iter()
        .filter_map(|e| Some((text_of(e, "id")?, e)))
        .collect();
    // An orphaned resit counts for itself, as in the migration.
    let root = |e: &Value| {
        let mut at = text_of(e, "id").unwrap_or_default().to_owned();
        for _ in 0..100 {
            match ids.get(at.as_str()).and_then(|e| text_of(e, "parent_id")) {
                Some(p) if ids.contains_key(p) => at = p.to_owned(),
                _ => break,
            }
        }
        at
    };
    let mut resits: BTreeMap<String, Vec<&Value>> = BTreeMap::new();
    let mut originals = Vec::new();
    for (id, exam) in &ids {
        let root = root(exam);
        if root == *id {
            originals.push(*exam);
        } else {
            resits.entry(root).or_default().push(exam);
        }
    }
    originals
        .into_iter()
        .map(|original| {
            let id = text_of(original, "id").unwrap_or_default();
            let mut resits = resits.remove(id).unwrap_or_default();
            resits.sort_by_key(|v| (v.get("attempt").and_then(Value::as_i64), text(v, "id")));
            Family { original, resits }
        })
        .collect()
}

/// Every exam of the categories to number again, with its number: those an exam leaves or joins,
/// or (`repair`) those with a double number. `own`: only that sectie's.
fn numbers<'a>(
    old: &SchoolVakken,
    new: &SchoolVakken,
    year: &'a Year,
    repair: bool,
    own: Option<&str>,
) -> Vec<(&'a Value, i64)> {
    let mut categories: BTreeMap<(String, String), Vec<Family>> = BTreeMap::new();
    let mut again: BTreeSet<(String, String)> = BTreeSet::new();
    for family in families(year) {
        let key = category_key(new, family.original, &year.groups);
        if own.is_some_and(|s| s != key.0) {
            continue;
        }
        let number = stored_number(family.original);
        let list = categories.entry(key.clone()).or_default();
        let redo = if repair {
            number.is_some()
                && (list.iter().any(|f| stored_number(f.original) == number)
                    || family.resits.iter().any(|r| stored_number(r) != number))
        } else {
            category_key(old, family.original, &year.groups) != key
        };
        list.push(family);
        if redo {
            again.insert(key);
        }
    }
    let mut out = Vec::new();
    for (key, mut list) in categories {
        // Without a jaarlaag there is no number to give.
        let jaarlaag = key.1.split('|').next().and_then(|j| j.parse::<i64>().ok());
        let Some(jaarlaag) = jaarlaag.filter(|_| again.contains(&key)) else {
            // Only the letters may change (a badge letter, a second vak).
            if !repair {
                for f in list {
                    for e in std::iter::once(f.original).chain(f.resits) {
                        out.extend(stored_number(e).map(|n| (e, n)));
                    }
                }
            }
            continue;
        };
        list.sort_by_cached_key(|f| number_order(f.original));
        for (f, n) in list.into_iter().zip(1..) {
            for e in std::iter::once(f.original).chain(f.resits) {
                out.push((e, jaarlaag * 100 + n));
            }
        }
    }
    out
}

/// Writes `school` (with the `_meta.rev` it was made from) and the new numbers, if `controle` is
/// still that of the list; else nothing, and the new list comes back.
pub fn apply(
    storage: &Storage,
    session: Option<&Session>,
    school: Option<&Value>,
    controle: &str,
    now: SystemTime,
) -> Result<Outcome> {
    apply_first(storage, session, school, controle, now, usize::MAX)
}

/// [`apply`] that stops after `limit` exams, as a crash would (the tests).
fn apply_first(
    storage: &Storage,
    session: Option<&Session>,
    school: Option<&Value>,
    controle: &str,
    now: SystemTime,
    limit: usize,
) -> Result<Outcome> {
    let list = draft(storage, session, school, now)?;
    if list.plan.controle != controle {
        return Ok(Outcome {
            toegepast: false,
            plan: list.plan,
        });
    }
    let numbered = |exam: &Value, number: i64| {
        let mut exam = exam.clone();
        exam["volgnummer"] = number.into();
        exam
    };
    for w in &list.writes {
        rights::check_json_write(storage, session, &w.rel, Some(&numbered(&w.exam, w.number)))?;
    }
    let user = session.map(|s| s.user_id.as_str());
    if let Some(school) = school {
        let base_rev = school.pointer("/_meta/rev").and_then(Value::as_i64);
        let rel = RelPath::parse("school.json")?;
        renumbering(|| storage.save_entity(&rel, school, base_rev, false, user, now))?;
    }
    let (mut failed, mut skipped) = (0, 0);
    for w in list.writes.iter().take(limit) {
        match w.write(storage, &list, user, now) {
            Ok(true) => {}
            Ok(false) => skipped += 1,
            Err(e) => {
                tracing::warn!("renumber {}: {e}", storage.log_path(w.rel.as_str()));
                failed += 1;
            }
        }
    }
    if failed + skipped > 0 {
        // When it cannot be told, the page of the button says what is wrong.
        let double =
            draft(storage, session, None, now).map_or(true, |d| !d.plan.toetsen.is_empty());
        if let Some(message) = unfinished(failed, list.writes.len(), double) {
            return Err(bad(message));
        }
    }
    Ok(Outcome {
        toegepast: true,
        plan: list.plan,
    })
}

/// What to tell when `failed` of `all` exams kept their number, or others changed meanwhile;
/// `double`: there are double numbers now, which "Nummers herstellen" puts right.
fn unfinished(failed: usize, all: usize, double: bool) -> Option<String> {
    let what = match (failed, double) {
        (0, false) => return None,
        (0, true) => "intussen zijn toetsen gewijzigd en staan er nummers dubbel".to_owned(),
        _ => format!("{failed} van de {all} toetsen hebben nog hun oude nummer"),
    };
    let next = if double {
        "Kies \"Nummers herstellen\" bij Combinatievakken / -groepen om het af te maken."
    } else {
        "Er staat geen nummer dubbel: je hoeft niets te herstellen."
    };
    Some(format!("De wijziging is opgeslagen, maar {what}. {next}"))
}

#[cfg(test)]
mod tests;

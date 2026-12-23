// SPDX-License-Identifier: AGPL-3.0-or-later

//! The plan of the migration to 1.3 (M3 decisions 36, 37, 41, 43, 47, 57-59, 62, 63, 68, 69):
//! [`Folder::read`] reads a 1.2 folder, [`plan`] works out, without I/O, what every file becomes.
//! Planning writes nothing: `maatwerk-cli migrate --dry-run` prints the plan, [`run()`] carries it out.
//!
//! Which groups take an exam (M3 decision 47) is read from the data. The rule of 1.2 (one shared
//! schoolsoort) also gives a havo exam to the havo/vwo class next to it, so: the groups of the
//! exam's own category, else the ones that match by the old rule. A group outside the category of
//! which at least half of the students have a score did take it, and is then an error (M3 decision
//! 62); fewer scores are a notice.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ids::{text, text_list};
use crate::vakken::model::{SCHOOLSOORTEN, SchoolVakken, has_vakken, problems};

mod derive;
pub(crate) mod exams;
mod old;
mod read;
mod run;
pub use derive::{Basis, Pair};
use derive::{WIS_OB, WIS_VMBO, vak_code};
use exams::plan_exams;
pub use read::{Folder, Year};
use read::{onderbouw, read_exams, read_group};
pub(crate) use run::convert;
pub use run::{MIN_APP_VERSION, Outcome, Progress, Report, Step, begun, finished, needed, run};

/// `school.json` of a new folder: the four secties of 1.2 with their vakken, on havo, vwo and
/// gymnasium (M3 decision 83), and [`MIN_APP_VERSION`].
pub(crate) fn new_school() -> serde_json::Map<String, Value> {
    let soorten = serde_json::json!({ "schoolsoort": ["Havo", "Vwo", "Gymnasium"] });
    let mut min = serde_json::Map::new();
    min.insert(
        crate::app_version::MIN_APP_VERSION_FIELD.into(),
        MIN_APP_VERSION.into(),
    );
    match derive::school_json(&Value::Object(min), &derive::school(&soorten, &[], &[])) {
        Value::Object(school) => school,
        _ => unreachable!(),
    }
}

/// What a group becomes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GroupPlan {
    pub year: String,
    pub id: String,
    pub name: String,
    pub sectie: String,
    /// `None`: cannot be derived (M3 decision 63).
    pub vak: Option<String>,
}

/// What an exam becomes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExamPlan {
    pub year: String,
    pub id: String,
    pub title: String,
    pub sectie: String,
    pub vakken: Vec<String>,
    /// Group ids.
    pub groepen: Vec<String>,
    pub volgnummer: Option<i64>,
    /// The heading of its category; empty when it has an error.
    pub heading: String,
    /// The number as 1.2 shows it, and as 1.3 does.
    pub before: String,
    pub after: String,
}

/// The vakcodes an observatie or opdracht gets.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ItemPlan {
    pub id: String,
    pub vakken: Vec<String>,
}

/// Everything the migration will write.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub school: SchoolVakken,
    pub groups: Vec<GroupPlan>,
    /// Per year, sectie and category, in the order of the new numbers.
    pub exams: Vec<ExamPlan>,
    pub observaties: Vec<ItemPlan>,
    pub opdrachten: Vec<ItemPlan>,
    /// `templates/rtti/` file names, old and new; an old one can have several new ones.
    pub rtti: Vec<(String, String)>,
    /// The pairs that were weighed for the combinations.
    #[serde(skip)]
    pub pairs: Vec<Pair>,
    /// To look at; the migration goes on. Dutch sentences for a teacher: the app shows them (M3
    /// decision 87).
    pub notices: Vec<String>,
    /// The migration does not start with one of these.
    pub errors: Vec<String>,
}

/// A group, with what the plan needs of it.
#[derive(Debug, Clone)]
struct Group {
    id: String,
    name: String,
    sectie: String,
    jaarlaag: String,
    schoolsoorten: Vec<String>,
    vak: Option<String>,
    students: BTreeSet<String>,
}

/// An original exam (or a resit whose original is gone), with what the plan needs of it.
#[derive(Debug, Clone)]
struct Exam {
    year: usize,
    /// Index in [`Year::exams`].
    index: usize,
    id: String,
    sectie: String,
    jaarlaag: String,
    schoolsoorten: Vec<String>,
    vakken: Vec<String>,
    /// Indexes of the groups that match by the rule of 1.2.
    matching: Vec<usize>,
    /// Those of which at least half of the students have a score.
    takers: Vec<usize>,
    /// Those without any score: they may still take it.
    unscored: Vec<usize>,
    /// The students with a score for the exam or one of its resits.
    scored: BTreeSet<String>,
}

impl Exam {
    /// The groups that speak for how this exam is shared: the takers, and those without any score
    /// yet unless a group has exactly the exam's schoolsoorten (then it is that group's exam).
    fn witnesses(&self, groups: &[Group]) -> Vec<usize> {
        let own = sorted(&self.schoolsoorten);
        let mut out = self.takers.clone();
        if !self
            .matching
            .iter()
            .any(|&g| sorted(&groups[g].schoolsoorten) == own)
        {
            out.extend(&self.unscored);
        }
        out
    }
}

fn sorted(list: &[String]) -> BTreeSet<&str> {
    list.iter().map(String::as_str).collect()
}

/// Works out the whole migration. Pure: the same folder gives the same plan.
pub fn plan(folder: &Folder) -> Plan {
    let mut plan = Plan::default();
    if has_vakken(&folder.school) {
        plan.errors
            .push("Deze gegevensmap is al bijgewerkt naar 1.3 (school.json heeft vakken).".into());
        return plan;
    }
    for path in &folder.unreadable {
        plan.errors.push(format!("Niet leesbaar: {path}"));
    }
    let mut groups: Vec<Vec<Group>> = Vec::new();
    let mut exams: Vec<Vec<Exam>> = Vec::new();
    for (y, year) in folder.years.iter().enumerate() {
        let list: Vec<Group> = year
            .groups
            .iter()
            .filter_map(|v| read_group(&year.name, v, &mut plan))
            .collect();
        exams.push(read_exams(folder, y, &list, &mut plan));
        groups.push(list);
    }

    plan.school = derive::school(&folder.school, &groups, &exams);
    plan.pairs = derive::combinations(&mut plan.school, &groups, &exams);
    let written = derive::school_json(&folder.school, &plan.school);
    plan.errors.extend(problems(&written));
    for (y, year) in folder.years.iter().enumerate() {
        plan_misfits(&mut plan, year, &groups[y], &exams[y]);
    }

    for (year, list) in folder.years.iter().zip(&groups) {
        plan_groups(&mut plan, &year.name, list);
    }
    for (y, year) in folder.years.iter().enumerate() {
        plan_exams(&mut plan, year, &groups[y], &exams[y]);
    }
    plan.observaties = plan_items(&mut plan, &folder.observaties, "subjects", "Observatie");
    plan.opdrachten = plan_items(&mut plan, &folder.opdrachten, "vakken", "Opdracht");
    plan_rtti(&mut plan, &folder.rtti);
    plan
}

/// M3 decision 69. `wi_<jaar>` is the onderbouw's; in the bovenbouw 1.2 reads it for every
/// wiskunde vak without a file of its own, so each of those gets a copy.
fn plan_rtti(plan: &mut Plan, names: &[String]) {
    let split = |name: &str| -> Option<(String, String)> {
        let (key, jaar) = name.strip_suffix(".json")?.rsplit_once('_')?;
        Some((key.to_owned(), jaar.to_owned()))
    };
    for name in names {
        let new: Vec<String> = match split(name) {
            Some((key, jaar)) if key == "wi" && onderbouw(&jaar) => {
                vec![format!("{WIS_OB}_{jaar}.json")]
            }
            Some((key, jaar)) if key == "wi" => [WIS_VMBO, "wisa", "wisb", "wisc", "wisd"]
                .into_iter()
                .filter(|old| !names.contains(&format!("{old}_{jaar}.json")))
                .filter_map(vak_code)
                .filter(|code| plan.school.vakken.contains_key(*code))
                .map(|code| format!("{code}_{jaar}.json"))
                .collect(),
            Some((key, jaar)) => vak_code(&key)
                .map(|code| format!("{code}_{jaar}.json"))
                .into_iter()
                .collect(),
            None => vec![],
        };
        if new.is_empty() {
            plan.notices.push(format!(
                "Het bestand templates/rtti/{name} met RTTI-uitleg hoort bij geen vak van de \
                 school. Het blijft staan, maar Maatwerk gebruikt het niet."
            ));
        }
        plan.rtti.extend(new.into_iter().map(|n| (name.clone(), n)));
    }
}

/// The groups and exams whose vak does not exist on their schoolsoort or in their jaarlaag
/// (`derive::school` leaves those out of the vak), each by name.
fn plan_misfits(plan: &mut Plan, year: &Year, groups: &[Group], exams: &[Exam]) {
    let mut out = Vec::new();
    let mut check = |what: String, vak: &str, jaarlaag: &str, soorten: &[String]| {
        let naam = derive::vak_naam(vak);
        let wrong: Vec<&str> = soorten
            .iter()
            .map(String::as_str)
            .filter(|s| SCHOOLSOORTEN.contains(s) && !derive::offered(vak, s))
            .collect();
        if !wrong.is_empty() {
            let wrong = wrong.join(", ");
            out.push(format!(
                "{}: {what}: {naam} bestaat niet op {wrong}",
                year.name
            ));
        } else if let Some(v) = plan.school.vakken.get(vak)
            && matches!(jaarlaag, "1" | "2" | "3" | "4" | "5" | "6")
            && !v.jaarlagen.iter().any(|j| j == jaarlaag)
        {
            let soorten = v.schoolsoorten.join(", ");
            out.push(format!(
                "{}: {what}: {naam} in jaarlaag {jaarlaag} bestaat niet op {soorten}",
                year.name
            ));
        }
    };
    for g in groups {
        if let Some(vak) = &g.vak {
            let what = format!("groep {}", g.name);
            check(what, vak, &g.jaarlaag, &g.schoolsoorten);
        }
    }
    for e in exams {
        let what = format!("toets \"{}\"", text(&year.exams[e.index], "title"));
        for vak in &e.vakken {
            // With several vakken the groups say which schoolsoorten go with which vak, unless
            // the school does not have the vak at all.
            let single = e.vakken.len() == 1 || !plan.school.vakken.contains_key(vak);
            let soorten: &[String] = if single { &e.schoolsoorten } else { &[] };
            check(what.clone(), vak, &e.jaarlaag, soorten);
        }
    }
    plan.errors.extend(out);
}

fn plan_groups(plan: &mut Plan, year: &str, groups: &[Group]) {
    for g in groups {
        if g.jaarlaag.is_empty() || g.schoolsoorten.is_empty() {
            plan.notices.push(format!(
                "{year}: groep {} heeft geen jaarlaag of geen schoolsoort. Daardoor horen er \
                 misschien geen toetsen bij deze groep.",
                g.name
            ));
        }
        plan.groups.push(GroupPlan {
            year: year.to_owned(),
            id: g.id.clone(),
            name: g.name.clone(),
            sectie: g.sectie.clone(),
            vak: g.vak.clone(),
        });
    }
}

/// Observaties and opdrachten: every old vak key to its vakcode (M3 decision 59). The sectie that
/// owns an item follows from its vakken, so one that would lose its last vak gets all of its sectie.
fn plan_items(plan: &mut Plan, items: &[Value], field: &str, what: &str) -> Vec<ItemPlan> {
    let mut out = Vec::new();
    for v in items {
        let naam = text(v, "naam");
        let mut vakken: Vec<String> = Vec::new();
        let mut gone: Option<&str> = None;
        for old in text_list(v.get(field)) {
            let key = old.to_lowercase();
            let codes: Vec<String> = if key == "wi" {
                plan.school
                    .secties
                    .get("wi")
                    .map(|s| s.vakken.clone())
                    .unwrap_or_default()
            } else {
                vak_code(&key).into_iter().map(str::to_owned).collect()
            };
            if codes.is_empty() {
                plan.errors.push(format!(
                    "{what} \"{naam}\" heeft een onbekend vak ({old:?})"
                ));
            }
            for code in codes {
                if !plan.school.vakken.contains_key(&code) {
                    gone = gone.or(derive::sectie_of(&code));
                    plan.notices.push(format!(
                        "{what} \"{naam}\" hoorde bij {}. De school heeft dat vak niet, dus het \
                         is daar weggehaald.",
                        derive::vak_naam(&code)
                    ));
                } else if !vakken.contains(&code) {
                    vakken.push(code);
                }
            }
        }
        if let Some(sectie) = gone.filter(|_| vakken.is_empty())
            && let Some(s) = plan.school.secties.get(sectie)
        {
            vakken.clone_from(&s.vakken);
            plan.notices.push(format!(
                "{what} \"{naam}\" hoorde alleen bij vakken die de school niet heeft, en hoort nu \
                 bij alle vakken van {}.",
                s.naam.to_lowercase()
            ));
        }
        out.push(ItemPlan {
            id: text(v, "id"),
            vakken,
        });
    }
    out
}

#[cfg(test)]
mod tests;

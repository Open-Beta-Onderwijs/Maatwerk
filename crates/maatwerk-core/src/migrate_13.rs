// SPDX-License-Identifier: AGPL-3.0-or-later

//! The plan of the migration to 1.3 (M3 decisions 36, 37, 41, 43, 47, 57-59, 62, 63, 68, 69):
//! [`Folder::read`] reads a 1.2 folder, [`plan`] works out, without I/O, what every file becomes.
//! Nothing is written here: `maatwerk-cli migrate --dry-run` prints the plan, M3.2 carries it out.
//!
//! Which groups take an exam (M3 decision 47) is read from the data. The rule of 1.2 (one shared
//! schoolsoort) also gives a havo exam to the havo/vwo class next to it, so: the groups of the
//! exam's own category, else the ones that match by the old rule. A group outside the category of
//! which at least half of the students have a score did take it, and is then an error (M3 decision
//! 62); fewer scores are a notice.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::categories::{Categorie, Item, categorie};
use crate::error::Result;
use crate::ids::{text, text_list, text_of, text_or_number};
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::model::{DEFAULT_SECTIES, SCHOOLSOORTEN, SchoolVakken, has_vakken, problems};

mod derive;
pub use derive::{Basis, Pair};
use derive::{WIS_OB, WIS_VMBO, vak_code};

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

/// What a group becomes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GroupPlan {
    pub year: String,
    pub id: String,
    pub name: String,
    pub sectie: String,
    /// `None`: cannot be derived (M3 decision 63).
    pub vak: Option<String>,
}

/// What an exam becomes.
#[derive(Debug, Clone, PartialEq, Eq)]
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
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ItemPlan {
    pub id: String,
    pub vakken: Vec<String>,
}

/// Everything the migration will write.
#[derive(Debug, Clone, Default)]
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
    pub pairs: Vec<Pair>,
    /// To look at; the migration goes on.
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

fn jaarlaag(v: &Value) -> String {
    v.get("jaarlaag")
        .and_then(text_or_number)
        .unwrap_or_default()
        .trim()
        .to_owned()
}

fn onderbouw(jaarlaag: &str) -> bool {
    matches!(jaarlaag, "1" | "2" | "3")
}

/// Wiskunde in jaarlaag 4 of only the vmbo: [`WIS_VMBO`], whatever letter 1.2 has (M3 decision 82).
fn vmbo_wiskunde(sectie: &str, jaarlaag: &str, soorten: &[String]) -> bool {
    sectie == "wi"
        && jaarlaag == "4"
        && !soorten.is_empty()
        && soorten.iter().all(|s| s.starts_with("Vmbo-"))
}

fn read_group(year: &str, v: &Value, plan: &mut Plan) -> Option<Group> {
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
fn root<'a>(parents: &BTreeMap<&'a str, Option<&'a str>>, id: &'a str) -> &'a str {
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
fn read_exams(folder: &Folder, y: usize, groups: &[Group], plan: &mut Plan) -> Vec<Exam> {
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

fn parents(year: &Year) -> BTreeMap<&str, Option<&str>> {
    year.exams
        .iter()
        .filter_map(|e| Some((text_of(e, "id")?, text_of(e, "parent_id"))))
        .collect()
}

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
                "templates/rtti/{name}: geen vak dat dit bestand gebruikt, blijft staan"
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
                "{year}: groep {} heeft geen jaarlaag of geen schoolsoort",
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

fn stored_number(v: &Value) -> Option<i64> {
    let n = v.get("volgnummer")?;
    n.as_i64().or_else(|| n.as_str()?.trim().parse().ok())
}

fn plan_exams(plan: &mut Plan, year: &Year, groups: &[Group], exams: &[Exam]) {
    struct Settled<'a> {
        exam: &'a Exam,
        groepen: Vec<usize>,
        category: Option<Categorie>,
    }
    let mut settled: Vec<Settled> = Vec::new();
    for exam in exams {
        let title = text(&year.exams[exam.index], "title");
        let code = crate::berichten::attempt_code(&year.exams[exam.index]);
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
                "{}: toets {code} \"{title}\" past bij geen enkele groep",
                year.name
            ));
        }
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
            let toets = format!("{}: toets {code} \"{title}\"", year.name);
            if n > 0 {
                plan.notices.push(format!(
                    "{toets} krijgt groep {name} niet, maar {n} van de {} leerlingen hebben er een \
                     score voor",
                    students.len()
                ));
            } else if !fits && exam.unscored.contains(&g) {
                plan.notices.push(format!(
                    "{toets} krijgt groep {name} niet: die heeft er geen scores voor en de \
                     schoolsoorten zijn niet gecombineerd"
                ));
            }
        }
        settled.push(Settled {
            exam,
            groepen,
            category: category.ok(),
        });
    }

    // M3 decision 68: periode, the old number, when it was made; the id settles a tie.
    settled.sort_by_cached_key(|s| {
        let v = &year.exams[s.exam.index];
        let made = v
            .pointer("/_meta/createdAt")
            .and_then(Value::as_str)
            .unwrap_or_default();
        (
            periode(v),
            stored_number(v).unwrap_or(i64::MAX),
            made.to_owned(),
            s.exam.id.clone(),
        )
    });
    let school = plan.school.clone();
    settled.sort_by(|a, b| {
        let sectie = |s: &Settled| DEFAULT_SECTIES.iter().position(|x| *x == s.exam.sectie);
        sectie(a)
            .cmp(&sectie(b))
            .then_with(|| match (&a.category, &b.category) {
                (Some(x), Some(y)) => x.compare(y, &school, &a.exam.sectie),
                (x, y) => x.is_none().cmp(&y.is_none()),
            })
    });

    let parents = parents(year);
    let mut counts: BTreeMap<(String, String), i64> = BTreeMap::new();
    for s in &settled {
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
            let before = crate::berichten::attempt_code(v);
            let after = match (&s.category, number) {
                (Some(c), Some(n)) => c.badge(
                    &school,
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
                    .map(|c| c.heading(&school, &s.exam.sectie))
                    .unwrap_or_default(),
                before,
                after,
            });
        }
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
                        "{what} \"{naam}\": {old} vervalt, de school heeft dat vak niet"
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
                "{what} \"{naam}\" houdt geen vak over en krijgt alle vakken van {}",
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

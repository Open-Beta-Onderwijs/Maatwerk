// SPDX-License-Identifier: AGPL-3.0-or-later

//! The locks on the vakken and secties of `school.json` (step M3.3, `edit-locks.md` "Vakken and
//! secties"): a vak in use stays in its sectie (M3 decision 70), a sectie goes only when nothing
//! hangs on it, and a combination that an exam's groups share stays (M3 decision 62). A change
//! that moves an exam to another category would leave its number behind, so it is written only by
//! [`crate::renumber`], which shows the new numbers first (M3 decision 90).
//!
//! One pass over every year's groups and exams, the observaties, opdrachten, rubrics and users;
//! it fails closed on a file that cannot be read. The same pass gives the admin's screens their
//! counts ([`school_usage`]).

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use serde_json::Value;

use super::{groups_of, refuse, unreadable};
use crate::Result;
use crate::eindtermen::bestand::LEERLIJN_DIR;
use crate::eindtermen::gebruik::per_vak;
use crate::ids::{text, text_list, text_or_number};
use crate::migrate_13::exams::stored_number;
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::items::{exam_categorie, exam_groups, exam_vakken, group_vak};
use crate::vakken::model::{OWN_PREFIX, SchoolVakken, has_vakken, periodes};

/// How many items name a vak, over every year.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct VakUse {
    pub groepen: u32,
    pub toetsen: u32,
    pub observaties: u32,
    pub opdrachten: u32,
    /// The jaarlagen an own vak has uitleg or leeradvies for, in any taxonomie (M3 decision 96). It keeps the
    /// vak and its code, not its sectie, so it is no "use".
    pub uitleg: Vec<String>,
    /// Its onderwerpen and own domeinen, archived ones too, and the hoofdstukken of its leerlijnen.
    /// They hang on the vak: it can go to another sectie, not away or to another code (M5
    /// decision 113).
    pub onderwerpen: u32,
    pub hoofdstukken: u32,
}

impl VakUse {
    fn is_used(&self) -> bool {
        self.groepen + self.toetsen + self.observaties + self.opdrachten > 0
    }

    /// "9 groepen, 1 toets".
    fn describe(&self) -> String {
        [
            (self.groepen, "groep", "groepen"),
            (self.toetsen, "toets", "toetsen"),
            (self.observaties, "observatie", "observaties"),
            (self.opdrachten, "opdracht", "opdrachten"),
        ]
        .into_iter()
        .filter(|(n, _, _)| *n > 0)
        .map(|(n, one, many)| format!("{n} {}", if n == 1 { one } else { many }))
        .collect::<Vec<_>>()
        .join(", ")
    }
}

/// What hangs on a sectie itself, besides its vakken.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct SectieUse {
    /// The users who log in for it, deactivated ones too.
    pub gebruikers: u32,
    /// Score files, of any year.
    pub scores: u32,
    /// Groups, exams and rubrics of the sectie.
    pub items: u32,
}

/// What sits in one periode. The toetsen and PO's of this school year and later hold it (M5
/// decision 134); those of earlier years and the hoofdstukken do not.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct PeriodeUse {
    pub toetsen: u32,
    pub po: u32,
    /// Toetsen and PO's of earlier school years.
    pub eerder: u32,
    /// Each at its last periode.
    pub hoofdstukken: u32,
}

impl PeriodeUse {
    /// "2 toetsen en 1 PO".
    fn describe(&self) -> String {
        [(self.toetsen, "toets", "toetsen"), (self.po, "PO", "PO's")]
            .into_iter()
            .filter(|(n, _, _)| *n > 0)
            .map(|(n, one, many)| format!("{n} {}", if n == 1 { one } else { many }))
            .collect::<Vec<_>>()
            .join(" en ")
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct SchoolUsage {
    pub vakken: BTreeMap<String, VakUse>,
    pub secties: BTreeMap<String, SectieUse>,
    /// What holds each periode, and what stays in it, still visible, when the number of periodes
    /// is lowered (M5 decisions 49 and 134).
    pub periodes: BTreeMap<u8, PeriodeUse>,
}

pub(crate) struct Year {
    pub(crate) name: String,
    pub(crate) groups: Vec<Value>,
    pub(crate) exams: Vec<Value>,
}

/// The `.json` files directly in `dir`; fails closed.
fn all_json(storage: &Storage, dir: &str) -> Result<Vec<Value>> {
    let dir = RelPath::parse(dir)?;
    let mut out = Vec::new();
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        if name.ends_with(".json") {
            out.extend(json(storage, &dir.join(&name)?)?);
        }
    }
    Ok(out)
}

fn json(storage: &Storage, rel: &RelPath) -> Result<Option<Value>> {
    storage
        .read_json(rel)
        .map_err(|e| unreadable(rel.as_str(), &e))
}

pub(crate) fn years(storage: &Storage) -> Result<Vec<Year>> {
    storage
        .try_list_years()
        .map_err(|e| unreadable("de gedeelde map", &e))?
        .into_iter()
        .map(|name| {
            Ok(Year {
                groups: groups_of(storage, &name)?,
                exams: all_json(storage, &format!("{name}/exams"))?,
                name,
            })
        })
        .collect()
}

fn opdrachten(storage: &Storage) -> Result<Vec<Value>> {
    let dir = RelPath::parse("opdrachten")?;
    let mut out = Vec::new();
    for id in storage
        .list_dir(&dir, true)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        // As the folder reads: a folder that is no opdracht's does not count.
        if let Ok(folder) = crate::opdracht_images::folder(&id) {
            out.extend(json(storage, &folder.join("opdracht.json")?)?);
        }
    }
    Ok(out)
}

/// What uses the vakken and secties of the school (admin only: the command checks it).
pub fn school_usage(storage: &Storage) -> Result<SchoolUsage> {
    usage(storage, &years(storage)?, &this_year())
}

fn this_year() -> String {
    crate::renumber::school_year(std::time::SystemTime::now())
}

/// The periode of an exam or PO, a number or a text in the file.
fn exam_periode(exam: &Value) -> Option<u8> {
    exam.get("periode")
        .and_then(text_or_number)
        .and_then(|p| p.trim().parse().ok())
}

fn count_periode(out: &mut BTreeMap<u8, PeriodeUse>, exam: &Value, earlier: bool) {
    let Some(p) = exam_periode(exam) else { return };
    let used = out.entry(p).or_default();
    match (earlier, text(exam, "kind") == "po") {
        (true, _) => used.eerder += 1,
        (false, true) => used.po += 1,
        (false, false) => used.toetsen += 1,
    }
}

/// `current`: the school year of today.
fn usage(storage: &Storage, years: &[Year], current: &str) -> Result<SchoolUsage> {
    let mut out = SchoolUsage::default();
    let once = |list: Vec<String>| list.into_iter().collect::<BTreeSet<_>>();
    for year in years {
        for g in &year.groups {
            if let Some(vak) = group_vak(g) {
                out.vakken.entry(vak).or_default().groepen += 1;
            }
        }
        for e in &year.exams {
            for vak in once(exam_vakken(e)) {
                out.vakken.entry(vak).or_default().toetsen += 1;
            }
            count_periode(&mut out.periodes, e, year.name.as_str() < current);
        }
        for item in year.groups.iter().chain(&year.exams) {
            sectie_use(&mut out, &text(item, "subject")).items += 1;
        }
        let scores = RelPath::parse(&format!("{}/scores", year.name))?;
        for sectie in storage
            .list_dir(&scores, true)
            .map_err(|e| unreadable(scores.as_str(), &e))?
        {
            // `ensure_year` makes the folder of every sectie: only its files count.
            let dir = scores.join(&sectie)?;
            let files = storage
                .list_dir(&dir, false)
                .map_err(|e| unreadable(dir.as_str(), &e))?;
            sectie_use(&mut out, &sectie).scores += files.len() as u32;
        }
    }
    for o in all_json(storage, "observaties")? {
        for vak in once(text_list(o.get("subjects"))) {
            out.vakken.entry(vak).or_default().observaties += 1;
        }
    }
    for o in opdrachten(storage)? {
        for vak in once(text_list(o.get("vakken"))) {
            out.vakken.entry(vak).or_default().opdrachten += 1;
        }
    }
    for (vak, jaarlaag) in uitleg(storage)? {
        out.vakken.entry(vak).or_default().uitleg.push(jaarlaag);
    }
    for (vak, (onderwerpen, hoofdstukken)) in per_vak(storage)? {
        let used = out.vakken.entry(vak).or_default();
        (used.onderwerpen, used.hoofdstukken) = (onderwerpen, hoofdstukken);
    }
    for leerlijn in all_json(storage, LEERLIJN_DIR)? {
        let hoofdstukken = leerlijn.get("hoofdstukken").and_then(Value::as_array);
        for h in hoofdstukken.into_iter().flatten() {
            let periodes = h.get("periodes").and_then(Value::as_array);
            let last = periodes
                .into_iter()
                .flatten()
                .filter_map(Value::as_u64)
                .max();
            if let Some(p) = last.and_then(|p| u8::try_from(p).ok()) {
                out.periodes.entry(p).or_default().hoofdstukken += 1;
            }
        }
    }
    for r in all_json(storage, crate::rubrics::RUBRICS_DIR)? {
        sectie_use(&mut out, &text(&r, "subject")).items += 1;
    }
    for u in all_json(storage, "gebruikers")? {
        for sectie in once(text_list(u.get("vakken"))) {
            sectie_use(&mut out, &sectie).gebruikers += 1;
        }
    }
    out.secties.remove("");
    Ok(out)
}

/// The own vakken with an uitleg in any taxonomie and the jaarlaag of each, sorted. Instellingen
/// writes a file for every jaarlaag it saves: only one with a text counts, so emptying the fields
/// releases the vak.
fn uitleg(storage: &Storage) -> Result<Vec<(String, String)>> {
    let mut out = Vec::new();
    for taxonomie in crate::beoordeling::UITLEG_DIRS {
        uitleg_in(storage, taxonomie, &mut out)?;
    }
    out.sort();
    out.dedup();
    Ok(out)
}

fn uitleg_in(storage: &Storage, taxonomie: &str, out: &mut Vec<(String, String)>) -> Result<()> {
    let dir = RelPath::parse(&format!("templates/{taxonomie}"))?;
    for name in storage
        .list_dir(&dir, false)
        .map_err(|e| unreadable(dir.as_str(), &e))?
    {
        let key = name.strip_suffix(".json").and_then(|n| n.rsplit_once('_'));
        let Some((vak, jaarlaag)) = key.filter(|(v, _)| v.starts_with(OWN_PREFIX)) else {
            continue;
        };
        let file = json(storage, &dir.join(&name)?)?.unwrap_or_default();
        if ["uitleg", "leeradvies"]
            .iter()
            .any(|k| file.get(k).is_some_and(has_text))
        {
            out.push((vak.to_owned(), jaarlaag.to_owned()));
        }
    }
    Ok(())
}

fn has_text(v: &Value) -> bool {
    match v {
        Value::String(s) => !s.trim().is_empty(),
        Value::Object(o) => o.values().any(has_text),
        _ => false,
    }
}

fn sectie_use<'a>(out: &'a mut SchoolUsage, sectie: &str) -> &'a mut SectieUse {
    // Items name a sectie in any case (`items::owns`).
    out.secties.entry(sectie.to_ascii_lowercase()).or_default()
}

/// Runs under the commit lock, before a write of `school.json`.
pub(super) fn guard_school(storage: &Storage, rel: &RelPath, new: &Value) -> Result<()> {
    let Some(old) = json(storage, rel)? else {
        return Ok(());
    };
    if let Some(message) = periodes_held(storage, &old, new)? {
        return Err(refuse(rel, message));
    }
    // A school of 1.2 gets its vakken from the migration.
    if !has_vakken(&old) {
        return Ok(());
    }
    let (old, new) = (SchoolVakken::read(&old), SchoolVakken::read(new));
    if !changes(&old, &new) {
        return Ok(());
    }
    let years = years(storage)?;
    if let Some(message) = problem(storage, &old, &new, &years, &this_year())? {
        return Err(refuse(rel, message));
    }
    let moved = |y: &Year| {
        y.exams
            .iter()
            .any(|e| category_key(&old, e, &y.groups) != category_key(&new, e, &y.groups))
    };
    if !RENUMBER.with(std::cell::Cell::get) && years.iter().any(moved) {
        return Err(refuse(
            rel,
            "Deze wijziging verandert toetsnummers. Open het scherm opnieuw en bevestig eerst de \
             lijst met nieuwe nummers."
                .into(),
        ));
    }
    Ok(())
}

/// Why the school may not go to fewer periodes: a toets or PO of this school year or later in one
/// that would go (M5 decision 134). Reads only those exams, and fails closed.
fn periodes_held(storage: &Storage, old: &Value, new: &Value) -> Result<Option<String>> {
    let (from, to) = (periodes(old), periodes(new));
    if to >= from {
        return Ok(None);
    }
    let current = this_year();
    let mut used = BTreeMap::new();
    for year in storage
        .try_list_years()
        .map_err(|e| unreadable("de gedeelde map", &e))?
    {
        if year < current {
            continue;
        }
        for exam in all_json(storage, &format!("{year}/exams"))? {
            count_periode(&mut used, &exam, false);
        }
    }
    let held: Vec<String> = used
        .range(to + 1..=from)
        .map(|(p, u)| format!("periode {p}: {}", u.describe()))
        .collect();
    Ok((!held.is_empty()).then(|| {
        format!(
            "Het aantal periodes kan niet naar {to}: er staan toetsen of PO's van dit schooljaar \
             of later in een periode die dan vervalt ({}).",
            held.join("; ")
        )
    }))
}

thread_local! {
    /// Set while [`crate::renumber::apply`] writes the school it numbers the exams for.
    static RENUMBER: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Runs `f`, a write of `school.json` whose exams are renumbered right after it.
pub(crate) fn renumbering<T>(f: impl FnOnce() -> Result<T>) -> Result<T> {
    struct Reset;
    impl Drop for Reset {
        fn drop(&mut self) {
            RENUMBER.with(|c| c.set(false));
        }
    }
    RENUMBER.with(|c| c.set(true));
    let _reset = Reset;
    f()
}

/// Why the vakken and secties may not go from `old` to `new`, in Dutch. `current`: the school year
/// of today, whose groups decide whether two vakken can be combined.
pub(crate) fn problem(
    storage: &Storage,
    old: &SchoolVakken,
    new: &SchoolVakken,
    years: &[Year],
    current: &str,
) -> Result<Option<String>> {
    let usage = usage(storage, years, current)?;
    let found = vak_moved(old, new, &usage)
        .or_else(|| sectie_removed(old, new, &usage))
        .or_else(|| exam_split(old, new, years));
    if found.is_some() {
        return Ok(found);
    }
    let year = years.iter().find(|y| y.name == current);
    super::combined::problem(storage, old, new, year)
}

/// The sectie and category of an exam: its numbers count within these. Another order of the vakken
/// of a sectie is the same category (only its letters move).
pub(crate) fn category_key(
    school: &SchoolVakken,
    exam: &Value,
    groups: &[Value],
) -> (String, String) {
    let (sectie, mut categorie, _) = exam_categorie(school, exam, groups);
    categorie.vakken.sort_unstable();
    (sectie, categorie.key())
}

/// Whether the write touches what the locks are about. A name, an emoji, a CSV name or
/// `combinatiesBevestigd` does not.
pub(crate) fn changes(old: &SchoolVakken, new: &SchoolVakken) -> bool {
    let vakken = |m: &SchoolVakken| -> Vec<_> {
        m.vakken
            .iter()
            .map(|(k, v)| {
                (
                    k.clone(),
                    v.jaarlagen.clone(),
                    v.schoolsoorten.clone(),
                    v.letter.clone(),
                )
            })
            .collect()
    };
    let secties = |m: &SchoolVakken| -> Vec<_> {
        m.secties
            .iter()
            .map(|(k, s)| (k.clone(), s.vakken.clone(), s.combinaties.clone()))
            .collect()
    };
    vakken(old) != vakken(new) || secties(old) != secties(new)
}

/// M3 decision 70: a vak in use stays in the school and in its sectie. A vak without a sectie can
/// always get one. M3 decision 96: an own vak with an uitleg or leeradvies stays too, under its
/// code; another code is a vak that goes and one that comes.
fn vak_moved(old: &SchoolVakken, new: &SchoolVakken, usage: &SchoolUsage) -> Option<String> {
    old.vakken.keys().find_map(|key| {
        let removed = !new.vakken.contains_key(key);
        let sectie = old.sectie_of(key);
        let moved = sectie.is_some() && new.sectie_of(key) != sectie;
        if !removed && !moved {
            return None;
        }
        let used = usage.vakken.get(key)?;
        let listed = used.onderwerpen + used.hoofdstukken > 0;
        if removed && listed && !used.is_used() {
            return Some(format!(
                "{} heeft eindtermen of een doorlopende leerlijn van de sectie. De code kan daarom \
                 niet wijzigen en het vak kan niet worden verwijderd. Naar een andere sectie kan wel.",
                old.naam(key)
            ));
        }
        if !used.is_used() {
            return (removed && !used.uitleg.is_empty()).then(|| {
                // Instellingen shows only the jaarlagen the vak has.
                let has = &old.vakken[key].jaarlagen;
                let lost: Vec<&str> = used
                    .uitleg
                    .iter()
                    .filter(|j| !has.contains(j))
                    .map(String::as_str)
                    .collect();
                let first = if lost.is_empty() {
                    String::new()
                } else {
                    format!(
                        " Voor klas {} moet het vak eerst weer die jaarlaag krijgen.",
                        lost.join(", ")
                    )
                };
                format!(
                    "{} heeft nog uitleg of leeradvies (klas {}). Maak eerst die teksten leeg bij \
                     Instellingen › Taxonomieën.{first} Daarna kun je de code wijzigen of het vak \
                     verwijderen.",
                    old.naam(key),
                    used.uitleg.join(", ")
                )
            });
        }
        Some(format!(
            "{} is in gebruik ({}) en kan niet {}.",
            old.naam(key),
            used.describe(),
            if removed {
                "worden verwijderd"
            } else {
                "naar een andere sectie"
            }
        ))
    })
}

/// A sectie goes only when nothing hangs on it: no vakken, users, scores or other items.
fn sectie_removed(old: &SchoolVakken, new: &SchoolVakken, usage: &SchoolUsage) -> Option<String> {
    old.secties.iter().find_map(|(key, sectie)| {
        if new.secties.contains_key(key) {
            return None;
        }
        let used = usage.secties.get(key).cloned().unwrap_or_default();
        let reason = if !sectie.vakken.is_empty() {
            "er horen nog vakken bij"
        } else if used.gebruikers > 0 {
            "er zijn nog gebruikers die ervoor inloggen"
        } else if used.scores > 0 {
            "er zijn scores van leerlingen bewaard"
        } else if used.items > 0 {
            "er zijn nog groepen, toetsen of rubrics van deze sectie"
        } else {
            return None;
        };
        Some(format!(
            "Sectie {} kan niet worden verwijderd: {reason}.",
            sectie.naam
        ))
    })
}

/// The badge of an exam as `school` shows it with `volgnummer`.
pub(crate) fn badge(
    school: &SchoolVakken,
    exam: &Value,
    groups: &[Value],
    volgnummer: Option<i64>,
) -> String {
    let (sectie, categorie, letters) = exam_categorie(school, exam, groups);
    let resit = crate::berichten::attempt_letter(exam);
    volgnummer.map_or_else(String::new, |n| {
        categorie.badge(school, &sectie, &letters, n, resit.as_deref())
    })
}

/// The categories of an exam: one for each schoolsoort set of its groups with each of its vakken.
/// More than one: it spans categories that are not combined (M3 decision 62).
pub(super) fn categories(
    school: &SchoolVakken,
    exam: &Value,
    groups: &[Value],
) -> BTreeSet<String> {
    let own = exam_groups(exam, groups);
    let soorten: Vec<Option<&Value>> = if own.is_empty() {
        vec![exam.get("schoolsoort")]
    } else {
        own.iter().map(|g| g.get("schoolsoort")).collect()
    };
    let vakken = exam_vakken(exam);
    let vakken: Vec<Vec<String>> = if vakken.is_empty() {
        vec![vakken]
    } else {
        vakken.into_iter().map(|v| vec![v]).collect()
    };
    let item = |soorten: Option<&Value>, vakken: &Vec<String>| crate::categories::Item {
        jaarlaag: exam
            .get("jaarlaag")
            .and_then(text_or_number)
            .unwrap_or_default(),
        schoolsoorten: text_list(soorten),
        vakken: vakken.clone(),
    };
    let sectie = text(exam, "subject");
    soorten
        .iter()
        .flat_map(|s| vakken.iter().map(|v| item(*s, v)))
        .map(|i| crate::categories::categorie(school, &sectie, &i).key())
        .collect()
}

/// M3 decision 62: a combination that the groups or vakken of one exam share stays. Names the newest
/// exam (`years` starts with the newest year).
fn exam_split(old: &SchoolVakken, new: &SchoolVakken, years: &[Year]) -> Option<String> {
    years.iter().find_map(|year| {
        let exam = year.exams.iter().find(|e| {
            categories(old, e, &year.groups).len() == 1
                && categories(new, e, &year.groups).len() > 1
        })?;
        Some(format!(
            "Toets {} \"{}\" ({}) wordt door de groepen van deze combinatie samen gemaakt: de \
             combinatie kan niet worden opgeheven.",
            badge(old, exam, &year.groups, stored_number(exam)),
            text(exam, "title"),
            year.name
        ))
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::tests::{locked, put, rel, setup};
    use super::*;
    use crate::storage::Expect;
    use crate::vakken::items::tests::school_json;

    /// The golden's school (`wi` with several vakken, `nat`, …) with a spare vak and two extra
    /// secties without vakken.
    fn school() -> Value {
        let mut s = school_json();
        s["vakken"]["x-robot"] =
            json!({ "naam": "Robotica", "jaarlagen": ["1"], "schoolsoorten": ["Havo"] });
        s["secties"]["leeg"] = json!({ "naam": "Leeg" });
        s["secties"]["wi"]["combinaties"] = json!({ "schoolsoorten": [], "vakken": [] });
        s
    }

    fn write(s: &Storage, school: &Value) -> Result<()> {
        s.write_json(&rel("school.json"), school, Expect::Any)
            .map(|_| ())
    }

    fn start() -> (tempfile::TempDir, Storage, Value) {
        let (t, s) = setup();
        let school = school();
        write(&s, &school).unwrap();
        (t, s, school)
    }

    fn drop_from(school: &mut Value, sectie: &str, vak: &str) {
        school["secties"][sectie]["vakken"]
            .as_array_mut()
            .unwrap()
            .retain(|v| v != vak);
    }

    fn exam(id: &str, soort: &str, vakken: &[&str], nr: i64) -> Value {
        json!({ "id": id, "title": format!("Toets {id}"), "subject": "wi", "jaarlaag": "4",
                "schoolsoort": [soort], "vakken": vakken, "volgnummer": nr, "groepen": [] })
    }

    /// An exam without groups, as the migration leaves one it found none for.
    fn put_old(s: &Storage, path: &str, item: Value) {
        crate::locks::unlocked(|| {
            put(s, path, item);
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn a_vak_in_use_keeps_its_sectie_for_each_kind_of_item() {
        for (path, item, reason) in [
            (
                "2024-2025/groups/g.json",
                json!({ "id": "g", "subject": "wi", "vak": "1026" }),
                "1 groep",
            ),
            (
                "2024-2025/exams/e.json",
                exam("e", "Vwo", &["1026"], 401),
                "1 toets",
            ),
            (
                "observaties/o.json",
                json!({ "id": "o", "subjects": ["1026"] }),
                "1 observatie",
            ),
            (
                "opdrachten/p/opdracht.json",
                json!({ "id": "p", "vakken": ["1026"] }),
                "1 opdracht",
            ),
        ] {
            let (_t, s, school) = start();
            put_old(&s, path, item);
            let mut moved = school.clone();
            drop_from(&mut moved, "wi", "1026");
            let loose = locked(write(&s, &moved));
            assert!(loose.contains(reason), "{loose}");
            assert!(loose.contains("naar een andere sectie"), "{loose}");
            moved["secties"]["leeg"]["vakken"] = json!(["1026"]);
            assert!(locked(write(&s, &moved)).contains("naar een andere sectie"));
            let mut gone = school.clone();
            drop_from(&mut gone, "wi", "1026");
            gone["vakken"].as_object_mut().unwrap().remove("1026");
            assert!(locked(write(&s, &gone)).contains("worden verwijderd"));
        }
    }

    #[test]
    fn an_unused_vak_moves_and_goes_and_a_loose_one_gets_a_sectie() {
        let (_t, s, mut school) = start();
        school["secties"]["leeg"]["vakken"] = json!(["x-robot"]);
        write(&s, &school).unwrap();
        drop_from(&mut school, "wi", "1026");
        school["secties"]["leeg"]["vakken"] = json!(["1026"]);
        write(&s, &school).unwrap();
        school["secties"]["leeg"]["vakken"] = json!([]);
        school["vakken"].as_object_mut().unwrap().remove("1026");
        write(&s, &school).unwrap();
    }

    /// M3 decision 96.
    #[test]
    fn an_own_vak_with_an_uitleg_keeps_its_code() {
        let (_t, s, school) = start();
        let mut gone = school.clone();
        gone["vakken"].as_object_mut().unwrap().remove("x-robot");
        let mut renamed = gone.clone();
        renamed["vakken"]["x-robotica"] = school["vakken"]["x-robot"].clone();
        let file = |uitleg: &str, advies: &str| {
            json!({ "uitleg": { "R": uitleg, "T1": "" }, "leeradvies": { "R": { "laag": advies } },
                    "grenswaarden": { "R": { "laag_midden": 40, "midden_hoog": 70 } } })
        };
        for (dir, uitleg, advies) in [
            ("rtti", "Leren", ""),
            ("obit", "Leren", ""),
            ("bloom", "", "Oefenen"),
            ("rtti", "", "Oefenen"),
        ] {
            for d in crate::beoordeling::UITLEG_DIRS {
                put(&s, &format!("templates/{d}/x-robot_1.json"), file("", ""));
            }
            let path = format!("templates/{dir}/x-robot_1.json");
            put(&s, &path, file(uitleg, advies));
            for next in [&gone, &renamed] {
                let message = locked(write(&s, next));
                assert!(message.contains("Robotica heeft nog uitleg of leeradvies (klas 1)"));
                assert!(message.contains("Maak eerst die teksten leeg"));
                assert!(!message.contains("jaarlaag"), "{message}");
            }
        }
        assert_eq!(
            school_usage(&s).unwrap().vakken["x-robot"].uitleg,
            vec!["1".to_owned()]
        );
        // The other fields and the sectie stay free.
        let mut other = school.clone();
        other["vakken"]["x-robot"]["naam"] = json!("Robots");
        other["vakken"]["x-robot"]["jaarlagen"] = json!(["1", "2"]);
        other["secties"]["leeg"]["vakken"] = json!(["x-robot"]);
        write(&s, &other).unwrap();
        // Review M3.4 m1: Instellingen has no tab for a jaarlaag the vak does not have; say so.
        let mut later = school.clone();
        later["vakken"]["x-robot"]["jaarlagen"] = json!(["2"]);
        write(&s, &later).unwrap();
        let message = locked(write(&s, &gone));
        assert!(
            message.contains("Voor klas 1 moet het vak eerst weer die jaarlaag krijgen."),
            "{message}"
        );
        write(&s, &school).unwrap();
        // Emptied in Instellingen: the file stays, without a text.
        put(&s, "templates/rtti/x-robot_1.json", file(" ", ""));
        write(&s, &school).unwrap();
        write(&s, &renamed).unwrap();
        write(&s, &gone).unwrap();
    }

    #[test]
    fn a_sectie_goes_only_when_nothing_hangs_on_it() {
        let gone = |school: &Value| {
            let mut v = school.clone();
            v["secties"].as_object_mut().unwrap().remove("leeg");
            v
        };
        for (path, item, reason) in [
            (
                "gebruikers/u.json",
                json!({ "id": "u", "actief": false, "vakken": ["leeg"] }),
                "gebruikers",
            ),
            (
                "2024-2025/scores/leeg/1.json",
                json!({ "student_id": "1" }),
                "scores",
            ),
            (
                "2024-2025/groups/g.json",
                json!({ "id": "g", "subject": "leeg" }),
                "groepen, toetsen of rubrics",
            ),
            (
                "rubrics/r.json",
                json!({ "id": "r", "naam": "Verslag", "subject": "leeg", "schoolsoort": ["Vwo"],
                        "jaarlagen": ["5"], "obs_ids": [], "categories": [
                        { "id": "a", "naam": "x", "max": 2, "soort": "normaal", "obs_ids": [],
                          "niveaus": [{ "min": 0, "max": 1, "uitleg": "x" },
                                      { "min": 2, "max": 2, "uitleg": "y" }] }] }),
                "groepen, toetsen of rubrics",
            ),
        ] {
            let (_t, s, school) = start();
            put(&s, path, item);
            let text = locked(write(&s, &gone(&school)));
            assert!(text.contains(reason), "{text}");
        }
        // With a vak, also when the same write drops the vak from it.
        let (_t, s, mut school) = start();
        school["secties"]["leeg"]["vakken"] = json!(["x-robot"]);
        write(&s, &school).unwrap();
        assert!(locked(write(&s, &gone(&school))).contains("vakken"));
        // Empty: it goes, also with the empty score folder of a new year.
        school["secties"]["leeg"]["vakken"] = json!([]);
        write(&s, &school).unwrap();
        std::fs::create_dir_all(s.physical_path(&rel("2025-2026/scores/leeg")).unwrap()).unwrap();
        write(&s, &gone(&school)).unwrap();
    }

    #[test]
    fn a_combination_an_exam_shares_stays() {
        let (_t, s, mut school) = start();
        school["secties"]["wi"]["combinaties"] =
            json!({ "schoolsoorten": [["Vwo", "Gymnasium"]], "vakken": [["1024", "1026"]] });
        write(&s, &school).unwrap();
        for (id, soort) in [("a", "Vwo"), ("b", "Gymnasium")] {
            put(
                &s,
                &format!("2025-2026/groups/{id}.json"),
                json!({ "id": id, "subject": "wi", "vak": "1024", "jaarlaag": "4",
                        "schoolsoort": [soort] }),
            );
        }
        let mut e = exam("e", "Vwo", &["1024", "1026"], 401);
        e["groepen"] = json!(["a", "b"]);
        put(&s, "2025-2026/exams/e.json", e);
        for field in ["schoolsoorten", "vakken"] {
            let mut less = school.clone();
            less["secties"]["wi"]["combinaties"][field] = json!([]);
            let text = locked(write(&s, &less));
            assert!(text.contains("samen gemaakt"), "{field}: {text}");
            assert!(text.contains("Toets e"), "{text}");
        }
    }

    /// The check of the picker, in core (M3 decision 109): on the groups of the current school year.
    #[test]
    fn vakken_that_a_student_takes_both_of_are_not_combined() {
        let (_t, s, school) = start();
        let mut combined = school.clone();
        combined["secties"]["wi"]["combinaties"]["vakken"] = json!([["1024", "1025"]]);
        let current = crate::renumber::school_year(std::time::SystemTime::now());
        let group = |id: &str, vak: &str| {
            json!({ "id": id, "subject": "wi", "vak": vak, "jaarlaag": "5",
                    "schoolsoort": ["Vwo"], "student_ids": ["101"] })
        };
        // An earlier year does not count.
        for (id, vak) in [("a", "1024"), ("b", "1025")] {
            put(&s, &format!("2020-2021/groups/{id}.json"), group(id, vak));
        }
        write(&s, &combined).unwrap();
        write(&s, &school).unwrap();
        for (id, vak) in [("a", "1024"), ("b", "1025")] {
            put(&s, &format!("{current}/groups/{id}.json"), group(id, vak));
        }
        assert_eq!(
            locked(write(&s, &combined)),
            format!(
                "Wiskunde A en Wiskunde B kunnen niet worden gecombineerd: Leerling 101 volgt in \
                 {current} beide vakken. Wijzig eerst de groepen."
            )
        );
        // One that is there already, from before the rule, stands in the way of nothing else.
        crate::locks::unlocked(|| write(&s, &combined)).unwrap();
        combined["vakken"]["1024"]["letter"] = json!("Q");
        write(&s, &combined).unwrap();
    }

    #[test]
    fn a_direct_write_leaves_no_number_behind_in_another_category() {
        let (_t, s, school) = start();
        put_old(
            &s,
            "2024-2025/exams/v.json",
            exam("v", "Vwo", &["1024"], 401),
        );
        let with = |f: &dyn Fn(&mut Value)| {
            let mut v = school.clone();
            f(&mut v);
            write(&s, &v)
        };
        let combine = |v: &mut Value, set: Value| {
            v["secties"]["wi"]["combinaties"]["schoolsoorten"] = set;
        };
        let text = locked(with(&|v| combine(v, json!([["Vwo", "Gymnasium"]]))));
        assert!(text.contains("bevestig eerst de lijst"), "{text}");
        // What moves no exam goes: other schoolsoorten, a letter, names, the bestuur.
        with(&|v| combine(v, json!([["Havo", "Gymnasium"]]))).unwrap();
        with(&|v| v["vakken"]["1024"]["letter"] = json!("Q")).unwrap();
        with(&|v| {
            v["vakken"]["1024"]["naam"] = json!("Wiskunde A!");
            v["secties"]["wi"]["voorzitter"] = json!("u1");
            v["secties"]["wi"]["combinatiesBevestigd"] = json!(true);
        })
        .unwrap();
    }

    #[test]
    fn an_unreadable_file_refuses_the_change() {
        let (_t, s, mut school) = start();
        let path = s.physical_path(&rel("2025-2026/exams/e.json")).unwrap();
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"{ half").unwrap();
        school["secties"]["wi"]["naam"] = json!("Wiskunde!");
        write(&s, &school).unwrap();
        school["secties"].as_object_mut().unwrap().remove("leeg");
        assert!(locked(write(&s, &school)).contains("onleesbaar"));
        assert!(school_usage(&s).is_err());
    }

    /// M5 decision 113: a list or leerlijn holds the vak and its code, not its sectie.
    #[test]
    fn a_vak_with_onderwerpen_moves_but_does_not_go() {
        use crate::eindtermen::testdata::{LEERLIJN, LIJST, leerlijn_json, lijst_json};
        for (path, value) in [(LIJST, lijst_json()), (LEERLIJN, leerlijn_json())] {
            let (_t, s, school) = start();
            put(&s, path, value);
            let mut moved = school.clone();
            drop_from(&mut moved, "wi", "1025");
            moved["secties"]["nat"]["vakken"]
                .as_array_mut()
                .unwrap()
                .push("1025".into());
            write(&s, &moved).unwrap();
            let mut gone = moved.clone();
            drop_from(&mut gone, "nat", "1025");
            gone["vakken"].as_object_mut().unwrap().remove("1025");
            let err = write(&s, &gone).unwrap_err();
            assert_eq!(err.code(), "edit_locked");
            assert!(err.to_string().contains("doorlopende leerlijn"), "{err}");
        }
    }

    /// M5 decision 49: lowering the periodes says how much is above the new number.
    #[test]
    fn the_usage_counts_per_periode() {
        use crate::eindtermen::testdata::{LEERLIJN, leerlijn_json};
        let (_t, s, _) = start();
        put(&s, LEERLIJN, leerlijn_json());
        let current = this_year();
        for (id, year, periode) in [
            ("a", current.as_str(), json!(4)),
            ("b", "2099-2100", json!("4")),
            ("c", current.as_str(), json!(null)),
            ("d", "2020-2021", json!(4)),
        ] {
            put_in(&s, year, id, periode, "toets");
        }
        put_in(&s, &current, "p", json!(4), "po");
        put_in(&s, "2020-2021", "q", json!(5), "po");
        let used = school_usage(&s).unwrap();
        let of = |toetsen, po, eerder, hoofdstukken| PeriodeUse {
            toetsen,
            po,
            eerder,
            hoofdstukken,
        };
        // Of a hoofdstuk over two periodes the last one counts.
        assert_eq!(
            used.periodes,
            BTreeMap::from([
                (2, of(0, 0, 0, 1)),
                (3, of(0, 0, 0, 2)),
                (4, of(2, 1, 1, 0)),
                (5, of(0, 0, 1, 0))
            ])
        );
        assert_eq!(used.vakken["1025"].hoofdstukken, 3);
    }

    fn put_in(s: &Storage, year: &str, id: &str, periode: Value, kind: &str) {
        let mut e = exam(id, "Vwo", &["1025"], 401);
        e["periode"] = periode;
        e["kind"] = json!(kind);
        put_old(s, &format!("{year}/exams/{id}.json"), e);
    }

    fn with_periodes(school: &Value, n: u8) -> Value {
        let mut next = school.clone();
        next["periodes"] = json!(n);
        next
    }

    /// M5 decision 134, the user's example: an exam in periode 3 lets 5 go to 3, not to 2.
    #[test]
    fn an_exam_keeps_its_periode() {
        for periode in [json!(3), json!("3")] {
            let (_t, s, school) = start();
            put_in(&s, &this_year(), "e", periode, "toets");
            for n in [2, 1] {
                assert_eq!(
                    locked(write(&s, &with_periodes(&school, n))),
                    format!(
                        "Het aantal periodes kan niet naar {n}: er staan toetsen of PO's van dit \
                         schooljaar of later in een periode die dan vervalt (periode 3: 1 toets)."
                    )
                );
            }
            write(&s, &with_periodes(&school, 3)).unwrap();
            // The setting is now 3: the lock is on every lower number still.
            assert!(locked(write(&s, &with_periodes(&school, 2))).contains("periode 3"));
            for n in [4, 5] {
                write(&s, &with_periodes(&school, n)).unwrap();
            }
        }
    }

    #[test]
    fn the_lock_names_each_periode_with_its_toetsen_and_pos() {
        let (_t, s, school) = start();
        let year = this_year();
        for (id, year, periode, kind) in [
            ("a", year.as_str(), 3, "toets"),
            ("b", "2099-2100", 3, "toets"),
            ("c", year.as_str(), 3, "po"),
            ("d", year.as_str(), 5, "po"),
            ("e", year.as_str(), 1, "toets"),
        ] {
            put_in(&s, year, id, json!(periode), kind);
        }
        assert!(
            locked(write(&s, &with_periodes(&school, 2)))
                .contains("(periode 3: 2 toetsen en 1 PO; periode 5: 1 PO)")
        );
        assert!(locked(write(&s, &with_periodes(&school, 4))).contains("(periode 5: 1 PO)"));
    }

    /// An exam of an earlier year and a hoofdstuk stay where they are, and stay visible.
    #[test]
    fn an_earlier_year_and_a_hoofdstuk_do_not_hold_a_periode() {
        use crate::eindtermen::testdata::{LEERLIJN, leerlijn_json};
        let (_t, s, school) = start();
        put(&s, LEERLIJN, leerlijn_json());
        put_in(&s, "2020-2021", "e", json!(5), "toets");
        put_in(&s, &this_year(), "f", json!(null), "toets");
        for n in [4, 2, 1] {
            write(&s, &with_periodes(&school, n)).unwrap();
        }
    }

    /// Also for a school that has no vakken yet.
    #[test]
    fn the_lock_on_the_periodes_needs_no_vakken() {
        let (_t, s) = setup();
        write(&s, &json!({ "naam": "School" })).unwrap();
        put_in(&s, &this_year(), "e", json!(4), "toets");
        assert!(locked(write(&s, &json!({ "periodes": 3 }))).contains("periode 4"));
        write(&s, &json!({ "periodes": 4 })).unwrap();
    }

    #[test]
    fn an_exam_that_cannot_be_read_refuses_fewer_periodes() {
        let half = |s: &Storage, year: &str| {
            let path = s
                .physical_path(&rel(&format!("{year}/exams/x.json")))
                .unwrap();
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, b"{ half").unwrap();
        };
        let (_t, s, school) = start();
        // One of an earlier year has no say.
        half(&s, "2020-2021");
        write(&s, &with_periodes(&school, 4)).unwrap();
        half(&s, &this_year());
        assert!(locked(write(&s, &with_periodes(&school, 3))).contains("onleesbaar"));
        write(&s, &with_periodes(&school, 5)).unwrap();
    }

    #[test]
    fn the_usage_counts_items_over_the_years() {
        let (_t, s, _) = start();
        for year in ["2024-2025", "2025-2026"] {
            put(
                &s,
                &format!("{year}/groups/g.json"),
                json!({ "id": "g", "subject": "wi", "vak": "1024" }),
            );
        }
        put_old(
            &s,
            "2025-2026/exams/e.json",
            exam("e", "Vwo", &["1024", "1026"], 401),
        );
        put(
            &s,
            "gebruikers/u.json",
            json!({ "id": "u", "vakken": ["wi"] }),
        );
        put(
            &s,
            "2025-2026/scores/wi/1.json",
            json!({ "student_id": "1" }),
        );
        let u = school_usage(&s).unwrap();
        assert_eq!(
            u.vakken["1024"],
            VakUse {
                groepen: 2,
                toetsen: 1,
                ..VakUse::default()
            }
        );
        assert_eq!(u.vakken["1026"].toetsen, 1);
        assert_eq!(
            u.secties["wi"],
            SectieUse {
                gebruikers: 1,
                scores: 1,
                items: 3
            }
        );
    }
}

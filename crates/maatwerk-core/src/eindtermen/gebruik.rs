// SPDX-License-Identifier: AGPL-3.0-or-later

//! Where onderwerpen are used (M5 decisions 71 and 105): on questions of exams of every year, on
//! opdrachten and in the leerlijn. An onderwerp, own domein or subdomein in use is archived when
//! it is removed, so links and results keep its name; one without links is deleted.

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::time::{Duration, SystemTime};

use serde::Serialize;
use serde_json::{Map, Value};

use super::bestand::{
    EigenDomein, LEERLIJN_DIR, LIJST_DIR, Leerlijn, LeerlijnNaam, Lijst, LijstNaam, Soort,
};
use crate::error::Result;
use crate::ids::text_list;
use crate::paths::RelPath;
use crate::rights::Access;
use crate::storage::Storage;

/// A place in a leerlijn.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InLeerlijn {
    /// Of which list the leerlijn is: `1025_vwo`.
    pub lijst: String,
    pub programma: Option<String>,
    pub jaarlaag: String,
    pub periodes: Vec<u8>,
    /// The name of the hoofdstuk; `None` for a block without one.
    pub hoofdstuk: Option<String>,
}

/// How often one id is used. Two links of one copied onderwerp are counted at their own ids; a link
/// to an onderwerp of gl also at the copy that a split gave tl, because exams and opdrachten of
/// before the split keep the id of gl ([`na_splitsing`]).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Gebruik {
    pub toetsen: u32,
    pub vragen: u32,
    pub opdrachten: u32,
    pub leerlijn: Vec<InLeerlijn>,
}

/// The use of every id that something links.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlleGebruik {
    pub per_id: BTreeMap<String, Gebruik>,
    /// `false`: a file could not be read, so an id without an entry may be in use all the same.
    pub compleet: bool,
}

impl AlleGebruik {
    /// Whether an id must keep its name: it is used, or that cannot be told.
    pub fn houdt(&self, id: &str) -> bool {
        !self.compleet || self.per_id.contains_key(id)
    }
}

/// A file whose time of writing is this close to the look at it is read again: a write right after
/// the look can leave the same time and size.
const PAS_GESCHREVEN: Duration = Duration::from_secs(2);

/// What one file links.
#[derive(Debug, Clone)]
enum Inhoud {
    /// The links per question.
    Toets(Vec<BTreeSet<String>>),
    Opdracht(BTreeSet<String>),
    Leerlijn(Vec<(String, InLeerlijn)>),
    Onleesbaar,
}

#[derive(Debug, Clone)]
struct Gezien {
    /// Time and size; `None`: read it again.
    stand: Option<(SystemTime, u64)>,
    inhoud: Inhoud,
}

/// A look at every file that can link an onderwerp: the exams of every year, the opdrachten and the
/// leerlijnen. Taken before the commit lock; under it [`Blik::ververs`] lists the folders again and
/// reads only what is new or changed since (review M5.4 m8).
#[derive(Debug, Clone, Default)]
pub(crate) struct Blik {
    files: BTreeMap<String, Gezien>,
    /// A folder could not be listed.
    mist: bool,
}

impl Blik {
    pub(crate) fn neem(storage: &Storage) -> Blik {
        let mut blik = Blik::default();
        blik.ververs(storage);
        blik
    }

    /// Brings the look up to date; how many files it read for that.
    pub(crate) fn ververs(&mut self, storage: &Storage) -> usize {
        let mut old = std::mem::take(&mut self.files);
        let (paths, all) = bronnen(storage);
        self.mist = !all;
        let mut read = 0;
        for rel in paths {
            // Before the content: a write in between gives another time.
            let stand = stand(storage, &rel);
            let gezien = match old.remove(rel.as_str()) {
                Some(g) if g.stand.is_some() && g.stand == stand => g,
                _ => {
                    read += 1;
                    Gezien {
                        stand,
                        inhoud: inhoud(storage, &rel),
                    }
                }
            };
            self.files.insert(rel.to_string(), gezien);
        }
        read
    }

    /// The use of every id. The lists of gl and tl are read now.
    pub(crate) fn tel(&self, storage: &Storage) -> AlleGebruik {
        let (zelfde, all) = na_splitsing(storage);
        let mut out = AlleGebruik {
            per_id: BTreeMap::new(),
            compleet: !self.mist && all,
        };
        let met_kopie = |named: &BTreeSet<String>| -> BTreeSet<String> {
            let copies = named.iter().filter_map(|id| zelfde.get(id)).flatten();
            named.iter().chain(copies).cloned().collect()
        };
        for gezien in self.files.values() {
            match &gezien.inhoud {
                Inhoud::Toets(vragen) => {
                    let mut in_exam = BTreeSet::new();
                    for id in vragen.iter().flat_map(&met_kopie) {
                        out.per_id.entry(id.clone()).or_default().vragen += 1;
                        in_exam.insert(id);
                    }
                    for id in in_exam {
                        out.per_id.entry(id).or_default().toetsen += 1;
                    }
                }
                Inhoud::Opdracht(links) => {
                    for id in met_kopie(links) {
                        out.per_id.entry(id).or_default().opdrachten += 1;
                    }
                }
                Inhoud::Leerlijn(plekken) => {
                    for (id, plek) in plekken {
                        let used = out.per_id.entry(id.clone()).or_default();
                        used.leerlijn.push(plek.clone());
                    }
                }
                Inhoud::Onleesbaar => out.compleet = false,
            }
        }
        out
    }
}

/// The files that can link an onderwerp, and whether every folder could be listed.
fn bronnen(storage: &Storage) -> (Vec<RelPath>, bool) {
    let mut out = Vec::new();
    let mut all = true;
    let mut files = |dir: &str| {
        let listed = RelPath::parse(dir).and_then(|dir| {
            let names = storage.list_dir(&dir, false)?;
            let json = names.iter().filter(|n| n.ends_with(".json"));
            json.map(|n| dir.join(n)).collect::<Result<Vec<_>>>()
        });
        match listed {
            Ok(list) => out.extend(list),
            Err(_) => all = false,
        }
    };
    let years = storage.try_list_years();
    for year in years.as_ref().into_iter().flatten() {
        files(&format!("{year}/exams"));
    }
    files(LEERLIJN_DIR);
    let (opdrachten, listed) = opdracht_paden(storage);
    out.extend(opdrachten);
    (out, all && listed && years.is_ok())
}

/// The `opdracht.json` of every folder of an opdracht, and whether they could be listed.
fn opdracht_paden(storage: &Storage) -> (Vec<RelPath>, bool) {
    let Ok(ids) = RelPath::parse("opdrachten").and_then(|dir| storage.list_dir(&dir, true)) else {
        return (Vec::new(), false);
    };
    // A folder that is no opdracht's does not count.
    let paths = ids.iter().filter_map(|id| {
        let folder = crate::opdracht_images::folder(id).ok()?;
        folder.join("opdracht.json").ok()
    });
    (paths.collect(), true)
}

fn stand(storage: &Storage, rel: &RelPath) -> Option<(SystemTime, u64)> {
    let now = SystemTime::now();
    let meta = std::fs::metadata(storage.physical_path(rel).ok()?).ok()?;
    let time = meta.modified().ok()?;
    let settled = now
        .duration_since(time)
        .is_ok_and(|age| age > PAS_GESCHREVEN);
    settled.then_some((time, meta.len()))
}

fn inhoud(storage: &Storage, rel: &RelPath) -> Inhoud {
    let Ok(value) = storage.read_json(rel) else {
        return Inhoud::Onleesbaar;
    };
    let value = value.unwrap_or_default();
    if rel.as_str().starts_with("opdrachten/") {
        return Inhoud::Opdracht(links(&value));
    }
    let Some(stem) = rel
        .as_str()
        .strip_prefix(LEERLIJN_DIR)
        .and_then(|r| r.strip_prefix('/'))
        .and_then(|r| r.strip_suffix(".json"))
    else {
        let questions = value.get("questions").and_then(Value::as_array);
        return Inhoud::Toets(questions.into_iter().flatten().map(links).collect());
    };
    if value.is_null() {
        return Inhoud::Leerlijn(Vec::new());
    }
    let (Some(naam), Ok(leerlijn)) = (LeerlijnNaam::parse(stem), Leerlijn::read(&value)) else {
        return Inhoud::Onleesbaar;
    };
    let mut plekken = Vec::new();
    for h in leerlijn.hoofdstukken {
        let plek = InLeerlijn {
            lijst: naam.lijst.id(),
            programma: naam.programma.clone(),
            jaarlaag: h.jaarlaag,
            periodes: h.periodes,
            hoofdstuk: h.naam,
        };
        plekken.extend(h.items.into_iter().map(|id| (id, plek.clone())));
    }
    Inhoud::Leerlijn(plekken)
}

/// One pass over the exams of every year, the opdrachten and the leerlijnen.
pub fn gebruik(storage: &Storage) -> AlleGebruik {
    Blik::neem(storage).tel(storage)
}

/// A toets with the questions that link one onderwerp.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InToets {
    pub schooljaar: String,
    /// Only what its title and the labels of its questions need.
    pub toets: Value,
    /// The ids of the questions.
    pub vragen: Vec<String>,
}

/// The toetsen and opdrachten that link one onderwerp, for the names on the screen. What the reader
/// may not open is only counted.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plekken {
    pub toetsen: Vec<InToets>,
    /// Only the fields that the name needs.
    pub opdrachten: Vec<Value>,
    pub dichte_toetsen: u32,
    pub dichte_opdrachten: u32,
}

/// Where `id` is used, counted as [`gebruik`] does. A file that cannot be read is left out: the
/// counts say that something is missing.
pub(crate) fn plekken(storage: &Storage, access: &Access, id: &str) -> Result<Plekken> {
    let (zelfde, _) = na_splitsing(storage);
    let telt = |item: &Value| {
        links(item).iter().any(|x| {
            x == id
                || zelfde
                    .get(x)
                    .is_some_and(|copies| copies.iter().any(|c| c == id))
        })
    };
    let mut out = Plekken::default();
    for rel in bronnen(storage).0 {
        let path = rel.as_str();
        if path.starts_with(LEERLIJN_DIR) {
            continue;
        }
        let Ok(Some(value)) = storage.read_json(&rel) else {
            continue;
        };
        let Some((schooljaar, _)) = path.split_once("/exams/") else {
            if !telt(&value) {
                continue;
            }
            if access.may_read(storage, path, Some(&value))? {
                out.opdrachten
                    .push(velden(&value, &["id", "naam", "versie", "versieGroep"]));
            } else {
                out.dichte_opdrachten += 1;
            }
            continue;
        };
        let questions = value.get("questions").and_then(Value::as_array);
        let questions = questions.map_or(&[][..], Vec::as_slice);
        let vragen: Vec<String> = questions
            .iter()
            .filter(|q| telt(q))
            .map(|q| q.get("id").and_then(Value::as_str).unwrap_or_default())
            .map(str::to_owned)
            .collect();
        if vragen.is_empty() {
            continue;
        }
        if !access.may_read(storage, path, Some(&value))? {
            out.dichte_toetsen += 1;
            continue;
        }
        let mut toets = velden(
            &value,
            &["id", "title", "parent_id", "description", "structureMode"],
        );
        let numbers = questions
            .iter()
            .map(|q| velden(q, &["id", "section", "number"]));
        toets["questions"] = numbers.collect();
        out.toetsen.push(InToets {
            schooljaar: schooljaar.to_owned(),
            toets,
            vragen,
        });
    }
    Ok(out)
}

/// An object with only these fields, as far as they are there.
fn velden(item: &Value, keys: &[&str]) -> Value {
    let pick = |key: &&str| Some(((*key).to_owned(), item.get(*key)?.clone()));
    Value::Object(keys.iter().filter_map(pick).collect::<Map<_, _>>())
}

thread_local! {
    /// The look that [`met_blik`] hands to the guard under the commit lock.
    static BLIK: RefCell<Option<Blik>> = const { RefCell::new(None) };
}

/// Runs `f`, whose writes of a list start from `blik` instead of reading everything under the
/// commit lock; gives the look back as the guard last brought it up to date. The write has to run on
/// this thread: on another one the guard finds no look and reads everything again, right but slower.
pub(crate) fn met_blik<T>(blik: Blik, f: impl FnOnce() -> T) -> (T, Blik) {
    struct Leeg;
    impl Drop for Leeg {
        fn drop(&mut self) {
            BLIK.with(|b| b.replace(None));
        }
    }
    let _leeg = Leeg;
    BLIK.with(|b| b.replace(Some(blik)));
    let out = f();
    (out, BLIK.with(RefCell::take).unwrap_or_default())
}

/// Per id in the list of vmbo-gl: "the same" ones in the list of vmbo-tl of that vak, and whether
/// every such list could be read (M5 decisions 71, 105 and 109). Copies between other lists do not
/// count for each other.
fn na_splitsing(storage: &Storage) -> (BTreeMap<String, Vec<String>>, bool) {
    let mut out: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let Ok(files) = RelPath::parse(LIJST_DIR).and_then(|dir| storage.list_dir(&dir, false)) else {
        return (out, false);
    };
    let mut all = true;
    let mut read = |naam: &LijstNaam| -> Option<Lijst> {
        let value = naam.path().and_then(|rel| storage.read_json(&rel));
        let lijst = value.map(|v| v.map(|v| Lijst::read(&v)));
        all &= matches!(lijst, Ok(None | Some(Ok(_))));
        lijst.ok()??.ok()
    };
    for file in files {
        let Some(tl_naam) = file.strip_suffix(".json").and_then(LijstNaam::parse) else {
            continue;
        };
        if tl_naam.soort != Soort::VmboTl {
            continue;
        }
        let gl_naam = LijstNaam {
            soort: Soort::VmboGl,
            ..tl_naam.clone()
        };
        let (Some(tl), Some(gl)) = (read(&tl_naam), read(&gl_naam)) else {
            continue;
        };
        let mut copies: BTreeMap<&str, Vec<String>> = BTreeMap::new();
        for (id, sleutel) in tl.sleutels() {
            copies.entry(sleutel).or_default().push(id.to_owned());
        }
        for (id, sleutel) in gl.sleutels() {
            if let Some(ids) = copies.get(sleutel) {
                out.insert(id.to_owned(), ids.clone());
            }
        }
    }
    (out, all)
}

/// The ids in the `onderwerpen` of a question or opdracht, each once.
pub(crate) fn links(item: &Value) -> BTreeSet<String> {
    text_list(item.get("onderwerpen")).into_iter().collect()
}

/// Every readable `opdracht.json`, and whether that was all of them.
fn opdrachten(storage: &Storage) -> (Vec<Value>, bool) {
    let (paths, mut all) = opdracht_paden(storage);
    let mut out = Vec::new();
    for rel in paths {
        match storage.read_json(&rel) {
            Ok(Some(v)) => out.push(v),
            Ok(None) => {}
            Err(_) => all = false,
        }
    }
    (out, all)
}

/// Whether the folder holds something that 1.3 does not know (M5 decision 107). `onleesbaar`: what
/// an exam or opdracht that cannot be read counts as.
pub(crate) fn needs_1_5(storage: &Storage, onleesbaar: bool) -> Result<bool> {
    for dir in [LIJST_DIR, LEERLIJN_DIR] {
        let files = storage.list_dir(&RelPath::parse(dir)?, false)?;
        if files.iter().any(|f| f.ends_with(".json")) {
            return Ok(true);
        }
    }
    for year in storage.try_list_years()? {
        let dir = RelPath::parse(&format!("{year}/exams"))?;
        let (exams, skipped) = storage.read_all_json_counted(&dir)?;
        if exams.iter().any(|(_, e)| super::bestand::exam_needs_1_5(e))
            || (onleesbaar && skipped > 0)
        {
            return Ok(true);
        }
    }
    let (opdrachten, all) = opdrachten(storage);
    Ok(opdrachten.iter().any(super::bestand::has_onderwerpen) || (onleesbaar && !all))
}

/// What happened to what was removed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Verwijderd {
    Weg,
    Archief,
}

/// Takes an onderwerp, own domein or own subdomein out of the list: archived when `houdt` says that
/// something links it, else deleted. What is under an own domein goes the same way, and a domein
/// stays in the archive for what is archived below it. A deleted onderwerp that was a suggestion is
/// remembered as handled, else its badge "Nieuw" would come right back (M5 decision 112).
/// `None`: the list does not have it (any more).
pub fn verwijder(lijst: &mut Lijst, id: &str, houdt: &impl Fn(&str) -> bool) -> Option<Verwijderd> {
    if lijst.onderwerpen.iter().any(|o| o.id == id && !o.archief) {
        return Some(verwijder_onderwerp(lijst, id, houdt));
    }
    let own = lijst.eigen_items().find(|d| d.id == id && !d.archief)?;
    let below: Vec<String> = own.subs().iter().map(|s| s.id.clone()).collect();
    let mut kept = BTreeSet::new();
    for leaf in below.iter().map(String::as_str).chain([id]) {
        let under: Vec<(String, bool)> = lijst
            .onderwerpen
            .iter()
            .filter(|o| o.onder == leaf)
            .map(|o| (o.id.clone(), o.archief))
            .collect();
        let mut keep = houdt(leaf);
        for (onderwerp, archived) in under {
            keep |=
                archived || verwijder_onderwerp(lijst, &onderwerp, houdt) == Verwijderd::Archief;
        }
        if keep || (leaf == id && !kept.is_empty()) {
            kept.insert(leaf.to_owned());
        }
    }
    let sweep = |list: &mut Vec<EigenDomein>| {
        list.retain_mut(|d| {
            let gone = d.id == id || below.contains(&d.id);
            d.archief |= gone;
            !gone || kept.contains(&d.id)
        });
    };
    for d in &mut lijst.domeinen {
        if let Some(subs) = &mut d.subdomeinen {
            sweep(subs);
        }
    }
    sweep(&mut lijst.domeinen);
    Some(if kept.contains(id) {
        Verwijderd::Archief
    } else {
        Verwijderd::Weg
    })
}

fn verwijder_onderwerp(lijst: &mut Lijst, id: &str, houdt: &impl Fn(&str) -> bool) -> Verwijderd {
    let at = lijst
        .onderwerpen
        .iter()
        .position(|o| o.id == id)
        .expect("the caller found it");
    if houdt(id) {
        lijst.onderwerpen[at].archief = true;
        return Verwijderd::Archief;
    }
    if let Some(bron) = lijst.onderwerpen.remove(at).bron {
        lijst.afgehandeld.entry(bron).or_default().nieuw = true;
    }
    Verwijderd::Weg
}

/// Under the commit lock, before a write of a list: an id in use does not disappear from it (it is
/// archived). Restoring from a snapshot is free of it, as of every edit lock.
pub(crate) fn guard_lijst(storage: &Storage, rel: &RelPath, new: &Value) -> Result<Option<String>> {
    let Some(old) = storage.read_json(rel)? else {
        return Ok(None);
    };
    let left: BTreeSet<&str> = namen_van(new).into_iter().map(|(id, _)| id).collect();
    let mut gone = namen_van(&old);
    gone.retain(|(id, _)| !left.contains(id));
    if gone.is_empty() {
        return Ok(None);
    }
    // From the look of the caller, if it took one: then only what changed since is read here.
    let used = BLIK.with(|b| match b.borrow_mut().as_mut() {
        Some(blik) => {
            blik.ververs(storage);
            blik.tel(storage)
        }
        None => gebruik(storage),
    });
    let kept = gone.into_iter().find(|(id, _)| used.houdt(id));
    Ok(kept.map(|(id, naam)| {
        format!(
            "\"{}\" is in gebruik en kan alleen naar het archief. Open de lijst opnieuw.",
            naam.unwrap_or(id)
        )
    }))
}

/// The ids that a list gives out, with their names; of the JSON itself, so a list with a field of
/// another shape has its ids too.
fn namen_van(lijst: &Value) -> Vec<(&str, Option<&str>)> {
    fn items<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
        v.get(key).and_then(Value::as_array).into_iter().flatten()
    }
    let domeinen = items(lijst, "domeinen");
    domeinen
        .flat_map(|d| std::iter::once(d).chain(items(d, "subdomeinen")))
        .chain(items(lijst, "onderwerpen"))
        .filter_map(|x| {
            let text = |key: &str| x.get(key).and_then(Value::as_str);
            Some((text("id")?, text("naam")))
        })
        .collect()
}

/// Per vak: how many onderwerpen and own domeinen its lists hold, archived ones too, and how many
/// hoofdstukken its leerlijnen. A file that cannot be read is an error: the caller refuses then.
pub(crate) fn per_vak(storage: &Storage) -> Result<BTreeMap<String, (u32, u32)>> {
    let mut out: BTreeMap<String, (u32, u32)> = BTreeMap::new();
    for (naam, value) in alle(storage, LIJST_DIR)? {
        let (Some(naam), Some(value)) = (LijstNaam::parse(&naam), value) else {
            continue;
        };
        let count = |key: &str| value.get(key).and_then(Value::as_array).map_or(0, Vec::len);
        out.entry(naam.vak).or_default().0 += (count("onderwerpen") + count("domeinen")) as u32;
    }
    for (naam, value) in alle(storage, LEERLIJN_DIR)? {
        let (Some(naam), Some(value)) = (LeerlijnNaam::parse(&naam), value) else {
            continue;
        };
        let count = value
            .get("hoofdstukken")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        out.entry(naam.lijst.vak).or_default().1 += count as u32;
    }
    Ok(out)
}

/// The `.json` files directly in `dir` by their name without it; one that cannot be read is an
/// error naming it.
pub(crate) fn alle(storage: &Storage, dir: &str) -> Result<Vec<(String, Option<Value>)>> {
    let dir = RelPath::parse(dir)?;
    let failed = |what: &str, e: crate::Error| crate::locks::unreadable(what, &e);
    let mut out = Vec::new();
    for file in storage
        .list_dir(&dir, false)
        .map_err(|e| failed(dir.as_str(), e))?
    {
        let Some(name) = file.strip_suffix(".json") else {
            continue;
        };
        let rel = dir.join(&file)?;
        let value = storage
            .read_json(&rel)
            .map_err(|e| failed(rel.as_str(), e))?;
        out.push((name.to_owned(), value));
    }
    Ok(out)
}

#[cfg(test)]
mod tests;

// SPDX-License-Identifier: AGPL-3.0-or-later

//! Where onderwerpen are used (M5 decisions 71 and 105): on questions of exams of every year, on
//! opdrachten and in the leerlijn. An onderwerp, own domein or subdomein in use is archived when
//! it is removed, so links and results keep its name; one without links is deleted.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use serde_json::Value;

use super::bestand::{
    EigenDomein, LEERLIJN_DIR, LIJST_DIR, Leerlijn, LeerlijnNaam, Lijst, LijstNaam, Soort,
};
use crate::error::Result;
use crate::ids::text_list;
use crate::paths::RelPath;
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

/// One pass over the exams of every year, the opdrachten and the leerlijnen.
pub fn gebruik(storage: &Storage) -> Result<AlleGebruik> {
    let mut out = AlleGebruik {
        compleet: true,
        ..AlleGebruik::default()
    };
    let mut files = |dir: &str| -> Result<Vec<(String, Value)>> {
        match storage.read_all_json_counted(&RelPath::parse(dir)?) {
            Ok((files, skipped)) => {
                out.compleet &= skipped == 0;
                Ok(files)
            }
            Err(_) => {
                out.compleet = false;
                Ok(Vec::new())
            }
        }
    };
    let mut exams = Vec::new();
    let years = storage.try_list_years();
    for year in years.as_ref().into_iter().flatten() {
        exams.extend(files(&format!("{year}/exams"))?);
    }
    let leerlijnen = files(LEERLIJN_DIR)?;
    let (zelfde, all) = na_splitsing(storage);
    out.compleet &= years.is_ok() && all;
    let links = |item: &Value| -> BTreeSet<String> {
        let named = links(item);
        let copies = named.iter().filter_map(|id| zelfde.get(id)).flatten();
        let copies: Vec<String> = copies.cloned().collect();
        named.into_iter().chain(copies).collect()
    };

    for (_, exam) in &exams {
        let mut in_exam = BTreeSet::new();
        for q in exam
            .get("questions")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            for id in links(q) {
                out.per_id.entry(id.clone()).or_default().vragen += 1;
                in_exam.insert(id);
            }
        }
        for id in in_exam {
            out.per_id.entry(id).or_default().toetsen += 1;
        }
    }
    for (naam, value) in &leerlijnen {
        let naam = naam.strip_suffix(".json").and_then(LeerlijnNaam::parse);
        let (Some(naam), Ok(leerlijn)) = (naam, Leerlijn::read(value)) else {
            out.compleet = false;
            continue;
        };
        for h in leerlijn.hoofdstukken {
            for id in h.items {
                out.per_id.entry(id).or_default().leerlijn.push(InLeerlijn {
                    lijst: naam.lijst.id(),
                    programma: naam.programma.clone(),
                    jaarlaag: h.jaarlaag.clone(),
                    periodes: h.periodes.clone(),
                    hoofdstuk: h.naam.clone(),
                });
            }
        }
    }
    let (opdrachten, all) = opdrachten(storage);
    out.compleet &= all;
    for o in &opdrachten {
        for id in links(o) {
            out.per_id.entry(id).or_default().opdrachten += 1;
        }
    }
    Ok(out)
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
    let mut out = Vec::new();
    let Ok(ids) = RelPath::parse("opdrachten").and_then(|dir| storage.list_dir(&dir, true)) else {
        return (out, false);
    };
    let mut all = true;
    for id in ids {
        // A folder that is no opdracht's does not count.
        let Ok(folder) = crate::opdracht_images::folder(&id) else {
            continue;
        };
        match folder
            .join("opdracht.json")
            .and_then(|r| storage.read_json(&r))
        {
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
    let used = gebruik(storage)?;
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

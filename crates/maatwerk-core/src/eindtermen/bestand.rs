// SPDX-License-Identifier: AGPL-3.0-or-later

//! The two files a sectie fills (`docs/reference/data-files-v3.md`, "Eindtermen en leerlijn
//! (1.5)"; M5 decisions 104-117): `eindtermen/<vak>_<soort>.json` with its onderwerpen and own
//! domeinen, and `leerlijn/<vak>_<soort>_<programma>.json` with its plan. Their names, their
//! content as types that keep unknown fields, and what is wrong with one.

use std::collections::{BTreeMap, BTreeSet};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::catalogue::{Catalogue, examenjaar, items};
use crate::error::{Error, Result};
use crate::ids::text_list;
use crate::paths::RelPath;
use crate::storage::Storage;
use crate::vakken::model::{Codes, OWN_PREFIX, is_own_key, last_jaarlaag};
use crate::vault::MAX_NAME_BYTES;

/// The folder of the lists.
pub const LIJST_DIR: &str = "eindtermen";
/// The folder of the leerlijnen.
pub const LEERLIJN_DIR: &str = "leerlijn";
/// What stands for the programme in the name of the leerlijn of a vak without one.
pub const EIGEN: &str = "eigen";

/// The first app version that knows these files and the links to them (M5 decision 107): an older
/// one would drop the onderwerpen of an opdracht it saves.
pub(crate) const MIN_APP_VERSION: &str = "1.5.0";

/// For which schoolsoorten a list or leerlijn is: the second part of its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Soort {
    VmboBb,
    VmboKb,
    /// Gl, with tl until the sectie splits them (M5 decision 109).
    VmboGl,
    VmboTl,
    Havo,
    /// Vwo and gymnasium.
    Vwo,
}

impl Soort {
    const ALL: [(Soort, &'static str); 6] = [
        (Soort::VmboBb, "vmbo-bb"),
        (Soort::VmboKb, "vmbo-kb"),
        (Soort::VmboGl, "vmbo-gl"),
        (Soort::VmboTl, "vmbo-tl"),
        (Soort::Havo, "havo"),
        (Soort::Vwo, "vwo"),
    ];

    pub fn key(self) -> &'static str {
        Soort::ALL.iter().find(|(s, _)| *s == self).unwrap().1
    }

    fn parse(key: &str) -> Option<Soort> {
        Some(Soort::ALL.iter().find(|(_, k)| *k == key)?.0)
    }

    /// The soort named after a schoolsoort. Tl may be in the file of gl: [`soort_van`].
    fn named_after(schoolsoort: &str) -> Option<Soort> {
        match schoolsoort {
            "Gymnasium" => Some(Soort::Vwo),
            s => Soort::parse(&s.to_lowercase()),
        }
    }

    /// The `schoolsoorten` a file of this soort may name; that of gl one of two.
    fn schoolsoorten(self) -> &'static [&'static [&'static str]] {
        match self {
            Soort::VmboBb => &[&["Vmbo-bb"]],
            Soort::VmboKb => &[&["Vmbo-kb"]],
            Soort::VmboGl => &[&["Vmbo-gl", "Vmbo-tl"], &["Vmbo-gl"]],
            Soort::VmboTl => &[&["Vmbo-tl"]],
            Soort::Havo => &[&["Havo"]],
            Soort::Vwo => &[&["Vwo", "Gymnasium"]],
        }
    }
}

/// Which list: `1025_vwo`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct LijstNaam {
    pub vak: String,
    pub soort: Soort,
}

/// Which leerlijn: `1025_vwo_wiskunde-b-vwo`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct LeerlijnNaam {
    pub lijst: LijstNaam,
    /// The id of a programme of the catalogue; `None` for a vak without one.
    pub programma: Option<String>,
}

fn is_vak(key: &str) -> bool {
    is_own_key(key) || (key.len() == 4 && key.bytes().all(|b| b.is_ascii_digit()))
}

fn is_slug(s: &str) -> bool {
    is_own_key(&format!("{OWN_PREFIX}{s}"))
}

/// `<dir>/<name>.json`; refuses a name that an encrypted folder cannot hold.
fn path(dir: &str, name: &str) -> Result<RelPath> {
    if name.len() + ".json".len() > MAX_NAME_BYTES {
        return Err(Error::InvalidArgument {
            message:
                "De code van dit vak is te lang om eindtermen of een leerlijn bij te bewaren. \
                      Geef het vak een kortere code (Instellingen › Vakken)."
                    .into(),
        });
    }
    RelPath::parse(&format!("{dir}/{name}.json"))
}

/// The name (without `.json`) of a file directly in `dir`.
fn stem_in<'a>(rel: &'a str, dir: &str) -> Option<&'a str> {
    rel.strip_prefix(dir)?
        .strip_prefix('/')?
        .strip_suffix(".json")
}

impl LijstNaam {
    pub fn parse(stem: &str) -> Option<LijstNaam> {
        let (vak, soort) = stem.split_once('_')?;
        is_vak(vak).then_some(())?;
        Some(LijstNaam {
            vak: vak.to_owned(),
            soort: Soort::parse(soort)?,
        })
    }

    /// From a path: only the exact name, so a file under another spelling is nobody's.
    pub fn of_path(rel: &str) -> Option<LijstNaam> {
        LijstNaam::parse(stem_in(rel, LIJST_DIR)?)
    }

    pub fn id(&self) -> String {
        format!("{}_{}", self.vak, self.soort.key())
    }

    pub fn path(&self) -> Result<RelPath> {
        path(LIJST_DIR, &self.id())
    }
}

impl LeerlijnNaam {
    pub fn parse(stem: &str) -> Option<LeerlijnNaam> {
        let (lijst, programma) = stem.rsplit_once('_')?;
        is_slug(programma).then_some(())?;
        Some(LeerlijnNaam {
            lijst: LijstNaam::parse(lijst)?,
            programma: (programma != EIGEN).then(|| programma.to_owned()),
        })
    }

    pub fn of_path(rel: &str) -> Option<LeerlijnNaam> {
        LeerlijnNaam::parse(stem_in(rel, LEERLIJN_DIR)?)
    }

    pub fn id(&self) -> String {
        format!(
            "{}_{}",
            self.lijst.id(),
            self.programma.as_deref().unwrap_or(EIGEN)
        )
    }

    pub fn path(&self) -> Result<RelPath> {
        path(LEERLIJN_DIR, &self.id())
    }
}

fn is_false(b: &bool) -> bool {
    !b
}

/// An onderwerp of the sectie.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Onderwerp {
    pub id: String,
    /// The subdomein it is under, or a domein without subdomeinen; of the catalogue or an own one.
    pub onder: String,
    pub naam: String,
    /// The suggestion it was loaded from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bron: Option<String>,
    /// The first one it was copied from ([`Onderwerp::sleutel`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub herkomst: Option<String>,
    /// Subdomeinen of the catalogue it prepares for (information only).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub bereidt_voor_op: Vec<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub archief: bool,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

impl Onderwerp {
    /// Two onderwerpen are "the same" when this is equal (M5 decision 105).
    pub fn sleutel(&self) -> &str {
        self.herkomst.as_deref().unwrap_or(&self.id)
    }
}

/// An own domein, or one of its subdomeinen (which has none itself).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct EigenDomein {
    pub id: String,
    pub naam: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subdomeinen: Option<Vec<EigenDomein>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub herkomst: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub archief: bool,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

impl EigenDomein {
    pub fn sleutel(&self) -> &str {
        self.herkomst.as_deref().unwrap_or(&self.id)
    }

    pub fn subs(&self) -> &[EigenDomein] {
        self.subdomeinen.as_deref().unwrap_or_default()
    }
}

/// What the sectie handled of one item of the catalogue.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Afgehandeld {
    /// This suggestion is not wanted.
    #[serde(default, skip_serializing_if = "is_false")]
    pub nieuw: bool,
    /// The last examenjaar that was handled at "Vervalt".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tm: Option<u16>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

/// `eindtermen/<vak>_<soort>.json`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Lijst {
    pub id: String,
    pub vak: String,
    pub schoolsoorten: Vec<String>,
    /// The own ones only.
    #[serde(default)]
    pub domeinen: Vec<EigenDomein>,
    #[serde(default)]
    pub onderwerpen: Vec<Onderwerp>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub afgehandeld: BTreeMap<String, Afgehandeld>,
    /// `_meta`, and what a later version adds.
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

/// A hoofdstuk in the plan, or a loose block of onderwerpen (no `naam`, M5 decision 111).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Hoofdstuk {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub naam: Option<String>,
    pub jaarlaag: String,
    /// One, or two consecutive.
    pub periodes: Vec<u8>,
    /// Onderwerpen, whole subdomeinen and whole domeinen.
    #[serde(default)]
    pub items: Vec<String>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

/// `leerlijn/<vak>_<soort>_<programma>.json`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Leerlijn {
    pub id: String,
    pub vak: String,
    pub schoolsoorten: Vec<String>,
    pub programma: Option<String>,
    #[serde(default)]
    pub hoofdstukken: Vec<Hoofdstuk>,
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

impl Lijst {
    pub fn read(value: &Value) -> serde_json::Result<Lijst> {
        Lijst::deserialize(value)
    }

    /// The ids of the own domeinen and subdomeinen.
    pub(super) fn eigen_items(&self) -> impl Iterator<Item = &EigenDomein> {
        self.domeinen
            .iter()
            .flat_map(|d| std::iter::once(d).chain(d.subs()))
    }

    /// Every id that this list gives out.
    pub(crate) fn ids(&self) -> impl Iterator<Item = &str> {
        self.eigen_items()
            .map(|d| d.id.as_str())
            .chain(self.onderwerpen.iter().map(|o| o.id.as_str()))
    }

    /// The same ids, each with what makes two of them "the same" (M5 decision 105).
    pub(super) fn sleutels(&self) -> impl Iterator<Item = (&str, &str)> {
        self.eigen_items()
            .map(|d| (d.id.as_str(), d.sleutel()))
            .chain(
                self.onderwerpen
                    .iter()
                    .map(|o| (o.id.as_str(), o.sleutel())),
            )
    }

    /// The name of an onderwerp or own domein, also of an archived one.
    pub fn naam_van(&self, id: &str) -> Option<&str> {
        self.onderwerpen
            .iter()
            .find(|o| o.id == id)
            .map(|o| o.naam.as_str())
            .or_else(|| {
                self.eigen_items()
                    .find(|d| d.id == id)
                    .map(|d| d.naam.as_str())
            })
    }

    /// The own domein that an own subdomein is in.
    pub(super) fn ouder_van(&self, id: &str) -> Option<&str> {
        self.domeinen
            .iter()
            .find(|d| d.subs().iter().any(|s| s.id == id))
            .map(|d| d.id.as_str())
    }
}

impl Leerlijn {
    pub fn read(value: &Value) -> serde_json::Result<Leerlijn> {
        Leerlijn::deserialize(value)
    }
}

/// A new id, as `opaqueId` in `ui/src/domain/v2.ts`: `<prefix>-<ms in base 36>-<random>`.
pub(super) fn new_id(prefix: &str) -> Result<String> {
    const DIGITS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let digit = |n: u64| char::from(DIGITS[(n % 36) as usize]);
    let mut ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64);
    let mut time = Vec::new();
    while ms > 0 {
        time.push(digit(ms));
        ms /= 36;
    }
    let time: String = time.into_iter().rev().collect();
    let mut bytes = [0u8; 6];
    getrandom::fill(&mut bytes).map_err(|_| Error::InvalidArgument {
        message: "Geen willekeurige getallen beschikbaar.".into(),
    })?;
    let random: String = bytes.iter().map(|b| digit(u64::from(*b))).collect();
    Ok(format!("{prefix}-{time}-{random}"))
}

/// Which file holds the list of a vak for a schoolsoort (M5 decision 109), and the schoolsoorten
/// of a new one. Gl and tl share one while the catalogue gives them the same programme, or none;
/// a shared list goes on when that changes, until the sectie splits it. With both names tl in
/// it (a split that stopped halfway), that of tl counts.
pub fn soort_van(
    storage: &Storage,
    catalogue: &Catalogue,
    vak: &str,
    codes: &Codes,
    schoolsoort: &str,
    schooljaar: &str,
) -> Result<Option<(Soort, Vec<String>)>> {
    let Some(named) = Soort::named_after(schoolsoort) else {
        return Ok(None);
    };
    let of = |soort: Soort, which: usize| {
        let list = soort.schoolsoorten()[which];
        Ok(Some((
            soort,
            list.iter().map(|s| (*s).to_owned()).collect(),
        )))
    };
    if !matches!(named, Soort::VmboGl | Soort::VmboTl) {
        return of(named, 0);
    }
    let read = |soort: Soort| -> Result<Option<Value>> {
        let naam = LijstNaam {
            vak: vak.to_owned(),
            soort,
        };
        storage.read_json(&naam.path()?)
    };
    let shared = if read(Soort::VmboTl)?.is_some() {
        false
    } else if let Some(gl) = read(Soort::VmboGl)? {
        text_list(gl.get("schoolsoorten")).contains(&"Vmbo-tl".to_owned())
    } else {
        gedeelde_leerlijn(storage, vak)? || share_programma(catalogue, codes, schooljaar)
    };
    match (named, shared) {
        (_, true) => of(Soort::VmboGl, 0),
        (Soort::VmboGl, false) => of(Soort::VmboGl, 1),
        (_, false) => of(Soort::VmboTl, 0),
    }
}

/// Whether a vak has a leerlijn for gl and tl together. It can be there before the list: a plan of
/// whole subdomeinen needs no onderwerpen.
pub(super) fn gedeelde_leerlijn(storage: &Storage, vak: &str) -> Result<bool> {
    for file in storage.list_dir(&RelPath::parse(LEERLIJN_DIR)?, false)? {
        let Some(naam) = file.strip_suffix(".json").and_then(LeerlijnNaam::parse) else {
            continue;
        };
        if naam.lijst.vak != vak || naam.lijst.soort != Soort::VmboGl {
            continue;
        }
        let value = storage.read_json(&naam.path()?)?.unwrap_or_default();
        if text_list(value.get("schoolsoorten")).contains(&"Vmbo-tl".to_owned()) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether gl and tl have the same programme in every jaarlaag, or none.
fn share_programma(catalogue: &Catalogue, codes: &Codes, schooljaar: &str) -> bool {
    (1..=last_jaarlaag("Vmbo-gl"))
        .filter_map(|j| examenjaar(schooljaar, &j.to_string(), "Vmbo-gl"))
        .all(|jaar| {
            let of = |s| catalogue.programma_of_laatste(codes, s, jaar);
            match (of("Vmbo-gl"), of("Vmbo-tl")) {
                (None, None) => true,
                (Some(a), Some(b)) => {
                    a.id == b.id && a.domeinen("Vmbo-gl") == b.domeinen("Vmbo-tl")
                }
                _ => false,
            }
        })
}

/// Id, vak and schoolsoorten against the file name.
fn head_problems(
    id: &str,
    vak: &str,
    schoolsoorten: &[String],
    expected_id: &str,
    naam: &LijstNaam,
    out: &mut Vec<String>,
) {
    if id != expected_id {
        out.push(format!(
            "id in het bestand is {id:?}, de bestandsnaam zegt {expected_id:?}"
        ));
    }
    if vak != naam.vak {
        out.push(format!(
            "vak in het bestand is {vak:?}, de bestandsnaam zegt {:?}",
            naam.vak
        ));
    }
    if !naam
        .soort
        .schoolsoorten()
        .iter()
        .any(|s| *s == schoolsoorten)
    {
        out.push(format!(
            "schoolsoorten {} horen niet bij een bestand voor {}",
            schoolsoorten.join(", "),
            naam.soort.key()
        ));
    }
}

fn doubles<'a>(ids: impl Iterator<Item = &'a str>, out: &mut Vec<String>) {
    let mut seen = BTreeSet::new();
    let mut told = BTreeSet::new();
    for id in ids {
        if !seen.insert(id) && told.insert(id) {
            out.push(format!("Id {id} staat er dubbel in"));
        }
    }
}

/// What is wrong in itself with the list in the file `naam`: errors in Gegevenscontrole, and a
/// write may not add one. An `onder` that this app's catalogue does not have is
/// [`onder_onbekend`]: a newer app may have it, so it never stops a save.
pub fn lijst_problems(naam: &LijstNaam, lijst: &Lijst) -> Vec<String> {
    let mut out = Vec::new();
    head_problems(
        &lijst.id,
        &lijst.vak,
        &lijst.schoolsoorten,
        &naam.id(),
        naam,
        &mut out,
    );
    doubles(lijst.ids(), &mut out);
    for o in &lijst.onderwerpen {
        let Some(own) = lijst.eigen_items().find(|d| d.id == o.onder) else {
            if lijst.onderwerpen.iter().any(|x| x.id == o.onder) {
                out.push(format!(
                    "Onderwerp {} staat onder {}, dat zelf een onderwerp is",
                    o.id, o.onder
                ));
            } else if o.onder.starts_with("dom-") || o.onder.starts_with("sub-") {
                out.push(format!(
                    "Onderwerp {} staat onder {}, dat niet bestaat",
                    o.id, o.onder
                ));
            }
            continue;
        };
        if !own.subs().is_empty() {
            out.push(format!(
                "Onderwerp {} staat onder domein {}, dat subdomeinen heeft",
                o.id, o.onder
            ));
        }
    }
    out
}

/// The onderwerpen under an item that is neither own nor in the catalogue of this app, or under a
/// domein that has subdomeinen there.
pub(crate) fn onder_onbekend(lijst: &Lijst) -> Vec<String> {
    lijst
        .onderwerpen
        .iter()
        .filter(|o| !o.onder.starts_with("dom-") && !o.onder.starts_with("sub-"))
        .filter_map(|o| match items().get(o.onder.as_str()) {
            None => Some(format!(
                "Onderwerp {} staat onder {}, dat niet bestaat",
                o.id, o.onder
            )),
            Some(item) if item.heeft_subdomeinen => Some(format!(
                "Onderwerp {} staat onder domein {}, dat subdomeinen heeft",
                o.id, item.code
            )),
            Some(_) => None,
        })
        .collect()
}

/// As [`lijst_problems`], for a leerlijn. Unknown items are no problem in itself.
pub fn leerlijn_problems(naam: &LeerlijnNaam, leerlijn: &Leerlijn) -> Vec<String> {
    let mut out = Vec::new();
    head_problems(
        &leerlijn.id,
        &leerlijn.vak,
        &leerlijn.schoolsoorten,
        &naam.id(),
        &naam.lijst,
        &mut out,
    );
    if leerlijn.programma != naam.programma {
        out.push(format!(
            "programma in het bestand is {}, de bestandsnaam zegt {}",
            leerlijn.programma.as_deref().unwrap_or("leeg"),
            naam.programma.as_deref().unwrap_or(EIGEN)
        ));
    }
    doubles(
        leerlijn.hoofdstukken.iter().map(|h| h.id.as_str()),
        &mut out,
    );
    for h in &leerlijn.hoofdstukken {
        let good = match h.periodes.as_slice() {
            [a] => *a > 0,
            [a, b] => *a > 0 && a.checked_add(1) == Some(*b),
            _ => false,
        };
        if !good {
            out.push(format!(
                "Hoofdstuk {}: kies één periode, of twee die op elkaar volgen",
                h.naam.as_deref().unwrap_or(&h.id)
            ));
        }
    }
    out
}

/// What is wrong with the content of a file of these two folders; `None` for another path.
pub(crate) fn problems(rel: &str, value: &Value) -> Option<Vec<String>> {
    let unreadable = |e: serde_json::Error| vec![format!("Onleesbare gegevens: {e}")];
    if let Some(naam) = LijstNaam::of_path(rel) {
        return Some(match Lijst::read(value) {
            Ok(l) => lijst_problems(&naam, &l),
            Err(e) => unreadable(e),
        });
    }
    let naam = LeerlijnNaam::of_path(rel)?;
    Some(match Leerlijn::read(value) {
        Ok(l) => leerlijn_problems(&naam, &l),
        Err(e) => unreadable(e),
    })
}

/// Before a write: whether `rel` is one of these files (it then raises `minAppVersion`), and a
/// refusal of content with a problem that is not in the file already. A restore from a snapshot is
/// free of that refusal, as of the edit locks: the file may not open, and then nothing is known.
pub(crate) fn check_write(storage: &Storage, rel: &RelPath, value: &Value) -> Result<bool> {
    let Some(found) = problems(rel.as_str(), value) else {
        return Ok(false);
    };
    if found.is_empty() || crate::locks::is_unlocked() {
        return Ok(true);
    }
    let known = storage
        .read_json(rel)
        .ok()
        .flatten()
        .and_then(|old| problems(rel.as_str(), &old))
        .unwrap_or_default();
    match found.into_iter().find(|p| !known.contains(p)) {
        Some(message) => Err(Error::InvalidArgument {
            message: format!("Niet opgeslagen: {message}."),
        }),
        None => Ok(true),
    }
}

/// Whether an opdracht, or a question of an exam, has onderwerpen. An empty list says nothing.
pub(crate) fn has_onderwerpen(item: &Value) -> bool {
    item.get("onderwerpen")
        .and_then(Value::as_array)
        .is_some_and(|a| !a.is_empty())
}

/// Whether an exam has something that 1.3 does not know (M5 decision 107): a question with
/// `type`, `opties` or `onderwerpen`, or an eleventh opgave, which 1.3 would renumber.
pub(crate) fn exam_needs_1_5(exam: &Value) -> bool {
    let set = |q: &Value, key: &str| q.get(key).is_some_and(|v| !v.is_null());
    let mode = exam.get("structureMode").and_then(Value::as_str);
    exam.get("questions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .any(|q| {
            set(q, "type")
                || set(q, "opties")
                || has_onderwerpen(q)
                || q.get("section")
                    .and_then(Value::as_str)
                    .is_some_and(|s| above_ten(s, mode))
        })
}

/// Whether an opgave label is that of an eleventh or later one, in the numbering of the exam
/// (`ui/src/domain/question-structure.ts`; without one: `roman`). At most 20 (M5 decision 73).
fn above_ten(label: &str, mode: Option<&str>) -> bool {
    match mode {
        Some("alpha") => label.parse::<u32>().is_ok_and(|n| n > 10),
        Some("alpha2") => matches!(label.as_bytes(), [b'K'..=b'Z']),
        Some("roman") | None => label.len() > 1 && label.starts_with('X'),
        _ => false,
    }
}

#[cfg(test)]
mod tests;

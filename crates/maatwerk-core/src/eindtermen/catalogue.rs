// SPDX-License-Identifier: AGPL-3.0-or-later

//! The examenprogramma catalogue (M5 decisions 36, 42, 43, 78): per programme its domeinen,
//! subdomeinen and eindtermen, shipped as `assets/eindtermen/programmas.json` (written by
//! `tools/eindtermen/examenprogramma.mjs` from SLO's dataset, CC BY 4.0). Read once, never written.
//!
//! A programme belongs to vakcodes and to columns of the vakcode table (`havo`, `vwo`; `bb`,
//! `kb`, `gl`, `tl`). Which one a group has follows from its examenjaar ([`examenjaar`]), so an old
//! and a new programme stand side by side for as long as both have cohorts.

use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::assets::EINDTERMEN_JSON;
use crate::vakken::catalogue::column_schoolsoorten;
use crate::vakken::model::{Codes, SCHOOLSOORTEN, last_jaarlaag};

/// Where an item is examined, as the law lays it down. A school may always add what is `Ce` to
/// its schoolexamen; `Both` means that the schoolexamen has to cover it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub enum Examen {
    #[serde(rename = "CE")]
    Ce,
    #[serde(rename = "SE")]
    Se,
    #[serde(rename = "CE+SE")]
    Both,
}

/// CE/SE as the file has it: one value, or one per column where they differ.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
enum PerSoort {
    All(Examen),
    Each(BTreeMap<String, Option<Examen>>),
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
struct RawEindterm {
    id: String,
    code: Option<String>,
    tekst: String,
    soorten: Option<Vec<String>>,
    examen: Option<PerSoort>,
}

/// A domein, or a subdomein (which has no `subdomeinen`).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
struct RawDomein {
    id: String,
    code: String,
    naam: String,
    #[serde(default)]
    keuze: bool,
    soorten: Option<Vec<String>>,
    examen: Option<PerSoort>,
    #[serde(default)]
    subdomeinen: Vec<RawDomein>,
    #[serde(default)]
    eindtermen: Vec<RawEindterm>,
}

/// One examenprogramma.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Programma {
    /// Our own id (`natuurkunde-vwo`), which stays when SLO's changes.
    pub id: String,
    pub naam: String,
    /// The vakcodes with this programme, of the table its columns are in.
    pub vakcodes: Vec<String>,
    /// The columns of the vakcode table it is for.
    pub soorten: Vec<String>,
    /// The first and last examenjaar; `None`: no limit is known.
    pub vanaf: Option<u16>,
    pub tm: Option<u16>,
    domeinen: Vec<RawDomein>,
}

/// An eindterm as one schoolsoort has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Eindterm<'a> {
    pub id: &'a str,
    /// The number (`16a`), for reading only; not every eindterm has one.
    pub code: Option<&'a str>,
    pub tekst: &'a str,
    /// `None`: not known.
    pub examen: Option<Examen>,
}

/// A domein or subdomein as one schoolsoort has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Domein<'a> {
    pub id: &'a str,
    /// `C`, `C2`; in the vmbo `K4`, `V1`.
    pub code: &'a str,
    pub naam: &'a str,
    /// One of the domeinen a school chooses from.
    pub keuze: bool,
    /// `None`: not known.
    pub examen: Option<Examen>,
    /// Empty in a subdomein, and in the vmbo.
    pub subdomeinen: Vec<Domein<'a>>,
    /// The eindtermen directly under it.
    pub eindtermen: Vec<Eindterm<'a>>,
}

/// Where the data comes from, for the attribution CC BY 4.0 asks for.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bron {
    pub dataset: String,
    pub maker: String,
    pub url: String,
    pub commit: String,
    pub release: String,
    pub licentie: String,
    pub licentie_url: String,
}

/// The shipped catalogue.
#[derive(Debug, Deserialize)]
pub struct Catalogue {
    pub bron: Bron,
    pub programmas: Vec<Programma>,
}

/// The catalogue, parsed on first use. The file is compiled in and checked by the tests, so a
/// parse error is a build defect.
pub fn catalogue() -> &'static Catalogue {
    static CATALOGUE: OnceLock<Catalogue> = OnceLock::new();
    CATALOGUE.get_or_init(|| parse(EINDTERMEN_JSON).expect("the shipped examenprogramma's parse"))
}

fn parse(json: &str) -> serde_json::Result<Catalogue> {
    serde_json::from_str(json)
}

/// The examenjaar of a group (M5 decision 43): the end year of its schooljaar (`2029-2030`) plus
/// the years left to the last jaarlaag of its schoolsoort. Vwo 4 in 2029-2030 has 2032. `None` for
/// a schoolsoort, schooljaar or jaarlaag that does not exist.
pub fn examenjaar(schooljaar: &str, jaarlaag: &str, schoolsoort: &str) -> Option<u16> {
    if !SCHOOLSOORTEN.contains(&schoolsoort) {
        return None;
    }
    let (from, to) = schooljaar.split_once('-')?;
    let (from, to): (u16, u16) = (from.parse().ok()?, to.parse().ok()?);
    let jaarlaag: u8 = jaarlaag.parse().ok()?;
    let last = last_jaarlaag(schoolsoort);
    if from.checked_add(1) != Some(to) || !(1..=last).contains(&jaarlaag) {
        return None;
    }
    to.checked_add(u16::from(last - jaarlaag))
}

/// The column of the vakcode table for a schoolsoort; Gymnasium has that of Vwo.
fn column(schoolsoort: &str) -> Option<&'static str> {
    ["havo", "vwo", "bb", "kb", "gl", "tl"]
        .into_iter()
        .find(|c| column_schoolsoorten(c).contains(&schoolsoort))
}

/// The code of a vak in the table a column is in.
fn code_of<'a>(codes: &'a Codes, column: &str) -> Option<&'a str> {
    match column {
        "havo" | "vwo" => codes.havo_vwo.as_deref(),
        _ => codes.vmbo.as_deref(),
    }
}

impl PerSoort {
    fn of(&self, column: &str) -> Option<Examen> {
        match self {
            PerSoort::All(e) => Some(*e),
            PerSoort::Each(m) => m.get(column).copied().flatten(),
        }
    }
}

/// A domein or subdomein, found by its id.
#[derive(Debug, Clone, Copy)]
pub struct Item<'a> {
    pub programma: &'a Programma,
    pub code: &'a str,
    pub naam: &'a str,
    /// The domein a subdomein is in.
    pub ouder: Option<&'a str>,
    pub heeft_subdomeinen: bool,
}

/// Every domein and subdomein of the shipped catalogue by its id; an id is in one programme only.
pub fn items() -> &'static HashMap<&'static str, Item<'static>> {
    static ITEMS: OnceLock<HashMap<&'static str, Item<'static>>> = OnceLock::new();
    ITEMS.get_or_init(|| catalogue().items())
}

/// Whether an item with this `soorten` (`None`: all of its programme) is for `column`.
fn is_for(soorten: Option<&Vec<String>>, column: &str) -> bool {
    soorten.is_none_or(|s| s.iter().any(|x| x == column))
}

fn domeinen_for<'a>(list: &'a [RawDomein], column: &str) -> Vec<Domein<'a>> {
    list.iter()
        .filter(|d| is_for(d.soorten.as_ref(), column))
        .map(|d| Domein {
            id: &d.id,
            code: &d.code,
            naam: &d.naam,
            keuze: d.keuze,
            examen: d.examen.as_ref().and_then(|e| e.of(column)),
            subdomeinen: domeinen_for(&d.subdomeinen, column),
            eindtermen: d
                .eindtermen
                .iter()
                .filter(|e| is_for(e.soorten.as_ref(), column))
                .map(|e| Eindterm {
                    id: &e.id,
                    code: e.code.as_deref(),
                    tekst: &e.tekst,
                    examen: e.examen.as_ref().and_then(|x| x.of(column)),
                })
                .collect(),
        })
        .collect()
}

impl Programma {
    /// Whether it is a programme of a vak with these codes.
    pub fn is_van(&self, codes: &Codes) -> bool {
        self.soorten
            .iter()
            .any(|s| code_of(codes, s).is_some_and(|code| self.vakcodes.iter().any(|c| c == code)))
    }

    /// The domeinen as `schoolsoort` has them: only its own eindtermen, with its CE/SE. Empty when
    /// the programme is not for it.
    pub fn domeinen(&self, schoolsoort: &str) -> Vec<Domein<'_>> {
        match column(schoolsoort) {
            Some(c) if self.soorten.iter().any(|s| s == c) => domeinen_for(&self.domeinen, c),
            _ => Vec::new(),
        }
    }

    fn has_examenjaar(&self, examenjaar: u16) -> bool {
        self.vanaf.is_none_or(|v| v <= examenjaar) && self.tm.is_none_or(|t| examenjaar <= t)
    }
}

impl Catalogue {
    /// The programme of a vak for a group with this schoolsoort and [`examenjaar`]. The vak is
    /// given by its codes and not by its key: natuurkunde has key `1023` and is `0173` in the vmbo.
    /// `None` for an own vak, and for a vak or examenjaar the catalogue does not have.
    pub fn programma(
        &self,
        codes: &Codes,
        schoolsoort: &str,
        examenjaar: u16,
    ) -> Option<&Programma> {
        self.van(codes, schoolsoort)
            .find(|p| p.has_examenjaar(examenjaar))
    }

    /// The programmes of a vak for a schoolsoort, of every examenjaar.
    fn van<'a>(
        &'a self,
        codes: &Codes,
        schoolsoort: &str,
    ) -> impl Iterator<Item = &'a Programma> + use<'a> {
        let column = column(schoolsoort);
        let code = column.and_then(|c| code_of(codes, c)).map(str::to_owned);
        self.programmas.iter().filter(move |p| {
            code.as_ref().is_some_and(|c| p.vakcodes.contains(c))
                && column.is_some_and(|c| p.soorten.iter().any(|s| s == c))
        })
    }

    /// [`Self::programma`], or the last one before it when the catalogue has none (yet) for this
    /// examenjaar, as wiskunde vmbo after 2029: what the screens show.
    pub fn programma_of_laatste(
        &self,
        codes: &Codes,
        schoolsoort: &str,
        examenjaar: u16,
    ) -> Option<&Programma> {
        self.programma(codes, schoolsoort, examenjaar).or_else(|| {
            self.van(codes, schoolsoort)
                .filter(|p| p.tm.is_some_and(|t| t < examenjaar))
                .max_by_key(|p| p.tm)
        })
    }

    /// The programmes that the jaarlagen of a schoolsoort have in `schooljaar`, each with its
    /// jaarlagen, that of the highest jaarlaag (the oldest cohort) first.
    pub fn programmas_in(
        &self,
        codes: &Codes,
        schoolsoort: &str,
        schooljaar: &str,
        jaarlagen: &[String],
    ) -> Vec<(&Programma, Vec<String>)> {
        let mut out: Vec<(&Programma, Vec<String>)> = Vec::new();
        for jaarlaag in (1..=last_jaarlaag(schoolsoort))
            .rev()
            .map(|j| j.to_string())
        {
            let programma = examenjaar(schooljaar, &jaarlaag, schoolsoort)
                .filter(|_| jaarlagen.contains(&jaarlaag))
                .and_then(|e| self.programma_of_laatste(codes, schoolsoort, e));
            let Some(programma) = programma else { continue };
            match out.iter_mut().find(|(p, _)| p.id == programma.id) {
                Some((_, j)) => j.insert(0, jaarlaag),
                None => out.push((programma, vec![jaarlaag])),
            }
        }
        out
    }

    /// Every domein and subdomein by its id.
    pub fn items<'a>(&'a self) -> HashMap<&'a str, Item<'a>> {
        let mut out = HashMap::new();
        for programma in &self.programmas {
            let mut add = |d: &'a RawDomein, ouder| {
                let item = Item {
                    programma,
                    code: &d.code,
                    naam: &d.naam,
                    ouder,
                    heeft_subdomeinen: !d.subdomeinen.is_empty(),
                };
                out.insert(d.id.as_str(), item);
            };
            for d in &programma.domeinen {
                add(d, None);
                for sub in &d.subdomeinen {
                    add(sub, Some(d.id.as_str()));
                }
            }
        }
        out
    }

    /// Whether two schoolsoorten have the same programme for a vak, item for item, so that they
    /// can share one list (M5 decisions 44 and 74): vwo and gymnasium, and gl and tl. `false` when
    /// one of them has none.
    pub fn same_programma(&self, codes: &Codes, a: &str, b: &str, examenjaar: u16) -> bool {
        match (
            self.programma(codes, a, examenjaar),
            self.programma(codes, b, examenjaar),
        ) {
            (Some(x), Some(y)) => x.id == y.id && x.domeinen(a) == y.domeinen(b),
            _ => false,
        }
    }
}

#[cfg(test)]
pub(super) mod tests;

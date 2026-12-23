// SPDX-License-Identifier: AGPL-3.0-or-later

//! The vak catalogue (M3 decisions 33, 34, 60, 61): Bijlage VI of the Regeling codetabellen vo,
//! vso en mbo, shipped as `assets/vakcodes/bijlage-vi.json` (written by
//! `tools/vakcodes/vakcodes.mjs`), and the hand-written pairs that cannot be combined
//! (`assets/vakcodes/niet-combineerbaar.json`). Read once, never written.

use std::collections::BTreeMap;
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::assets::{NIET_COMBINEERBAAR_JSON, VAKCODES_JSON};

/// The two vakcode tables of Bijlage VI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tabel {
    HavoVwo,
    Vmbo,
}

/// The section of the table a vak sits in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Groep {
    Algemeen,
    /// "Vakken waarvoor een individuele licentie van OCW vereist is" (and, in the havo/vwo
    /// table, the beproevingen that follow them).
    OcwLicentie,
    Bes,
    Beroepsgericht,
    Praktijkgericht,
}

/// The exam years of a vak for one column of the table; `None` where the cell is empty.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub struct Examenjaren {
    pub vanaf: Option<u16>,
    pub tm: Option<u16>,
    pub bezemklas: Option<u16>,
}

impl Examenjaren {
    /// The last year with an exam in this column (the bezemklas, else "t/m"); `None`: no end.
    pub fn last_exam_year(&self) -> Option<u16> {
        self.bezemklas.or(self.tm)
    }

    /// Whether this column has an exam in `exam_year` or later.
    fn current(&self, exam_year: u16) -> bool {
        self.last_exam_year().is_none_or(|last| last >= exam_year)
    }
}

/// One vak of the catalogue.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct CatalogueVak {
    /// The 4-digit vakcode.
    pub code: String,
    /// The legal name ("Wettelijke vaknaam").
    pub naam: String,
    pub roepnaam: String,
    pub afkorting: String,
    pub groep: Groep,
    /// The italic sub-heading in the vmbo table's beroepsgerichte vakken ("profielvak groen").
    #[serde(default)]
    pub kop: Option<String>,
    pub beproeving: bool,
    /// Per column of the table (`havo`, `vwo`; `bb`, `kb`, `gl`, `tl`) its exam years; a column
    /// is present only where the table gives the vak a code.
    pub soorten: BTreeMap<String, Examenjaren>,
    #[serde(skip, default = "default_tabel")]
    pub tabel: Tabel,
}

fn default_tabel() -> Tabel {
    Tabel::HavoVwo
}

/// The Maatwerk schoolsoorten a table column stands for. The vwo column counts for Vwo and
/// Gymnasium (M3 decision 34).
pub fn column_schoolsoorten(column: &str) -> &'static [&'static str] {
    match column {
        "havo" => &["Havo"],
        "vwo" => &["Vwo", "Gymnasium"],
        "bb" => &["Vmbo-bb"],
        "kb" => &["Vmbo-kb"],
        "gl" => &["Vmbo-gl"],
        "tl" => &["Vmbo-tl"],
        _ => &[],
    }
}

impl CatalogueVak {
    /// The Maatwerk schoolsoorten this vak has a code for, in display order.
    pub fn schoolsoorten(&self) -> Vec<&'static str> {
        super::model::SCHOOLSOORTEN
            .into_iter()
            .filter(|s| {
                self.soorten
                    .keys()
                    .any(|c| column_schoolsoorten(c).contains(s))
            })
            .collect()
    }

    /// Whether the vak is offered on `schoolsoort` (case-insensitive).
    pub fn offered_on(&self, schoolsoort: &str) -> bool {
        self.soorten.keys().any(|c| {
            column_schoolsoorten(c)
                .iter()
                .any(|s| s.eq_ignore_ascii_case(schoolsoort))
        })
    }

    /// The last exam year over all its columns; `None` when one of them has no end.
    pub fn last_exam_year(&self) -> Option<u16> {
        let years: Vec<Option<u16>> = self.soorten.values().map(|y| y.last_exam_year()).collect();
        if years.iter().any(Option::is_none) {
            None
        } else {
            years.into_iter().flatten().max()
        }
    }

    /// Whether some column still has an exam in `exam_year` or later. A vak that is not current
    /// is hidden in the picker unless the school uses it (M3 decision 33).
    pub fn is_current(&self, exam_year: u16) -> bool {
        self.soorten.values().any(|y| y.current(exam_year))
    }

    /// Behind "Meer tonen" in the picker (M3 decision 33): beproevingen, OCW-licence vakken and
    /// the vmbo beroepsgerichte vakken (a school has only a few of those).
    pub fn is_extra(&self) -> bool {
        self.beproeving || matches!(self.groep, Groep::OcwLicentie | Groep::Beroepsgericht)
    }
}

/// Where the catalogue comes from.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bron {
    pub regeling: String,
    pub bwb: String,
    /// The date the shipped version of Bijlage VI is in force from (`YYYY-MM-DD`).
    pub geldig_vanaf: String,
    pub url: String,
    pub xml: String,
}

/// A catalogue vak as the vakcodetabel dialog shows it (`VakCatalogue` in
/// `ui/src/domain/vak-catalogue.ts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VakRow {
    pub code: String,
    pub naam: String,
    pub roepnaam: String,
    pub afkorting: String,
    /// The Maatwerk schoolsoorten it has a code for.
    pub schoolsoorten: Vec<&'static str>,
    /// The first exam year when no column has one yet.
    pub vanaf: Option<u16>,
    pub laatste_examenjaar: Option<u16>,
    /// Behind "Meer tonen".
    pub extra: bool,
}

/// The catalogue as the UI gets it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogueView {
    pub bron: Bron,
    pub havo_vwo: Vec<VakRow>,
    pub vmbo: Vec<VakRow>,
    pub niet_combineerbaar: Vec<(String, String)>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Raw {
    bron: Bron,
    havo_vwo: Vec<CatalogueVak>,
    vmbo: Vec<CatalogueVak>,
}

#[derive(Debug, Deserialize)]
struct RawPairs {
    paren: Vec<[String; 2]>,
}

/// The shipped catalogue.
#[derive(Debug)]
pub struct Catalogue {
    pub bron: Bron,
    pub havo_vwo: Vec<CatalogueVak>,
    pub vmbo: Vec<CatalogueVak>,
    /// Vak pairs that never go together (M3 decision 61), each in both orders.
    not_combinable: Vec<(String, String)>,
}

/// The catalogue, parsed on first use. The files are compiled in and checked by the tests, so
/// a parse error is a build defect.
pub fn catalogue() -> &'static Catalogue {
    static CATALOGUE: OnceLock<Catalogue> = OnceLock::new();
    CATALOGUE.get_or_init(|| {
        parse(VAKCODES_JSON, NIET_COMBINEERBAAR_JSON).expect("the shipped vak catalogue parses")
    })
}

fn parse(vakcodes: &str, pairs: &str) -> serde_json::Result<Catalogue> {
    let raw: Raw = serde_json::from_str(vakcodes)?;
    let pairs: RawPairs = serde_json::from_str(pairs)?;
    let tag = |mut vs: Vec<CatalogueVak>, tabel| {
        for v in &mut vs {
            v.tabel = tabel;
        }
        vs
    };
    Ok(Catalogue {
        bron: raw.bron,
        havo_vwo: tag(raw.havo_vwo, Tabel::HavoVwo),
        vmbo: tag(raw.vmbo, Tabel::Vmbo),
        not_combinable: pairs
            .paren
            .into_iter()
            .flat_map(|[a, b]| [(a.clone(), b.clone()), (b, a)])
            .collect(),
    })
}

impl Catalogue {
    /// The vak with `code` in `tabel`.
    pub fn get(&self, tabel: Tabel, code: &str) -> Option<&CatalogueVak> {
        let list = match tabel {
            Tabel::HavoVwo => &self.havo_vwo,
            Tabel::Vmbo => &self.vmbo,
        };
        list.iter().find(|v| v.code == code)
    }

    /// The vak with `code`, the havo/vwo table first (the key rule of M3 decision 34).
    pub fn find(&self, code: &str) -> Option<&CatalogueVak> {
        self.get(Tabel::HavoVwo, code)
            .or_else(|| self.get(Tabel::Vmbo, code))
    }

    /// Every vak of both tables, havo/vwo first.
    pub fn all(&self) -> impl Iterator<Item = &CatalogueVak> {
        self.havo_vwo.iter().chain(&self.vmbo)
    }

    /// Whether two vakcodes may be combined (M3 decision 61); the fixed list only, the check on
    /// the year's groups is the caller's.
    pub fn combinable(&self, a: &str, b: &str) -> bool {
        !self.not_combinable.iter().any(|(x, y)| x == a && y == b)
    }

    /// What the admin's and the bestuur's screens show of it.
    pub fn view(&self) -> CatalogueView {
        let rows = |list: &[CatalogueVak]| {
            list.iter()
                .map(|v| VakRow {
                    code: v.code.clone(),
                    naam: v.naam.clone(),
                    roepnaam: v.roepnaam.clone(),
                    afkorting: v.afkorting.clone(),
                    schoolsoorten: v.schoolsoorten(),
                    // `None` sorts first: one column without a start has always had exams.
                    vanaf: v.soorten.values().map(|y| y.vanaf).min().flatten(),
                    laatste_examenjaar: v.last_exam_year(),
                    extra: v.is_extra(),
                })
                .collect()
        };
        CatalogueView {
            bron: self.bron.clone(),
            havo_vwo: rows(&self.havo_vwo),
            vmbo: rows(&self.vmbo),
            niet_combineerbaar: self
                .not_combinable_pairs()
                .map(|(a, b)| (a.to_owned(), b.to_owned()))
                .collect(),
        }
    }

    /// The fixed list of pairs that cannot be combined, each pair once.
    pub fn not_combinable_pairs(&self) -> impl Iterator<Item = (&str, &str)> {
        self.not_combinable
            .iter()
            .step_by(2)
            .map(|(a, b)| (a.as_str(), b.as_str()))
    }
}

#[cfg(test)]
mod tests;

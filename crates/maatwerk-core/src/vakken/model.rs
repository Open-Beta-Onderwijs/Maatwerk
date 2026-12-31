// SPDX-License-Identifier: AGPL-3.0-or-later

//! The vakken and secties of a school as `school.json` keeps them from 1.3
//! (`docs/reference/data-files-v3.md` "Vakken (1.3)"; M3 decisions 32-39, 43, 53, 57, 61).
//!
//! `vakken` maps a vak key to a [`Vak`]; `secties.<key>` holds the [`Sectie`] with its vakken in
//! order. A vak names no sectie itself: the lists of the secties are the one source. Reading is
//! lenient (an unusable entry is left out, [`problems`] reports it).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::catalogue::{CatalogueVak, Tabel, catalogue};

/// The schoolsoorten in the order of the UI (`ui/src/domain/schoolsoort.ts`).
pub const SCHOOLSOORTEN: [&str; 7] = [
    "Vmbo-bb",
    "Vmbo-kb",
    "Vmbo-gl",
    "Vmbo-tl",
    "Havo",
    "Vwo",
    "Gymnasium",
];

/// What the key of an own vak starts with (M3 decision 37).
pub const OWN_PREFIX: &str = "x-";

/// The longest code for a new own vak: the names of its files with eindtermen and leerlijn have to
/// fit (`crate::eindtermen::bestand`). One of before 1.5 may be longer.
pub const MAX_OWN_KEY: usize = 40;

/// The legal codes of a vak, one per table of Bijlage VI; an own vak has none.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Codes {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub havo_vwo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vmbo: Option<String>,
}

impl Codes {
    fn is_empty(&self) -> bool {
        self.havo_vwo.is_none() && self.vmbo.is_none()
    }

    /// The key these codes give a vak (M3 decision 34): the havo/vwo code, else the vmbo code.
    pub fn key(&self) -> Option<&str> {
        self.havo_vwo.as_deref().or(self.vmbo.as_deref())
    }

    /// Each code with its table.
    fn each(&self) -> impl Iterator<Item = (Tabel, &str)> {
        [
            (Tabel::HavoVwo, self.havo_vwo.as_deref()),
            (Tabel::Vmbo, self.vmbo.as_deref()),
        ]
        .into_iter()
        .filter_map(|(t, c)| Some((t, c?)))
    }
}

/// One vak of the school: `school.json` `vakken.<key>`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Vak {
    pub naam: String,
    #[serde(skip_serializing_if = "Codes::is_empty")]
    pub codes: Codes,
    /// `"1"`-`"6"`.
    pub jaarlagen: Vec<String>,
    pub schoolsoorten: Vec<String>,
    /// The badge letter (M3 decision 40), one of A-Z; only needed next to another vak.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub letter: Option<String>,
    /// The names a CSV import knows the vak by, besides `naam` and the codes.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub csv: Vec<String>,
}

impl Vak {
    fn shares_jaarlaag(&self, other: &Vak) -> bool {
        self.jaarlagen.iter().any(|j| other.jaarlagen.contains(j))
    }

    fn shares_schoolsoort(&self, other: &Vak) -> bool {
        self.schoolsoorten
            .iter()
            .any(|s| other.schoolsoorten.contains(s))
    }
}

/// What a sectie always takes together (M3 decision 43), in every jaarlaag.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Combinaties {
    pub schoolsoorten: Vec<Vec<String>>,
    /// Vak keys.
    pub vakken: Vec<Vec<String>>,
}

/// One sectie: `school.json` `secties.<key>`, next to its `voorzitter`, `secretaris` and `gast`
/// (`crate::rights`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Sectie {
    pub naam: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub emoji: Option<String>,
    /// The keys of its vakken, in the order of the lists and filters.
    pub vakken: Vec<String>,
    pub combinaties: Combinaties,
    /// `false`: derived by the migration, the bestuur sees the notice (M3 decision 52).
    pub combinaties_bevestigd: bool,
}

/// The vakken and secties of the school.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SchoolVakken {
    pub vakken: BTreeMap<String, Vak>,
    pub secties: BTreeMap<String, Sectie>,
}

impl SchoolVakken {
    /// From the value of `school.json`; empty for a school of 1.2 (no `vakken`).
    pub fn read(school: &Value) -> SchoolVakken {
        fn entries<T: serde::de::DeserializeOwned>(v: Option<&Value>) -> BTreeMap<String, T> {
            v.and_then(Value::as_object)
                .into_iter()
                .flatten()
                .filter_map(|(k, v)| Some((k.clone(), T::deserialize(v).ok()?)))
                .collect()
        }
        if !has_vakken(school) {
            return SchoolVakken::default();
        }
        SchoolVakken {
            vakken: entries(school.get("vakken")),
            secties: entries(school.get("secties")),
        }
    }

    /// The key of the sectie that has the vak.
    pub fn sectie_of(&self, vak: &str) -> Option<&str> {
        self.secties
            .iter()
            .find(|(_, s)| s.vakken.iter().any(|v| v == vak))
            .map(|(k, _)| k.as_str())
    }

    /// The vakken of a sectie with their keys, in its order.
    pub fn vakken_of<'a>(&'a self, sectie: &str) -> Vec<(&'a str, &'a Vak)> {
        self.secties
            .get(sectie)
            .into_iter()
            .flat_map(|s| &s.vakken)
            .filter_map(|k| Some((k.as_str(), self.vakken.get(k)?)))
            .collect()
    }

    /// The schoolsoorten of a sectie: those of its vakken (M3 decision 39), in display order.
    pub fn schoolsoorten_of(&self, sectie: &str) -> Vec<&'static str> {
        let vakken = self.vakken_of(sectie);
        SCHOOLSOORTEN
            .into_iter()
            .filter(|s| {
                vakken
                    .iter()
                    .any(|(_, v)| v.schoolsoorten.iter().any(|x| x == s))
            })
            .collect()
    }
}

/// What is wrong with the `vak` of a group or the `vakken` of an exam of `sectie` (M3 decision
/// 58): each is a vak of that sectie.
pub(crate) fn item_problems(model: &SchoolVakken, sectie: &str, vakken: &[&str]) -> Vec<String> {
    vakken
        .iter()
        .filter_map(|vak| match model.sectie_of(vak) {
            Some(s) if s == sectie => None,
            Some(s) => Some(format!("Vak {vak} hoort bij sectie {s}, niet bij {sectie}")),
            None => Some(format!("Vak {vak} hoort bij geen sectie")),
        })
        .collect()
}

/// Whether `school.json` has the vakken of 1.3.
pub fn has_vakken(school: &Value) -> bool {
    school.get("vakken").is_some()
}

/// The secties of a school before 1.3, and of one that has none yet.
pub const DEFAULT_SECTIES: [&str; 4] = ["nat", "bio", "schk", "wi"];

/// The keys of the school's secties (score folders, the vakken of an admin): those of a 1.3
/// `school.json`, else [`DEFAULT_SECTIES`]. Before 1.3 `secties` names only the ones with a
/// bestuur or a gast, so it is not the list.
pub fn sectie_keys(school: Option<&Value>) -> Vec<String> {
    let keys: Vec<String> = school
        .filter(|s| has_vakken(s))
        .and_then(|s| s.get("secties"))
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .map(|(key, _)| key.clone())
        .filter(|key| is_sectie_key(key))
        .collect();
    if keys.is_empty() {
        DEFAULT_SECTIES.map(str::to_owned).to_vec()
    } else {
        keys
    }
}

/// An own vak's key: `x-` and lower-case letters, digits and inner hyphens.
pub fn is_own_key(key: &str) -> bool {
    key.strip_prefix(OWN_PREFIX).is_some_and(is_slug)
}

/// A key for a sectie: lower-case letters, digits and inner hyphens, and safe as the name of the
/// score folder (`<year>/scores/<key>/`).
pub fn is_sectie_key(key: &str) -> bool {
    is_slug(key) && crate::paths::RelPath::parse(key).is_ok()
}

fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && !s.starts_with('-')
        && !s.ends_with('-')
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// The last jaarlaag of a schoolsoort.
pub(crate) fn last_jaarlaag(schoolsoort: &str) -> u8 {
    match schoolsoort {
        "Havo" => 5,
        "Vwo" | "Gymnasium" => 6,
        _ => 4,
    }
}

/// Everything wrong with the `vakken` and `secties` of a `school.json`, in Dutch (the admin sees
/// it); empty for a school of 1.2.
pub fn problems(school: &Value) -> Vec<String> {
    let mut out = Vec::new();
    if !has_vakken(school) {
        return out;
    }
    unreadable::<Vak>(school, "vakken", "Vak", &mut out);
    unreadable::<Sectie>(school, "secties", "Sectie", &mut out);
    let model = SchoolVakken::read(school);
    for (key, vak) in &model.vakken {
        vak_problems(key, vak, &mut out);
    }
    let mut owner: BTreeMap<&str, &str> = BTreeMap::new();
    for (key, sectie) in &model.secties {
        if !is_sectie_key(key) {
            out.push(format!("Sectie {key}: ongeldige sleutel"));
        }
        if sectie.naam.trim().is_empty() {
            out.push(format!("Sectie {key}: geen naam"));
        }
        for vak in &sectie.vakken {
            if !model.vakken.contains_key(vak) {
                out.push(format!("Sectie {key}: vak {vak} bestaat niet"));
            }
            if let Some(first) = owner.insert(vak, key) {
                out.push(if first == key {
                    format!("Sectie {key}: vak {vak} staat er dubbel in")
                } else {
                    format!("Vak {vak} hoort bij twee secties: {first} en {key}")
                });
            }
        }
        letter_problems(&model, key, &mut out);
        combination_problems(&model, key, &sectie.combinaties, &mut out);
    }
    out
}

/// The settings of 1.5 and 1.6 in a `school.json` that this app cannot use: they count as absent.
pub(crate) fn instelling_problems(school: &Value) -> Vec<String> {
    let mut out = Vec::new();
    if let Some(p) = school.get("periodes")
        && !p.as_u64().is_some_and(|n| (1..=5).contains(&n))
    {
        out.push("Het aantal periodes is geen getal van 1 tot 5".to_owned());
    }
    let secties = school.get("secties").and_then(Value::as_object);
    for (key, sectie) in secties.into_iter().flatten() {
        if let Some(t) = sectie.get("onderwerpTelling")
            && !matches!(t.as_str(), Some("verdeeld" | "vol"))
        {
            out.push(format!("Sectie {key}: onbekende onderwerptelling {t}"));
        }
        let Some(per_vak) = sectie.get("taxonomie") else {
            continue;
        };
        let Some(per_vak) = per_vak.as_object() else {
            out.push(format!("Sectie {key}: \"taxonomie\" is geen object"));
            continue;
        };
        for (vak, t) in per_vak {
            if !matches!(t.as_str(), Some("obit" | "bloom" | "geen")) {
                out.push(format!(
                    "Sectie {key}: onbekende taxonomie {t} voor vak {vak}"
                ));
            }
        }
    }
    out
}

/// The number of periodes of the school (M5 decision 49); 5 without a usable setting.
pub fn periodes(school: &Value) -> u8 {
    school
        .get("periodes")
        .and_then(Value::as_u64)
        .filter(|n| (1..=5).contains(n))
        .map_or(5, |n| n as u8)
}

fn unreadable<T: serde::de::DeserializeOwned>(
    school: &Value,
    field: &str,
    what: &str,
    out: &mut Vec<String>,
) {
    let empty = Map::new();
    let map = match school.get(field) {
        None => &empty,
        Some(Value::Object(map)) => map,
        Some(_) => {
            out.push(format!("\"{field}\" is geen object"));
            &empty
        }
    };
    for (key, value) in map {
        if T::deserialize(value).is_err() {
            out.push(format!("{what} {key}: onleesbare gegevens"));
        }
    }
}

fn vak_problems(key: &str, vak: &Vak, out: &mut Vec<String>) {
    let mut push = |text: String| out.push(format!("Vak {key}: {text}"));
    if vak.naam.trim().is_empty() {
        push("geen naam".into());
    }
    // The key (M3 decision 34) and the codes.
    match vak.codes.key() {
        None if !is_own_key(key) => {
            push("een vak zonder vakcode heeft een eigen code (x-…)".into());
        }
        Some(code) if code != key => push(format!("de sleutel hoort {code} te zijn")),
        _ => {}
    }
    let mut rows: Vec<&CatalogueVak> = Vec::new();
    for (tabel, code) in vak.codes.each() {
        match catalogue().get(tabel, code) {
            Some(row) => rows.push(row),
            None => push(format!("vakcode {code} staat niet in de vakcodetabel")),
        }
    }
    // Schoolsoorten: known, and offered by one of the codes (M3 decision 38).
    if vak.schoolsoorten.is_empty() {
        push("geen schoolsoorten".into());
    }
    let known = |s: &str| SCHOOLSOORTEN.contains(&s);
    for s in &vak.schoolsoorten {
        if !known(s) {
            push(format!("onbekende schoolsoort {s}"));
        } else if !rows.is_empty() && !rows.iter().any(|r| r.offered_on(s)) {
            push(format!("{} bestaat niet op {s}", rows[0].naam));
        }
    }
    // Jaarlagen: 1-6, and no further than the longest of its schoolsoorten goes.
    if vak.jaarlagen.is_empty() {
        push("geen jaarlagen".into());
    }
    let last = vak
        .schoolsoorten
        .iter()
        .filter(|s| known(s))
        .map(|s| last_jaarlaag(s))
        .max()
        .unwrap_or(6);
    for j in &vak.jaarlagen {
        match j.as_str() {
            "1" | "2" | "3" | "4" | "5" | "6" if j.as_bytes()[0] - b'0' <= last => {}
            "1" | "2" | "3" | "4" | "5" | "6" => push(format!(
                "jaarlaag {j} bestaat niet op {}",
                vak.schoolsoorten.join(", ")
            )),
            _ => push(format!("onbekende jaarlaag {j}")),
        }
    }
    if let Some(letter) = &vak.letter
        && !(letter.len() == 1 && letter.as_bytes()[0].is_ascii_uppercase())
    {
        push(format!("de badgeletter {letter:?} is geen letter A-Z"));
    }
}

/// Two vakken of a sectie in the same jaarlaag have different badge letters. Without a letter is
/// fine as long as they also differ in schoolsoort (the badge says that too).
fn letter_problems(model: &SchoolVakken, sectie: &str, out: &mut Vec<String>) {
    let vakken = model.vakken_of(sectie);
    for (i, (ka, a)) in vakken.iter().enumerate() {
        for (kb, b) in &vakken[i + 1..] {
            if ka == kb || !a.shares_jaarlaag(b) {
                continue;
            }
            match (&a.letter, &b.letter) {
                (Some(x), Some(y)) if x == y => out.push(format!(
                    "Sectie {sectie}: {} en {} hebben dezelfde badgeletter {x}",
                    a.naam, b.naam
                )),
                (None, None) if a.shares_schoolsoort(b) => out.push(format!(
                    "Sectie {sectie}: {} en {} hebben geen badgeletter",
                    a.naam, b.naam
                )),
                _ => {}
            }
        }
    }
}

/// What is wrong with `combinaties` as those of `sectie` (M3 decisions 43, 53, 61). The check on
/// the students of the current year is the picker's.
pub(crate) fn combination_problems(
    model: &SchoolVakken,
    sectie: &str,
    combinaties: &Combinaties,
    out: &mut Vec<String>,
) {
    let mut push = |text: String| out.push(format!("Sectie {sectie}: {text}"));
    let naam = |k: &str| {
        model
            .vakken
            .get(k)
            .map_or_else(|| k.to_owned(), |v| v.naam.clone())
    };
    let soorten = model.schoolsoorten_of(sectie);
    for (what, sets) in [
        ("schoolsoorten", &combinaties.schoolsoorten),
        ("vakken", &combinaties.vakken),
    ] {
        let mut seen: Vec<&str> = Vec::new();
        for set in sets {
            if set.len() < 2 {
                push(format!("een combinatie van {what} heeft er minstens twee"));
            }
            for item in set {
                if seen.contains(&item.as_str()) {
                    push(format!("{} zit in twee combinaties", naam(item)));
                }
                seen.push(item);
            }
        }
    }
    for s in combinaties.schoolsoorten.iter().flatten() {
        if !soorten.contains(&s.as_str()) {
            push(format!("schoolsoort {s} hoort niet bij deze sectie"));
        }
    }
    for set in &combinaties.vakken {
        for (i, a) in set.iter().enumerate() {
            if model.sectie_of(a) != Some(sectie) {
                push(format!("vak {} hoort niet bij deze sectie", naam(a)));
            }
            for b in set[i + 1..].iter().filter(|b| *b != a) {
                if !catalogue().combinable(a, b) {
                    push(format!(
                        "{} en {} gaan niet samen: een leerling kan beide volgen",
                        naam(a),
                        naam(b)
                    ));
                } else if let (Some(va), Some(vb)) = (model.vakken.get(a), model.vakken.get(b))
                    && !va.shares_jaarlaag(vb)
                {
                    push(format!(
                        "{} en {} gaan niet samen: andere jaarlagen",
                        va.naam, vb.naam
                    ));
                }
            }
        }
    }
}

#[cfg(test)]
mod tests;

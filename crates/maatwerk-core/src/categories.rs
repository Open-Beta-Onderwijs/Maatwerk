// SPDX-License-Identifier: AGPL-3.0-or-later

//! The category of a group or exam (M3 decisions 40, 42, 43, 54, 63, 77, 80): schoolsoorten +
//! jaarlaag + vakken, joined by the combinations of the sectie; its heading and the exam badge.
//! `ui/src/domain/categories.ts` does the same; `tests/golden/logic/categories.json` holds both
//! to one answer.

use std::cmp::Ordering;

use crate::vakken::model::{SCHOOLSOORTEN, SchoolVakken, Sectie};

/// What a group or exam says about itself.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Item {
    pub jaarlaag: String,
    pub schoolsoorten: Vec<String>,
    /// Vak keys; empty: unknown (M3 decision 63).
    pub vakken: Vec<String>,
}

/// A category. Two items are in the same one when these are equal ([`Categorie::key`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Categorie {
    pub jaarlaag: String,
    /// In display order.
    pub schoolsoorten: Vec<String>,
    /// The schoolsoorten are a combination ("&"), not one group with several ("/").
    pub samen: bool,
    /// Vak keys in the order of the sectie.
    pub vakken: Vec<String>,
}

/// The combination that holds every one of `items`.
fn combination<'a>(sets: &'a [Vec<String>], items: &[String]) -> Option<&'a Vec<String>> {
    sets.iter()
        .find(|set| !items.is_empty() && items.iter().all(|i| set.contains(i)))
}

/// `items` once each, in the order of `order`; what `order` does not have goes last.
fn ordered(items: &[String], order: &[&str]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for i in items {
        if !out.contains(i) {
            out.push(i.clone());
        }
    }
    out.sort_by_key(|i| position(i, order));
    out
}

fn position(item: &str, order: &[&str]) -> usize {
    order.iter().position(|o| *o == item).unwrap_or(order.len())
}

fn vak_order<'a>(model: &'a SchoolVakken, sectie: &str) -> Vec<&'a str> {
    model
        .secties
        .get(sectie)
        .map(|s: &Sectie| s.vakken.iter().map(String::as_str).collect())
        .unwrap_or_default()
}

/// Whether the vak shows in this jaarlaag: the sectie has several vakken in it (M3 decision 42).
fn shows_vak(model: &SchoolVakken, sectie: &str, jaarlaag: &str) -> bool {
    model
        .vakken_of(sectie)
        .iter()
        .filter(|(_, v)| v.jaarlagen.iter().any(|j| j == jaarlaag))
        .count()
        > 1
}

/// The category of `item` in `sectie`. An item joins a combination only when all its
/// schoolsoorten (vakken) are in it (M3 decision 43). A vak of the combination that is not
/// taught in this jaarlaag on these schoolsoorten stays out (no wiskunde C on havo).
pub fn categorie(model: &SchoolVakken, sectie: &str, item: &Item) -> Categorie {
    let empty = Sectie::default();
    let s = model.secties.get(sectie).unwrap_or(&empty);
    let soorten = combination(&s.combinaties.schoolsoorten, &item.schoolsoorten);
    let schoolsoorten = ordered(soorten.unwrap_or(&item.schoolsoorten), &SCHOOLSOORTEN);
    let taught = |key: &String| {
        item.vakken.contains(key)
            || model.vakken.get(key).is_some_and(|v| {
                v.jaarlagen.contains(&item.jaarlaag)
                    && v.schoolsoorten.iter().any(|x| schoolsoorten.contains(x))
            })
    };
    let vakken: Vec<String> = combination(&s.combinaties.vakken, &item.vakken)
        .unwrap_or(&item.vakken)
        .iter()
        .filter(|k| taught(k))
        .cloned()
        .collect();
    Categorie {
        jaarlaag: item.jaarlaag.clone(),
        schoolsoorten,
        samen: soorten.is_some(),
        vakken: ordered(&vakken, &vak_order(model, sectie)),
    }
}

impl Categorie {
    /// A stable key within a year and sectie: `4|Vwo+Gymnasium|1024+1026`.
    pub fn key(&self) -> String {
        format!(
            "{}|{}|{}",
            self.jaarlaag,
            self.schoolsoorten.join("+"),
            self.vakken.join("+")
        )
    }

    /// The Dutch heading: "Vwo & gymnasium 4 wiskunde A & wiskunde C", "Havo / vwo 1".
    pub fn heading(&self, model: &SchoolVakken, sectie: &str) -> String {
        let joiner = if self.samen { " & " } else { " / " };
        let soorten: Vec<String> = self
            .schoolsoorten
            .iter()
            .enumerate()
            .map(|(i, s)| if i == 0 { s.clone() } else { s.to_lowercase() })
            .collect();
        let mut out = if soorten.is_empty() {
            "Klas".to_owned()
        } else {
            soorten.join(joiner)
        };
        out.push(' ');
        out.push_str(&self.jaarlaag);
        if shows_vak(model, sectie, &self.jaarlaag) {
            let names: Vec<String> = self
                .vakken
                .iter()
                .map(|k| {
                    model
                        .vakken
                        .get(k)
                        .map_or_else(|| k.clone(), |v| in_sentence(&v.naam))
                })
                .collect();
            out.push(' ');
            if names.is_empty() {
                out.push_str("vak onbekend");
            } else {
                out.push_str(&names.join(" & "));
            }
        }
        out
    }

    /// The exam badge: schoolsoort letters, jaarlaag, vak letters, number, and `-H` for a resit
    /// (`suffix` `H`). `vakken` are those of the exam's chosen groups (M3 decision 54);
    /// `volgnummer` is jaarlaag × 100 + the sequence (M3 decision 77), another number is shown
    /// as it is.
    pub fn badge(
        &self,
        model: &SchoolVakken,
        sectie: &str,
        vakken: &[String],
        volgnummer: i64,
        suffix: Option<&str>,
    ) -> String {
        let mut out: String = self
            .schoolsoorten
            .iter()
            .map(|s| soort_letters(s))
            .collect();
        let sequence = self
            .jaarlaag
            .parse::<i64>()
            .ok()
            .map(|j| volgnummer - j * 100)
            .filter(|n| *n >= 1);
        match sequence {
            Some(n) => {
                out.push_str(&self.jaarlaag);
                if shows_vak(model, sectie, &self.jaarlaag) {
                    for key in ordered(vakken, &vak_order(model, sectie)) {
                        out.push_str(
                            model
                                .vakken
                                .get(&key)
                                .and_then(|v| v.letter.as_deref())
                                .unwrap_or_default(),
                        );
                    }
                }
                out.push_str(&format!("{n:02}"));
            }
            None => out.push_str(&volgnummer.to_string()),
        }
        if let Some(s) = suffix {
            out.push('-');
            out.push_str(s);
        }
        out
    }

    /// The order of the headings: jaarlaag, schoolsoort, vak (M3 decision 42). An unknown vak
    /// goes last in its jaarlaag and schoolsoort.
    pub fn compare(&self, other: &Categorie, model: &SchoolVakken, sectie: &str) -> Ordering {
        let order = vak_order(model, sectie);
        let rank = |c: &Categorie| {
            let of = |items: &[String], order: &[&str]| -> Vec<usize> {
                items.iter().map(|i| position(i, order)).collect()
            };
            let vakken = of(&c.vakken, &order);
            (
                c.jaarlaag.parse::<u32>().unwrap_or(u32::MAX),
                of(&c.schoolsoorten, &SCHOOLSOORTEN),
                vakken.is_empty(),
                vakken,
            )
        };
        rank(self).cmp(&rank(other))
    }
}

fn soort_letters(schoolsoort: &str) -> &'static str {
    match schoolsoort {
        "Vmbo-bb" => "BB",
        "Vmbo-kb" => "KB",
        "Vmbo-gl" => "GL",
        "Vmbo-tl" => "TL",
        "Havo" => "H",
        "Vwo" => "V",
        "Gymnasium" => "G",
        _ => "",
    }
}

/// How the names of languages start: they keep their capital inside a sentence.
const PROPER: [&str; 16] = [
    "Arab",
    "Chine",
    "Duits",
    "Engels",
    "Frans",
    "Fries",
    "Griek",
    "Hebreeuws",
    "Italiaans",
    "Latijn",
    "Nederlands",
    "Papiament",
    "Portuge",
    "Russisch",
    "Spaans",
    "Turks",
];

/// A vak name after the jaarlaag: "Wiskunde A" -> "wiskunde A"; a language ("Latijn onderbouw")
/// and an abbreviation ("CKV", "NaSk 1") keep their capital.
fn in_sentence(naam: &str) -> String {
    let mut chars = naam.chars();
    let Some(first) = chars.next() else {
        return String::new();
    };
    let abbreviation = chars
        .clone()
        .take_while(|c| !c.is_whitespace())
        .any(char::is_uppercase);
    if abbreviation || PROPER.iter().any(|p| naam.starts_with(p)) {
        return naam.to_owned();
    }
    first.to_lowercase().chain(chars).collect()
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::*;
    use crate::ids::text_list;

    fn golden() -> Value {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../tests/golden/logic/categories.json");
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    fn item(v: &Value) -> Item {
        Item {
            jaarlaag: v["jaarlaag"].as_str().unwrap().to_owned(),
            schoolsoorten: text_list(v.get("schoolsoorten")),
            vakken: text_list(v.get("vakken")),
        }
    }

    #[test]
    fn categories_match_the_shared_golden() {
        let g = golden();
        let model = SchoolVakken::read(&g["school"]);
        assert_eq!(
            crate::vakken::model::problems(&g["school"]),
            Vec::<String>::new()
        );
        for c in g["cases"].as_array().unwrap() {
            let (input, out) = (&c["input"], &c["output"]);
            let sectie = input["sectie"].as_str().unwrap();
            if let Some(items) = input.get("items").and_then(Value::as_array) {
                let mut all: Vec<Categorie> = items
                    .iter()
                    .map(|i| categorie(&model, sectie, &item(i)))
                    .collect();
                all.sort_by(|a, b| a.compare(b, &model, sectie));
                let headings: Vec<String> = all.iter().map(|k| k.heading(&model, sectie)).collect();
                assert_eq!(Value::from(headings), *out, "{}", c["id"]);
                continue;
            }
            let k = categorie(&model, sectie, &item(input));
            assert_eq!(k.key(), out["key"], "{}", c["id"]);
            assert_eq!(k.heading(&model, sectie), out["heading"], "{}", c["id"]);
            if let Some(nr) = input["volgnummer"].as_i64() {
                let badge = k.badge(
                    &model,
                    sectie,
                    &text_list(input.get("vakken")),
                    nr,
                    input["suffix"].as_str(),
                );
                assert_eq!(badge, out["badge"], "{}", c["id"]);
            }
        }
    }

    /// The legal names tell which words are proper names: they are written inside a sentence.
    #[test]
    fn the_legal_names_keep_their_case_in_a_sentence() {
        for v in crate::vakken::catalogue::catalogue().all() {
            assert_eq!(in_sentence(&v.naam), v.naam);
            let mut chars = v.naam.chars();
            let first = chars.next().unwrap();
            let title: String = first.to_uppercase().chain(chars).collect();
            assert_eq!(in_sentence(&title), v.naam, "{title}");
        }
    }
}

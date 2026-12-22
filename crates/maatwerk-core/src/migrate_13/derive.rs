// SPDX-License-Identifier: AGPL-3.0-or-later

//! What the plan derives for `school.json`: the vakken and secties of a 1.2 school (M3 decisions
//! 34, 35, 37) and the combinations (M3 decision 43).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{Exam, Group};
use crate::ids::text_list;
use crate::vakken::catalogue::{Tabel, catalogue};
use crate::vakken::model::{Codes, DEFAULT_SECTIES, SCHOOLSOORTEN, SchoolVakken, Sectie, Vak};

/// The own vak that today's "Wis OB" becomes (M3 decision 37).
pub(super) const WIS_OB: &str = "x-wisob";

/// The vmbo's wiskunde in jaarlaag 4 (M3 decision 82). In 1.2 it is one of wiskunde A-D, which the
/// vmbo does not have.
pub(super) const WIS_VMBO: &str = "0153";

/// A vak of 1.2, and [`WIS_VMBO`].
struct Old {
    /// Its key in 1.2 (`observaties`, `opdrachten`, `templates/rtti`).
    old: &'static str,
    code: &'static str,
    sectie: &'static str,
    naam: &'static str,
    vmbo: Option<&'static str>,
    jaarlagen: &'static [&'static str],
    letter: Option<&'static str>,
    csv: &'static [&'static str],
}

const ALL: &[&str] = &["1", "2", "3", "4", "5", "6"];
const ONDERBOUW: &[&str] = &["1", "2", "3"];
const BOVENBOUW: &[&str] = &["4", "5", "6"];

const fn wis(
    old: &'static str,
    code: &'static str,
    naam: &'static str,
    letter: &'static str,
    csv: &'static [&'static str],
) -> Old {
    Old {
        old,
        code,
        sectie: "wi",
        naam,
        vmbo: None,
        jaarlagen: BOVENBOUW,
        letter: Some(letter),
        csv,
    }
}

/// `csv`: the names of `ui/src/domain/csv-import.ts` `VAK_ALIASES`.
const OLD: [Old; 9] = [
    Old {
        old: "nat",
        code: "1023",
        sectie: "nat",
        naam: "Natuurkunde",
        vmbo: Some("0173"),
        jaarlagen: ALL,
        letter: None,
        csv: &["nat", "na", "nk"],
    },
    Old {
        old: "bio",
        code: "1018",
        sectie: "bio",
        naam: "Biologie",
        vmbo: Some("0191"),
        jaarlagen: ALL,
        letter: None,
        csv: &["biol", "bio", "bi"],
    },
    Old {
        old: "schk",
        code: "1028",
        sectie: "schk",
        naam: "Scheikunde",
        vmbo: Some("0174"),
        jaarlagen: ALL,
        letter: None,
        csv: &["schk", "sk", "sch"],
    },
    Old {
        old: "wisob",
        code: WIS_OB,
        sectie: "wi",
        naam: "Wiskunde onderbouw",
        vmbo: None,
        jaarlagen: ONDERBOUW,
        letter: None,
        csv: &["wiskunde", "wis", "wi"],
    },
    Old {
        old: WIS_VMBO,
        code: WIS_VMBO,
        sectie: "wi",
        naam: "Wiskunde",
        vmbo: Some(WIS_VMBO),
        jaarlagen: &["4"],
        letter: None,
        csv: &["wis", "wi"],
    },
    wis("wisa", "1024", "Wiskunde A", "A", &["wa", "wia", "wisa"]),
    wis("wisb", "1025", "Wiskunde B", "B", &["wb", "wib", "wisb"]),
    wis("wisc", "1026", "Wiskunde C", "C", &["wc", "wic", "wisc"]),
    wis("wisd", "1027", "Wiskunde D", "D", &["wd", "wid", "wisd"]),
];

/// The vakcode of a vak key of 1.2.
pub(super) fn vak_code(old: &str) -> Option<&'static str> {
    OLD.iter().find(|o| o.old == old).map(|o| o.code)
}

fn old_vak(code: &str) -> Option<&'static Old> {
    OLD.iter().find(|o| o.code == code)
}

/// The sectie of a vakcode that [`vak_code`] gives.
pub(super) fn sectie_of(code: &str) -> Option<&'static str> {
    old_vak(code).map(|o| o.sectie)
}

/// Its name inside a sentence ("wiskunde C").
pub(super) fn vak_naam(code: &str) -> String {
    let naam = old_vak(code).map_or(code, |o| o.naam);
    let mut chars = naam.chars();
    chars
        .next()
        .map_or_else(String::new, |c| c.to_lowercase().chain(chars).collect())
}

/// Whether the vak exists on the schoolsoort (M3 decision 38); an own vak always does.
pub(super) fn offered(code: &str, schoolsoort: &str) -> bool {
    let on = |tabel, code: Option<&str>| {
        code.and_then(|c| catalogue().get(tabel, c))
            .is_some_and(|row| row.offered_on(schoolsoort))
    };
    old_vak(code).is_some_and(|o| {
        o.code == WIS_OB || on(Tabel::HavoVwo, Some(o.code)) || on(Tabel::Vmbo, o.vmbo)
    })
}

/// Name and emoji of a sectie, as the login screen of 1.2 shows them.
fn sectie_name(key: &str) -> (&'static str, &'static str) {
    match key {
        "nat" => ("Natuurkunde", "⚡"),
        "bio" => ("Biologie", "🌱"),
        "schk" => ("Scheikunde", "⚗️"),
        _ => ("Wiskunde", "📐"),
    }
}

fn strings(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

/// The vakken and secties, without combinations. A vak is taught on the schoolsoorten of the
/// school that have it, and on those of its groups and exams; one that no schoolsoort of the
/// school has (wiskunde C without vwo) is left out. A schoolsoort or jaarlaag where a vak does not
/// exist is left out too: `plan_misfits` names the group or exam that has it.
pub(super) fn school(school: &Value, groups: &[Vec<Group>], exams: &[Vec<Exam>]) -> SchoolVakken {
    // Vak -> the jaarlagen of its groups and exams.
    let mut used: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut everywhere: BTreeSet<String> =
        text_list(school.get("schoolsoort")).into_iter().collect();
    let mut note = |vak: &str, jaarlaag: &str, soorten: &[String]| {
        let jaarlagen = used.entry(vak.to_owned()).or_default();
        if ALL.contains(&jaarlaag) {
            jaarlagen.insert(jaarlaag.to_owned());
        }
        everywhere.extend(soorten.iter().cloned());
    };
    for g in groups.iter().flatten() {
        if let Some(vak) = &g.vak {
            note(vak, &g.jaarlaag, &g.schoolsoorten);
        }
    }
    for e in exams.iter().flatten() {
        // Only the jaarlaag: which of its schoolsoorten go with which vak the groups say.
        let soorten: &[String] = if e.vakken.len() == 1 {
            &e.schoolsoorten
        } else {
            &[]
        };
        for vak in &e.vakken {
            note(vak, &e.jaarlaag, soorten);
        }
    }

    let mut out = SchoolVakken::default();
    for key in DEFAULT_SECTIES {
        let (naam, emoji) = sectie_name(key);
        out.secties.insert(
            key.to_owned(),
            Sectie {
                naam: naam.to_owned(),
                emoji: Some(emoji.to_owned()),
                ..Sectie::default()
            },
        );
    }
    for o in &OLD {
        let own = o.code == WIS_OB;
        let in_use = used.remove(o.code).unwrap_or_default();
        let schoolsoorten: Vec<String> = SCHOOLSOORTEN
            .into_iter()
            .filter(|s| everywhere.contains(*s) && offered(o.code, s))
            .map(str::to_owned)
            .collect();
        if schoolsoorten.is_empty() {
            continue;
        }
        let vmbo = schoolsoorten.iter().any(|s| s.starts_with("Vmbo"));
        let last = schoolsoorten
            .iter()
            .map(|s| crate::vakken::model::last_jaarlaag(s))
            .max()
            .unwrap_or(6);
        let jaarlagen = ALL
            .iter()
            .filter(|j| {
                (in_use.contains(**j) || o.jaarlagen.contains(j))
                    && j.parse::<u8>().is_ok_and(|n| n <= last)
            })
            .map(|j| (*j).to_owned())
            .collect();
        out.vakken.insert(
            o.code.to_owned(),
            Vak {
                naam: o.naam.to_owned(),
                codes: if own {
                    Codes::default()
                } else {
                    Codes {
                        havo_vwo: (o.vmbo != Some(o.code)).then(|| o.code.to_owned()),
                        vmbo: o.vmbo.filter(|_| vmbo).map(str::to_owned),
                    }
                },
                jaarlagen,
                schoolsoorten,
                letter: o.letter.map(str::to_owned),
                csv: strings(o.csv),
            },
        );
        if let Some(s) = out.secties.get_mut(o.sectie) {
            s.vakken.push(o.code.to_owned());
        }
    }
    out
}

/// `school.json` with the derived vakken and secties; what a sectie had (voorzitter, secretaris,
/// gast) stays.
pub(super) fn school_json(old: &Value, new: &SchoolVakken) -> Value {
    let mut out = old.as_object().cloned().unwrap_or_default();
    out.insert(
        "vakken".into(),
        serde_json::to_value(&new.vakken).expect("plain data"),
    );
    let mut secties = out
        .get("secties")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    for (key, sectie) in &new.secties {
        let mut merged = secties
            .get(key)
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        if let Value::Object(fields) = serde_json::to_value(sectie).expect("plain data") {
            merged.extend(fields);
        }
        secties.insert(key.clone(), Value::Object(merged));
    }
    out.insert("secties".into(), Value::Object(secties));
    Value::Object(out)
}

/// What a pair is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Basis {
    Schoolsoort,
    Vak,
}

/// Two schoolsoorten or vakken of a sectie that turned up together, with the evidence.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pair {
    pub sectie: String,
    pub basis: Basis,
    pub a: String,
    pub b: String,
    /// Exams that separate groups of both took together.
    pub shared: usize,
    /// Exams of just one of the two, next to groups of the other.
    pub apart: usize,
    /// Groups that are both.
    pub mixed: usize,
    pub combined: bool,
}

/// Schoolsoorten with one exam programme: a mixed group alone says they go together. A havo/vwo
/// class is a heading of its own (M3 decision 42).
fn one_programme(a: &str, b: &str) -> bool {
    matches!((a, b), ("Vwo", "Gymnasium") | ("Vmbo-gl", "Vmbo-tl"))
}

/// Weighs every pair per sectie, writes the combinations into `school` and returns the pairs.
pub(super) fn combinations(
    school: &mut SchoolVakken,
    groups: &[Vec<Group>],
    exams: &[Vec<Exam>],
) -> Vec<Pair> {
    let mut out = Vec::new();
    for sectie in DEFAULT_SECTIES {
        let mut soorten = schoolsoort_pairs(sectie, groups, exams);
        let mut vakken = vak_pairs(school, sectie, exams);
        let order: Vec<String> = school.secties[sectie].vakken.clone();
        let s = school.secties.get_mut(sectie).expect("a default sectie");
        s.combinaties.schoolsoorten = join(&mut soorten, &strings(&SCHOOLSOORTEN), |a, b| {
            soort_apart(a, b, sectie, groups, exams)
        });
        s.combinaties.vakken = join(&mut vakken, &order, |a, b| !catalogue().combinable(a, b));
        out.append(&mut soorten);
        out.append(&mut vakken);
    }
    out
}

/// Whether the pair is kept apart: `a` and `b` have more exams of their own than together.
fn soort_apart(a: &str, b: &str, sectie: &str, groups: &[Vec<Group>], exams: &[Vec<Exam>]) -> bool {
    let p = weigh(a, b, sectie, groups, exams);
    p.apart > 0 && p.apart >= p.shared
}

/// Joins the pairs marked `combined` into sets, the best supported first; a pair that would put
/// two items in one set that are `apart` loses its mark.
fn join(
    pairs: &mut [Pair],
    order: &[String],
    apart: impl Fn(&str, &str) -> bool,
) -> Vec<Vec<String>> {
    let mut sets: Vec<Vec<String>> = Vec::new();
    let mut by_weight: Vec<&mut Pair> = pairs.iter_mut().filter(|p| p.combined).collect();
    by_weight.sort_by_key(|p| std::cmp::Reverse(p.shared + p.mixed));
    for p in by_weight {
        let mut take = |x: &String| match sets.iter().position(|s| s.contains(x)) {
            Some(i) => sets.swap_remove(i),
            None => vec![x.clone()],
        };
        let left = take(&p.a);
        if left.contains(&p.b) {
            sets.push(left);
            continue;
        }
        let right = take(&p.b);
        let clash = left.iter().any(|x| {
            right.iter().any(|y| {
                let (x, y) = if position(x, order) <= position(y, order) {
                    (x, y)
                } else {
                    (y, x)
                };
                apart(x, y)
            })
        });
        if clash {
            p.combined = false;
            sets.extend([left, right].into_iter().filter(|s| s.len() > 1));
        } else {
            sets.push(left.into_iter().chain(right).collect());
        }
    }
    for s in &mut sets {
        s.sort_by_key(|x| position(x, order));
    }
    sets.sort_by_key(|s| position(&s[0], order));
    sets
}

fn position(item: &str, order: &[String]) -> usize {
    order.iter().position(|o| o == item).unwrap_or(order.len())
}

fn schoolsoort_pairs(sectie: &str, groups: &[Vec<Group>], exams: &[Vec<Exam>]) -> Vec<Pair> {
    let mut out = Vec::new();
    for (i, a) in SCHOOLSOORTEN.iter().enumerate() {
        for b in &SCHOOLSOORTEN[i + 1..] {
            let p = weigh(a, b, sectie, groups, exams);
            if p.shared + p.mixed > 0 {
                out.push(p);
            }
        }
    }
    out
}

fn weigh(a: &str, b: &str, sectie: &str, groups: &[Vec<Group>], exams: &[Vec<Exam>]) -> Pair {
    let has = |list: &[String], x: &str| list.iter().any(|s| s == x);
    let only = |list: &[String], x: &str, y: &str| has(list, x) && !has(list, y);
    let (mut shared, mut apart) = (0, 0);
    for e in exams.iter().flatten().filter(|e| e.sectie == sectie) {
        let year = &groups[e.year];
        let (in_a, in_b) = (has(&e.schoolsoorten, a), has(&e.schoolsoorten, b));
        if in_a && in_b {
            let seen = |x: &str, y: &str| {
                e.witnesses(year)
                    .iter()
                    .any(|&g| only(&year[g].schoolsoorten, x, y))
            };
            if seen(a, b) && seen(b, a) {
                shared += 1;
            }
        } else if in_a != in_b && e.schoolsoorten.len() == 1 {
            // Only an exam of one schoolsoort: that of a havo/vwo class says nothing about vwo
            // and gymnasium.
            let (other, this) = if in_a { (b, a) } else { (a, b) };
            if year.iter().any(|g| {
                g.sectie == e.sectie
                    && g.jaarlaag == e.jaarlaag
                    && g.vak.as_ref().is_none_or(|v| e.vakken.contains(v))
                    && only(&g.schoolsoorten, other, this)
            }) {
                apart += 1;
            }
        }
    }
    let mixed = groups
        .iter()
        .flatten()
        .filter(|g| g.sectie == sectie && has(&g.schoolsoorten, a) && has(&g.schoolsoorten, b))
        .count();
    Pair {
        sectie: sectie.to_owned(),
        basis: Basis::Schoolsoort,
        a: a.to_owned(),
        b: b.to_owned(),
        shared,
        apart,
        mixed,
        combined: shared > apart || (apart == 0 && mixed > 0 && one_programme(a, b)),
    }
}

/// Vakken with an exam together. An exam of one of them only does not speak against it: it stays
/// in the combined category (M3 decision 54).
fn vak_pairs(school: &SchoolVakken, sectie: &str, exams: &[Vec<Exam>]) -> Vec<Pair> {
    let keys = &school.secties[sectie].vakken;
    let mut out = Vec::new();
    for (i, a) in keys.iter().enumerate() {
        for b in &keys[i + 1..] {
            let mine = || exams.iter().flatten().filter(|e| e.sectie == sectie);
            let shared = mine()
                .filter(|e| e.vakken.contains(a) && e.vakken.contains(b))
                .count();
            if shared == 0 {
                continue;
            }
            let apart = mine()
                .filter(|e| e.vakken.contains(a) != e.vakken.contains(b))
                .count();
            out.push(Pair {
                sectie: sectie.to_owned(),
                basis: Basis::Vak,
                a: a.clone(),
                b: b.clone(),
                shared,
                apart,
                mixed: 0,
                combined: catalogue().combinable(a, b),
            });
        }
    }
    out
}

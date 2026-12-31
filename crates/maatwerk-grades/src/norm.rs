// SPDX-License-Identifier: AGPL-3.0-or-later

//! The cijferbepaling of a toets as its file holds it: `norm` (M6 decisions 47-50, 71, 75 and 85).
//! Read here; the formulas are in `grade/formula.rs`.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::model::number_of;

/// A level that has its own mark. The order is that of "nearest" (M6 decision 81).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Niveau {
    /// The vmbo level of the toets, whichever it is.
    Vmbo,
    Havo,
    /// Vwo and gymnasium.
    Vwo,
}

impl Niveau {
    pub const ALL: [Niveau; 3] = [Niveau::Vmbo, Niveau::Havo, Niveau::Vwo];

    /// The key in the files.
    pub fn key(self) -> &'static str {
        match self {
            Self::Vmbo => "vmbo",
            Self::Havo => "havo",
            Self::Vwo => "vwo",
        }
    }

    pub fn of(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|n| n.key() == key)
    }

    /// Of the two levels of a toets, the one nearest to this (M6 decision 81).
    pub fn nearest(self, [low, high]: [Self; 2]) -> Self {
        if self <= low { low } else { high }
    }

    /// The level of a schoolsoort; an own schoolsoort has none.
    pub fn of_schoolsoort(schoolsoort: &str) -> Option<Self> {
        match schoolsoort {
            "Havo" => Some(Self::Havo),
            "Vwo" | "Gymnasium" => Some(Self::Vwo),
            s if s.starts_with("Vmbo-") => Some(Self::Vmbo),
            _ => None,
        }
    }
}

/// How the punten become one mark.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Norm {
    Nterm { n_term: f64 },
    Cesuur { percentage: f64, cijfer: f64 },
    Goed { punten: f64 },
    Fout { punten: f64 },
}

impl Norm {
    /// One norm as the UI sends it: an n-term as a number, or an object with `methode` and its
    /// values. `None`: nothing can be calculated with it.
    pub fn of(value: &Value) -> Option<Self> {
        match value {
            Value::Object(values) => {
                let methode = values.get("methode").and_then(Value::as_str)?;
                Self::read(methode, values)
            }
            n_term => Some(Self::Nterm {
                n_term: number_of(n_term)?,
            }),
        }
    }

    /// `None`: damaged, nothing can be calculated with it.
    fn read(methode: &str, values: &Map<String, Value>) -> Option<Self> {
        let number = |key: &str| values.get(key).and_then(number_of);
        let punten = || number("punten").filter(|p| *p > 0.0);
        match methode {
            "nterm" => Some(Self::Nterm {
                n_term: number("n_term")?,
            }),
            "cesuur" => Some(Self::Cesuur {
                percentage: number("percentage").filter(|p| *p > 0.0 && *p < 100.0)?,
                cijfer: number("cijfer")?,
            }),
            "goed" => Some(Self::Goed { punten: punten()? }),
            "fout" => Some(Self::Fout { punten: punten()? }),
            _ => None,
        }
    }

    /// Within what the fields of the app take (M6 decision 71).
    pub fn within_limits(self) -> bool {
        let one_decimal = |v: f64| (v * 10.0 - (v * 10.0).round()).abs() < 1e-6;
        match self {
            Self::Nterm { n_term } => (0.0..=3.0).contains(&n_term),
            Self::Cesuur { percentage, cijfer } => {
                (5.0..=95.0).contains(&percentage)
                    && percentage.fract() == 0.0
                    && (1.0..=10.0).contains(&cijfer)
                    && one_decimal(cijfer)
            }
            Self::Goed { punten } | Self::Fout { punten } => {
                (0.1..=99.0).contains(&punten) && one_decimal(punten)
            }
        }
    }
}

/// `norm` of an exam file. A `None` inside is a damaged norm: that mark has no cijfer.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Normering {
    Een(Option<Norm>),
    /// Two marks, the lower level first.
    Apart([(Niveau, Option<Norm>); 2]),
}

impl Normering {
    /// The levels of the two marks, the lower first; `None` with one mark.
    pub fn niveaus(self) -> Option<[Niveau; 2]> {
        match self {
            Self::Een(_) => None,
            Self::Apart(two) => Some(two.map(|(niveau, _)| niveau)),
        }
    }

    pub fn read(value: &Value) -> Self {
        let Some(norm) = value.as_object() else {
            return Self::Een(None);
        };
        let methode = norm.get("methode").and_then(Value::as_str).unwrap_or("");
        let Some(apart) = norm.get("apart") else {
            // The N-term with one mark is `n_term` of the toets, without a `norm`.
            let one = (methode != "nterm").then(|| Norm::read(methode, norm));
            return Self::Een(one.flatten());
        };
        let Some((levels, apart)) = apart.as_object().and_then(|a| Some((two_levels(a)?, a)))
        else {
            return Self::Een(None);
        };
        Self::Apart(levels.map(|level| {
            let values = apart[level.key()].as_object();
            (level, values.and_then(|v| Norm::read(methode, v)))
        }))
    }

    /// Every mark with its level; one mark has none.
    pub fn marks(self) -> Vec<(Option<Niveau>, Option<Norm>)> {
        match self {
            Self::Een(norm) => vec![(None, norm)],
            Self::Apart(two) => two.into_iter().map(|(l, n)| (Some(l), n)).collect(),
        }
    }
}

/// The two levels of `apart`: exactly two, next to each other.
fn two_levels(apart: &Map<String, Value>) -> Option<[Niveau; 2]> {
    if apart.len() != 2 {
        return None;
    }
    [[Niveau::Vmbo, Niveau::Havo], [Niveau::Havo, Niveau::Vwo]]
        .into_iter()
        .find(|two| two.iter().all(|l| apart.contains_key(l.key())))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn read(v: Value) -> Normering {
        Normering::read(&v)
    }

    #[test]
    fn the_examples_of_the_format() {
        assert_eq!(
            read(json!({ "methode": "cesuur", "percentage": 60, "cijfer": 5.5 })),
            Normering::Een(Some(Norm::Cesuur {
                percentage: 60.0,
                cijfer: 5.5
            }))
        );
        assert_eq!(
            read(json!({ "methode": "goed", "punten": 4 })),
            Normering::Een(Some(Norm::Goed { punten: 4.0 }))
        );
        assert_eq!(
            read(json!({ "methode": "fout", "punten": 2.5 })),
            Normering::Een(Some(Norm::Fout { punten: 2.5 }))
        );
        assert_eq!(
            read(json!({ "methode": "nterm",
                         "apart": { "vwo": { "n_term": 0.8 }, "havo": { "n_term": 1.2 } } })),
            Normering::Apart([
                (Niveau::Havo, Some(Norm::Nterm { n_term: 1.2 })),
                (Niveau::Vwo, Some(Norm::Nterm { n_term: 0.8 })),
            ])
        );
    }

    #[test]
    fn a_damaged_norm_has_no_mark() {
        for bad in [
            json!("cesuur"),
            json!({}),
            json!({ "methode": "cesuur", "cijfer": 5.5 }),
            json!({ "methode": "cesuur", "percentage": 0, "cijfer": 5.5 }),
            json!({ "methode": "cesuur", "percentage": 100, "cijfer": 5.5 }),
            json!({ "methode": "goed", "punten": 0 }),
            json!({ "methode": "fout", "punten": "veel" }),
            json!({ "methode": "nterm", "n_term": 1 }),
            json!({ "methode": "loten", "punten": 1 }),
            json!({ "methode": "goed", "punten": 4, "apart": null }),
            json!({ "methode": "goed", "apart": { "vwo": { "punten": 4 } } }),
            json!({ "methode": "goed", "apart": { "vmbo": { "punten": 4 }, "vwo": { "punten": 4 } } }),
            json!({ "methode": "goed", "apart": { "havo": { "punten": 4 }, "Vwo": { "punten": 4 } } }),
        ] {
            assert_eq!(read(bad.clone()), Normering::Een(None), "{bad}");
        }
    }

    /// M6 decision 75: with two marks only the damaged one is gone.
    #[test]
    fn a_damaged_level_leaves_the_other() {
        assert_eq!(
            read(json!({ "methode": "goed", "apart": { "havo": { "punten": 4 }, "vwo": {} } })),
            Normering::Apart([
                (Niveau::Havo, Some(Norm::Goed { punten: 4.0 })),
                (Niveau::Vwo, None),
            ])
        );
    }

    /// M6 decision 71.
    #[test]
    fn the_limits_of_the_fields() {
        let cesuur = |percentage, cijfer| Norm::Cesuur { percentage, cijfer };
        let punten = |punten| [Norm::Goed { punten }, Norm::Fout { punten }];
        for good in [cesuur(5.0, 1.0), cesuur(95.0, 10.0), cesuur(60.0, 5.6)]
            .into_iter()
            .chain([0.1, 3.7, 99.0].into_iter().flat_map(punten))
            .chain([0.0, 3.0].map(|n_term| Norm::Nterm { n_term }))
        {
            assert!(good.within_limits(), "{good:?}");
        }
        for off in [
            cesuur(4.0, 5.5),
            cesuur(96.0, 5.5),
            cesuur(60.5, 5.5),
            cesuur(60.0, 0.9),
            cesuur(60.0, 10.1),
            cesuur(60.0, 5.55),
        ]
        .into_iter()
        .chain([0.05, 99.1, 2.25].into_iter().flat_map(punten))
        .chain([-0.1, 3.5].map(|n_term| Norm::Nterm { n_term }))
        {
            assert!(!off.within_limits(), "{off:?}");
        }
    }
}

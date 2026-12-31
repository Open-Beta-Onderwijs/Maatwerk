// SPDX-License-Identifier: AGPL-3.0-or-later

//! A value per level of one taxonomie, from low to high (M6 decision 53).

use serde::ser::SerializeMap;
use serde::{Serialize, Serializer};

use crate::grade::{Points, RttiPct};
use crate::taxonomie::Taxonomie;

/// The most levels that a taxonomie has (Bloom).
const MEESTE: usize = 6;

/// One value for every level of `taxonomie`; as JSON an object with the letters as keys.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PerNiveau<V> {
    taxonomie: Taxonomie,
    /// Only the first `taxonomie.niveaus().len()` count.
    values: [V; MEESTE],
}

/// Points per level.
pub type NiveauPoints = PerNiveau<Points>;

impl<V: Copy + Default> PerNiveau<V> {
    pub fn new(taxonomie: Taxonomie) -> Self {
        Self {
            taxonomie,
            values: [V::default(); MEESTE],
        }
    }

    pub fn taxonomie(&self) -> Taxonomie {
        self.taxonomie
    }

    fn index(&self, letter: &str) -> Option<usize> {
        self.taxonomie.niveaus().iter().position(|n| *n == letter)
    }

    /// The value of a level; `None` for a letter that is not in the taxonomie.
    pub fn get(&self, letter: &str) -> Option<V> {
        self.index(letter).map(|i| self.values[i])
    }

    /// The value of a level to change; `None` for a letter that is not in the taxonomie: the
    /// question counts in no level (decision 18).
    pub(crate) fn get_mut(&mut self, letter: &str) -> Option<&mut V> {
        self.index(letter).map(|i| &mut self.values[i])
    }

    /// The letters with their values, from low to high.
    pub fn iter(&self) -> impl Iterator<Item = (&'static str, V)> + '_ {
        let letters = self.taxonomie.niveaus().iter().copied();
        letters.zip(self.values.iter().copied())
    }

    /// Another value from each level.
    pub fn map<W: Copy + Default>(&self, f: impl Fn(V) -> W) -> PerNiveau<W> {
        PerNiveau {
            taxonomie: self.taxonomie,
            values: self.values.map(f),
        }
    }
}

/// One level in a list for the UI.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Stand<V> {
    pub niveau: &'static str,
    #[serde(flatten)]
    pub value: V,
}

/// Points with their percentage.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Measured {
    #[serde(flatten)]
    pub points: Points,
    pub pct: RttiPct,
}

impl NiveauPoints {
    /// The levels from low to high, each with its points and percentage.
    pub fn list(&self) -> Vec<Stand<Measured>> {
        self.iter()
            .map(|(niveau, points)| Stand {
                niveau,
                value: Measured {
                    points,
                    pct: points.pct(),
                },
            })
            .collect()
    }

    /// A level has something to measure.
    pub(crate) fn has_any(&self) -> bool {
        self.iter().any(|(_, p)| p.max > 0.0)
    }

    /// Adds the points of `other`. Two taxonomieen are never added up (M6 decision 53): points of
    /// another one change nothing.
    pub(crate) fn merge(&mut self, other: &Self) {
        if self.taxonomie != other.taxonomie {
            return;
        }
        for (mine, theirs) in self.values.iter_mut().zip(other.values) {
            mine.add(theirs.scored, theirs.max);
        }
    }
}

impl<V: Copy + Default + Serialize> Serialize for PerNiveau<V> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut map = s.serialize_map(Some(self.taxonomie.niveaus().len()))?;
        for (letter, value) in self.iter() {
            map.serialize_entry(letter, &value)?;
        }
        map.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn points_of_two_taxonomieen_are_never_added_up() {
        // Both have an I and a T, with another meaning.
        let mut obit = NiveauPoints::new(Taxonomie::Obit);
        obit.get_mut("I").unwrap().add(3.0, 4.0);
        let mut rtti = NiveauPoints::new(Taxonomie::Rtti);
        rtti.get_mut("I").unwrap().add(5.0, 10.0);
        let before = rtti;
        rtti.merge(&obit);
        assert_eq!(rtti, before);
        rtti.merge(&before);
        assert_eq!(
            rtti.get("I"),
            Some(Points {
                scored: 10.0,
                max: 20.0
            })
        );
    }

    #[test]
    fn the_json_has_the_letters_from_low_to_high() {
        let json = |t| serde_json::to_string(&PerNiveau::<f64>::new(t)).unwrap();
        assert_eq!(
            json(Taxonomie::Rtti),
            r#"{"R":0.0,"T1":0.0,"T2":0.0,"I":0.0}"#
        );
        assert_eq!(
            json(Taxonomie::Obit),
            r#"{"O":0.0,"B":0.0,"I":0.0,"T":0.0}"#
        );
        assert_eq!(json(Taxonomie::Geen), "{}");
    }
}

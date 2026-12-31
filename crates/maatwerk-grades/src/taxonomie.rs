// SPDX-License-Identifier: AGPL-3.0-or-later

//! The taxonomie of a toets (M6 decisions 47 and 85): RTTI, OBIT, Bloom or none, with its levels.

use serde::{Serialize, Serializer};

/// `taxonomie` of an exam file; absent means RTTI.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Default)]
pub enum Taxonomie {
    #[default]
    Rtti,
    Obit,
    Bloom,
    /// The teacher chose no taxonomie.
    Geen,
    /// A value that this version does not know: it has no levels, as `Geen`.
    Onbekend,
}

impl Taxonomie {
    /// Every taxonomie that has levels.
    pub const MET_NIVEAUS: [Taxonomie; 3] = [Taxonomie::Rtti, Taxonomie::Obit, Taxonomie::Bloom];

    /// The stored value; `"rtti"` is never written, so it is not known either.
    pub fn of(stored: Option<&str>) -> Self {
        match stored {
            None => Self::Rtti,
            Some("obit") => Self::Obit,
            Some("bloom") => Self::Bloom,
            Some("geen") => Self::Geen,
            Some(_) => Self::Onbekend,
        }
    }

    /// The name in JSON for the UI.
    pub fn key(self) -> &'static str {
        match self {
            Self::Rtti => "rtti",
            Self::Obit => "obit",
            Self::Bloom => "bloom",
            Self::Geen => "geen",
            Self::Onbekend => "onbekend",
        }
    }

    /// The levels from low to high, by the letters that the files hold.
    pub fn niveaus(self) -> &'static [&'static str] {
        match self {
            Self::Rtti => &["R", "T1", "T2", "I"],
            Self::Obit => &["O", "B", "I", "T"],
            Self::Bloom => &["O", "B", "T", "A", "E", "C"],
            Self::Geen | Self::Onbekend => &[],
        }
    }
}

impl Serialize for Taxonomie {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.key())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_stored_values_and_their_levels() {
        let of = |v| Taxonomie::of(v).niveaus().join(" ");
        assert_eq!(of(None), "R T1 T2 I");
        assert_eq!(of(Some("obit")), "O B I T");
        assert_eq!(of(Some("bloom")), "O B T A E C");
        for none in ["geen", "rtti", "OBIT", "solo", ""] {
            assert_eq!(of(Some(none)), "", "{none}");
        }
        assert_eq!(Taxonomie::of(Some("geen")), Taxonomie::Geen);
        assert_eq!(Taxonomie::of(Some("solo")), Taxonomie::Onbekend);
    }
}

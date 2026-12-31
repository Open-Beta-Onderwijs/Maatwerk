// SPDX-License-Identifier: AGPL-3.0-or-later

//! Points with their percentage.

use serde::{Serialize, Serializer};

use crate::round::{clean, pct};

/// An RTTI percentage: a whole number, or `NVT` when the category has nothing to measure.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum RttiPct {
    Pct(f64),
    Nvt,
}

impl Serialize for RttiPct {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Pct(p) => s.serialize_f64(*p),
            Self::Nvt => s.serialize_str("NVT"),
        }
    }
}

/// Points scored and possible.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
pub struct Points {
    pub scored: f64,
    pub max: f64,
}

impl Points {
    pub(crate) fn add(&mut self, scored: f64, max: f64) {
        self.scored = clean(self.scored + scored);
        self.max = clean(self.max + max);
    }

    pub fn pct(self) -> RttiPct {
        if self.max > 0.0 {
            RttiPct::Pct(pct(self.scored, self.max))
        } else {
            RttiPct::Nvt
        }
    }
}

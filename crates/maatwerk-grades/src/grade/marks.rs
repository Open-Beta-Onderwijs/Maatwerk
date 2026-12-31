// SPDX-License-Identifier: AGPL-3.0-or-later

//! The marks of one attempt: one, or two for a class of two levels (M6 decisions 50 and 79).

use serde::Serialize;

use crate::model::{Override, Overwritten};
use crate::norm::Niveau;
use crate::round::round1;

/// One mark of a toets with two of them (M6 decision 50).
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Cijfer {
    pub niveau: Niveau,
    #[serde(flatten)]
    pub mark: Mark,
}

/// A mark: the calculated grade and the overwritten one.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Mark {
    pub grade: Option<f64>,
    pub calculated_grade: Option<f64>,
    pub overridden: bool,
    pub override_stale: bool,
}

impl Mark {
    /// `calculated` is rounded; `over`: the overwritten grade and what was calculated then.
    fn of(calculated: Option<f64>, over: Option<Overwritten>) -> Self {
        let Overwritten { cijfer, berekend } = over.unwrap_or_default();
        Self {
            grade: cijfer.map(round1).or(calculated),
            calculated_grade: calculated,
            overridden: cijfer.is_some(),
            override_stale: cijfer.is_some() && berekend.map(round1) != calculated,
        }
    }
}

/// The one mark, or the first of two and both.
pub(super) struct Marks(pub Mark, pub Option<[Cijfer; 2]>);

impl Marks {
    /// The grades overwritten per level, of when the toets had two marks, do not count.
    pub fn one(calculated: Option<f64>, over: Option<&Override>) -> Self {
        Self(Mark::of(calculated, over.map(Override::one)), None)
    }

    /// A grade that was overwritten when the toets had one mark counts for both, until one of the
    /// two is overwritten (M6 decision 79).
    pub fn two(calculated: [(Niveau, Option<f64>); 2], over: Option<&Override>) -> Self {
        let cijfers = calculated.map(|(niveau, calculated)| {
            let over = over.and_then(|o| match o.apart {
                Some(apart) => apart.get(niveau),
                None => Some(o.one()),
            });
            Cijfer {
                niveau,
                mark: Mark::of(calculated, over),
            }
        });
        Self(cijfers[0].mark, Some(cijfers))
    }
}

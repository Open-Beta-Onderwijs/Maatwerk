// SPDX-License-Identifier: AGPL-3.0-or-later

//! What a cijferbepaling comes to for a toets, for the fields and tooltips of the toets windows
//! (M6 decisions 48, 49, 56, 58 and 74). Bonus is left out: every number is about the points of the
//! normal questions.

use serde::Serialize;

use super::calc_grade;
use crate::norm::Norm;
use crate::round::{clean, is_fail, round1};

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormInfo {
    /// "Voldoende vanaf": the lowest score in half points with a rounded grade of at least 5,5;
    /// `None`: not even full marks are enough.
    pub voldoende_vanaf: Option<f64>,
    /// The rounded grade of 0 points.
    pub laagste: f64,
    /// The rounded grade of full marks.
    pub hoogste: f64,
    /// The exact points of the percentage of a cesuur (60% of 37: 22,2).
    pub cesuur_punten: Option<f64>,
}

/// `max`: the points of the normal questions. `None` when there are none (M6 decision 73).
pub fn norm_info(norm: Norm, max: f64) -> Option<NormInfo> {
    if max <= 0.0 {
        return None;
    }
    Some(NormInfo {
        voldoende_vanaf: pass_points(norm, max),
        laagste: round1(calc_grade(0.0, max, norm)),
        hoogste: round1(calc_grade(max, max, norm)),
        cesuur_punten: match norm {
            Norm::Cesuur { percentage, .. } => Some(clean(percentage * max / 100.0)),
            _ => None,
        },
    })
}

/// A grade never goes down with more points, so halving the range finds the first pass.
fn pass_points(norm: Norm, max: f64) -> Option<f64> {
    let passes = |halves: u64| !is_fail(calc_grade(halves as f64 / 2.0, max, norm));
    let (mut low, mut high) = (0, (2.0 * max).floor() as u64);
    if !passes(high) {
        return None;
    }
    while low < high {
        let middle = low + (high - low) / 2;
        if passes(middle) {
            high = middle;
        } else {
            low = middle + 1;
        }
    }
    Some(high as f64 / 2.0)
}

/// The most steps of a graph: every half point of a toets of 200 points.
const MOST_STEPS: f64 = 400.0;

/// The graph of a cijferbepaling, as (points, grade) from 0 to full marks: every half point, for a
/// very large toets as many steps. The grades are not rounded, so a straight line stays straight;
/// empty without normal points.
pub fn norm_graph(norm: Norm, max: f64) -> Vec<(f64, f64)> {
    if max <= 0.0 {
        return Vec::new();
    }
    let steps = (2.0 * max).ceil().min(MOST_STEPS);
    (0..=steps as u32)
        .map(|i| {
            let points = clean(max * f64::from(i) / steps);
            (points, calc_grade(points, max, norm))
        })
        .collect()
}

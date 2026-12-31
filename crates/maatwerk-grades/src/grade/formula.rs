// SPDX-License-Identifier: AGPL-3.0-or-later

//! The grade from points.

/// The grade from points with the n-term and the CvTE bounds, unrounded (decision 1).
///
/// `S >= L` is 10 by the formula's upper bound. Multiplying before dividing keeps exact halves
/// such as 8,65 as close as a double can, and `round1` absorbs what is left.
pub fn calc_grade(scored: f64, max: f64, n: f64) -> f64 {
    let lost = max - scored;
    let mut grade = 9.0 * scored / max + n;
    if n > 1.0 {
        grade = grade
            .min(1.0 + 2.0 * 9.0 * scored / max)
            .min(10.0 - 0.5 * 9.0 * lost / max);
    } else if n < 1.0 {
        grade = grade
            .max(1.0 + 0.5 * 9.0 * scored / max)
            .max(10.0 - 2.0 * 9.0 * lost / max);
    }
    grade.clamp(1.0, 10.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::round::round1;

    #[test]
    fn the_approved_grade_table() {
        // Decision 1: (S, L, n, exact grade).
        for (s, l, n, want) in [
            (20.0, 40.0, 1.0, 5.5),
            (30.0, 40.0, 1.0, 7.75),
            (20.0, 40.0, 1.5, 6.0),
            (4.0, 40.0, 2.0, 2.8),
            (38.0, 40.0, 3.0, 9.775),
            (4.0, 40.0, 0.5, 1.45),
            (38.0, 40.0, 0.5, 9.1),
            (39.0, 40.0, 0.0, 9.55),
            (0.0, 40.0, 3.0, 1.0),
            (0.0, 40.0, 0.0, 1.0),
            (40.0, 40.0, 1.0, 10.0),
        ] {
            let got = calc_grade(s, l, n);
            assert!(
                (got - want).abs() < 1e-9,
                "{s}/{l} n={n}: {got}, want {want}"
            );
        }
    }

    #[test]
    fn exact_halves_round_up_for_every_score() {
        // Decision 3: every exact x,x5 up to L = 120 with half points and n in tenths.
        let mut checked = 0;
        for n10 in 0..=30_i64 {
            for l in 1..=120_i64 {
                for s2 in 1..(2 * l) {
                    let (tenths, den) = (90 * s2 + 2 * l * n10, 2 * l);
                    let is_half = tenths % den != 0 && (2 * tenths) % den == 0;
                    let (s, l_f, n) = (s2 as f64 / 2.0, l as f64, n10 as f64 / 10.0);
                    let exact = 9.0 * s / l_f + n;
                    if !is_half || (calc_grade(s, l_f, n) - exact).abs() > 1e-9 {
                        continue;
                    }
                    checked += 1;
                    let want = (tenths / den + 1) as f64 / 10.0;
                    assert_eq!(round1(calc_grade(s, l_f, n)), want, "{s}/{l} n={n}");
                }
            }
        }
        assert!(checked > 10_000, "only {checked} cases");
    }

    #[test]
    fn the_approved_rounding_examples() {
        let grade = |s: f64, l: f64, n: f64| round1(calc_grade(s, l, n));
        assert_eq!(grade(8.5, 10.0, 1.0), 8.7);
        assert_eq!(grade(1.5, 10.0, 1.0), 2.4);
        assert_eq!(grade(9.5, 10.0, 1.0), 9.6);
        assert_eq!(grade(54.5, 90.0, 0.0), 5.5);
    }
}

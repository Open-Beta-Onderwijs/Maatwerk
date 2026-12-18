// SPDX-License-Identifier: AGPL-3.0-or-later

//! The trend arrow (F-08, decisions 12 of `docs/archive/phase-2/PLAN-2.md` and 13 here, design spec 2.4).

use std::cmp::Ordering;

use serde::Serialize;

use crate::attempts::{best_attempt, families};
use crate::averages::year_average;
use crate::model::{Exam, ScoreRecord};
use crate::round::{AverageFormat, clean, shown_average};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TrendLevel {
    StrongUp,
    SlightUp,
    Level,
    SlightDown,
    StrongDown,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Trend {
    /// The rounded grade of the most recent counted test.
    pub last: f64,
    /// The year average as shown under the school's format (decision 221).
    pub average: f64,
    /// `last - average`, exact: hundredths under a format of two decimals.
    pub d: f64,
    pub level: TrendLevel,
}

/// The level of `d`; `|d| < 0,5` is level, up to and including 1,0 is slight.
fn level_of(d: f64) -> TrendLevel {
    // Whole hundredths: `8,0 - 7,5` must be exactly 0,5 here, not 0,4999...
    let hundredths = (d * 100.0).round() as i64;
    match hundredths {
        h if h > 100 => TrendLevel::StrongUp,
        h if h >= 50 => TrendLevel::SlightUp,
        h if h > -50 => TrendLevel::Level,
        h if h >= -100 => TrendLevel::SlightDown,
        _ => TrendLevel::StrongDown,
    }
}

/// The arrow of one student in one year. Most recent = the highest volgnummer among the tests this
/// student has a grade for, with a weging above 0; `d` uses the two numbers on screen: the grade at
/// one decimal and the year average under `fmt`, the school's format for it (decision 221).
/// `None` without such a test.
pub fn trend(exams: &[Exam], rec: &ScoreRecord, fmt: AverageFormat) -> Option<Trend> {
    let last = families(exams)
        .into_iter()
        .filter(|family| family.head.weight() > 0.0)
        .filter_map(|family| {
            let grade = best_attempt(rec, &family.attempts)?.grade;
            Some((
                family.head.volgnummer.unwrap_or(0.0),
                &family.head.id,
                grade,
            ))
        })
        // On the same volgnummer the id decides, so the file order never does.
        .max_by(|a, b| {
            a.0.partial_cmp(&b.0)
                .unwrap_or(Ordering::Equal)
                .then(a.1.cmp(b.1))
        })?
        .2;
    let average = shown_average(year_average(exams, rec)?, fmt);
    let d = clean(last - average);
    Some(Trend {
        last,
        average,
        d,
        level: level_of(d),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;
    use crate::round::Method;

    fn exam(id: &str, nr: u32, weging: f64) -> Exam {
        serde_json::from_value(json!({
            "id": id, "volgnummer": nr, "weging": weging, "questions": []
        }))
        .unwrap()
    }

    fn record(grades: &[(&str, f64)]) -> ScoreRecord {
        let overrides: serde_json::Map<String, Value> = grades
            .iter()
            .map(|(id, g)| ((*id).to_owned(), json!({"cijfer": g})))
            .collect();
        serde_json::from_value(json!({"overrides": overrides})).unwrap()
    }

    /// Under the default format, afronden 1.
    fn trend_a1(exams: &[Exam], rec: &ScoreRecord) -> Option<Trend> {
        trend(exams, rec, AverageFormat::default())
    }

    /// A student's earlier grade and last grade, each with its weging.
    fn two(
        earlier: (f64, f64),
        last: (f64, f64),
        fmt: AverageFormat,
    ) -> (f64, f64, f64, TrendLevel) {
        let exams = [exam("a", 101, earlier.1), exam("b", 102, last.1)];
        let t = trend(&exams, &record(&[("a", earlier.0), ("b", last.0)]), fmt).unwrap();
        (t.last, t.average, t.d, t.level)
    }

    #[test]
    fn the_arrow_compares_with_the_average_as_shown() {
        // Review 1.0 Q1 (M16, decision 221): per row the raw average, afronden 1 (the default, as
        // before) and the format of the example.
        use TrendLevel::{Level, SlightDown, SlightUp, StrongUp};
        let a1 = AverageFormat::default();
        let k0 = AverageFormat::new(Method::Afkappen, 0).unwrap();
        let a0 = AverageFormat::new(Method::Afronden, 0).unwrap();
        // 4,8.
        let (earlier, last) = ((4.0, 1.0), (5.6, 1.0));
        assert_eq!(two(earlier, last, a1), (5.6, 4.8, 0.8, SlightUp));
        assert_eq!(two(earlier, last, k0), (5.6, 4.0, 1.6, StrongUp));
        // 7,45.
        let (earlier, last) = ((7.1, 1.0), (7.8, 1.0));
        assert_eq!(two(earlier, last, a1), (7.8, 7.5, 0.3, Level));
        assert_eq!(two(earlier, last, a0), (7.8, 7.0, 0.8, SlightUp));
        // 5,49.
        let (earlier, last) = ((6.0, 49.0), (5.0, 51.0));
        assert_eq!(two(earlier, last, a1), (5.0, 5.5, -0.5, SlightDown));
        assert_eq!(two(earlier, last, a0), (5.0, 5.0, 0.0, Level));
    }

    #[test]
    fn two_decimals_compare_in_hundredths() {
        // Decision 221 to the letter: d is last minus the shown average, under 0,5 is level.
        use TrendLevel::{Level, SlightDown, SlightUp, StrongUp};
        let a2 = AverageFormat::new(Method::Afronden, 2).unwrap();
        // 7,35: d 0,45; 7,3: d 0,5; 6,75: d 1,05.
        assert_eq!(two((6.9, 1.0), (7.8, 1.0), a2), (7.8, 7.35, 0.45, Level));
        assert_eq!(two((6.8, 1.0), (7.8, 1.0), a2), (7.8, 7.3, 0.5, SlightUp));
        assert_eq!(two((5.7, 1.0), (7.8, 1.0), a2), (7.8, 6.75, 1.05, StrongUp));
        // The same downwards.
        assert_eq!(two((7.8, 1.0), (6.9, 1.0), a2), (6.9, 7.35, -0.45, Level));
        assert_eq!(
            two((7.8, 1.0), (6.8, 1.0), a2),
            (6.8, 7.3, -0.5, SlightDown)
        );
    }

    #[test]
    fn the_approved_example() {
        // 6,0 (w1), 7,0 (w1), 8,0 (w2): average 7,25 shows 7,3; d = 8,0 - 7,3 = +0,7.
        let exams = [
            exam("a", 101, 1.0),
            exam("b", 102, 1.0),
            exam("c", 103, 2.0),
        ];
        let t = trend_a1(&exams, &record(&[("a", 6.0), ("b", 7.0), ("c", 8.0)])).unwrap();
        assert_eq!((t.last, t.average, t.d), (8.0, 7.3, 0.7));
        assert_eq!(t.level, TrendLevel::SlightUp);
    }

    #[test]
    fn the_approved_boundaries() {
        for (d, level) in [
            (0.0, TrendLevel::Level),
            (0.4, TrendLevel::Level),
            (-0.4, TrendLevel::Level),
            (0.5, TrendLevel::SlightUp),
            (1.0, TrendLevel::SlightUp),
            (1.1, TrendLevel::StrongUp),
            (-0.5, TrendLevel::SlightDown),
            (-1.0, TrendLevel::SlightDown),
            (-1.1, TrendLevel::StrongDown),
            (8.0 - 7.5, TrendLevel::SlightUp),
        ] {
            assert_eq!(level_of(d), level, "d = {d}");
        }
    }

    #[test]
    fn a_diagnostic_last_test_is_ignored() {
        let exams = [
            exam("a", 101, 1.0),
            exam("b", 102, 1.0),
            exam("d", 103, 0.0),
        ];
        let t = trend_a1(&exams, &record(&[("a", 6.0), ("b", 8.0), ("d", 2.0)])).unwrap();
        assert_eq!((t.last, t.average), (8.0, 7.0));
    }

    #[test]
    fn a_diagnostic_last_test_is_ignored_also_with_a_weging() {
        // Review 1.0 m36 (decision 222).
        let mut d = exam("d", 103, 1.0);
        d.diagnostic = true;
        let exams = [exam("a", 101, 1.0), exam("b", 102, 1.0), d];
        let t = trend_a1(&exams, &record(&[("a", 6.0), ("b", 8.0), ("d", 2.0)])).unwrap();
        assert_eq!((t.last, t.average, t.d), (8.0, 7.0, 1.0));
    }

    #[test]
    fn the_last_test_is_the_last_the_student_has_a_grade_for() {
        let exams = [
            exam("a", 101, 1.0),
            exam("b", 102, 1.0),
            exam("c", 103, 1.0),
        ];
        let t = trend_a1(&exams, &record(&[("a", 6.0), ("b", 8.0)])).unwrap();
        assert_eq!(t.last, 8.0);
    }

    #[test]
    fn a_tie_on_volgnummer_does_not_depend_on_the_file_order() {
        let (a, b) = (exam("a", 1, 1.0), exam("b", 1, 1.0));
        let rec = record(&[("a", 9.0), ("b", 5.0)]);
        let first = trend_a1(&[a.clone(), b.clone()], &rec).unwrap();
        let second = trend_a1(&[b, a], &rec).unwrap();
        assert_eq!(first, second);
    }

    #[test]
    fn one_test_is_level_and_no_grade_is_no_arrow() {
        let exams = [exam("a", 101, 1.0)];
        assert_eq!(
            trend_a1(&exams, &record(&[("a", 6.0)])).unwrap().level,
            TrendLevel::Level
        );
        assert_eq!(trend_a1(&exams, &record(&[])), None);
    }

    #[test]
    fn a_resit_counts_as_the_test_it_belongs_to() {
        let mut resit = exam("a-h", 101, 1.0);
        resit.parent_id = Some("a".to_owned());
        let exams = [exam("a", 101, 1.0), resit, exam("b", 102, 1.0)];
        let t = trend_a1(&exams, &record(&[("a", 4.0), ("a-h", 6.0), ("b", 8.0)])).unwrap();
        assert_eq!((t.last, t.average), (8.0, 7.0));
    }
}

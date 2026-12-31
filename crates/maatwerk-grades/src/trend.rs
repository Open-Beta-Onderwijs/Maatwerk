// SPDX-License-Identifier: AGPL-3.0-or-later

//! The trend arrow (F-08, decisions 12 of `docs/archive/phase-2/PLAN-2.md`, 13, 33 and 34 of
//! `docs/reference/grade-rules.md`, design spec 2.4).

use std::cmp::Ordering;

use serde::Serialize;

use crate::attempts::{best_attempt_at, families};
use crate::averages::year_average_at;
use crate::model::{Exam, ScoreRecord};
use crate::norm::Niveau;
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

/// A counted test the student has a grade for, by its original.
struct Graded<'a> {
    periode: Option<f64>,
    volgnummer: f64,
    id: &'a str,
    grade: f64,
}

impl Graded<'_> {
    /// By volgnummer; on the same one the id decides, so the file order never does.
    fn by_number(&self, other: &Self) -> Ordering {
        self.volgnummer
            .total_cmp(&other.volgnummer)
            .then(self.id.cmp(other.id))
    }

    /// By periode, then as [`Self::by_number`]; only for tests that both have a periode.
    fn by_periode(&self, other: &Self) -> Ordering {
        let periode = |g: &Self| g.periode.unwrap_or(0.0);
        periode(self)
            .total_cmp(&periode(other))
            .then_with(|| self.by_number(other))
    }
}

/// The most recent test (M3 decision 94): the highest volgnummer in the last periode that has a
/// grade. A test without a periode has no place in that order; it is the last only when its
/// volgnummer is higher than that of the test found so.
fn last_of(graded: Vec<Graded<'_>>) -> Option<Graded<'_>> {
    let (with, without): (Vec<_>, Vec<_>) = graded.into_iter().partition(|g| g.periode.is_some());
    let last = with.into_iter().max_by(Graded::by_periode);
    last.into_iter().chain(without).max_by(Graded::by_number)
}

/// The arrow of one student in one year. The last grade is that of the most recent test
/// ([`last_of`]) among those this student has a grade for, with a weging above 0; `d` uses the two
/// numbers on screen: the grade at one decimal and the year average under `fmt`, the school's
/// format for it (decision 221). `None` without such a test.
pub fn trend(exams: &[Exam], rec: &ScoreRecord, fmt: AverageFormat) -> Option<Trend> {
    trend_at(exams, rec, fmt, None)
}

/// As [`trend`], with the last grade and the average of the same level (M6 decision 76). `None`: of
/// two marks the lower level.
pub fn trend_at(
    exams: &[Exam],
    rec: &ScoreRecord,
    fmt: AverageFormat,
    niveau: Option<Niveau>,
) -> Option<Trend> {
    let graded = families(exams)
        .into_iter()
        .filter(|family| family.head.weight() > 0.0)
        .filter_map(|family| {
            Some(Graded {
                periode: family.head.periode,
                volgnummer: family.head.volgnummer.unwrap_or(0.0),
                id: &family.head.id,
                grade: best_attempt_at(rec, &family.attempts, niveau)?.grade,
            })
        })
        .collect();
    let last = last_of(graded)?.grade;
    let average = shown_average(year_average_at(exams, rec, niveau)?, fmt);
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

    /// `last` of tests given as (id, periode, volgnummer, grade), in both file orders.
    fn last_grade(tests: &[(&str, Value, u32, Option<f64>)]) -> f64 {
        let mut exams: Vec<Exam> = tests
            .iter()
            .map(|(id, periode, nr, _)| {
                serde_json::from_value(json!({
                    "id": id, "periode": periode, "volgnummer": nr, "weging": 1, "questions": []
                }))
                .unwrap()
            })
            .collect();
        let grades: Vec<(&str, f64)> = tests.iter().filter_map(|t| Some((t.0, t.3?))).collect();
        let rec = record(&grades);
        let last = trend_a1(&exams, &rec).unwrap().last;
        exams.reverse();
        assert_eq!(trend_a1(&exams, &rec).unwrap().last, last);
        last
    }

    #[test]
    fn a_test_of_an_earlier_periode_added_later_is_not_the_last() {
        // M3 decision 94: the periode goes before the volgnummer; as text or as a number.
        let tests = [
            ("a", json!("1"), 301, Some(6.0)),
            ("b", json!("2"), 302, Some(8.0)),
            ("late", json!(1), 303, Some(4.0)),
        ];
        assert_eq!(last_grade(&tests), 8.0);
    }

    #[test]
    fn a_later_periode_without_a_grade_does_not_count() {
        let tests = [
            ("a", json!("1"), 303, Some(6.0)),
            ("b", json!("2"), 301, Some(8.0)),
            ("c", json!("3"), 302, None),
        ];
        assert_eq!(last_grade(&tests), 8.0);
    }

    #[test]
    fn within_the_last_periode_the_highest_volgnummer_is_the_last() {
        let tests = [
            ("z", json!("1"), 304, Some(5.0)),
            ("b", json!("2"), 303, Some(8.0)),
            ("a", json!("2"), 302, Some(7.0)),
        ];
        assert_eq!(last_grade(&tests), 8.0);
    }

    #[test]
    fn new_numbers_do_not_make_a_test_of_an_earlier_periode_the_last() {
        // The two swap numbers; a jaarlaag in the number does not matter either.
        for (one, two) in [(301, 302), (302, 301), (401, 301)] {
            let tests = [
                ("a", json!("1"), one, Some(6.0)),
                ("b", json!("2"), two, Some(8.0)),
            ];
            assert_eq!(last_grade(&tests), 8.0, "{one} and {two}");
        }
    }

    #[test]
    fn a_test_without_a_periode_keeps_its_place_by_volgnummer() {
        // As before M3 decision 94: next to the last test of the last periode the number decides.
        for none in [json!(null), json!(""), json!("SE")] {
            let tests = |nr| {
                [
                    ("a", json!("1"), 303, Some(6.0)),
                    ("b", json!("2"), 302, Some(8.0)),
                    ("none", none.clone(), nr, Some(4.0)),
                ]
            };
            assert_eq!(last_grade(&tests(301)), 8.0);
            assert_eq!(last_grade(&tests(304)), 4.0);
        }
    }

    #[test]
    fn a_resit_does_not_move_its_test_to_a_later_periode() {
        // The original's periode counts, as its volgnummer does.
        let exam = |v: Value| serde_json::from_value::<Exam>(v).unwrap();
        let exams = [
            exam(json!({"id": "a", "periode": "1", "volgnummer": 301, "weging": 1})),
            exam(json!({"id": "a-h", "periode": "3", "volgnummer": 301, "parent_id": "a"})),
            exam(json!({"id": "b", "periode": "2", "volgnummer": 302, "weging": 1})),
        ];
        let t = trend_a1(&exams, &record(&[("a", 4.0), ("a-h", 6.0), ("b", 8.0)])).unwrap();
        assert_eq!(t.last, 8.0);
    }
}

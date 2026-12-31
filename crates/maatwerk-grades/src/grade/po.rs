// SPDX-License-Identifier: AGPL-3.0-or-later

//! The grade of a PO, from its rubric.

use super::marks::Marks;
use super::{Results, finish};
use crate::model::{Exam, Override, PoGrading, QuestionScores, ScoreValue};
use crate::niveaus::NiveauPoints;
use crate::round::{clean, round1};
use crate::rubric::{Soort, lines_sum, po_grade, with_lines};
use crate::taxonomie::Taxonomie;

/// A PO (step 22, decision 16): the rubric's categories are its questions, scored in whole points
/// from 0 to the category max. Normal and bonus scores count in the points, only normal maxima in
/// the max, diagnostic categories in neither. Grade = 10 × points ÷ max between 1,0 and 10,0,
/// rounded to one decimal; no n-term, no RTTI.
///
/// Scores read as for a test: `N` is 0 and gradeable, a value out of range, with a fraction or
/// text is 0 and not gradeable. Without an attached rubric there is no max, so no grade.
///
/// Bonus/malus lines (decisions 17, 28): the rubric grade plus the group's and the student's own
/// lines, held between 1,0 and 10,0 once, at the end. Lines alone give no grade.
pub(super) fn calc_po_results(
    exam: &Exam,
    scores: &QuestionScores,
    over: Option<&Override>,
    po: Option<&PoGrading>,
) -> Results {
    let mut normal_max = 0.0;
    let mut bonus_max = 0.0;
    let mut scored = 0.0;
    let mut gradeable = false;
    for cat in exam.rubric.iter().flat_map(|r| &r.categories) {
        let max = f64::from(cat.whole_max().unwrap_or(0));
        match cat.soort {
            Soort::Normaal => normal_max += max,
            Soort::Bonus => bonus_max += max,
            Soort::Diagnostisch => continue,
        }
        let Some(raw) = scores.get(&cat.id) else {
            continue;
        };
        let value = ScoreValue::of(raw);
        let points = value.valid_points(max).filter(|p| p.fract() == 0.0);
        if points.is_some() || value == ScoreValue::NotMade {
            gradeable = true;
        }
        scored += points.unwrap_or(0.0);
    }
    let rubric_grade = (gradeable && normal_max > 0.0)
        .then(|| po_grade(scored, normal_max).map(round1))
        .flatten();
    let lines = po.map_or(0.0, |p| {
        clean(lines_sum(&p.group_lines) + lines_sum(&p.own_lines))
    });
    let calculated = rubric_grade.map(|g| with_lines(g, lines));
    let mut results = finish(
        scored,
        normal_max,
        bonus_max,
        Marks::one(calculated, over),
        NiveauPoints::new(Taxonomie::Geen),
    );
    results.rubric_grade = rubric_grade;
    results
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;
    use crate::grade::tests::{exam_of, four, scores_of};
    use crate::grade::{RttiPct, calc_results, exam_results, exam_scores};
    use crate::model::ScoreRecord;

    /// The design's PO (spec 4.13): normal 3 + 8 + 6, bonus 4, diagnostic 5; max 17.
    fn po() -> Exam {
        exam_of(
            json!({"id": "p", "kind": "po", "n_term": 3, "questions": [],
            "rubric": {"categories": [
                {"id": "intro", "max": 3, "soort": "normaal"},
                {"id": "theorie", "max": 8, "soort": "normaal"},
                {"id": "figuren", "max": 6, "soort": "normaal"},
                {"id": "orig", "max": 4, "soort": "bonus"},
                {"id": "diag", "max": 5, "soort": "diagnostisch"}
            ]}}),
        )
    }

    #[test]
    fn a_po_grade_is_ten_times_points_over_max_without_n_term() {
        // 14/17 -> 8,235... -> 8,2; the n-term 3 in the file is ignored (decision 16).
        let r = calc_results(
            &po(),
            &scores_of(json!({"intro": 2, "theorie": 7, "figuren": 5, "diag": 5})),
            None,
        );
        assert_eq!((r.scored, r.normal_max, r.bonus_max), (14.0, 17.0, 4.0));
        assert_eq!(r.grade, Some(8.2));
        assert!(r.has_bonus);
        // No RTTI for a PO.
        assert_eq!(
            [r.pct("R"), r.pct("T1"), r.pct("T2"), r.pct("I")],
            [RttiPct::Nvt; 4]
        );
    }

    #[test]
    fn a_po_bonus_counts_in_the_points_and_the_grade_stops_at_ten() {
        let r = calc_results(
            &po(),
            &scores_of(json!({"intro": 3, "theorie": 8, "figuren": 4, "orig": 4})),
            None,
        );
        assert_eq!(r.scored, 19.0);
        assert_eq!(r.grade, Some(10.0));
        // Nothing earned is 1,0, not 0.
        let zero = calc_results(&po(), &scores_of(json!({"intro": 0})), None);
        assert_eq!(zero.grade, Some(1.0));
    }

    #[test]
    fn a_po_score_must_be_whole_and_in_range() {
        // Whole points only (decision 16): 2,5 and 9 (over 8) earn 0 and make nothing gradeable.
        let bad = calc_results(&po(), &scores_of(json!({"intro": 2.5, "theorie": 9})), None);
        assert_eq!((bad.scored, bad.grade), (0.0, None));
        let r = calc_results(&po(), &scores_of(json!({"intro": 2.5, "theorie": 8})), None);
        assert_eq!(r.scored, 8.0);
        assert_eq!(r.grade, Some(round1(80.0 / 17.0)));
        // Only a diagnostic category scored: no grade.
        let diag = calc_results(&po(), &scores_of(json!({"diag": 3})), None);
        assert_eq!(diag.grade, None);
    }

    #[test]
    fn a_po_without_its_rubric_has_no_grade_but_keeps_an_override() {
        let mut exam = po();
        exam.rubric = None;
        let r = calc_results(&exam, &scores_of(json!({"intro": 3})), None);
        assert_eq!((r.normal_max, r.grade), (0.0, None));
        let over = Override {
            cijfer: Some(7.0),
            berekend: None,
            apart: None,
        };
        assert_eq!(
            calc_results(&exam, &QuestionScores::new(), Some(&over)).grade,
            Some(7.0)
        );
    }

    /// A PO of one normal category of 50 points, so 49 points is 9,8.
    fn po50() -> Exam {
        exam_of(json!({"id": "p", "kind": "po", "rubric": {"categories": [
            {"id": "c", "max": 50, "soort": "normaal"}
        ]}}))
    }

    fn po_record(points: u32, group: Value, own: Value) -> ScoreRecord {
        serde_json::from_value(json!({
            "scores": {"p": {"c": points}},
            "po": {"p": {"groupLines": group, "ownLines": own, "projectgroep": "g1"}}
        }))
        .unwrap()
    }

    fn line(v: Value) -> Value {
        json!([{"label": "x", "value": v}])
    }

    #[test]
    fn po_lines_add_to_the_rubric_grade_held_once_at_the_end() {
        // Decision 28: R 9,8 + 0,5 − 0,5 = 9,8 (not 10,0 − 0,5 = 9,5).
        let r = exam_results(&po_record(49, line(json!(0.5)), line(json!(-0.5))), &po50()).unwrap();
        assert_eq!((r.rubric_grade, r.grade), (Some(9.8), Some(9.8)));
        // Over 10 and under 1 are held.
        let high = exam_results(&po_record(49, line(json!(0.5)), json!([])), &po50()).unwrap();
        assert_eq!(high.grade, Some(10.0));
        let low = exam_results(&po_record(0, json!([]), line(json!(-0.5))), &po50()).unwrap();
        assert_eq!((low.rubric_grade, low.grade), (Some(1.0), Some(1.0)));
        // The design's example: 14/17 is 8,2; a group line −0,5 gives 7,7.
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"p": {"intro": 2, "theorie": 6, "figuren": 4, "orig": 2}},
            "po": {"p": {"groupLines": line(json!(-0.5))}}
        }))
        .unwrap();
        let design = exam_results(&rec, &po()).unwrap();
        assert_eq!((design.rubric_grade, design.grade), (Some(8.2), Some(7.7)));
    }

    #[test]
    fn several_lines_add_up_without_noise() {
        // 0,1 + 0,2 is 0,30000000000000004 in floating point.
        let group = json!([{"value": 0.1}, {"value": 0.2}, {"label": "y", "value": -1}]);
        let r = exam_results(&po_record(35, group, line(json!("0.3"))), &po50()).unwrap();
        assert_eq!(r.rubric_grade, Some(7.0));
        assert_eq!(r.grade, Some(6.6));
    }

    #[test]
    fn invalid_po_lines_count_nothing() {
        for bad in [
            json!(0.25),
            json!(9.5),
            json!(-10),
            json!(0),
            json!("x"),
            json!(null),
        ] {
            let r = exam_results(&po_record(35, line(bad.clone()), json!([])), &po50()).unwrap();
            assert_eq!(r.grade, Some(7.0), "{bad}");
        }
        // A damaged line list or line is skipped, not fatal.
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"p": {"c": 35}},
            "po": {"p": {"groupLines": 3, "ownLines": [5, {"value": 1}]}}
        }))
        .unwrap();
        assert_eq!(exam_results(&rec, &po50()).unwrap().grade, Some(8.0));
        assert!(crate::rubric::line_valid(-9.0) && crate::rubric::line_valid(0.3));
    }

    #[test]
    fn po_lines_alone_give_no_grade_and_a_test_ignores_them() {
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"p": {}},
            "po": {"p": {"groupLines": line(json!(1))}}
        }))
        .unwrap();
        assert!(exam_results(&rec, &po50()).is_none_or(|r| r.grade.is_none()));
        // A test with a `po` entry under its id (not written by the app) keeps its grade.
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"e": {"q1": 10, "q2": 10, "q3": 10, "q4": 10}},
            "po": {"e": {"groupLines": line(json!(-2))}}
        }))
        .unwrap();
        let r = exam_results(&rec, &four()).unwrap();
        assert_eq!((r.grade, r.rubric_grade), (Some(10.0), None));
    }

    #[test]
    fn an_override_replaces_the_po_result_with_lines() {
        let mut rec = po_record(35, line(json!(1)), json!([]));
        rec.overrides.insert(
            "p".into(),
            Override {
                cijfer: Some(6.0),
                berekend: Some(8.0),
                apart: None,
            },
        );
        let r = exam_results(&rec, &po50()).unwrap();
        // The calculated grade includes the lines, so the override (set at 8,0) is not stale.
        assert_eq!((r.grade, r.calculated_grade), (Some(6.0), Some(8.0)));
        assert!(r.overridden && !r.override_stale);
    }

    #[test]
    fn a_pos_scores_are_its_categories_not_questions() {
        let mut exam = po();
        exam.questions =
            vec![serde_json::from_value(json!({"id": "q1", "max_points": 10})).unwrap()];
        let rec: ScoreRecord =
            serde_json::from_value(json!({"scores": {"p": {"intro": 3, "q1": 10, "gone": 1}}}))
                .unwrap();
        let scores = exam_scores(&rec, &exam);
        assert_eq!(scores.len(), 1);
        assert_eq!(exam_results(&rec, &exam).unwrap().scored, 3.0);
    }

    #[test]
    fn a_po_has_no_rtti() {
        // Decision 19.
        let exam = exam_of(json!({"id": "e", "kind": "po", "questions": [
            {"id": "q1", "max_points": 10, "rtti": "R"}
        ]}));
        assert_eq!(
            calc_results(&exam, &scores_of(json!({"q1": 8})), None).pct("R"),
            RttiPct::Nvt
        );
    }
}

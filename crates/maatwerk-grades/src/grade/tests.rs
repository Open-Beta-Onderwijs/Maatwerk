// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::{Value, json};

use super::*;

pub fn exam_of(v: Value) -> Exam {
    serde_json::from_value(v).unwrap()
}

pub fn scores_of(v: Value) -> QuestionScores {
    serde_json::from_value(v).unwrap()
}

/// 4 questions of 10 points, R T1 T2 I, n = 1.
pub fn four() -> Exam {
    exam_of(json!({"id": "e", "n_term": 1, "questions": [
        {"id": "q1", "max_points": 10, "rtti": "R"},
        {"id": "q2", "max_points": 10, "rtti": "T1"},
        {"id": "q3", "max_points": 10, "rtti": "T2"},
        {"id": "q4", "max_points": 10, "rtti": "I"}
    ]}))
}

/// Normal 10 + 10, bonus 5, diag 5, n = 1.
fn mixed() -> Exam {
    exam_of(json!({"id": "e", "n_term": 1, "questions": [
        {"id": "q1", "max_points": 10, "rtti": "R"},
        {"id": "q2", "max_points": 10, "rtti": "T1"},
        {"id": "b", "max_points": 5, "rtti": "T1", "kind": "bonus"},
        {"id": "d", "max_points": 5, "rtti": "I", "kind": "diag"}
    ]}))
}

fn pct(p: f64) -> RttiPct {
    RttiPct::Pct(p)
}

#[test]
fn the_approved_entry_table() {
    // Decision 4 and 5: (scores, points, grade, R, T1, T2, I).
    let n = RttiPct::Nvt;
    let cases = [
        (
            json!({"q1": 8, "q2": 6, "q3": 4, "q4": 2}),
            20.0,
            Some(5.5),
            pct(80.0),
            pct(60.0),
            pct(40.0),
            pct(20.0),
        ),
        (
            json!({"q1": 8, "q2": 6}),
            14.0,
            Some(4.2),
            pct(80.0),
            pct(60.0),
            n,
            n,
        ),
        (
            json!({"q1": 8, "q2": 6, "q3": "N", "q4": null}),
            14.0,
            Some(4.2),
            pct(80.0),
            pct(60.0),
            pct(0.0),
            pct(0.0),
        ),
        (
            json!({"q1": "N", "q2": "N", "q3": "N", "q4": "N"}),
            0.0,
            Some(1.0),
            pct(0.0),
            pct(0.0),
            pct(0.0),
            pct(0.0),
        ),
        (json!({}), 0.0, None, n, n, n, n),
        (
            json!({"q1": 12, "q2": 6, "q3": 4, "q4": 2}),
            12.0,
            Some(3.7),
            pct(0.0),
            pct(60.0),
            pct(40.0),
            pct(20.0),
        ),
        (
            json!({"q1": "abc", "q2": 6, "q3": 4, "q4": 2}),
            12.0,
            Some(3.7),
            pct(0.0),
            pct(60.0),
            pct(40.0),
            pct(20.0),
        ),
        (json!({"q1": 12}), 0.0, None, pct(0.0), n, n, n),
    ];
    for (input, points, grade, r, t1, t2, i) in cases {
        let res = calc_results(&four(), &scores_of(input.clone()), None);
        assert_eq!(res.scored, points, "{input}");
        assert_eq!(res.normal_max, 40.0, "{input}");
        assert_eq!(res.grade, grade, "{input}");
        assert_eq!(
            (res.pct("R"), res.pct("T1"), res.pct("T2"), res.pct("I")),
            (r, t1, t2, i),
            "{input}"
        );
    }
}

#[test]
fn the_approved_bonus_and_diag_table() {
    for (input, points, grade) in [
        (json!({"q1": 7, "q2": 7}), 14.0, Some(7.3)),
        (json!({"q1": 7, "q2": 7, "b": 3}), 17.0, Some(8.7)),
        (json!({"q1": 10, "q2": 6, "b": 5}), 21.0, Some(10.0)),
        (json!({"b": 3}), 3.0, Some(2.4)),
        (json!({"d": 3}), 0.0, None),
        (json!({"q1": 7, "q2": 7, "d": 5}), 14.0, Some(7.3)),
    ] {
        let res = calc_results(&mixed(), &scores_of(input.clone()), None);
        assert_eq!(res.scored, points, "{input}");
        assert_eq!(res.normal_max, 20.0, "{input}");
        assert_eq!(res.grade, grade, "{input}");
    }
}

#[test]
fn bonus_and_diag_stay_out_of_rtti() {
    let res = calc_results(&mixed(), &scores_of(json!({"q1": 7, "b": 5, "d": 5})), None);
    assert_eq!(res.pct("R"), pct(70.0));
    assert_eq!(res.pct("T1"), RttiPct::Nvt);
    assert_eq!(res.pct("I"), RttiPct::Nvt);
}

#[test]
fn the_approved_override_examples() {
    let exam = four();
    let over = Override {
        cijfer: Some(6.0),
        berekend: Some(4.6),
        apart: None,
    };
    let res = calc_results(
        &exam,
        &scores_of(json!({"q1": 8, "q2": 6, "q3": 2, "q4": 0})),
        Some(&over),
    );
    assert_eq!(res.grade, Some(6.0));
    assert_eq!(res.calculated_grade, Some(4.6));
    assert_eq!(res.scored, 16.0);
    assert_eq!(
        (res.pct("R"), res.pct("T1"), res.pct("T2"), res.pct("I")),
        (pct(80.0), pct(60.0), pct(20.0), pct(0.0))
    );
    assert!(res.overridden && !res.override_stale);

    let later = calc_results(
        &exam,
        &scores_of(json!({"q1": 9, "q2": 6, "q3": 2, "q4": 0})),
        Some(&over),
    );
    assert_eq!(later.grade, Some(6.0));
    assert_eq!(later.calculated_grade, Some(4.8));
    assert!(later.override_stale);

    let only = Override {
        cijfer: Some(7.5),
        berekend: None,
        apart: None,
    };
    let res = calc_results(&exam, &QuestionScores::new(), Some(&only));
    assert_eq!(res.grade, Some(7.5));
    assert_eq!(res.calculated_grade, None);
    assert_eq!(res.pct("R"), RttiPct::Nvt);
    assert!(!res.override_stale);
}

#[test]
fn an_override_is_rounded_like_any_grade() {
    let over = Override {
        cijfer: Some(6.25),
        berekend: None,
        apart: None,
    };
    assert_eq!(
        calc_results(&four(), &QuestionScores::new(), Some(&over)).grade,
        Some(6.3)
    );
}

#[test]
fn an_unknown_rtti_tag_counts_in_the_grade_only() {
    // Decision 18. The reference crashed on this (B28).
    let exam = exam_of(json!({"id": "e", "n_term": 1, "questions": [
        {"id": "q1", "max_points": 10, "rtti": "R"},
        {"id": "q2", "max_points": 10, "rtti": "X"}
    ]}));
    let res = calc_results(&exam, &scores_of(json!({"q1": 8, "q2": 6})), None);
    assert_eq!(
        (res.scored, res.normal_max, res.grade),
        (14.0, 20.0, Some(7.3))
    );
    assert_eq!(res.pct("R"), pct(80.0));
    assert_eq!(
        (res.pct("T1"), res.pct("T2"), res.pct("I")),
        (RttiPct::Nvt, RttiPct::Nvt, RttiPct::Nvt)
    );
}

#[test]
fn an_unknown_question_kind_counts_as_normal() {
    // Decision 23.
    let exam = exam_of(json!({"id": "e", "n_term": 1, "questions": [
        {"id": "q1", "max_points": 10, "rtti": "R"},
        {"id": "q2", "max_points": 10, "rtti": "T1", "kind": "x"}
    ]}));
    let res = calc_results(&exam, &scores_of(json!({"q1": 8, "q2": 6})), None);
    assert_eq!(
        (res.scored, res.normal_max, res.grade),
        (14.0, 20.0, Some(7.3))
    );
    assert_eq!(res.pct("T1"), pct(60.0));
}

#[test]
fn point_totals_have_no_floating_point_noise() {
    let exam = exam_of(json!({"id": "e", "questions": [
        {"id": "a", "max_points": 1, "rtti": "R"},
        {"id": "b", "max_points": 1, "rtti": "R"}
    ]}));
    assert_eq!(
        calc_results(&exam, &scores_of(json!({"a": 0.1, "b": 0.2})), None).scored,
        0.3
    );
}

#[test]
fn exam_without_a_maximum_has_no_grade() {
    let exam = exam_of(json!({"id": "e", "questions": [
        {"id": "b", "max_points": 5, "rtti": "R", "kind": "bonus"}
    ]}));
    assert_eq!(
        calc_results(&exam, &scores_of(json!({"b": 3})), None).grade,
        None
    );
}

#[test]
fn exam_results_ignores_scores_of_removed_questions() {
    let rec: ScoreRecord = serde_json::from_value(json!({
        "scores": {"e": {"gone": 5}, "other": {"q1": 5}}
    }))
    .unwrap();
    assert_eq!(exam_results(&rec, &four()), None);
}

#[test]
fn results_serialize_as_the_ui_expects() {
    let res = calc_results(&four(), &scores_of(json!({"q1": 8})), None);
    let v = serde_json::to_value(res).unwrap();
    assert_eq!(v["normalMax"], json!(40.0));
    assert_eq!(v["R"], json!(80.0));
    assert_eq!(v["T1"], json!("NVT"));
    assert_eq!(v["rttiPoints"]["R"]["scored"], json!(8.0));
}

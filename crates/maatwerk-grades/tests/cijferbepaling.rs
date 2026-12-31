// SPDX-License-Identifier: AGPL-3.0-or-later

//! The cijferbepaling: N-term, Cesuur, Goed per punt and Fout per punt (M6 decisions 47 to 49, 56
//! and 71 to 75). The numbers are those the user approved: the table of M6.2 in `PLAN.md`, the
//! examples of `M6.2-rules.md` and the table of `M6-tooltips.md`.

use maatwerk_grades::{
    Exam, Norm, Results, ScoreRecord, calc_grade, exam_results, norm_graph, norm_info, round1,
};
use serde_json::{Value, json};

fn n(n_term: f64) -> Norm {
    Norm::Nterm { n_term }
}

fn cesuur(percentage: f64) -> Norm {
    Norm::Cesuur {
        percentage,
        cijfer: 5.5,
    }
}

fn goed(punten: f64) -> Norm {
    Norm::Goed { punten }
}

fn fout(punten: f64) -> Norm {
    Norm::Fout { punten }
}

fn check(max: f64, norms: &[Norm], rows: &[(f64, &[f64])]) {
    for (points, want) in rows {
        let got: Vec<f64> = norms
            .iter()
            .map(|norm| round1(calc_grade(*points, max, *norm)))
            .collect();
        assert_eq!(&got, want, "{points} of {max}");
    }
}

/// A toets with one normal question per maximum and one bonus question.
fn results(norm: Value, questions: Value, scores: Value, over: Value) -> Results {
    let exam: Exam = serde_json::from_value(
        json!({ "id": "t", "n_term": 1, "norm": norm, "questions": questions }),
    )
    .unwrap();
    let mut rec = json!({ "scores": { "t": scores } });
    if !over.is_null() {
        rec["overrides"] = json!({ "t": over });
    }
    let rec: ScoreRecord = serde_json::from_value(rec).unwrap();
    exam_results(&rec, &exam).unwrap()
}

fn normal(max: u32) -> Value {
    json!({ "id": "q1", "max_points": max, "rtti": "R", "kind": "normal" })
}

fn bonus(max: u32) -> Value {
    json!({ "id": "b", "max_points": max, "rtti": "R", "kind": "bonus" })
}

#[test]
fn the_approved_table_of_the_plan() {
    check(
        40.0,
        &[n(1.0), cesuur(60.0), goed(4.0), fout(4.0)],
        &[
            (12.0, &[3.7, 3.3, 3.0, 3.0]),
            (20.0, &[5.5, 4.8, 5.0, 5.0]),
            (24.0, &[6.4, 5.5, 6.0, 6.0]),
            (30.0, &[7.8, 7.2, 7.5, 7.5]),
            (36.0, &[9.1, 8.9, 9.0, 9.0]),
        ],
    );
}

#[test]
fn the_examples_of_the_tooltips() {
    for (norm, want) in [
        (n(0.5), [2.8, 5.0, 7.3, 10.0]),
        (n(1.0), [3.3, 5.5, 7.8, 10.0]),
        (n(1.5), [3.8, 6.0, 8.3, 10.0]),
        (cesuur(50.0), [3.3, 5.5, 7.8, 10.0]),
        (cesuur(60.0), [2.9, 4.8, 7.2, 10.0]),
        (cesuur(70.0), [2.6, 4.2, 6.3, 10.0]),
        (goed(1.5), [3.3, 6.7, 10.0, 10.0]),
        (goed(2.0), [2.5, 5.0, 7.5, 10.0]),
        (goed(2.5), [2.0, 4.0, 6.0, 8.0]),
        (fout(1.5), [1.0, 3.3, 6.7, 10.0]),
        (fout(2.0), [2.5, 5.0, 7.5, 10.0]),
        (fout(2.5), [4.0, 6.0, 8.0, 10.0]),
    ] {
        let got = [5.0, 10.0, 15.0, 20.0].map(|s| round1(calc_grade(s, 20.0, norm)));
        assert_eq!(got, want, "{norm:?}");
    }
}

/// Question 1: the edge of the percentage.
#[test]
fn a_cesuur_of_95_percent() {
    check(
        40.0,
        &[cesuur(95.0)],
        &[(38.0, &[5.5]), (39.0, &[7.8]), (40.0, &[10.0])],
    );
}

/// Question 2.
#[test]
fn bonus_above_full_marks_goes_on_in_the_formula() {
    check(
        20.0,
        &[n(1.0), cesuur(60.0), goed(2.5), fout(2.5)],
        &[
            (18.0, &[9.1, 8.9, 7.2, 9.2]),
            (20.0, &[10.0, 10.0, 8.0, 10.0]),
            (22.0, &[10.0, 10.0, 8.8, 10.0]),
            (26.0, &[10.0, 10.0, 10.0, 10.0]),
        ],
    );
    let r = results(
        json!({ "methode": "goed", "punten": 2.5 }),
        json!([normal(20), bonus(6)]),
        json!({ "q1": 20, "b": 2 }),
        Value::Null,
    );
    assert_eq!((r.scored, r.normal_max, r.grade), (22.0, 20.0, Some(8.8)));
}

/// Full marks are a 10 with every N-term, also outside the limits of the field.
#[test]
fn full_marks_are_a_10_with_every_n_term() {
    for max in 1..=200 {
        for tenth in -5..=40 {
            let (max, norm) = (f64::from(max), n(f64::from(tenth) / 10.0));
            for above in [0.0, 0.5, 7.0] {
                assert_eq!(calc_grade(max + above, max, norm), 10.0, "{max} {norm:?}");
            }
        }
    }
}

fn norms() -> [Value; 4] {
    [
        json!({ "methode": "cesuur", "percentage": 60, "cijfer": 5.5 }),
        json!({ "methode": "goed", "punten": 2.5 }),
        json!({ "methode": "fout", "punten": 2.5 }),
        json!({ "methode": "goed", "punten": 4 }),
    ]
}

/// Question 3: only a bonus question of 5 punten, scored 3.
#[test]
fn no_normal_points_give_no_cijfer() {
    for norm in norms() {
        let of = |over| results(norm.clone(), json!([bonus(5)]), json!({ "b": 3 }), over);
        assert_eq!(of(Value::Null).grade, None, "{norm}");
        assert_eq!(
            of(json!({ "cijfer": 6.5, "berekend": null })).grade,
            Some(6.5)
        );
    }
    assert_eq!(norm_info(goed(2.5), 0.0), None);
    assert!(norm_graph(goed(2.5), 0.0).is_empty());
}

/// Question 4.
#[test]
fn voldoende_vanaf_and_the_lowest_and_highest_cijfer() {
    let info = norm_info(cesuur(60.0), 37.0).unwrap();
    assert_eq!(info.voldoende_vanaf, Some(22.0));
    assert_eq!(info.cesuur_punten, Some(22.2));
    assert_eq!((info.laagste, info.hoogste), (1.0, 10.0));
    assert_eq!(round1(calc_grade(21.5, 37.0, cesuur(60.0))), 5.4);

    let info = norm_info(goed(4.0), 20.0).unwrap();
    assert_eq!((info.voldoende_vanaf, info.hoogste), (None, 5.0));
    // Bonus could still reach it, and is left out.
    assert_eq!(round1(calc_grade(22.0, 20.0, goed(4.0))), 5.5);

    let info = norm_info(fout(5.0), 20.0).unwrap();
    assert_eq!((info.voldoende_vanaf, info.laagste), (Some(0.0), 6.0));
}

/// The search by halves finds what trying every half point finds.
#[test]
fn voldoende_vanaf_is_the_first_half_point_that_passes() {
    for max in 1..=60 {
        let max = f64::from(max);
        for norm in (0..=30)
            .map(|t| n(f64::from(t) / 10.0))
            .chain((1..=19).map(|p| cesuur(f64::from(p) * 5.0)))
            .chain((1..=100).map(|t| goed(f64::from(t) / 10.0)))
            .chain((1..=100).map(|t| fout(f64::from(t) / 10.0)))
        {
            let first = (0..=(2.0 * max) as u32)
                .map(|half| f64::from(half) / 2.0)
                .find(|s| round1(calc_grade(*s, max, norm)) >= 5.5);
            let got = norm_info(norm, max).unwrap().voldoende_vanaf;
            assert_eq!(got, first, "{norm:?} of {max}");
        }
    }
}

/// Question 5: 24 of 40 punten.
#[test]
fn a_damaged_norm_gives_no_cijfer() {
    let of = |norm: Value, over| results(norm, json!([normal(40)]), json!({ "q1": 24 }), over);
    assert_eq!(of(norms()[0].clone(), Value::Null).grade, Some(5.5));
    let damaged = json!({ "methode": "cesuur", "cijfer": 5.5 });
    assert_eq!(of(damaged.clone(), Value::Null).grade, None);
    let over = json!({ "cijfer": 6.5, "berekend": 5.5 });
    assert_eq!(of(damaged, over).grade, Some(6.5));
}

/// Section 3 of the note (M6 decision 59).
#[test]
fn only_n_is_the_lowest_cijfer_and_nothing_entered_is_none() {
    let of = |norm: &Value, score: Value| {
        results(
            norm.clone(),
            json!([normal(20)]),
            json!({ "q1": score }),
            Value::Null,
        )
        .grade
    };
    let [cesuur, goed, fout, _] = norms();
    for (norm, lowest) in [(cesuur, 1.0), (goed, 1.0), (fout, 2.0)] {
        assert_eq!(of(&norm, json!("N")), Some(lowest), "{norm}");
        assert_eq!(of(&norm, json!(21)), None, "{norm}");
    }
}

/// Rounding on exact halves: against integer arithmetic, for every half point.
#[test]
fn an_exact_half_goes_up_with_every_cijferbepaling() {
    let mut halves = 0;
    let mut same = |norm: Norm, s2: i64, l: i64, num: i64, den: i64| {
        // The grade is num / den; in tenths, half up, between 1 and 10.
        let tenths = (20 * num + den).div_euclid(2 * den).clamp(10, 100);
        halves += i64::from((20 * num + den).rem_euclid(2 * den) == 0);
        let got = round1(calc_grade(s2 as f64 / 2.0, l as f64, norm));
        assert_eq!(got, tenths as f64 / 10.0, "{s2}/2 of {l}, {norm:?}");
    };
    for l in 1..=100_i64 {
        for s2 in 0..=2 * l {
            for x in 1..=60_i64 {
                let punten = x as f64 / 10.0;
                same(goed(punten), s2, l, 5 * s2, x);
                same(fout(punten), s2, l, 10 * x - 5 * (2 * l - s2), x);
            }
            for p in (5..=95_i64).step_by(5) {
                // S = s2 / 2 and C = p * l / 100: both in 1/200.
                let (s, c, max) = (100 * s2, 2 * p * l, 200 * l);
                let (num, den) = if s <= c {
                    (2 * c + 9 * s, 2 * c)
                } else {
                    (11 * (max - c) + 9 * (s - c), 2 * (max - c))
                };
                same(cesuur(p as f64), s2, l, num, den);
            }
        }
    }
    assert!(halves > 10_000, "only {halves} halves");
}

#[test]
fn the_graph_goes_by_half_points() {
    let graph = norm_graph(goed(2.5), 20.0);
    assert_eq!(graph.len(), 41);
    assert_eq!((graph[0], graph[40]), ((0.0, 1.0), (20.0, 8.0)));
    assert_eq!(graph[13], (6.5, 2.6));
    let large = norm_graph(n(1.0), 1000.0);
    assert_eq!(large.len(), 401);
    assert_eq!(large[400], (1000.0, 10.0));
}

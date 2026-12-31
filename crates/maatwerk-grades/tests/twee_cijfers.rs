// SPDX-License-Identifier: AGPL-3.0-or-later

//! Two marks for a class of two levels (M6 decisions 50, 51, 62 and 75 to 84). The numbers are the
//! examples of `M6.2-rules.md`, which the user approved.

use maatwerk_grades::Niveau::{Havo, Vmbo, Vwo};
use maatwerk_grades::rapport::{Ranking, ranking};
use maatwerk_grades::{
    AverageFormat, BinStep, Exam, Group, HistoryEntry, Niveau, Results, ScoreRecord, TrendLevel,
    average_niveaus, best_attempt_at, exam_niveaus, exam_results, grade_group, histogram,
    mean_of_averages, niveau_seen_as, resolve_best_attempts, round1, se_average, shown_average,
    stats, student_niveaus, trend_at, year_average_at,
};
use serde_json::{Value, json};

/// A toets of 40 punten.
fn exam(id: &str, extra: Value) -> Exam {
    let mut v = json!({ "id": id, "n_term": 1, "questions": [
        { "id": "q1", "max_points": 40, "rtti": "R", "kind": "normal" }
    ]});
    let extra = extra.as_object().unwrap().clone();
    v.as_object_mut().unwrap().extend(extra);
    serde_json::from_value(v).unwrap()
}

fn two(havo: u32, vwo: u32) -> Value {
    json!({ "methode": "cesuur", "apart": {
        "havo": { "percentage": havo, "cijfer": 5.5 },
        "vwo": { "percentage": vwo, "cijfer": 5.5 },
    }})
}

/// Toets K of the note, with the fields given.
fn k(id: &str, extra: Value) -> Exam {
    let mut e = json!({ "norm": two(50, 60) });
    let extra = extra.as_object().unwrap().clone();
    e.as_object_mut().unwrap().extend(extra);
    exam(id, e)
}

fn record(points: &[(&str, u32)], overrides: Value) -> ScoreRecord {
    let scores: serde_json::Map<String, Value> = points
        .iter()
        .map(|(id, p)| ((*id).to_owned(), json!({ "q1": p })))
        .collect();
    serde_json::from_value(json!({ "scores": scores, "overrides": overrides })).unwrap()
}

fn result(exam: &Exam, points: u32, over: Value) -> Results {
    let overrides = if over.is_null() {
        json!({})
    } else {
        json!({ exam.id.as_str(): over })
    };
    exam_results(&record(&[(&exam.id, points)], overrides), exam).unwrap()
}

/// The marks for havo and vwo.
fn marks(r: &Results) -> [Option<f64>; 2] {
    [r.grade_at(Some(Havo)), r.grade_at(Some(Vwo))]
}

fn averages(exams: &[Exam], rec: &ScoreRecord) -> [f64; 2] {
    [Havo, Vwo].map(|n| year_average_at(exams, rec, Some(n)).unwrap())
}

fn shown(averages: [f64; 2]) -> [f64; 2] {
    averages.map(|a| shown_average(a, AverageFormat::default()))
}

#[test]
fn toets_k() {
    for (points, want) in [
        (20, [5.5, 4.8]),
        (22, [6.0, 5.1]),
        (24, [6.4, 5.5]),
        (26, [6.9, 6.1]),
        (30, [7.8, 7.2]),
        (32, [8.2, 7.8]),
    ] {
        let r = result(&k("k", json!({})), points, Value::Null);
        assert_eq!(marks(&r), want.map(Some), "{points}");
        // The ordinary fields are those of the lower level.
        assert_eq!(
            (r.grade, r.calculated_grade),
            (Some(want[0]), Some(want[0]))
        );
        assert_eq!(r.grade_at(None), r.grade);
    }
}

/// The JSON of a toets with one mark has no new field, so it is that of before M6.
#[test]
fn the_marks_in_the_json() {
    let one = serde_json::to_value(result(&exam("a", json!({})), 24, Value::Null)).unwrap();
    assert!(one.get("cijfers").is_none());
    let over = json!({ "apart": { "vwo": { "cijfer": 6.5, "berekend": 5.4 } } });
    let two = serde_json::to_value(result(&k("k", json!({})), 24, over)).unwrap();
    assert_eq!(
        two["cijfers"],
        json!([
            { "niveau": "havo", "grade": 6.4, "calculatedGrade": 6.4,
              "overridden": false, "overrideStale": false },
            { "niveau": "vwo", "grade": 6.5, "calculatedGrade": 5.5,
              "overridden": true, "overrideStale": true },
        ])
    );
}

/// Question 5: with two marks only the damaged one is gone.
#[test]
fn a_damaged_norm_of_one_level() {
    let norm = json!({ "methode": "cesuur", "apart": {
        "havo": { "cijfer": 5.5 }, "vwo": { "percentage": 60, "cijfer": 5.5 }
    }});
    let r = result(&exam("k", json!({ "norm": norm })), 24, Value::Null);
    assert_eq!(marks(&r), [None, Some(5.5)]);
}

/// Question 6: the averages.
#[test]
fn two_averages() {
    let exams = [
        exam("1", json!({ "weging": 1 })),
        k("k", json!({ "weging": 2 })),
        k("3", json!({ "weging": 1 })),
    ];
    let rec = record(
        &[("1", 24), ("k", 26), ("3", 20)],
        json!({ "3": { "apart": { "havo": { "cijfer": 7, "berekend": 5.5 } } } }),
    );
    let got = averages(&exams, &rec);
    assert_eq!(got.map(|a| (a * 100.0).round() / 100.0), [6.8, 5.85]);
    assert_eq!(shown(got), [6.8, 5.9]);
}

fn herkansing() -> [Exam; 2] {
    let again = json!({ "norm": two(60, 65), "parent_id": "k", "attempt": 2 });
    [k("k", json!({})), exam("k2", again)]
}

fn best<'a>(exams: &'a [Exam], rec: &ScoreRecord, niveau: Niveau) -> (&'a str, f64) {
    let attempts: Vec<&Exam> = exams.iter().collect();
    let b = best_attempt_at(rec, &attempts, Some(niveau)).unwrap();
    (b.exam.id.as_str(), b.grade)
}

/// Question 6: the best poging per mark; question 8: the highest level decides which poging gives
/// the levels, onderwerpen and observaties.
#[test]
fn the_best_attempt_per_mark() {
    let exams = herkansing();
    let rec = record(&[("k", 22), ("k2", 24)], json!({}));
    let of = |exam: &Exam| marks(&exam_results(&rec, exam).unwrap());
    assert_eq!(of(&exams[0]), [Some(6.0), Some(5.1)]);
    assert_eq!(of(&exams[1]), [Some(5.5), Some(5.2)]);
    assert_eq!(best(&exams, &rec, Havo), ("k", 6.0));
    assert_eq!(best(&exams, &rec, Vwo), ("k2", 5.2));
    assert_eq!(averages(&exams, &rec), [6.0, 5.2]);

    // The same choice in a history.
    let history = |niveau| -> Vec<HistoryEntry> {
        exams
            .iter()
            .zip([22, 24])
            .map(|(exam, points)| HistoryEntry {
                exam: exam.clone(),
                question_scores: [("q1".to_owned(), json!(points))].into(),
                r#override: None,
                po: None,
                niveau,
            })
            .collect()
    };
    assert_eq!(resolve_best_attempts(&history(Some(Havo)), &[]), [0]);
    assert_eq!(resolve_best_attempts(&history(None), &[]), [0]);
    assert_eq!(resolve_best_attempts(&history(Some(Vwo)), &[]), [1]);
    let highest = *average_niveaus(&[Havo, Vwo], &exams).last().unwrap();
    assert_eq!(resolve_best_attempts(&history(Some(highest)), &[]), [1]);

    // The SE average follows the level of the history too.
    let se = |niveau| {
        let mut history = history(niveau);
        for h in &mut history {
            h.exam.exam_type = Some("pta".to_owned());
        }
        se_average(&history, &[])
    };
    assert_eq!((se(Some(Havo)), se(Some(Vwo))), (Some(6.0), Some(5.2)));
}

/// Question 6: the trend.
#[test]
fn the_trend_per_mark() {
    let exams = [
        k("a", json!({ "volgnummer": 201 })),
        k("b", json!({ "volgnummer": 202 })),
    ];
    let rec = record(
        &[("a", 26), ("b", 20)],
        json!({ "b": { "apart": { "vwo": { "cijfer": 5.5, "berekend": 4.8 } } } }),
    );
    let of = |niveau| {
        let t = trend_at(&exams, &rec, AverageFormat::default(), Some(niveau)).unwrap();
        (t.last, t.average, t.d, t.level)
    };
    assert_eq!(of(Havo), (5.5, 6.2, -0.7, TrendLevel::SlightDown));
    assert_eq!(of(Vwo), (5.5, 5.8, -0.3, TrendLevel::Level));
}

/// Question 7: a herkansing with one mark counts for both levels.
#[test]
fn a_herkansing_with_another_number_of_marks() {
    let exams = [
        k("k", json!({})),
        exam("k2", json!({ "parent_id": "k", "attempt": 2 })),
    ];
    let rec = record(&[("k", 22), ("k2", 21)], json!({}));
    assert_eq!(best(&exams, &rec, Havo), ("k", 6.0));
    assert_eq!(best(&exams, &rec, Vwo), ("k2", 5.7));
}

/// Question 9: a toets of 40 punten with 20 scored, overwritten to 6,0, gets two marks, or loses
/// them.
#[test]
fn from_one_mark_to_two_and_back() {
    let (one, both) = (exam("t", json!({})), k("t", json!({})));
    let over = json!({ "cijfer": 6, "berekend": 5.5 });
    let r = result(&one, 20, over.clone());
    assert_eq!(
        (r.grade, r.calculated_grade, r.override_stale),
        (Some(6.0), Some(5.5), false)
    );

    let r = result(&both, 20, Value::Null);
    assert_eq!(marks(&r), [Some(5.5), Some(4.8)]);
    let r = result(&both, 20, over);
    assert_eq!(marks(&r), [Some(6.0), Some(6.0)]);
    let stale = r
        .cijfers
        .unwrap()
        .map(|c| (c.mark.calculated_grade, c.mark.override_stale));
    assert_eq!(stale, [(Some(5.5), false), (Some(4.8), true)]);

    // Back: neither of the two is "the" cijfer; they stay in the file.
    let apart = json!({ "apart": {
        "havo": { "cijfer": 6.5, "berekend": 5.5 }, "vwo": { "cijfer": 5.5, "berekend": 4.8 }
    }});
    assert_eq!(
        marks(&result(&both, 20, apart.clone())),
        [Some(6.5), Some(5.5)]
    );
    let r = result(&one, 20, apart);
    assert_eq!(
        (r.grade, r.overridden, r.override_stale),
        (Some(5.5), false, false)
    );

    // `apart` stands in place of `cijfer`, also when a file has both.
    let mixed = json!({ "cijfer": 9, "apart": { "havo": { "cijfer": 6.5, "berekend": 5.5 } } });
    assert_eq!(marks(&result(&both, 20, mixed)), [Some(6.5), Some(4.8)]);
}

fn group(soorten: &[&str], students: &[&str]) -> Group {
    serde_json::from_value(json!({ "schoolsoort": soorten, "student_ids": students })).unwrap()
}

/// The levels of student `s` with one class of each list of schoolsoorten.
fn levels(classes: &[&[&str]], own: &[&str]) -> Vec<Niveau> {
    let own: Vec<String> = own.iter().map(|s| (*s).to_owned()).collect();
    let mut groups: Vec<Group> = classes.iter().map(|c| group(c, &["x", "s"])).collect();
    groups.push(group(&["Vmbo-tl"], &["x"]));
    student_niveaus("s", &own, &groups)
}

/// Question 10: the class of now decides, for the whole year.
#[test]
fn another_class_during_the_year() {
    let exams = [k("a", json!({})), k("b", json!({})), exam("c", json!({}))];
    let rec = record(&[("a", 26), ("b", 22)], json!({ "c": { "cijfer": 5.8 } }));
    let raw = averages(&exams, &rec);
    assert_eq!(raw.map(|a| (a * 100.0).round() / 100.0), [6.23, 5.67]);
    assert_eq!(shown(raw), [6.2, 5.7]);
    assert_eq!(levels(&[&["Vwo"]], &["Havo"]), [Vwo]);
    assert_eq!(levels(&[&["Havo", "Vwo"]], &["Havo"]), [Havo, Vwo]);
}

/// Question 11: a level that the toets does not have.
#[test]
fn the_nearest_level() {
    let own = levels(&[&["Vmbo-tl", "Havo"]], &[]);
    assert_eq!(own, [Vmbo, Havo]);
    let exams = [k("k", json!({})), exam("a", json!({}))];
    let rec = record(&[("k", 26)], json!({ "a": { "cijfer": 5 } }));
    let vmbo = year_average_at(&exams, &rec, Some(Vmbo)).unwrap();
    assert_eq!((round1(vmbo * 10.0) / 10.0, round1(vmbo)), (5.95, 6.0));
    // One mark of the toets, that of havo, for both levels.
    assert_eq!(exam_niveaus(&own, &exams[0]), [Havo]);
    for (want, of, nearest) in [
        (Vmbo, [Havo, Vwo], Havo),
        (Vwo, [Vmbo, Havo], Havo),
        (Havo, [Vmbo, Havo], Havo),
        (Havo, [Havo, Vwo], Havo),
        (Vwo, [Havo, Vwo], Vwo),
    ] {
        assert_eq!(want.nearest(of), nearest, "{want:?} of {of:?}");
    }
}

/// Question 12: two classes, or none.
#[test]
fn the_levels_of_a_student() {
    assert_eq!(levels(&[&["Havo"], &["Vwo"]], &[]), [Havo, Vwo]);
    assert_eq!(levels(&[&["Vmbo-bb", "Vmbo-kb"]], &[]), [Vmbo]);
    // Of three levels the two highest.
    assert_eq!(
        levels(&[&["Vmbo-tl", "Havo"], &["Gymnasium"]], &[]),
        [Havo, Vwo]
    );
    // No class, or one of an own schoolsoort: the schoolsoort of the student.
    assert_eq!(levels(&[], &["Vwo"]), [Vwo]);
    assert_eq!(levels(&[&["Isk"]], &["Vwo"]), [Vwo]);
    assert_eq!(levels(&[], &[]), []);

    let exams = [k("k", json!({})), exam("a", json!({}))];
    let r = result(&exams[0], 26, Value::Null);
    let marks = |own: &[Niveau]| -> Vec<f64> {
        exam_niveaus(own, &exams[0])
            .into_iter()
            .filter_map(|n| r.grade_at(Some(n)))
            .collect()
    };
    assert_eq!(marks(&[Havo, Vwo]), [6.9, 6.1]);
    assert_eq!(marks(&[Havo]), [6.9]);
    assert_eq!(marks(&[Vwo]), [6.1]);
    // Nothing known: both.
    assert_eq!(marks(&[]), [6.9, 6.1]);
    assert_eq!(average_niveaus(&[], &exams), [Havo, Vwo]);
    assert_eq!(average_niveaus(&[], &exams[1..]), []);
    // One mark has no levels.
    assert_eq!(exam_niveaus(&[Havo, Vwo], &exams[1]), []);
}

/// Question 13: the numbers of a toets, per mark.
#[test]
fn the_numbers_of_a_toets_per_mark() {
    let toets = k("k", json!({}));
    let students: [(&[Niveau], u32); 5] = [
        (&[Havo, Vwo], 20),
        (&[Havo, Vwo], 26),
        (&[Havo, Vwo], 30),
        (&[Vwo], 24),
        (&[Vwo], 32),
    ];
    let grades = |niveau: Niveau| -> Vec<f64> {
        students
            .iter()
            .filter(|(own, _)| exam_niveaus(own, &toets).contains(&niveau))
            .filter_map(|(_, points)| result(&toets, *points, Value::Null).grade_at(Some(niveau)))
            .collect()
    };
    let (havo, vwo) = (grades(Havo), grades(Vwo));
    assert_eq!(havo, [5.5, 6.9, 7.8]);
    assert_eq!(vwo, [4.8, 6.1, 7.2, 5.5, 7.8]);
    let of = |grades: &[f64]| {
        let s = stats(grades).unwrap();
        (s.n, round1(s.mean), round1(s.sd), s.fails)
    };
    assert_eq!(of(&havo), (3, 6.7, 0.9, 0.0));
    assert_eq!(of(&vwo), (5, 6.3, 1.1, 20.0));
    // The student with 20 punten: 5-6 for havo, 4-5 for vwo.
    let labels = maatwerk_grades::stats::GRADE_GROUP_LABELS;
    assert_eq!(labels[grade_group(havo[0])], "5–6");
    assert_eq!(labels[grade_group(vwo[0])], "4–5");
    let bins = |grades: &[f64]| histogram(grades, BinStep::Whole).bins;
    assert_eq!(bins(&havo), [0, 0, 0, 0, 0, 1, 1, 1, 0, 0]);
    assert_eq!(bins(&vwo), [0, 0, 0, 0, 1, 2, 1, 1, 0, 0]);
    // The line "beste 10%" needs ten cijfers, counted per mark.
    let ten: Vec<f64> = vwo.iter().chain(&vwo).copied().collect();
    assert_eq!(ranking(7.8, &vwo), None);
    assert_eq!(ranking(7.8, &ten[..9]), None);
    assert_eq!(
        ranking(9.0, &[&ten[..9], &[9.0]].concat()),
        Some(Ranking::Top10)
    );
}

/// Question 14: everyone counts; only who has two averages changes with the level.
#[test]
fn the_average_of_the_jaarlaag() {
    // Per student the levels and the average per level.
    let students: [(&[Niveau], [f64; 2]); 3] = [
        (&[Havo], [6.0, f64::NAN]),
        (&[Vwo], [f64::NAN, 7.0]),
        (&[Havo, Vwo], [6.5, 5.5]),
    ];
    let seen_as = |seen: Niveau| {
        let averages: Vec<f64> = students
            .iter()
            .map(
                |(own, [havo, vwo])| match niveau_seen_as(own, seen).unwrap() {
                    Vwo => *vwo,
                    _ => *havo,
                },
            )
            .collect();
        round1(mean_of_averages(&averages, AverageFormat::default()).unwrap())
    };
    assert_eq!((seen_as(Havo), seen_as(Vwo)), (6.5, 6.2));
    assert_eq!(niveau_seen_as(&[], Havo), None);
}

// SPDX-License-Identifier: AGPL-3.0-or-later

//! The levels of OBIT, Bloom and Geen (M6 decision 53), and that two taxonomieen are never
//! pooled together. RTTI itself is in the tests of `grade.rs`, `rtti.rs` and `rapport.rs`.

use maatwerk_grades::rapport::{rapport_niveaus, rapport_rtti};
use maatwerk_grades::rtti::{Attempt, niveaus_by_grade_group, pooled_niveaus, pooled_rtti};
use maatwerk_grades::{Exam, HistoryEntry, Results, RttiPct, calc_results};
use serde_json::{Value, json};

/// A toets of questions of 10 points with these levels.
fn toets(taxonomie: Option<&str>, niveaus: &[&str]) -> Value {
    let questions: Vec<Value> = niveaus
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let mut q = json!({"id": format!("q{}", i + 1), "max_points": 10, "rtti": ""});
            q[if taxonomie.is_none() {
                "rtti"
            } else {
                "niveau"
            }] = json!(n);
            q
        })
        .collect();
    let mut exam = json!({"id": "e", "n_term": 1, "questions": questions});
    if let Some(t) = taxonomie {
        exam["taxonomie"] = json!(t);
    }
    exam
}

fn exam(v: &Value) -> Exam {
    serde_json::from_value(v.clone()).unwrap()
}

fn results(e: &Value, scores: Value) -> Results {
    calc_results(&exam(e), &serde_json::from_value(scores).unwrap(), None)
}

fn history(e: &Value, scores: Value) -> HistoryEntry {
    serde_json::from_value(json!({"exam": e, "questionScores": scores})).unwrap()
}

/// "O 80 · B NVT": what the list shows.
fn shown(list: &Value) -> String {
    let level = |l: &Value| format!("{} {}", l["niveau"].as_str().unwrap(), l["pct"]);
    let all: Vec<String> = list.as_array().unwrap().iter().map(level).collect();
    all.join(" · ").replace(['"'], "").replace(".0", "")
}

#[test]
fn obit_and_bloom_follow_the_rules_of_rtti() {
    let obit = toets(Some("obit"), &["O", "B", "I", "O"]);
    // 8 and N on O: 8 of 20; I is empty, so nothing to measure there; no question tests T.
    let r = results(&obit, json!({"q1": 8, "q2": 12, "q4": "N"}));
    let v = serde_json::to_value(&r).unwrap();
    assert_eq!(shown(&v["niveaus"]), "O 40 · B 0 · I NVT · T NVT");
    assert_eq!(
        v["niveaus"][0],
        json!({"niveau": "O", "scored": 8.0, "max": 20.0, "pct": 40.0})
    );
    let bloom = toets(Some("bloom"), &["O", "B", "T", "A", "E", "C"]);
    let r = results(
        &bloom,
        json!({"q1": 10, "q2": 8, "q3": 6, "q4": 4, "q5": 2, "q6": 0}),
    );
    let v = serde_json::to_value(&r).unwrap();
    assert_eq!(
        shown(&v["niveaus"]),
        "O 100 · B 80 · T 60 · A 40 · E 20 · C 0"
    );
}

#[test]
fn another_taxonomie_never_shows_as_rtti() {
    // The I of OBIT is integratie, the I of RTTI inzicht.
    let r = results(&toets(Some("obit"), &["I", "T"]), json!({"q1": 8, "q2": 8}));
    let v = serde_json::to_value(&r).unwrap();
    let nothing = json!({"scored": 0.0, "max": 0.0});
    for level in ["R", "T1", "T2", "I"] {
        assert_eq!(v[level], json!("NVT"), "{level}");
        assert_eq!(v["rttiPoints"][level], nothing, "{level}");
    }
    assert_eq!(r.pct("I"), RttiPct::Pct(80.0));
}

#[test]
fn the_grade_does_not_depend_on_the_taxonomie() {
    let scores = json!({"q1": 8, "q2": 5});
    let rtti = results(&toets(None, &["R", "I"]), scores.clone());
    assert_eq!(rtti.grade, Some(6.9));
    for (taxonomie, letters) in [
        ("obit", ["O", "T"]),
        ("bloom", ["O", "C"]),
        ("geen", ["", ""]),
        ("solo", ["O", "T"]),
        // Letters of another taxonomie: in the cijfer, in no level.
        ("obit", ["R", "C"]),
        ("bloom", ["", "I"]),
    ] {
        let r = results(&toets(Some(taxonomie), &letters), scores.clone());
        assert_eq!(
            (r.grade, r.scored, r.normal_max),
            (rtti.grade, rtti.scored, rtti.normal_max),
            "{taxonomie} {letters:?}"
        );
    }
    let strange = results(&toets(Some("obit"), &["O", "C"]), scores);
    assert_eq!(strange.pct("O"), RttiPct::Pct(80.0));
    assert!(strange.niveaus.iter().skip(1).all(|(_, p)| p.max == 0.0));
}

#[test]
fn geen_an_unknown_taxonomie_and_a_po_have_no_levels() {
    let mut po = toets(Some("obit"), &["O"]);
    po["kind"] = json!("po");
    // A leftover `rtti` or `niveau` counts nowhere.
    let mut geen = toets(Some("geen"), &["O"]);
    geen["questions"][0]["rtti"] = json!("R");
    for e in [geen, toets(Some("solo"), &["O"]), po] {
        let v = serde_json::to_value(results(&e, json!({"q1": 8}))).unwrap();
        assert_eq!(v["niveaus"], json!([]), "{e}");
        assert_eq!(v["R"], json!("NVT"), "{e}");
        assert!(pooled_niveaus(&[history(&e, json!({"q1": 8}))]).is_empty());
        assert!(rapport_niveaus(&exam(&e), &Default::default()).is_empty());
    }
}

#[test]
fn two_taxonomieen_are_never_pooled_together() {
    // I: RTTI 2 of 10 and 6 of 10, OBIT 9 of 10. Together it would be 57%.
    let list = [
        history(&toets(Some("obit"), &["O", "I"]), json!({"q1": 5, "q2": 9})),
        history(&toets(None, &["R", "I"]), json!({"q1": 10, "q2": 2})),
        history(&toets(None, &["I"]), json!({"q1": 6})),
        history(&toets(Some("geen"), &[""]), json!({"q1": 6})),
    ];
    let v = serde_json::to_value(pooled_niveaus(&list)).unwrap();
    assert_eq!(v.as_array().unwrap().len(), 2);
    assert_eq!(v[0]["taxonomie"], "rtti");
    assert_eq!(shown(&v[0]["niveaus"]), "R 100 · T1 NVT · T2 NVT · I 40");
    assert_eq!(v[1]["taxonomie"], "obit");
    assert_eq!(shown(&v[1]["niveaus"]), "O 50 · B NVT · I 90 · T NVT");
    // The RTTI cards of today take the RTTI toetsen only.
    let rtti = pooled_rtti(&list);
    assert_eq!(rtti.get("I").unwrap().pct(), RttiPct::Pct(40.0));
}

#[test]
fn the_grade_groups_are_apart_per_taxonomie() {
    let exams = [toets(None, &["I"]), toets(Some("bloom"), &["C"])].map(|e| exam(&e));
    let scores = [json!({"q1": 4}), json!({"q1": 7})].map(|s| serde_json::from_value(s).unwrap());
    let attempts: Vec<Attempt<'_>> = exams
        .iter()
        .zip(&scores)
        .map(|(exam, scores)| Attempt {
            exam,
            scores,
            grade: Some(8.0),
        })
        .collect();
    let v = serde_json::to_value(niveaus_by_grade_group(&attempts)).unwrap();
    let of = |i: usize| (v[i]["taxonomie"].clone(), shown(&v[i]["groepen"][5]));
    assert_eq!(v.as_array().unwrap().len(), 2);
    assert_eq!(
        of(0),
        (json!("rtti"), "R NVT · T1 NVT · T2 NVT · I 40".into())
    );
    assert_eq!(
        of(1),
        (
            json!("bloom"),
            "O NVT · B NVT · T NVT · A NVT · E NVT · C 70".into()
        )
    );
    assert_eq!(v[0]["groepen"].as_array().unwrap().len(), 6);
}

#[test]
fn the_rapport_has_the_levels_of_the_toets() {
    let e = exam(&toets(Some("obit"), &["O", "O", "O", "T"]));
    // An empty question is 0 of its maximum here (decision 24).
    let scores = serde_json::from_value(json!({"q1": 9, "q4": 5})).unwrap();
    let v = serde_json::to_value(rapport_niveaus(&e, &scores)).unwrap();
    assert_eq!(shown(&v), "O 30 · B null · I null · T 50");
    assert_eq!(v[0]["share"], json!(75.0));
    assert!(rapport_rtti(&e, &scores).iter().all(|(_, c)| c.max == 0.0));
}

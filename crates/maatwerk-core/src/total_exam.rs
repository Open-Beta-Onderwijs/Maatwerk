// SPDX-License-Identifier: AGPL-3.0-or-later

//! "Alleen puntentotaal" exams (F-37, PLAN-2 decision 99). A regular toets with
//! `structureMode: "total"` has exactly three questions: `P` (normal), `B` (bonus) and `D`
//! (diag), none with an RTTI category. The grades crate needs no change: an empty `rtti` counts
//! in no category (decision 18), and bonus and diag follow the grade rules. A PO is never one.

use serde_json::Value;

/// The `structureMode` of a total exam.
pub(crate) const TOTAL_MODE: &str = "total";

/// The first app version that knows total exams (step 47): an older one would show three bare
/// questions with RTTI gaps and could save them as an ordinary test.
pub(crate) const TOTAL_EXAM_MIN_APP_VERSION: &str = "0.40.0";

/// The question ids of a total exam, in order, with their `kind`.
pub(crate) const TOTAL_QUESTIONS: [(&str, &str); 3] =
    [("P", "normal"), ("B", "bonus"), ("D", "diag")];

/// Whether an exam is a total exam (`structureMode: "total"`).
pub(crate) fn is_total_exam(exam: &Value) -> bool {
    exam.get("structureMode").and_then(Value::as_str) == Some(TOTAL_MODE)
}

/// Why a total exam is malformed, in Dutch for the teacher; `None` when it is fine or not a
/// total exam.
pub(crate) fn total_exam_problem(exam: &Value) -> Option<String> {
    if !is_total_exam(exam) {
        return None;
    }
    if exam.get("kind").and_then(Value::as_str) == Some("po") {
        return Some("Een PO kan geen toets met alleen een puntentotaal zijn.".into());
    }
    let questions = exam
        .get("questions")
        .and_then(Value::as_array)
        .map_or(&[][..], Vec::as_slice);
    let ids: Vec<&str> = TOTAL_QUESTIONS.iter().map(|(id, _)| *id).collect();
    let shape_ok = questions.len() == TOTAL_QUESTIONS.len()
        && questions
            .iter()
            .zip(TOTAL_QUESTIONS)
            .all(|(q, (id, kind))| question_fits(q, id, kind));
    (!shape_ok).then(|| {
        format!(
            "Een toets met alleen een puntentotaal heeft precies de vragen {} (punten, bonus, \
             diagnostisch), zonder RTTI.",
            ids.join(", ")
        )
    })
}

fn question_fits(q: &Value, id: &str, kind: &str) -> bool {
    let kind_ok = match q.get("kind") {
        None | Some(Value::Null) => kind == "normal",
        Some(Value::String(k)) => k == kind,
        Some(_) => false,
    };
    let rtti_ok = match q.get("rtti") {
        None | Some(Value::Null) => true,
        Some(Value::String(r)) => r.is_empty(),
        Some(_) => false,
    };
    let max_ok = q
        .get("max_points")
        .and_then(Value::as_f64)
        .is_some_and(|m| m.is_finite() && m >= 0.0);
    q.get("id").and_then(Value::as_str) == Some(id) && kind_ok && rtti_ok && max_ok
}

#[cfg(test)]
mod tests {
    use maatwerk_grades::grade::{Results, exam_results};
    use maatwerk_grades::model::{Exam, ScoreRecord};
    use serde_json::json;

    use super::*;

    fn total(p: f64, b: f64, d: f64) -> Value {
        json!({
            "id": "t1", "kind": "toets", "structureMode": "total", "n_term": 1.0,
            "questions": [
                {"id": "P", "max_points": p, "rtti": "", "kind": "normal"},
                {"id": "B", "max_points": b, "rtti": "", "kind": "bonus"},
                {"id": "D", "max_points": d, "rtti": "", "kind": "diag"}
            ]
        })
    }

    #[test]
    fn a_well_formed_total_exam_passes() {
        assert!(is_total_exam(&total(28.0, 4.0, 0.0)));
        assert_eq!(total_exam_problem(&total(28.0, 4.0, 0.0)), None);
        // P may leave `kind` and `rtti` out.
        let mut bare = total(28.0, 0.0, 0.0);
        bare["questions"][0] = json!({"id": "P", "max_points": 28});
        assert_eq!(total_exam_problem(&bare), None);
    }

    #[test]
    fn an_ordinary_exam_is_not_checked() {
        let exam = json!({"structureMode": "roman", "questions": []});
        assert!(!is_total_exam(&exam));
        assert_eq!(total_exam_problem(&exam), None);
    }

    #[test]
    fn a_total_exam_with_other_questions_is_refused() {
        let cases = [
            json!([]),
            json!([{"id": "P", "max_points": 10}]),
            json!([
                {"id": "B", "max_points": 4, "kind": "bonus"},
                {"id": "P", "max_points": 10},
                {"id": "D", "max_points": 0, "kind": "diag"}
            ]),
            json!([
                {"id": "P", "max_points": 10, "rtti": "R"},
                {"id": "B", "max_points": 4, "kind": "bonus"},
                {"id": "D", "max_points": 0, "kind": "diag"}
            ]),
            json!([
                {"id": "P", "max_points": 10},
                {"id": "B", "max_points": 4},
                {"id": "D", "max_points": 0, "kind": "diag"}
            ]),
            json!([
                {"id": "P", "max_points": -1},
                {"id": "B", "max_points": 4, "kind": "bonus"},
                {"id": "D", "max_points": 0, "kind": "diag"}
            ]),
            json!([
                {"id": "P", "max_points": 10},
                {"id": "B", "max_points": 4, "kind": "bonus"},
                {"id": "D", "max_points": 0, "kind": "diag"},
                {"id": "q4", "max_points": 1, "rtti": "R"}
            ]),
        ];
        for questions in cases {
            let mut exam = total(0.0, 0.0, 0.0);
            exam["questions"] = questions.clone();
            assert!(total_exam_problem(&exam).is_some(), "{questions}");
        }
    }

    #[test]
    fn a_po_is_never_a_total_exam() {
        let mut exam = total(28.0, 4.0, 0.0);
        exam["kind"] = json!("po");
        assert!(total_exam_problem(&exam).unwrap().contains("PO"));
    }

    fn results(exam: Value, scores: Value) -> Results {
        let exam: Exam = serde_json::from_value(exam).unwrap();
        let rec: ScoreRecord =
            serde_json::from_value(json!({ "scores": { "t1": scores } })).unwrap();
        exam_results(&rec, &exam).unwrap()
    }

    /// Decision 99: the grade of a total exam is today's grade of the same three questions; the
    /// grades crate does not change. RTTI is NVT throughout.
    #[test]
    fn a_total_exam_grades_as_the_same_three_questions_today() {
        let cases = [
            (json!({"P": 14}), "half the points"),
            (json!({"P": 20, "B": 3}), "bonus in the points"),
            (json!({"P": 28, "B": 4}), "S >= L gives 10"),
            (json!({"B": 3}), "a grade from bonus alone"),
            (json!({"D": 5}), "diag alone gives no grade"),
            (json!({"P": "N"}), "not made"),
            (json!({"P": 21, "D": 5}), "diag never counts"),
        ];
        for (scores, note) in cases {
            // Today: the same three questions in an ordinary exam, P with an RTTI category.
            let mut today = total(28.0, 4.0, 5.0);
            today.as_object_mut().unwrap().remove("structureMode");
            today["questions"][0]["rtti"] = json!("T1");
            let ours = results(total(28.0, 4.0, 5.0), scores.clone());
            let theirs = results(today, scores.clone());
            assert_eq!(ours.grade, theirs.grade, "{note}: {scores}");
            assert_eq!(ours.calculated_grade, theirs.calculated_grade, "{note}");
            assert_eq!(ours.scored, theirs.scored, "{note}");
            assert_eq!(ours.normal_max, theirs.normal_max, "{note}");
            assert_eq!(ours.bonus_max, theirs.bonus_max, "{note}");
            for level in ["R", "T1", "T2", "I"] {
                assert_eq!(
                    serde_json::to_value(ours.pct(level)).unwrap(),
                    json!("NVT"),
                    "{note}"
                );
            }
        }
        // One worked number: 20 + bonus 3 of 28 with n 1.
        let r = results(total(28.0, 4.0, 5.0), json!({"P": 20, "B": 3}));
        assert_eq!(r.scored, 23.0);
        assert!(r.grade.is_some_and(|g| g > 7.0 && g < 10.0));
    }
}

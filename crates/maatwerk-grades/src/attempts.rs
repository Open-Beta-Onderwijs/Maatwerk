// SPDX-License-Identifier: AGPL-3.0-or-later

//! Attempts: an original test with its inhaal and herkansing (decision 8).

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use serde::Deserialize;

use crate::grade::{calc_results_with, exam_results};
use crate::model::{Exam, Override, PoGrading, QuestionScores, ScoreRecord};

/// A test with its resits, in attempt order. An orphan resit (its original is gone) is a family
/// of its own, without an original.
#[derive(Debug)]
pub struct Family<'a> {
    /// The original, or the first orphan resit: the source of weight and type (decisions 9, 10).
    pub head: &'a Exam,
    /// Every attempt, the head first.
    pub attempts: Vec<&'a Exam>,
}

fn by_attempt(a: &&Exam, b: &&Exam) -> Ordering {
    let number = |e: &Exam| e.attempt.unwrap_or(1.0);
    number(a).partial_cmp(&number(b)).unwrap_or(Ordering::Equal)
}

/// The families of one year's exams; order follows the originals in `exams`, orphans last.
pub fn families(exams: &[Exam]) -> Vec<Family<'_>> {
    let ids: HashSet<&str> = exams.iter().map(|e| e.id.as_str()).collect();
    let resits_of = |parent: &str| {
        let mut resits: Vec<&Exam> = exams
            .iter()
            .filter(|e| e.parent_id.as_deref() == Some(parent))
            .collect();
        resits.sort_by(by_attempt);
        resits
    };
    let mut out: Vec<Family<'_>> = exams
        .iter()
        .filter(|e| e.parent_id.is_none())
        .map(|head| {
            let mut attempts = vec![head];
            attempts.extend(resits_of(&head.id));
            Family { head, attempts }
        })
        .collect();

    let mut seen = HashSet::new();
    for exam in exams {
        let Some(parent) = exam.parent_id.as_deref() else {
            continue;
        };
        if !ids.contains(parent) && seen.insert(parent) {
            let attempts = resits_of(parent);
            out.push(Family {
                head: attempts[0],
                attempts,
            });
        }
    }
    out
}

/// The attempt that counts for one student.
#[derive(Debug, Clone)]
pub struct BestEntry<'a> {
    pub exam: &'a Exam,
    pub grade: f64,
}

/// The highest grade among `attempts` (override included), the earliest on a tie; attempts without
/// a grade are skipped.
pub fn best_attempt<'a>(rec: &ScoreRecord, attempts: &[&'a Exam]) -> Option<BestEntry<'a>> {
    let mut best: Option<BestEntry<'a>> = None;
    for &exam in attempts {
        let Some(grade) = exam_results(rec, exam).and_then(|r| r.grade) else {
            continue;
        };
        if best.as_ref().is_none_or(|b| grade > b.grade) {
            best = Some(BestEntry { exam, grade });
        }
    }
    best
}

/// One attempt in a student's history, over all years.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub exam: Exam,
    #[serde(default)]
    pub question_scores: QuestionScores,
    #[serde(default)]
    pub r#override: Option<Override>,
    /// A PO's `po[examId]` of the score file: its bonus/malus lines count (decision 28).
    #[serde(default)]
    pub po: Option<PoGrading>,
}

impl HistoryEntry {
    pub fn grade(&self) -> Option<f64> {
        calc_results_with(
            &self.exam,
            &self.question_scores,
            self.r#override.as_ref(),
            self.po.as_ref(),
        )
        .grade
    }
}

fn compare_history(a: &HistoryEntry, b: &HistoryEntry) -> Ordering {
    let number = |e: &HistoryEntry| e.exam.volgnummer.unwrap_or(0.0);
    year_of(&a.exam)
        .cmp(year_of(&b.exam))
        .then(number(a).partial_cmp(&number(b)).unwrap_or(Ordering::Equal))
}

/// The school year, empty when the exam has none.
fn year_of(exam: &Exam) -> &str {
    exam.academic_year.as_deref().unwrap_or("")
}

/// Indexes into `history` of the attempt that counts per family, in history order (school year,
/// then volgnummer). A family in which nothing has a grade keeps its earliest attempt, so the
/// test stays visible in the student's list.
pub fn resolve_best_attempts(history: &[HistoryEntry]) -> Vec<usize> {
    best_of_history(history)
        .into_iter()
        .map(|(i, _)| i)
        .collect()
}

/// As [`resolve_best_attempts`], with the grade of each: every grade is calculated once.
pub(crate) fn best_of_history(history: &[HistoryEntry]) -> Vec<(usize, Option<f64>)> {
    // The school year too: an id can occur in two years, and those are different tests.
    let mut index: HashMap<(&str, &str), usize> = HashMap::new();
    let mut families: Vec<Vec<usize>> = Vec::new();
    for (i, entry) in history.iter().enumerate() {
        let exam = &entry.exam;
        let key = (
            year_of(exam),
            exam.parent_id.as_deref().unwrap_or(exam.id.as_str()),
        );
        let family = *index.entry(key).or_insert_with(|| {
            families.push(Vec::new());
            families.len() - 1
        });
        families[family].push(i);
    }
    let mut chosen: Vec<(usize, Option<f64>)> = families
        .into_iter()
        .map(|mut members| {
            members.sort_by(|&a, &b| by_attempt(&&history[a].exam, &&history[b].exam));
            let mut best = (members[0], history[members[0]].grade());
            for &i in &members[1..] {
                let grade = history[i].grade();
                if grade.unwrap_or(-1.0) > best.1.unwrap_or(-1.0) {
                    best = (i, grade);
                }
            }
            best
        })
        .collect();
    chosen.sort_by(|a, b| compare_history(&history[a.0], &history[b.0]));
    chosen
}

#[cfg(test)]
pub(crate) mod tests {
    use serde_json::{Value, json};

    use super::*;
    use crate::grade::tests::{exam_of, scores_of};

    fn test_exam(id: &str, parent: Option<&str>, attempt: u32) -> Exam {
        exam_of(
            json!({"id": id, "parent_id": parent, "attempt": attempt, "n_term": 1, "questions": [
                {"id": "q1", "max_points": 10, "rtti": "R"}
            ]}),
        )
    }

    /// A record giving each exam the grade `g` by override.
    fn record(grades: &[(&str, f64)]) -> ScoreRecord {
        let overrides: serde_json::Map<String, Value> = grades
            .iter()
            .map(|(id, g)| ((*id).to_owned(), json!({"cijfer": g})))
            .collect();
        serde_json::from_value(json!({"overrides": overrides})).unwrap()
    }

    #[test]
    fn the_approved_best_attempt_table() {
        let original = test_exam("o", None, 1);
        let resit = test_exam("h", Some("o"), 2);
        let attempts = [&original, &resit];
        type Case<'a> = (&'a [(&'a str, f64)], Option<(&'a str, f64)>);
        let cases: [Case; 6] = [
            (&[("o", 4.8), ("h", 6.2)], Some(("h", 6.2))),
            (&[("o", 4.8), ("h", 3.5)], Some(("o", 4.8))),
            (&[("o", 6.2), ("h", 6.2)], Some(("o", 6.2))),
            (&[("h", 6.2)], Some(("h", 6.2))),
            (&[("o", 4.8)], Some(("o", 4.8))),
            (&[], None),
        ];
        for (grades, want) in cases {
            let got = best_attempt(&record(grades), &attempts);
            assert_eq!(
                got.map(|b| (b.exam.id.as_str(), b.grade)),
                want,
                "{grades:?}"
            );
        }
    }

    #[test]
    fn an_override_counts_in_the_comparison() {
        let original = test_exam("o", None, 1);
        let resit = test_exam("h", Some("o"), 2);
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"o": {"q1": 4}, "h": {"q1": 5}},
            "overrides": {"o": {"cijfer": 9.0}}
        }))
        .unwrap();
        let best = best_attempt(&rec, &[&original, &resit]).unwrap();
        assert_eq!((best.exam.id.as_str(), best.grade), ("o", 9.0));
    }

    #[test]
    fn families_order_attempts_and_keep_orphans() {
        let exams = vec![
            test_exam("h2", Some("o"), 3),
            test_exam("o", None, 1),
            test_exam("h1", Some("o"), 2),
            test_exam("orphan", Some("gone"), 2),
        ];
        let fams = families(&exams);
        assert_eq!(fams.len(), 2);
        let ids: Vec<&str> = fams[0].attempts.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, ["o", "h1", "h2"]);
        assert_eq!(fams[1].head.id, "orphan");
    }

    fn entry(
        id: &str,
        parent: Option<&str>,
        attempt: u32,
        year: &str,
        nr: u32,
        score: Option<f64>,
    ) -> HistoryEntry {
        let mut exam = test_exam(id, parent, attempt);
        exam.academic_year = Some(year.to_owned());
        exam.volgnummer = Some(f64::from(nr));
        let question_scores = match score {
            Some(s) => scores_of(json!({"q1": s})),
            None => QuestionScores::new(),
        };
        HistoryEntry {
            exam,
            question_scores,
            r#override: None,
            po: None,
        }
    }

    #[test]
    fn history_keeps_one_attempt_per_family_in_order() {
        let history = vec![
            entry("b", None, 1, "2025-2026", 2, Some(7.0)),
            entry("a", None, 1, "2024-2025", 5, Some(4.0)),
            entry("a-h", Some("a"), 2, "2024-2025", 5, Some(6.0)),
            entry("c-h", Some("gone"), 2, "2025-2026", 1, Some(5.0)),
        ];
        let ids: Vec<&str> = resolve_best_attempts(&history)
            .into_iter()
            .map(|i| history[i].exam.id.as_str())
            .collect();
        assert_eq!(ids, ["a-h", "c-h", "b"]);
    }

    #[test]
    fn the_same_id_in_two_years_is_two_tests() {
        let history = vec![
            entry("x", None, 1, "2024-2025", 1, Some(4.0)),
            entry("x", None, 1, "2025-2026", 1, Some(8.0)),
        ];
        assert_eq!(resolve_best_attempts(&history), vec![0, 1]);
    }

    #[test]
    fn a_family_without_a_grade_stays_visible() {
        let history = vec![
            entry("a", None, 1, "2025-2026", 1, None),
            entry("a-h", Some("a"), 2, "2025-2026", 1, None),
        ];
        assert_eq!(resolve_best_attempts(&history), vec![0]);
    }

    #[test]
    fn a_tie_in_history_keeps_the_earliest_attempt() {
        let history = vec![
            entry("a-h", Some("a"), 2, "2025-2026", 1, Some(6.0)),
            entry("a", None, 1, "2025-2026", 1, Some(6.0)),
        ];
        assert_eq!(resolve_best_attempts(&history), vec![1]);
    }

    /// The rules as they were written before review 1.0 m40 (quadratic), for histories without
    /// resit chains (`histories` below).
    fn slow_resolve(history: &[HistoryEntry]) -> Vec<usize> {
        let key = |e: &HistoryEntry| {
            let id = e.exam.parent_id.as_deref().unwrap_or(&e.exam.id);
            format!("{}/{id}", e.exam.academic_year.as_deref().unwrap_or(""))
        };
        let mut keys: Vec<String> = Vec::new();
        for e in history {
            if !keys.contains(&key(e)) {
                keys.push(key(e));
            }
        }
        let mut chosen: Vec<usize> = keys
            .iter()
            .map(|k| {
                let mut members: Vec<usize> = (0..history.len())
                    .filter(|&i| key(&history[i]) == *k)
                    .collect();
                members.sort_by(|&a, &b| by_attempt(&&history[a].exam, &&history[b].exam));
                let mut best = members[0];
                for &i in &members {
                    if history[i].grade().unwrap_or(-1.0) > history[best].grade().unwrap_or(-1.0) {
                        best = i;
                    }
                }
                best
            })
            .collect();
        chosen.sort_by(|&a, &b| compare_history(&history[a], &history[b]));
        chosen
    }

    /// 400 pseudo-random histories (fixed seed): originals, their resits and orphans, in two
    /// school years with the same ids, with ties, equal attempt numbers and missing grades.
    pub(crate) fn histories() -> Vec<Vec<HistoryEntry>> {
        let mut state = 20_261_214_u64;
        let mut below = |n: u64| {
            state = state
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1);
            (state >> 33) % n
        };
        (0..400)
            .map(|_| {
                (0..below(14))
                    .map(|_| {
                        let parent = match below(5) {
                            0 | 1 => Some(format!("t{}", below(4))),
                            2 => Some(format!("gone{}", below(2))),
                            _ => None,
                        };
                        let id = match parent {
                            Some(_) => format!("r{}", below(1000)),
                            None => format!("t{}", below(4)),
                        };
                        let year = ["2024-2025", "2025-2026"][below(2) as usize];
                        let score = (below(4) > 0).then(|| below(5) as f64);
                        let mut e = entry(
                            &id,
                            parent.as_deref(),
                            1 + below(3) as u32,
                            year,
                            below(3) as u32,
                            score,
                        );
                        e.exam.exam_type = (below(4) > 0).then(|| "pta".to_owned());
                        e.exam.weging_se = Some(below(4) as f64);
                        e
                    })
                    .collect()
            })
            .collect()
    }

    #[test]
    fn the_grouped_rewrite_chooses_the_same_attempts() {
        for history in histories() {
            assert_eq!(resolve_best_attempts(&history), slow_resolve(&history));
        }
    }

    #[test]
    fn a_po_history_entry_counts_its_lines() {
        // Decision 28 in the SE history: 35/50 is 7,0, a group line −0,5 gives 6,5.
        let e: HistoryEntry = serde_json::from_value(json!({
            "exam": {"id": "p", "kind": "po", "rubric": {"categories": [
                {"id": "c", "max": 50, "soort": "normaal"}
            ]}},
            "questionScores": {"c": 35},
            "po": {"groupLines": [{"label": "Te laat", "value": -0.5}]}
        }))
        .unwrap();
        assert_eq!(e.grade(), Some(6.5));
        let rec: ScoreRecord = serde_json::from_value(json!({
            "scores": {"p": {"c": 35}},
            "po": {"p": {"ownLines": [{"value": 1}]}}
        }))
        .unwrap();
        let best = best_attempt(&rec, &[&e.exam]).unwrap();
        assert_eq!(best.grade, 8.0);
    }
}

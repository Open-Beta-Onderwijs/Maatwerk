// SPDX-License-Identifier: AGPL-3.0-or-later

//! Statistics per level (RTTI, OBIT, Bloom) and per question over several students or tests (decisions 4, 5, 7, 17).
//!
//! Every figure is pooled: sum of points / sum of maxima, so a big test weighs more. Each attempt
//! is read with its own questions (B14).

use serde::Serialize;

use crate::attempts::HistoryEntry;
use crate::grade::{Points, calc_results};
use crate::model::{Exam, QuestionScores, ScoreValue};
use crate::niveaus::{Measured, NiveauPoints, Stand};
use crate::stats::grade_group;
use crate::taxonomie::Taxonomie;

/// One attempt of one student in a statistic.
#[derive(Debug, Clone, Copy)]
pub struct Attempt<'a> {
    pub exam: &'a Exam,
    pub scores: &'a QuestionScores,
    /// The grade that counts, override included.
    pub grade: Option<f64>,
}

/// Pooled RTTI points over `entries` (best attempts, decision 7). A toets with another taxonomie
/// is not in it: see [`pooled_niveaus`].
pub fn pooled_rtti<'a>(entries: impl IntoIterator<Item = &'a HistoryEntry>) -> NiveauPoints {
    let mut total = NiveauPoints::new(Taxonomie::Rtti);
    for e in entries {
        total.merge(&calc_results(&e.exam, &e.question_scores, e.r#override.as_ref()).niveaus);
    }
    total
}

/// Pooled points per level over `entries`, apart for every taxonomie (M6 decision 53). In the
/// order RTTI, OBIT, Bloom; a taxonomie in which nothing was measured is left out.
pub fn pooled_niveaus<'a>(entries: impl IntoIterator<Item = &'a HistoryEntry>) -> Vec<Pooled> {
    let mut totals = Taxonomie::MET_NIVEAUS.map(NiveauPoints::new);
    for e in entries {
        let points = calc_results(&e.exam, &e.question_scores, e.r#override.as_ref()).niveaus;
        // Only the total of the same taxonomie takes them.
        totals.iter_mut().for_each(|total| total.merge(&points));
    }
    totals
        .iter()
        .filter(|total| total.has_any())
        .map(|total| Pooled {
            taxonomie: total.taxonomie(),
            niveaus: total.list(),
        })
        .collect()
}

/// The levels of one taxonomie, pooled.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pooled {
    pub taxonomie: Taxonomie,
    pub niveaus: Vec<Stand<Measured>>,
}

/// Pooled points of `taxonomie` per grade group; the other toetsen and attempts without a grade
/// are left out.
fn by_grade_group(attempts: &[Attempt<'_>], taxonomie: Taxonomie) -> [NiveauPoints; 6] {
    let mut groups = [NiveauPoints::new(taxonomie); 6];
    for a in attempts.iter().filter(|a| a.exam.taxonomie() == taxonomie) {
        if let Some(grade) = a.grade {
            let points = calc_results(a.exam, a.scores, None).niveaus;
            groups[grade_group(grade)].merge(&points);
        }
    }
    groups
}

/// Pooled RTTI points per grade group (`<4` .. `≥8`); attempts without a grade are left out.
pub fn rtti_by_grade_group(attempts: &[Attempt<'_>]) -> [NiveauPoints; 6] {
    by_grade_group(attempts, Taxonomie::Rtti)
}

/// The levels per grade group of one taxonomie.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PerGradeGroup {
    pub taxonomie: Taxonomie,
    pub groepen: Vec<Vec<Stand<Measured>>>,
}

/// As [`rtti_by_grade_group`], apart for every taxonomie; the order and what is left out are those
/// of [`pooled_niveaus`].
pub fn niveaus_by_grade_group(attempts: &[Attempt<'_>]) -> Vec<PerGradeGroup> {
    Taxonomie::MET_NIVEAUS
        .into_iter()
        .map(|taxonomie| (taxonomie, by_grade_group(attempts, taxonomie)))
        .filter(|(_, groups)| groups.iter().any(NiveauPoints::has_any))
        .map(|(taxonomie, groups)| PerGradeGroup {
            taxonomie,
            groepen: groups.iter().map(NiveauPoints::list).collect(),
        })
        .collect()
}

/// The pooled result of one question over the class (vraaganalyse).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct QuestionStat {
    pub question: String,
    pub points: Points,
}

/// Per question, in first-seen order: the sum of points and maxima over everyone with an entry.
/// `N` and invalid values are 0 of the maximum, empty is left out. Bonus and diagnostic questions
/// are shown too; the analysis is about the question, not the grade.
pub fn question_stats(attempts: &[Attempt<'_>]) -> Vec<QuestionStat> {
    let mut out: Vec<QuestionStat> = Vec::new();
    for a in attempts {
        for q in &a.exam.questions {
            let Some(raw) = a.scores.get(&q.id) else {
                continue;
            };
            let earned = ScoreValue::of(raw)
                .valid_points(q.max_points)
                .unwrap_or(0.0);
            match out.iter_mut().find(|s| s.question == q.id) {
                Some(stat) => stat.points.add(earned, q.max_points),
                None => {
                    let mut points = Points::default();
                    points.add(earned, q.max_points);
                    out.push(QuestionStat {
                        question: q.id.clone(),
                        points,
                    });
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::grade::RttiPct;
    use crate::grade::tests::{exam_of, scores_of};

    fn test_a() -> Exam {
        exam_of(json!({"id": "a", "questions": [{"id": "q1", "max_points": 10, "rtti": "R"}]}))
    }

    fn test_b() -> Exam {
        exam_of(json!({"id": "b", "questions": [{"id": "q1", "max_points": 40, "rtti": "R"}]}))
    }

    #[test]
    fn the_approved_pooled_rtti() {
        // Test A 8/10 = 80%, test B 10/40 = 25%: pooled 18/50 = 36%, not the mean 53%.
        let history = [
            HistoryEntry {
                exam: test_a(),
                question_scores: scores_of(json!({"q1": 8})),
                r#override: None,
                po: None,
                niveau: None,
            },
            HistoryEntry {
                exam: test_b(),
                question_scores: scores_of(json!({"q1": 10})),
                r#override: None,
                po: None,
                niveau: None,
            },
        ];
        let pooled = pooled_rtti(&history);
        assert_eq!(
            pooled.get("R").unwrap(),
            Points {
                scored: 18.0,
                max: 50.0
            }
        );
        assert_eq!(pooled.get("R").unwrap().pct(), RttiPct::Pct(36.0));
        assert_eq!(pooled.get("T1").unwrap().pct(), RttiPct::Nvt);
    }

    #[test]
    fn overview_rtti_counts_normal_questions_and_never_exceeds_100() {
        // B2: a bonus, a diag and an over-max value used to count here.
        let exam = exam_of(json!({"id": "e", "questions": [
            {"id": "q1", "max_points": 10, "rtti": "R"},
            {"id": "q2", "max_points": 10, "rtti": "R"},
            {"id": "b", "max_points": 5, "rtti": "R", "kind": "bonus"},
            {"id": "d", "max_points": 5, "rtti": "R", "kind": "diag"}
        ]}));
        let scores = scores_of(json!({"q1": 12, "q2": 10, "b": 5, "d": 5}));
        let groups = rtti_by_grade_group(&[Attempt {
            exam: &exam,
            scores: &scores,
            grade: Some(9.0),
        }]);
        assert_eq!(
            groups[5].get("R").unwrap(),
            Points {
                scored: 10.0,
                max: 20.0
            }
        );
    }

    #[test]
    fn overview_rtti_counts_n_as_zero() {
        // Decision 4 (B1: the overview skipped N).
        let exam = exam_of(json!({"id": "e", "questions": [
            {"id": "q1", "max_points": 10, "rtti": "R"},
            {"id": "q2", "max_points": 10, "rtti": "R"},
            {"id": "q3", "max_points": 10, "rtti": "R"}
        ]}));
        let scores = scores_of(json!({"q1": 8, "q2": "N"}));
        let groups = rtti_by_grade_group(&[Attempt {
            exam: &exam,
            scores: &scores,
            grade: Some(3.0),
        }]);
        assert_eq!(
            groups[0].get("R").unwrap(),
            Points {
                scored: 8.0,
                max: 20.0
            }
        );
    }

    #[test]
    fn a_student_without_a_grade_is_not_in_a_grade_group() {
        let exam = test_a();
        let scores = scores_of(json!({"q1": 8}));
        let groups = rtti_by_grade_group(&[Attempt {
            exam: &exam,
            scores: &scores,
            grade: None,
        }]);
        assert!(
            groups
                .iter()
                .all(|g| *g == NiveauPoints::new(Taxonomie::Rtti))
        );
    }

    #[test]
    fn question_analysis_follows_the_rules() {
        let exam = exam_of(json!({"id": "e", "questions": [
            {"id": "q1", "max_points": 10, "rtti": "R"},
            {"id": "b", "max_points": 5, "rtti": "R", "kind": "bonus"}
        ]}));
        let s1 = scores_of(json!({"q1": 8, "b": 2}));
        let s2 = scores_of(json!({"q1": "N"}));
        let s3 = scores_of(json!({"q1": 12}));
        let s4 = scores_of(json!({}));
        let attempts: Vec<Attempt<'_>> = [&s1, &s2, &s3, &s4]
            .into_iter()
            .map(|scores| Attempt {
                exam: &exam,
                scores,
                grade: None,
            })
            .collect();
        let stats = question_stats(&attempts);
        assert_eq!(stats[0].question, "q1");
        assert_eq!(
            stats[0].points,
            Points {
                scored: 8.0,
                max: 30.0
            }
        );
        assert_eq!(
            stats[1].points,
            Points {
                scored: 2.0,
                max: 5.0
            }
        );
    }

    #[test]
    fn a_resit_is_read_with_its_own_questions() {
        // B14: the summary read a resit with the original's maxima.
        let original =
            exam_of(json!({"id": "o", "questions": [{"id": "q1", "max_points": 10, "rtti": "R"}]}));
        let resit = exam_of(
            json!({"id": "h", "questions": [{"id": "q1", "max_points": 20, "rtti": "T1"}]}),
        );
        let (s1, s2) = (scores_of(json!({"q1": 5})), scores_of(json!({"q1": 15})));
        let attempts = [
            Attempt {
                exam: &original,
                scores: &s1,
                grade: Some(5.0),
            },
            Attempt {
                exam: &resit,
                scores: &s2,
                grade: Some(5.0),
            },
        ];
        let group = rtti_by_grade_group(&attempts)[2];
        assert_eq!(
            group.get("R").unwrap(),
            Points {
                scored: 5.0,
                max: 10.0
            }
        );
        assert_eq!(
            group.get("T1").unwrap(),
            Points {
                scored: 15.0,
                max: 20.0
            }
        );
        assert_eq!(
            question_stats(&attempts)[0].points,
            Points {
                scored: 20.0,
                max: 30.0
            }
        );
    }
}

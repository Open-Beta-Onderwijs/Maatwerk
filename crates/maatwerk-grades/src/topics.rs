// SPDX-License-Identifier: AGPL-3.0-or-later

//! Results per onderwerp (M5 decisions 51, 52, 54, 143, 144; the worked examples are in
//! `tests/golden/logic/onderwerpen.json`): points of the maximum, by the RTTI rules. Only normal
//! questions with an entry count; `N` and an invalid score are 0 of the maximum.
//!
//! The crate knows no lists of onderwerpen. The caller says for each student which links of a
//! question count and which totals stand above them.
//!
//! The parts can be thirds, so the sums stay unrounded until the percentage is made: cleaning them
//! after every addition, as `Points::add` does, can turn an exact half percent into just less.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::grade::{Points, RttiPct};
use crate::model::{Exam, Question, QuestionKind, QuestionScores, ScoreValue};
use crate::round::clean;

/// How a question with several onderwerpen counts: `secties.<sectie>.onderwerpTelling`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Telling {
    /// Each onderwerp gets an equal part of the points and of the maximum.
    #[default]
    Verdeeld,
    /// Each onderwerp gets all of them.
    Vol,
}

/// One link of a question, after pairs and copies are made one.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Link {
    /// The points are divided within a vak.
    pub vak: String,
    /// The key of the line: an onderwerp, a whole (sub)domein, or an unknown id.
    pub item: String,
    /// The totals above it, such as subdomein and domein.
    #[serde(default)]
    pub totals: Vec<String>,
}

/// Per question id; a question without links is absent.
pub type Links = BTreeMap<String, Vec<Link>>;

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct TopicPoints {
    /// Without floating-point noise, for showing; the percentage is not made from these.
    pub points: Points,
    pub pct: RttiPct,
}

/// Only keys with something to measure.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct TopicResults {
    pub items: BTreeMap<String, TopicPoints>,
    pub totals: BTreeMap<String, TopicPoints>,
}

/// One attempt of one student, with the links that count for that student.
#[derive(Debug, Clone, Copy)]
pub struct TopicAttempt<'a> {
    pub exam: &'a Exam,
    pub scores: &'a QuestionScores,
    pub links: &'a Links,
}

/// Unrounded sums per key.
type Sums<'a> = BTreeMap<&'a str, Points>;

fn add<'a>(sums: &mut Sums<'a>, key: &'a str, earned: f64, max: f64) {
    let sum = sums.entry(key).or_default();
    sum.scored += earned;
    sum.max += max;
}

fn results(sums: &Sums<'_>) -> BTreeMap<String, TopicPoints> {
    sums.iter()
        .map(|(key, sum)| {
            let points = Points {
                scored: clean(sum.scored),
                max: clean(sum.max),
            };
            let pct = sum.pct();
            ((*key).to_owned(), TopicPoints { points, pct })
        })
        .collect()
}

/// The normal questions that have links.
fn linked<'a>(
    exam: &'a Exam,
    links: &'a Links,
) -> impl Iterator<Item = (&'a Question, &'a [Link])> {
    exam.questions
        .iter()
        .filter(|q| q.kind() == QuestionKind::Normal)
        .filter_map(|q| Some((q, links.get(&q.id)?.as_slice())))
}

/// One attempt.
pub fn topic_results(
    exam: &Exam,
    scores: &QuestionScores,
    links: &Links,
    telling: Telling,
) -> TopicResults {
    pooled_topics(
        &[TopicAttempt {
            exam,
            scores,
            links,
        }],
        telling,
    )
}

/// Several attempts pooled, each with its own exam and links: a group, or the best attempts of a
/// student. In a total a question counts once.
pub fn pooled_topics(attempts: &[TopicAttempt<'_>], telling: Telling) -> TopicResults {
    let mut items = Sums::new();
    let mut totals = Sums::new();
    for a in attempts {
        for (q, links) in linked(a.exam, a.links) {
            let Some(raw) = a.scores.get(&q.id) else {
                continue;
            };
            let max = q.max_points;
            let earned = ScoreValue::of(raw).valid_points(max).unwrap_or(0.0);
            // `k` of the `n` links of a vak: with thirds, multiplied before it is divided.
            let share = |x: f64, k: usize, n: usize| match telling {
                Telling::Verdeeld => x * k as f64 / n as f64,
                Telling::Vol => x,
            };
            let mut vakken: BTreeMap<&str, BTreeMap<&str, &Link>> = BTreeMap::new();
            for l in links {
                vakken.entry(&l.vak).or_default().insert(&l.item, l);
            }
            for of_vak in vakken.values() {
                let n = of_vak.len();
                let mut under: BTreeMap<&str, usize> = BTreeMap::new();
                for link in of_vak.values() {
                    add(
                        &mut items,
                        &link.item,
                        share(earned, 1, n),
                        share(max, 1, n),
                    );
                    for total in link.totals.iter().collect::<BTreeSet<_>>() {
                        *under.entry(total).or_default() += 1;
                    }
                }
                for (total, k) in under {
                    add(&mut totals, total, share(earned, k, n), share(max, k, n));
                }
            }
        }
    }
    TopicResults {
        items: results(&items),
        totals: results(&totals),
    }
}

/// Per key (item or total) the normal questions of the exam that count for at least one of `links`,
/// also without a score.
pub fn topic_questions(exam: &Exam, links: &[&Links]) -> BTreeMap<String, u32> {
    let mut keys: BTreeSet<(&str, &str)> = BTreeSet::new();
    for set in links {
        for (q, of_question) in linked(exam, set) {
            for l in of_question {
                keys.insert((&l.item, &q.id));
                keys.extend(l.totals.iter().map(|t| (t.as_str(), q.id.as_str())));
            }
        }
    }
    let mut out = BTreeMap::new();
    for (key, _) in keys {
        *out.entry(key.to_owned()).or_default() += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::grade::tests::{exam_of, scores_of};

    fn links(n: usize) -> Links {
        let of = (0..n)
            .map(|i| Link {
                vak: "wi".into(),
                item: format!("o{i}"),
                totals: vec!["C".into()],
            })
            .collect();
        BTreeMap::from([("q1".into(), of)])
    }

    /// `part / (whole * 100)` half up, in integers.
    fn exact(part: u64, whole: u64) -> f64 {
        ((200 * part + whole) / (2 * whole)) as f64
    }

    #[test]
    fn a_part_never_moves_the_percentage() {
        // Everyone has the same question, so each part has the percentage of the whole.
        for n in 2..=7 {
            let links = links(n);
            for max in 1..=7u64 {
                let exam = exam_of(json!({"id": "e", "questions": [
                    {"id": "q1", "max_points": max, "rtti": "R"}]}));
                let some = scores_of(json!({"q1": 1}));
                let none = scores_of(json!({"q1": 0}));
                for students in 1..=60usize {
                    for made in [1, students / 3, students / 2, students] {
                        let attempts: Vec<_> = (0..students)
                            .map(|i| TopicAttempt {
                                exam: &exam,
                                scores: if i < made { &some } else { &none },
                                links: &links,
                            })
                            .collect();
                        let r = pooled_topics(&attempts, Telling::Verdeeld);
                        let want = RttiPct::Pct(exact(made as u64, students as u64 * max));
                        assert_eq!(r.items["o0"].pct, want, "{n} {max} {made}/{students}");
                        assert_eq!(r.totals["C"].pct, want, "{n} {max} {made}/{students}");
                    }
                }
            }
        }
    }

    #[test]
    fn the_same_link_twice_is_one_part() {
        let exam = exam_of(json!({"id": "e", "questions": [{"id": "q1", "max_points": 4}]}));
        let mut twice = links(2);
        let first = twice["q1"][0].clone();
        twice.get_mut("q1").unwrap().push(first);
        let scores = scores_of(json!({"q1": 2}));
        for telling in [Telling::Verdeeld, Telling::Vol] {
            assert_eq!(
                topic_results(&exam, &scores, &twice, telling),
                topic_results(&exam, &scores, &links(2), telling)
            );
        }
        assert_eq!(topic_questions(&exam, &[&twice, &links(2)])["o0"], 1);
    }

    #[test]
    fn a_question_of_no_points_has_nothing_to_measure() {
        let exam = exam_of(json!({"id": "e", "questions": [{"id": "q1", "max_points": 0}]}));
        let r = topic_results(&exam, &scores_of(json!({"q1": 0})), &links(2), Telling::Vol);
        assert_eq!(r.items["o0"].pct, RttiPct::Nvt);
    }
}

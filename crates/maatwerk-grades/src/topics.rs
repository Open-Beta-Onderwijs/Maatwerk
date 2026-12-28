// SPDX-License-Identifier: AGPL-3.0-or-later

//! Results per onderwerp (M5 decisions 51, 52, 54, 143, 144, 158, 161; the worked examples are in
//! `tests/golden/logic/onderwerpen*.json`): points of the maximum, by the RTTI rules. Only normal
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
use crate::rapport::class_mean;
use crate::round::{clean, round1};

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

/// `k` of the `n` links of a vak: with thirds, multiplied before it is divided.
fn share(telling: Telling, x: f64, k: usize, n: usize) -> f64 {
    match telling {
        Telling::Verdeeld => x * k as f64 / n as f64,
        Telling::Vol => x,
    }
}

/// The links of a question per vak, each once.
fn per_vak(links: &[Link]) -> BTreeMap<&str, BTreeMap<&str, &Link>> {
    let mut vakken: BTreeMap<&str, BTreeMap<&str, &Link>> = BTreeMap::new();
    for l in links {
        vakken.entry(&l.vak).or_default().insert(&l.item, l);
    }
    vakken
}

/// The normal questions that have links, each with its place in the exam.
fn linked<'a>(
    exam: &'a Exam,
    links: &'a Links,
) -> impl Iterator<Item = (usize, &'a Question, &'a [Link])> {
    exam.questions
        .iter()
        .enumerate()
        .filter(|(_, q)| q.kind() == QuestionKind::Normal)
        .filter_map(|(i, q)| Some((i, q, links.get(&q.id)?.as_slice())))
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
        for (_, q, links) in linked(a.exam, a.links) {
            let Some(raw) = a.scores.get(&q.id) else {
                continue;
            };
            let max = q.max_points;
            let earned = ScoreValue::of(raw).valid_points(max).unwrap_or(0.0);
            let share = |x: f64, k: usize, n: usize| share(telling, x, k, n);
            for of_vak in per_vak(links).values() {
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
        for (_, q, of_question) in linked(exam, set) {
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

/// An onderwerp in the rapport of one student. The percentages are whole and made from the
/// unrounded points; `None` when there is nothing to measure.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RapportTopic {
    /// One decimal; an empty question, `N` and an invalid score are 0 (M5 decision 68).
    pub scored: f64,
    /// One decimal.
    pub max: f64,
    pub pct: Option<f64>,
    /// The averages of the questions (`class_question`) added up, one decimal; `None` when one of
    /// them has no result of the class (M5 decisions 158 and 159).
    pub class_avg: Option<f64>,
    pub class_pct: Option<f64>,
}

/// A student of `rapport_topics`, with the links that count for that student.
#[derive(Debug, Clone, Copy)]
pub struct RapportStudent<'a> {
    pub scores: &'a QuestionScores,
    pub links: &'a Links,
}

/// The block Onderwerpen of every student, in their order: one call for the whole rapport, so the
/// averages of the class are calculated once. `all` are the scores of the class, as for
/// `class_questions`. The class average is on the student's own links, so on the same maximum.
pub fn rapport_topics(
    exam: &Exam,
    students: &[RapportStudent<'_>],
    all: &[&QuestionScores],
    telling: Telling,
) -> Vec<BTreeMap<String, RapportTopic>> {
    let class: Vec<_> = exam.questions.iter().map(|q| class_mean(q, all)).collect();
    students
        .iter()
        .map(|s| student_topics(exam, *s, &class, telling))
        .collect()
}

/// One student; `class`: the average of the class per question of the exam.
fn student_topics(
    exam: &Exam,
    RapportStudent { scores, links }: RapportStudent<'_>,
    class: &[Option<f64>],
    telling: Telling,
) -> BTreeMap<String, RapportTopic> {
    #[derive(Default)]
    struct Sum {
        own: Points,
        class: f64,
        no_class: bool,
    }
    let mut sums: BTreeMap<&str, Sum> = BTreeMap::new();
    for (i, q, links) in linked(exam, links) {
        let max = q.max_points;
        let earned = scores
            .get(&q.id)
            .and_then(|raw| ScoreValue::of(raw).valid_points(max))
            .unwrap_or(0.0);
        for of_vak in per_vak(links).values() {
            let share = |x: f64| share(telling, x, 1, of_vak.len());
            for item in of_vak.keys() {
                let sum = sums.entry(item).or_default();
                sum.own.scored += share(earned);
                sum.own.max += share(max);
                match class[i] {
                    Some(avg) => sum.class += share(avg),
                    None => sum.no_class = true,
                }
            }
        }
    }
    let whole = |scored: f64, max: f64| match (Points { scored, max }).pct() {
        RttiPct::Pct(pct) => Some(pct),
        RttiPct::Nvt => None,
    };
    sums.into_iter()
        .map(
            |(
                item,
                Sum {
                    own,
                    class,
                    no_class,
                },
            )| {
                let class = (!no_class).then_some(class);
                let topic = RapportTopic {
                    scored: round1(own.scored),
                    max: round1(own.max),
                    pct: whole(own.scored, own.max),
                    class_avg: class.map(round1),
                    class_pct: class.and_then(|avg| whole(avg, own.max)),
                };
                (item.to_owned(), topic)
            },
        )
        .collect()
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
    fn a_part_never_moves_a_percentage_of_the_rapport() {
        for n in 1..=7 {
            let links = links(n);
            for max in 1..=7u64 {
                let exam =
                    exam_of(json!({"id": "e", "questions": [{"id": "q1", "max_points": max}]}));
                let some = scores_of(json!({"q1": 1}));
                let none = scores_of(json!({"q1": 0}));
                for students in 1..=60usize {
                    for made in [1, students / 3, students / 2, students] {
                        let all: Vec<_> = (0..students)
                            .map(|i| if i < made { &some } else { &none })
                            .collect();
                        let student = RapportStudent {
                            scores: &some,
                            links: &links,
                        };
                        let r = &rapport_topics(&exam, &[student], &all, Telling::Verdeeld)[0];
                        let at = format!("{n} {max} {made}/{students}");
                        assert_eq!(r["o0"].pct, Some(exact(1, max)), "{at}");
                        let want = exact(made as u64, students as u64 * max);
                        assert_eq!(r["o0"].class_pct, Some(want), "{at}");
                    }
                }
            }
        }
    }

    #[test]
    fn every_student_of_a_rapport_has_the_class_on_their_own_links() {
        // A bonus question first: the averages of the class stay with their questions.
        let exam = exam_of(json!({"id": "e", "questions": [
            {"id": "b", "max_points": 9, "kind": "bonus"},
            {"id": "q1", "max_points": 4}, {"id": "q2", "max_points": 2}, {"id": "q3", "max_points": 3}]}));
        let link = |item: &str| Link {
            vak: "wi".into(),
            item: item.into(),
            totals: vec![],
        };
        let havo = Links::from([
            ("b".into(), vec![link("x")]),
            ("q1".into(), vec![link("x"), link("y")]),
            ("q2".into(), vec![link("x")]),
        ]);
        let vwo = Links::from([
            ("q1".into(), vec![link("x")]),
            ("q3".into(), vec![link("z")]),
        ]);
        let a = scores_of(json!({"b": 9, "q1": 4, "q2": 1}));
        let b = scores_of(json!({"b": 0, "q1": 2, "q2": 2}));
        let student = |scores, links| RapportStudent { scores, links };
        let students = [student(&a, &havo), student(&b, &vwo), student(&b, &havo)];
        let r = rapport_topics(&exam, &students, &[&a, &b], Telling::Verdeeld);
        let line = |i: usize, key: &str| {
            let t = r[i][key];
            (t.scored, t.max, t.class_avg, t.class_pct)
        };
        assert_eq!(r.len(), 3);
        // The class: 3 of 4 and 1,5 of 2; nobody has q3.
        assert_eq!(line(0, "x"), (3.0, 4.0, Some(3.0), Some(75.0)));
        assert_eq!(line(0, "y"), (2.0, 2.0, Some(1.5), Some(75.0)));
        assert_eq!(line(1, "x"), (2.0, 4.0, Some(3.0), Some(75.0)));
        assert_eq!(line(1, "z"), (0.0, 3.0, None, None));
        assert_eq!(line(2, "x"), (3.0, 4.0, Some(3.0), Some(75.0)));
        assert!(rapport_topics(&exam, &[], &[&a], Telling::Vol).is_empty());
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

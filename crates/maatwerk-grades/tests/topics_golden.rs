// SPDX-License-Identifier: AGPL-3.0-or-later

//! The examples of the results per onderwerp (M5 decisions 143, 144, 158 and 161), shared with
//! `ui/tests/domain/onderwerpen-golden.test.ts`.

use std::collections::BTreeMap;
use std::path::PathBuf;

use maatwerk_grades::Exam;
use maatwerk_grades::grade::RttiPct;
use maatwerk_grades::model::QuestionScores;
use maatwerk_grades::topics::{
    Links, RapportStudent, Telling, TopicAttempt, TopicPoints, TopicResults, pooled_topics,
    rapport_topics, topic_questions, topic_results,
};
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
struct Student {
    scores: QuestionScores,
    links: usize,
}

#[derive(Deserialize)]
struct Input {
    exam: Exam,
    links: Vec<Links>,
    students: Vec<Student>,
    groups: Vec<Vec<usize>>,
}

type Lines = BTreeMap<String, [f64; 3]>;

#[derive(Debug, Deserialize, PartialEq)]
struct Expected {
    items: Lines,
    totals: Lines,
}

fn lines(of: BTreeMap<String, TopicPoints>) -> Lines {
    of.into_iter()
        .map(|(key, t)| {
            let RttiPct::Pct(pct) = t.pct else {
                panic!("{key}: nothing to measure")
            };
            (key, [t.points.scored, t.points.max, pct])
        })
        .collect()
}

fn shown(r: TopicResults) -> Expected {
    Expected {
        items: lines(r.items),
        totals: lines(r.totals),
    }
}

const TELLINGEN: [(&str, Telling); 2] = [("verdeeld", Telling::Verdeeld), ("vol", Telling::Vol)];

fn golden(suite: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join(format!("../../tests/golden/logic/{suite}.json"));
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn every_example_of_the_note() {
    let golden = golden("onderwerpen");
    let cases = golden["cases"].as_array().unwrap();
    assert!(cases.len() >= 16);
    for case in cases {
        let id = case["id"].as_str().unwrap();
        let input: Input = serde_json::from_value(case["input"].clone()).unwrap();
        let attempt = |i: usize| {
            let s = &input.students[i];
            TopicAttempt {
                exam: &input.exam,
                scores: &s.scores,
                links: &input.links[s.links],
            }
        };
        for (name, telling) in TELLINGEN {
            let want = &case["output"][name];
            let read = |v: &Value| serde_json::from_value::<Vec<Expected>>(v.clone()).unwrap();
            let students: Vec<_> = (0..input.students.len())
                .map(|i| {
                    let a = attempt(i);
                    shown(topic_results(a.exam, a.scores, a.links, telling))
                })
                .collect();
            assert_eq!(students, read(&want["students"]), "{id}, {name}: students");
            let groups: Vec<_> = input
                .groups
                .iter()
                .map(|g| {
                    let list: Vec<_> = g.iter().map(|&i| attempt(i)).collect();
                    shown(pooled_topics(&list, telling))
                })
                .collect();
            assert_eq!(groups, read(&want["groups"]), "{id}, {name}: groups");
        }
        let sets: Vec<&Links> = input.links.iter().collect();
        assert_eq!(
            serde_json::to_value(topic_questions(&input.exam, &sets)).unwrap(),
            case["output"]["vragen"],
            "{id}: vragen"
        );
    }
}

#[derive(Deserialize)]
struct Attempt {
    exam: Exam,
    scores: QuestionScores,
    links: Links,
}

/// Several toetsen of one student: docs/notes/M5.10-results-per-onderwerp.md.
#[test]
fn every_example_of_the_profiel() {
    let golden = golden("onderwerpen-profiel");
    let cases = golden["cases"].as_array().unwrap();
    assert!(cases.len() >= 10);
    for case in cases {
        let id = case["id"].as_str().unwrap();
        let list: Vec<Attempt> = serde_json::from_value(case["input"]["attempts"].clone()).unwrap();
        let attempts: Vec<_> = list
            .iter()
            .map(|a| TopicAttempt {
                exam: &a.exam,
                scores: &a.scores,
                links: &a.links,
            })
            .collect();
        for (name, telling) in TELLINGEN {
            let want: Lines = serde_json::from_value(case["output"][name].clone()).unwrap();
            assert_eq!(
                lines(pooled_topics(&attempts, telling).items),
                want,
                "{id}, {name}"
            );
        }
        // Question 4: of the toetsen that have a result for the onderwerp.
        let mut vragen: BTreeMap<String, u32> = BTreeMap::new();
        let mut toetsen = 0;
        for a in &attempts {
            let made = topic_results(a.exam, a.scores, a.links, Telling::Verdeeld).items;
            toetsen += u32::from(!made.is_empty());
            for (item, n) in topic_questions(a.exam, &[a.links]) {
                if made.contains_key(&item) {
                    *vragen.entry(item).or_default() += n;
                }
            }
        }
        let output = &case["output"];
        assert_eq!(
            serde_json::to_value(vragen).unwrap(),
            output["vragen"],
            "{id}"
        );
        assert_eq!(output["toetsen"], toetsen, "{id}");
    }
}

#[derive(Deserialize)]
struct RapportInput {
    exam: Exam,
    links: Links,
    scores: QuestionScores,
    class: Vec<QuestionScores>,
}

#[derive(Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RapportLine {
    scored: f64,
    max: f64,
    pct: Option<f64>,
    class_avg: Option<f64>,
    class_pct: Option<f64>,
}

/// The block Onderwerpen of the rapport, same note.
#[test]
fn every_example_of_the_rapport() {
    let golden = golden("onderwerpen-rapport");
    let cases = golden["cases"].as_array().unwrap();
    assert!(cases.len() >= 11);
    for case in cases {
        let id = case["id"].as_str().unwrap();
        let input: RapportInput = serde_json::from_value(case["input"].clone()).unwrap();
        let all: Vec<_> = input.class.iter().collect();
        for (name, telling) in TELLINGEN {
            let student = RapportStudent {
                scores: &input.scores,
                links: &input.links,
            };
            let got = &rapport_topics(&input.exam, &[student], &all, telling)[0];
            let read =
                |v: Value| -> BTreeMap<String, RapportLine> { serde_json::from_value(v).unwrap() };
            assert_eq!(
                read(serde_json::to_value(got).unwrap()),
                read(case["output"][name].clone()),
                "{id}, {name}"
            );
        }
    }
}

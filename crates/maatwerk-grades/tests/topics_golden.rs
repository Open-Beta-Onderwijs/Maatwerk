// SPDX-License-Identifier: AGPL-3.0-or-later

//! The approved examples of the results per onderwerp (M5 decisions 143 and 144), shared with
//! `ui/tests/domain/onderwerpen-golden.test.ts`.

use std::collections::BTreeMap;
use std::path::PathBuf;

use maatwerk_grades::Exam;
use maatwerk_grades::grade::RttiPct;
use maatwerk_grades::model::QuestionScores;
use maatwerk_grades::topics::{
    Links, Telling, TopicAttempt, TopicPoints, TopicResults, pooled_topics, topic_questions,
    topic_results,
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

#[test]
fn every_example_of_the_note() {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/golden/logic/onderwerpen.json");
    let golden: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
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
        for (name, telling) in [("verdeeld", Telling::Verdeeld), ("vol", Telling::Vol)] {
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

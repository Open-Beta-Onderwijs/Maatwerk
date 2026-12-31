// SPDX-License-Identifier: AGPL-3.0-or-later

//! The numbers per level, for a year with a toets that has two marks (M6 decisions 50, 51, 62 and
//! 76 to 84). Everything here stays empty in any other year, and out of the JSON: there the
//! numbers are those of before M6. Which levels a student has is a rule of `maatwerk-grades`; this
//! file only gives it the classes that count.

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;

use super::compute::{Bar, Shown};
use super::load::{Student, YearData};
use crate::grades::stats::Histogram;
use crate::grades::{
    BinStep, Exam, Group, Niveau, Stats, Trend, average_niveaus, exam_niveaus, histogram,
    niveau_seen_as, stats, student_niveaus,
};

/// The numbers of a student with two averages, for one level.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudentNiveau {
    pub niveau: Niveau,
    /// Grade per attempt id; a toets with one mark has it at both levels.
    pub results: BTreeMap<String, f64>,
    pub bars: Vec<Bar>,
    pub average: Option<Shown>,
    pub trend: Option<Trend>,
}

/// As [`StudentNiveau`], over the exams of one vak.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VakNiveau {
    pub niveau: Niveau,
    pub average: Option<Shown>,
    pub trend: Option<Trend>,
}

/// The card numbers of a toets with two marks, for one of them: over the students who get it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExamNiveau {
    pub niveau: Niveau,
    pub grades: Vec<f64>,
    pub stats: Option<Stats>,
    pub histogram: Histogram,
}

/// The card numbers of a class of two levels, over its students' averages of one level.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupNiveau {
    pub niveau: Niveau,
    pub year: Option<Stats>,
    pub year_histogram: Option<Histogram>,
}

/// The grades of a card, per mark when the toets has two.
#[derive(Default)]
pub(super) struct CardGrades {
    /// The one mark, or the lower of two.
    pub grades: Vec<f64>,
    per_niveau: BTreeMap<Niveau, Vec<f64>>,
}

impl CardGrades {
    pub(super) fn new(two: Option<[Niveau; 2]>) -> Self {
        Self {
            grades: Vec::new(),
            per_niveau: two.into_iter().flatten().map(|n| (n, Vec::new())).collect(),
        }
    }

    /// Whether the toets has two marks.
    pub(super) fn two(&self) -> bool {
        !self.per_niveau.is_empty()
    }

    pub(super) fn push(&mut self, niveau: Niveau, grade: f64) {
        self.per_niveau.entry(niveau).or_default().push(grade);
    }

    /// The grades of the card, and per mark its numbers.
    pub(super) fn finish(self) -> (Vec<f64>, Vec<ExamNiveau>) {
        let first = self.per_niveau.values().next().cloned();
        let per_niveau = self
            .per_niveau
            .into_iter()
            .map(|(niveau, grades)| ExamNiveau {
                niveau,
                stats: stats(&grades),
                histogram: histogram(&grades, BinStep::Whole),
                grades,
            })
            .collect();
        (first.unwrap_or(self.grades), per_niveau)
    }
}

/// The levels of the students of one school year.
pub(super) struct Levels<'a> {
    /// Per student their classes, with the vakcode of each. Empty when no toets has two marks.
    classes: HashMap<&'a str, Vec<(&'a Group, Option<&'a str>)>>,
    /// Whether a toets of the year has two marks.
    any: bool,
    /// The vakken of the toetsen of the year: a class of another vak says nothing about their
    /// marks (M6 decision 82). `None` when a toets has no vak, so every class counts.
    vakken: Option<Vec<String>>,
}

impl<'a> Levels<'a> {
    pub(super) fn new(
        year: &YearData,
        groups: &'a [Group],
        group_vakken: &'a HashMap<String, String>,
    ) -> Self {
        let exams = &year.exams;
        let any = exams.iter().any(|e| e.niveaus().is_some());
        let mut classes: HashMap<&str, Vec<_>> = HashMap::new();
        if any {
            for g in groups {
                let vak = group_vakken.get(&g.id).map(String::as_str);
                for id in &g.student_ids {
                    classes.entry(id).or_default().push((g, vak));
                }
            }
        }
        Self {
            classes,
            any,
            vakken: exams
                .iter()
                .map(|e| year.vakken.get(&e.id).cloned())
                .collect::<Option<Vec<_>>>()
                .map(|v| v.concat()),
        }
    }

    /// The levels of a student in the classes of these vakken; a class or an exam without a vak
    /// fits every one.
    fn own(&self, s: &Student, vakken: Option<&[String]>) -> Vec<Niveau> {
        let classes = self.classes.get(s.id.as_str()).into_iter().flatten();
        let fits = classes.filter(|(_, vak)| match (vakken, vak) {
            (Some(vakken), Some(vak)) => vakken.iter().any(|v| v == vak),
            _ => true,
        });
        student_niveaus(&s.id, &s.schoolsoorten, fits.map(|(g, _)| *g))
    }

    /// The levels of a student's averages over the toetsen of the year.
    pub(super) fn of_year(&self, s: &Student, exams: &[Exam]) -> Vec<Niveau> {
        self.averages(s, self.vakken.as_deref(), exams)
    }

    /// The level that counts for `attempts` (one toets, of these vakken) in the numbers of the
    /// student at `niveau`: the nearest that the student has in the vak of the toets.
    pub(super) fn of_toets(
        &self,
        s: &Student,
        vakken: Option<&[String]>,
        attempts: &[&Exam],
        niveau: Option<Niveau>,
    ) -> Option<Niveau> {
        let Some(two) = attempts.iter().find(|e| e.niveaus().is_some()) else {
            return niveau;
        };
        let own = self.averages(s, vakken, std::slice::from_ref(*two));
        niveau_seen_as(&own, niveau?)
    }

    /// The levels of a student's averages over `exams`; empty when no toets has two marks.
    pub(super) fn averages(
        &self,
        s: &Student,
        vakken: Option<&[String]>,
        exams: &[Exam],
    ) -> Vec<Niveau> {
        if !self.any {
            return Vec::new();
        }
        average_niveaus(&self.own(s, vakken), exams)
    }

    /// The marks that a student has for `exam`; empty with one mark.
    pub(super) fn marks(&self, s: &Student, vakken: Option<&[String]>, exam: &Exam) -> Vec<Niveau> {
        if exam.niveaus().is_none() {
            return Vec::new();
        }
        exam_niveaus(&self.own(s, vakken), exam)
    }

    /// The two levels to give apart: only in a year with a toets with two marks, else both would
    /// be the ordinary numbers.
    pub(super) fn apart(&self, niveaus: &[Niveau]) -> Option<[Niveau; 2]> {
        niveaus.try_into().ok().filter(|_| self.any)
    }
}

/// The average that counts for a student in a class seen as `seen` (M6 decision 84): of two
/// averages (`per_niveau`) the nearest, else the one there is.
pub(super) fn average_seen_as(
    average: Option<Shown>,
    per_niveau: &[(Niveau, Option<Shown>)],
    seen: Option<Niveau>,
) -> Option<Shown> {
    let niveaus: Vec<Niveau> = per_niveau.iter().map(|(n, _)| *n).collect();
    let Some(own) = seen.and_then(|seen| niveau_seen_as(&niveaus, seen)) else {
        return average;
    };
    per_niveau.iter().find(|(n, _)| *n == own)?.1
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::super::compute::{VakNumbers, compute};
    use super::super::format::Formats;
    use super::*;
    use crate::grades::Niveau::{Havo, Vwo};
    use crate::grades::round1;

    fn norm(havo: u32, vwo: u32) -> Value {
        json!({"methode": "cesuur", "apart": {
            "havo": {"percentage": havo, "cijfer": 5.5}, "vwo": {"percentage": vwo, "cijfer": 5.5}
        }})
    }

    /// Toets K of `M6.2-rules.md`, taken by a class havo/vwo (a, b, c) and a vwo class (d, e), with
    /// a herkansing by a, and a toets with one mark. f and g are in no class.
    fn numbers() -> VakNumbers {
        let toets = |id: &str, nr: u32, extra: Value| {
            let mut v = json!({"id": id, "volgnummer": nr, "n_term": 1, "questions": [
                {"id": "q", "max_points": 40, "rtti": "R"}
            ]});
            let extra = extra.as_object().unwrap().clone();
            v.as_object_mut().unwrap().extend(extra);
            serde_json::from_value(v).unwrap()
        };
        let record = |id: &str, points: Value, obs: Value| {
            let scores: serde_json::Map<String, Value> = points
                .as_object()
                .unwrap()
                .iter()
                .map(|(exam, p)| (exam.clone(), json!({"q": p})))
                .collect();
            let rec = json!({"scores": scores, "observations": obs});
            (id.to_owned(), rec)
        };
        let data = YearData {
            year: "2025-2026".into(),
            exams: vec![
                toets("k", 201, json!({"norm": norm(50, 60)})),
                toets("m", 202, json!({"norm": norm(50, 60)})),
                toets(
                    "m2",
                    202,
                    json!({"norm": norm(60, 65), "parent_id": "m", "attempt": 2}),
                ),
                toets("een", 203, json!({})),
            ],
            records: HashMap::from([
                record(
                    "a",
                    json!({"k": 20, "m": 22, "m2": 24, "een": 24}),
                    json!({"m": ["eerste"], "m2": ["tweede"]}),
                ),
                record("b", json!({"k": 26}), json!({})),
                record("c", json!({"k": 30}), json!({})),
                record("d", json!({"k": 24}), json!({})),
                record("e", json!({"k": 32}), json!({})),
                record("f", json!({"een": 24}), json!({})),
            ]),
            takers: HashMap::from([(
                "k".to_owned(),
                ["a", "b", "c", "d", "e"].map(str::to_owned).into(),
            )]),
            ..YearData::default()
        };
        let students: Vec<Student> = ["a", "b", "c", "d", "e", "f"]
            .map(|id| Student {
                id: id.into(),
                upper: false,
                schoolsoorten: if id == "f" {
                    vec!["Vwo".into()]
                } else {
                    vec![]
                },
            })
            .into();
        let group = |id: &str, soorten: &[&str], students: &[&str]| -> Group {
            serde_json::from_value(
                json!({"id": id, "schoolsoort": soorten, "student_ids": students}),
            )
            .unwrap()
        };
        let groups = [
            group("hv", &["Havo", "Vwo"], &["a", "b", "c"]),
            group("v", &["Vwo"], &["d", "e"]),
        ];
        let formats = Formats::default();
        compute(
            "wi",
            &data,
            &[],
            &students,
            &groups,
            &HashMap::new(),
            formats,
        )
    }

    /// Question 13 of the note.
    #[test]
    fn the_card_of_a_toets_has_each_mark_over_who_gets_it() {
        let n = numbers();
        let card = &n.exams["k"];
        let of = |i: usize| {
            let p = &card.per_niveau[i];
            let s = p.stats.unwrap();
            (
                p.niveau,
                p.grades.clone(),
                round1(s.mean),
                round1(s.sd),
                s.fails,
            )
        };
        assert_eq!(of(0), (Havo, vec![5.5, 6.9, 7.8], 6.7, 0.9, 0.0));
        assert_eq!(of(1), (Vwo, vec![4.8, 6.1, 7.2, 5.5, 7.8], 6.3, 1.1, 20.0));
        assert_eq!(card.grades, card.per_niveau[0].grades);
        assert_eq!(card.stats, card.per_niveau[0].stats);
        assert!(n.exams["een"].per_niveau.is_empty());
        assert_eq!(n.exams["een"].grades, [6.4, 6.4]);
    }

    /// Questions 6 and 8: the original counts for havo, the herkansing for vwo, and the attempt of
    /// the highest level gives the observaties.
    #[test]
    fn the_verzamelkaart_chooses_the_attempt_per_mark() {
        let n = numbers();
        let card = &n.summaries["m"];
        let grades: Vec<_> = card
            .per_niveau
            .iter()
            .map(|p| (p.niveau, &p.grades[..]))
            .collect();
        assert_eq!(grades, [(Havo, &[6.0][..]), (Vwo, &[5.2][..])]);
        assert_eq!(card.obs, BTreeMap::from([("tweede".to_owned(), 1)]));
    }

    #[test]
    fn a_student_of_two_levels_has_two_averages() {
        let n = numbers();
        let a = &n.students["a"];
        // Havo 5,5; 6,0; 6,4 and vwo 4,8; 5,2; 6,4.
        let of = |i: usize| {
            let p = &a.per_niveau[i];
            let bars: Vec<f64> = p.bars.iter().map(|b| b.grade).collect();
            (p.niveau, bars, p.average.unwrap().shown, p.trend.unwrap().d)
        };
        assert_eq!(of(0), (Havo, vec![5.5, 6.0, 6.4], 6.0, 0.4));
        assert_eq!(of(1), (Vwo, vec![4.8, 5.2, 6.4], 5.5, 0.9));
        assert_eq!(a.per_niveau[1].results["m"], 5.1);
        // The ordinary fields are those of the lower level.
        assert_eq!(a.average, a.per_niveau[0].average);
        assert_eq!((a.results["k"], a.results["een"]), (5.5, 6.4));

        // One level: its own mark, and nothing apart.
        let d = &n.students["d"];
        assert_eq!((d.results["k"], d.per_niveau.len()), (5.5, 0));
        assert_eq!(d.average.unwrap().shown, 5.5);
    }

    /// The kaart of a mixed class has its numbers twice; the vwo class once, of the vwo marks.
    #[test]
    fn the_card_of_a_class() {
        let n = numbers();
        let hv = &n.groups["hv"];
        // Havo 6,0; 6,9; 7,8 and vwo 5,5; 6,1; 7,2.
        let of = |i: usize| {
            let p = &hv.per_niveau[i];
            (p.niveau, round1(p.year.unwrap().mean), p.year.unwrap().n)
        };
        assert_eq!((of(0), of(1)), ((Havo, 6.9, 3), (Vwo, 6.3, 3)));
        assert_eq!(hv.year, hv.per_niveau[0].year);
        let v = &n.groups["v"];
        assert!(v.per_niveau.is_empty());
        assert_eq!(round1(v.year.unwrap().mean), 6.7);
    }

    /// A toets of 40 punten of vak `vak`, with the norms of toets K when `two`.
    fn toets(id: &str, nr: u32, two: bool, pta: bool) -> Exam {
        let mut v = json!({"id": id, "volgnummer": nr, "n_term": 1, "questions": [
            {"id": "q", "max_points": 40, "rtti": "R"}
        ]});
        if two {
            v["norm"] = norm(50, 60);
        }
        if pta {
            v["type"] = json!("pta");
        }
        serde_json::from_value(v).unwrap()
    }

    fn year_of(year: &str, exams: Vec<(Exam, &str)>, points: Value) -> YearData {
        let scores: serde_json::Map<String, Value> = points
            .as_object()
            .unwrap()
            .iter()
            .map(|(exam, p)| (exam.clone(), json!({"q": p})))
            .collect();
        YearData {
            year: year.into(),
            vakken: exams
                .iter()
                .map(|(e, vak)| (e.id.clone(), vec![(*vak).to_owned()]))
                .collect(),
            exams: exams.into_iter().map(|(e, _)| e).collect(),
            records: HashMap::from([("s".to_owned(), json!({"scores": scores}))]),
            ..YearData::default()
        }
    }

    /// One class per vak, all with the student "s".
    fn classes(of: &[(&str, &str)]) -> (Vec<Group>, HashMap<String, String>) {
        of.iter()
            .map(|(vak, soort)| {
                let id = format!("{vak}-{soort}");
                let g = json!({"id": id, "schoolsoort": [soort], "student_ids": ["s"]});
                let g: Group = serde_json::from_value(g).unwrap();
                (g, (id, (*vak).to_owned()))
            })
            .unzip()
    }

    fn numbers_of(current: &YearData, all: &[YearData], of: &[(&str, &str)]) -> VakNumbers {
        let students = [Student {
            id: "s".into(),
            upper: false,
            schoolsoorten: vec![],
        }];
        let (groups, vakken) = classes(of);
        let formats = Formats::default();
        compute("wi", current, all, &students, &groups, &vakken, formats)
    }

    /// Review M6.2 M1: the levels are those of the classes of the vak (M6 decision 82), not of
    /// another vak of the sectie.
    #[test]
    fn a_class_of_another_vak_does_not_count() {
        let exams = vec![
            (toets("k", 201, true, false), "a"),
            (toets("een", 202, false, false), "a"),
        ];
        let data = year_of("2025-2026", exams, json!({"k": 26, "een": 24}));
        let n = numbers_of(&data, &[], &[("a", "Vwo"), ("b", "Havo")]);
        let s = &n.students["s"];
        assert_eq!((s.results["k"], s.bars[0].grade), (6.1, 6.1));
        assert_eq!(s.average.unwrap().shown, 6.3);
        assert!(s.per_niveau.is_empty());
        assert!(!n.by_vak.contains_key("a"));
        assert_eq!(n.groups["a-Vwo"].year.unwrap().mean, 6.3);
    }

    /// Toetsen of both vakken: each toets has the mark of the student's level in its vak.
    #[test]
    fn two_vakken_at_different_levels() {
        let exams = vec![
            (toets("a1", 201, true, false), "a"),
            (toets("b1", 202, true, false), "b"),
        ];
        let data = year_of("2025-2026", exams, json!({"a1": 26, "b1": 26}));
        let n = numbers_of(&data, &[], &[("a", "Vwo"), ("b", "Havo")]);
        let s = &n.students["s"];
        assert_eq!((s.results["a1"], s.results["b1"]), (6.1, 6.9));
        let bars: Vec<f64> = s.bars.iter().map(|b| b.grade).collect();
        assert_eq!(bars, [6.1, 6.9]);
        for p in &s.per_niveau {
            assert_eq!((p.results["a1"], p.results["b1"]), (6.1, 6.9));
        }
        let of = |vak: &str| n.by_vak[vak]["s"].average.unwrap().shown;
        assert_eq!((of("a"), of("b")), (6.1, 6.9));
    }

    /// A toets of every vak, and a class of two vakken: the vak has numbers of its own.
    #[test]
    fn a_vak_that_every_toets_fits_has_its_own_levels() {
        let mut data = year_of(
            "2025-2026",
            vec![(toets("k", 201, true, false), "a")],
            json!({"k": 26}),
        );
        data.vakken.clear();
        data.vakken.insert("k".into(), vec!["a".into(), "b".into()]);
        let n = numbers_of(&data, &[], &[("a", "Vwo"), ("b", "Havo")]);
        assert_eq!(n.by_vak["a"]["s"].average.unwrap().shown, 6.1);
        assert_eq!(n.by_vak["b"]["s"].average.unwrap().shown, 6.9);
        assert_eq!(n.students["s"].per_niveau.len(), 2);
    }

    /// M6 decision 80: in the SE average an earlier year counts with the class of that year.
    #[test]
    fn the_se_takes_the_class_of_each_year() {
        let old = vec![(toets("k", 401, true, true), "a")];
        let mut old = year_of("2024-2025", old, json!({"k": 26}));
        (old.groups, old.group_vakken) = classes(&[("a", "Havo")]);
        let now = vec![(toets("k2", 501, true, true), "a")];
        let now = year_of("2025-2026", now, json!({"k2": 26}));
        let n = numbers_of(&now, &[now.clone(), old], &[("a", "Vwo")]);
        // (6,1 of the vwo class of now + 6,9 of the havo class of then) / 2.
        assert_eq!(n.students["s"].se.unwrap().shown, 6.5);
        assert_eq!(n.students["s"].results["k2"], 6.1);
    }

    /// Question 14: a student with two averages counts with the nearest, another with the only one.
    #[test]
    fn an_average_seen_as_a_level() {
        let shown = |raw: f64| {
            Some(Shown {
                raw,
                shown: raw,
                fails: false,
            })
        };
        let cas = [(Havo, shown(6.5)), (Vwo, shown(5.5))];
        for (seen, want) in [
            (Some(Havo), 6.5),
            (Some(Vwo), 5.5),
            (Some(Niveau::Vmbo), 6.5),
            (None, 6.5),
        ] {
            assert_eq!(average_seen_as(shown(6.5), &cas, seen), shown(want));
        }
        assert_eq!(average_seen_as(shown(7.0), &[], Some(Havo)), shown(7.0));
    }
}

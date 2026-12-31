// SPDX-License-Identifier: AGPL-3.0-or-later

//! The weighted year average and the SE average of one student (decisions 9, 10).

use crate::attempts::{HistoryEntry, best_attempt_at, best_of_history, families};
use crate::model::{Exam, ScoreRecord};
use crate::norm::Niveau;
use crate::round::{AverageFormat, is_fail_shown, round0, shown_average};
use crate::stats::{BinStep, Histogram, Stats, histogram, mean, stats};

/// `sum(weight x grade) / sum(weight)`; a weight of 0 or less falls out; `None` when nothing counts.
fn weighted(pairs: impl IntoIterator<Item = (f64, f64)>) -> Option<f64> {
    let (mut weights, mut total) = (0.0, 0.0);
    for (weight, grade) in pairs {
        if weight > 0.0 {
            weights += weight;
            total += weight * grade;
        }
    }
    (weights > 0.0).then(|| total / weights)
}

/// The year average: over the tests of one year and vak, best attempt per test, weight of the
/// original. Tests without a grade are skipped, not counted as 0. Not rounded: the caller shows it
/// through `round1`.
pub fn year_average(exams: &[Exam], rec: &ScoreRecord) -> Option<f64> {
    year_average_at(exams, rec, None)
}

/// As [`year_average`], over the marks of one level (M6 decision 76); a toets with one mark counts
/// in the average of every level. `None`: of two marks the lower level.
pub fn year_average_at(exams: &[Exam], rec: &ScoreRecord, niveau: Option<Niveau>) -> Option<f64> {
    weighted(families(exams).iter().filter_map(|family| {
        let best = best_attempt_at(rec, &family.attempts, niveau)?;
        Some((family.head.weight(), best.grade))
    }))
}

/// The SE average: PTA tests over all years, best attempt per test, weight of the original
/// (`exams`: the student's tests of all years; a resit without its original in its own school year
/// uses its own, decision 223). A resit of a resit has the weight of the first test of the chain.
pub fn se_average(history: &[HistoryEntry], exams: &[Exam]) -> Option<f64> {
    let best = best_of_history(history, exams);
    weighted(
        best.iter()
            .filter(|b| b.head.is_pta())
            .filter_map(|b| Some((b.head.weight_se(), b.grade?))),
    )
}

/// The mean of students' averages as shown under `fmt` (decisions 21, 92): the jaarlaag average,
/// and the group overview's footer. Not rounded: the caller shows it through `round1`.
pub fn mean_of_averages(averages: &[f64], fmt: AverageFormat) -> Option<f64> {
    let shown: Vec<f64> = averages.iter().map(|a| shown_average(*a, fmt)).collect();
    mean(&shown)
}

/// Mean, SD and % onvoldoende of students' averages as shown under `fmt` (decisions 21, 92): the
/// group card. A student fails when the shown value is below 5,5 (afronden 2: 5,45 fails).
pub fn stats_of_averages(averages: &[f64], fmt: AverageFormat) -> Option<Stats> {
    let shown: Vec<f64> = averages.iter().map(|a| shown_average(*a, fmt)).collect();
    let fails = shown.iter().filter(|s| is_fail_shown(**s)).count();
    Some(Stats {
        fails: round0(100.0 * fails as f64 / shown.len().max(1) as f64),
        ..stats(&shown)?
    })
}

/// The distribution of students' averages as shown under `fmt` (step 46, user 2026-12-03): the
/// bins of `histogram(_, 1)` (whole grades, 0,5 to either side), but a value is placed by its
/// shown value in hundredths, so a bar never disagrees with `stats_of_averages`' % onvoldoende
/// (afkappen 2: 5,47 sits in the "5" bin, left of the pass line). At 0 or 1 decimals this is
/// `histogram` of the shown values.
pub fn histogram_of_averages(averages: &[f64], fmt: AverageFormat) -> Histogram {
    let mut out = histogram(&[], BinStep::Whole);
    let count = out.bins.len() as i64;
    for a in averages {
        let hundredths = (shown_average(*a, fmt) * 100.0).round() as i64;
        let index = (hundredths - 50).div_euclid(100).clamp(0, count - 1);
        out.bins[index as usize] += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;
    use crate::grade::tests::exam_of;
    use crate::round::round1;

    fn exam(id: &str, extra: Value) -> Exam {
        let mut v = json!({"id": id, "n_term": 1, "questions": [{"id": "q1", "max_points": 10, "rtti": "R"}]});
        v.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        exam_of(v)
    }

    fn record(grades: &[(&str, f64)]) -> ScoreRecord {
        let overrides: serde_json::Map<String, Value> = grades
            .iter()
            .map(|(id, g)| ((*id).to_owned(), json!({"cijfer": g})))
            .collect();
        serde_json::from_value(json!({"overrides": overrides})).unwrap()
    }

    fn approved_exams() -> Vec<Exam> {
        vec![
            exam("t1", json!({"weging": 1})),
            exam("t2", json!({"weging": 2})),
            exam("t3", json!({"weging": 1})),
            exam("d", json!({"weging": 0, "diagnostic": true})),
        ]
    }

    #[test]
    fn the_approved_year_average() {
        // 6,0 (w1), 8,0 (w2), toets 3 without grade, diagnostic 3,0 (w0): 22/3 = 7,33.
        let rec = record(&[("t1", 6.0), ("t2", 8.0), ("d", 3.0)]);
        assert_eq!(round1(year_average(&approved_exams(), &rec).unwrap()), 7.3);
    }

    /// A PO of 10 normal points (weging 2) with its rubric attached, as the callers do.
    fn po(id: &str, extra: Value) -> Exam {
        let mut v = json!({
            "id": id, "kind": "po", "weging": 2, "questions": [],
            "rubric": {"categories": [{"id": "c1", "max": 10, "soort": "normaal"}]},
        });
        v.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        exam_of(v)
    }

    #[test]
    fn a_po_grade_counts_in_the_year_average_with_its_weging() {
        // Step 22 (decision 16): toets 6,0 (w1) and PO 8/10 -> 8,0 (w2): 22/3 = 7,33.
        let exams = vec![exam("t1", json!({"weging": 1})), po("p", json!({}))];
        let rec: ScoreRecord = serde_json::from_value(json!({
            "overrides": {"t1": {"cijfer": 6}},
            "scores": {"p": {"c1": 8}},
        }))
        .unwrap();
        assert_eq!(round1(year_average(&exams, &rec).unwrap()), 7.3);
    }

    #[test]
    fn a_po_resit_replaces_the_grade_when_better() {
        // PO herkansing (decision 22): same rubric, best attempt counts with the original's weight.
        let exams = vec![
            exam("t1", json!({"weging": 1})),
            po("p", json!({})),
            po("p-h", json!({"parent_id": "p", "attempt": 2, "weging": 9})),
        ];
        let rec: ScoreRecord = serde_json::from_value(json!({
            "overrides": {"t1": {"cijfer": 6}},
            "scores": {"p": {"c1": 4}, "p-h": {"c1": 9}},
        }))
        .unwrap();
        // 6,0 (w1) and 9,0 (w2): 24/3 = 8,0.
        assert_eq!(round1(year_average(&exams, &rec).unwrap()), 8.0);
    }

    #[test]
    fn a_po_without_its_rubric_has_no_grade_and_falls_out() {
        let exams = vec![
            exam("t1", json!({"weging": 1})),
            po("p", json!({"rubric": null})),
        ];
        let rec: ScoreRecord = serde_json::from_value(json!({
            "overrides": {"t1": {"cijfer": 6}},
            "scores": {"p": {"c1": 8}},
        }))
        .unwrap();
        assert_eq!(round1(year_average(&exams, &rec).unwrap()), 6.0);
    }

    #[test]
    fn a_better_resit_replaces_the_grade_with_the_originals_weight() {
        let mut exams = approved_exams();
        exams.push(exam(
            "t1-h",
            json!({"parent_id": "t1", "attempt": 2, "weging": 5}),
        ));
        let rec = record(&[("t1", 6.0), ("t2", 8.0), ("t1-h", 6.8)]);
        // (1 x 6,8 + 2 x 8,0) / 3 = 7,6: weight 1 of the original, not 5 of the resit.
        assert_eq!(round1(year_average(&exams, &rec).unwrap()), 7.6);
    }

    #[test]
    fn nothing_graded_gives_no_average() {
        assert_eq!(year_average(&approved_exams(), &record(&[])), None);
        assert_eq!(
            year_average(&approved_exams(), &record(&[("d", 3.0)])),
            None
        );
    }

    #[test]
    fn a_missing_weging_is_one() {
        let exams = vec![exam("a", json!({})), exam("b", json!({"weging": 3}))];
        let rec = record(&[("a", 4.0), ("b", 8.0)]);
        assert_eq!(year_average(&exams, &rec), Some(7.0));
    }

    #[test]
    fn an_orphan_resit_counts_with_its_own_weging() {
        let exams = vec![
            exam("a", json!({"weging": 1})),
            exam("h", json!({"parent_id": "gone", "weging": 3})),
        ];
        let rec = record(&[("a", 4.0), ("h", 8.0)]);
        assert_eq!(year_average(&exams, &rec), Some(7.0));
    }

    #[test]
    fn a_bad_weging_follows_decision_22() {
        let negative = vec![
            exam("a", json!({"weging": 1})),
            exam("b", json!({"weging": -1})),
        ];
        let rec = record(&[("a", 6.0), ("b", 8.0)]);
        assert_eq!(year_average(&negative, &rec), Some(6.0));
        let text = vec![
            exam("a", json!({"weging": 1})),
            exam("b", json!({"weging": "x"})),
        ];
        assert_eq!(year_average(&text, &rec), Some(7.0));
    }

    #[test]
    fn averages_of_averages_use_the_numbers_shown() {
        // Decision 21: 6,44 6,44 6,54 show as 6,4 6,4 6,5; mean 6,43 shows 6,4 (exact would be 6,5).
        let d = AverageFormat::default();
        let averages = [6.44, 6.44, 6.54];
        assert_eq!(round1(mean_of_averages(&averages, d).unwrap()), 6.4);
        assert_eq!(round1(stats_of_averages(&averages, d).unwrap().mean), 6.4);
        assert_eq!(stats_of_averages(&[5.45, 5.44], d).unwrap().fails, 50.0);
        assert_eq!(mean_of_averages(&[], d), None);
        assert_eq!(stats_of_averages(&[], d), None);
    }

    #[test]
    fn group_numbers_follow_the_shown_values() {
        use crate::round::Method;
        // Decision 92: afkappen 0 shows 5,9 as 5, a fail; afronden 2 shows 5,45, also a fail.
        let k0 = AverageFormat::new(Method::Afkappen, 0).unwrap();
        let a2 = AverageFormat::new(Method::Afronden, 2).unwrap();
        let s = stats_of_averages(&[5.9, 7.2], k0).unwrap();
        assert_eq!((s.mean, s.fails), (6.0, 50.0));
        let s = stats_of_averages(&[5.45, 7.0], a2).unwrap();
        assert_eq!(s.fails, 50.0);
        let s = stats_of_averages(&[5.45, 7.0], AverageFormat::default()).unwrap();
        assert_eq!(s.fails, 0.0);
    }

    fn entry(exam: Exam, grade: f64) -> HistoryEntry {
        HistoryEntry {
            exam,
            question_scores: Default::default(),
            r#override: serde_json::from_value(json!({"cijfer": grade})).unwrap(),
            po: None,
            niveau: None,
        }
    }

    #[test]
    fn the_approved_se_average() {
        // Year 4 PTA 6,0 (w1), year 5 PTA 7,0 (w3), a toets 9,0 does not count: 6,75 shows 6,8.
        let pta1 = exam(
            "p1",
            json!({"type": "pta", "weging_se": 1, "academic_year": "2024-2025"}),
        );
        let pta2 = exam(
            "p2",
            json!({"type": "pta", "weging_se": 3, "academic_year": "2025-2026"}),
        );
        let toets = exam(
            "t",
            json!({"type": "regular", "academic_year": "2025-2026"}),
        );
        let history = vec![entry(pta1, 6.0), entry(pta2, 7.0), entry(toets, 9.0)];
        let avg = se_average(&history, &[]).unwrap();
        assert_eq!(avg, 6.75);
        assert_eq!(round1(avg), 6.8);
    }

    #[test]
    fn se_weight_comes_from_the_original_and_zero_falls_out() {
        let original = exam("p", json!({"type": "pta", "weging_se": 1}));
        let resit = exam(
            "p-h",
            json!({"type": "pta", "weging_se": 9, "parent_id": "p", "attempt": 2}),
        );
        let other = exam("q", json!({"type": "pta", "weging_se": 1}));
        let none = exam("z", json!({"type": "pta", "weging_se": 0}));
        let exams = vec![original.clone(), resit.clone(), other.clone(), none.clone()];
        let history = vec![
            entry(original, 4.0),
            entry(resit, 8.0),
            entry(other, 6.0),
            entry(none, 1.0),
        ];
        // Resit 8,0 with the original's weight 1, plus 6,0: 7,0; with weight 9 it would be 7,8.
        assert_eq!(se_average(&history, &exams), Some(7.0));
    }

    #[test]
    fn se_weight_never_comes_from_another_year() {
        // Review 1.0 Q3 (m39, decision 223): an orphan resit 8,0 (own weging SE 1); its parent id
        // exists only in another year, with weging SE 3. Next to 6,0 (w1): 7,0, not 7,5.
        let pta = |id: &str, year: &str, se: u32, parent: Option<&str>| {
            exam(
                id,
                json!({"type": "pta", "weging_se": se, "academic_year": year, "parent_id": parent}),
            )
        };
        let other_year = pta("p", "2024-2025", 3, None);
        let orphan = pta("p-h", "2025-2026", 1, Some("p"));
        let normal = pta("q", "2025-2026", 1, None);
        let exams = vec![other_year, orphan.clone(), normal.clone()];
        let history = vec![entry(orphan, 8.0), entry(normal, 6.0)];
        assert_eq!(se_average(&history, &exams), Some(7.0));
    }

    #[test]
    fn a_diagnostic_test_never_counts_also_with_a_weging() {
        // Review 1.0 Q2 (m36, decision 222): 6,0 (w1) and a diagnostic 3,0 (w1): 6,0, not 4,5.
        let d = json!({"weging": 1, "weging_se": 1, "type": "pta", "diagnostic": true});
        let exams = vec![
            exam("a", json!({"weging": 1, "type": "pta"})),
            exam("d", d.clone()),
        ];
        let rec = record(&[("a", 6.0), ("d", 3.0)]);
        assert_eq!(year_average(&exams, &rec), Some(6.0));
        let history = vec![entry(exams[0].clone(), 6.0), entry(exams[1].clone(), 3.0)];
        assert_eq!(se_average(&history, &exams), Some(6.0));
        // Its resits neither: the original decides, as for the weging (decision 9).
        let mut resit = exam("d-h", d);
        resit.parent_id = Some("d".into());
        let exams = [exams, vec![resit]].concat();
        let rec = record(&[("a", 6.0), ("d", 3.0), ("d-h", 9.0)]);
        assert_eq!(year_average(&exams, &rec), Some(6.0));
        assert_eq!(year_average(&exams[1..], &rec), None);
    }

    #[test]
    fn an_override_outside_1_to_10_still_counts() {
        // Review 1.0 Q2 (decision 222): a stored 65 next to 6,0 gives 35,5; Gegevenscontrole warns.
        let exams = vec![
            exam("a", json!({"weging": 1})),
            exam("b", json!({"weging": 1})),
        ];
        assert_eq!(
            year_average(&exams, &record(&[("a", 6.0), ("b", 65.0)])),
            Some(35.5)
        );
    }

    /// Review 1.0 Q3 (m37, decision 223): B is a resit of A, C a resit of B.
    fn chain() -> (Vec<Exam>, ScoreRecord, Vec<HistoryEntry>) {
        let pta = |id: &str, parent: Option<&str>, attempt: u32, w: u32| {
            exam(
                id,
                json!({"type": "pta", "weging": w, "weging_se": w, "parent_id": parent,
                       "attempt": attempt, "academic_year": "2025-2026"}),
            )
        };
        let exams = vec![
            pta("a", None, 1, 1),
            pta("b", Some("a"), 2, 4),
            pta("c", Some("b"), 3, 5),
            pta("d", None, 1, 1),
        ];
        let grades = [("a", 6.0), ("b", 5.0), ("c", 7.0), ("d", 8.0)];
        let history = exams
            .iter()
            .zip(grades)
            .map(|(e, (_, g))| entry(e.clone(), g))
            .collect();
        (exams, record(&grades), history)
    }

    #[test]
    fn a_resit_of_a_resit_counts_for_the_original() {
        let (exams, rec, history) = chain();
        // (7,0 + 8,0) / 2 = 7,5 with A's weight; before: (6,0 + 8,0) / 2 = 7,0, C left out.
        assert_eq!(year_average(&exams, &rec), Some(7.5));
        // The SE the same; before, C was a test of its own with B's weight.
        assert_eq!(se_average(&history, &exams), Some(7.5));
        // Also when the student has nothing for B: the chain is in the exams.
        let without_b = [history[0].clone(), history[2].clone(), history[3].clone()];
        assert_eq!(se_average(&without_b, &exams), Some(7.5));
    }

    #[test]
    fn a_chain_without_its_original_has_the_weight_of_its_oldest_test() {
        // b is a resit of a test that is gone (w2), c a resit of b (w1), d its own test (w1):
        // (2 x 7,0 + 8,0) / 3 in both averages, as b's weight already was c's in the SE.
        let (mut exams, rec, history) = chain();
        exams.remove(0);
        exams[0].weging = Some(2.0);
        exams[0].weging_se = Some(2.0);
        assert_eq!(year_average(&exams, &rec), Some(22.0 / 3.0));
        assert_eq!(se_average(&history[1..], &exams), Some(22.0 / 3.0));
    }

    #[test]
    fn a_test_that_names_itself_as_its_original_counts_as_an_original() {
        let exams = vec![
            exam("a", json!({"weging": 3, "parent_id": "a", "type": "pta"})),
            exam(
                "a-h",
                json!({"weging": 9, "parent_id": "a", "attempt": 2, "type": "pta"}),
            ),
            exam("b", json!({"weging": 1, "type": "pta"})),
        ];
        // (3 x 8,0 + 4,0) / 4 = 7,0; before, the year average was 4,0 (both left out).
        let rec = record(&[("a", 6.0), ("a-h", 8.0), ("b", 4.0)]);
        assert_eq!(year_average(&exams, &rec), Some(7.0));
        let history: Vec<_> = [(0, 6.0), (1, 8.0), (2, 4.0)]
            .map(|(i, g): (usize, f64)| entry(exams[i].clone(), g))
            .into();
        assert_eq!(se_average(&history, &exams), Some(7.0));
    }

    #[test]
    fn resits_in_a_loop_end_and_count_as_before() {
        // A is a resit of B and B of A: no original. Not decided (the decisions name no weight),
        // so the numbers stay as they were: out of the year average; in the SE two tests, each
        // with the other's weight: (2 x 6,0 + 1 x 8,0 + 1 x 4,0) / 4 = 6,0.
        let exams = vec![
            exam("a", json!({"weging": 1, "parent_id": "b", "type": "pta"})),
            exam("b", json!({"weging": 2, "parent_id": "a", "type": "pta"})),
            exam("c", json!({"weging": 1, "type": "pta"})),
        ];
        let rec = record(&[("a", 6.0), ("b", 8.0), ("c", 4.0)]);
        assert_eq!(year_average(&exams, &rec), Some(4.0));
        let history: Vec<_> = [(0, 6.0), (1, 8.0), (2, 4.0)]
            .map(|(i, g): (usize, f64)| entry(exams[i].clone(), g))
            .into();
        assert_eq!(se_average(&history, &exams), Some(6.0));
    }

    /// The SE average as it was written before review 1.0 m40 (a scan of `exams` per attempt).
    fn slow_se_average(history: &[HistoryEntry], exams: &[Exam]) -> Option<f64> {
        use crate::attempts::resolve_best_attempts;
        weighted(
            resolve_best_attempts(history, exams)
                .into_iter()
                .filter_map(|i| {
                    let entry = &history[i];
                    let original = entry
                        .exam
                        .parent_id
                        .as_deref()
                        .and_then(|parent| {
                            let year = &entry.exam.academic_year;
                            exams
                                .iter()
                                .find(|e| e.id == parent && &e.academic_year == year)
                        })
                        .unwrap_or(&entry.exam);
                    original
                        .is_pta()
                        .then(|| entry.grade().map(|g| (original.weight_se(), g)))
                        .flatten()
                }),
        )
    }

    #[test]
    fn the_grouped_rewrite_gives_the_same_se_average() {
        let mut graded = 0;
        for history in crate::attempts::tests::histories() {
            let exams: Vec<Exam> = history.iter().map(|e| e.exam.clone()).collect();
            let got = se_average(&history, &exams);
            assert_eq!(got, slow_se_average(&history, &exams));
            graded += usize::from(got.is_some());
        }
        assert!(graded > 200, "{graded} histories with an SE average");
    }

    fn fmt(method: crate::round::Method, decimals: u8) -> AverageFormat {
        AverageFormat::new(method, decimals).unwrap()
    }

    #[test]
    fn histogram_of_averages_agrees_with_the_fails() {
        use crate::round::Method::{Afkappen, Afronden};
        // The worked example the user chose (option B): afkappen 2.
        let raws = [5.478, 5.5, 6.449, 7.96];
        let k2 = fmt(Afkappen, 2);
        let h = histogram_of_averages(&raws, k2);
        assert_eq!(h.bins, vec![0, 0, 0, 0, 1, 2, 0, 1, 0, 0]);
        assert_eq!(h.bins[..h.pass_bin].iter().sum::<usize>(), 1);
        assert_eq!(stats_of_averages(&raws, k2).unwrap().fails, 25.0);
        // The tenths-based histogram would put 5,47 in the "6" bin.
        let shown: Vec<f64> = raws.iter().map(|r| shown_average(*r, k2)).collect();
        assert_eq!(histogram(&shown, BinStep::Whole).bins[4], 0);
        // At 0 or 1 decimals it is the histogram of the shown values.
        for f in [
            fmt(Afronden, 1),
            fmt(Afkappen, 0),
            fmt(Afronden, 0),
            fmt(Afkappen, 1),
        ] {
            let raws = [0.2, 1.04, 4.449, 5.45, 5.95, 6.5, 7.49, 9.96, 10.0];
            let shown: Vec<f64> = raws.iter().map(|r| shown_average(*r, f)).collect();
            assert_eq!(
                histogram_of_averages(&raws, f),
                histogram(&shown, BinStep::Whole)
            );
        }
        // Edges: 5,50 is in the pass bin, 10,0 in the last, nothing gives empty bins.
        let a2 = fmt(Afronden, 2);
        let h = histogram_of_averages(&[5.5, 10.0, 0.0, 1.49, 1.5], a2);
        assert_eq!(h.bins, vec![2, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
        assert_eq!(h.pass_bin, 5);
        assert_eq!(histogram_of_averages(&[], a2).bins, vec![0; 10]);
    }
}

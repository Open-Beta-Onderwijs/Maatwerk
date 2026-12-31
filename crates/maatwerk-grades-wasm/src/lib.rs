// SPDX-License-Identifier: AGPL-3.0-or-later

//! The grade rules for the UI (ADR-0011). `dispatch` maps a function name and JSON arguments to
//! `maatwerk-grades`; it holds no rules of its own. Only `abi.rs` is wasm-specific, so everything
//! else is tested natively.

#![deny(unsafe_code)]

#[cfg(target_arch = "wasm32")]
#[allow(unsafe_code, reason = "the memory interface of the wasm module")]
mod abi;

use maatwerk_grades as g;
use maatwerk_grades::rtti::Attempt;
use maatwerk_grades::topics::{
    Links, RapportStudent, RapportTopic, Telling, TopicAttempt, TopicResults,
};
use maatwerk_grades::{
    Exam, Group, HistoryEntry, Override, PoGrading, PoLine, Question, ScoreRecord,
};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::BTreeMap;

use serde_json::Value;
use serde_json::value::RawValue;

/// One attempt in a statistic, as the UI sends it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttemptArg {
    exam: Exam,
    #[serde(default)]
    question_scores: g::model::QuestionScores,
    #[serde(default)]
    grade: Option<f64>,
}

/// A history entry of `seAverageMany`: the exam as an index into the call's exam table, so each
/// exam crosses the boundary once however many students took it (M1.1h, decision 40).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IndexedEntry {
    exam: usize,
    #[serde(default)]
    question_scores: g::model::QuestionScores,
    #[serde(default)]
    r#override: Option<Override>,
    #[serde(default)]
    po: Option<PoGrading>,
    #[serde(default)]
    niveau: Option<g::Niveau>,
}

/// A student of `topicResults` and `rapportTopics`: the scores and the index of the links that count for them.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TopicArg {
    #[serde(default)]
    question_scores: g::model::QuestionScores,
    links: usize,
}

fn links_at(table: &[Links], i: usize) -> Result<&Links, String> {
    table.get(i).ok_or_else(|| format!("no links {i}"))
}

/// (exam, sets of links, students, groups as indexes of students, the sectie's choice).
type TopicArgs = (
    Exam,
    Vec<Links>,
    Vec<TopicArg>,
    Vec<Vec<usize>>,
    Option<Telling>,
);

/// The reply of `topicResults`: per student, per group, and the number of questions per key.
#[derive(Serialize)]
struct TopicsReply {
    students: Vec<TopicResults>,
    groups: Vec<TopicResults>,
    questions: BTreeMap<String, u32>,
}

/// `topicResults`: an exam for all its students at once, each with one of the `links`; `groups`
/// hold indexes of students.
fn topics(
    exam: &Exam,
    links: &[Links],
    students: &[TopicArg],
    groups: &[Vec<usize>],
    telling: Telling,
) -> Result<TopicsReply, String> {
    let attempts = students
        .iter()
        .map(|s| {
            Ok(TopicAttempt {
                exam,
                scores: &s.question_scores,
                links: links_at(links, s.links)?,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    let pooled = |group: &Vec<usize>| {
        let of = group
            .iter()
            .map(|&i| attempts.get(i).copied().ok_or(format!("no student {i}")))
            .collect::<Result<Vec<_>, String>>()?;
        Ok(g::topics::pooled_topics(&of, telling))
    };
    Ok(TopicsReply {
        students: attempts
            .iter()
            .map(|a| g::topics::topic_results(a.exam, a.scores, a.links, telling))
            .collect(),
        groups: groups.iter().map(pooled).collect::<Result<_, String>>()?,
        questions: g::topics::topic_questions(exam, &links.iter().collect::<Vec<_>>()),
    })
}

/// A toets of `pooledTopics`, with its own exam and links.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PooledArg {
    exam: Exam,
    #[serde(default)]
    question_scores: g::model::QuestionScores,
    #[serde(default)]
    links: Links,
}

/// The reply of `pooledTopics`: the attempts together, and each by itself.
#[derive(Serialize)]
struct PooledReply {
    pooled: TopicResults,
    attempts: Vec<PooledPart>,
}
#[derive(Serialize)]
struct PooledPart {
    results: TopicResults,
    questions: BTreeMap<String, u32>,
}

/// `pooledTopics`: the attempts of one student that count, each with its own exam and links.
fn pooled(list: &[PooledArg], telling: Telling) -> PooledReply {
    let attempts: Vec<_> = list
        .iter()
        .map(|a| TopicAttempt {
            exam: &a.exam,
            scores: &a.question_scores,
            links: &a.links,
        })
        .collect();
    PooledReply {
        pooled: g::topics::pooled_topics(&attempts, telling),
        attempts: attempts
            .iter()
            .map(|a| PooledPart {
                results: g::topics::topic_results(a.exam, a.scores, a.links, telling),
                questions: g::topics::topic_questions(a.exam, &[a.links]),
            })
            .collect(),
    }
}

/// (exam, sets of links, students, scores of the class, the sectie's choice).
type RapportTopicArgs = (
    Exam,
    Vec<Links>,
    Vec<TopicArg>,
    Vec<g::model::QuestionScores>,
    Option<Telling>,
);

/// `rapportTopics`: every student of the rapport at once, each with one of the `links`.
fn rapport_topics(
    (exam, links, students, all, telling): &RapportTopicArgs,
) -> Result<Vec<BTreeMap<String, RapportTopic>>, String> {
    let students = students
        .iter()
        .map(|s| {
            Ok(RapportStudent {
                scores: &s.question_scores,
                links: links_at(links, s.links)?,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(g::topics::rapport_topics(
        exam,
        &students,
        &all.iter().collect::<Vec<_>>(),
        telling.unwrap_or_default(),
    ))
}

fn exam_at(table: &[Exam], i: usize) -> Result<&Exam, String> {
    table
        .get(i)
        .ok_or_else(|| format!("exam index {i} outside the table of {}", table.len()))
}

fn attempts(args: &[AttemptArg]) -> Vec<Attempt<'_>> {
    args.iter()
        .map(|a| Attempt {
            exam: &a.exam,
            scores: &a.question_scores,
            grade: a.grade,
        })
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BestArg {
    exam_id: String,
    grade: f64,
}

/// The attempt that counts, as the UI reads it: its id and grade.
fn best_arg(rec: &ScoreRecord, exams: &[&Exam], niveau: Option<g::Niveau>) -> Option<BestArg> {
    g::best_attempt_at(rec, exams, niveau).map(|b| BestArg {
        exam_id: b.exam.id.clone(),
        grade: b.grade,
    })
}

/// The level per student of a batch form, an optional argument: which of two marks counts.
type Niveaus = Option<Vec<Option<g::Niveau>>>;

fn niveau_at(niveaus: &Niveaus, i: usize) -> Option<g::Niveau> {
    niveaus.as_ref()?.get(i).copied().flatten()
}

/// A student of `niveausMany`.
#[derive(Deserialize)]
struct NiveauArg {
    id: String,
    /// The student's own, for one without a class.
    #[serde(default)]
    schoolsoort: Vec<String>,
}

/// The reply of `niveausMany`, per student.
#[derive(Serialize)]
struct NiveausReply {
    /// The levels of the averages over the exams.
    gemiddelden: Vec<g::Niveau>,
    /// Per exam the levels of the marks of the student; empty for an exam with one mark.
    cijfers: Vec<Vec<g::Niveau>>,
}

fn niveaus_of(s: &NiveauArg, groups: &[Group], exams: &[Exam]) -> NiveausReply {
    let own = g::student_niveaus(&s.id, &s.schoolsoort, groups);
    NiveausReply {
        gemiddelden: g::average_niveaus(&own, exams),
        cijfers: exams.iter().map(|e| g::exam_niveaus(&own, e)).collect(),
    }
}

/// A test with its resits, as the UI reads it: ids.
#[derive(Serialize)]
struct FamilyReply<'a> {
    head: &'a str,
    /// The head first.
    attempts: Vec<&'a str>,
    /// The original is gone: the head is a resit.
    orphan: bool,
}

fn family_reply<'a>(family: &g::Family<'a>) -> FamilyReply<'a> {
    FamilyReply {
        head: &family.head.id,
        attempts: family.attempts.iter().map(|e| e.id.as_str()).collect(),
        orphan: family.head.parent().is_some(),
    }
}

/// Decodes the JSON argument list (text) straight into a tuple: one pass, no `Value` tree in
/// between (step 38, backlog "Grade cache" smaller wins).
fn parse<T: DeserializeOwned>(args: impl AsRef<str>) -> Result<T, String> {
    serde_json::from_str(args.as_ref()).map_err(|e| format!("bad arguments: {e}"))
}

/// Pads an argument list with `null` up to `n`, for trailing optional arguments. A full list is
/// passed on as it is; a short one is scanned into raw elements (no tree) and joined again.
fn pad(args: &str, n: usize) -> Cow<'_, str> {
    match serde_json::from_str::<Vec<&RawValue>>(args) {
        Ok(items) if items.len() < n => {
            let mut parts: Vec<&str> = items.iter().map(|v| v.get()).collect();
            parts.resize(n, "null");
            Cow::Owned(format!("[{}]", parts.join(",")))
        }
        _ => Cow::Borrowed(args),
    }
}

/// The reply value as JSON text.
fn json<T: Serialize>(value: T) -> Result<String, String> {
    serde_json::to_string(&value).map_err(|e| e.to_string())
}

/// Calls the rule `name` with the JSON array `args` (text); the reply value as JSON text.
pub fn dispatch(name: &str, args: &str) -> Result<String, String> {
    match name {
        "calcGrade" => {
            // The norm: an n-term, or an object as `norm` of a toets with one mark.
            let (s, l, norm): (f64, f64, Value) = parse(args)?;
            let norm = g::Norm::of(&norm).ok_or("not a norm")?;
            json(g::calc_grade(s, l, norm))
        }
        // Both are empty for a norm that nothing can be calculated with, as while it is typed.
        "normInfo" => {
            let (norm, max): (Value, f64) = parse(args)?;
            json(g::Norm::of(&norm).and_then(|norm| g::norm_info(norm, max)))
        }
        "normGraph" => {
            let (norm, max): (Value, f64) = parse(args)?;
            json(g::Norm::of(&norm).map_or_else(Vec::new, |norm| g::norm_graph(norm, max)))
        }
        "calcResults" => {
            // The 4th argument, a PO's `po[examId]`, is optional.
            let (exam, scores, over, po): (Exam, Option<_>, Option<Override>, Option<PoGrading>) =
                parse(pad(args, 4))?;
            json(g::calc_results_with(
                &exam,
                &scores.unwrap_or_default(),
                over.as_ref(),
                po.as_ref(),
            ))
        }
        "examResults" => {
            let (rec, exam): (Option<ScoreRecord>, Exam) = parse(args)?;
            json(g::exam_results(&rec.unwrap_or_default(), &exam))
        }
        "bestAttempt" => {
            // The level, which of two marks counts, is optional; so in every rule below.
            let (rec, exams, niveau): (Option<ScoreRecord>, Vec<Exam>, _) = parse(pad(args, 3))?;
            let refs: Vec<&Exam> = exams.iter().collect();
            json(best_arg(&rec.unwrap_or_default(), &refs, niveau))
        }
        // The batch forms (perf hotfix 0.24.1): one call for many students, so the exams cross
        // the boundary once instead of once per student. Per record the same rule as above.
        "examResultsMany" => {
            let (recs, exams): (Vec<Option<ScoreRecord>>, Vec<Exam>) = parse(args)?;
            let out: Vec<Vec<_>> = recs
                .into_iter()
                .map(|rec| {
                    let rec = rec.unwrap_or_default();
                    exams.iter().map(|e| g::exam_results(&rec, e)).collect()
                })
                .collect();
            json(out)
        }
        "bestAttemptMany" => {
            let (recs, exams, niveaus): (Vec<Option<ScoreRecord>>, Vec<Exam>, Niveaus) =
                parse(pad(args, 3))?;
            let refs: Vec<&Exam> = exams.iter().collect();
            let out: Vec<_> = recs
                .into_iter()
                .enumerate()
                .map(|(i, rec)| best_arg(&rec.unwrap_or_default(), &refs, niveau_at(&niveaus, i)))
                .collect();
            json(out)
        }
        "resolveBestAttempts" => {
            // The 2nd argument, the exams of all years, is optional.
            let (history, exams): (Vec<HistoryEntry>, Option<Vec<Exam>>) = parse(pad(args, 2))?;
            let exams = exams.unwrap_or_default();
            json(g::resolve_best_attempts(&history, &exams))
        }
        "families" => {
            let (exams,): (Vec<Exam>,) = parse(args)?;
            let out: Vec<_> = g::families(&exams).iter().map(family_reply).collect();
            json(out)
        }
        "yearAverage" => {
            let (exams, rec, niveau): (Vec<Exam>, Option<ScoreRecord>, _) = parse(pad(args, 3))?;
            json(g::year_average_at(&exams, &rec.unwrap_or_default(), niveau))
        }
        "seAverage" => {
            let (history, exams): (Vec<HistoryEntry>, Vec<Exam>) = parse(args)?;
            json(g::se_average(&history, &exams))
        }
        // More batch forms (M1.1h, decision 40): the mock's vakNumbers for a whole vak. Per
        // student the same rule as the single form; the exams cross the boundary once.
        "yearAverageMany" => {
            let (exams, recs, niveaus): (Vec<Exam>, Vec<Option<ScoreRecord>>, Niveaus) =
                parse(pad(args, 3))?;
            let out: Vec<_> = recs
                .into_iter()
                .enumerate()
                .map(|(i, rec)| {
                    g::year_average_at(&exams, &rec.unwrap_or_default(), niveau_at(&niveaus, i))
                })
                .collect();
            json(out)
        }
        "trendMany" => {
            let (exams, recs, fmt, niveaus): (
                Vec<Exam>,
                Vec<Option<ScoreRecord>>,
                Option<g::AverageFormat>,
                Niveaus,
            ) = parse(pad(args, 4))?;
            let fmt = fmt.unwrap_or_default();
            let out: Vec<_> = recs
                .into_iter()
                .enumerate()
                .map(|(i, rec)| {
                    let niveau = niveau_at(&niveaus, i);
                    g::trend_at(&exams, &rec.unwrap_or_default(), fmt, niveau)
                })
                .collect();
            json(out)
        }
        "seAverageMany" => {
            // (exam table, per student the history with exam indexes, the exams as indexes).
            let (table, histories, exams): (Vec<Exam>, Vec<Vec<IndexedEntry>>, Vec<usize>) =
                parse(args)?;
            let exams = exams
                .into_iter()
                .map(|i| exam_at(&table, i).cloned())
                .collect::<Result<Vec<_>, _>>()?;
            let mut out = Vec::with_capacity(histories.len());
            for history in histories {
                let history = history
                    .into_iter()
                    .map(|h| {
                        Ok(HistoryEntry {
                            exam: exam_at(&table, h.exam)?.clone(),
                            question_scores: h.question_scores,
                            r#override: h.r#override,
                            po: h.po,
                            niveau: h.niveau,
                        })
                    })
                    .collect::<Result<Vec<_>, String>>()?;
                out.push(g::se_average(&history, &exams));
            }
            json(out)
        }
        "stats" => {
            let (grades,): (Vec<f64>,) = parse(args)?;
            json(g::stats(&grades))
        }
        // The format (`{methode, decimalen}`) is optional: missing is afronden 1.
        "statsOfAverages" => {
            let (values, fmt): (Vec<f64>, Option<g::AverageFormat>) = parse(pad(args, 2))?;
            json(g::stats_of_averages(&values, fmt.unwrap_or_default()))
        }
        "histogramOfAverages" => {
            let (values, fmt): (Vec<f64>, Option<g::AverageFormat>) = parse(pad(args, 2))?;
            json(g::histogram_of_averages(&values, fmt.unwrap_or_default()))
        }
        "isFailShown" => {
            let (x,): (f64,) = parse(args)?;
            json(g::is_fail_shown(x))
        }
        "pct" => {
            let (part, whole): (f64, f64) = parse(args)?;
            json(g::pct(part, whole))
        }
        "shownDifference" => {
            let (own, fmt, mean): (f64, Option<g::AverageFormat>, f64) = parse(args)?;
            json(g::shown_difference(own, fmt.unwrap_or_default(), mean))
        }
        "scorePoints" => {
            let (value, max): (Value, f64) = parse(pad(args, 2))?;
            json(g::score_points(&value, max))
        }
        "shownAverage" => {
            let (x, fmt): (f64, Option<g::AverageFormat>) = parse(pad(args, 2))?;
            json(g::shown_average(x, fmt.unwrap_or_default()))
        }
        "mean" => {
            let (values,): (Vec<f64>,) = parse(args)?;
            json(g::stats::mean(&values))
        }
        "histogram" => {
            let (grades, step): (Vec<f64>, g::BinStep) = parse(args)?;
            json(g::histogram(&grades, step))
        }
        "gradeGroup" => {
            let (grade,): (f64,) = parse(args)?;
            json(g::grade_group(grade))
        }
        "gradeGroupLabels" => json(g::stats::GRADE_GROUP_LABELS),
        "boxStats" => {
            let (values,): (Vec<f64>,) = parse(args)?;
            json(g::box_stats(&values))
        }
        "pooledRtti" => {
            let (history,): (Vec<HistoryEntry>,) = parse(args)?;
            json(g::rtti::pooled_rtti(&history))
        }
        "pooledNiveaus" => {
            let (history,): (Vec<HistoryEntry>,) = parse(args)?;
            json(g::rtti::pooled_niveaus(&history))
        }
        "niveausByGradeGroup" => {
            let (list,): (Vec<AttemptArg>,) = parse(args)?;
            json(g::rtti::niveaus_by_grade_group(&attempts(&list)))
        }
        "rttiByGradeGroup" => {
            let (list,): (Vec<AttemptArg>,) = parse(args)?;
            json(g::rtti::rtti_by_grade_group(&attempts(&list)))
        }
        "questionStats" => {
            let (list,): (Vec<AttemptArg>,) = parse(args)?;
            json(g::rtti::question_stats(&attempts(&list)))
        }
        "topicResults" => {
            let (exam, links, students, groups, telling): TopicArgs = parse(pad(args, 5))?;
            json(topics(
                &exam,
                &links,
                &students,
                &groups,
                telling.unwrap_or_default(),
            )?)
        }
        "pooledTopics" => {
            let (list, telling): (Vec<PooledArg>, Option<Telling>) = parse(pad(args, 2))?;
            json(pooled(&list, telling.unwrap_or_default()))
        }
        "rapportTopics" => {
            let args: RapportTopicArgs = parse(pad(args, 5))?;
            json(rapport_topics(&args)?)
        }
        "classQuestions" => {
            let (questions, all): (Vec<Question>, Vec<g::model::QuestionScores>) = parse(args)?;
            let refs: Vec<_> = all.iter().collect();
            json(g::rapport::class_questions(&questions, &refs))
        }
        "rapportTotals" => {
            let (exam, scores): (Exam, Option<_>) = parse(args)?;
            json(g::rapport::rapport_rtti(&exam, &scores.unwrap_or_default()))
        }
        "rapportNiveaus" => {
            let (exam, scores): (Exam, Option<_>) = parse(args)?;
            json(g::rapport::rapport_niveaus(
                &exam,
                &scores.unwrap_or_default(),
            ))
        }
        "rapportBins" => {
            let (grades,): (Vec<f64>,) = parse(args)?;
            json(g::rapport::rapport_bins(&grades))
        }
        "rapportBin" => {
            let (grade,): (f64,) = parse(args)?;
            json(g::rapport::rapport_bin(grade))
        }
        "adviceBracket" => {
            let (scored, max, limits): (f64, f64, Option<g::rapport::Grenzen>) = parse(args)?;
            json(g::rapport::advice_bracket(
                scored,
                max,
                limits.unwrap_or_default(),
            ))
        }
        "ranking" => {
            let (grade, grades): (f64, Vec<f64>) = parse(args)?;
            json(g::rapport::ranking(grade, &grades))
        }
        "niveausMany" => {
            let (students, groups, exams): (Vec<NiveauArg>, Vec<Group>, Vec<Exam>) = parse(args)?;
            let out: Vec<_> = students
                .iter()
                .map(|s| niveaus_of(s, &groups, &exams))
                .collect();
            json(out)
        }
        "schoolsoortNiveaus" => {
            let (schoolsoorten,): (Vec<String>,) = parse(args)?;
            json(g::schoolsoort_niveaus(&schoolsoorten))
        }
        "niveauSeenAs" => {
            let (niveaus, seen): (Vec<g::Niveau>, g::Niveau) = parse(args)?;
            json(g::niveau_seen_as(&niveaus, seen))
        }
        "studentGroup" => {
            let (student, exam, groups): (String, Exam, Vec<Group>) = parse(args)?;
            json(g::student_group(&student, &exam, &groups).map(|group| group.id.clone()))
        }
        "trend" => {
            // The r average's format is optional: missing is afronden 1.
            let (exams, rec, fmt, niveau): (
                Vec<Exam>,
                Option<ScoreRecord>,
                Option<g::AverageFormat>,
                _,
            ) = parse(pad(args, 4))?;
            json(g::trend_at(
                &exams,
                &rec.unwrap_or_default(),
                fmt.unwrap_or_default(),
                niveau,
            ))
        }
        "checkRubric" => {
            let (rubric,): (g::rubric::Rubric,) = parse(args)?;
            json(g::rubric::check_rubric(&rubric))
        }
        "rubricLockedChanges" => {
            let (before, after): (g::rubric::Rubric, g::rubric::Rubric) = parse(args)?;
            json(g::rubric::locked_changes(&before, &after))
        }
        "poLineValid" => {
            let (value,): (Value,) = parse(args)?;
            json(value.as_f64().is_some_and(g::rubric::line_valid))
        }
        "poLinesSum" => {
            let (lines,): (Option<Vec<Value>>,) = parse(args)?;
            let lines: Vec<PoLine> = lines
                .unwrap_or_default()
                .into_iter()
                .filter_map(|l| serde_json::from_value(l).ok())
                .collect();
            json(g::rubric::lines_sum(&lines))
        }
        "poWithLines" => {
            let (grade, lines): (f64, f64) = parse(args)?;
            json(g::rubric::with_lines(grade, lines))
        }
        other => Err(format!("unknown function {other}")),
    }
}

/// `dispatch` on text: `{"ok": value}` or `{"error": message}`. Never panics on bad input.
pub fn call(name: &str, args: &str) -> String {
    match dispatch(name, args) {
        Ok(value) => format!("{{\"ok\":{value}}}"),
        Err(message) => serde_json::json!({ "error": message }).to_string(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn exam() -> Value {
        json!({"id": "e", "n_term": 1, "_meta": {"rev": 1}, "questions": [
            {"id": "q1", "max_points": 10, "rtti": "R"},
            {"id": "q2", "max_points": 10, "rtti": "T1"}
        ]})
    }

    fn ok(reply: &str) -> Value {
        let v: Value = serde_json::from_str(reply).unwrap();
        assert!(v.get("error").is_none(), "{reply}");
        v["ok"].clone()
    }

    fn run(name: &str, args: Value) -> Value {
        ok(&call(name, &args.to_string()))
    }

    #[test]
    fn calc_results_takes_nulls_from_the_ui() {
        let v = run("calcResults", json!([exam(), {"q1": 8, "q2": "N"}, null]));
        assert_eq!(v["grade"], json!(4.6));
        assert_eq!(v["R"], json!(80.0));
        assert_eq!(v["T1"], json!(0.0));
        let v = run("calcResults", json!([exam(), null, {"cijfer": 7.5}]));
        assert_eq!(v["grade"], json!(7.5));
    }

    #[test]
    fn exam_results_is_null_without_anything() {
        assert_eq!(run("examResults", json!([null, exam()])), Value::Null);
        assert_eq!(
            run("examResults", json!([{"scores": null}, exam()])),
            Value::Null
        );
    }

    #[test]
    fn best_attempt_reports_the_id() {
        let mut resit = exam();
        resit["id"] = json!("h");
        let rec = json!({"overrides": {"e": {"cijfer": 5.0}, "h": {"cijfer": 6.0}}});
        let v = run("bestAttempt", json!([rec, [exam(), resit]]));
        assert_eq!(v, json!({"examId": "h", "grade": 6.0}));
    }

    /// The batch forms answer per record exactly as the single calls (perf hotfix 0.24.1).
    /// A PO with its rubric, as `forGrading` sends it (review 33b m5).
    fn po_exam(id: &str) -> Value {
        json!({"id": id, "kind": "po", "rubric": {"categories": [
            {"id": "c", "max": 50, "soort": "normaal"}
        ]}})
    }

    #[test]
    fn exam_results_many_equals_one_by_one() {
        let mut resit = exam();
        resit["id"] = json!("h");
        let exams = json!([exam(), resit, po_exam("p")]);
        let lines = json!({"groupLines": [{"label": "Te laat", "value": -0.5}], "ownLines": []});
        let records = json!([
            null,
            {"scores": null},
            {"scores": {"e": {"q1": 8, "q2": "N"}}},
            {"scores": {"e": {"gone": 5}}, "overrides": {"h": {"cijfer": 6.5}}},
            {"scores": {"e": {"q1": 2}, "h": {"q1": 9, "q4": 3}}},
            {"scores": {"p": {"c": 35}}, "po": {"p": lines}},
            {"po": {"p": lines}},
            {"scores": {"e": 5}, "overrides": {"e": 6.5}}
        ]);
        let many = run("examResultsMany", json!([records, exams]));
        for (i, rec) in records.as_array().unwrap().iter().enumerate() {
            for (j, ex) in exams.as_array().unwrap().iter().enumerate() {
                let one = run("examResults", json!([rec, ex]));
                assert_eq!(many[i][j], one, "record {i}, exam {j}");
            }
        }
    }

    #[test]
    fn best_attempt_many_equals_one_by_one() {
        let mut resit = exam();
        resit["id"] = json!("h");
        let mut po_resit = po_exam("p2");
        po_resit["parent_id"] = json!("p");
        for exams in [json!([exam(), resit]), json!([po_exam("p"), po_resit])] {
            let records = json!([
                null,
                {"overrides": {"e": {"cijfer": 5.0}, "h": {"cijfer": 6.0}}},
                {"scores": {"e": {"q1": 8}}},
                {"scores": {"e": {"q1": 8}, "h": {"q1": 8}}},
                {"scores": {"p": {"c": 20}, "p2": {"c": 40}}},
                {"scores": {"p": {"c": 45}}, "overrides": {"p2": {"cijfer": 4.0}}}
            ]);
            let many = run("bestAttemptMany", json!([records, exams]));
            for (i, rec) in records.as_array().unwrap().iter().enumerate() {
                let one = run("bestAttempt", json!([rec, exams]));
                assert_eq!(many[i], one, "record {i}");
            }
        }
    }

    #[test]
    fn average_and_trend_many_equal_one_by_one() {
        let mut second = exam();
        second["id"] = json!("f");
        second["weging"] = json!(2);
        let mut resit = exam();
        resit["id"] = json!("h");
        resit["parent_id"] = json!("e");
        let exams = json!([exam(), second, resit]);
        let records = json!([
            null,
            {"scores": {"e": {"q1": 8}}},
            {"scores": {"e": {"q1": 3}, "f": {"q1": 9}, "h": {"q1": 7}}},
            {"overrides": {"f": {"cijfer": 4.5}}}
        ]);
        let fmt = json!({"methode": "afkappen", "decimalen": 2});
        let years = run("yearAverageMany", json!([exams, records]));
        let trends = run("trendMany", json!([exams, records, fmt]));
        let trends_default = run("trendMany", json!([exams, records]));
        for (i, rec) in records.as_array().unwrap().iter().enumerate() {
            assert_eq!(
                years[i],
                run("yearAverage", json!([exams, rec])),
                "record {i}"
            );
            assert_eq!(
                trends[i],
                run("trend", json!([exams, rec, fmt])),
                "record {i}"
            );
            assert_eq!(
                trends_default[i],
                run("trend", json!([exams, rec])),
                "record {i}"
            );
        }
        let pta = |id: &str, parent: Option<&str>| {
            let mut e = exam();
            e["id"] = json!(id);
            e["type"] = json!("pta");
            e["academic_year"] = json!("2026-2027");
            if let Some(p) = parent {
                e["parent_id"] = json!(p);
            }
            e
        };
        let table = json!([pta("e", None), pta("h", Some("e")), pta("f", None)]);
        let indexed = json!([
            [],
            [{"exam": 0, "questionScores": {"q1": 8}}],
            [
                {"exam": 0, "questionScores": {"q1": 4}},
                {"exam": 1, "questionScores": {"q1": 9}},
                {"exam": 2, "questionScores": {"q1": 6, "q2": 3}, "override": {"cijfer": 7.5}}
            ]
        ]);
        let ses = run("seAverageMany", json!([table, indexed, [0, 1, 2]]));
        assert!(ses[2].is_number(), "the SE test must see a number: {ses}");
        for (i, h) in indexed.as_array().unwrap().iter().enumerate() {
            let full: Vec<Value> = h
                .as_array()
                .unwrap()
                .iter()
                .map(|e| {
                    let mut e = e.clone();
                    e["exam"] = table[e["exam"].as_u64().unwrap() as usize].clone();
                    e
                })
                .collect();
            assert_eq!(
                ses[i],
                run("seAverage", json!([full, table])),
                "history {i}"
            );
        }
        // An index outside the table is an error, not a panic.
        let bad = call(
            "seAverageMany",
            &json!([table, [[{"exam": 9}]], [0]]).to_string(),
        );
        assert!(bad.contains("exam index 9"), "{bad}");
    }

    /// Toets K of `M6.2-rules.md` with 26 of 40 punten: havo 6,9, vwo 6,1.
    #[test]
    fn the_level_chooses_the_mark() {
        let norm = json!({"methode": "cesuur", "apart": {
            "havo": {"percentage": 50, "cijfer": 5.5}, "vwo": {"percentage": 60, "cijfer": 5.5}
        }});
        let k = json!({"id": "k", "norm": norm, "questions": [{"id": "q", "max_points": 40}]});
        let rec = json!({"scores": {"k": {"q": 26}}});
        let marks = [
            (json!(null), 6.9),
            (json!("havo"), 6.9),
            (json!("vwo"), 6.1),
        ];
        for (niveau, want) in &marks {
            assert_eq!(
                run("bestAttempt", json!([rec, [k], niveau]))["grade"],
                *want
            );
            assert_eq!(run("yearAverage", json!([[k], rec, niveau])), *want);
            assert_eq!(run("trend", json!([[k], rec, null, niveau]))["last"], *want);
            let entry = json!({"exam": 0, "questionScores": {"q": 26}, "niveau": niveau});
            let pta =
                json!([{"id": "k", "type": "pta", "norm": k["norm"], "questions": k["questions"]}]);
            assert_eq!(
                run("seAverageMany", json!([pta, [[entry]], [0]])),
                json!([want])
            );
        }
        let levels: Vec<&Value> = marks.iter().map(|(niveau, _)| niveau).collect();
        let recs = [&rec, &rec, &rec];
        let all = json!([6.9, 6.9, 6.1]);
        assert_eq!(run("yearAverageMany", json!([[k], recs, levels])), all);
        let field = |v: Value, f: &str| -> Value {
            v.as_array().unwrap().iter().map(|x| x[f].clone()).collect()
        };
        let best = run("bestAttemptMany", json!([recs, [k], levels]));
        assert_eq!(field(best, "grade"), all);
        let trends = run("trendMany", json!([[k], recs, null, levels]));
        assert_eq!(field(trends, "last"), all);

        let groups = json!([{"schoolsoort": ["Havo", "Vwo"], "student_ids": ["a"]}]);
        let students = json!([{"id": "a"}, {"id": "b", "schoolsoort": ["Vwo"]}, {"id": "c"}]);
        assert_eq!(
            run("niveausMany", json!([students, groups, [k, exam()]])),
            json!([
                {"gemiddelden": ["havo", "vwo"], "cijfers": [["havo", "vwo"], []]},
                {"gemiddelden": ["vwo"], "cijfers": [["vwo"], []]},
                {"gemiddelden": ["havo", "vwo"], "cijfers": [["havo", "vwo"], []]},
            ])
        );
    }

    #[test]
    fn every_function_answers_without_panicking() {
        let history = json!([{"exam": exam(), "questionScores": {"q1": 8}}]);
        let attempt = json!([{"exam": exam(), "questionScores": {"q1": 8}, "grade": 5.0}]);
        let question = json!({"id": "q1", "max_points": 10, "rtti": "R"});
        for (name, args) in [
            ("calcGrade", json!([5, 10, 1])),
            ("normInfo", json!([{"methode": "goed", "punten": 4}, 0])),
            ("normInfo", json!([{"methode": "goed"}, 20])),
            ("normGraph", json!([null, 20])),
            ("examResultsMany", json!([[], [exam()]])),
            ("examResultsMany", json!([[null, {"scores": {"e": 5}}], []])),
            ("bestAttemptMany", json!([[], [exam()]])),
            (
                "bestAttemptMany",
                json!([[null, {"overrides": {"e": 6.5}}], [exam()]]),
            ),
            ("resolveBestAttempts", json!([history])),
            ("resolveBestAttempts", json!([history, [exam()]])),
            ("families", json!([[]])),
            ("yearAverage", json!([[exam()], null])),
            ("seAverage", json!([history, [exam()]])),
            ("yearAverageMany", json!([[exam()], [null]])),
            ("niveausMany", json!([[{"id": "1"}], [], [exam()]])),
            ("schoolsoortNiveaus", json!([["Havo", "Isk"]])),
            ("niveauSeenAs", json!([["havo"], "vwo"])),
            ("trendMany", json!([[exam()], [null]])),
            ("seAverageMany", json!([[exam()], [[{"exam": 0}]], [0]])),
            ("stats", json!([[5.0, 6.0]])),
            ("mean", json!([[5.0, 6.0]])),
            ("statsOfAverages", json!([[5.0, 6.0]])),
            (
                "statsOfAverages",
                json!([[5.0], {"methode": "afkappen", "decimalen": 0}]),
            ),
            ("histogramOfAverages", json!([[5.0, 6.0]])),
            ("shownAverage", json!([5.45])),
            ("isFailShown", json!([5.45])),
            ("pct", json!([1, 0])),
            ("shownDifference", json!([6.84, null, 6.75])),
            ("scorePoints", json!([null, 8])),
            ("scorePoints", json!([[1], 8])),
            ("histogram", json!([[5.0], 0.5])),
            ("histogram", json!([[5.0], 1])),
            ("gradeGroup", json!([5.0])),
            ("boxStats", json!([[5.0]])),
            ("pooledRtti", json!([history])),
            ("rttiByGradeGroup", json!([attempt])),
            ("pooledNiveaus", json!([history])),
            ("niveausByGradeGroup", json!([attempt])),
            ("questionStats", json!([attempt])),
            ("gradeGroupLabels", json!([])),
            ("topicResults", json!([exam(), [], [], []])),
            (
                "topicResults",
                json!([exam(), [{}], [{"links": 0}], [[0], []], "vol"]),
            ),
            ("pooledTopics", json!([[]])),
            (
                "pooledTopics",
                json!([[{"exam": exam()}, {"exam": exam(), "links": {}}], "vol"]),
            ),
            ("rapportTopics", json!([exam(), [], [], []])),
            (
                "rapportTopics",
                json!([exam(), [{}], [{"questionScores": {"q1": 8}, "links": 0}], [{}], "vol"]),
            ),
            ("adviceBracket", json!([5, 10, null])),
            ("adviceBracket", json!([5, 10, {"laag_midden": "x"}])),
            ("classQuestions", json!([[question], [{"q1": 8}]])),
            ("rapportTotals", json!([exam(), {"q1": 8}])),
            ("rapportNiveaus", json!([exam(), {"q1": 8}])),
            ("rapportBins", json!([[5.0]])),
            ("rapportBin", json!([5.0])),
            ("ranking", json!([5.0, [5.0]])),
            ("studentGroup", json!(["1", exam(), []])),
            ("trend", json!([[exam()], null])),
            (
                "trend",
                json!([[exam()], null, {"methode": "afkappen", "decimalen": 0}]),
            ),
            ("checkRubric", json!([{}])),
            (
                "checkRubric",
                json!([{"categories": [{"max": "x", "niveaus": null}]}]),
            ),
            (
                "rubricLockedChanges",
                json!([{}, {"categories": [{"id": "a"}]}]),
            ),
            ("poLineValid", json!(["x"])),
            ("poLinesSum", json!([null])),
            ("poLinesSum", json!([[5, {"value": "x"}]])),
            ("poWithLines", json!([5, -0.5])),
        ] {
            run(name, args);
        }
    }

    #[test]
    fn the_grade_group_labels_reach_the_ui() {
        assert_eq!(
            run("gradeGroupLabels", json!([])),
            json!(["<4", "4–5", "5–6", "6–7", "7–8", "≥8"])
        );
    }

    #[test]
    fn the_families_reach_the_ui_as_ids() {
        let exams = json!([
            {"id": "a"}, {"id": "b", "parent_id": "a", "attempt": 2},
            {"id": "c", "parent_id": "b", "attempt": 3}, {"id": "o", "parent_id": "gone"}
        ]);
        assert_eq!(
            run("families", json!([exams])),
            json!([
                {"head": "a", "attempts": ["a", "b", "c"], "orphan": false},
                {"head": "o", "attempts": ["o"], "orphan": true}
            ])
        );
    }

    /// Review 1.0 n1: 0 of 0 points is no level, not `hoog`.
    #[test]
    fn no_advice_level_without_points() {
        assert_eq!(run("adviceBracket", json!([0, 0, null])), Value::Null);
        assert_eq!(run("adviceBracket", json!([1, 0, null])), Value::Null);
        assert_eq!(run("adviceBracket", json!([0, 5, null])), json!("laag"));
        assert_eq!(run("adviceBracket", json!([5, 5, null])), json!("hoog"));
    }

    #[test]
    fn the_average_format_reaches_the_ui() {
        let k0 = json!({"methode": "afkappen", "decimalen": 0});
        assert_eq!(run("shownAverage", json!([5.9, k0.clone()])), json!(5.0));
        assert_eq!(run("shownAverage", json!([5.45])), json!(5.5));
        let s = run("statsOfAverages", json!([[5.9, 7.2], k0]));
        assert_eq!(
            (s["mean"].clone(), s["fails"].clone()),
            (json!(6.0), json!(50.0))
        );
        let k2 = json!({"methode": "afkappen", "decimalen": 2});
        let h = run("histogramOfAverages", json!([[5.478, 7.96], k2]));
        assert_eq!(h["bins"], json!([0, 0, 0, 0, 1, 0, 0, 1, 0, 0]));
        assert!(dispatch("shownAverage", r#"[5.0, {"decimalen": 3}]"#).is_err());
        // Decision 221: the trend compares with the shown average (Q1, 4,8 under afkappen 0).
        let exams = json!([{"id": "a", "volgnummer": 1}, {"id": "b", "volgnummer": 2}]);
        let rec = json!({"overrides": {"a": {"cijfer": 4.0}, "b": {"cijfer": 5.6}}});
        let k0 = json!({"methode": "afkappen", "decimalen": 0});
        assert_eq!(
            run("trend", json!([exams, rec, k0])),
            json!({"last": 5.6, "average": 4.0, "d": 1.6, "level": "strongUp"})
        );
        assert_eq!(
            run("trend", json!([exams, rec])),
            json!({"last": 5.6, "average": 4.8, "d": 0.8, "level": "slightUp"})
        );
    }

    #[test]
    fn po_lines_reach_the_ui() {
        // Decision 28 through the UI's calls.
        let po = json!({"id": "p", "kind": "po", "rubric": {"categories": [
            {"id": "c", "max": 50, "soort": "normaal"}
        ]}});
        let lines = json!({"groupLines": [{"label": "Te laat", "value": -0.5}], "ownLines": []});
        let v = run("calcResults", json!([po.clone(), {"c": 35}, null, lines]));
        assert_eq!(
            (v["rubricGrade"].clone(), v["grade"].clone()),
            (json!(7.0), json!(6.5))
        );
        let rec = json!({"scores": {"p": {"c": 35}}, "po": {"p": lines}});
        assert_eq!(run("examResults", json!([rec, po]))["grade"], json!(6.5));
        assert_eq!(run("poLineValid", json!([0.5])), json!(true));
        assert_eq!(run("poLineValid", json!([0.25])), json!(false));
        assert_eq!(
            run("poLinesSum", json!([[{"value": 0.1}, {"value": 0.2}]])),
            json!(0.3)
        );
        assert_eq!(run("poWithLines", json!([9.8, 0.5])), json!(10.0));
    }

    #[test]
    fn damaged_records_still_answer() {
        // Review M8: these read in the reference, so one value must not stop a screen.
        let rec = json!({"scores": {"e": 5}, "overrides": {"e": 6.5}});
        assert_eq!(run("examResults", json!([rec, exam()])), Value::Null);
        let no_id = json!({"id": "e", "questions": [{"max_points": 2, "rtti": "R"}]});
        assert_eq!(
            run("calcResults", json!([no_id, {}, null]))["normalMax"],
            json!(2.0)
        );
    }

    #[test]
    fn bad_input_is_an_error_not_a_panic() {
        let bad = |reply: String| {
            let v: Value = serde_json::from_str(&reply).unwrap();
            assert!(v["error"].is_string(), "{reply}");
        };
        bad(call("nope", "[]"));
        bad(call("calcGrade", "not json"));
        bad(call("calcGrade", "[1]"));
        for args in [
            json!([exam(), [], [{"links": 0}], []]),
            json!([exam(), [], [], [[0]]]),
            json!([exam(), [], [], [], "half"]),
        ] {
            bad(call("topicResults", &args.to_string()));
        }
        let no_links = json!([exam(), [], [{"links": 0}], []]);
        bad(call("rapportTopics", &no_links.to_string()));
        // Review 1.0 m38: a step other than 0,5 and 1 (0,05 divided by zero, and panicked).
        for step in ["0.05", "0", "0.25", "2", "-1", "null", "\"1\""] {
            bad(call("histogram", &format!("[[5.0], {step}]")));
        }
    }

    #[test]
    fn numbers_survive_the_round_trip_exactly() {
        let v = run("calcGrade", json!([1, 3, 1]));
        assert_eq!(
            v.as_f64().unwrap(),
            g::calc_grade(1.0, 3.0, g::Norm::Nterm { n_term: 1.0 })
        );
    }
}

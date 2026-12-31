// SPDX-License-Identifier: AGPL-3.0-or-later

//! The numbers of one year and vak (step 38.3): per student the results, card bars, year and SE
//! average (shown under the school's format) and trend; per exam and attempt the card numbers,
//! per test with resits the Verzamelkaart; per group the card statistics. Every number comes
//! from `maatwerk-grades`; this file only selects, groups and counts.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::Serialize;
use serde_json::Value;

use super::format::Formats;
use super::load::{Student, YearData, group_is_upper};
use super::niveaus::{
    CardGrades, ExamNiveau, GroupNiveau, Levels, StudentNiveau, VakNiveau, average_seen_as,
};
use crate::grades::stats::Histogram;
use crate::grades::{
    AverageFormat, BinStep, Exam, Group, HistoryEntry, Niveau, Override, PoGrading, ScoreRecord,
    Stats, Trend, best_attempt_at, exam_results, families, histogram, histogram_of_averages,
    is_fail_shown, schoolsoort_niveaus, se_average, shown_average, stats, stats_of_averages,
    trend_at, year_average_at,
};

/// One bar of a student card: a test's best attempt, in volgnummer order.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bar {
    /// The original's id.
    pub exam_id: String,
    pub grade: f64,
    /// Grey, counts for nothing (decision 6).
    pub diagnostic: bool,
}

/// A student average as the screens show it (decisions 91-93).
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    /// Unrounded, from the crate.
    pub raw: f64,
    /// Under the school's format.
    pub shown: f64,
    /// The shown value below 5,5.
    pub fails: bool,
}

impl Shown {
    fn of(raw: Option<f64>, fmt: AverageFormat) -> Option<Shown> {
        raw.map(|raw| {
            let shown = shown_average(raw, fmt);
            Shown {
                raw,
                shown,
                fails: is_fail_shown(shown),
            }
        })
    }
}

/// Of two marks the fields below hold the one of the student's level, and for a student of two
/// levels the lower; `per_niveau` holds both. The same for a group and a vak.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudentNumbers {
    /// Years 4-6, on the vmbo 3-6: the cards show the SE.
    pub upper: bool,
    /// Grade per attempt id, for every attempt with one.
    pub results: BTreeMap<String, f64>,
    pub bars: Vec<Bar>,
    /// The year average (r).
    pub average: Option<Shown>,
    pub trend: Option<Trend>,
    /// The SE average over all years; only for upper-school students, members of an
    /// upper-school group, and every student of a year with a PTA test (the group overview's SE
    /// column).
    pub se: Option<Shown>,
    /// One per level, for a student with two averages; absent otherwise.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub per_niveau: Vec<StudentNiveau>,
}

/// The numbers of one exam card (an attempt, or a Verzamelkaart).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExamNumbers {
    /// The grades that count, in student order. Of two marks the lower, over who gets it.
    pub grades: Vec<f64>,
    pub stats: Option<Stats>,
    /// The mini histogram's bins (step 1).
    pub histogram: crate::grades::stats::Histogram,
    /// Observatie id -> number of students.
    pub obs: BTreeMap<String, usize>,
    /// One per level, for a toets with two marks; absent otherwise.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub per_niveau: Vec<ExamNiveau>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupNumbers {
    pub upper: bool,
    /// Mean, SD, % onvoldoende of the members' shown year averages (decisions 21, 92).
    pub year: Option<Stats>,
    /// The same of the SE averages (upper school only).
    pub se: Option<Stats>,
    /// The card's distribution of the shown year averages (step 46); `None` with `year`.
    pub year_histogram: Option<Histogram>,
    /// The same of the SE averages.
    pub se_histogram: Option<Histogram>,
    /// One per level, for a class of two levels in a year with a toets with two marks; absent otherwise.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub per_niveau: Vec<GroupNiveau>,
}

/// A student's numbers over one vak's exams (user, 2026-12-10): a wiskunde B group shows only the
/// wiskunde B exams (and those without a vak), also for a student who takes
/// wiskunde B and D.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerVakNumbers {
    pub average: Option<Shown>,
    pub trend: Option<Trend>,
    pub se: Option<Shown>,
    /// One per level, for a student with two averages; absent otherwise.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub per_niveau: Vec<VakNiveau>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VakNumbers {
    pub year: String,
    pub vak: String,
    pub formats: Formats,
    pub students: BTreeMap<String, StudentNumbers>,
    /// Per attempt id.
    pub exams: BTreeMap<String, ExamNumbers>,
    /// The Verzamelkaart per original that has resits.
    pub summaries: BTreeMap<String, ExamNumbers>,
    pub groups: BTreeMap<String, GroupNumbers>,
    /// Per vakcode of a group, the members of its groups: their numbers over the exams of that vak
    /// and those without one. A vak that every exam fits is left out when `students` has the same
    /// numbers: its members have the same levels in it (M6 decision 82).
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub by_vak: BTreeMap<String, BTreeMap<String, PerVakNumbers>>,
}

fn record_of(v: Option<&Value>) -> ScoreRecord {
    v.and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default()
}

fn strings(v: Option<&Value>) -> impl Iterator<Item = String> + '_ {
    v.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str().map(str::to_owned))
}

/// A student's observaties of one attempt: a test's list, or a PO's general and category ones
/// (`obsOf`, `poStudentObs`); each once.
fn obs_of(rec: Option<&Value>, exam: &Exam) -> Vec<String> {
    let Some(rec) = rec else { return vec![] };
    let mut out: Vec<String> = strings(rec.pointer_get(&["observations", &exam.id])).collect();
    if exam.is_po()
        && let Some(cats) = rec
            .pointer_get(&["po", &exam.id, "categoryObs"])
            .and_then(Value::as_object)
    {
        out.extend(cats.values().flat_map(|v| strings(Some(v))));
    }
    let mut seen = HashSet::new();
    out.retain(|id| seen.insert(id.clone()));
    out
}

trait PointerGet {
    fn pointer_get(&self, keys: &[&str]) -> Option<&Value>;
}

impl PointerGet for Value {
    fn pointer_get(&self, keys: &[&str]) -> Option<&Value> {
        keys.iter().try_fold(self, |v, k| v.get(*k))
    }
}

/// A student's attempts of the vak over all years, as `Store.getStudentHistory`: per year the
/// exams in the score file's `scores`, then `overrides`; sorted by school year, then volgnummer
/// (stable).
///
/// `niveau`: of a toets with two marks the one that counts, by the student's classes of that year.
fn history(
    id: &str,
    years: &[YearData],
    niveau: impl Fn(&YearData, &Exam) -> Option<Niveau>,
) -> Vec<HistoryEntry> {
    let mut out = vec![];
    for y in years {
        let Some(rec) = y.records.get(id) else {
            continue;
        };
        let keys = |field: &str| {
            rec.get(field)
                .and_then(Value::as_object)
                .map(|m| m.keys().cloned().collect::<Vec<_>>())
                .unwrap_or_default()
        };
        let mut ids = keys("scores");
        ids.extend(keys("overrides"));
        let mut seen = HashSet::new();
        ids.retain(|k| seen.insert(k.clone()));
        for exam_id in ids {
            let Some(exam) = y.exams.iter().find(|e| e.id == exam_id) else {
                continue;
            };
            let question_scores = rec
                .pointer_get(&["scores", &exam_id])
                .and_then(Value::as_object)
                .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
                .unwrap_or_default();
            let ov = rec
                .pointer_get(&["overrides", &exam_id])
                .and_then(|v| serde_json::from_value::<Override>(v.clone()).ok());
            let po = rec
                .pointer_get(&["po", &exam_id])
                .and_then(|v| serde_json::from_value::<PoGrading>(v.clone()).ok());
            out.push(HistoryEntry {
                exam: exam.clone(),
                question_scores,
                r#override: ov,
                po,
                niveau: niveau(y, exam),
            });
        }
    }
    out.sort_by(|a, b| {
        let year = |e: &HistoryEntry| e.exam.academic_year.clone().unwrap_or_default();
        let nr = |e: &HistoryEntry| e.exam.volgnummer.unwrap_or(0.0);
        year(a).cmp(&year(b)).then(
            nr(a)
                .partial_cmp(&nr(b))
                .unwrap_or(std::cmp::Ordering::Equal),
        )
    });
    out
}

#[derive(Default)]
struct Card {
    grades: CardGrades,
    obs: BTreeMap<String, usize>,
}

impl Card {
    /// `two`: the levels of the marks when the toets has two.
    fn new(two: Option<[Niveau; 2]>) -> Self {
        Self {
            grades: CardGrades::new(two),
            obs: BTreeMap::new(),
        }
    }

    fn count(&mut self, ids: Vec<String>) {
        for id in ids {
            *self.obs.entry(id).or_default() += 1;
        }
    }

    fn finish(self) -> ExamNumbers {
        let (grades, per_niveau) = self.grades.finish();
        ExamNumbers {
            stats: stats(&grades),
            histogram: histogram(&grades, BinStep::Whole),
            grades,
            obs: self.obs,
            per_niveau,
        }
    }
}

/// The numbers of `current` (one year and vak). `all_years`: every year of the vak (the current
/// one included) for the SE averages; may be empty when no student or group is upper school.
/// `group_vakken`: group id -> vakcode, for the groups that have one.
pub(crate) fn compute(
    vak: &str,
    current: &YearData,
    all_years: &[YearData],
    students: &[Student],
    groups: &[Group],
    group_vakken: &HashMap<String, String>,
    formats: Formats,
) -> VakNumbers {
    let exams = &current.exams;
    let fams = families(exams);
    // Originals in card order: volgnummer, then id.
    let mut originals: Vec<_> = fams.iter().filter(|f| f.head.parent().is_none()).collect();
    originals.sort_by(|a, b| {
        let nr = |e: &Exam| e.volgnummer.unwrap_or(0.0);
        nr(a.head)
            .partial_cmp(&nr(b.head))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.head.id.cmp(&b.head.id))
    });

    let upper_groups: Vec<&Group> = groups.iter().filter(|g| group_is_upper(g)).collect();
    let in_upper_group: HashSet<&str> = upper_groups
        .iter()
        .flat_map(|g| g.student_ids.iter().map(String::as_str))
        .collect();
    let all_exams: Vec<Exam> = all_years.iter().flat_map(|y| y.exams.clone()).collect();
    let any_pta = exams.iter().any(Exam::is_pta);
    let levels = Levels::new(current, groups, group_vakken);
    let other_years: HashMap<&str, Levels> = all_years
        .iter()
        .filter(|y| y.year != current.year)
        .map(|y| (y.year.as_str(), Levels::new(y, &y.groups, &y.group_vakken)))
        .collect();
    // The mark of a toets that counts in the one SE average: of two the lower, by the classes of
    // its school year (M6 decision 80). `vak`: only the classes of that vak.
    let se_niveau = |s: &Student, vak: Option<&[String]>, y: &YearData, e: &Exam| {
        let of_year = other_years.get(y.year.as_str()).unwrap_or(&levels);
        let then = y.students.iter().find(|other| other.id == s.id);
        let vakken = vak.or_else(|| y.vakken.get(&e.id).map(Vec::as_slice));
        let marks = of_year.marks(then.unwrap_or(s), vakken, e);
        marks.first().copied()
    };
    let vakken_of = |e: &Exam| current.vakken.get(&e.id).map(Vec::as_slice);

    let mut cards: HashMap<&str, Card> = exams
        .iter()
        .map(|e| (e.id.as_str(), Card::new(e.niveaus())))
        .collect();
    let mut summaries: BTreeMap<String, Card> = BTreeMap::new();
    let mut out_students = BTreeMap::new();

    for s in students {
        // M3 decision 47: the cards count the students of the exam's groups. The student's own
        // numbers count every grade, also of a group they left.
        let counts = |exam: &str| {
            let takers = current.takers.get(exam);
            takers.is_none_or(|t| t.contains(&s.id))
        };
        let raw = current.records.get(&s.id);
        let rec = record_of(raw);
        let own = levels.of_year(s, exams);
        let niveau = own.first().copied();
        let mut per_niveau: Vec<StudentNiveau> = levels
            .apart(&own)
            .into_iter()
            .flatten()
            .map(|niveau| StudentNiveau {
                niveau,
                results: BTreeMap::new(),
                bars: vec![],
                average: Shown::of(year_average_at(exams, &rec, Some(niveau)), formats.r),
                trend: trend_at(exams, &rec, formats.r, Some(niveau)),
            })
            .collect();
        let mut results = BTreeMap::new();
        for exam in exams {
            let result = exam_results(&rec, exam);
            let vakken = vakken_of(exam);
            let at = |niveau| levels.of_toets(s, vakken, &[exam], niveau);
            let grade = result.as_ref().and_then(|r| r.grade_at(at(niveau)));
            let card = cards
                .get_mut(exam.id.as_str())
                .expect("every exam has a card");
            let counted = counts(&exam.id);
            if let Some(g) = grade {
                results.insert(exam.id.clone(), g);
                if counted && !card.grades.two() {
                    card.grades.grades.push(g);
                }
            }
            if let Some(result) = &result {
                for of in &mut per_niveau {
                    if let Some(g) = result.grade_at(at(Some(of.niveau))) {
                        of.results.insert(exam.id.clone(), g);
                    }
                }
                if counted {
                    for niveau in levels.marks(s, vakken, exam) {
                        if let Some(g) = result.grade_at(Some(niveau)) {
                            card.grades.push(niveau, g);
                        }
                    }
                }
            }
            if counted {
                card.count(obs_of(raw, exam));
            }
        }
        let mut bars = vec![];
        for fam in &originals {
            let vakken = vakken_of(fam.head);
            let best_at = |niveau| {
                let niveau = levels.of_toets(s, vakken, &fam.attempts, niveau);
                best_attempt_at(&rec, &fam.attempts, niveau)
            };
            let bar = |grade| Bar {
                exam_id: fam.head.id.clone(),
                grade,
                diagnostic: fam.head.diagnostic,
            };
            let mut best = best_at(niveau);
            bars.extend(best.as_ref().map(|b| bar(b.grade)));
            for of in &mut per_niveau {
                of.bars
                    .extend(best_at(Some(of.niveau)).map(|b| bar(b.grade)));
            }
            if fam.attempts.len() > 1 {
                // Any attempt with two marks makes the Verzamelkaart one of two.
                let two = fam.attempts.iter().find(|a| a.niveaus().is_some());
                let card = summaries
                    .entry(fam.head.id.clone())
                    .or_insert_with(|| Card::new(two.and_then(|a| a.niveaus())));
                if !fam.attempts.iter().any(|a| counts(&a.id)) {
                    continue;
                }
                if let Some(two) = two {
                    best = None;
                    for niveau in levels.marks(s, vakken_of(two), two) {
                        // The highest level comes last: its attempt gives the observaties (M6
                        // decision 78).
                        if let Some(b) = best_at(Some(niveau)) {
                            card.grades.push(niveau, b.grade);
                            best = Some(b);
                        }
                    }
                } else if let Some(b) = &best {
                    card.grades.grades.push(b.grade);
                }
                match &best {
                    Some(b) => {
                        card.count(obs_of(raw, b.exam));
                    }
                    None => {
                        // Without a grade: the observaties of every attempt, each once.
                        let mut ids: Vec<String> =
                            fam.attempts.iter().flat_map(|a| obs_of(raw, a)).collect();
                        let mut seen = HashSet::new();
                        ids.retain(|id| seen.insert(id.clone()));
                        card.count(ids);
                    }
                }
            }
        }
        let needs_se = s.upper || any_pta || in_upper_group.contains(s.id.as_str());
        let se_raw = if needs_se {
            let hist = history(&s.id, all_years, |y, e| se_niveau(s, None, y, e));
            se_average(&hist, &all_exams)
        } else {
            None
        };
        out_students.insert(
            s.id.clone(),
            StudentNumbers {
                upper: s.upper,
                results,
                bars,
                average: Shown::of(year_average_at(exams, &rec, niveau), formats.r),
                trend: trend_at(exams, &rec, formats.r, niveau),
                se: Shown::of(se_raw, formats.se),
                per_niveau,
            },
        );
    }

    // Per vak of a group (user, 2026-12-10), its members' numbers over the exams of that vak and
    // those without one, as the scores' roster (groupFitsExam). An exam of several vakken
    // (decision 188) counts in each of them.
    let mut exam_vakken: HashMap<&str, &[String]> = HashMap::new();
    for y in all_years.iter().chain(std::iter::once(current)) {
        for (id, codes) in &y.vakken {
            exam_vakken.insert(id, codes);
        }
    }
    let mut by_vak: BTreeMap<String, BTreeMap<String, PerVakNumbers>> = BTreeMap::new();
    if !exam_vakken.is_empty() {
        let codes: BTreeSet<&str> = group_vakken.values().map(String::as_str).collect();
        for vak in codes {
            let fits = |e: &Exam| {
                exam_vakken
                    .get(e.id.as_str())
                    .is_none_or(|s| s.iter().any(|x| x == vak))
            };
            let exams_of: Vec<Exam> = exams.iter().filter(|e| fits(e)).cloned().collect();
            let all_of: Vec<Exam> = all_exams.iter().filter(|e| fits(e)).cloned().collect();
            let members: HashSet<&str> = groups
                .iter()
                .filter(|g| group_vakken.get(&g.id).is_some_and(|s| s == vak))
                .flat_map(|g| g.student_ids.iter().map(String::as_str))
                .collect();
            let only = [vak.to_owned()];
            // `students` has the numbers, unless someone has another level in this vak.
            if exams.iter().chain(&all_exams).all(fits)
                && students
                    .iter()
                    .filter(|s| members.contains(s.id.as_str()))
                    .all(|s| levels.averages(s, Some(&only), exams) == levels.of_year(s, exams))
            {
                continue;
            }
            let mut out = BTreeMap::new();
            for s in students.iter().filter(|s| members.contains(s.id.as_str())) {
                let rec = record_of(current.records.get(&s.id));
                let own = levels.averages(s, Some(&only), &exams_of);
                let niveau = own.first().copied();
                let needs_se = s.upper || any_pta || in_upper_group.contains(s.id.as_str());
                let se_raw = if needs_se {
                    let hist: Vec<HistoryEntry> =
                        history(&s.id, all_years, |y, e| se_niveau(s, Some(&only), y, e))
                            .into_iter()
                            .filter(|h| fits(&h.exam))
                            .collect();
                    se_average(&hist, &all_of)
                } else {
                    None
                };
                out.insert(
                    s.id.clone(),
                    PerVakNumbers {
                        average: Shown::of(year_average_at(&exams_of, &rec, niveau), formats.r),
                        trend: trend_at(&exams_of, &rec, formats.r, niveau),
                        se: Shown::of(se_raw, formats.se),
                        per_niveau: levels
                            .apart(&own)
                            .into_iter()
                            .flatten()
                            .map(|niveau| {
                                let average = year_average_at(&exams_of, &rec, Some(niveau));
                                VakNiveau {
                                    niveau,
                                    average: Shown::of(average, formats.r),
                                    trend: trend_at(&exams_of, &rec, formats.r, Some(niveau)),
                                }
                            })
                            .collect(),
                    },
                );
            }
            by_vak.insert(vak.to_owned(), out);
        }
    }

    let mut out_groups = BTreeMap::new();
    for g in groups {
        let members: HashSet<&str> = g.student_ids.iter().map(String::as_str).collect();
        // A group counts its members' numbers of its vak.
        let own = group_vakken.get(&g.id).and_then(|s| by_vak.get(s));
        // The averages of its members, of two the one seen as the level given, and their SE.
        let averages = |seen: Option<Niveau>| -> Vec<(Option<Shown>, Option<Shown>)> {
            let of_vak = |id: &String| {
                let n = own?.get(id)?;
                let per = n.per_niveau.iter().map(|p| (p.niveau, p.average));
                Some((n.average, per.collect::<Vec<_>>(), n.se))
            };
            let of_all = |id: &String| {
                let n = out_students.get(id)?;
                let per = n.per_niveau.iter().map(|p| (p.niveau, p.average));
                Some((n.average, per.collect::<Vec<_>>(), n.se))
            };
            students
                .iter()
                .filter(|s| members.contains(s.id.as_str()))
                .filter_map(|s| match own {
                    Some(_) => of_vak(&s.id),
                    None => of_all(&s.id),
                })
                .map(|(average, per, se)| (average_seen_as(average, &per, seen), se))
                .collect()
        };
        let of = |shown: Vec<Option<Shown>>, fmt: AverageFormat| {
            let raws: Vec<f64> = shown.into_iter().flatten().map(|a| a.raw).collect();
            let stats = stats_of_averages(&raws, fmt);
            let hist = stats.map(|_| histogram_of_averages(&raws, fmt));
            (stats, hist)
        };
        let upper = upper_groups.iter().any(|u| u.id == g.id);
        let niveaus = schoolsoort_niveaus(&g.schoolsoort);
        let year_at = |seen| {
            let shown = averages(seen).into_iter().map(|(average, _)| average);
            of(shown.collect(), formats.r)
        };
        let (year, year_histogram) = year_at(niveaus.first().copied());
        let (se, se_histogram) = if upper {
            of(
                averages(None).into_iter().map(|(_, se)| se).collect(),
                formats.se,
            )
        } else {
            (None, None)
        };
        out_groups.insert(
            g.id.clone(),
            GroupNumbers {
                upper,
                year,
                se,
                year_histogram,
                se_histogram,
                per_niveau: levels
                    .apart(&niveaus)
                    .into_iter()
                    .flatten()
                    .map(|niveau| {
                        let (year, year_histogram) = year_at(Some(niveau));
                        GroupNiveau {
                            niveau,
                            year,
                            year_histogram,
                        }
                    })
                    .collect(),
            },
        );
    }

    VakNumbers {
        year: current.year.clone(),
        vak: vak.into(),
        formats,
        students: out_students,
        exams: cards
            .into_iter()
            .map(|(id, c)| (id.to_owned(), c.finish()))
            .collect(),
        summaries: summaries
            .into_iter()
            .map(|(id, c)| (id, c.finish()))
            .collect(),
        groups: out_groups,
        by_vak,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;
    use crate::grades::Method;
    use serde_json::json;

    fn exam(v: Value) -> Exam {
        serde_json::from_value(v).unwrap()
    }

    fn year(exams: Vec<Value>, records: Vec<(&str, Value)>) -> YearData {
        let vakken = exams
            .iter()
            .filter_map(|e| {
                let subs = crate::vakken::items::exam_vakken(e);
                Some((e["id"].as_str()?.to_owned(), subs)).filter(|(_, s)| !s.is_empty())
            })
            .collect();
        YearData {
            year: "2026-2027".into(),
            exams: exams.into_iter().map(exam).collect(),
            records: records
                .into_iter()
                .map(|(id, v)| (id.to_owned(), v))
                .collect(),
            vakken,
            ..YearData::default()
        }
    }

    fn student(id: &str, upper: bool) -> Student {
        Student {
            id: id.into(),
            upper,
            schoolsoorten: vec![],
        }
    }

    fn q(points: u32) -> Value {
        json!([{"id": "q1", "max_points": points, "rtti": "R"}])
    }

    fn rubric() -> Value {
        json!({"id": "r", "subject": "nat", "categories": [
            {"id": "c1", "naam": "Inhoud", "max": 10, "soort": "normaal", "niveaus": []}
        ]})
    }

    #[test]
    fn cards_bars_verzamelkaart_and_formats() {
        let data = year(
            vec![
                json!({"id": "t1", "volgnummer": 1, "n_term": 1, "questions": q(10)}),
                json!({"id": "h1", "parent_id": "t1", "attempt": 2, "n_term": 1, "questions": q(10)}),
                json!({"id": "d", "volgnummer": 2, "diagnostic": true, "weging": 0, "n_term": 1, "questions": q(10)}),
            ],
            vec![
                // t1 4,6, resit 6,4: the resit counts.
                (
                    "a",
                    json!({"scores": {"t1": {"q1": 4}, "h1": {"q1": 6}, "d": {"q1": 9}},
                             "observations": {"t1": ["o1", "o1", 3], "h1": ["o2"]}}),
                ),
                // No grade anywhere: the Verzamelkaart counts the observaties of every attempt.
                (
                    "b",
                    json!({"observations": {"t1": ["o1"], "h1": ["o1", "o3"]}}),
                ),
            ],
        );
        let k0 = Formats {
            r: AverageFormat::new(Method::Afkappen, 0).unwrap(),
            ..Formats::default()
        };
        let n = compute(
            "nat",
            &data,
            &[],
            &[student("a", false), student("b", false)],
            &[],
            &HashMap::new(),
            k0,
        );
        let a = &n.students["a"];
        assert_eq!(a.results["t1"], 4.6);
        assert_eq!(a.results["h1"], 6.4);
        assert_eq!(
            a.bars,
            vec![
                Bar {
                    exam_id: "t1".into(),
                    grade: 6.4,
                    diagnostic: false
                },
                Bar {
                    exam_id: "d".into(),
                    grade: 9.1,
                    diagnostic: true
                },
            ]
        );
        // Year average 6,4 (d has weging 0); afkappen 0 shows 6.
        let avg = a.average.unwrap();
        assert_eq!((avg.raw, avg.shown, avg.fails), (6.4, 6.0, false));
        assert!(n.students["b"].average.is_none());
        assert_eq!(n.exams["t1"].grades, vec![4.6]);
        assert_eq!(n.exams["t1"].obs, BTreeMap::from([("o1".into(), 2)]));
        let v = &n.summaries["t1"];
        assert_eq!(v.grades, vec![6.4]);
        assert_eq!(
            v.obs,
            BTreeMap::from([("o2".into(), 1), ("o1".into(), 1), ("o3".into(), 1)])
        );
        assert!(!n.summaries.contains_key("d"));
        assert_eq!(n.exams["t1"].stats.unwrap().n, 1);
        assert_eq!(n.exams["t1"].histogram.bins.iter().sum::<usize>(), 1);
    }

    /// M3 decision 47; `mock-numbers.test.ts` has the same case.
    #[test]
    fn a_card_counts_the_students_of_the_exams_groups() {
        let mut data = year(
            vec![
                json!({"id": "t1", "volgnummer": 1, "weging": 1, "n_term": 1, "questions": q(10)}),
                json!({"id": "h1", "parent_id": "t1", "attempt": 2, "n_term": 1, "questions": q(10)}),
                json!({"id": "t2", "volgnummer": 2, "weging": 1, "n_term": 1, "questions": q(10)}),
            ],
            vec![
                (
                    "in",
                    json!({"scores": {"t1": {"q1": 4}, "h1": {"q1": 6}, "t2": {"q1": 5}},
                           "observations": {"t1": ["o1"]}}),
                ),
                // Moved to a group that does not take t1.
                (
                    "out",
                    json!({"scores": {"t1": {"q1": 8}, "t2": {"q1": 9}},
                           "observations": {"t1": ["o1"]}}),
                ),
            ],
        );
        let takers = HashSet::from(["in".to_owned()]);
        data.takers.insert("t1".into(), takers.clone());
        data.takers.insert("h1".into(), takers);
        let students = [student("in", false), student("out", false)];
        let run = |data: &YearData| {
            let formats = Formats::default();
            compute("nat", data, &[], &students, &[], &HashMap::new(), formats)
        };
        let n = run(&data);
        assert_eq!(n.exams["t1"].grades, vec![4.6]);
        assert_eq!(n.exams["t1"].obs, BTreeMap::from([("o1".into(), 1)]));
        assert_eq!(n.summaries["t1"].grades, vec![6.4]);
        // An exam without a known group counts everyone.
        assert_eq!(n.exams["t2"].grades.len(), 2);
        // The student's own numbers stay as they were.
        data.takers.clear();
        let all = run(&data);
        assert_eq!(all.exams["t1"].grades.len(), 2);
        assert_eq!(all.students, n.students);
        assert_eq!(n.students["out"].bars.len(), 2);
    }

    /// Review 1.0 Q3 (m37, decision 223); the mock's `mock-numbers.test.ts` has the same case.
    #[test]
    fn a_resit_of_a_resit_counts_for_the_original() {
        let t = |id: &str, nr: u32, parent: Option<&str>, attempt: u32| {
            json!({"id": id, "volgnummer": nr, "parent_id": parent, "attempt": attempt,
                   "weging": 1, "n_term": 1, "type": "pta", "questions": q(10)})
        };
        let data = year(
            vec![
                t("a", 1, None, 1),
                t("b", 1, Some("a"), 2),
                t("c", 1, Some("b"), 3),
                t("d", 2, None, 1),
                t("self", 3, Some("self"), 1),
            ],
            vec![
                (
                    "x",
                    json!({"overrides": {"a": {"cijfer": 6}, "b": {"cijfer": 5}, "c": {"cijfer": 7}, "d": {"cijfer": 8}}}),
                ),
                (
                    "y",
                    json!({"overrides": {"a": {"cijfer": 6}, "c": {"cijfer": 7}, "d": {"cijfer": 8}, "self": {"cijfer": 3}}}),
                ),
            ],
        );
        let n = compute(
            "nat",
            &data,
            std::slice::from_ref(&data),
            &[student("x", true), student("y", true)],
            &[],
            &HashMap::new(),
            Formats::default(),
        );
        let x = &n.students["x"];
        assert_eq!(x.average.unwrap().raw, 7.5);
        assert_eq!(x.se.unwrap().raw, 7.5);
        let bars: Vec<(&str, f64)> = x
            .bars
            .iter()
            .map(|b| (b.exam_id.as_str(), b.grade))
            .collect();
        assert_eq!(bars, [("a", 7.0), ("d", 8.0)]);
        // y has nothing for b, and a test that names itself: (7 + 8 + 3) / 3.
        let y = &n.students["y"];
        assert_eq!((y.average.unwrap().raw, y.se.unwrap().raw), (6.0, 6.0));
        assert_eq!(n.summaries["a"].grades, [7.0, 7.0]);
    }

    /// M3 decision 94; the mock has the same case.
    #[test]
    fn the_last_test_for_the_trend_is_by_periode_then_volgnummer() {
        let t = |id: &str, nr: u32, periode: &str| {
            json!({"id": id, "volgnummer": nr, "periode": periode, "weging": 1, "n_term": 1,
                   "questions": q(10)})
        };
        let data = year(
            vec![t("a", 303, "1"), t("b", 301, "2"), t("c", 302, "3")],
            vec![(
                "x",
                json!({"overrides": {"a": {"cijfer": 4}, "b": {"cijfer": 8}}}),
            )],
        );
        let n = compute(
            "nat",
            &data,
            &[],
            &[student("x", false)],
            &[],
            &HashMap::new(),
            Formats::default(),
        );
        let trend = n.students["x"].trend.unwrap();
        assert_eq!((trend.last, trend.average, trend.d), (8.0, 6.0, 2.0));
    }

    /// Review 1.0 Q2 (m36, decision 222); the mock has the same case.
    #[test]
    fn a_diagnostic_test_with_a_weging_does_not_count() {
        let t = |id: &str, nr: u32, diagnostic: bool| {
            json!({"id": id, "volgnummer": nr, "weging": 1, "n_term": 1, "type": "pta",
                   "diagnostic": diagnostic, "questions": q(10)})
        };
        let data = year(
            vec![t("a", 1, false), t("d", 2, true), t("o", 3, false)],
            vec![
                (
                    "x",
                    json!({"overrides": {"a": {"cijfer": 6}, "d": {"cijfer": 3}}}),
                ),
                (
                    "y",
                    json!({"overrides": {"a": {"cijfer": 6}, "o": {"cijfer": 65}}}),
                ),
            ],
        );
        let n = compute(
            "nat",
            &data,
            std::slice::from_ref(&data),
            &[student("x", true), student("y", true)],
            &[],
            &HashMap::new(),
            Formats::default(),
        );
        let x = &n.students["x"];
        assert_eq!((x.average.unwrap().raw, x.se.unwrap().raw), (6.0, 6.0));
        assert_eq!(x.trend.unwrap().last, 6.0);
        let diagnostic: Vec<bool> = x.bars.iter().map(|b| b.diagnostic).collect();
        assert_eq!(diagnostic, [false, true]);
        // A grade by hand outside 1-10 still counts.
        assert_eq!(n.students["y"].average.unwrap().raw, 35.5);
    }

    #[test]
    fn a_po_is_graded_with_its_rubric_and_counts_category_observaties() {
        let mut po = json!({"id": "p", "kind": "po", "subject": "nat", "rubric_id": "r"});
        po["rubric"] = rubric();
        let data = year(
            vec![po],
            vec![(
                "a",
                json!({"scores": {"p": {"c1": 7}}, "observations": {"p": ["o1"]},
                       "po": {"p": {"categoryObs": {"c1": ["o1", "o2"]}}}}),
            )],
        );
        let n = compute(
            "nat",
            &data,
            &[],
            &[student("a", false)],
            &[],
            &HashMap::new(),
            Formats::default(),
        );
        assert_eq!(n.students["a"].results["p"], 7.0);
        assert_eq!(
            n.exams["p"].obs,
            BTreeMap::from([("o1".into(), 1), ("o2".into(), 1)])
        );
    }

    #[test]
    fn group_numbers_use_the_shown_values_and_the_se_of_all_years() {
        let pta = |id: &str, nr: u32| json!({"id": id, "volgnummer": nr, "type": "pta", "n_term": 1, "questions": q(10)});
        let mut old = year(
            vec![pta("x", 1)],
            vec![("a", json!({"scores": {"x": {"q1": 2}}}))],
        );
        old.year = "2025-2026".into();
        for e in &mut old.exams {
            e.academic_year = Some("2025-2026".into());
        }
        let mut now = year(
            vec![pta("t", 1)],
            vec![
                ("a", json!({"scores": {"t": {"q1": 5}}})),
                ("b", json!({"scores": {"t": {"q1": 6}}})),
            ],
        );
        for e in &mut now.exams {
            e.academic_year = Some("2026-2027".into());
        }
        let group: Group = serde_json::from_value(
            json!({"id": "g", "subject": "nat", "jaarlaag": "4", "student_ids": ["a", "b"]}),
        )
        .unwrap();
        let k0 = Formats {
            r: AverageFormat::new(Method::Afkappen, 0).unwrap(),
            se: AverageFormat::new(Method::Afkappen, 0).unwrap(),
        };
        let all = [now.clone(), old];
        let students = [student("a", false), student("b", false)];
        let n = compute("nat", &now, &all, &students, &[group], &HashMap::new(), k0);
        // a: r 5,5 -> 5 (fail); b: 6,4 -> 6. SE of a over both years: (2,8 + 5,5) / 2 = 4,15 -> 4.
        let g = &n.groups["g"];
        assert!(g.upper);
        let year = g.year.unwrap();
        assert_eq!((year.mean, year.fails), (5.5, 50.0));
        assert_eq!(n.students["a"].se.unwrap().shown, 4.0);
        assert_eq!(g.se.unwrap().mean, 5.0);
        // The distributions of the shown values (step 46): r 5 and 6, SE 4 and 6.
        let bins = |h: &Option<Histogram>| h.as_ref().unwrap().bins.clone();
        assert_eq!(bins(&g.year_histogram), [0, 0, 0, 0, 1, 1, 0, 0, 0, 0]);
        assert_eq!(n.students["b"].se.unwrap().shown, 6.0);
        assert_eq!(bins(&g.se_histogram), [0, 0, 0, 1, 0, 1, 0, 0, 0, 0]);
    }
    #[test]
    fn a_group_counts_only_the_exams_of_its_vak() {
        // User, 2026-12-10: a student in 5wisB and 5wisD; the wisB group shows only the wisB
        // exams and those without a vak.
        let t = |id: &str, nr: u32, sub: Option<&str>| {
            let mut e =
                json!({"id": id, "volgnummer": nr, "type": "pta", "n_term": 1, "questions": q(10)});
            if let Some(sub) = sub {
                e["vakken"] = json!([sub]);
            }
            e
        };
        let mut now = year(
            vec![
                t("b1", 1, Some("1025")),
                t("d1", 2, Some("1027")),
                t("x", 3, None),
            ],
            vec![(
                "a",
                json!({"scores": {"b1": {"q1": 8}, "d1": {"q1": 2}, "x": {"q1": 6}}}),
            )],
        );
        for e in &mut now.exams {
            e.academic_year = Some("2026-2027".into());
        }
        let group = |id: &str| -> Group {
            serde_json::from_value(
                json!({"id": id, "subject": "wi", "jaarlaag": "5", "student_ids": ["a"]}),
            )
            .unwrap()
        };
        let subs = HashMap::from([
            ("gb".to_owned(), "1025".to_owned()),
            ("gd".to_owned(), "1027".to_owned()),
        ]);
        let all = [now.clone()];
        let n = compute(
            "wi",
            &now,
            &all,
            &[student("a", true)],
            &[group("gb"), group("gd")],
            &subs,
            Formats::default(),
        );
        // Over every exam: (8,2 + 2,8 + 6,4) / 3; wisB: (8,2 + 6,4) / 2 = 7,3; wisD: 4,6.
        let all_avg = n.students["a"].average.unwrap().raw;
        assert!((all_avg - 5.8).abs() < 1e-9, "{all_avg}");
        let b = &n.by_vak["1025"]["a"];
        assert_eq!(b.average.unwrap().shown, 7.3);
        assert_eq!(b.se.unwrap().shown, 7.3);
        assert_eq!(n.by_vak["1027"]["a"].average.unwrap().shown, 4.6);
        assert_eq!(n.groups["gb"].year.unwrap().mean, 7.3);
        assert_eq!(n.groups["gd"].year.unwrap().fails, 100.0);
    }

    #[test]
    fn an_exam_of_several_vakken_counts_in_each() {
        // Decision 188: `vakken` 1025 and 1027 counts for the wisB and the wisD group,
        // not for a wisA group.
        let pta = |id: &str, nr: u32| json!({"id": id, "volgnummer": nr, "type": "pta", "n_term": 1, "questions": q(10)});
        let mut b1 = pta("b1", 1);
        b1["vakken"] = json!(["1025"]);
        let mut bd = pta("bd", 2);
        bd["vakken"] = json!(["1025", "1027"]);
        let mut now = year(
            vec![b1, bd],
            vec![("a", json!({"scores": {"b1": {"q1": 8}, "bd": {"q1": 2}}}))],
        );
        for e in &mut now.exams {
            e.academic_year = Some("2026-2027".into());
        }
        assert_eq!(now.vakken["bd"], ["1025", "1027"]);
        let group = |id: &str| -> Group {
            serde_json::from_value(
                json!({"id": id, "subject": "wi", "jaarlaag": "5", "student_ids": ["a"]}),
            )
            .unwrap()
        };
        let subs = HashMap::from([
            ("ga".to_owned(), "1024".to_owned()),
            ("gb".to_owned(), "1025".to_owned()),
            ("gd".to_owned(), "1027".to_owned()),
        ]);
        let n = compute(
            "wi",
            &now,
            &[now.clone()],
            &[student("a", true)],
            &[group("ga"), group("gb"), group("gd")],
            &subs,
            Formats::default(),
        );
        // wisB: (8,2 + 2,8) / 2 = 5,5; wisD: 2,8 only; wisA: neither exam.
        // Every exam fits wisB: no list of its own, `students` has the numbers.
        assert!(!n.by_vak.contains_key("1025"));
        assert_eq!(n.students["a"].average.unwrap().shown, 5.5);
        assert_eq!(n.groups["gb"].year.unwrap().mean, 5.5);
        assert_eq!(n.by_vak["1027"]["a"].average.unwrap().shown, 2.8);
        assert!(n.by_vak["1024"]["a"].average.is_none());
    }

    #[test]
    fn no_numbers_per_vak_when_every_exam_fits() {
        let now = year(
            vec![json!({"id": "x", "volgnummer": 1, "n_term": 1, "questions": q(10)})],
            vec![("a", json!({"scores": {"x": {"q1": 6}}}))],
        );
        let group: Group = serde_json::from_value(
            json!({"id": "g", "subject": "wi", "jaarlaag": "5", "student_ids": ["a"]}),
        )
        .unwrap();
        let subs = HashMap::from([("g".to_owned(), "1025".to_owned())]);
        let n = compute(
            "wi",
            &now,
            &[],
            &[student("a", true)],
            &[group],
            &subs,
            Formats::default(),
        );
        assert!(n.by_vak.is_empty());
        assert_eq!(n.groups["g"].year.unwrap().mean, 6.4);
    }
}

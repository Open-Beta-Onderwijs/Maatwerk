// SPDX-License-Identifier: AGPL-3.0-or-later

//! The grade and RTTI of one attempt (decisions 1-6, 18).

mod formula;
mod marks;
mod norm_info;
mod po;
mod points;

use serde::ser::SerializeMap;
use serde::{Serialize, Serializer};

pub use formula::calc_grade;
use marks::Marks;
pub use marks::{Cijfer, Mark};
pub use norm_info::{NormInfo, norm_graph, norm_info};
use po::calc_po_results;
pub use points::{Points, RttiPct};

use crate::model::{
    Exam, Override, PoGrading, QuestionKind, QuestionScores, ScoreRecord, ScoreValue,
};
use crate::niveaus::NiveauPoints;
use crate::norm::{Niveau, Norm, Normering};
use crate::round::{clean, round1};
use crate::taxonomie::Taxonomie;

/// What one attempt comes to. `grade` is rounded to one decimal (decision 2). Of two marks, `grade`
/// up to `override_stale` are those of the lower level.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Results {
    pub scored: f64,
    pub normal_max: f64,
    pub bonus_max: f64,
    pub exam_max_total: f64,
    pub has_bonus: bool,
    /// The grade that counts: the override if there is one. `None`: nothing gradeable entered.
    pub grade: Option<f64>,
    pub calculated_grade: Option<f64>,
    pub overridden: bool,
    /// The calculated grade moved since the override was set.
    pub override_stale: bool,
    /// Both marks, the lower level first; absent with one mark.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cijfers: Option<[Cijfer; 2]>,
    /// The points per level of the taxonomie. In the JSON: see [`level_fields`].
    #[serde(flatten, serialize_with = "level_fields")]
    pub niveaus: NiveauPoints,
    /// A PO's grade from its rubric alone, before the bonus/malus lines (decision 28); absent for
    /// a test.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rubric_grade: Option<f64>,
}

impl Results {
    /// The grade that counts for a student of `niveau`: one mark counts for every level (M6
    /// decision 51), of two the nearest (M6 decision 81). `None`: the lower one.
    pub fn grade_at(&self, niveau: Option<Niveau>) -> Option<f64> {
        let (Some(cijfers), Some(niveau)) = (&self.cijfers, niveau) else {
            return self.grade;
        };
        let nearest = niveau.nearest(cijfers.map(|c| c.niveau));
        cijfers.iter().find(|c| c.niveau == nearest)?.mark.grade
    }

    /// The percentage of a level; `NVT` when it has nothing to measure.
    pub fn pct(&self, letter: &str) -> RttiPct {
        self.niveaus.get(letter).unwrap_or_default().pct()
    }
}

/// The levels in the JSON of [`Results`]: the fields of RTTI (`R` .. `I`, `rttiPoints`), empty for
/// another taxonomie, and with another one `niveaus`, the list of its levels (none for Geen and a
/// PO). An RTTI toets has no `niveaus`, so its JSON is that of before M6.
fn level_fields<S: Serializer>(niveaus: &NiveauPoints, s: S) -> Result<S::Ok, S::Error> {
    let mut rtti = NiveauPoints::new(Taxonomie::Rtti);
    rtti.merge(niveaus);
    let mut map = s.serialize_map(None)?;
    for (letter, points) in rtti.iter() {
        map.serialize_entry(letter, &points.pct())?;
    }
    map.serialize_entry("rttiPoints", &rtti)?;
    if niveaus.taxonomie() != Taxonomie::Rtti {
        map.serialize_entry("niveaus", &niveaus.list())?;
    }
    map.end()
}

/// Grade, points and RTTI of one attempt.
///
/// - Empty question: 0 points for the grade (it stays in the maximum), left out of RTTI.
/// - `N`: 0 of the maximum, also in RTTI; it makes the row gradeable, so all `N` is a 1,0.
/// - Invalid (over the maximum, negative, text): 0 of the maximum, also in RTTI; it does not make
///   the row gradeable, so only invalid values give no grade.
/// - Bonus: in the points, not in the maximum; on its own it gives a grade. Not in RTTI.
/// - Diag: in nothing.
/// - The same rules hold for the levels of OBIT and Bloom (M6 decision 53); Geen has no levels.
/// - Override: replaces the grade; points and RTTI stay from the scores.
pub fn calc_results(exam: &Exam, scores: &QuestionScores, over: Option<&Override>) -> Results {
    calc_results_with(exam, scores, over, None)
}

/// As [`calc_results`], with what the score file holds for a PO (its bonus/malus lines,
/// decision 28). A test ignores `po`.
pub fn calc_results_with(
    exam: &Exam,
    scores: &QuestionScores,
    over: Option<&Override>,
    po: Option<&PoGrading>,
) -> Results {
    if exam.is_po() {
        return calc_po_results(exam, scores, over, po);
    }
    let mut normal_max = 0.0;
    let mut bonus_max = 0.0;
    let mut scored = 0.0;
    let mut gradeable = false;
    let mut cats = NiveauPoints::new(exam.taxonomie());

    for q in &exam.questions {
        let kind = q.kind();
        match kind {
            QuestionKind::Normal => normal_max = clean(normal_max + q.max_points),
            QuestionKind::Bonus => bonus_max = clean(bonus_max + q.max_points),
            QuestionKind::Diag => {}
        }
        let Some(raw) = scores.get(&q.id) else {
            continue;
        };
        if kind == QuestionKind::Diag {
            continue;
        }
        let value = ScoreValue::of(raw);
        let points = value.valid_points(q.max_points);
        if points.is_some() || value == ScoreValue::NotMade {
            gradeable = true;
        }
        let earned = points.unwrap_or(0.0);
        scored = clean(scored + earned);
        if kind == QuestionKind::Normal
            && let Some(cat) = cats.get_mut(exam.letter(q))
        {
            cat.add(earned, q.max_points);
        }
    }

    // A damaged norm gives no grade (M6 decision 75).
    let calculated = |norm: Option<Norm>| {
        norm.filter(|_| gradeable && normal_max > 0.0)
            .map(|norm| round1(calc_grade(scored, normal_max, norm)))
    };
    let marks = match exam.normering() {
        Normering::Een(norm) => Marks::one(calculated(norm), over),
        Normering::Apart(two) => {
            Marks::two(two.map(|(niveau, norm)| (niveau, calculated(norm))), over)
        }
    };
    finish(scored, normal_max, bonus_max, marks, cats)
}

/// The results from the totals and the marks.
fn finish(
    scored: f64,
    normal_max: f64,
    bonus_max: f64,
    Marks(mark, cijfers): Marks,
    cats: NiveauPoints,
) -> Results {
    Results {
        scored,
        normal_max,
        bonus_max,
        exam_max_total: clean(normal_max + bonus_max),
        has_bonus: bonus_max > 0.0,
        grade: mark.grade,
        calculated_grade: mark.calculated_grade,
        overridden: mark.overridden,
        override_stale: mark.override_stale,
        cijfers,
        niveaus: cats,
        rubric_grade: None,
    }
}

/// The scores in `rec` for this exam's current questions (a PO: its rubric's categories).
pub fn exam_scores(rec: &ScoreRecord, exam: &Exam) -> QuestionScores {
    let Some(all) = rec.scores.get(&exam.id) else {
        return QuestionScores::new();
    };
    exam.score_ids()
        .into_iter()
        .filter_map(|id| all.get(id).map(|v| (id.to_owned(), v.clone())))
        .collect()
}

/// One student's results for `exam`; `None` with neither scores nor an override for it.
pub fn exam_results(rec: &ScoreRecord, exam: &Exam) -> Option<Results> {
    let scores = exam_scores(rec, exam);
    let over = rec.overrides.get(&exam.id);
    if scores.is_empty() && over.is_none() {
        return None;
    }
    Some(calc_results_with(exam, &scores, over, rec.po.get(&exam.id)))
}

#[cfg(test)]
pub(crate) mod tests;

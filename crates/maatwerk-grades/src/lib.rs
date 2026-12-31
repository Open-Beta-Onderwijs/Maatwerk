// SPDX-License-Identifier: AGPL-3.0-or-later

//! The one implementation of Maatwerk's grade rules: native for the core, CLI and rapport,
//! WebAssembly for the UI (ADR-0011). The rules and the user's decisions behind them are in
//! `docs/reference/grade-rules.md`; "decision N" below refers to its section 6.
//!
//! Pure: no I/O, no clock. Numbers are computed from grades rounded to one decimal (decision 2),
//! so a teacher can check every average by hand from the numbers on screen.

pub mod attempts;
pub mod averages;
pub mod grade;
pub mod groups;
pub mod model;
pub mod niveaus;
pub mod norm;
pub mod rapport;
pub mod round;
pub mod rtti;
pub mod rubric;
pub mod stats;
pub mod taxonomie;
pub mod topics;
pub mod trend;

pub use attempts::{
    BestEntry, Family, HistoryEntry, best_attempt, best_attempt_at, families, resolve_best_attempts,
};
pub use averages::{
    histogram_of_averages, mean_of_averages, se_average, stats_of_averages, year_average,
    year_average_at,
};
pub use grade::{
    Cijfer, Mark, NormInfo, Results, RttiPct, calc_grade, calc_results, calc_results_with,
    exam_results, norm_graph, norm_info,
};
pub use groups::{
    average_niveaus, exam_niveaus, niveau_seen_as, schoolsoort_niveaus, student_group,
    student_niveaus,
};
pub use model::{
    Exam, Group, Override, PoGrading, PoLine, Question, QuestionKind, ScoreRecord, ScoreValue,
    score_points,
};
pub use norm::{Niveau, Norm, Normering};
pub use round::{
    AverageFormat, Method, clean, is_fail, is_fail_shown, pct, round0, round1, shown_average,
    shown_difference,
};
pub use stats::{BinStep, BoxStats, Stats, box_stats, grade_group, histogram, stats};
pub use taxonomie::Taxonomie;
pub use trend::{Trend, TrendLevel, trend, trend_at};

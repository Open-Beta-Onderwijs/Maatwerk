// SPDX-License-Identifier: AGPL-3.0-or-later

// Averages and statistics. The rules are in Rust (crates/maatwerk-grades, ADR-0011,
// docs/reference/grade-rules.md); this file only gives them types. Give them grades as
// `Results.grade` has them: rounded to one decimal.

import type { HistoryEntry } from './attempts';
import { coreCall } from './core';
import {
  recordFor,
  type NiveauStand,
  type Points,
  type RttiCategory,
  type RttiPoints,
  type TaxonomieMetNiveaus,
} from './grades';
import { forGrading } from './po';
import { niveausVan } from './taxonomie';
import type { Exam, Group, Niveau, Question, QuestionScores, ScoreRecord } from './types';

export interface Stats {
  n: number;
  mean: number;
  sd: number;
  /** Whole percent of the grades below 5,5. */
  fails: number;
}

export const stats = (grades: number[]): Stats | null => coreCall('stats', grades);
export const mean = (values: number[]): number | null => coreCall('mean', values);

/**
 * How a student's r or SE average is shown (Cijfergemiddelden, decisions 91-93), as stored in
 * the school settings. Missing means afronden 1.
 */
export interface AverageFormat {
  methode: 'afronden' | 'afkappen';
  decimalen: 0 | 1 | 2;
}

/** A student's average as shown under `fmt` (default afronden 1). */
export const shownAverage = (x: number, fmt?: AverageFormat): number =>
  coreCall('shownAverage', x, fmt ?? null);

/** A shown student average below 5,5 (decision 92; afronden 2 shows 5,45 and that fails). */
export const isFailShown = (shown: number): boolean => coreCall('isFailShown', shown);

/** `part` of `whole` as a whole percent; 0 when `whole` is 0 (step 38 answer A). */
export const pct = (part: number, whole: number): number => coreCall('pct', part, whole);

/**
 * A student's number against an average (profile, step 38 answer B): the difference of the
 * shown values. `own` under `fmt` (a test grade: omit it), `mean` at afronden 1.
 */
export const shownDifference = (
  own: number,
  fmt: AverageFormat | undefined,
  mean: number,
): number => coreCall('shownDifference', own, fmt ?? null, mean);

/**
 * The points of a stored or typed score for a question of `max` points; null for N, empty, text,
 * negative or over the maximum (step 38 answer D).
 */
export const scorePoints = (value: unknown, max: number): number | null =>
  coreCall('scorePoints', value ?? null, max);

/** Mean, SD and % onvoldoende of students' averages, as shown under `fmt` (decisions 21, 92). */
export const statsOfAverages = (averages: number[], fmt?: AverageFormat): Stats | null =>
  coreCall('statsOfAverages', averages, fmt ?? null);

/**
 * The weighted year average over one year's tests, unrounded (decision 9). `niveau`: the level whose
 * marks count (M6 decision 76), here and below; absent: of two marks the lower level.
 */
export const yearAverage = (
  exams: Exam[],
  rec: ScoreRecord | null | undefined,
  niveau?: Niveau,
): number | null => coreCall('yearAverage', exams.map(forGrading), recordFor(rec, exams), niveau);

/** The SE average over a student's history of all years, unrounded (decision 10). */
export const seAverage = (history: HistoryEntry[], exams: Exam[]): number | null =>
  coreCall(
    'seAverage',
    history.map((h) => ({ ...h, exam: forGrading(h.exam) })),
    exams.map(forGrading),
  );

/**
 * `yearAverage` for many students at once (decision 40 of M1.1): the exams cross into the
 * WebAssembly once. Per record the same rule.
 */
export const yearAverageMany = (
  exams: Exam[],
  recs: readonly (ScoreRecord | null | undefined)[],
  niveaus?: readonly (Niveau | undefined)[],
): (number | null)[] =>
  coreCall(
    'yearAverageMany',
    exams.map(forGrading),
    recs.map((rec) => recordFor(rec, exams)),
    niveaus,
  );

/**
 * `seAverage` for many students' histories at once (decision 40 of M1.1). Every exam crosses into
 * the WebAssembly once, in a table; the histories and the exam list name it by index.
 */
export function seAverageMany(histories: HistoryEntry[][], exams: Exam[]): (number | null)[] {
  const table: Exam[] = [];
  const index = new Map<Exam, number>();
  const at = (e: Exam): number => {
    let i = index.get(e);
    if (i === undefined) {
      i = table.push(forGrading(e)) - 1;
      index.set(e, i);
    }
    return i;
  };
  const examIdx = exams.map(at);
  const indexed = histories.map((history) => history.map((h) => ({ ...h, exam: at(h.exam) })));
  return coreCall('seAverageMany', table, indexed, examIdx);
}

export interface Histogram {
  bins: number[];
  /** Upper bound of each bin; the last includes it. */
  upper: number[];
  /** The pass line sits before this bin. */
  passBin: number;
}

export const histogram = (grades: number[], step: 0.5 | 1): Histogram =>
  coreCall('histogram', grades, step);

/**
 * The values left of the pass line of a crate histogram: the onvoldoendes (for
 * `histogramOfAverages`, the same students as `statsOfAverages`' % onvoldoende).
 */
export const failCount = (h: Histogram): number =>
  h.bins.slice(0, h.passBin).reduce((sum, b) => sum + b, 0);

/**
 * The step-1 bins of students' averages as shown under `fmt`, placed by the shown value in
 * hundredths so the bars agree with `statsOfAverages`' % onvoldoende (step 46).
 */
export const histogramOfAverages = (averages: number[], fmt?: AverageFormat): Histogram =>
  coreCall('histogramOfAverages', averages, fmt ?? null);

export interface BoxStats {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

/** As Excel's QUARTILE.INC (decision 14). */
export const boxStats = (values: number[]): BoxStats | null => coreCall('boxStats', values);

/** One attempt of one student in a statistic, read with its own questions (decision 17). */
export interface StatAttempt {
  exam: Exam;
  questionScores: QuestionScores;
  grade: number | null;
}

export interface QuestionStat {
  question: string;
  points: Points;
}

/** Vraaganalyse: pooled per question; `N` and invalid are 0 of the maximum, empty is left out. */
export const questionStats = (attempts: StatAttempt[]): QuestionStat[] =>
  coreCall('questionStats', attempts);

/** RTTI points per grade group, pooled over normal questions; other taxonomieen are not in it. */
export const rttiByGradeGroup = (attempts: StatAttempt[]): RttiPoints[] =>
  coreCall('rttiByGradeGroup', attempts);

/** RTTI points pooled over a student's attempts (decision 7). */
export const pooledRtti = (history: HistoryEntry[]): RttiPoints => coreCall('pooledRtti', history);

export interface PooledNiveaus {
  taxonomie: TaxonomieMetNiveaus;
  niveaus: NiveauStand[];
}

/**
 * The points per level pooled over a student's attempts, apart for every taxonomie (M6 decision
 * 53), in the order RTTI, OBIT, Bloom. A taxonomie in which nothing was measured is left out.
 */
export const pooledNiveaus = (history: HistoryEntry[]): PooledNiveaus[] =>
  coreCall('pooledNiveaus', history);

/**
 * One whole percent per level of `taxonomie`, from low to high; null when the level has nothing to
 * measure, as for a level that no question has.
 */
export function niveauPercents(
  pooled: readonly PooledNiveaus[],
  taxonomie: TaxonomieMetNiveaus,
): (number | null)[] {
  return percentsOf(pooled.find((p) => p.taxonomie === taxonomie)?.niveaus ?? [], taxonomie);
}

/** The same of one list of levels. */
const percentsOf = (
  stand: readonly NiveauStand[],
  taxonomie: TaxonomieMetNiveaus,
): (number | null)[] =>
  niveausVan(taxonomie).map(({ letter }) => {
    const p = stand.find((s) => s.niveau === letter)?.pct;
    return typeof p === 'number' ? p : null;
  });

export interface NiveausPerGradeGroup {
  taxonomie: TaxonomieMetNiveaus;
  /** One list of levels per grade group. */
  groepen: NiveauStand[][];
}

/** {@link rttiByGradeGroup}, apart for every taxonomie as in {@link pooledNiveaus}. */
export const niveausByGradeGroup = (attempts: StatAttempt[]): NiveausPerGradeGroup[] =>
  coreCall('niveausByGradeGroup', attempts);

/**
 * The tests in a student's RTTI Gem.: those of a school year without the diagnostic ones (decision
 * 27), or for `'se'` the PTA tests. The bars keep showing every test.
 */
export function rttiGemHistory<H extends HistoryEntry>(history: H[], selected: string): H[] {
  return selected === 'se'
    ? history.filter((h) => h.exam.type === 'pta')
    : history.filter((h) => h.exam.academic_year === selected && !h.exam.diagnostic);
}

/** How a question with several onderwerpen counts (`secties.<sectie>.onderwerpTelling`). */
export type Telling = 'verdeeld' | 'vol';

/** One link of a question: the line it counts on and the totals above it. */
export interface TopicLink {
  /** The points are divided within a vak. */
  vak: string;
  item: string;
  totals: string[];
}

/** Per question id. */
export type TopicLinks = Record<string, TopicLink[]>;

export interface TopicPoints {
  points: Points;
  /** A whole percent; `NVT`: a question of 0 points. */
  pct: number | 'NVT';
}

/** Per key of a line or total, only those with something to measure. */
export interface TopicResults {
  items: Record<string, TopicPoints>;
  totals: Record<string, TopicPoints>;
}

/**
 * Results per onderwerp of one exam (M5 decisions 143, 144) in one call: per student with their own
 * `links` (an index), pooled per group (indexes of students), and per key the normal questions.
 */
export const topicResults = (
  exam: Pick<Exam, 'id' | 'kind' | 'questions'>,
  links: TopicLinks[],
  students: { questionScores: QuestionScores; links: number }[],
  groups: number[][],
  telling?: Telling,
): { students: TopicResults[]; groups: TopicResults[]; questions: Record<string, number> } =>
  coreCall('topicResults', exam, links, students, groups, telling);

/** An attempt of `pooledTopics` by itself. */
export interface TopicAttempt {
  results: TopicResults;
  /** Per key the normal questions, also without a score. */
  questions: Record<string, number>;
}

/** Several attempts of one student together (M5 decision 158), each with its own exam and links. */
export const pooledTopics = (
  attempts: {
    exam: Pick<Exam, 'id' | 'kind' | 'questions'>;
    questionScores: QuestionScores;
    links: TopicLinks;
  }[],
  telling?: Telling,
): { pooled: TopicResults; attempts: TopicAttempt[] } =>
  coreCall('pooledTopics', attempts, telling);

/** An onderwerp in the rapport; percentages are whole, null when there is nothing to measure. */
export interface RapportTopic {
  /** The student's points and maximum with one decimal, for the graph. */
  scored: number;
  max: number;
  pct: number | null;
  /** Null when one of the questions has no result of the class. */
  classAvg: number | null;
  classPct: number | null;
}

/**
 * The block Onderwerpen of every student (M5 decisions 158, 161), in one call: the averages of the
 * class are calculated once. `links` of a student: the index of theirs; `all`: as for `classQuestions`.
 */
export const rapportTopics = (
  exam: Pick<Exam, 'id' | 'kind' | 'questions'>,
  links: TopicLinks[],
  students: { questionScores: QuestionScores; links: number }[],
  all: QuestionScores[],
  telling?: Telling,
): Record<string, RapportTopic>[] => coreCall('rapportTopics', exam, links, students, all, telling);

export interface ClassQuestion {
  classAvg: number;
  classPct: number;
}

/** The class's result per question, in order: one call for the whole rapport (review M7). */
export const classQuestions = (questions: Question[], all: QuestionScores[]): ClassQuestion[] =>
  coreCall('classQuestions', questions, all);

export interface RapportCategory {
  scored: number;
  max: number;
  pct: number | null;
  share: number | null;
}

/**
 * The rapport's RTTI numbers: an empty question is 0 of its max here (decision 24). Empty for a
 * toets with another taxonomie: {@link rapportNiveaus} has every level.
 */
export const rapportTotals = (
  exam: Pick<Exam, 'id' | 'kind' | 'questions' | 'taxonomie'>,
  scores: QuestionScores,
): Record<RttiCategory, RapportCategory> => coreCall('rapportTotals', exam, scores);

/** The rapport's numbers per level of the toets, from low to high. */
export const rapportNiveaus = (
  exam: Pick<Exam, 'id' | 'kind' | 'questions' | 'taxonomie'>,
  scores: QuestionScores,
): (RapportCategory & { niveau: string })[] => coreCall('rapportNiveaus', exam, scores);

/** The rapport histogram's 12 counts; null below 10 grades. */
export const rapportBins = (grades: number[]): number[] | null => coreCall('rapportBins', grades);
export const rapportBin = (grade: number): number => coreCall('rapportBin', grade);

/**
 * The advice level of `scored` out of `max` points. Only for a `max` other than 0: a category with
 * nothing to measure has no level (the rules answer null), and the rapport skips it.
 */
export const adviceBracket = (
  scored: number,
  max: number,
  limits?: { laag_midden: number; midden_hoog: number } | null,
): 'laag' | 'midden' | 'hoog' => coreCall('adviceBracket', scored, max, limits);

/** The rapport's ranking line: from 10 grades on, the same students as before (decision 16). */
export const ranking = (grade: number, grades: number[]): 'top10' | 'top20' | null =>
  coreCall('ranking', grade, grades);

/** The id of the student's group for `exam` (decision 17); null when in no group. */
export function studentGroup(studentId: string, exam: Exam, groups: Group[]): string | null {
  const id = String(studentId);
  // Only the student's own groups, each with only this student: this runs per student.
  const own = groups
    .filter((g) => g.student_ids.some((s) => String(s) === id))
    .map((g) => ({ ...g, student_ids: [id] }));
  const { id: examId, subject, jaarlaag, schoolsoort } = exam;
  return coreCall('studentGroup', id, { id: examId, subject, jaarlaag, schoolsoort }, own);
}

/** One whole percent per RTTI category; null when the category has nothing to measure. */
export const rttiPercents = (points: RttiPoints, cats: RttiCategory[]): (number | null)[] =>
  cats.map((cat) => {
    const { scored, max } = points[cat];
    return max > 0 ? pct(scored, max) : null;
  });

export type TrendLevel = 'strongUp' | 'slightUp' | 'level' | 'slightDown' | 'strongDown';

export interface Trend {
  last: number;
  /** The year average as shown under the school's format. */
  average: number;
  /** `last` minus `average`: the two numbers on screen. */
  d: number;
  level: TrendLevel;
}

/**
 * The trend arrow of one student in one year (decision 13): the last grade (the highest
 * volgnummer in the last periode with a grade, M3 decision 94) against the year
 * average as shown under `fmt`, the school's format for it (PLAN-2 decision 221; default
 * afronden 1).
 */
export const trend = (
  exams: Exam[],
  rec: ScoreRecord | null | undefined,
  fmt?: AverageFormat,
  niveau?: Niveau,
): Trend | null =>
  coreCall('trend', exams.map(forGrading), recordFor(rec, exams), fmt ?? null, niveau);

/** `trend` for many students at once (decision 40 of M1.1). */
export const trendMany = (
  exams: Exam[],
  recs: readonly (ScoreRecord | null | undefined)[],
  fmt?: AverageFormat,
  niveaus?: readonly (Niveau | undefined)[],
): (Trend | null)[] =>
  coreCall(
    'trendMany',
    exams.map(forGrading),
    recs.map((rec) => recordFor(rec, exams)),
    fmt ?? null,
    niveaus,
  );

// SPDX-License-Identifier: AGPL-3.0-or-later

// Score grid logic (score modal, docs/specs/score-grid.md): input parsing, row
// status, and the computed columns and summary rows of a group's grid. Moved
// out of the score modal (now screens/scores/) in Step 3b; golden: scoregrid.json.
//
// Column layout of a grid row (N questions, O observaties, TOFF = O > 0 ? O + 1 : 0):
//   0..1        = id, naam
//   2..N+1      = question scores
//   N+2         = spacer1
//   N+3..N+2+O  = obs checkboxes (if O > 0)
//   N+3+O       = spacer2 (if O > 0)
//   N+3+TOFF    = Totaal
//   N+4+TOFF    = Cijfer; with two marks a column per mark (M6 decision 61)
//   then        = spacer3
//   then        = R%, T1%, T2%, I%, or the levels of the taxonomie of the toets (none for Geen)

import { isFail, round1 } from './core';
import {
  examFailCountText,
  formatFixed,
  formatGrade,
  formatNumber,
  parseDecimal,
  parseDecimalLoose,
} from './format';
import { calcResults, niveausOf } from './grades';
import { markOf, sameOverride } from './overrides';
import { classQuestions, scorePoints, stats } from './statistics';
import { niveausVan, taxonomieVan } from './taxonomie';
import { entryState } from './total-exam';
import type { Exam, Niveau, Override, Question, QuestionScores } from './types';

export { sameOverride };

export type GridCell = string | boolean | number | null | undefined;

/** What recomputeRow derived for a Cijfer cell (look and tooltip). */
export interface GradeInfo {
  calculatedGrade: number | null;
  overridden: boolean;
  stale: boolean;
  berekend: number | null;
}

/** Rows of one group's grid; `overrides` and `gradeInfo` are indexed by row. */
export type GridData = GridCell[][] & {
  overrides?: Record<number, Override | undefined>;
  /** Of the only mark, or of the first; `perMark`: of every column, null without that mark. */
  gradeInfo?: Record<number, GradeInfo & { perMark?: (GradeInfo | null)[] }>;
  /** Absent: one mark, in one column. */
  marks?: GridMarks;
};

/** A toets with two marks: which of them the grid shows, and which the student of a row has. */
export interface GridMarks {
  /** A Cijfer column each, the lower level first. */
  niveaus: readonly Niveau[];
  perRow: readonly (readonly Niveau[])[];
}

type GridExam = Pick<Exam, 'n_term' | 'questions'> & Partial<Pick<Exam, 'taxonomie' | 'norm'>>;

/** Scores may be typed with a decimal comma or point; the grid shows a comma. */
export function parseScoreNum(v: unknown): number {
  return parseDecimal(v);
}

export function scoreCellText(v: unknown): string {
  return formatNumber(String(v));
}

/** A typed grade (comma or point) rounded to one decimal; NaN when not 1–10. */
export function parseGradeInput(raw: unknown): number {
  const n = parseScoreNum(raw);
  if (isNaN(n) || n < 1 || n > 10) return NaN;
  return round1(n);
}

/** The level of each Cijfer column; null for the only mark. */
export const markColumns = (data: Pick<GridData, 'marks'>): readonly (Niveau | null)[] =>
  data.marks?.niveaus ?? [null];

/** Whether the student of `row` gets the mark of that column (M6 decision 50). */
export const hasMark = (
  data: Pick<GridData, 'marks'>,
  row: number,
  niveau: Niveau | null,
): boolean => !niveau || !!data.marks?.perRow[row]?.includes(niveau);

/** What is known of the grade in the `m`-th Cijfer column; undefined without that mark. */
export const gradeInfoOf = (data: GridData, row: number, m: number): GradeInfo | undefined => {
  const info = data.gradeInfo?.[row];
  return info?.perMark ? (info.perMark[m] ?? undefined) : info;
};

/** The letters of the levels, a column each. An RTTI toets has its four, a total exam too (not shown). */
export const levelLetters = (exam: Partial<Pick<Exam, 'taxonomie'>>): string[] =>
  niveausVan(taxonomieVan(exam)).map((n) => n.letter);

/** The computed columns after the observaties. */
export function computedColumns(
  exam: Pick<Exam, 'questions'> & Partial<Pick<Exam, 'taxonomie'>>,
  data: Pick<GridData, 'marks'>,
  O: number,
): { totaal: number; grades: number[]; spacer: number; levels: number[] } {
  const totaal = exam.questions.length + 3 + (O > 0 ? O + 1 : 0);
  const grades = markColumns(data).map((_, m) => totaal + 1 + m);
  const spacer = totaal + 1 + grades.length;
  return { totaal, grades, spacer, levels: levelLetters(exam).map((_, k) => spacer + 1 + k) };
}

/**
 * How typed input is shown in the grid (`cell`) and stored (`value`):
 * empty → removed, N → null (not evaluated), a number → that number, also when it is out of
 * range for the question (decision 192: "2,0" over the max is stored as 2, so raising the max
 * later makes it count everywhere; `isInvalidScore` still marks it), anything else → kept as
 * typed so it can be corrected. The range is the reader's (`isInvalidScore`).
 */
export function normalizeScore(input: unknown): {
  cell: string;
  value: number | string | null | undefined;
} {
  const raw = String(input ?? '').trim();
  if (raw === '') return { cell: '', value: undefined };
  if (raw.toUpperCase() === 'N') return { cell: 'N', value: null };
  const num = parseScoreNum(raw);
  // Infinity would be stored as JSON null, which means N.
  if (!Number.isFinite(num)) return { cell: raw, value: raw };
  return { cell: scoreCellText(num), value: num };
}

/**
 * Status of a student row, shown on its # and Naam cells: 'invalid' (a score
 * that is not N or 0…max), 'partial' (some entered, but not every required question: every
 * question of an ordinary exam, only P of a total exam) or 'ok'.
 */
export function computeRowStatus(
  row: GridCell[] | undefined,
  exam: Pick<Exam, 'questions' | 'structureMode'>,
): 'ok' | 'partial' | 'invalid' {
  if (!row || row[0] === '__avg__' || row[0] === '__std__') return 'ok';
  if (exam.questions.some((q, qi) => isInvalidScore(row[2 + qi], q))) return 'invalid';
  const { any, complete } = rowEntryState(row, exam);
  return any && !complete ? 'partial' : 'ok';
}

const cellEntered = (v: unknown) => v !== '' && v !== undefined && v !== null;

/**
 * A grid cell or stored score that is entered, not N and not worth points 0…max as the grade
 * rules read it (`scorePoints`, decision 192: a decimal comma too), so the grid, the card and
 * the rapport agree.
 */
export function isInvalidScore(v: unknown, q: Pick<Question, 'max_points'>): boolean {
  if (!cellEntered(v) || String(v).toUpperCase().trim() === 'N') return false;
  return scorePoints(v, q.max_points) === null;
}

/**
 * The ids of the questions whose stored score is invalid, in question order (the Toetsen card's
 * warning, user 2026-12-11), by the same rule as the grid's row status.
 */
export function invalidScoreIds(
  exam: Pick<Exam, 'questions'>,
  scores: Readonly<Record<string, unknown>>,
): string[] {
  return exam.questions.filter((q) => isInvalidScore(scores[q.id], q)).map((q) => q.id);
}

/** `entryState` of a grid row (question cells start at column 2). */
function rowEntryState(row: GridCell[], exam: Pick<Exam, 'questions' | 'structureMode'>) {
  return entryState(exam, (_q, qi) => cellEntered(row[2 + qi]));
}

/** A row's question cells as the core reads them: empty left out, N null, a number, or the text. */
function rowQuestionScores(row: GridCell[], exam: Pick<Exam, 'questions'>): QuestionScores {
  const questionScores: QuestionScores = {};
  exam.questions.forEach((q, qi) => {
    const raw = row[2 + qi];
    if (raw === '' || raw === undefined || raw === null) return;
    const s = String(raw).toUpperCase().trim();
    if (s === 'N') {
      questionScores[q.id] = null;
      return;
    }
    const n = parseScoreNum(raw);
    questionScores[q.id] = isNaN(n) ? String(raw) : n;
  });
  return questionScores;
}

/**
 * Fills the computed columns (Totaal, Cijfer, R%…I%) of row `rowIdx` from its
 * question cells. A grade overwritten by the teacher (gridData.overrides[rowIdx])
 * replaces the calculated one; gridData.gradeInfo[rowIdx] tells the renderer about it.
 */
export function recomputeRow(gridData: GridData, exam: GridExam, rowIdx: number, O = 0): void {
  const N = exam.questions.length;
  const row = gridData[rowIdx]!;
  const questionScores = rowQuestionScores(row, exam);
  const empty = Object.keys(questionScores).length === 0;
  const at = computedColumns(exam, gridData, O);

  const override = gridData.overrides?.[rowIdx];
  const res = calcResults(exam, questionScores, override);
  const infoOf = (
    mark: Pick<typeof res, 'calculatedGrade' | 'overridden' | 'overrideStale'>,
    niveau: Niveau | null,
  ): GradeInfo => ({
    calculatedGrade: mark.calculatedGrade,
    overridden: mark.overridden,
    stale: mark.overrideStale,
    berekend: markOf(override, niveau)?.berekend ?? null,
  });
  const marks = markColumns(gridData).map((niveau) => {
    if (!hasMark(gridData, rowIdx, niveau)) return null;
    const mark = niveau ? res.cijfers?.find((c) => c.niveau === niveau) : res;
    return mark ? { grade: mark.grade, info: infoOf(mark, niveau) } : null;
  });
  if (gridData.gradeInfo) {
    const first = marks[0]?.info ?? infoOf(res, null);
    gridData.gradeInfo[rowIdx] = gridData.marks
      ? { ...first, perMark: marks.map((m) => m?.info ?? null) }
      : first;
  }

  row[N + 2] = ''; // spacer1
  if (O > 0) row[N + 3 + O] = ''; // spacer2, obs cols untouched
  // Decimal comma (B5); the core's totals have no floating-point noise (decision 3).
  const totaal = `${formatNumber(res.scored)} / ${formatNumber(res.normalMax)}`;
  const bonus = res.hasBonus && res.scored > res.normalMax;
  row[at.totaal] = empty ? '' : bonus ? `${totaal} (+)` : totaal;
  at.grades.forEach((col, m) => {
    const grade = marks[m]?.grade ?? null;
    row[col] = grade !== null ? formatGrade(grade) : '';
  });
  row[at.spacer] = ''; // spacer3
  const levels = niveausOf(res);
  levelLetters(exam).forEach((letter, k) => {
    const pct = levels.find((l) => l.niveau === letter)?.pct ?? 'NVT';
    row[at.levels[k]!] = empty ? '' : pct === 'NVT' ? 'NVT' : `${pct}%`;
  });
}

/** Fills the "Gemiddelde" (summaryIdx) and "Standaarddeviatie" (stdIdx) rows. */
export function recomputeSummaryRow(
  gridData: GridData,
  summaryIdx: number,
  stdIdx: number | null | undefined,
  exam: GridExam,
  O = 0,
): void {
  const N = exam.questions.length;
  const at = computedColumns(exam, gridData, O);
  // The max of the normal questions, as each row shows (B4, decision 12).
  const { normalMax } = calcResults(exam, {});
  const isGrade = (v: GridCell) => !!v && v !== '—';
  /** Of two marks one is enough. */
  const hasGrade = (row: GridCell[]) => at.grades.some((col) => isGrade(row[col]));
  const totaals: number[] = [];
  for (const row of gridData.slice(0, summaryIdx)) {
    // Only rows with a grade, as on the exam card (decision 26).
    if (!row[at.totaal] || !hasGrade(row)) continue;
    // The points before " / " in the row's Totaal, half points included (B4, U5).
    const scored = parseDecimalLoose(row[at.totaal]);
    if (!isNaN(scored)) totaals.push(scored);
  }

  function clearSpecialRow(row: GridCell[]) {
    row[N + 2] = ''; // spacer1
    if (O > 0) {
      for (let i = 0; i < O; i++) row[N + 3 + i] = '';
      row[N + 3 + O] = ''; // spacer2
    }
    for (const c of [at.totaal, ...at.grades, at.spacer, ...at.levels]) row[c] = '';
  }

  // Avg row
  const avgRow = gridData[summaryIdx]!;
  const totaalStats = stats(totaals);
  clearSpecialRow(avgRow);
  avgRow[at.totaal] = totaalStats
    ? `${formatFixed(totaalStats.mean)} / ${formatNumber(normalMax)}`
    : '';
  // Per mark, over the students who get it (M6 decision 83).
  const gradeStats = at.grades.map((col) =>
    stats(
      gridData.slice(0, summaryIdx).flatMap((row) => {
        const g = isGrade(row[col]) ? parseDecimalLoose(row[col]) : NaN;
        return isNaN(g) ? [] : [g];
      }),
    ),
  );
  at.grades.forEach((col, m) => {
    avgRow[col] = gradeStats[m] ? formatFixed(gradeStats[m].mean) : '';
  });

  // Step 25 (decision 29): per question the class average as on the rapport (N counts 0, empty
  // is left out); per observatie how many are ticked; per RTTI category the mean of the
  // percentages of the rows with a grade (NVT left out), whole percent.
  const rows = gridData.slice(0, summaryIdx);
  const perStudent = rows.map((row) => rowQuestionScores(row, exam));
  const perQuestion = classQuestions(exam.questions, perStudent);
  exam.questions.forEach((q, qi) => {
    const anyEntry = perStudent.some((s) => q.id in s);
    avgRow[2 + qi] = anyEntry ? formatFixed(perQuestion[qi]!.classAvg) : '';
  });
  for (let i = 0; i < O; i++) {
    avgRow[N + 3 + i] = rows.length ? String(rows.filter((r) => r[N + 3 + i] === true).length) : '';
  }
  const graded = rows.filter(hasGrade);
  for (const col of at.levels) {
    const pcts = graded
      .map((r) => parseDecimalLoose(r[col]))
      .filter((p): p is number => Number.isFinite(p));
    const mean = stats(pcts)?.mean;
    avgRow[col] = mean !== undefined ? `${formatFixed(mean, 0)}%` : graded.length ? 'NVT' : '';
  }

  // Std dev row
  if (stdIdx == null) return;
  const sdRow = gridData[stdIdx]!;
  clearSpecialRow(sdRow);
  sdRow[at.totaal] = totaalStats ? formatFixed(totaalStats.sd) : '';
  at.grades.forEach((col, m) => {
    sdRow[col] = gradeStats[m] ? formatFixed(gradeStats[m].sd) : '';
  });
}

/**
 * "5 onvoldoendes (20%)" after a group's status line (user, 2026-12-10): the grades below 5,5
 * among the students who have a grade (as the Gemiddelde row); the percentage is the crate's
 * `stats`. Empty when no student has a grade. `gradeCells`: the rows' Cijfer cells.
 */
export function failsText(gradeCells: readonly unknown[]): string {
  const grades = gradeCells.flatMap((c) => {
    if (typeof c !== 'string' || !c || c === '—') return [];
    const g = parseDecimalLoose(c);
    return isNaN(g) ? [] : [g];
  });
  const s = stats(grades);
  if (!s) return '';
  const n = grades.filter((g) => isFail(g)).length;
  return examFailCountText(n, s.fails);
}

/** The status line of a group in the score modal (board 13) and how it reads. */
export interface GroupStatus {
  text: string;
  /** `ok`: every score entered; `todo`: some missing; `bad`: an invalid score. */
  level: 'ok' | 'todo' | 'bad';
}

/**
 * "alle scores ingevuld", "nog geen scores" or "<k> nog niet compleet", with
 * "<k> met een ongeldige score" first when there are any. A student is complete when every
 * required question has an entry (N counts; of a total exam only P) and none is invalid.
 */
export function groupStatus(
  rows: GridCell[][],
  exam: Pick<Exam, 'questions' | 'structureMode'>,
): GroupStatus {
  let invalid = 0,
    incomplete = 0,
    anyEntry = false;
  for (const row of rows) {
    const status = computeRowStatus(row, exam);
    const { any, complete } = rowEntryState(row, exam);
    if (any) anyEntry = true;
    if (status === 'invalid') invalid++;
    else if (!complete) incomplete++;
  }
  if (invalid > 0) {
    const rest = incomplete > 0 ? `, ${incomplete} nog niet compleet` : '';
    return { text: `${invalid} met een ongeldige score${rest}`, level: 'bad' };
  }
  if (!anyEntry && rows.length > 0 && exam.questions.length > 0)
    return { text: 'nog geen scores', level: 'todo' };
  if (incomplete > 0) return { text: `${incomplete} nog niet compleet`, level: 'todo' };
  return { text: 'alle scores ingevuld', level: 'ok' };
}

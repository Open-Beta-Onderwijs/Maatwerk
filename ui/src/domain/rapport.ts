// SPDX-License-Identifier: AGPL-3.0-or-later

// Data the rapport dialog builds for the Typst report (business-rules.md
// section 8, typst-contract.md section 2). Ported from modals/rapport.js;
// pinned by tests/golden/logic/rapport.json, except the quirks fixed in the
// port: T26 (non-numeric score), T27 (`$` guard) and B9 (wiskunde advice file).
// The numbers come from the core (crates/maatwerk-grades, decisions 4, 5, 6, 15, 16, 17).

import { formatCompact, formatGrade, formatNumber } from './format';
import { calcResults, qKind, type RttiCategory } from './grades';
import { RTTI_HEX } from './rtti-names';
import {
  adviceBracket,
  classQuestions,
  ranking,
  rapportBin,
  rapportBins,
  rapportTotals,
  studentGroup,
  type ClassQuestion,
  pct,
  scorePoints,
} from './statistics';
import { fullName, jaarlaagFromStamklas } from './ids';
import { examQuestionLabels } from './question-structure';
import { isTotalExam } from './total-exam';
import {
  type Exam,
  type Group,
  type Observatie,
  type QuestionScores,
  type ScoreRecord,
  type Student,
} from './types';
import { groupWisSub } from './rights';
import { examWisSubs } from './wis-subs';

/**
 * The RTTI colours in the rapport: the app's (design spec 2.6, `RTTI_HEX`), user 2026-11-30.
 * Until step 43 the rapport kept the reference's #5cb85c/#5bc0de/#f0ad4e/#d9534f.
 */
export const RTTI_COLORS: Record<string, string> = Object.fromEntries(
  Object.entries(RTTI_HEX).map(([cat, hex]) => [cat, hex.toLowerCase()]),
);

export function lerpHex(hex1: string, hex2: string, t: number): string {
  const h = (hex: string) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = h(hex1) as [number, number, number],
    [r2, g2, b2] = h(hex2) as [number, number, number];
  return (
    '#' +
    [r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t]
      .map((c) => Math.round(c).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Dot colour of a question: grey (not entered), red (0) via yellow to green (full marks). */
export function scoreDotColor(score: number | null, max: number): string {
  // T26: a score that is not a number is shown like an empty one (was "#NaNNaNNaN").
  if (score === null || Number.isNaN(score)) return '#b0b8c1'; // grey — not entered
  if (score <= 0) return '#e57373'; // red — zero
  if (score >= max) return '#66bb6a'; // green — full marks
  const t = score / max;
  return t <= 0.5
    ? lerpHex('#e57373', '#ffd54f', t * 2)
    : lerpHex('#ffd54f', '#66bb6a', (t - 0.5) * 2);
}

export interface Vraag {
  label: string;
  rtti: string;
  kind: string;
  rtti_color: string;
  /** Points, or null when not entered (also for a score that is not a number, T26). */
  score: number | null;
  max: number;
  class_avg: number;
  class_pct: number;
  dot_color: string;
}

const isNotEntered = (v: unknown) =>
  v === undefined || v === null || String(v).toUpperCase() === 'N';

/**
 * The per-question data of one student. `classResults` is the class's result per question,
 * from `classQuestions`. An "alleen puntentotaal" exam (decision 99) has the rows P, B, D,
 * labelled by id, without the bonus or diag. row when its maximum is 0.
 */
export function assembleVragen(
  exam: Pick<Exam, 'questions' | 'structureMode'>,
  questionScores: QuestionScores | undefined,
  classResults: ClassQuestion[],
): Vraag[] {
  const total = isTotalExam(exam);
  const labels = examQuestionLabels(exam);
  const rows = exam.questions.map((q, i) => {
    const raw = questionScores?.[q.id];
    // N, empty and invalid (text, negative, over the maximum) earn nothing: shown as "N / max"
    // with a grey dot (T26, decisions 4 and 5). The check is the grade rules' (step 38 answer D).
    const score = isNotEntered(raw) ? null : scorePoints(raw, q.max_points);
    const { classAvg, classPct } = classResults[i]!;

    const label = total ? q.id : (labels.get(q.id) ?? q.id);

    return {
      label,
      rtti: q.rtti,
      kind: qKind(q),
      rtti_color: RTTI_COLORS[q.rtti] ?? '#888888',
      score,
      max: q.max_points,
      class_avg: classAvg,
      class_pct: classPct,
      dot_color: scoreDotColor(score, q.max_points),
    };
  });
  return total ? rows.filter((v) => v.kind === 'normal' || v.max > 0) : rows;
}

export const WI_SUB_DISPLAY: Record<string, string> = {
  wisob: 'Wiskunde',
  wisa: 'Wiskunde A',
  wisb: 'Wiskunde B',
  wisc: 'Wiskunde C',
  wisd: 'Wiskunde D',
};

export const SUBJECT_DISPLAY: Record<string, string> = {
  nat: 'Natuurkunde',
  bio: 'Biologie',
  schk: 'Scheikunde',
  wi: 'Wiskunde',
};

export function subjectDisplayName<S extends string | undefined>(subject: S): string | S {
  if (subject === undefined) return subject;
  return WI_SUB_DISPLAY[subject] ?? SUBJECT_DISPLAY[subject] ?? subject;
}

export interface Grenzen {
  laag_midden: number;
  midden_hoog: number;
}

export function getScoreBracket(
  scored: number,
  max: number,
  grenzen: Grenzen,
): 'laag' | 'midden' | 'hoog' {
  return adviceBracket(scored, max, grenzen);
}

export function fmtNum(n: number): string {
  return formatCompact(n);
}

/**
 * Guards a text that the template evaluates as Typst markup against an
 * unclosed math delimiter: with an odd number of `$` they are all escaped and
 * a red warning is put in front. T27: the warning's own `$` is escaped too;
 * in the reference it was not, so the guard itself broke the rapport.
 */
/**
 * Prepares the rapport payload for JSON (review 5a M1). The reference serialised it with
 * `toTypst` (main.js:558-574): `undefined` became `none` and a non-finite number became `0`.
 * JSON would drop `undefined` keys (the template then fails on the missing key) and turn `NaN`
 * into `null`; this restores the `toTypst` values: `undefined` -> `null`, non-finite -> `0`.
 */
export function normaliseForTypst(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (Array.isArray(value)) return value.map(normaliseForTypst);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normaliseForTypst(v)]));
  }
  return value;
}

export function sanitizeTypstMarkup(text: string): string {
  // An escape (`\` plus any character, so `\$` and `\\`) is matched first and kept as it is;
  // only unescaped `$` count (review 5a M2). Same rule as `_guard_markup` in rapport.typ.
  const escapeOrDollar = /\\[\s\S]|\$/g;
  const dollarCount = (text.match(escapeOrDollar) ?? []).filter((m) => m === '$').length;
  if (dollarCount % 2 !== 0) {
    const escaped = text.replace(escapeOrDollar, (m) => (m === '$' ? '\\$' : m));
    return `#text(fill: red, weight: "bold")[\\$-teken niet gesloten — controleer de tekst: ] ${escaped}`;
  }
  return text;
}

/** One RTTI explanation and advice file (`templates/rtti/`, C11). */
export interface AdviesData {
  uitleg: Record<string, string>;
  leeradvies: Record<string, Record<'laag' | 'midden' | 'hoog', string>>;
  grenswaarden: Record<string, Grenzen>;
}

export interface RapportObservatie {
  icon: string;
  naam: string;
  uitleg: unknown;
  leeradvies: string;
}

export interface LeeradviesRow {
  cat: string;
  score_str: string;
  advies: string;
}

/** The categories with an advice row: R, T1, T2 and I (B11, decision 15). */
const ADVICE_CATS: RttiCategory[] = ['R', 'T1', 'T2', 'I'];

export function buildLeeradviesRows(
  totals: Record<RttiCategory, { scored: number; max: number }>,
  adviesData: AdviesData | null,
  observaties: RapportObservatie[],
): LeeradviesRow[] {
  const rows: LeeradviesRow[] = [];

  for (const cat of ADVICE_CATS) {
    const { scored, max } = totals[cat];
    if (max === 0) continue;

    const share = pct(scored, max);
    const score_str = `${fmtNum(scored)} / ${formatNumber(max)} (${share}%)`;

    let advies = '—';
    if (adviesData) {
      // T10: a file without `grenswaarden` (or without this category) uses the defaults;
      // the reference failed on it.
      const grenzen = adviesData.grenswaarden?.[cat] ?? { laag_midden: 40, midden_hoog: 70 };
      const bracket = getScoreBracket(scored, max, grenzen);
      const text = (adviesData.leeradvies[cat]?.[bracket] ?? '').trim();
      advies = text ? sanitizeTypstMarkup(text) : '—';
    }

    rows.push({ cat, score_str, advies });
  }

  for (const obs of observaties) {
    const obsAdvies = obs.leeradvies.trim();
    rows.push({
      cat: obs.icon,
      score_str: '',
      advies: obsAdvies ? sanitizeTypstMarkup(obsAdvies) : '—',
    });
  }

  return rows;
}

/** The v1 folder `templates/RTTI explanations and advices/` became this (ADR-0003 C11). */
export const RTTI_EXPL_DIR = 'templates/rtti';

/** Path of an explanation/advice file; the editor uses fileKey `wisa`..`wisd` for wiskunde 4-6. */
export function rttiExplFilePath(fileKey: string | undefined, jaar: string | number | undefined) {
  return `${RTTI_EXPL_DIR}/${fileKey}_${jaar}.json`;
}

/**
 * Advice files to try for an exam, first match wins. B9: the editor saves
 * bovenbouw wiskunde under `wisa`..`wisd` but the reference rapport read
 * `wi_<jaar>`, so those reports had no advice. The port reads the variant
 * file first and falls back to the old key (ADR-0003 C11: both schemes). An exam of
 * several variants (decision 188) tries `variant` (a student's own) when given, else only the
 * `wi` file: never another subcategory's advice (decision 189, review 53d M2).
 */
export function rttiExplFileCandidates(
  exam: Pick<Exam, 'subject' | 'subcategory' | 'subcategories' | 'jaarlaag'>,
  variant?: string | null,
): string[] {
  const subject = exam.subject;
  const subs = subject === 'wi' ? examWisSubs(exam) : [];
  const variants = variant ? [variant] : subs.length === 1 ? subs : [];
  return [
    ...variants.map((v) => rttiExplFilePath(v, exam.jaarlaag)),
    rttiExplFilePath(subject, exam.jaarlaag),
  ];
}

/**
 * The variant whose advice a student's rapport uses for an exam of several (decision 188): the
 * subcategory of the student's group for the exam (`groupId`, decision 17) when it is one of the
 * exam's, else of their first group that is; null for an exam of one or none (its own advice).
 */
export function studentAdviesVariant(
  studentId: string,
  exam: Exam,
  groups: Group[],
  groupId: string | null,
): string | null {
  const subs = examWisSubs(exam);
  if (exam.subject !== 'wi' || subs.length < 2) return null;
  const own = groups.filter(
    (g) => g.subject === 'wi' && g.student_ids.some((s) => String(s) === String(studentId)),
  );
  const fit = (g: Group) => {
    const sub = groupWisSub(g);
    return sub && subs.includes(sub) ? sub : null;
  };
  const chosen = own.find((g) => g.id === groupId);
  return (chosen && fit(chosen)) ?? own.map(fit).find((s) => s) ?? null;
}

export function defaultTabData(): AdviesData {
  return {
    uitleg: { R: '', T1: '', T2: '', I: '' },
    leeradvies: {
      R: { laag: '', midden: '', hoog: '' },
      T1: { laag: '', midden: '', hoog: '' },
      T2: { laag: '', midden: '', hoog: '' },
      I: { laag: '', midden: '', hoog: '' },
    },
    grenswaarden: {
      R: { laag_midden: 40, midden_hoog: 70 },
      T1: { laag_midden: 40, midden_hoog: 70 },
      T2: { laag_midden: 40, midden_hoog: 70 },
      I: { laag_midden: 40, midden_hoog: 70 },
    },
  };
}

/** The RTTI uitleg of an advice file, as the template reads it. */
function uitlegOf(advies: AdviesData) {
  return {
    R: advies.uitleg?.R ?? '',
    T1: advies.uitleg?.T1 ?? '',
    T2: advies.uitleg?.T2 ?? '',
    I: advies.uitleg?.I ?? '',
  };
}

export interface RapportInput {
  exam: Exam;
  students: Student[];
  groups: Group[];
  recordOf: (student: Student) => ScoreRecord | null | undefined;
  observaties: Observatie[];
  /** The exam's advice (the uitleg; a student without an own variant's file). */
  adviesData: AdviesData;
  /** An exam of several subcategories: per variant its own advice file, when it has one. */
  adviesByVariant?: Record<string, AdviesData>;
}

/**
 * The students and exam info passed to renderRapportPdf (typst-contract.md
 * 2.1). Students of the exam's jaarlaag (by stamklas) with any entry, `N` included, or an
 * overwritten grade (B10, decisions 4 and 6), sorted by group, then achternaam.
 */
export function buildRapportData({
  exam,
  students,
  groups,
  recordOf,
  observaties,
  adviesData,
  adviesByVariant = {},
}: RapportInput) {
  const examId = exam.id;
  const inJaarlaag = exam?.jaarlaag
    ? students.filter((s) => jaarlaagFromStamklas(s.stamklas) === String(exam.jaarlaag))
    : students;

  const entries = inJaarlaag
    .map((s) => {
      const rec = recordOf(s);
      const questionScores = rec?.scores?.[examId] ?? {};
      const override = rec?.overrides?.[examId];
      const hasScores = Object.keys(questionScores).length > 0;
      if (!hasScores && typeof override?.cijfer !== 'number') return null;
      const { scored, normalMax, grade, overridden } = calcResults(
        exam,
        questionScores,
        override,
        rec?.po?.[examId],
      );
      const groupId = studentGroup(s.id, exam, groups);
      const group = groups.find((g) => g.id === groupId);
      const obsIds = rec?.observations?.[examId] ?? [];
      const obs = obsIds
        .map((id) => observaties.find((o) => o.id === id))
        .filter((o): o is Observatie => Boolean(o))
        .map((o) => ({
          icon: o.icon as string,
          naam: o.naam as string,
          uitleg: o.uitleg,
          leeradvies: (o.leeradvies as string | undefined) ?? '',
        }));
      const variant = studentAdviesVariant(String(s.id), exam, groups, groupId);
      return {
        student: s,
        advies: (variant && adviesByVariant[variant]) || adviesData,
        group,
        scored,
        normalMax,
        grade,
        overridden,
        hasScores,
        questionScores,
        observaties: obs,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  entries.sort((a, b) => {
    const gCmp = (a.group?.name ?? '').localeCompare(b.group?.name ?? '', 'nl');
    if (gCmp !== 0) return gCmp;
    return (a.student.achternaam ?? '').localeCompare(b.student.achternaam ?? '', 'nl');
  });

  const allQuestionScores = entries.filter((e) => e.hasScores).map((e) => e.questionScores);
  const allGrades = entries.flatMap((e) => (e.grade === null ? [] : [e.grade]));
  const classResults = classQuestions(exam.questions, allQuestionScores);
  const noTotals = { scored: 0, max: 0 };
  const globalMax = exam?.questions?.length
    ? Math.max(...exam.questions.map((q) => q.max_points))
    : 1;

  const studentData = entries.map((e) => {
    const vragen = assembleVragen(exam, e.questionScores, classResults);
    const totals = rapportTotals(exam, e.questionScores);
    // An overwritten grade without scores has no advice per category (decision 6).
    const adviceTotals = e.hasScores
      ? totals
      : { R: noTotals, T1: noTotals, T2: noTotals, I: noTotals };
    return {
      name: fullName(e.student),
      student_nr: String(e.student.id),
      group: e.group?.name ?? '—',
      score: e.scored,
      max_score: e.normalMax,
      grade: formatGrade(e.grade),
      grade_num: e.grade,
      grade_overridden: e.overridden,
      // An overwritten grade without scores: no question table or RTTI charts (decision 6).
      grade_only: !e.hasScores,
      ranking: e.grade === null ? null : ranking(e.grade, allGrades),
      rtti_points: totals,
      score_pct: e.normalMax > 0 ? pct(e.scored, e.normalMax) : null,
      grade_bin: e.grade === null ? null : rapportBin(e.grade),
      vragen: e.hasScores ? vragen : [],
      observaties: e.observaties,
      leeradvies_rows: buildLeeradviesRows(adviceTotals, e.advies, e.observaties),
      // A test of several subcategories: the uitleg of the student's own (decision 188); the
      // template falls back to the exam's.
      ...(Object.keys(adviesByVariant).length ? { uitleg_rtti: uitlegOf(e.advies) } : {}),
    };
  });

  const examInfo = {
    name: exam?.title ?? '',
    // "Alleen puntentotaal" (decision 99): no RTTI column, uitleg or charts in the template. The
    // leeradvies has only the observatie rows (the RTTI totals are all 0).
    total: isTotalExam(exam),
    subject_display: subjectDisplayName(exam.subject),
    global_max_points: globalMax,
    n_term: exam?.n_term ?? 1,
    grade_bins: rapportBins(allGrades),
    uitleg_rtti: uitlegOf(adviesData),
  };

  return { studentData, examInfo };
}

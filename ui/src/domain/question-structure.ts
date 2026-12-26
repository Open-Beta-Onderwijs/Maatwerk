// SPDX-License-Identifier: AGPL-3.0-or-later

// Numbering of an exam's questions in the question editor: a question starts
// a new section (a "boundary") or continues the one before it, and the mode
// decides how section and number read.

import type { Question } from './types';

/** M5 decision 73. */
export const MAX_OPGAVEN = 20;
/** Until 1.3; an eleventh opgave would be numbered again there. */
export const MAX_UP_TO_1_3 = 10;
const UP_TO_TEN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const SEC_ROMAN = Array.from(
  { length: MAX_OPGAVEN },
  (_, i) => 'X'.repeat(Math.floor((i + 1) / 10)) + UP_TO_TEN[(i + 1) % 10]!,
);
const SEC_ALPHA2 = Array.from({ length: MAX_OPGAVEN }, (_, i) => String.fromCharCode(65 + i));

/**
 * `roman` I1 I2 II3, `alpha` 1a 1b 2a, `alpha2` A1 A2 B3, `seq` 1 2 3; `total` (step 47,
 * decision 99): no opgaven or vragen, only the points P, B and D.
 */
export type StructureMode = 'roman' | 'alpha' | 'alpha2' | 'seq' | 'total';

export const STRUCTURE_OPTIONS: readonly { value: StructureMode; label: string }[] = [
  { value: 'roman', label: 'I1 I2 II3 … (Romeins cijfer + Volgnummer)' },
  { value: 'alpha', label: '1a 1b 2a … (Opgave + Letter)' },
  { value: 'alpha2', label: 'A1 A2 B3 … (Sectieletter + Volgnummer)' },
  { value: 'seq', label: '1, 2, 3, … (Volgnummer)' },
  { value: 'total', label: 'Alleen puntentotaal (geen losse opgaven en vragen)' },
];

/** A question with its place in the exam. */
export type NumberedQuestion = Question & { section?: string; number?: string | number };

/** The section buttons of a mode. */
export function sectionLabels(mode: string): string[] {
  if (mode === 'roman') return SEC_ROMAN.slice(0, 10);
  if (mode === 'alpha2') return SEC_ALPHA2.slice(0, 10);
  return Array.from({ length: 10 }, (_, i) => (mode === 'seq' ? '' : String(i + 1)));
}

/** The 1-based section a question is in. */
export function secIndexOf(q: NumberedQuestion, mode: string): number {
  if (mode === 'seq') return 1;
  if (mode === 'roman') {
    const idx = SEC_ROMAN.indexOf(q.section ?? '');
    return idx >= 0 ? idx + 1 : 1;
  }
  if (mode === 'alpha2') {
    const idx = SEC_ALPHA2.indexOf(q.section ?? '');
    return idx >= 0 ? idx + 1 : 1;
  }
  const n = parseInt(q.section ?? '', 10);
  return isNaN(n) ? 1 : n;
}

/** The number of the opgave as it is stored, 1 for `I`; 0 without a known one. */
export function opgaveNumber(q: NumberedQuestion, mode: string): number {
  if (mode === 'roman') return SEC_ROMAN.indexOf(q.section ?? '') + 1;
  if (mode === 'alpha2') return SEC_ALPHA2.indexOf(q.section ?? '') + 1;
  return mode === 'alpha' ? parseInt(q.section ?? '', 10) || 0 : 0;
}

/** Per question: the section it starts, or null when it continues the one before it. */
export function extractBoundaries(
  questions: readonly NumberedQuestion[],
  mode: string,
): (number | null)[] {
  const b = new Array<number | null>(questions.length).fill(null);
  const first = questions[0];
  if (!first) return b;
  b[0] = 1;
  let lastSec = secIndexOf(first, mode);
  questions.forEach((q, i) => {
    const sec = secIndexOf(q, mode);
    if (i > 0 && sec !== lastSec) {
      b[i] = sec;
      lastSec = sec;
    }
  });
  return b;
}

/** Writes section and number of every question from the boundaries. */
export function cascadeStructure(
  questions: NumberedQuestion[],
  boundaries: readonly (number | null | undefined)[],
  mode: string,
): void {
  // A total exam has no sections or numbers: P, B and D are its labels.
  if (mode === 'total') return;
  let currentSec = 1;
  let letterIdx = 0;
  questions.forEach((q, i) => {
    const b = boundaries[i];
    if (b !== null && b !== undefined) {
      if (b !== currentSec) letterIdx = 0;
      currentSec = b;
    }
    if (mode === 'seq') {
      q.section = '';
      q.number = i + 1;
    } else if (mode === 'roman') {
      q.section = SEC_ROMAN[Math.min(currentSec - 1, SEC_ROMAN.length - 1)];
      q.number = i + 1;
    } else if (mode === 'alpha2') {
      q.section = SEC_ALPHA2[Math.min(currentSec - 1, SEC_ALPHA2.length - 1)];
      q.number = i + 1;
    } else {
      // alpha: 1a 1b 2a ...
      q.section = String(currentSec);
      q.number = String.fromCharCode(96 + letterIdx + 1);
      letterIdx++;
    }
  });
}

/** A run of questions in the same opgave: `start` up to, not including, `end`. */
export interface Opgave {
  /** `II`, `2` or `B`; empty in `seq`. */
  label: string;
  start: number;
  end: number;
}

/**
 * The opgaven as they are stored. One that skips an opgave (I, III) or goes back (I, II, I) shows
 * so; only the actions below number it again (M5.7b).
 */
export function opgavenOf(questions: readonly NumberedQuestion[], mode: string): Opgave[] {
  const out: Opgave[] = [];
  questions.forEach((q, i) => {
    const label = mode === 'seq' ? '' : (q.section ?? '');
    const last = out[out.length - 1];
    if (last && last.label === label) last.end = i + 1;
    else out.push({ label, start: i, end: i + 1 });
  });
  return out;
}

/** The questions with the numbers that belong to their blocks `opgave` (0, 0, 1, …). */
function renumber(
  questions: readonly NumberedQuestion[],
  opgave: readonly number[],
  mode: string,
): NumberedQuestion[] {
  let block = 0;
  let inBlock = 0;
  return questions.map((q, i) => {
    if (i > 0 && opgave[i] !== opgave[i - 1]) {
      block++;
      inBlock = 0;
    }
    inBlock++;
    const at = Math.min(block, MAX_OPGAVEN - 1);
    if (mode === 'seq') return { ...q, section: '', number: i + 1 };
    if (mode === 'roman') return { ...q, section: SEC_ROMAN[at]!, number: i + 1 };
    if (mode === 'alpha2') return { ...q, section: SEC_ALPHA2[at]!, number: i + 1 };
    return { ...q, section: String(at + 1), number: String.fromCharCode(96 + inBlock) };
  });
}

/** A copy with `remove` items at `at` replaced by `add`. */
const spliced = <T>(list: readonly T[], at: number, remove: number, ...add: T[]): T[] => [
  ...list.slice(0, at),
  ...add,
  ...list.slice(at + remove),
];

/** Per question the block it is in: 0, 0, 1, … */
const blocksOf = (questions: readonly NumberedQuestion[], mode: string): number[] =>
  opgavenOf(questions, mode).flatMap((o, i) => Array<number>(o.end - o.start).fill(i));

// The actions of the question table (M5 decision 59). Each returns new questions, numbered through
// from the first; what cannot be done returns them as they are. Ids never change, so scores stay
// with their question.

/** The questions of a new exam or attempt, numbered in its own mode. */
export const numbered = (questions: readonly NumberedQuestion[], mode: string) =>
  renumber(questions, blocksOf(questions, mode), mode);

/** "Nieuwe opgave vanaf deze vraag": question `i` and the rest of its opgave become the next one. */
export function splitFrom(
  questions: readonly NumberedQuestion[],
  i: number,
  mode: string,
): NumberedQuestion[] {
  const opgaven = opgavenOf(questions, mode);
  if (opgaven.length >= MAX_OPGAVEN || mode === 'seq' || opgaven.some((o) => o.start === i))
    return [...questions];
  const blocks = blocksOf(questions, mode);
  return renumber(
    questions,
    blocks.map((b, j) => (j >= i ? b + 1 : b)),
    mode,
  );
}

/** "Samenvoegen met vorige": the opgave of question `i` joins the one before it. */
export function mergeWithPrevious(
  questions: readonly NumberedQuestion[],
  i: number,
  mode: string,
): NumberedQuestion[] {
  const blocks = blocksOf(questions, mode);
  const own = blocks[i] ?? 0;
  if (own === 0) return [...questions];
  return renumber(
    questions,
    blocks.map((b) => (b >= own ? b - 1 : b)),
    mode,
  );
}

/** Adds `q` after question `after`, in the same opgave. */
export function addQuestion(
  questions: readonly NumberedQuestion[],
  after: number,
  q: NumberedQuestion,
  mode: string,
): NumberedQuestion[] {
  const blocks = blocksOf(questions, mode);
  const own = blocks[after] ?? 0;
  return renumber(spliced(questions, after + 1, 0, q), spliced(blocks, after + 1, 0, own), mode);
}

/** Adds an opgave with `q` at the end. */
export function addOpgave(
  questions: readonly NumberedQuestion[],
  q: NumberedQuestion,
  mode: string,
): NumberedQuestion[] {
  const blocks = blocksOf(questions, mode);
  const next = (blocks[blocks.length - 1] ?? -1) + 1;
  if (next >= MAX_OPGAVEN || mode === 'seq') return [...questions];
  return renumber([...questions, q], [...blocks, next], mode);
}

/** Removes question `i`, and its opgave when it was the only one. The last question stays. */
export function removeQuestion(
  questions: readonly NumberedQuestion[],
  i: number,
  mode: string,
): NumberedQuestion[] {
  if (questions.length < 2) return [...questions];
  const blocks = blocksOf(questions, mode);
  return renumber(spliced(questions, i, 1), spliced(blocks, i, 1), mode);
}

/** A new question: the points and type of the one before it, T1 (M5 decision 67). */
export function freshQuestion(id: string, before: NumberedQuestion | undefined): NumberedQuestion {
  return {
    id,
    section: '',
    number: 0,
    max_points: before?.max_points ?? 2,
    rtti: 'T1',
    ...(before?.type ? { type: before.type, opties: before.opties } : {}),
  };
}

/** The label of a question: `II3`, `1a`, or `3` when numbered straight through. */
export function questionLabel(q: NumberedQuestion, mode: string): string {
  if (mode === 'total') return q.id;
  return mode === 'seq' ? String(q.number ?? '') : `${q.section ?? ''}${q.number ?? ''}`;
}

/**
 * The ids of the questions that are alone in their opgave in the `alpha` structure (only 4a, no
 * 4b): they read "4", not "4a" (user, 2026-12-10). Display only: the saved number stays "a".
 */
export function loneQuestionIds(questions: readonly NumberedQuestion[], mode: string): Set<string> {
  if (mode !== 'alpha') return new Set();
  const count = new Map<string, number>();
  for (const q of questions) count.set(q.section ?? '', (count.get(q.section ?? '') ?? 0) + 1);
  return new Set(questions.filter((q) => count.get(q.section ?? '') === 1).map((q) => q.id));
}

/** The labels of an exam's questions, in order, as every view shows them (`4` for a lone 4a). */
export function questionLabels(questions: readonly NumberedQuestion[], mode: string): string[] {
  const lone = loneQuestionIds(questions, mode);
  return questions.map((q) => (lone.has(q.id) ? (q.section ?? '') : questionLabel(q, mode)));
}

/** The structure mode of an exam (0.47 wrote one on every test); `roman`, the default of the
 * editors, for one without (a PO has no questions). */
export function examStructureMode(exam: { structureMode?: string | null }): string {
  return exam.structureMode ?? 'roman';
}

/** Question id -> label for an exam (see `questionLabels`). */
export function examQuestionLabels(exam: {
  questions?: readonly NumberedQuestion[];
  structureMode?: string | null;
}): Map<string, string> {
  const qs = exam.questions ?? [];
  const labels = questionLabels(qs, examStructureMode(exam));
  return new Map(qs.map((q, i) => [q.id, labels[i]!]));
}

/** The questions of a new exam or attempt: `count` times 2 points, T1. */
export function blankQuestions(count: number): NumberedQuestion[] {
  return Array.from({ length: count }, (_, i): NumberedQuestion => ({
    id: `q${i + 1}`,
    section: 'I',
    number: i + 1,
    max_points: 2,
    rtti: 'T1',
  }));
}

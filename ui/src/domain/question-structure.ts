// SPDX-License-Identifier: AGPL-3.0-or-later

// The opgaven of an exam and the numbering of its questions: questions after each other with the
// same section are one opgave, and the mode decides how section and number read.

import { eersteNiveau, metNiveau, type TaxonomieKeuze } from './taxonomie';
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

/** `kort` on the buttons of a new test, `label` in full. */
export const STRUCTURE_OPTIONS: readonly { value: StructureMode; kort: string; label: string }[] = [
  { value: 'roman', kort: 'I1 I2 II3', label: 'I1 I2 II3 … (Romeins cijfer + Volgnummer)' },
  { value: 'alpha', kort: '1a 1b 2a', label: '1a 1b 2a … (Opgave + Letter)' },
  { value: 'alpha2', kort: 'A1 A2 B3', label: 'A1 A2 B3 … (Sectieletter + Volgnummer)' },
  { value: 'seq', kort: '1 2 3', label: '1, 2, 3, … (Volgnummer)' },
  {
    value: 'total',
    kort: 'Alleen totaal',
    label: 'Alleen puntentotaal (geen losse opgaven en vragen)',
  },
];

/** A question with its place in the exam. */
export type NumberedQuestion = Question & { section?: string; number?: string | number };

/** The number of the opgave as it is stored, 1 for `I`; 0 without a known one. */
export function opgaveNumber(q: NumberedQuestion, mode: string): number {
  if (mode === 'roman') return SEC_ROMAN.indexOf(q.section ?? '') + 1;
  if (mode === 'alpha2') return SEC_ALPHA2.indexOf(q.section ?? '') + 1;
  return mode === 'alpha' ? parseInt(q.section ?? '', 10) || 0 : 0;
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

/**
 * The questions with the numbers that belong to their blocks `opgave` (0, 0, 1, …). A file can have
 * more blocks than there are opgaven: the last opgave takes the rest, so no label comes twice.
 */
function renumber(
  questions: readonly NumberedQuestion[],
  opgave: readonly number[],
  mode: string,
): NumberedQuestion[] {
  let block = 0;
  let inBlock = 0;
  return questions.map((q, i) => {
    if (i > 0 && opgave[i] !== opgave[i - 1] && block < MAX_OPGAVEN - 1) {
      block++;
      inBlock = 0;
    }
    inBlock++;
    if (mode === 'seq') return { ...q, section: '', number: i + 1 };
    if (mode === 'roman') return { ...q, section: SEC_ROMAN[block]!, number: i + 1 };
    if (mode === 'alpha2') return { ...q, section: SEC_ALPHA2[block]!, number: i + 1 };
    return { ...q, section: String(block + 1), number: String.fromCharCode(96 + inBlock) };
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

/** The questions of a new exam or attempt, numbered in its own mode; a total exam has no numbers. */
export const numbered = (questions: readonly NumberedQuestion[], mode: string) =>
  mode === 'total' ? [...questions] : renumber(questions, blocksOf(questions, mode), mode);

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

/**
 * Questions numbered through (`seq`), in the opgaven they had `before` that; a new one is in the
 * opgave of the one before it.
 */
export function withOpgaven(
  questions: readonly NumberedQuestion[],
  before: readonly NumberedQuestion[],
): NumberedQuestion[] {
  const known = new Map(before.map((q) => [q.id, q.section]));
  let section = questions.map((q) => known.get(q.id)).find(Boolean) ?? 'I';
  return questions.map((q) => {
    section = known.get(q.id) || section;
    return { ...q, section };
  });
}

/** The most points of a question; more than that only when it is stored so. */
export const MAX_PUNTEN = 10;

/**
 * A new question: the points and type of the one before it, T1 (M5 decision 67) or the second level
 * of another taxonomie.
 */
export function freshQuestion(
  id: string,
  before: NumberedQuestion | undefined,
  taxonomie: TaxonomieKeuze = 'rtti',
): NumberedQuestion {
  const q: NumberedQuestion = {
    id,
    section: '',
    number: 0,
    max_points: Math.min(before?.max_points ?? 2, MAX_PUNTEN),
    rtti: 'T1',
    ...(before?.type ? { type: before.type, opties: before.opties } : {}),
  };
  return metNiveau(q, taxonomie, eersteNiveau(taxonomie));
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

/** The questions of a new exam or attempt: `count` times 2 points, T1 or as `freshQuestion`. */
export function blankQuestions(
  count: number,
  taxonomie: TaxonomieKeuze = 'rtti',
): NumberedQuestion[] {
  return Array.from({ length: count }, (_, i) => ({
    ...freshQuestion(`q${i + 1}`, undefined, taxonomie),
    section: 'I',
    number: i + 1,
  }));
}

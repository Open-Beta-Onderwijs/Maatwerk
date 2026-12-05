// SPDX-License-Identifier: AGPL-3.0-or-later

// "Alleen puntentotaal" exams (F-37, PLAN-2 decision 99), mirrored from
// `maatwerk-core::total_exam`: a regular toets with `structureMode: 'total'` and exactly the
// questions P (normal), B (bonus) and D (diag), none with an RTTI category. Grades need no
// change: an empty `rtti` counts in no category, bonus and diag follow the grade rules.

import type { Exam, Question, QuestionKind } from './types';

export const TOTAL_MODE = 'total';

/** The first app version that knows total exams (core `TOTAL_EXAM_MIN_APP_VERSION`). */
export const TOTAL_EXAM_MIN_APP_VERSION = '0.40.0';

/** The question ids of a total exam, in order, with their kind. */
export const TOTAL_QUESTIONS: readonly (readonly [string, QuestionKind])[] = [
  ['P', 'normal'],
  ['B', 'bonus'],
  ['D', 'diag'],
];

type ExamLike = { structureMode?: unknown; kind?: unknown; questions?: unknown };

/** Whether an exam (or any JSON value) is a total exam. */
export function isTotalExam(exam: unknown): boolean {
  return (exam as ExamLike | null | undefined)?.structureMode === TOTAL_MODE;
}

/**
 * Whether a question must be entered for a student's scores to be complete. Every question of an
 * ordinary exam; only P of a total exam: bonus and diag. points are often left empty.
 */
export function isRequiredQuestion(exam: unknown, q: Pick<Question, 'id'>): boolean {
  return !isTotalExam(exam) || q.id === 'P';
}

/**
 * Whether a student's scores for `exam` have any entry, and whether every required question has
 * one ("N" counts as an entry). `entered(q, i)` says whether question `i` has an entry. The one
 * completeness rule of the score modal, its group line and the exam card (review 47 n2).
 */
export function entryState(
  exam: Pick<Exam, 'questions' | 'structureMode'>,
  entered: (q: Question, i: number) => boolean,
): { any: boolean; complete: boolean } {
  let any = false;
  let complete = true;
  exam.questions.forEach((q, i) => {
    if (entered(q, i)) any = true;
    else if (isRequiredQuestion(exam, q)) complete = false;
  });
  return { any, complete };
}

/** The three questions of a total exam with these maxima. */
export function totalQuestions(points: number, bonus = 0, diag = 0): Question[] {
  const max = [points, bonus, diag];
  return TOTAL_QUESTIONS.map(([id, kind], i) => ({ id, max_points: max[i] ?? 0, rtti: '', kind }));
}

/** The maxima P, B, D of a total exam (0 for a missing question). */
export function totalMaxima(exam: Pick<Exam, 'questions'>): [number, number, number] {
  const max = (id: string) => Number(exam.questions.find((q) => q.id === id)?.max_points) || 0;
  return [max('P'), max('B'), max('D')];
}

function questionFits(q: unknown, id: string, kind: QuestionKind): boolean {
  if (typeof q !== 'object' || q === null) return false;
  const o = q as Record<string, unknown>;
  const kindOk = o.kind === undefined || o.kind === null ? kind === 'normal' : o.kind === kind;
  const rttiOk = o.rtti === undefined || o.rtti === null || o.rtti === '';
  const max = o.max_points;
  const maxOk = typeof max === 'number' && Number.isFinite(max) && max >= 0;
  return o.id === id && kindOk && rttiOk && maxOk;
}

/** Why a total exam is malformed (Dutch, as the core says it); null when fine or not total. */
export function totalExamProblem(value: unknown): string | null {
  if (!isTotalExam(value)) return null;
  const exam = value as ExamLike;
  if (exam.kind === 'po') return 'Een PO kan geen toets met alleen een puntentotaal zijn.';
  const qs = Array.isArray(exam.questions) ? (exam.questions as unknown[]) : [];
  const ok =
    qs.length === TOTAL_QUESTIONS.length &&
    TOTAL_QUESTIONS.every(([id, kind], i) => questionFits(qs[i], id, kind));
  return ok
    ? null
    : 'Een toets met alleen een puntentotaal heeft precies de vragen P, B, D (punten, bonus, ' +
        'diagnostisch), zonder RTTI.';
}

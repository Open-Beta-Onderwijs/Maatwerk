// SPDX-License-Identifier: AGPL-3.0-or-later

// Resits and the attempt that counts. The rules are in Rust (crates/maatwerk-grades, ADR-0011,
// decision 8); this file gives them types and joins the answers back to the UI's objects.

import { coreCall } from './core';
import { hasGradeData, recordFor } from './grades';
import { forGrading, isPo, rubricOf } from './po';
import type { Exam, Niveau, Override, PoGrading, QuestionScores, ScoreRecord } from './types';

/** One attempt in a student's history (getStudentHistory). */
export interface HistoryEntry {
  exam: Exam & { academic_year?: string };
  questionScores: QuestionScores;
  override?: Override;
  /** A PO's `po[examId]`: its bonus/malus lines count (decision 28). */
  po?: PoGrading;
  /** Which of two marks counts (M6 decision 80); absent: the lower level. */
  niveau?: Niveau;
}

/** The best attempt of one student for a parent exam and its resits. */
export interface BestEntry {
  examId: string;
  exam: Exam;
  questionScores: QuestionScores;
  override?: Override;
  po?: PoGrading;
  grade: number;
}

/** Resits of `parentId` among `exams`, by attempt number. */
export function resitsOf<E extends Exam>(exams: E[], parentId: string): E[] {
  return exams
    .filter((e) => e.parent_id === parentId)
    .sort((a, b) => (a.attempt ?? 1) - (b.attempt ?? 1));
}

/** A test with every attempt, by id (the rules' `families`). */
export interface Family {
  head: string;
  /** The head first, then by attempt number; a resit of a resit too (decision 223). */
  attempts: string[];
  /** The original is gone: the head is a resit. */
  orphan: boolean;
}

/** The families of one year's exams: the originals in order, orphan resits last. */
export const families = (exams: readonly Exam[]): Family[] =>
  coreCall(
    'families',
    exams.map(({ id, parent_id, attempt }) => ({ id, parent_id, attempt })),
  );

/**
 * The first attempt of the toets, which says for each attempt whether it is an SE-toets or diagnostic
 * (as `se_average` and grade rule 32). `exams`: with their school year; a family is within one.
 */
export function originals(exams: readonly HistoryEntry['exam'][]) {
  type YearExam = HistoryEntry['exam'];
  const key = (e: YearExam, id = e.id) => `${e.academic_year ?? ''} ${id}`;
  const head = new Map<string, YearExam>();
  for (const year of new Set(exams.map((e) => e.academic_year))) {
    const ofYear = exams.filter((e) => e.academic_year === year);
    const byId = new Map(ofYear.map((e) => [e.id, e]));
    for (const f of families(ofYear))
      for (const id of f.attempts) head.set(key(ofYear[0]!, id), byId.get(f.head)!);
  }
  return (e: YearExam): YearExam => head.get(key(e)) ?? e;
}

/** The attempt that counts, of one student in a batch (bestAttemptMany). */
export interface BestGrade {
  exam: Exam;
  grade: number;
}

/**
 * bestAttempt's attempt and grade for many students in one call into the rules (perf hotfix
 * 0.24.1); records without data for any attempt are not sent. `niveaus`: per record the level whose
 * marks count (M6 decision 76); absent: of two marks the lower level.
 */
export function bestAttemptMany(
  recs: readonly (ScoreRecord | null | undefined)[],
  attempts: Exam[],
  niveaus?: readonly (Niveau | undefined)[],
): (BestGrade | null)[] {
  const out: (BestGrade | null)[] = recs.map(() => null);
  const send: number[] = [];
  recs.forEach((rec, i) => {
    if (attempts.some((e) => hasGradeData(rec, e.id))) send.push(i);
  });
  if (!send.length) return out;
  const answers = coreCall<({ examId: string; grade: number } | null)[]>(
    'bestAttemptMany',
    send.map((i) => recordFor(recs[i], attempts)),
    attempts.map(forGrading),
    niveaus && send.map((i) => niveaus[i] ?? null),
  );
  const byId = new Map(attempts.map((e) => [e.id, e]));
  send.forEach((i, k) => {
    const best = answers[k];
    const exam = best && byId.get(best.examId);
    if (best && exam) out[i] = { exam, grade: best.grade };
  });
  return out;
}

/**
 * The attempt with the highest grade (override included) among `attempts` (the parent first, then
 * its resits); the earliest wins a tie. Null when no attempt has a grade. `niveau`: the level whose
 * marks count; absent: of two marks the lower level.
 */
export function bestAttempt(
  rec: ScoreRecord | null | undefined,
  attempts: Exam[],
  niveau?: Niveau,
): BestEntry | null {
  // Without scores or an override no attempt has a grade: no trip into the rules.
  if (!attempts.some((e) => hasGradeData(rec, e.id))) return null;
  const best = coreCall<{ examId: string; grade: number } | null>(
    'bestAttempt',
    recordFor(rec, attempts),
    attempts.map(forGrading),
    niveau,
  );
  const exam = best && attempts.find((e) => e.id === best.examId);
  if (!best || !exam) return null;
  const questionScores: QuestionScores = {};
  // A PO's scores are per rubric category (step 22), a test's per question.
  const ids = isPo(exam)
    ? (rubricOf(exam)?.categories ?? []).map((c) => c.id)
    : exam.questions.map((q) => q.id);
  for (const id of ids) {
    const v = rec?.scores?.[exam.id]?.[id];
    if (v !== undefined) questionScores[id] = v;
  }
  return {
    ...best,
    exam,
    questionScores,
    override: rec?.overrides?.[exam.id],
    po: rec?.po?.[exam.id],
  };
}

/** History order: school year, then volgnummer. */
export function compareHistory(a: HistoryEntry, b: HistoryEntry): number {
  const ycmp = (a.exam.academic_year ?? '').localeCompare(b.exam.academic_year ?? '');
  return ycmp !== 0 ? ycmp : (a.exam.volgnummer ?? 0) - (b.exam.volgnummer ?? 0);
}

/**
 * The attempt that counts per test, in history order. A test in which nothing has a grade keeps
 * its earliest attempt, so it stays in the student's list. `exams`: the tests of all years (with
 * their `academic_year`), only needed to follow a resit of a resit that is not in the history.
 */
export function resolveBestAttempts<H extends HistoryEntry>(
  history: H[],
  exams: HistoryEntry['exam'][] = [],
): H[] {
  const graded = history.map((h) => ({ ...h, exam: forGrading(h.exam) }));
  return coreCall<number[]>('resolveBestAttempts', graded, exams.map(forGrading)).map(
    (i) => history[i]!,
  );
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// "Alleen puntentotaal" exams (step 47, decision 99): the shape rule, mirroring
// `maatwerk_core::total_exam`.

import { describe, expect, it } from 'vitest';
import { calcResults } from './grades';
import { cascadeStructure, questionLabel, STRUCTURE_OPTIONS } from './question-structure';
import { isTotalExam, totalExamProblem, totalMaxima, totalQuestions } from './total-exam';
import type { Exam, QuestionScores } from './types';

function totalExam(id = 'pt-1', mode = 'total'): Exam {
  return {
    id,
    title: 'Puntentoets',
    subject: 'nat',
    kind: 'toets',
    structureMode: mode,
    n_term: 1,
    questions: totalQuestions(28, 4, 5),
  };
}

describe('total exam shape', () => {
  it('builds P, B, D without RTTI and reads their maxima back', () => {
    const exam = totalExam();
    expect(exam.questions).toEqual([
      { id: 'P', max_points: 28, rtti: '', kind: 'normal' },
      { id: 'B', max_points: 4, rtti: '', kind: 'bonus' },
      { id: 'D', max_points: 5, rtti: '', kind: 'diag' },
    ]);
    expect(isTotalExam(exam)).toBe(true);
    expect(totalExamProblem(exam)).toBeNull();
    expect(totalMaxima(exam)).toEqual([28, 4, 5]);
    expect(isTotalExam({ structureMode: 'roman' })).toBe(false);
    expect(totalExamProblem({ structureMode: 'roman', questions: [] })).toBeNull();
  });

  // Review 47 n5: as the core, a P without `kind` (normal) or `rtti` is fine.
  it('accepts a P without kind or rtti', () => {
    const e = totalExam();
    delete (e.questions[0] as { kind?: unknown }).kind;
    delete (e.questions[0] as { rtti?: unknown }).rtti;
    expect(totalExamProblem(e)).toBeNull();
  });

  it('refuses other questions, an RTTI tag, a wrong kind and a PO', () => {
    const bad = (mutate: (e: Exam) => void) => {
      const e = totalExam();
      mutate(e);
      return totalExamProblem(e);
    };
    expect(bad((e) => e.questions.pop())).toMatch(/precies de vragen P, B, D/);
    expect(bad((e) => (e.questions[0]!.rtti = 'R'))).not.toBeNull();
    expect(bad((e) => (e.questions[1]!.kind = 'normal'))).not.toBeNull();
    expect(bad((e) => e.questions.reverse())).not.toBeNull();
    expect(bad((e) => (e.questions[0]!.max_points = -1))).not.toBeNull();
    expect(bad((e) => (e.kind = 'po'))).toMatch(/PO/);
  });

  it('grades as the same three questions with RTTI NVT', () => {
    const today = { ...totalExam(), structureMode: 'roman' };
    today.questions = today.questions.map((q) => (q.id === 'P' ? { ...q, rtti: 'T1' } : q));
    const cases: QuestionScores[] = [{ P: 14 }, { P: 20, B: 3 }, { B: 3 }, { D: 5 }, { P: 'N' }];
    for (const scores of cases) {
      const ours = calcResults(totalExam(), scores);
      const theirs = calcResults(today, scores);
      expect(ours.grade).toBe(theirs.grade);
      expect(ours.scored).toBe(theirs.scored);
      expect([ours.R, ours.T1, ours.T2, ours.I]).toEqual(['NVT', 'NVT', 'NVT', 'NVT']);
    }
  });
});

describe('total exam structure', () => {
  it('is the last structure option, labels P, B, D and never gets sections', () => {
    expect(STRUCTURE_OPTIONS.at(-1)).toEqual({
      value: 'total',
      label: 'Alleen puntentotaal (geen losse opgaven en vragen)',
    });
    const qs = totalQuestions(28, 4, 0);
    cascadeStructure(qs, [1, null, null], 'total');
    expect(qs.map((q) => questionLabel(q, 'total'))).toEqual(['P', 'B', 'D']);
    expect(qs.some((q) => 'section' in q || 'number' in q)).toBe(false);
  });
});

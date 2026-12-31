// SPDX-License-Identifier: AGPL-3.0-or-later

// Two marks reach the UI (M6 decision 50). The rules are tested in
// crates/maatwerk-grades/tests/twee_cijfers.rs; the numbers are toets K of M6.2-rules.md.

import { describe, expect, it } from 'vitest';
import { bestAttempt, resolveBestAttempts, type HistoryEntry } from './attempts';
import { gradeAt, niveausMany, niveauSeenAs, schoolsoortNiveaus } from './cijfer-niveaus';
import { calcResults } from './grades';
import { trend, yearAverage } from './statistics';
import type { Exam } from './types';

const toets = (id: string, havo: number, vwo: number, extra: Partial<Exam> = {}): Exam => ({
  id,
  n_term: 1,
  norm: {
    methode: 'cesuur',
    apart: { havo: { percentage: havo, cijfer: 5.5 }, vwo: { percentage: vwo, cijfer: 5.5 } },
  },
  questions: [{ id: 'q1', max_points: 40, rtti: 'R' }],
  ...extra,
});
const K = toets('k', 50, 60);
const HERKANSING = toets('k2', 60, 65, { parent_id: 'k', attempt: 2 });
const EEN: Exam = { id: 'een', n_term: 1, questions: K.questions };

describe('two marks', () => {
  it('are in the results, and the level chooses one', () => {
    const res = calcResults(K, { q1: 26 });
    expect(res.cijfers?.map((c) => [c.niveau, c.grade])).toEqual([
      ['havo', 6.9],
      ['vwo', 6.1],
    ]);
    expect(res.grade).toBe(6.9);
    expect([gradeAt(res, undefined), gradeAt(res, 'vmbo'), gradeAt(res, 'vwo')]).toEqual([
      6.9, 6.9, 6.1,
    ]);

    const one = calcResults(EEN, { q1: 24 });
    expect(one).not.toHaveProperty('cijfers');
    expect(gradeAt(one, 'vwo')).toBe(6.4);
  });

  it('have each their own best attempt, average and trend', () => {
    const rec = { scores: { k: { q1: 22 }, k2: { q1: 24 } } };
    const exams = [K, HERKANSING];
    expect(bestAttempt(rec, exams, 'havo')).toMatchObject({ examId: 'k', grade: 6 });
    expect(bestAttempt(rec, exams, 'vwo')).toMatchObject({ examId: 'k2', grade: 5.2 });
    expect([yearAverage(exams, rec, 'havo'), yearAverage(exams, rec, 'vwo')]).toEqual([6, 5.2]);
    expect(trend(exams, rec, undefined, 'vwo')?.last).toBe(5.2);
    const history = (niveau: HistoryEntry['niveau']): HistoryEntry[] => [
      { exam: K, questionScores: { q1: 22 }, niveau },
      { exam: HERKANSING, questionScores: { q1: 24 }, niveau },
    ];
    expect(resolveBestAttempts(history('havo'))[0]!.exam.id).toBe('k');
    expect(resolveBestAttempts(history('vwo'))[0]!.exam.id).toBe('k2');
  });

  it('follow the classes of the student', () => {
    const groups = [{ schoolsoort: ['Havo', 'Vwo'], student_ids: ['a'] }];
    const students = [{ id: 'a' }, { id: 'b', schoolsoort: ['Vwo'] }];
    expect(niveausMany(students, groups, [K, EEN])).toEqual([
      { gemiddelden: ['havo', 'vwo'], cijfers: [['havo', 'vwo'], []] },
      { gemiddelden: ['vwo'], cijfers: [['vwo'], []] },
    ]);
    expect(schoolsoortNiveaus(['Gymnasium', 'Havo'])).toEqual(['havo', 'vwo']);
    expect(niveauSeenAs(['havo', 'vwo'], 'vmbo')).toBe('havo');
    expect(niveauSeenAs([], 'vwo')).toBeNull();
  });
});

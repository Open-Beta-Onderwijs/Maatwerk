// SPDX-License-Identifier: AGPL-3.0-or-later

// Ultrareview 1.0 U7: the profile gives the grade rules the tests of every year, so a resit of a
// resit the student did not make is still an attempt at the original (decision 223).

import { describe, expect, it, vi } from 'vitest';
import type { Exam } from '../../domain/types';

const YEAR = '2025-2026';
const exam = (id: string, over: Partial<Exam> = {}): Exam =>
  ({
    id,
    title: id,
    subject: 'nat',
    jaarlaag: '4',
    n_term: 1,
    questions: [{ id: 'q1', max_points: 10, rtti: 'R' }],
    ...over,
  }) as unknown as Exam;
const exams = [
  exam('t'),
  exam('h1', { parent_id: 't', attempt: 2 }),
  exam('h2', { parent_id: 'h1', attempt: 3 }),
];
const made = (id: string, points: number) => ({
  exam: { ...exams.find((e) => e.id === id)!, academic_year: YEAR },
  questionScores: { q1: points },
});

vi.mock('../../store', () => ({
  Store: {
    getStudents: async () => [{ id: 's1', stamklas: '4a' }],
    getStudentHistory: async () => [made('t', 4), made('h2', 8)], // never made h1
    listYearsSync: () => [YEAR],
    getExamsSync: () => exams,
    getStudentScores: async () => null,
    getObservatiesSync: () => [],
  },
}));

import { loadProfile } from './data';

describe('loadProfile', () => {
  it('counts the original and a resit of a resit once', async () => {
    const d = await loadProfile('s1', YEAR);
    expect(d?.attempts.map((t) => t.exam.id)).toEqual(['t', 'h2']);
    expect(d?.counted.map((t) => t.exam.id)).toEqual(['h2']);
  });
});

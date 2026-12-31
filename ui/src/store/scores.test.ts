// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import type { Exam, ScoreRecord } from '../domain/types';
import { examResultsMemo } from './scores';

// Review M6.2 m2: the score window changes the exam on a copy, as it does with `n_term`.
it('the results follow another cijferbepaling or taxonomie on the same exam', () => {
  const exam = {
    id: 'e',
    n_term: 1,
    questions: [{ id: 'q', max_points: 40, rtti: '', niveau: 'I' }],
  } as unknown as Exam;
  const rec = { scores: { e: { q: 24 } } } as unknown as ScoreRecord;
  const first = examResultsMemo(rec, exam);
  expect(first?.grade).toBe(6.4);
  expect(examResultsMemo(rec, exam)).toBe(first);
  exam.norm = { methode: 'goed', punten: 4 };
  expect(examResultsMemo(rec, exam)?.grade).toBe(6);
  // In place too: only the values change.
  exam.norm.punten = 5;
  expect(examResultsMemo(rec, exam)?.grade).toBe(4.8);
  exam.taxonomie = 'obit';
  expect(examResultsMemo(rec, exam)?.niveaus?.length).toBe(4);
});

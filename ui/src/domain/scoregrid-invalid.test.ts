// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { invalidScoreIds } from './scoregrid';

// The Toetsen card's "ongeldige score" warning reads stored scores as the score grid does
// (user, 2026-12-11: the card warned where the grid showed nothing wrong).
describe('invalidScoreIds', () => {
  const exam = {
    questions: [
      { id: 'q1', max_points: 2 },
      { id: 'q2', max_points: 3 },
      { id: 'q3', max_points: 4 },
    ],
  } as Parameters<typeof invalidScoreIds>[0];

  it('accepts what the grid accepts: N (stored "N" or null), a decimal comma, 0 to max', () => {
    expect(invalidScoreIds(exam, { q1: 'N', q2: null, q3: 4 })).toEqual([]);
    expect(invalidScoreIds(exam, { q1: '2,0', q2: '1.5', q3: 0 })).toEqual([]);
    expect(invalidScoreIds(exam, { q1: 'n', q2: ' 3 ' })).toEqual([]);
  });

  it('names text, negative and over-the-maximum scores, in question order', () => {
    expect(invalidScoreIds(exam, { q3: 5, q1: 'abc', q2: 2 })).toEqual(['q1', 'q3']);
    expect(invalidScoreIds(exam, { q2: -1 })).toEqual(['q2']);
  });

  it('leaves out questions without a score and scores of other questions', () => {
    expect(invalidScoreIds(exam, { q1: '', qx: 'abc' })).toEqual([]);
  });
});

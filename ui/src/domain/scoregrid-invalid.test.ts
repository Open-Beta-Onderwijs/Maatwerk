// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { invalidScoreIds } from './scoregrid';

// The Toetsen card's "ongeldige score" warning and the grid read a stored score by the same rule,
// the crate's (user, 2026-12-11: the card warned about a stored "2,0" the grid counted as 2;
// decision 192: the crate now reads the comma too).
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
    // Stored over the max (decision 192 stores it as a number), as text the same.
    expect(invalidScoreIds(exam, { q1: 3, q2: '3,5', q3: '1,5,0' })).toEqual(['q1', 'q2', 'q3']);
  });

  it('leaves out questions without a score and scores of other questions', () => {
    expect(invalidScoreIds(exam, { q1: '', qx: 'abc' })).toEqual([]);
  });
});

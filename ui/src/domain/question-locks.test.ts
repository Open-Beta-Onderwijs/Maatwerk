// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { highestEntered, maxRefusal } from './question-locks';

const q = (id: string, max_points: number) => ({ id, max_points });
const e1 = { id: 'e1', questions: [q('q1', 4), q('q2', 2), q('q3', 2)] };

describe('highestEntered', () => {
  it('takes the highest number per question of this exam; N, blanks and other exams skip', () => {
    const recs = [
      { scores: { e1: { q1: 2, q2: null, q3: 0 }, e2: { q1: 9 } } },
      { scores: { e1: { q1: 3.5, q2: 1 } } },
      null,
      {},
      { scores: { e1: { q1: 'x' } } },
    ];
    expect(highestEntered(recs, e1)).toEqual({ q1: 3.5, q2: 1, q3: 0 });
    expect(highestEntered(recs, { id: 'e3', questions: [] })).toEqual({});
  });

  // Decision 194 (user, 2026-12-11, review 53e m2-1): only valid scores lock the max. A typo
  // over the max (stored as a number since decision 192) must not block a raise; a numeric text
  // counts as the crate reads it.
  it('counts only scores valid for the current max, as the grade rules read them', () => {
    const recs = [
      { scores: { e1: { q1: 15, q2: '1,5', q3: '3' } } },
      { scores: { e1: { q1: 1 } } },
    ];
    expect(highestEntered(recs, e1)).toEqual({ q1: 1, q2: 1.5 });
  });
});

describe('maxRefusal', () => {
  const highest = { q1: 3.5, q2: 0 };
  it('refuses a max below an entered score, with a decimal comma', () => {
    expect(maxRefusal(highest, 'q1', 3)).toBe(
      'Er is al een score van 3,5 ingevoerd voor deze vraag: het maximum kan niet lager.',
    );
  });
  it('allows the same, a higher max, and questions without scores', () => {
    expect(maxRefusal(highest, 'q1', 4)).toBeNull();
    expect(maxRefusal(highest, 'q2', 0)).toBeNull();
    expect(maxRefusal(highest, 'q9', 0)).toBeNull();
  });
});

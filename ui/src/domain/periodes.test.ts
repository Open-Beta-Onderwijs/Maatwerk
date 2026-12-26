// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { aantalPeriodes, hogerePeriodes, periodeKeuzes } from './periodes';

describe('the periodes of the school (M5 decision 49)', () => {
  it('are 1 to 5, and 5 without the setting or with one it does not know', () => {
    expect([1, 2, 3, 4, 5].map((periodes) => aantalPeriodes({ periodes }))).toEqual([
      1, 2, 3, 4, 5,
    ]);
    for (const x of [null, {}, { periodes: 6 }, { periodes: 0 }, { periodes: '4' }])
      expect(aantalPeriodes(x)).toBe(5);
  });
  it('a higher periode that is in use stays a choice', () => {
    expect(periodeKeuzes(4)).toEqual([1, 2, 3, 4]);
    expect(periodeKeuzes(2, ['5', 1, null, '', undefined, 4])).toEqual([1, 2, 4, 5]);
    expect(hogerePeriodes(3, ['3', '4', 4])).toEqual([4]);
  });
});

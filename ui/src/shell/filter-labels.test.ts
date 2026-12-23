// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { matchesJaarlaag, sectieOptions, vakOptions } from './filter-labels';

const set = (...keys: string[]) => new Set(keys);

describe('filter labels', () => {
  it('the secties by name; the vakken only of a sectie with several', () => {
    expect(sectieOptions().map((o) => o.label)).toEqual([
      'Biologie',
      'Natuurkunde',
      'Scheikunde',
      'Wiskunde',
    ]);
    expect(vakOptions('wi').map((o) => o.key)).toEqual(['x-wisob', '1024', '1025', '1026', '1027']);
    expect(vakOptions('nat')).toEqual([]);
    expect(vakOptions(null)).toEqual([]);
  });
});

describe('matchesJaarlaag', () => {
  it('lets items without jaarlagen through', () => {
    expect(matchesJaarlaag([], set())).toBe(true);
    expect(matchesJaarlaag(undefined, set())).toBe(true);
  });

  it('matches any selected klas, numbers too', () => {
    expect(matchesJaarlaag([3, 4], set('4'))).toBe(true);
    expect(matchesJaarlaag(['3'], set('4'))).toBe(false);
  });
});

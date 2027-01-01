// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { markOf, sameMarkOf, sameOverride, withMark } from './overrides';

const HV = ['havo', 'vwo'] as const;
const a = { cijfer: 7, berekend: 5.5 };
const b = { cijfer: 6, berekend: 4.8 };

describe('an overwritten grade per mark (M6 decisions 51 and 79)', () => {
  it('one mark: as it always was', () => {
    expect(withMark(undefined, null, a, [])).toEqual(a);
    expect(withMark(a, null, undefined, [])).toBeUndefined();
    expect(markOf(a, null)).toEqual(a);
    expect(markOf(undefined, null)).toBeUndefined();
  });

  it('two marks: the other one stays', () => {
    const one = withMark(undefined, 'vwo', b, HV);
    expect(one).toEqual({ apart: { vwo: b } });
    expect(markOf(one, 'havo')).toBeUndefined();
    const two = withMark(one, 'havo', a, HV);
    expect(two).toEqual({ apart: { havo: a, vwo: b } });
    expect(withMark(two, 'havo', undefined, HV)).toEqual({ apart: { vwo: b } });
    expect(withMark(one, 'vwo', undefined, HV)).toBeUndefined();
  });

  it('a grade of when there was one mark counts for both, until one changes', () => {
    expect([markOf(a, 'havo'), markOf(a, 'vwo')]).toEqual([a, a]);
    expect(withMark(a, 'vwo', b, HV)).toEqual({ apart: { havo: a, vwo: b } });
    expect(withMark(a, 'vwo', undefined, HV)).toEqual({ apart: { havo: a } });
  });

  it('the same mark, and the same in the file', () => {
    const apart = { apart: { havo: a, vwo: a } };
    expect(sameMarkOf(a, apart, 'havo')).toBe(true);
    expect(sameOverride(a, apart)).toBe(false);
    expect(sameOverride(apart, { apart: { havo: a, vwo: { ...a } } })).toBe(true);
    expect(sameOverride(apart, { apart: { havo: a, vwo: b } })).toBe(false);
    expect(sameOverride(undefined, null)).toBe(true);
    expect(sameOverride(a, { ...a, berekend: null })).toBe(false);
  });
});

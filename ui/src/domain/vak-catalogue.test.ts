// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { VakSchool } from './vakken';
import { placeVak, removeVak, renameVak } from './vak-catalogue';

const vak = (naam: string) => ({ naam, jaarlagen: ['4'], schoolsoorten: ['Vwo'] });
const school = (): VakSchool =>
  ({
    vakken: { 'x-a': vak('A'), 'x-b': vak('B'), 'x-c': vak('C') },
    secties: {
      een: { vakken: ['x-a', 'x-b'], taxonomie: { 'x-a': 'obit', 'x-b': 'bloom' } },
      twee: { vakken: ['x-c'] },
    },
  }) as unknown as VakSchool;

const taxonomie = (s: VakSchool) =>
  Object.fromEntries(Object.entries(s.secties!).map(([key, x]) => [key, x!.taxonomie]));

describe('"Staat voorop" per vak (M6 decision 86)', () => {
  it('moves along to another sectie', () => {
    const moved = placeVak(school(), 'x-a', 'twee');
    expect(taxonomie(moved)).toEqual({ een: { 'x-b': 'bloom' }, twee: { 'x-a': 'obit' } });
    const both = placeVak(moved, 'x-b', 'twee');
    expect(both.secties!.een).not.toHaveProperty('taxonomie');
    expect(taxonomie(both).twee).toEqual({ 'x-a': 'obit', 'x-b': 'bloom' });
    expect(placeVak(both, 'x-c', 'een').secties!.een).not.toHaveProperty('taxonomie');
  });

  it('goes with the vak, and follows its code', () => {
    expect(taxonomie(removeVak(school(), 'x-a'))).toEqual({
      een: { 'x-b': 'bloom' },
      twee: undefined,
    });
    expect(taxonomie(renameVak(school(), 'x-a', 'x-z')).een).toEqual({
      'x-z': 'obit',
      'x-b': 'bloom',
    });
    expect(renameVak(school(), 'x-c', 'x-z').secties!.twee).not.toHaveProperty('taxonomie');
  });
});

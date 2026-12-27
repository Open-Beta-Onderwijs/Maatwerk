// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { bouwVan } from './bouw';
import { SCHOOLSOORTEN } from './schoolsoort';

describe('onderbouw and bovenbouw (M5 decision 173)', () => {
  const bouwen = (...soorten: (readonly string[])[]) =>
    ['1', '2', '3', '4', '5', '6'].map((j) => bouwVan(j, ...soorten)?.[0]).join('');

  it('vmbo is cut between klas 2 and 3, every other schoolsoort between 3 and 4', () => {
    const per = Object.fromEntries(SCHOOLSOORTEN.map((s) => [s, bouwen([s])]));
    expect(per).toEqual({
      'Vmbo-bb': 'oobbbb',
      'Vmbo-kb': 'oobbbb',
      'Vmbo-gl': 'oobbbb',
      'Vmbo-tl': 'oobbbb',
      Havo: 'ooobbb',
      Vwo: 'ooobbb',
      Gymnasium: 'ooobbb',
    });
  });

  it('the first that is known decides; none at all is 1-3 and 4-6', () => {
    expect(bouwen(['Havo'], ['Vmbo-tl'])).toBe('ooobbb');
    expect(bouwen(['Vmbo-gl'], ['Havo'])).toBe('oobbbb');
    expect(bouwen([], ['Vmbo-tl'])).toBe('oobbbb');
    expect(bouwen([], [])).toBe('ooobbb');
    expect(bouwen()).toBe('ooobbb');
  });

  it('several schoolsoorten: vmbo only when all of them are', () => {
    expect(bouwen(['Vmbo-gl', 'Vmbo-tl'])).toBe('oobbbb');
    expect(bouwen(['Vmbo-tl', 'Havo'])).toBe('ooobbb');
  });

  it('without a jaarlaag of 1 to 6 there is none', () => {
    expect(['', '0', '7', null, undefined].map((j) => bouwVan(j, ['Vwo']))).toEqual(
      Array(5).fill(null),
    );
    expect(bouwVan(3, ['Vmbo-bb'])).toBe('bovenbouw');
  });
});

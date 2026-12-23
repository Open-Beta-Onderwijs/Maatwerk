// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { fitVakken } from './fit-vakken';

// Ten pixels a character.
const measure = (text: string) => text.length * 10;
const VAKKEN = ['Biologie', 'Natuurkunde', 'Scheikunde', 'Wiskunde A'];

describe('fitVakken (M3 decision 89)', () => {
  it('leaves a line that fits alone', () => {
    const full = 'Havo · Biologie, Natuurkunde, Scheikunde, Wiskunde A';
    expect(fitVakken('Havo', VAKKEN, full.length * 10, measure)).toBeNull();
    expect(fitVakken('Havo', VAKKEN, full.length * 10 - 1, measure)).toEqual({
      text: 'Havo · Biologie, Natuurkunde, Scheikunde',
      rest: '+1',
    });
  });

  it('keeps as many names as fit beside the count', () => {
    // "Havo · Biologie" (150) + 4 + "+3" (20).
    expect(fitVakken('Havo', VAKKEN, 174, measure)).toEqual({
      text: 'Havo · Biologie',
      rest: '+3',
    });
  });

  it('counts all of them when no name fits', () => {
    expect(fitVakken('Havo', VAKKEN, 173, measure)).toEqual({ text: 'Havo', rest: '+4 vakken' });
    expect(fitVakken('', VAKKEN, 50, measure)).toEqual({ text: '', rest: '4 vakken' });
  });
});

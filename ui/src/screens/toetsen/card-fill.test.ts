// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The numbers of a toets card, with one mark and with two (M6 decision 63, board 165).

import { describe, expect, it } from 'vitest';
import { cardFill } from './card-fill';
import type { CardNumbers } from './card-model';

const dom = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};
const tekst = (html: string, sel: string) =>
  [...dom(html).querySelectorAll(sel)].map((e) => e.textContent);
const numbers = (over: Partial<CardNumbers>): CardNumbers => ({
  grades: [5, 7],
  obs: new Map(),
  ...over,
});

describe('cardFill', () => {
  it('one mark: no level and no fade', () => {
    const f = cardFill(numbers({}), false, false);
    expect(f.count).toBe('2 leerlingen');
    expect(dom(f.avg).textContent).toBe('6,0 ± 1,01 onvoldoende (50%)');
    expect(dom(f.avg + f.hist).querySelector('.g-swap')).toBeNull();
    expect(dom(f.avg).querySelector('b[data-color]')).not.toBeNull();
    expect(dom(cardFill(numbers({}), false, true).avg).querySelector('b[data-color]')).toBeNull();
  });

  it('without grades', () => {
    const f = cardFill(numbers({ grades: [] }), false, false);
    expect(dom(f.avg).textContent).toBe('—nog geen cijfers');
  });

  it('two marks: the numbers of each, and the count when it differs', () => {
    const f = cardFill(
      numbers({
        perNiveau: [
          { niveau: 'havo', grades: [5, 7] },
          { niveau: 'vwo', grades: [4, 5, 9] },
        ],
      }),
      true,
      false,
    );
    expect(tekst(f.avg, '.g-swap > [aria-hidden] .tcard-fail')).toEqual([
      'havo · 1 onvoldoende (50%)',
      'vwo · 2 onvoldoendes (67%)',
    ]);
    expect(tekst(f.avg, '.g-swap-still > *')).toEqual([
      'havo 6,0 ± 1,0 · 1 onvoldoende (50%)',
      'vwo 6,0 ± 2,2 · 2 onvoldoendes (67%)',
    ]);
    expect(tekst(f.count, '.g-swap > *')).toEqual([
      'beste poging · 2 leerlingen',
      'beste poging · 3 leerlingen',
      'havo 2 · vwo 3',
    ]);
    expect(dom(f.hist).querySelectorAll('.tcard-hist')).toHaveLength(2);
  });

  it('only the one mark that someone has', () => {
    const f = cardFill(
      numbers({
        perNiveau: [
          { niveau: 'havo', grades: [] },
          { niveau: 'vwo', grades: [8] },
        ],
      }),
      false,
      false,
    );
    expect(f.count).toBe('1 leerling');
    expect(dom(f.avg).textContent).toMatch(/^8,0.*0 onvoldoendes \(0%\)$/);
  });
});

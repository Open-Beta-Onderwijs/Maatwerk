// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The line with the onvoldoendes in its three lengths (M6 decisions 97 and 98). The widths themselves are
// tested in a browser: e2e/overviews-niveaus.spec.ts.

import { describe, expect, it } from 'vitest';
import { eersteStap, inkortbaar } from './krap';

const draw = (text: string) => {
  const el = document.createElement('p');
  el.innerHTML = inkortbaar(text);
  return el;
};

describe('inkortbaar', () => {
  it('keeps the full words as the text, and has the short ones with their step', () => {
    const el = draw('havo: 1 onvoldoende (17%) · vwo: 3 onvoldoendes (50%)');
    expect(el.textContent).toBe('havo: 1 onvoldoende (17%) · vwo: 3 onvoldoendes (50%)');
    const kort = [...el.querySelectorAll<HTMLElement>('.kort')];
    expect(kort.map((k) => [k.textContent, k.dataset.kort, k.dataset.stap])).toEqual([
      ['havo', 'h', '2'],
      ['onvoldoende', 'onv.', '1'],
      ['vwo', 'v', '2'],
      ['onvoldoendes', 'onv.', '1'],
    ]);
  });

  it('keeps the capital of a heading, and leaves vmbo: its letter is that of vwo', () => {
    expect(draw('Havo').querySelector<HTMLElement>('.kort')!.dataset.kort).toBe('H');
    expect(draw('vmbo').querySelector('.kort')).toBeNull();
  });

  it('escapes the rest', () => {
    expect(draw('<b>havo</b>').textContent).toBe('<b>havo</b>');
  });
});

it('takes the first step that fits, and the shortest when none does', () => {
  expect(eersteStap(() => true)).toBe(0);
  expect(eersteStap((s) => s > 0)).toBe(1);
  expect(eersteStap(() => false)).toBe(2);
});

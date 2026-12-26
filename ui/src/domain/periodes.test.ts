// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  aantalPeriodes,
  blijftStaan,
  hogerePeriodes,
  laagsteUitleg,
  periodeKeuzes,
  verlaagReden,
} from './periodes';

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

describe('fewer periodes (M5 decision 134)', () => {
  const u = (toetsen: number, po = 0, eerder = 0, hoofdstukken = 0) => ({
    toetsen,
    po,
    eerder,
    hoofdstukken,
  });
  it('is not possible below a toets or PO of this school year or later', () => {
    const gebruik = { 3: u(1), 5: u(0, 0, 4, 2) };
    expect([5, 4, 3].map((n) => verlaagReden(5, n, gebruik))).toEqual([null, null, null]);
    expect(verlaagReden(5, 2, gebruik)).toBe(
      "Het aantal periodes kan niet naar 2: er staan toetsen of PO's van dit schooljaar of later " +
        'in een periode die dan vervalt (periode 3: 1 toets).',
    );
    expect(verlaagReden(4, 1, { 2: u(0, 1), 3: u(2, 1) })).toContain(
      '(periode 2: 1 PO; periode 3: 2 toetsen en 1 PO)',
    );
    expect(verlaagReden(3, 5, gebruik)).toBeNull();
  });
  it('says what is the lowest, and why', () => {
    expect(laagsteUitleg(5, { 3: u(1), 2: u(5) })).toBe(
      'Minder dan 3 kan niet: in periode 3 staat 1 toets van dit schooljaar of later.',
    );
    expect(laagsteUitleg(5, { 4: u(2, 1) })).toContain('in periode 4 staan 2 toetsen en 1 PO van');
    // 1 is the lowest anyway.
    expect(laagsteUitleg(5, { 1: u(9), 4: u(0, 0, 3, 3) })).toBeNull();
    // One above the number (a colleague on 1.3) does not hold the ones below.
    expect(laagsteUitleg(3, { 5: u(1) })).toBeNull();
  });
  it('is for core to decide while the use is unknown, and the line says so', () => {
    expect(verlaagReden(4, 3, null)).toBeNull();
    expect(laagsteUitleg(4, null)).toMatch(/Bij het opslaan wordt gecontroleerd/);
  });
  it('says how much stays above the number', () => {
    const gebruik = { 3: u(0, 0, 1, 2), 5: u(0, 0, 1) };
    expect(blijftStaan(2, gebruik)).toBe(
      "Boven periode 2 staan 2 hoofdstukken en 2 toetsen en PO's van eerdere schooljaren. " +
        'Die blijven daar staan en blijven zichtbaar.',
    );
    expect(blijftStaan(3, gebruik)).toContain('staat 1 toets of PO van eerdere schooljaren. Dat');
    expect(blijftStaan(5, gebruik)).toBeNull();
    expect(blijftStaan(2, null)).toBeNull();
    // Of this year, above the present number (Maatwerk 1.3 always shows 5).
    expect(blijftStaan(3, { ...gebruik, 5: u(2, 1, 1) })).toContain(
      'staan 2 toetsen, 1 PO en 1 toets of PO van eerdere schooljaren.',
    );
  });
});

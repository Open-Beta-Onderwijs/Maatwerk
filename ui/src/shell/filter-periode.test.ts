// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { groupFor, type GroupInputs } from './filter-groups';
import {
  KLAS_OPTIONS,
  matchesPeriode,
  PERIODE_OPTIONS,
  WI_JAARLAAG_OPTIONS,
} from './filter-labels';

const inputs = (wi: boolean): GroupInputs => ({
  state: {
    adminSubject: null,
    schoolsoorten: new Set(),
    jaarlagen: new Set(),
    klassen: new Set(),
    periodes: new Set(['2']),
    eigenOnly: false,
    observaties: null,
    alleVakken: false,
    toetstype: 'alle',
  },
  schoolsoortOptions: [],
  jaarlaagOpts: wi ? WI_JAARLAAG_OPTIONS : KLAS_OPTIONS,
  observatieOptions: [],
  allObservatieKeys: [],
});

describe('Toetsen filters (user, 2026-12-10)', () => {
  it('wiskunde names its groups Subvak and Jaarlaag, the other vakken Jaarlaag', () => {
    expect(groupFor('jaarlaag', 'toetsen', inputs(true))?.legend).toBe('Subvak');
    expect(groupFor('klas', 'toetsen', inputs(true))?.legend).toBe('Jaarlaag');
    expect(groupFor('jaarlaag', 'toetsen', inputs(false))?.legend).toBe('Jaarlaag');
  });

  it('has a Periode group with periodes 1-5 and Zonder periode', () => {
    const g = groupFor('periode', 'toetsen', inputs(false));
    expect(g?.legend).toBe('Periode');
    expect(PERIODE_OPTIONS.map((o) => o.label)).toEqual([
      'Periode 1',
      'Periode 2',
      'Periode 3',
      'Periode 4',
      'Periode 5',
      'Zonder periode',
    ]);
  });

  it('filters on the periode; none counts as Zonder periode', () => {
    const only2 = new Set(['2']);
    expect(matchesPeriode('2', only2)).toBe(true);
    expect(matchesPeriode(2, only2)).toBe(true);
    expect(matchesPeriode('3', only2)).toBe(false);
    expect(matchesPeriode(null, only2)).toBe(false);
    expect(matchesPeriode('', new Set(['geen']))).toBe(true);
    // An imported periode outside 1-5 is no option and never filtered out.
    expect(matchesPeriode('7', only2)).toBe(true);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { groupFor, type GroupInputs } from './filter-groups';
import { matchesPeriode, PERIODE_OPTIONS, vakOptions } from './filter-labels';
import { tabGroups } from './filter-tabs';

const inputs = (sectie: string): GroupInputs => ({
  state: {
    adminSubject: null,
    schoolsoorten: new Set(),
    jaarlagen: new Set(),
    vakken: new Set(),
    periodes: new Set(['2']),
    eigenOnly: false,
    observaties: null,
    alleVakken: false,
    toetstype: 'alle',
  },
  schoolsoortOptions: [],
  vakOpts: vakOptions(sectie),
  observatieOptions: [],
  tab: tabGroups('toetsen', sectie),
  allObservatieKeys: [],
});

describe('Toetsen filters (user, 2026-12-10)', () => {
  it('a sectie with several vakken has a group for them, every sectie Jaarlaag', () => {
    expect(groupFor('subvak', 'toetsen', inputs('wi'))?.legend).toBe('Vak');
    expect(groupFor('subvak', 'toetsen', inputs('nat'))).toBeNull();
    expect(groupFor('jaarlaag', 'toetsen', inputs('wi'))?.legend).toBe('Jaarlaag');
    expect(groupFor('jaarlaag', 'toetsen', inputs('nat'))?.legend).toBe('Jaarlaag');
  });

  it('has a Periode group with periodes 1-5 and Zonder periode', () => {
    const g = groupFor('periode', 'toetsen', inputs('nat'));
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

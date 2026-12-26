// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { matchesPeriodes, ZONDER_ONDERWERP } from '../../shell/filter-labels';
import {
  ZONDER_OBSERVATIE,
  filterOpdrachten,
  matchesOnderwerp,
  matchesSchoolsoort,
  matchesVak,
  type OpdFilters,
} from './filter';

describe('Opdrachten filters (review 34 m6)', () => {
  it('schoolsoort: one ticked is enough; none set always passes', () => {
    const ticked = new Set(['Havo']);
    expect(matchesSchoolsoort({ schoolsoort: ['Vwo', 'Havo'] }, ticked)).toBe(true);
    expect(matchesSchoolsoort({ schoolsoort: ['Vwo'] }, ticked)).toBe(false);
    expect(matchesSchoolsoort({ schoolsoort: [] }, ticked)).toBe(true);
    expect(matchesSchoolsoort({}, new Set())).toBe(true);
  });

  it('vak: a sectie takes every vak of it; no filter passes', () => {
    expect(matchesVak({ vakken: ['1025'] }, 'wi', false)).toBe(true);
    expect(matchesVak({ vakken: ['wi'] }, 'wi', false)).toBe(true);
    expect(matchesVak({ vakken: ['1023'] }, 'wi', false)).toBe(false);
    expect(matchesVak({ vakken: ['1023', '1018'] }, 'bio', false)).toBe(true);
    expect(matchesVak({ vakken: ['1024'] }, 'nat', false)).toBe(false);
    expect(matchesVak({ vakken: ['1023'] }, null, false)).toBe(true);
  });

  it("decision 137: an opdracht without a vak is the admin's only", () => {
    expect(matchesVak({ vakken: [] }, 'nat', false)).toBe(false);
    expect(matchesVak({}, null, false)).toBe(false);
    expect(matchesVak({ vakken: [] }, null, true)).toBe(true);
    expect(matchesVak({ vakken: [] }, 'nat', true)).toBe(true);
  });

  it('all filters together, with the observatie filter', () => {
    const list = [
      { id: '1', schoolsoort: ['Havo'], jaarlagen: [3], vakken: ['1023'], observaties: ['o1'] },
      { id: '2', schoolsoort: ['Vwo'], jaarlagen: [3], vakken: ['1023'] },
      { id: '3', schoolsoort: ['Havo'], jaarlagen: [5], vakken: ['1023'], observaties: ['o2'] },
      { id: '4', schoolsoort: ['Havo'], jaarlagen: [3], vakken: ['1018'], observaties: ['o1'] },
      { id: '5' },
    ];
    const f: OpdFilters = {
      schoolsoort: new Set(['Havo']),
      subject: 'nat',
      admin: true,
      jaarlaag: (jl) => !jl?.length || jl.includes(3),
      observaties: null,
    };
    const ids = (o: Partial<OpdFilters> = {}) =>
      filterOpdrachten(list, { ...f, ...o }).map((x) => x.id);
    expect(ids()).toEqual(['1', '5']);
    expect(ids({ observaties: new Set(['o1']) })).toEqual(['1']);
    expect(ids({ observaties: new Set(['o9']) })).toEqual([]);
    expect(ids({ subject: null })).toEqual(['1', '4', '5']);
  });

  it('decision 137: "Zonder observatie" lets unlinked opdrachten through', () => {
    const list = [
      { id: 'a', vakken: ['1023'], observaties: ['o1'] },
      { id: 'b', vakken: ['1023'], observaties: [] },
      { id: 'c', vakken: ['1023'] },
    ];
    const f: OpdFilters = {
      schoolsoort: new Set(),
      subject: 'nat',
      admin: false,
      jaarlaag: () => true,
      observaties: null,
    };
    const ids = (obs: string[] | null) =>
      filterOpdrachten(list, { ...f, observaties: obs && new Set(obs) }).map((x) => x.id);
    expect(ids(null)).toEqual(['a', 'b', 'c']);
    expect(ids([ZONDER_OBSERVATIE])).toEqual(['b', 'c']);
    expect(ids(['o1'])).toEqual(['a']);
    expect(ids(['o1', ZONDER_OBSERVATIE])).toEqual(['a', 'b', 'c']);
    expect(ids([])).toEqual([]);
  });

  it('onderwerp: one ticked is enough; without any only with "Zonder onderwerp" (M5.8)', () => {
    expect(matchesOnderwerp(['a', 'b'], new Set(['b']))).toBe(true);
    expect(matchesOnderwerp(['a'], new Set(['b', ZONDER_ONDERWERP]))).toBe(false);
    expect(matchesOnderwerp([], new Set(['b']))).toBe(false);
    expect(matchesOnderwerp([], new Set([ZONDER_ONDERWERP]))).toBe(true);
    expect(matchesOnderwerp([], null)).toBe(true);
  });

  it('periode of the leerlijn: one ticked is enough; in none only with "Zonder periode"', () => {
    expect(matchesPeriodes(new Set([1, 2]), new Set(['2']))).toBe(true);
    expect(matchesPeriodes(new Set([1]), new Set(['2', 'geen']))).toBe(false);
    expect(matchesPeriodes(new Set(), new Set(['2']))).toBe(false);
    expect(matchesPeriodes(new Set(), new Set(['geen']))).toBe(true);
    expect(matchesPeriodes(new Set(), null)).toBe(true);
  });

  it('the jaarlaag filter gets the vakken too (decision 138)', () => {
    const seen: unknown[] = [];
    filterOpdrachten([{ id: 'x', jaarlagen: [4], vakken: ['1025'] }], {
      schoolsoort: new Set(),
      subject: null,
      admin: true,
      jaarlaag: (jl, vakken) => {
        seen.push([jl, vakken]);
        return true;
      },
      observaties: null,
    });
    expect(seen).toEqual([[[4], ['1025']]]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { filterOpdrachten, matchesSchoolsoort, matchesVak, type OpdFilters } from './filter';

describe('Opdrachten filters (review 34 m6)', () => {
  it('schoolsoort: one ticked is enough; none set always passes', () => {
    const ticked = new Set(['Havo']);
    expect(matchesSchoolsoort({ schoolsoort: ['Vwo', 'Havo'] }, ticked)).toBe(true);
    expect(matchesSchoolsoort({ schoolsoort: ['Vwo'] }, ticked)).toBe(false);
    expect(matchesSchoolsoort({ schoolsoort: [] }, ticked)).toBe(true);
    expect(matchesSchoolsoort({}, new Set())).toBe(true);
  });

  it('vak: wi takes every wis* vak; no filter or no vakken passes', () => {
    expect(matchesVak({ vakken: ['wisb'] }, 'wi')).toBe(true);
    expect(matchesVak({ vakken: ['nat'] }, 'wi')).toBe(false);
    expect(matchesVak({ vakken: ['nat', 'bio'] }, 'bio')).toBe(true);
    expect(matchesVak({ vakken: ['wisa'] }, 'nat')).toBe(false);
    expect(matchesVak({ vakken: [] }, 'nat')).toBe(true);
    expect(matchesVak({ vakken: ['nat'] }, null)).toBe(true);
  });

  it('all filters together, with the observatie filter', () => {
    const list = [
      { id: '1', schoolsoort: ['Havo'], jaarlagen: [3], vakken: ['nat'], observaties: ['o1'] },
      { id: '2', schoolsoort: ['Vwo'], jaarlagen: [3], vakken: ['nat'] },
      { id: '3', schoolsoort: ['Havo'], jaarlagen: [5], vakken: ['nat'], observaties: ['o2'] },
      { id: '4', schoolsoort: ['Havo'], jaarlagen: [3], vakken: ['bio'], observaties: ['o1'] },
      { id: '5' },
    ];
    const f: OpdFilters = {
      schoolsoort: new Set(['Havo']),
      subject: 'nat',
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
});

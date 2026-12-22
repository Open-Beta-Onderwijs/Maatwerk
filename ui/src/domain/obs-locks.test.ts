// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { lockAll, obsLockedValues, obsUsageOf } from './obs-locks';

// The cases of maatwerk-core `locks::tests::a_linked_observatie_keeps_what_its_tests_and_rubrics_use`
// and `a_test_keeps_one_of_its_vakken`.
describe('obsLockedValues (maatwerk-core::locks::guard_obs)', () => {
  const scope = {
    jaarlagen: ['3', '4'],
    schoolsoort: ['havo', 'vwo'],
    subjects: ['1023', '1018'],
  };

  it('locks what a linked test uses, nothing else', () => {
    const links = { tests: [{ jaarlaag: 3, schoolsoort: ['havo'], subject: 'nat' }], rubrics: [] };
    expect(obsLockedValues(links, scope)).toEqual({
      jaarlagen: ['3'],
      schoolsoort: ['havo'],
      vakken: ['1023'],
    });
  });

  it('locks what a linked rubric uses', () => {
    const links = {
      tests: [],
      rubrics: [{ jaarlagen: ['4', '5'], schoolsoort: ['vwo'], subject: 'bio' }],
    };
    expect(obsLockedValues(links, scope)).toEqual({
      jaarlagen: ['4'],
      schoolsoort: ['vwo'],
      vakken: ['1018'],
    });
  });

  it('locks nothing without links, or for a link that already did not fit', () => {
    expect(obsLockedValues({ tests: [], rubrics: [] }, scope)).toEqual({
      jaarlagen: [],
      schoolsoort: [],
      vakken: [],
    });
    const misfit = {
      tests: [{ jaarlaag: '6', schoolsoort: ['vmbo'], subject: 'schk' }],
      rubrics: [],
    };
    expect(obsLockedValues(misfit, scope)).toEqual({ jaarlagen: [], schoolsoort: [], vakken: [] });
  });

  it('an empty schoolsoort (all) has nothing to lock', () => {
    const links = {
      tests: [{ jaarlaag: '3', schoolsoort: ['havo'], subject: 'nat' }],
      rubrics: [],
    };
    expect(obsLockedValues(links, { ...scope, schoolsoort: [] }).schoolsoort).toEqual([]);
  });

  it('a wiskunde test without vakken keeps the last vak of the sectie, whichever it is', () => {
    const links = { tests: [{ jaarlaag: '3', schoolsoort: [], subject: 'wi' }], rubrics: [] };
    const wi = { jaarlagen: ['3'], schoolsoort: [], subjects: ['x-wisob', '1024'] };
    expect(obsLockedValues(links, wi).vakken).toEqual([]);
    expect(obsLockedValues(links, wi, { ...wi, subjects: ['1024'] }).vakken).toEqual(['1024']);
    expect(obsLockedValues(links, wi, { ...wi, subjects: ['x-wisob', '1023'] }).vakken).toEqual([
      'x-wisob',
    ]);
    // Without a vak of wiskunde to start with, the link already did not fit.
    expect(obsLockedValues(links, { ...wi, subjects: ['1023'] }).vakken).toEqual([]);
  });
});

describe('unreadable data (review 37 m2)', () => {
  it('lockAll locks every saved value', () => {
    const scope = { jaarlagen: ['1', '2'], schoolsoort: ['Mavo'], subjects: ['1023', '1018'] };
    expect(obsLockedValues(lockAll(scope), scope)).toEqual({
      jaarlagen: ['1', '2'],
      schoolsoort: ['Mavo'],
      vakken: ['1023', '1018'],
    });
  });
});

// As maatwerk-core `locks::usage::tests::decision_217_the_usage_names_scopes_of_every_vak_only`.
describe('obsUsageOf (maatwerk-core::locks::usage, decision 217)', () => {
  it('names the scopes of every linked test and rubric, nothing else', () => {
    const u = obsUsageOf(
      [
        {
          id: 't-bio',
          title: 'Geheim',
          subject: 'bio',
          jaarlaag: 4,
          schoolsoort: ['Havo'],
          obs_ids: ['o1'],
        },
        { id: 't-nat', subject: 'nat', jaarlaag: '3', obs_ids: ['o1', 'o2', 'o2'] },
      ] as never[],
      [
        {
          id: 'r',
          naam: 'Verslag',
          subject: 'bio',
          schoolsoort: ['Vwo'],
          jaarlagen: ['5'],
          obs_ids: [],
          categories: [{ obs_ids: ['o3'] }],
        },
      ] as never[],
    );
    expect(u.complete).toBe(true);
    expect(u.usage.o1?.tests).toHaveLength(2);
    expect(u.usage.o2?.tests).toEqual([
      { jaarlaag: '3', schoolsoort: [], subject: 'nat', vakken: [] },
    ]);
    expect(u.usage.o3?.rubrics).toEqual([
      { jaarlagen: ['5'], schoolsoort: ['Vwo'], subject: 'bio' },
    ]);
    const text = JSON.stringify(u);
    for (const secret of ['Geheim', 't-bio', 'Verslag']) expect(text).not.toContain(secret);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Exam, Opdracht } from '../../domain/types';
import { obsCardHtml, obsDeleteBlock, obsSharedDeleteBlock, obsUse, type ObsFields } from './card';
import { filterObservaties, type ObsFilters } from './filter';
import { useTestSchool } from '../../../tests/test-school';

useTestSchool();

const exam = (id: string, obs: string[], parent?: string) =>
  ({ id, obs_ids: obs, ...(parent ? { parent_id: parent } : {}) }) as unknown as Exam;

describe('obsUse', () => {
  const use = obsUse(
    [exam('t1', ['a', 'b']), exam('t2', ['a', 'a']), exam('t1-h', ['a', 'b'], 't1')],
    [
      { id: 'o1', naam: 'Zwaartekracht', observaties: ['a'] },
      { id: 'o2', naam: 'Atomen', observaties: ['a', 'c'] },
    ] as Opdracht[],
  );

  it('counts tests once each, resits with their original', () => {
    expect(use('a').tests).toBe(2);
    expect(use('b').tests).toBe(1);
    expect(use('c').tests).toBe(0);
  });

  it('lists the linked opdrachten alphabetically', () => {
    expect(use('a').opdrachten).toEqual(['Atomen', 'Zwaartekracht']);
    expect(use('x')).toEqual({ tests: 0, opdrachten: [] });
  });
});

describe('obsDeleteBlock', () => {
  it('keeps the rule of today: a test first, then a rubric', () => {
    expect(obsDeleteBlock(true, true)).toMatch(/toets/);
    expect(obsDeleteBlock(false, true)).toMatch(/rubric/);
    expect(obsDeleteBlock(false, false)).toBeNull();
  });

  it('blocks on linked opdrachten too and names them (edit-locks.md decision 13)', () => {
    expect(obsDeleteBlock(false, false, [])).toBeNull();
    expect(obsDeleteBlock(false, false, ['Breuken', 'Eenheden'])).toBe(
      'Deze observatie is gekoppeld aan opdrachten en kan dus niet worden verwijderd: Breuken, Eenheden.',
    );
    expect(obsDeleteBlock(false, false, ['Breuken'])).toMatch(/opdracht en .*: Breuken\.$/);
    expect(obsDeleteBlock(true, false, ['Breuken'])).toMatch(/toets/);
  });
});

describe('obsCardHtml', () => {
  const o: ObsFields = {
    id: 'obs-1',
    naam: 'Rekenfout <x>',
    icon: '🧮',
    uitleg: 'Verkeerd uitgerekend.',
    schoolsoort: ['Havo', 'Vwo'],
    jaarlagen: [4, 5],
    toetstypes: ['toets', 'po'],
    subjects: ['1023'],
  };
  const all = (html: string, cls: string) =>
    [...html.matchAll(new RegExp(`class="${cls}"[^>]*>([^<]*)<`, 'g'))].map((m) => m[1]);

  it('shows the pills, jaarlagen and use', () => {
    const html = obsCardHtml(o, { tests: 1, opdrachten: ['Atomen', 'Machten'] });
    expect(html).toContain('data-action="edit-obs" data-id="obs-1">Rekenfout &lt;x&gt;</button>');
    expect(all(html, 'icard-pill icard-pill--(?:toets|po)')).toEqual(['Toets', 'PO']);
    expect(all(html, 'icard-jl icard-jl--on')).toEqual(['4', '5']);
    expect(all(html, 'icard-meta')).toEqual(['Havo, Vwo · Natuurkunde']);
    // The toetstype pills sit in the footer, before the jaarlagen.
    expect(html.indexOf('icard-pill--po')).toBeGreaterThan(html.indexOf('icard-foot'));
    expect(html.indexOf('icard-pill--po')).toBeLessThan(html.indexOf('icard-jls'));
    expect(all(html, 'icard-use')).toEqual(['1 toets', '· 2 opdrachten']);
    expect(html).toContain('title="Gekoppelde opdrachten: Atomen, Machten"');
  });

  // Review 34 m6: names and icons with < and " stay text.
  it('escapes the icon and the names of the linked opdrachten', () => {
    const html = obsCardHtml(
      { ...o, icon: '<b>"' },
      { tests: 0, opdrachten: ['A "quote"', '<img src=x>'] },
    );
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('title="Gekoppelde opdrachten: A &quot;quote&quot;, &lt;img src=x&gt;"');
  });

  it('says "nog niet gebruikt" when nothing links it', () => {
    const html = obsCardHtml({ ...o, toetstypes: ['toets'] }, { tests: 0, opdrachten: [] });
    expect(all(html, 'icard-use')).toEqual(['nog niet gebruikt']);
    expect(all(html, 'icard-pill icard-pill--(?:toets|po)')).toEqual(['Toets']);
  });
});

describe('filterObservaties', () => {
  const list: ObsFields[] = [
    { id: '1', naam: 'beta', toetstypes: ['po'], schoolsoort: ['Havo'], jaarlagen: [4] },
    { id: '2', naam: 'Alfa', toetstypes: ['toets'], schoolsoort: ['Vwo'], jaarlagen: [2] },
    { id: '3', naam: 'gamma', toetstypes: ['toets'], subjects: ['1023'] },
  ];
  const base: ObsFilters = {
    toetstype: 'alle',
    schoolsoort: new Set(['Havo', 'Vwo']),
    jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
    vak: null,
    ownGroups: null,
  };
  const ids = (f: Partial<ObsFilters>) =>
    filterObservaties(list, { ...base, ...f }).map((o) => o.id);

  it('sorts by name, case-insensitive', () => {
    expect(ids({})).toEqual(['2', '1', '3']);
  });

  it('filters on toetstype, schoolsoort and jaarlaag; empty fields pass', () => {
    expect(ids({ toetstype: 'po' })).toEqual(['1']);
    expect(ids({ toetstype: 'toets' })).toEqual(['2', '3']);
    expect(ids({ schoolsoort: new Set(['Vwo']) })).toEqual(['2', '3']);
    expect(ids({ jaarlagen: new Set(['4']) })).toEqual(['1', '3']);
  });

  it('decision 138: the vak chips match on the vakken, else on the jaarlaag', () => {
    const wiList: ObsFields[] = [
      { id: 'a', naam: 'a', subjects: ['1025'], jaarlagen: [4] },
      { id: 'b', naam: 'b', subjects: ['1024', 'x-wisob'], jaarlagen: [3, 4] },
      { id: 'c', naam: 'c', subjects: [], jaarlagen: [5] },
    ];
    const wiIds = (...on: string[]) =>
      filterObservaties(wiList, { ...base, vak: { sectie: 'wi', on: new Set(on) } }).map(
        (o) => o.id,
      );
    expect(wiIds('1025')).toEqual(['a', 'c']);
    expect(wiIds('1024')).toEqual(['b', 'c']);
    expect(wiIds('x-wisob')).toEqual(['b']);
    expect(wiIds()).toEqual([]);
  });

  it('eigen groepen: vak, schoolsoort and jaarlaag of one of the groups', () => {
    const own = [{ subject: 'nat', vak: '1023', schoolsoort: ['Havo'], jaarlaag: 4 }];
    const withSubject = list.map((o) => ({ ...o, subjects: ['1023'] }));
    expect(filterObservaties(withSubject, { ...base, ownGroups: own }).map((o) => o.id)).toEqual([
      '1',
    ]);
  });
});

describe('obsSharedDeleteBlock (decision 219, as rights::access)', () => {
  it('a teacher deletes an observatie of the own vak alone; the admin any', () => {
    expect(obsSharedDeleteBlock(['1023'], 'nat', false)).toBeNull();
    expect(obsSharedDeleteBlock(['1025', 'x-wisob'], 'wi', false)).toBeNull();
    expect(obsSharedDeleteBlock(['1023', '1028'], 'nat', false)).toMatch(
      /ook bij een andere sectie/,
    );
    expect(obsSharedDeleteBlock(['1018'], 'nat', false)).toMatch(/bij een ander vak/);
    expect(obsSharedDeleteBlock([], 'nat', false)).toMatch(/bij een ander vak/);
    expect(obsSharedDeleteBlock(['1023', '1028'], null, true)).toBeNull();
  });
});

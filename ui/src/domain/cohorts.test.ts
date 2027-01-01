// SPDX-License-Identifier: AGPL-3.0-or-later

import { beforeAll, describe, expect, it } from 'vitest';
import { useTestSchool } from '../../tests/test-school';
import { arrangeCards, cohortCardNumbers, cohortKey, cohortsOf, type CohortGroup } from './cohorts';
import { classVak } from './category-sections';
import type { VakNumbers } from './numbers';
import { statsOfAverages } from './statistics';

let n = 0;
function g(name: string, jaarlaag: number, extra: Partial<CohortGroup> = {}): CohortGroup {
  return {
    id: name,
    name,
    subject: 'nat',
    jaarlaag,
    schoolsoort: ['Havo', 'Vwo'],
    student_ids: [`s${++n}`, `s${++n}`],
    ...extra,
  };
}

const names = (items: ReturnType<typeof arrangeCards>) =>
  items.map((i) => (i.kind === 'cohort' ? `[${i.cohort.title}]` : i.group.name));

beforeAll(useTestSchool);

describe('cohorts (decisions 161, 173, 174; M3 decision 49)', () => {
  it('one card per jaarlaag first; a jaarlaag with one class gets none', () => {
    const all = [g('1b', 1), g('1a', 1), g('2a', 2), g('1c', 1)];
    const cohorts = cohortsOf(all);
    expect(names(arrangeCards(all, cohorts))).toEqual(['[Havo / vwo 1]', '1a', '1b', '1c', '2a']);
    const c = [...cohorts.values()][0]!;
    expect(c.groups.map((x) => x.name)).toEqual(['1a', '1b', '1c']);
    expect(c.studentIds).toHaveLength(6);
  });

  it('counts all classes, also those filtered out; a cohort with none shown has no card', () => {
    const all = [g('1a', 1), g('1b', 1), g('2a', 2), g('2b', 2)];
    const cohorts = cohortsOf(all);
    // Eigen groepen: only 1a is shown; the card still counts 1a and 1b.
    const items = arrangeCards([all[0]!], cohorts);
    expect(names(items)).toEqual(['[Havo / vwo 1]', '1a']);
    const first = items[0]!;
    expect(first.kind === 'cohort' && first.cohort.groups).toHaveLength(2);
  });

  it('one card per schoolsoort', () => {
    const all = [
      g('4v1', 4, { schoolsoort: ['Vwo'] }),
      g('4h1', 4, { schoolsoort: ['Havo'] }),
      g('4h2', 4, { schoolsoort: ['Havo'] }),
      g('4v2', 4, { schoolsoort: ['Vwo'] }),
      g('4x', 4, { schoolsoort: ['Gymnasium'] }),
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual([
      '[Havo 4]',
      '4h1',
      '4h2',
      '[Vwo 4]',
      '4v1',
      '4v2',
      '4x',
    ]);
  });

  it('wiskunde: per vak in the order of the sectie, an unknown vak last without a card', () => {
    const wi = (name: string, vak?: string) =>
      g(name, 4, { subject: 'wi', schoolsoort: ['Havo'], vak });
    const all = [
      wi('4wisb7', '1025'),
      wi('4awi'),
      wi('4wisa2', '1024'),
      wi('4wisd4', '1027'),
      wi('4wisb3', '1025'),
      wi('4wisc5', '1026'),
      wi('4bwi'),
      wi('4wisa1', '1024'),
      wi('4wisd6', '1027'),
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual([
      '[Havo 4 wiskunde A]',
      '4wisa1',
      '4wisa2',
      '[Havo 4 wiskunde B]',
      '4wisb3',
      '4wisb7',
      '4wisc5',
      '[Havo 4 wiskunde D]',
      '4wisd4',
      '4wisd6',
      '4awi',
      '4bwi',
    ]);
    expect(classVak(all[1]!)).toBe('unknown');
    expect(cohortKey(all[1]!)).toBeNull();
  });

  it('wiskunde onderbouw has one vak: one card for the jaarlaag', () => {
    const all = [g('2wi1', 2, { subject: 'wi', vak: 'x-wisob' }), g('2wi2', 2, { subject: 'wi' })];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual(['[Havo / vwo 2]', '2wi1', '2wi2']);
    // The admin over all secties: the vak too, as in the heading (review M3.6 m1).
    const [cohort] = cohortsOf(all, { everySectie: true }).values();
    expect(cohort!.title).toBe('Havo / vwo 2 wiskunde onderbouw');
  });

  it('a combination is one cohort: schoolsoort, vak, name', () => {
    const wi = (name: string, vak: string, soort: string) =>
      g(name, 4, { subject: 'wi', schoolsoort: [soort], vak });
    const all = [
      wi('4v wisc1', '1026', 'Vwo'),
      wi('4g wisa1', '1024', 'Gymnasium'),
      wi('4v wisa2', '1024', 'Vwo'),
      wi('4v wisa1', '1024', 'Vwo'),
      wi('4h wisa1', '1024', 'Havo'),
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual([
      '4h wisa1',
      '[Vwo & gymnasium 4 wiskunde A & wiskunde C]',
      '4v wisa1',
      '4v wisa2',
      '4v wisc1',
      '4g wisa1',
    ]);
  });

  it('a student in two classes of a cohort counts once', () => {
    const all = [g('1a', 1, { student_ids: ['x', 'y'] }), g('1b', 1, { student_ids: ['y', 'z'] })];
    expect([...cohortsOf(all).values()][0]!.studentIds).toEqual(['x', 'y', 'z']);
  });
});

describe('cohortCardNumbers', () => {
  const fmt = { methode: 'afronden', decimalen: 1 } as const;
  const shown = (raw: number) => ({ raw, shown: raw, fails: raw < 5.5 });
  const numbers = {
    year: '2026-2027',
    vak: 'nat',
    formats: { r: fmt, se: fmt },
    students: {
      a: { average: shown(4.24), se: null },
      b: { average: shown(6.8), se: null },
      c: { average: shown(7.25), se: null },
      d: { average: null, se: null },
    },
    exams: {},
    summaries: {},
    groups: { '1a': { upper: false }, '1b': { upper: false } },
  } as unknown as VakNumbers;

  it('the stats of every student of the cohort together, from the crate', () => {
    const all = [g('1a', 1, { student_ids: ['a', 'b'] }), g('1b', 1, { student_ids: ['c', 'd'] })];
    const c = [...cohortsOf(all).values()][0]!;
    const out = cohortCardNumbers(c, numbers);
    expect(out.year).toEqual(statsOfAverages([4.24, 6.8, 7.25], fmt));
    expect(out.year?.fails).toBeCloseTo(33.3, 0);
    expect(out.yearHistogram).not.toBeNull();
    expect(out.se).toBeNull();
  });

  it('the SE averages from klas 4, on the vmbo from klas 3 (M5 decision 176)', () => {
    const met = { ...numbers, students: { a: { average: shown(6), se: shown(7.1) } } };
    const se = (jaarlaag: number, ...schoolsoort: string[]) => {
      const all = ['x', 'y'].map((n) => g(n, jaarlaag, { schoolsoort, student_ids: ['a'] }));
      const c = [...cohortsOf(all).values()][0]!;
      return cohortCardNumbers(c, met as unknown as VakNumbers).se?.mean ?? null;
    };
    expect([se(2, 'Vmbo-tl'), se(3, 'Vmbo-tl'), se(3, 'Havo'), se(4, 'Havo')]).toEqual([
      ...[null, 7.1, null, 7.1],
    ]);
    expect(se(3, 'Vmbo-tl', 'Havo')).toBeNull();
  });

  // M3 decision 53: never one average over both vakken.
  it('a combination: each student with the average of the vak of their class', () => {
    const wi = (name: string, vak: string, ids: string[]) =>
      g(name, 5, { subject: 'wi', schoolsoort: ['Vwo'], vak, student_ids: ids });
    const own = (raw: number) => ({ average: shown(raw), trend: null, se: null });
    const both = {
      ...numbers,
      vak: 'wi',
      groups: {},
      byVak: {
        '1024': { a: own(7), b: own(6) },
        '1026': { b: own(9), c: own(5) },
      },
    } as unknown as VakNumbers;
    // Older data has b in both: they count once, in the first class.
    const all = [wi('5v wisc1', '1026', ['b', 'c']), wi('5v wisa1', '1024', ['a', 'b'])];
    const c = [...cohortsOf(all).values()][0]!;
    expect(c.studentIds).toEqual(['a', 'b', 'c']);
    expect(cohortCardNumbers(c, both).year).toEqual(statsOfAverages([7, 6, 5], fmt));
  });

  it('both averages of a mixed jaarlaag, over every student (M6 decision 84)', () => {
    const at = (niveau: string, raw: number) => ({ niveau, average: shown(raw), trend: null });
    const twee = {
      ...numbers,
      students: {
        a: { average: shown(6), se: null, perNiveau: [at('havo', 6), at('vwo', 5)] },
        b: { average: shown(7), se: null },
      },
      groups: {
        '1a': { perNiveau: [{ niveau: 'havo' }, { niveau: 'vwo' }] },
        '1b': {},
      },
    } as unknown as VakNumbers;
    const all = [g('1a', 1, { student_ids: ['a'] }), g('1b', 1, { student_ids: ['b'] })];
    const out = cohortCardNumbers([...cohortsOf(all).values()][0]!, twee);
    expect(out.perNiveau?.map((p) => [p.niveau, p.year])).toEqual([
      ['havo', statsOfAverages([6, 7], fmt)],
      ['vwo', statsOfAverages([5, 7], fmt)],
    ]);
    expect(out.year).toEqual(out.perNiveau![0]!.year);
  });
});

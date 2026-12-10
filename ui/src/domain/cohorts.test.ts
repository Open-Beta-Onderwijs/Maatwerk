// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  arrangeCards,
  cohortCardNumbers,
  cohortKey,
  cohortsOf,
  variantOf,
  type CohortGroup,
} from './cohorts';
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

describe('cohorts (decisions 161, 173, 174)', () => {
  it('one card per jaarlaag first; a jaarlaag with one class gets none', () => {
    const all = [g('1b', 1), g('1a', 1), g('2a', 2), g('1c', 1)];
    const cohorts = cohortsOf(all);
    expect(names(arrangeCards(all, cohorts))).toEqual(['[Jaarlaag 1]', '1a', '1b', '1c', '2a']);
    const c = [...cohorts.values()][0]!;
    expect(c.groups.map((x) => x.name)).toEqual(['1a', '1b', '1c']);
    expect(c.studentIds).toHaveLength(6);
  });

  it('counts all classes, also those filtered out; a cohort with none shown has no card', () => {
    const all = [g('1a', 1), g('1b', 1), g('2a', 2), g('2b', 2)];
    const cohorts = cohortsOf(all);
    // Eigen groepen: only 1a is shown; the card still counts 1a and 1b.
    const items = arrangeCards([all[0]!], cohorts);
    expect(names(items)).toEqual(['[Jaarlaag 1]', '1a']);
    const first = items[0]!;
    expect(first.kind === 'cohort' && first.cohort.groups).toHaveLength(2);
  });

  it('one card per schoolsoort, the schoolsoort in the title when the jaarlaag has several', () => {
    const all = [
      g('4v1', 4, { schoolsoort: ['Vwo'] }),
      g('4h1', 4, { schoolsoort: ['Havo'] }),
      g('4h2', 4, { schoolsoort: ['Havo'] }),
      g('4v2', 4, { schoolsoort: ['Vwo'] }),
      g('4x', 4, { schoolsoort: ['Gymnasium'] }),
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual([
      '[Jaarlaag 4 · Havo]',
      '4h1',
      '4h2',
      '[Jaarlaag 4 · Vwo]',
      '4v1',
      '4v2',
      '4x',
    ]);
  });

  it('wiskunde: per variant A-D, an unknown variant last without a card', () => {
    const wi = (name: string, subcategory?: string) =>
      g(name, 4, { subject: 'wi', schoolsoort: ['Havo'], subcategory });
    const all = [
      wi('4wisb7', 'wisb'),
      wi('4awi'),
      wi('4wisa2', 'wisa'),
      wi('4wisd4', 'wisd'),
      wi('4wisb3', 'wisb'),
      wi('4wisc5', 'wisc'),
      wi('4bwi'),
      wi('4wisa1', 'wisa'),
      wi('4wisd6'), // the variant from the name
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual([
      '[4 wiskunde A]',
      '4wisa1',
      '4wisa2',
      '[4 wiskunde B]',
      '4wisb3',
      '4wisb7',
      '4wisc5',
      '[4 wiskunde D]',
      '4wisd4',
      '4wisd6',
      '4awi',
      '4bwi',
    ]);
    expect(variantOf(all[1]!)).toBe('unknown');
    expect(cohortKey(all[1]!)).toBeNull();
  });

  it('wiskunde onderbouw has no variant: one card for the jaarlaag', () => {
    const all = [
      g('2wi1', 2, { subject: 'wi', subcategory: 'onderbouw' }),
      g('2wi2', 2, { subject: 'wi' }),
    ];
    expect(names(arrangeCards(all, cohortsOf(all)))).toEqual(['[Jaarlaag 2]', '2wi1', '2wi2']);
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
});

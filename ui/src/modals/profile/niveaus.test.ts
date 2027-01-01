// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The leerlingprofiel with two marks and other taxonomieën (M6.4 d, board 163 A). Sem was in a havo/vwo class
// and is in a vwo class now: the class of each school year decides the marks (M6 decision 80).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VakNumbers } from '../../domain/numbers';
import type { Exam, Niveau } from '../../domain/types';

const [VORIG, NU] = ['2024-2025', '2025-2026'];
const HV = ['Havo', 'Vwo'];
const apart = {
  methode: 'cesuur',
  apart: { havo: { percentage: 50, cijfer: 5.5 }, vwo: { percentage: 60, cijfer: 5.5 } },
};
const exam = (id: string, over: Partial<Exam> = {}): Exam =>
  ({
    id,
    title: id,
    subject: 'nat',
    jaarlaag: '3',
    volgnummer: 301,
    n_term: 1,
    schoolsoort: HV,
    questions: [{ id: 'q', max_points: 40, rtti: 'R' }],
    ...over,
  }) as unknown as Exam;

let exams: Record<string, Exam[]> = {};
let made: [year: string, id: string, points: number | null, override?: object][] = [];
const groups: Record<string, object[]> = {
  [VORIG]: [{ id: 'hv', schoolsoort: HV, student_ids: ['s1', 'p1'] }],
  [NU]: [{ id: 'v', schoolsoort: ['Vwo'], student_ids: ['s1', 'p1'] }],
};

vi.mock('../../store', () => ({
  Store: {
    getActiveSubject: () => 'nat',
    generation: () => 1,
    getStudents: async () => [{ id: 's1', stamklas: '4v' }],
    getStudentsSync: (yr: string) =>
      yr === VORIG
        ? ['s1', 'p1', 'p2'].map((id) => ({ id, stamklas: '3a' }))
        : ['s1', 'p1'].map((id) => ({ id, stamklas: '4v' })),
    getGroupsSync: (yr: string) => groups[yr] ?? [],
    getStudentHistory: async () =>
      made.map(([year, id, n, override]) => ({
        exam: { ...exams[year]!.find((e) => e.id === id)!, academic_year: year },
        questionScores: n === null ? {} : { q: n },
        override,
      })),
    listYearsSync: () => [VORIG, NU],
    getExamsSync: (yr: string) => exams[yr] ?? [],
    getStudentScores: async () => null,
    getObservatiesSync: () => [],
  },
}));
const numbers: Record<string, VakNumbers> = {};
vi.mock('../../services/vak-numbers', () => ({ vakNumbers: async (yr: string) => numbers[yr] }));
vi.mock('../../shell/modals', () => ({}));
vi.mock('../../screens/leerlingen', () => ({ leerlingenState: {} }));

import { statsOfAverages } from '../../domain/statistics';
import { rttiCardsHtml, gekozenTaxonomie } from './analyse';
import { barsHtml, barTip, yearRowsHtml } from './cijferverloop';
import { eigenNiveau, examStats, loadProfile, yearComparisons } from './data';
import { gemiddeldenText } from './index';

const draw = (html: string) => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};
const load = async () => (await loadProfile('s1', NU))!;
const texts = (el: HTMLElement, sel: string) =>
  [...el.querySelectorAll(sel)].map((e) => e.textContent);

beforeEach(() => {
  exams = {
    [VORIG]: [exam('k', { norm: apart } as Partial<Exam>), exam('een', { volgnummer: 302 })],
    [NU]: [exam('k', { norm: apart, jaarlaag: '4', volgnummer: 401 } as Partial<Exam>)],
  };
  made = [
    [VORIG, 'k', 20],
    [VORIG, 'een', 20],
    [NU, 'k', 20],
  ];
});

describe('the marks over the years', () => {
  it('both in the year of the mixed class, only vwo in the year of the vwo class', async () => {
    const d = await load();
    expect(d.counted.map((t) => [t.exam.academic_year, t.cijfers?.map((c) => c.grade)])).toEqual([
      [VORIG, [5.5, 4.8]],
      [VORIG, undefined],
      [NU, undefined],
    ]);
    // The one mark of this year is that of vwo, not the lower of the two.
    expect(d.counted[2]!.res.grade).toBe(4.8);
    expect(eigenNiveau(d, d.counted[2]!.exam)).toBe('vwo');
    expect(d.attempts.map((t) => t.cijfers?.length)).toEqual([2, undefined, undefined]);
  });

  it('a light and a full bar with their level, one bar for one mark', async () => {
    const el = draw(barsHtml((await load()).counted, (y) => y));
    const slots = [...el.querySelectorAll<HTMLElement>('.pf-bars__slot')];
    expect(slots.map((s) => texts(s, '.pf-bars__v'))).toEqual([['5,5', '4,8'], ['5,5'], ['4,8']]);
    expect(slots[0]!.querySelectorAll('.pf-bar--laag')).toHaveLength(1);
    expect(el.querySelectorAll('.pf-bar--laag.pf-bar')).toHaveLength(1);
    expect(texts(el, '.pf-bars__naam')).toEqual(['havovwo', '', '']);
    expect(texts(el, '.pf-legend > span')).toEqual(['havo', 'vwo', 'één staaf = één cijfer']);
  });

  it('a herkansing counts for the mark that it makes better (M6 decision 51)', async () => {
    exams[VORIG]!.push(exam('h', { parent_id: 'k', attempt: 2, volgnummer: 301 }));
    made.push([VORIG, 'h', 19]); // N-term 1: 5,3, for both
    const d = await load();
    const k = d.counted.find((t) => t.cijfers)!;
    expect(k.cijfers!.map((c) => [c.niveau, c.grade, c.exam.id])).toEqual([
      ['havo', 5.5, 'k'],
      ['vwo', 5.3, 'h'],
    ]);
    // The attempt of the highest mark gives the levels (M6 decision 78).
    expect(d.history.map((h) => h.exam.id)).toEqual(['h', 'een', 'k']);
    expect(barTip(k).sub).toMatch(/^Cijfer havo 5,5 \(.+\) · vwo 5,3$/);
    // Both attempts stay in the rows: the original with two marks, the herkansing with one.
    expect(d.attempts.map((t) => [t.exam.id, t.cijfers?.length ?? 1])).toEqual([
      ['k', 2],
      ['h', 1],
      ['een', 1],
      ['k', 1],
    ]);
  });

  it('a toets of which only the lower mark has a cijfer stays, with that one (review M6.4 M1)', async () => {
    made = [
      [VORIG, 'k', null, { apart: { havo: { cijfer: 6.5 } } }],
      [NU, 'k', 20],
    ];
    const overschreven = await load();
    // The vwo norm is damaged: only that mark is gone (M6 decision 75).
    const stuk = { ...apart, apart: { ...apart.apart, vwo: { percentage: 'x', cijfer: 5.5 } } };
    exams[VORIG] = [exam('k', { norm: stuk } as unknown as Partial<Exam>)];
    made[0] = [VORIG, 'k', 20];
    const beschadigd = await load();
    for (const [d, cijfer] of [
      [overschreven, 6.5],
      [beschadigd, 5.5],
    ] as const) {
      for (const [t] of [d.counted, d.attempts]) {
        expect([t!.exam.academic_year, t!.res.grade]).toEqual([VORIG, cijfer]);
        expect(t!.cijfers).toMatchObject([{ niveau: 'havo', grade: cijfer }]);
      }
      const el = draw(barsHtml(d.counted, (y) => y));
      expect(el.querySelectorAll('.pf-bar')).toHaveLength(2);
      expect(el.querySelectorAll('.pf-bar--laag, .pf-bars__slot--twee, .pf-legend')).toHaveLength(
        0,
      );
      expect(texts(el, '.pf-bars__naam')).toEqual(['havo', '']);
    }
    expect(barTip(beschadigd.counted[0]!).sub).toBe('Cijfer havo 5,5');
  });

  it('without a vwo cijfer the best poging for havo gives the levels', async () => {
    exams[VORIG]!.push(
      exam('h', { parent_id: 'k', attempt: 2, norm: apart } as unknown as Partial<Exam>),
    );
    made = [
      [VORIG, 'k', null, { apart: { havo: { cijfer: 5 } } }],
      [VORIG, 'h', null, { apart: { havo: { cijfer: 7 } } }],
    ];
    const d = await load();
    expect(d.history.map((h) => h.exam.id)).toEqual(['h']);
    expect(d.counted.map((t) => [t.exam.id, t.res.grade])).toEqual([['h', 7]]);
  });

  it('without a toets with two marks nothing differs', async () => {
    exams = { [VORIG]: [exam('k')], [NU]: [exam('k')] };
    made = [
      [VORIG, 'k', 20],
      [NU, 'k', 30],
    ];
    const d = await load();
    expect(d.counted.some((t) => 'cijfers' in t)).toBe(false);
    const html = barsHtml(d.counted, (y) => y);
    expect(html).not.toMatch(/pf-bars__namen|één staaf/);
  });
});

describe('next to the jaarlaag', () => {
  const fmt = { methode: 'afronden', decimalen: 1 } as const;
  const shown = (raw: number) => ({ raw, shown: raw, fails: raw < 5.5 });
  const twee = (havo: number, vwo: number) => ({
    average: shown(havo),
    perNiveau: [
      { niveau: 'havo' as Niveau, average: shown(havo) },
      { niveau: 'vwo' as Niveau, average: shown(vwo) },
    ],
  });
  beforeEach(() => {
    const of = (students: object, perNiveau: object[] = []) =>
      ({
        students,
        formats: { r: fmt, se: fmt },
        exams: { k: { stats: { mean: 6 }, perNiveau } },
      }) as unknown as VakNumbers;
    numbers[VORIG] = of(
      { s1: twee(6.8, 5.9), p1: twee(7, 6), p2: { average: shown(5) } },
      (['havo', 'vwo'] as const).map((niveau, i) => ({ niveau, stats: { mean: 6.5 - i } })),
    );
    // Sem has one average; p1 is in the vwo class too, but has two.
    numbers[NU] = of({ s1: { average: shown(5) }, p1: twee(8, 7) });
  });

  it('a row per average; someone with two counts with the one that is looked at', async () => {
    const rows = await yearComparisons(await load());
    expect(rows.map((r) => [r.key, r.niveau, r.student?.raw])).toEqual([
      [VORIG, 'havo', 6.8],
      [VORIG, 'vwo', 5.9],
      [NU, undefined, 5],
    ]);
    expect(rows.map((r) => r.peers)).toEqual([
      statsOfAverages([6.8, 7, 5], fmt),
      statsOfAverages([5.9, 6, 5], fmt),
      // Seen from a vwo student: the vwo average of p1.
      statsOfAverages([5, 7], fmt),
    ]);
    const el = draw(yearRowsHtml(rows, (y) => y, 'Sem'));
    expect(texts(el, '.pf-dumb__title')).toEqual([`${VORIG} · havo`, `${VORIG} · vwo`, NU]);
    expect(gemiddeldenText(rows, VORIG)).toBe('gemiddeld havo 6,8 · vwo 5,9');
    expect(gemiddeldenText(rows, NU)).toBe('');
  });

  it('a mark stands next to the average of that mark (M6 decision 83)', async () => {
    const k = exams[VORIG]![0]!;
    expect((await examStats(VORIG, k, 'havo'))?.mean).toBe(6.5);
    expect((await examStats(VORIG, k, 'vwo'))?.mean).toBe(5.5);
    expect((await examStats(NU, k))?.mean).toBe(6);
  });
});

describe('the tab Analyse', () => {
  it('a switch with the toetsen of each taxonomie, and an average of one of them', async () => {
    exams[NU] = [
      exam('r', { volgnummer: 401 }),
      exam('b', {
        volgnummer: 402,
        taxonomie: 'bloom',
        questions: [{ id: 'q', max_points: 40, bloom: 'O' }],
      } as unknown as Partial<Exam>),
      exam('g', { volgnummer: 403, taxonomie: 'geen' } as Partial<Exam>),
    ];
    made = [
      [NU, 'r', 10],
      [NU, 'b', 30],
      [NU, 'g', 20],
    ];
    const d = await load();
    expect(gekozenTaxonomie(d, NU, 'bloom', null)).toBe('bloom');
    const bloom = draw(rttiCardsHtml(d, NU, (y) => y, 'bloom'));
    expect(texts(bloom, '[data-waarde]')).toEqual(['Bloom (1)', 'RTTI (1)']);
    const namen = (el: HTMLElement) => texts(el, '.ov-rcard .ov-card__title');
    expect(namen(bloom)).toEqual(['b', `Gemiddeld ${NU}`]);
    expect(texts(bloom, '.pf-rcard--avg .ov-rcard__v')[0]).toBe(texts(bloom, '.ov-rcard__v')[0]);
    expect(bloom.querySelector('.ov-note')!.textContent).toMatch(/^\S+ g heeft geen taxonomie\.$/);
    const rtti = draw(rttiCardsHtml(d, NU, (y) => y, 'bloom', 'rtti'));
    expect(namen(rtti)).toEqual(['r', `Gemiddeld ${NU}`]);
    expect(texts(rtti, '.pf-rcard--avg .ov-rcard__v')[0]).toBe('25%');
  });
});

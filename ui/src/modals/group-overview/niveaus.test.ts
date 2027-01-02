// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The groepsoverzicht and the jaarlaag overview with two marks and with other taxonomieën (M6.4 c, M6
// decisions 50, 51, 53, 54, 62, 76, 78 and 81 to 84).

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../store', () => ({ Store: {} }));

import type { Exam, Group, Niveau, ScoreRecord, Student } from '../../domain/types';
import { attemptMarks } from '../../screens/scores/roster';
import { Store } from '../../store';
import { boxHtml, niveauAantallen, rttiHtml, verdelingHtml } from './charts';
import { boxBlocksHtml, classRowHtml, openBoxBlocks, type ClassSection } from './jaarlaag';
import { buildGroupModel, failsSummary, obsRows } from './model';
import { cellTip, resultatenHtml } from './resultaten';

const HV = ['Havo', 'Vwo'];
const VRAGEN: Exam['questions'] = [
  { id: 'q1', max_points: 20, rtti: 'R' },
  { id: 'q2', max_points: 20, rtti: 'I' },
];
const toets = (id: string, volgnummer: number, fields: Partial<Exam> = {}): Exam =>
  ({
    ...{ id, volgnummer, title: id, subject: 'wi', jaarlaag: '3', periode: '1' },
    ...{ n_term: 1, weging: 1, schoolsoort: HV, questions: VRAGEN },
    ...fields,
  }) as Exam;
const cesuur = (havo: number, vwo: number): Exam['norm'] => ({
  methode: 'cesuur',
  apart: { havo: { percentage: havo, cijfer: 5.5 }, vwo: { percentage: vwo, cijfer: 5.5 } },
});
/** The three toetsen of question 6 of M6.2-rules.md. */
const EEN = toets('een', 301);
const K = toets('k', 302, { norm: cesuur(50, 60), weging: 2, obs_ids: ['o1'] });
const DRIE = toets('drie', 303, { norm: cesuur(50, 60) });
const punten = (n: number) => ({ q1: Math.min(20, n), q2: Math.max(0, n - 20) });

const klas = (id: string, schoolsoort: string[], student_ids: string[]): Group => ({
  ...{ id, name: id, subject: 'wi', jaarlaag: '3' },
  ...{ schoolsoort, student_ids },
});
let groepen: Group[];
beforeEach(() => {
  groepen = [klas('hv', HV, ['1', '2'])];
  Object.assign(Store, { getGroupsSync: () => groepen });
});

const A: ScoreRecord = {
  scores: { een: punten(24), k: punten(26), drie: punten(20) },
  overrides: { drie: { apart: { havo: { cijfer: 7, berekend: 5.5 } } } },
} as ScoreRecord;

function model(
  exams: Exam[],
  recs: Record<string, ScoreRecord>,
  niveau?: Niveau,
  classes: Group[] = groepen,
) {
  const ids = [...new Set(classes.flatMap((g) => g.student_ids))];
  const students = ids.map((id) => ({ id, achternaam: `L${id}` }) as Student);
  return buildGroupModel({
    group: { ...classes[0]!, student_ids: ids },
    ...{ students, yearExams: exams, classes, niveau },
    records: new Map(ids.map((id) => [id, recs[id] ?? null])),
    marksOf: (attempts) => attemptMarks(attempts, students, '2025-2026'),
  });
}
const draw = (html: string): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};
const texts = (el: Element, css: string) =>
  [...el.querySelectorAll(css)].map((x) => x.textContent?.trim());
const nameOf = (s: Student) => String(s.achternaam);

describe('a class havo/vwo', () => {
  it('shows the marks of the level of the switch, and always both averages', () => {
    const havo = model([EEN, K, DRIE], { '1': A });
    expect(havo.niveaus).toEqual(['havo', 'vwo']);
    // Absent: the lower level.
    expect(havo.niveau).toBe('havo');
    expect(havo.rows[0]!.cells.map((c) => c.grade)).toEqual([6.4, 6.9, 7]);
    const vwo = model([EEN, K, DRIE], { '1': A }, 'vwo');
    expect(vwo.rows[0]!.cells.map((c) => c.grade)).toEqual([6.4, 6.1, 4.8]);
    for (const m of [havo, vwo]) {
      const el = draw(resultatenHtml(m, nameOf));
      const jaar = texts(el.querySelector('tbody tr')!, '.ov-col-jaar');
      expect(jaar).toEqual(['6,8', '5,9']);
      expect(texts(el, 'thead .gl-col--jaar')).toEqual(['gem. Havo', 'gem. Vwo']);
      expect(texts(el, 'tfoot .ov-foot--mean .ov-col-jaar')).toEqual(['6,8', '5,9']);
    }
    // Under the badge only for a toets with two marks.
    const koppen = draw(resultatenHtml(vwo, nameOf)).querySelectorAll('thead .gl-col');
    expect([...koppen].map((k) => k.querySelector('.gl-niveau')?.textContent?.trim())).toEqual([
      undefined,
      'Vwo',
      'Vwo',
      'Havo',
      'Vwo',
    ]);
  });

  it('the trend arrow goes by the switch', () => {
    // First 26, then 20 punten with vwo overwritten to 5,5 (question 6): −0,7 and −0,3.
    const rec = {
      scores: { k: punten(26), drie: punten(20) },
      overrides: { drie: { apart: { vwo: { cijfer: 5.5, berekend: 4.8 } } } },
    } as ScoreRecord;
    const exams = [{ ...K, weging: 1 }, DRIE];
    const label = (n: Niveau) =>
      draw(resultatenHtml(model(exams, { '1': rec }, n), nameOf))
        .querySelector('.trend-arrow')
        ?.getAttribute('aria-label');
    expect(label('havo')).toBe('Trend havo: licht omlaag');
    expect(label('vwo')).toBe('Trend vwo: gelijk');
  });

  it('a herkansing can count for vwo only; levels and observaties are of the highest mark', () => {
    const H = toets('k-h', 302, {
      ...{ parent_id: 'k', attempt: 2, description: 'HERKANSING' },
      norm: cesuur(60, 65),
      obs_ids: ['o1'],
    });
    const rec: ScoreRecord = {
      scores: { k: { q1: 20, q2: 2 }, 'k-h': { q1: 4, q2: 20 } },
      observations: { k: ['o1'] },
    };
    const cel = (n: Niveau) => model([K, H], { '1': rec }, n).rows[0]!.cells[0]!;
    expect([cel('havo').grade, cel('vwo').grade]).toEqual([6, 5.2]);
    expect([cel('havo').attempt?.id, cel('vwo').attempt?.id]).toEqual(['k', 'k-h']);
    // The grade of the original in the tooltip is of the same level.
    expect(cel('vwo').originalGrade).toBe(5.1);
    for (const n of ['havo', 'vwo'] as const) {
      expect(cel(n).entry?.exam.id).toBe('k-h');
      expect(cel(n).obs).toEqual([]);
    }
  });

  it('Cijferverdeling and Boxplot are of the switch, and name the mark', () => {
    const recs = { '1': { scores: { een: punten(20), k: punten(20) } } };
    const html = (n: Niveau) => verdelingHtml(model([EEN, K], recs, n));
    expect(texts(draw(html('havo')), '.ov-card__sub')).toEqual([
      'gem. 5,5 ± 0,0 · 0 onvoldoende (0%)',
      'gem. 5,5 ± 0,0 · 0 onvoldoende (0%)',
    ]);
    expect(texts(draw(html('vwo')), '.ov-card__sub')[1]).toBe(
      'gem. 4,8 ± 0,0 · 1 onvoldoende (100%)',
    );
    expect(texts(draw(html('vwo')), '.ov-card__count')).toEqual(['· vwo']);
    const box = draw(boxHtml(model([EEN, K], recs, 'vwo'), nameOf));
    expect(box.querySelectorAll('.ov-box__dot')[1]!.getAttribute('title')).toBe('L1: 4,8');
  });

  it('the line under the name has the onvoldoendes of both averages', () => {
    const recs = { '1': { scores: { k: punten(20) } }, '2': { scores: { k: punten(30) } } };
    expect(failsSummary(model([K], recs))).toBe(
      'havo: 0 onvoldoende (0%) · vwo: 1 onvoldoende (50%)',
    );
  });

  it('without a toets with two marks there is one average and no switch', () => {
    const m = model([EEN], { '1': { scores: { een: punten(24) } } });
    expect([m.niveaus, m.niveau, m.rows[0]!.years]).toEqual([[], null, undefined]);
    expect(failsSummary(m)).toBe('0 onvoldoende (0%)');
    expect(draw(resultatenHtml(m, nameOf)).querySelectorAll('thead .gl-col--jaar')).toHaveLength(1);
  });

  it('the tooltip names the mark', () => {
    const m = model([K], { '1': A });
    const [col, cel] = [m.columns[0]!, m.rows[0]!.cells[0]!];
    expect(cellTip(col, cel, new Map(), 'havo').head).toBe('HV302 k, havo: 6,9');
    expect(cellTip(col, cel, new Map()).head).toBe('HV302 k: 6,9');
  });
});

describe('a class of one level', () => {
  it('has only its own mark, without a switch', () => {
    for (const [soort, cijfer] of [
      ['Havo', 6.9],
      ['Vwo', 6.1],
    ] as const) {
      groepen = [klas('een', [soort], ['1'])];
      const m = model([K], { '1': { scores: { k: punten(26) } } });
      expect([m.niveaus, m.rows[0]!.cells[0]!.grade, m.rows[0]!.year?.shown]).toEqual([
        [],
        cijfer,
        cijfer,
      ]);
      expect(resultatenHtml(m, nameOf)).not.toContain('gl-niveau');
    }
  });

  it('a level that the toets does not have: the nearest (decision 81)', () => {
    groepen = [klas('vh', ['Vmbo-t', 'Havo'], ['1'])];
    const m = model([K], { '1': { scores: { k: punten(26) } } }, 'vmbo');
    expect(m.niveaus).toEqual(['vmbo', 'havo']);
    const cel = m.rows[0]!.cells[0]!;
    expect([cel.geenCijfer, cel.grade]).toEqual([false, 6.9]);
  });
});

describe('the jaarlaag overview of a class havo/vwo with a havo class', () => {
  const recs = {
    '1': { scores: { k: punten(20) } },
    '2': { scores: { k: punten(30) } },
    '3': { scores: { k: punten(26) } },
  };
  const SECTIES: ClassSection[] = [
    { id: 'hv', name: 'hv', docent: '', rows: [0, 1] },
    { id: 'h', name: 'h', docent: '', rows: [2] },
  ];
  beforeEach(() => {
    groepen = [klas('hv', HV, ['1', '2']), klas('h', ['Havo'], ['3'])];
  });

  it('a havo student has no vwo mark, and counts with the one average in both (decision 84)', () => {
    const m = model([K], recs, 'vwo');
    expect(m.rows.map((r) => r.cells[0]!.grade)).toEqual([4.8, 7.2, null]);
    const el = draw(resultatenHtml(m, nameOf, SECTIES));
    const leeg = el.querySelector('.gl-cell--geen')!;
    expect(leeg.textContent).toBe('');
    expect(leeg.getAttribute('title')).toBe('Deze leerling krijgt geen cijfer voor vwo.');
    expect(texts([...el.querySelectorAll('tr.ov-row')].at(-1)!, '.ov-col-jaar')).toEqual([
      '6,9',
      '6,9',
    ]);
    expect(el.querySelectorAll('.ov-row .gl-pill--ander')).toHaveLength(1);
    // (4,8 + 7,2 + 6,9) ÷ 3.
    expect(texts(el, 'tfoot .ov-foot--mean td').slice(1)).toEqual(['6,0', '6,7', '6,3']);
    const row = draw(`<table>${classRowHtml(m, SECTIES[1]!, () => '')}</table>`);
    expect(texts(row, 'td')).toEqual(['—', '6,9', '6,9']);
  });

  it('the blocks of the boxplot say which class has no such mark, and stay open', () => {
    const html = (n: Niveau) => boxBlocksHtml(model([K], recs, n), SECTIES, nameOf);
    const pane = draw(html('havo'));
    expect(texts(pane, '.gl-boxblock__sub')).toEqual(['havo · alle klassen · 3']);
    pane.querySelector('.gl-boxblock')!.classList.add('gl-boxblock--open');
    const weerOpen = openBoxBlocks(pane);
    pane.innerHTML = html('vwo');
    weerOpen();
    expect(pane.querySelector('.gl-boxblock--open')).not.toBeNull();
    expect(pane.querySelector('[data-action="box-all"]')!.textContent).toBe('Alles inklappen');
    expect(texts(pane, '.gl-boxblock__class .ov-box__med')[1]).toBe('Geen cijfer voor vwo');
  });
});

describe('Niveau-analyse with more than one taxonomie', () => {
  const met = (taxonomie: Exam['taxonomie'], letters: string[]): Partial<Exam> => ({
    taxonomie,
    questions: VRAGEN.map((q, i) => ({ ...q, rtti: '' as const, niveau: letters[i]! })),
  });
  const B1 = toets('b1', 304, met('bloom', ['O', 'C']));
  const B2 = toets('b2', 305, met('bloom', ['B', 'A']));
  const GEEN = toets('g', 306, { taxonomie: 'geen' });
  const alles = {
    '1': { scores: { een: punten(20), b1: punten(30), b2: punten(10), g: punten(9) } },
  };
  const m = () => model([EEN, B1, B2, GEEN], alles);

  it('a switch with the numbers, the choice of the sectie first', () => {
    expect(niveauAantallen(m(), 'bloom')).toEqual([
      { taxonomie: 'bloom', n: 2 },
      { taxonomie: 'rtti', n: 1 },
    ]);
    const el = draw(rttiHtml(m(), 600, 'bloom'));
    expect(texts(el, '[data-wissel="taxonomie"] button')).toEqual(['Bloom (2)', 'RTTI (1)']);
    expect(el.textContent).toContain('De keuze van de sectie staat voorop.');
    expect(texts(el, '.ov-card__h3')).toEqual(['Bloom-verloop over het jaar']);
    expect(el.querySelectorAll('.ov-rcard')).toHaveLength(2);
    expect(el.querySelector('.ov-note')!.textContent).toBe(
      '1 toets met RTTI staat bij RTTI. HV306 g heeft geen taxonomie.',
    );
  });

  it('the other one by choice; without toetsen of the choice the first', () => {
    const rtti = draw(rttiHtml(m(), 600, 'bloom', 'rtti'));
    expect(texts(rtti, '.ov-card__h3')).toEqual(['RTTI-verloop over het jaar']);
    expect(rtti.textContent).toContain('2 toetsen met Bloom staan bij Bloom.');
    expect(texts(draw(rttiHtml(m(), 600, 'bloom', 'obit')), '.ov-card__h3')).toEqual([
      'Bloom-verloop over het jaar',
    ]);
  });

  it('with one taxonomie nothing to choose', () => {
    expect(rttiHtml(model([EEN], alles), 600, 'bloom')).not.toContain('data-wissel');
  });

  it('a toets with a taxonomie keeps its observaties', () => {
    const o = { id: 'o1', naam: 'Netjes', toetstypes: ['toets'] };
    const rows = obsRows(
      model([{ ...B1, obs_ids: ['o1'] }], {
        '1': { scores: { b1: punten(3) }, observations: { b1: ['o1'] } },
      }),
      [o] as never,
    );
    expect(rows[0]!.counts).toEqual([1]);
  });
});

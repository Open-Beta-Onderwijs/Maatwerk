// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The Toetsoverzicht and Verzameloverzicht with two marks and with another taxonomie (M6.4 b, M6
// decisions 50, 51, 53, 62, 77, 78 and 83).

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../store', () => ({ Store: {} }));

import { bestAttempt } from '../../domain/attempts';
import { calcResults } from '../../domain/grades';
import type { Exam, Group, Niveau, ScoreRecord, Student } from '../../domain/types';
import { attemptMarks } from '../../screens/scores/roster';
import { Store } from '../../store';
import { allHistHtml, boxHtml, verdelingHtml, vraagHtml } from './charts';
import { gradedCount, loadExamOverview, markSets, type BestEntry } from './data';
import { overviewTabs } from './index';
import { gradeTip, resultatenHtml } from './resultaten';
import {
  obsGradeGroupsHtml,
  rttiGradeGroupsHtml,
  rttiHtml,
  verloopHtml,
  verloopPoints,
} from './rtti-obs';

const YEAR = '2025-2026';
const VRAGEN: Exam['questions'] = [
  { id: 'q1', max_points: 20, rtti: 'R' },
  { id: 'q2', max_points: 20, rtti: 'I' },
];
/** Of 40 punten 20 are a 5,5 for havo and a 4,8 for vwo (toets K of the note M6.2-rules.md). */
const TWEE: Exam = {
  id: 'k',
  subject: 'wi',
  jaarlaag: '3',
  n_term: 1,
  schoolsoort: ['Havo', 'Vwo'],
  groepen: ['hv', 'h'],
  obs_ids: ['o1'],
  questions: VRAGEN,
  norm: {
    methode: 'cesuur',
    apart: { havo: { percentage: 50, cijfer: 5.5 }, vwo: { percentage: 60, cijfer: 5.5 } },
  },
} as Exam;
const klas = (id: string, schoolsoort: string[], student_ids: string[]): Group => ({
  ...{ id, name: id, subject: 'wi', jaarlaag: '3' },
  ...{ schoolsoort, student_ids },
});
const GROEPEN = [klas('hv', ['Havo', 'Vwo'], ['1', '2']), klas('h', ['Havo'], ['3'])];
const STUDENTS = ['1', '2', '3'].map((id) => ({ id, achternaam: `L${id}` }) as Student);

let recs: Record<string, ScoreRecord>;
let exams: Exam[];
beforeEach(() => {
  exams = [TWEE];
  recs = {
    '1': { scores: { k: { q1: 10, q2: 10 } }, observations: { k: ['o1'] } },
    '2': { scores: { k: { q1: 20, q2: 20 } } },
    '3': { scores: { k: { q1: 10, q2: 10 } } },
  };
  Object.assign(Store, {
    getExams: async () => exams,
    getStudentsSync: () => STUDENTS,
    getGroupsSync: () => GROEPEN,
    getObservatiesSync: () => [{ id: 'o1', naam: 'Netjes', icon: 'N' }],
    getResitsSync: (id: string) => exams.filter((e) => e.parent_id === id),
    preloadScores: async () => {},
    getStudentScores: async (id: string) => recs[id] ?? null,
  });
});

const load = (exam = TWEE) => loadExamOverview(exam, YEAR, null, false);
/** As `openBestGradesOverviewModal`: per mark the best attempt. */
const loadBest = () => {
  const marks = attemptMarks(exams, STUDENTS, YEAR);
  const map: Record<string, BestEntry> = {};
  STUDENTS.forEach((s, i) => {
    const own = (marks?.[i] ?? []).flatMap((niveau) => {
      const best = bestAttempt(recs[String(s.id)], exams, niveau);
      return best ? [{ ...best, niveau }] : [];
    });
    if (own.length) map[s.id] = { ...own.at(-1)!, marks: own };
  });
  return loadExamOverview(exams[0]!, YEAR, map, true);
};
const draw = (html: string): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};
const naam = (s: Student) => String(s.id);
const SECTIES = [
  { name: 'Groep hv', students: STUDENTS.slice(0, 2) },
  { name: 'Groep h', students: STUDENTS.slice(2) },
];
const cells = (tr: Element) => [...tr.children].map((c) => c.textContent?.trim());

describe('the numbers of a toets with two marks', () => {
  it('each mark counts the students who get it', async () => {
    const d = await load();
    const sets = markSets(d).map((m) => [m.niveau, m.grades]);
    expect(sets).toEqual([
      ['havo', [5.5, 10, 5.5]],
      ['vwo', [4.8, 10]],
    ]);
    expect(gradedCount(d)).toBe(3);
    const perGroep = d.groups.map((g) => [
      g.group.name,
      ...markSets(g).map((m) => `${m.niveau} ${m.grades.length}`),
    ]);
    expect(perGroep).toEqual([
      ['h', 'havo 1'],
      ['hv', 'havo 2', 'vwo 2'],
    ]);
    // The grades are those of the rules.
    expect(d.byStudent.get('1')!.marks!.map((m) => m.grade)).toEqual(
      calcResults(TWEE, { q1: 10, q2: 10 }).cijfers!.map((c) => c.grade),
    );
  });

  it('a toets with one mark has one set, as before', async () => {
    const d = await load({ ...TWEE, norm: undefined } as Exam);
    expect(d.niveaus).toBeUndefined();
    expect(markSets(d)).toHaveLength(1);
    expect(markSets(d)[0]!.niveau).toBeNull();
    expect(d.grades).toHaveLength(3);
  });
});

describe('Resultaten with two marks', () => {
  it('has a column for each, a cell without that mark, and the means per column', async () => {
    const d = await load();
    const el = draw(resultatenHtml(d, SECTIES, naam));
    const head = cells(el.querySelector('thead tr')!);
    expect(head).toEqual([
      'Naam',
      'Totaal',
      'Cijfer Havo',
      'Cijfer Vwo',
      'N',
      'R',
      'T1',
      'T2',
      'I',
    ]);
    const rows = [...el.querySelectorAll('.ov-row')];
    expect(cells(rows[0]!).slice(0, 4)).toEqual(['1', '20 / 40', '5,5', '4,8']);
    expect(cells(rows[2]!).slice(0, 4)).toEqual(['3', '20 / 40', '5,5', '']);
    expect(rows[2]!.children[3]!.getAttribute('title')).toBe(
      'Deze leerling krijgt geen cijfer voor vwo.',
    );
    const koppen = [...el.querySelectorAll('.ov-section__extra')].map((e) => e.textContent);
    expect(koppen).toEqual([
      '· 2 leerlingen · havo: 0 onvoldoendes (0%) · vwo: 1 onvoldoende (50%)',
      '· 1 leerling · havo: 0 onvoldoendes (0%)',
    ]);
    const means = [...el.querySelectorAll('.ov-foot--mean')].map((tr) => cells(tr).slice(2, 4));
    expect(means).toEqual([
      ['7,8', '7,4'],
      ['5,5', '—'],
    ]);
    // Every row fills the table.
    const breedte = (tr: Element) =>
      [...tr.children].reduce((n, c) => n + (c as HTMLTableCellElement).colSpan, 0);
    expect(new Set([...el.querySelectorAll('tr')].map(breedte))).toEqual(new Set([9]));
  });

  it('an overwritten mark has its own tooltip, the other one none', async () => {
    recs['1']!.overrides = {
      k: { apart: { vwo: { cijfer: 6, berekend: 4.5 } } },
    } as ScoreRecord['overrides'];
    const d = await load();
    const el = draw(resultatenHtml(d, SECTIES, naam));
    const over = [...el.querySelectorAll<HTMLElement>('[data-tip]')];
    expect(over.map((td) => [td.textContent, td.dataset.tip, td.dataset.niveau])).toEqual([
      ['6,0', '1', 'vwo'],
    ]);
    const s = d.byStudent.get('1');
    expect(gradeTip(s, 'havo')).toBeNull();
    expect(gradeTip(s, 'vwo')!.sub).toBe('Berekend cijfer: 4,8');
    // Calculated 4,5 at that moment, 4,8 now.
    expect(over[0]!.className).toContain('grade-override-stale');
  });
});

describe('the charts with two marks', () => {
  it('draws the histograms side by side, one where a class has one mark', async () => {
    const d = await load();
    const el = draw(verdelingHtml(d, 1));
    const labels = [...el.querySelectorAll('.ov-hist__bars')].map(
      (b) => b.ariaLabel ?? b.getAttribute('aria-label'),
    );
    expect(labels).toEqual([
      'Cijferverdeling Alle leerlingen, havo',
      'Cijferverdeling Alle leerlingen, vwo',
      'Cijferverdeling h, havo',
      'Cijferverdeling hv, havo',
      'Cijferverdeling hv, vwo',
    ]);
    expect(
      [...el.querySelectorAll('.ov-card--breed .ov-card__title')].map((t) => t.textContent),
    ).toEqual(['Alle leerlingen', 'hv']);
    expect(draw(allHistHtml(d, 0.5)).querySelectorAll('.ov-duo--krap .ov-hist__n')).toHaveLength(
      36,
    );
  });

  it('has a row per mark in the boxplot, in the colour of the legend', async () => {
    const el = draw(boxHtml(await load(), naam));
    const rows = [...el.querySelectorAll('.ov-box__row')].map((r) => [
      r.querySelector('.ov-box__label')!.textContent,
      r.className.includes('ov-cijfer--hoog') ? 'hoog' : 'laag',
      r.querySelectorAll('.ov-box__dot').length,
    ]);
    expect(rows).toEqual([
      ['Alle leerlingenHavo · 3 leerlingen', 'laag', 3],
      ['Alle leerlingenVwo · 2 leerlingen', 'hoog', 2],
      ['hHavo · 1 leerling', 'laag', 1],
      ['hvHavo · 2 leerlingen', 'laag', 2],
      ['hvVwo · 2 leerlingen', 'hoog', 2],
    ]);
    expect(el.querySelector('.ov-box__legend')!.textContent).toBe(
      'HavoVwokwartielen en mediaanleerling5,5',
    );
  });

  it('puts a student in the cijfergroep of the mark that is chosen, havo first', async () => {
    const d = await load();
    const groepen = (niveau: Niveau | null) => {
      const el = draw(rttiGradeGroupsHtml(d, 'rtti', niveau));
      const stand = [...el.querySelectorAll('[data-wissel="groep"] button')].map(
        (b) => `${b.textContent} ${b.getAttribute('aria-pressed')}`,
      );
      const r = el.querySelector('[aria-label^="R reproductie"]')!;
      return [stand, [...r.querySelectorAll('.ov-hist__n')].map((n) => n.textContent)];
    };
    // 4,8 and 10 by the vwo mark; 5,5 and 10 by that of havo.
    const vwo = [
      ['Havo false', 'Vwo true'],
      ['—', '50%', '—', '—', '—', '100%'],
    ];
    const havo = [
      ['Havo true', 'Vwo false'],
      ['—', '—', '50%', '—', '—', '100%'],
    ];
    expect(groepen(null)).toEqual(havo);
    expect(groepen('vwo')).toEqual(vwo);
    expect(groepen('havo')).toEqual(havo);
    const obs = (niveau: Niveau | null) =>
      [...draw(obsGradeGroupsHtml(d, niveau)).querySelectorAll('.ov-hist__n')].map(
        (n) => n.textContent,
      );
    expect(obs('vwo')).toEqual(['0', '1', '0', '0', '0', '0']);
    expect(obs('havo')).toEqual(['0', '0', '1', '0', '0', '0']);
    expect(obs(null)).toEqual(obs('havo'));
  });
});

describe('the Verzameloverzicht with two marks', () => {
  const resit = (fields: Partial<Exam> = {}): Exam => ({
    ...TWEE,
    ...{ id: 'k-h', parent_id: 'k', description: 'HERKANSING', attempt: 2 },
    ...fields,
  });

  it('each mark has the attempt that counts for it', async () => {
    // For havo the resit is easier, for vwo harder than the original.
    exams = [
      TWEE,
      resit({
        norm: {
          methode: 'cesuur',
          apart: { havo: { percentage: 30, cijfer: 5.5 }, vwo: { percentage: 90, cijfer: 5.5 } },
        },
      } as Partial<Exam>),
    ];
    recs['1']!.scores!['k-h'] = { q1: 10, q2: 9 };
    const d = await loadBest();
    const [havo, vwo] = d.byStudent.get('1')!.marks!;
    expect([havo!.attempt!.id, vwo!.attempt!.id]).toEqual(['k-h', 'k']);
    expect(vwo!.grade).toBe(4.8);
    expect(havo!.grade).toBeGreaterThan(5.5);
    // The levels and the points are those of the highest mark's attempt (decision 78).
    expect(d.byStudent.get('1')!.exam.id).toBe('k');
    const el = draw(resultatenHtml(d, SECTIES, naam));
    const rij = el.querySelector('.ov-row')!;
    expect(cells(rij)[1]).toBe('20 / 40');
    // Naam, Totaal, Havo, its dot column, Vwo, its dot column.
    expect(rij.children[2]!.querySelector('.ov-dot')!.getAttribute('title')).toBe(
      'Herkansing (poging 2)',
    );
    const ingedeeld = draw(obsGradeGroupsHtml(d, null)).querySelector('[aria-pressed="true"]')!;
    expect(ingedeeld.textContent).toBe('Havo');
    expect(rij.children[4]!.querySelector('.ov-dot')).toBeNull();
    expect(el.querySelectorAll('thead .xo-col-dot')).toHaveLength(2);
    const breedte = (tr: Element) =>
      [...tr.children].reduce((n, c) => n + (c as HTMLTableCellElement).colSpan, 0);
    expect(new Set([...el.querySelectorAll('tr')].map(breedte))).toEqual(new Set([11]));
  });

  it('the one mark of a resit counts for both (decision 77)', async () => {
    exams = [TWEE, resit({ norm: undefined })];
    recs['1']!.scores!['k-h'] = { q1: 20, q2: 18 };
    recs['3']!.scores!['k-h'] = { q1: 20, q2: 18 };
    const d = await loadBest();
    const een = calcResults(exams[1]!, { q1: 20, q2: 18 }).grade;
    expect(d.byStudent.get('1')!.marks!.map((m) => m.grade)).toEqual([een, een]);
    expect(d.byStudent.get('3')!.marks!.map((m) => [m.niveau, m.grade])).toEqual([['havo', een]]);
  });
});

describe('another taxonomie', () => {
  const BLOOM: Exam = {
    ...TWEE,
    ...{ id: 'b', volgnummer: 301, norm: undefined, taxonomie: 'bloom', obs_ids: [] },
    questions: [
      { id: 'q1', max_points: 10, rtti: '', niveau: 'O' },
      { id: 'q2', max_points: 10, rtti: '', niveau: 'C' },
    ],
  } as Exam;
  const tab = (exam: Exam) => overviewTabs(exam, false).find((t) => t.id === 'rtti-analyse')?.label;

  it('names the tab, and Geen has none', () => {
    expect(tab(TWEE)).toBe('RTTI-analyse');
    expect(tab({ ...TWEE, taxonomie: 'obit' } as Exam)).toBe('OBIT-analyse');
    expect(tab(BLOOM)).toBe('Bloom-analyse');
    expect(tab({ ...TWEE, taxonomie: 'geen' } as Exam)).toBeUndefined();
    expect(tab({ ...TWEE, taxonomie: 'iets-nieuws' } as unknown as Exam)).toBeUndefined();
  });

  it('shows its six levels in the table, the cards, the questions and the cijfergroepen', async () => {
    recs = { '1': { scores: { b: { q1: 8, q2: 3 } } } };
    const d = await load(BLOOM);
    const tabel = draw(resultatenHtml(d, SECTIES, naam));
    const koppen = [...tabel.querySelectorAll('.xo-col-rtti')].map((th) => th.textContent);
    expect(koppen.join('')).toBe('OBTAEC');
    expect(cells(tabel.querySelector('.ov-row')!).slice(3)).toEqual([
      '80%',
      'NVT',
      'NVT',
      'NVT',
      'NVT',
      '30%',
    ]);
    const analyse = draw(rttiHtml(d, 'bloom', null));
    expect(analyse.querySelector('.ov-rcard [role=img]')!.getAttribute('aria-label')).toBe(
      'Bloom Alle leerlingen: O 80%, B NVT, T NVT, A NVT, E NVT, C 30%',
    );
    expect([...analyse.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
      'Bloom-verloop dit schooljaar, jaarlaag 3',
      'Bloom per cijfergroep',
    ]);
    expect(analyse.querySelectorAll('.ov-grid--3 .xo-gg')).toHaveLength(6);
    const vragen = draw(vraagHtml(d));
    expect(vragen.querySelector('.ov-meanline')!.textContent).toBe(
      'kleur = Bloom-niveau van de vraag',
    );
    expect(vragen.querySelector('.ov-rtti-legend')!.textContent).toContain('C creëren');
  });

  it('Geen has the questions in one colour and no levels', async () => {
    recs = { '1': { scores: { b: { q1: 8, q2: 3 } } } };
    const d = await load({
      ...BLOOM,
      taxonomie: 'geen',
      questions: VRAGEN.map((q) => ({ ...q, rtti: '' })),
    } as Exam);
    expect(draw(resultatenHtml(d, SECTIES, naam)).querySelector('.xo-col-rtti')).toBeNull();
    const vragen = draw(vraagHtml(d));
    expect(vragen.querySelector('.ov-rtti-legend')).toBeNull();
    expect(vragen.textContent).not.toContain('kleur =');
    expect(vragen.querySelector('.xo-q__bar')!.getAttribute('data-bg')).toBe('var(--accent)');
  });

  it('the verloop has the toetsen of one taxonomie and says how many others there are', async () => {
    const rtti = { ...TWEE, norm: undefined, volgnummer: 302 } as Exam;
    const geen = { ...rtti, id: 'g', volgnummer: 303, taxonomie: 'geen' } as Exam;
    const scores = { b: { q1: 8, q2: 3 }, k: { q1: 10, q2: 5 }, g: { q1: 10, q2: 5 } };
    const points = await verloopPoints([BLOOM, rtti, geen], '3', [STUDENTS[0]!], async () => ({
      scores,
    }));
    expect(points.map((p) => [p.exam.id, p.taxonomie, p.pcts])).toEqual([
      ['b', 'bloom', [80, null, null, null, null, 30]],
      ['k', 'rtti', [50, null, null, 25]],
    ]);
    const el = draw(verloopHtml(points, 900, 'b', 'bloom'));
    expect([...el.querySelectorAll('.ov-rline__value')].map((t) => t.textContent)).toEqual([
      'O 80%',
      'C 30%',
    ]);
    expect(el.querySelector('.ov-note')!.textContent).toBe(
      '1 toets met een andere taxonomie staat niet in dit verloop.',
    );
    expect(
      draw(verloopHtml(points.slice(1), 900, 'k', 'rtti')).querySelector('.ov-note'),
    ).toBeNull();
  });
});

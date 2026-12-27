// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../store', () => ({ Store: {} }));

import type { KeuzeBron } from '../../domain/onderwerp-keuze';
import { keuzeVakken, Onderwerpen } from '../../domain/onderwerp-keuze';
import type { Exam, Group, QuestionScores, Student } from '../../domain/types';
import type { OnderwerpStand } from '../../store/onderwerpen';
import type { ExamOverviewData } from './data';
import { onderwerpenHtml } from './onderwerpen';

const sub = (id: string, code: string, naam: string) => ({
  ...{ id, code, naam, keuze: false, examen: null, subdomeinen: [], eindtermen: [] },
});
const bron = (vak: string): KeuzeBron => ({
  ...{ vak, soorten: ['Vwo'], jaarlagen: ['5'], nummers: {}, programma: 'p' },
  catalogus: {
    programmas: [
      {
        ...{ id: 'p', naam: 'Wiskunde', tm: null, jaarlagen: ['5'], suggesties: [] },
        domeinen: [sub(`${vak}-c1`, 'C1', 'Afgeleide'), sub(`${vak}-c2`, 'C2', 'Technieken')],
      },
    ],
  },
  lijst: {
    ...{ id: `${vak}_vwo`, vak, schoolsoorten: ['Vwo'], domeinen: [] },
    onderwerpen: [
      { id: `${vak}-ra`, onder: `${vak}-c1`, naam: 'Raaklijnen' },
      { id: `${vak}-ke`, onder: `${vak}-c2`, naam: 'Kettingregel' },
    ],
  },
  plan: { hoofdstukken: [] },
});
const stand = (...vakken: string[]): OnderwerpStand => ({
  onderwerpen: new Onderwerpen(keuzeVakken(vakken.map(bron))),
  fouten: [],
  compleet: true,
});

/** The example of M5 decision 143, with a question that has no onderwerp. */
const VRAGEN: Exam['questions'] = [
  { id: '1', max_points: 4, rtti: 'R', onderwerpen: ['wisb-ke', 'wisb-ra'] },
  { id: '2', max_points: 2, rtti: 'R', onderwerpen: ['wisb-ke'] },
  { id: '3', max_points: 3, rtti: 'R' },
];
const groep = (id: string, vak: string, student_ids: string[]): Group => ({
  ...{ id, name: id, vak, student_ids },
});
function html(
  o: OnderwerpStand,
  scores: Record<string, QuestionScores>,
  telling?: 'vol',
  questions = VRAGEN,
  groups = [groep('5b', 'wisb', Object.keys(scores))],
): HTMLElement {
  const students: Student[] = Object.keys(scores).map((id) => ({ id, schoolsoort: ['Vwo'] }));
  const data = {
    exam: { id: 'x', subject: 'wi', jaarlaag: '5', questions } as Exam,
    students,
    byStudent: new Map(students.map((s) => [s.id, { questionScores: scores[s.id]! }])),
    groupOf: (s: Student) => groups.find((g) => g.student_ids.includes(s.id)),
  } as unknown as ExamOverviewData;
  const sections = groups.map((g) => ({
    name: `Groep ${g.name}`,
    students: students.filter((s) => g.student_ids.includes(s.id)),
  }));
  const el = document.createElement('div');
  el.innerHTML = onderwerpenHtml(data, sections, o, telling, (s) => s.id);
  return el;
}
const tekst = (e: Element): string => e.textContent.replace(/\s+/g, ' ').trim();
const regels = (el: Element) =>
  [...el.querySelectorAll('.xo-ow')].map((r) => [...r.children].map(tekst).filter(Boolean));
const rijen = (el: Element) =>
  [...el.querySelectorAll('tbody tr')].map((r) => [...r.children].map(tekst));

describe('tab Onderwerpen', () => {
  it('the example of the user, Verdeelde punten and Volle punten', () => {
    const scores = { Anna: { '1': 2, '2': 2 } };
    expect(regels(html(stand('wisb'), scores))).toEqual([
      ['C1 Afgeleide', '1 vraag', '50%'],
      ['Raaklijnen', '1 vraag', '50%'],
      ['C2 Technieken', '2 vragen', '75%'],
      ['Kettingregel', '2 vragen', '75%'],
    ]);
    const vol = html(stand('wisb'), scores, 'vol');
    expect(regels(vol).map((r) => r[2])).toEqual(['50%', '50%', '67%', '67%']);
    expect(tekst(vol.querySelector('.ov-meanline')!)).toBe('Volle punten · 1 leerling');
    expect(tekst(vol.querySelector('.xo-ow__rest')!)).toBe(
      '1 vraag (3 punten) heeft geen onderwerp en telt hier niet mee.',
    );
  });

  it('a row per student and the pooled points of the group; nothing entered is a dash', () => {
    // Kettingregel: Anna 3 / 4 and Bram 0 / 2, so 3 / 6 = 50%, not the average of 75% and 0%.
    const el = html(stand('wisb'), { Anna: { '1': 2, '2': 2 }, Bram: { '2': 0 }, Chris: {} });
    expect(rijen(el)).toEqual([
      ['Groep 5b · 3 leerlingen', ''],
      ['Anna', '50%', '75%'],
      ['Bram', '—', '0%'],
      ['Chris', '—', '—'],
      ['GROEP', '50%', '50%'],
    ]);
    expect(el.querySelector('tbody [title]')!.getAttribute('title')).toBe('1 van 2 punten');
    expect(tekst(el.querySelector('.ov-meanline')!)).toBe('Verdeelde punten · 2 leerlingen');
  });

  it('a heading has the code beside the name, and the whole of it as its tooltip', () => {
    const el = html(stand('wisb'), { Anna: { '1': 2 } });
    const koppen = [...el.querySelectorAll('th.xo-ow-kop')];
    expect(koppen.map(tekst)).toEqual(['C1 Raaklijnen', 'C2 Kettingregel']);
    expect(koppen.map((k) => k.getAttribute('title'))).toEqual(koppen.map(tekst));
    // Only the name is cut off.
    expect(koppen.map((k) => tekst(k.querySelector('.slant__name')!))).toEqual([
      'Raaklijnen',
      'Kettingregel',
    ]);
  });

  it('two vakken stay apart; an unknown onderwerp is the last line', () => {
    const vragen: Exam['questions'] = [
      { id: '1', max_points: 4, rtti: 'R', onderwerpen: ['wisa-ke', 'wisc-ke', 'weg'] },
    ];
    const groups = [groep('5a', 'wisa', ['Amir']), groep('5c', 'wisc', ['Chloé'])];
    const scores = { Amir: { '1': 1 }, Chloé: { '1': 4 } };
    const el = html(stand('wisa', 'wisc'), scores, undefined, vragen, groups);
    expect(rijen(el).filter((r) => r.length > 2)).toEqual([
      ['Amir', '25%', '25%', '—', '—'],
      ['GROEP', '25%', '25%', '—', '—'],
      ['Chloé', '—', '—', '100%', '100%'],
      ['GROEP', '—', '—', '100%', '100%'],
    ]);
    expect(regels(el).map((r) => r[0])).toEqual([
      ...['C2 Technieken', 'Kettingregel', 'Onbekend onderwerp'],
      ...['C2 Technieken', 'Kettingregel', 'Onbekend onderwerp'],
    ]);
  });

  it('says why there is nothing', () => {
    const leeg = (el: HTMLElement) => tekst(el);
    const o = stand('wisb');
    expect(leeg(html(o, { Anna: { '1': 1 } }, undefined, [VRAGEN[2]!]))).toContain(
      'nog geen onderwerpen',
    );
    expect(leeg(html(o, { Anna: {} }))).toBe('Nog geen scores ingevoerd.');
    // A list that did not open: no percentages (section 4.6 of the note).
    const dicht = html({ ...o, compleet: false }, { Anna: { '1': 1 } });
    expect(leeg(dicht)).toContain('kon niet worden gelezen');
    expect(dicht.querySelector('.xo-ow, table')).toBeNull();
  });

  it('a student or name from outside is text', () => {
    const el = html(stand('wisb'), { '<img src=x>': { '1': 1 } });
    expect(el.querySelector('img')).toBeNull();
  });
});

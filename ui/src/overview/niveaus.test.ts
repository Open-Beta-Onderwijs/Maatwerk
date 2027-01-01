// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The shared parts of the overviews for every taxonomie (M6.4): colours, card, graph, switches.

import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../domain/attempts';
import type { TaxonomieMetNiveaus } from '../domain/grades';
import { niveauStijlen } from '../domain/niveau-stijl';
import { niveauPercents, pooledNiveaus } from '../domain/statistics';
import type { Exam } from '../domain/types';
import { rttiCardHtml } from './rtti-card';
import { rttiLegendHtml, rttiLineHtml, rttiLineModel } from './rtti-line';
import {
  focusWissel,
  gekozenWissel,
  niveauWisselHtml,
  taxonomieAantallen,
  taxonomieWisselHtml,
} from './wissel';

const draw = (html: string): HTMLElement => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
};

describe('the colours of the levels', () => {
  it('four for RTTI and OBIT, six for Bloom, none without levels', () => {
    const kleuren = (t: Parameters<typeof niveauStijlen>[0]) =>
      niveauStijlen(t).map((n) => `${n.letter} ${n.naam}: ${n.kleur}`);
    expect(kleuren('rtti')).toEqual([
      'R reproductie: r',
      'T1 training: t1',
      'T2 transfer: t2',
      'I inzicht: i',
    ]);
    expect(kleuren('obit')).toEqual([
      'O onthouden: r',
      'B begrijpen: t1',
      'I integreren: t2',
      'T toepassen: i',
    ]);
    expect(kleuren('bloom')).toEqual([
      'O onthouden: r',
      'B begrijpen: bloom2',
      'T toepassen: t1',
      'A analyseren: bloom4',
      'E evalueren: t2',
      'C creëren: i',
    ]);
    expect(kleuren('geen')).toEqual([]);
    expect(kleuren(null)).toEqual([]);
  });
});

describe('the card of the levels', () => {
  it('draws the six of Bloom and names them', () => {
    const el = draw(
      rttiCardHtml({ title: '4A', taxonomie: 'bloom', pcts: [80, 70, 60, 50, 0, null] }),
    );
    expect(el.querySelector('[role=img]')!.getAttribute('aria-label')).toBe(
      'Bloom 4A: O 80%, B 70%, T 60%, A 50%, E 0%, C NVT',
    );
    const cols = [...el.querySelectorAll('.ov-rcard__col')];
    expect(cols.map((c) => c.getAttribute('title'))).toEqual([
      'O onthouden: 80%',
      'B begrijpen: 70%',
      'T toepassen: 60%',
      'A analyseren: 50%',
      'E evalueren: 0%',
      'C creëren: NVT',
    ]);
    expect(el.querySelector('.ov-rcard__keys')!.textContent).toBe('OBTAEC');
  });
});

describe('the graph of the levels', () => {
  const points = (n: number, pcts: (i: number) => number[]) =>
    Array.from({ length: n }, (_, i) => ({
      exam: { id: `t${i}`, volgnummer: 301 + i, questions: [] } as unknown as Exam,
      pcts: pcts(i),
    }));

  it.each([
    [4, 1000],
    [10, 1000],
  ])('has all six of Bloom, no percentage over another and no line through one: %i', (n, width) => {
    const list = points(n, (i) => [88, 84 - (i % 5), 71, 69, 40 + ((i * 11) % 30), 12]);
    const html = rttiLineHtml(rttiLineModel(list, width, 250, null, 'bloom'), 'verloop');
    const svg = new DOMParser().parseFromString(html, 'text/html');
    const texts = [...svg.querySelectorAll('.ov-rline__value')].map((t) => {
      const [x, y] = [Number(t.getAttribute('x')), Number(t.getAttribute('y'))];
      return { text: t.textContent, x0: x, x1: x + 35, y0: y - 8, y1: y };
    });
    expect(texts).toHaveLength(6 * n);
    expect(texts.slice(0, 6).map((t) => t.text)).toEqual([
      'O 88%',
      'B 84%',
      'T 71%',
      'A 69%',
      'E 40%',
      'C 12%',
    ]);
    for (const t of texts) expect(t.x1).toBeLessThanOrEqual(width);
    const over = texts.filter((a, i) =>
      texts.some((b, j) => j > i && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1),
    );
    expect(over).toEqual([]);
    const pieces = [...svg.querySelectorAll('[stroke-dasharray]')].flatMap((line) =>
      line
        .getAttribute('d')!
        .split('M')
        .filter(Boolean)
        .map((p) => p.split('L').map((xy) => xy.split(',').map(Number) as [number, number])),
    );
    expect(pieces.length).toBeGreaterThan(0);
    const through = pieces.filter(([a, b]) =>
      Array.from({ length: 101 }, (_, k) => k / 100).some((k) => {
        const x = a![0] + k * (b![0] - a![0]);
        const y = a![1] + k * (b![1] - a![1]);
        return texts.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1);
      }),
    );
    expect(through).toEqual([]);
  });

  it('has the letter before the percentages of RTTI too (M6 decision 97)', () => {
    const m = rttiLineModel(
      points(1, () => [80, 70, 60, 50]),
      1000,
      250,
    );
    expect(m.dots.map((d) => d.text)).toEqual(['R 80%', 'T1 70%', 'T2 60%', 'I 50%']);
    expect(m.dots[1]!.tip).toBe('T1 301: 70%');
  });

  it('has the legend of its taxonomie', () => {
    expect(draw(rttiLegendHtml('obit')).textContent).toBe(
      'O onthoudenB begrijpenI integrerenT toepassen',
    );
    expect(draw(rttiLegendHtml()).textContent).toBe('R reproductieT1 trainingT2 transferI inzicht');
  });
});

describe('the percentages of a taxonomie', () => {
  it('are in the order of its levels, null without points', () => {
    const exam: Exam = {
      id: 'o',
      n_term: 1,
      taxonomie: 'obit',
      questions: [
        { id: 'q1', max_points: 10, rtti: '', niveau: 'O' },
        { id: 'q2', max_points: 10, rtti: '', niveau: 'I' },
      ],
    };
    const history: HistoryEntry[] = [{ exam, questionScores: { q1: 5, q2: 9 } }];
    expect(niveauPercents(pooledNiveaus(history), 'obit')).toEqual([50, null, 90, null]);
    expect(niveauPercents(pooledNiveaus(history), 'rtti')).toEqual([null, null, null, null]);
  });
});

describe('the switches', () => {
  const toets = (taxonomie?: string, extra: Partial<Exam> = {}) =>
    ({ id: 'x', taxonomie, questions: [{ id: 'q1', rtti: '', max_points: 1 }], ...extra }) as Exam;

  it('counts the toetsen per taxonomie, what the sectie has voorop first', () => {
    const list = [
      toets(),
      toets('bloom'),
      toets(),
      toets('geen'),
      toets('iets-nieuws'),
      toets('bloom', { kind: 'po' }),
    ];
    const aantal = (voorop: TaxonomieMetNiveaus | 'geen') =>
      taxonomieAantallen(list, voorop).map((t) => `${t.taxonomie} ${t.n}`);
    expect(aantal('rtti')).toEqual(['rtti 2', 'bloom 1']);
    expect(aantal('bloom')).toEqual(['bloom 1', 'rtti 2']);
    expect(aantal('geen')).toEqual(['rtti 2', 'bloom 1']);
  });

  it('are not there with nothing to choose', () => {
    expect(niveauWisselHtml('groep', ['vwo'], 'vwo')).toBe('');
    expect(taxonomieWisselHtml([{ taxonomie: 'rtti', n: 4 }], 'rtti')).toBe('');
  });

  it('say what was chosen, and take the focus back when drawn again', () => {
    const aantallen = taxonomieAantallen([toets(), toets(), toets('bloom')], 'rtti');
    const el = draw(
      niveauWisselHtml('groep', ['havo', 'vwo'], 'vwo') + taxonomieWisselHtml(aantallen, 'rtti'),
    );
    const stand = () =>
      [...el.querySelectorAll('button')].map(
        (b) => `${b.textContent} ${b.getAttribute('aria-pressed')}`,
      );
    expect(stand()).toEqual(['Havo false', 'Vwo true', 'RTTI (2) true', 'Bloom (1) false']);
    const [havo, , , bloom] = [...el.querySelectorAll('button')];
    expect(bloom!.title).toBe('1 toets met Bloom');
    expect(gekozenWissel(havo!)).toEqual({ soort: 'groep', waarde: 'havo' });
    expect(gekozenWissel(el)).toBeNull();
    el.innerHTML = niveauWisselHtml('groep', ['havo', 'vwo'], 'havo');
    document.body.append(el);
    focusWissel(el, 'groep');
    expect(document.activeElement?.textContent).toBe('Havo');
    el.remove();
  });
});

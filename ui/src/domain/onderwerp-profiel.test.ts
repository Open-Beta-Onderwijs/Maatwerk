// SPDX-License-Identifier: AGPL-3.0-or-later

// The examples of docs/notes/M5.10-results-per-onderwerp.md with their lists: which links of several
// toetsen come on one line (M5 decision 158). The arithmetic itself: onderwerpen-golden.test.ts.

import { describe, expect, it } from 'vitest';
import type { EindtermenLijst } from './eindtermen';
import { keuzeVakken, Onderwerpen, verenigd, type KeuzeBron } from './onderwerp-keuze';
import { profielOnderwerpen, type EigenLijst, type ProfielToets } from './onderwerp-profiel';
import type { Telling } from './statistics';
import type { Exam, Question, QuestionScores } from './types';

const sub = (id: string, code: string, naam: string) => ({
  ...{ id, code, naam, keuze: false, examen: null, subdomeinen: [], eindtermen: [] },
});
type Ow = EindtermenLijst['onderwerpen'][number];
const ow = (id: string, onder: string, naam: string, more: Partial<Ow> = {}): Ow => ({
  ...{ id, onder, naam },
  ...more,
});
const oud = { archief: true };

/** A list of a vak with C1 Afgeleide and C2 Technieken; their ids start with `x`. */
function bron(x: string, soort: string, onderwerpen: Ow[], vak = 'wisb'): KeuzeBron {
  return {
    ...{ vak, soorten: [soort], jaarlagen: ['4'], nummers: {}, programma: `${x}p` },
    catalogus: {
      programmas: [
        {
          ...{ id: `${x}p`, naam: 'Wiskunde', tm: null, jaarlagen: ['4'], suggesties: [] },
          domeinen: [sub(`${x}c1`, 'C1', 'Afgeleide'), sub(`${x}c2`, 'C2', 'Technieken')],
        },
      ],
    },
    lijst: { id: `${vak}_${x}`, vak, schoolsoorten: [soort], domeinen: [], onderwerpen },
    plan: { hoofdstukken: [] },
  };
}
const havo = (...extra: Ow[]) => bron('h', 'Havo', [ow('h-ke', 'hc2', 'Kettingregel'), ...extra]);
const vwo = (...extra: Ow[]) =>
  bron('v', 'Vwo', [ow('v-ke', 'vc2', 'Kettingregel'), ow('v-ra', 'vc1', 'Raaklijnen'), ...extra]);

/** A question: its points, its score (null: still empty) and its onderwerpen. */
type Vraag = [max: number, score: number | null, ...ids: string[]];
function toets(
  lijsten: KeuzeBron[],
  soorten: string[],
  vragen: Vraag[],
  { vak = 'wisb', elders = [] as KeuzeBron[] } = {},
): ProfielToets {
  const questions = vragen.map(([max_points, , ...onderwerpen], i) => ({
    ...{ id: `q${i + 1}`, max_points, rtti: 'R', onderwerpen },
  })) as Question[];
  const questionScores: QuestionScores = {};
  vragen.forEach(([, score], i) => score !== null && (questionScores[`q${i + 1}`] = score));
  return {
    exam: { id: `t-${vragen.join()}`, questions } as Exam,
    questionScores,
    onderwerpen: new Onderwerpen(keuzeVakken(lijsten), ...elders),
    leerling: { schoolsoorten: soorten, vak },
  };
}
const n1 = (x: number) => Math.round(x * 10) / 10;
/** `C2 Kettingregel 3/4 75% 2v`, with another vak than `huidig` in front. */
function regels(
  toetsen: ProfielToets[],
  telling: Telling = 'verdeeld',
  huidig = ['wisb'],
  eigen?: EigenLijst,
) {
  const r = profielOnderwerpen(toetsen, huidig, telling, eigen);
  return r.vakken.flatMap((v) =>
    [
      ...v.plekken.flatMap((p) => p.regels.map((x) => ({ ...x, naam: `${p.code} ${x.naam}` }))),
      ...(v.onbekend ? [{ ...v.onbekend, naam: '?' }] : []),
    ].map(
      ({ naam, uitslag: { points, pct }, vragen }) =>
        `${huidig.includes(v.vak) ? '' : `${v.vak}: `}${naam} ${n1(points.scored)}/${n1(points.max)} ${pct}% ${vragen}v`,
    ),
  );
}

describe('several toetsen of a student', () => {
  const [T1, T2, VORIG] = [
    toets(
      [vwo()],
      ['Vwo'],
      [
        [4, 2, 'v-ke', 'v-ra'],
        [2, 2, 'v-ke'],
      ],
    ),
    toets([vwo()], ['Vwo'], [[6, 3, 'v-ke']]),
    toets([vwo()], ['Vwo'], [[4, 4, 'v-ke']]),
  ] as const;

  it('section 1: the points are added up', () => {
    expect(regels([T1, T2])).toEqual(['C1 Raaklijnen 1/2 50% 1v', 'C2 Kettingregel 6/10 60% 3v']);
    expect(regels([T1, T2], 'vol')[1]).toBe('C2 Kettingregel 7/12 58% 3v');
    expect(regels([VORIG, T1, T2])[1]).toBe('C2 Kettingregel 10/14 71% 4v');
    expect(regels([VORIG, T1, T2], 'vol')[1]).toBe('C2 Kettingregel 11/16 69% 4v');
  });

  it('question 1: a toets without onderwerpen adds nothing and is not one of the toetsen', () => {
    const zonder = toets([vwo()], ['Vwo'], [[4, 4]]);
    const T3 = toets([vwo()], ['Vwo'], [[4, 3, 'v-ke']]);
    expect(regels([zonder, T3])).toEqual(['C2 Kettingregel 3/4 75% 1v']);
    expect(profielOnderwerpen([zonder, T3], [], 'verdeeld').toetsen).toEqual([T3.exam]);
  });

  it('question 2: from havo to vwo is one line, each toets with its own list', () => {
    const h = toets([havo()], ['Havo'], [[4, 4, 'h-ke']]);
    const v = toets([vwo()], ['Vwo'], [[4, 2, 'v-ke', 'v-ra']]);
    expect(regels([h, v])).toEqual(['C1 Raaklijnen 1/2 50% 1v', 'C2 Kettingregel 5/6 83% 2v']);
    expect(regels([h, v], 'vol')).toEqual([
      'C1 Raaklijnen 2/4 50% 1v',
      'C2 Kettingregel 6/8 75% 2v',
    ]);
  });

  it('a link of the other list still takes no part in a toets of the old schoolsoort', () => {
    // As the Toetsoverzicht of that toets, also for a student who is both.
    const h = toets([havo()], ['Havo', 'Vwo'], [[4, 4, 'h-ke', 'v-ra']], { elders: [vwo()] });
    const v = toets([vwo()], ['Vwo'], [[4, 2, 'v-ra']]);
    expect(regels([h, v])).toEqual(['C1 Raaklijnen 2/4 50% 1v', 'C2 Kettingregel 4/4 100% 1v']);
  });

  it('question 3: an archived onderwerp and the new one with its name are one line', () => {
    const lijst = () =>
      vwo(ow('n1', 'vc1', 'Newton', oud), ow('n2', 'vc1', 'Newton'), ow('wr', 'vc1', 'Wrijving'));
    const toetsen = [
      toets([lijst()], ['Vwo'], [[4, 1, 'n1']]),
      toets([lijst()], ['Vwo'], [[4, 4, 'n2', 'wr']]),
    ];
    expect(regels(toetsen)).toEqual(['C1 Newton 3/6 50% 2v', 'C1 Wrijving 2/2 100% 1v']);
    expect(regels(toetsen, 'vol')).toEqual(['C1 Newton 5/8 63% 2v', 'C1 Wrijving 4/4 100% 1v']);
  });

  it('question 4: an empty question counts in the number, a toets without a score does not', () => {
    const a = toets(
      [vwo()],
      ['Vwo'],
      [
        [4, 3, 'v-ke'],
        [2, null, 'v-ke'],
      ],
    );
    const b = toets([vwo()], ['Vwo'], [[2, 1, 'v-ke']]);
    const hand = toets([vwo()], ['Vwo'], [[4, null, 'v-ke']]);
    expect(regels([a, b, hand])).toEqual(['C2 Kettingregel 4/6 67% 3v']);
  });

  it('an onderwerp stands at its place in the newest toets', () => {
    const h = toets(
      [bron('h', 'Havo', [ow('h-x', 'hc1', 'Hellingen')])],
      ['Havo'],
      [[4, 4, 'h-x']],
    );
    const v = toets([bron('v', 'Vwo', [ow('v-x', 'vc2', 'Hellingen')])], ['Vwo'], [[4, 2, 'v-x']]);
    expect(regels([h, v])[0]).toMatch(/^C2.* Hellingen 6\/8 75% 2v$/);
  });

  it('M5 decision 172: the subdomeinen in the order of their code, whichever toets is the newest', () => {
    const met = (x: string, soort: string, codes: string[]): KeuzeBron => {
      const b = bron(x, soort, [
        ...codes.map((c) => ow(`${x}-${c}`, `${x}${c}`, `Over ${c}`)),
        ow(`${x}-p`, `${x}p2`, `Practicum ${x}`),
        ow(`${x}-q`, `${x}p1`, `Verslag ${x}`),
      ]);
      b.catalogus.programmas[0]!.domeinen = codes.map((c) => sub(`${x}${c}`, c, `Domein ${c}`));
      b.lijst.domeinen = [1, 2].map((n) => ({ id: `${x}p${n}`, naam: `Eigen ${x}${n}` }));
      return { ...b, nummers: { [`${x}p1`]: 'X1', [`${x}p2`]: 'X2' } };
    };
    const [H, V] = [met('h', 'Havo', ['B', 'C2', 'C10']), met('v', 'Vwo', ['C1', 'C3', 'D1'])];
    const alle = (b: KeuzeBron, soort: string) =>
      toets(
        [b],
        [soort],
        b.lijst.onderwerpen.map((o): Vraag => [2, 1, o.id]),
      );
    const [h, v] = [alle(H, 'Havo'), alle(V, 'Vwo')];
    const codes = (toetsen: ProfielToets[]) =>
      profielOnderwerpen(toetsen, ['wisb'], 'verdeeld').vakken[0]!.plekken.map((p) => p.code);
    for (const toetsen of [
      [h, v],
      [v, h],
    ])
      expect(codes(toetsen).join(' ')).toBe('B C1 C2 C3 C10 D1 X1 X1 X2 X2');
  });

  it('another vak is another line, after the vak of now', () => {
    const a = bron('a', 'Vwo', [ow('a-ke', 'ac2', 'Kettingregel')], 'wisa');
    const toetsen = [T2, toets([a], ['Vwo'], [[4, 1, 'a-ke']], { vak: 'wisa' })];
    expect(regels(toetsen, 'verdeeld', ['wisb'])).toEqual([
      'C2 Kettingregel 3/6 50% 1v',
      'wisa: C2 Kettingregel 1/4 25% 1v',
    ]);
    expect(regels(toetsen, 'verdeeld', ['wisa'])[0]).toBe('C2 Kettingregel 1/4 25% 1v');
  });

  it('unknown ones share a line and keep their part', () => {
    const toetsen = [
      toets([vwo()], ['Vwo'], [[4, 4, 'v-ke', 'weg-1']]),
      toets([vwo()], ['Vwo'], [[2, 1, 'weg-2']]),
    ];
    expect(regels(toetsen)).toEqual(['C2 Kettingregel 2/2 100% 1v', '? 3/4 75% 2v']);
  });

  describe('M5 decision 164: a copy with another name', () => {
    const H = havo(ow('h-n', 'hc1', 'Wetten van Newton'), ow('h-w', 'hc1', 'Wrijving'));
    const V = vwo(ow('v-n', 'vc1', 'Newton 1, 2 en 3', { herkomst: 'h-n' }));
    const h = toets(
      [H],
      ['Havo'],
      [
        [4, 1, 'h-n'],
        [2, 2, 'h-w'],
        [2, 1, 'hc2'],
      ],
    );
    const v = toets([V], ['Vwo'], [[4, 4, 'v-n']]);
    const nu = (schoolsoorten: string[], ...lijsten: KeuzeBron[]): EigenLijst => ({
      schoolsoorten,
      onderwerpen: verenigd([
        new Onderwerpen(keuzeVakken(lijsten)),
        ...[v, h].map((t) => t.onderwerpen),
      ]),
    });
    const newton = (toetsen: ProfielToets[], eigen: EigenLijst) =>
      regels(toetsen, 'verdeeld', ['wisb'], eigen).find((r) => /Newton/.test(r));

    it('has the name of the list of the student now, whichever toets is the newest', () => {
      expect(newton([h, v], nu(['Vwo'], V))).toBe('C1 Newton 1, 2 en 3 5/8 63% 2v');
      expect(newton([v, h], nu(['Vwo'], V))).toBe('C1 Newton 1, 2 en 3 5/8 63% 2v');
      expect(newton([h, v], nu(['Havo'], H))).toBe('C1 Wetten van Newton 5/8 63% 2v');
    });

    it('also when no toets here uses that list; the rest keeps its name', () => {
      expect(regels([h], 'verdeeld', ['wisb'], nu(['Vwo'], V))).toEqual([
        'C1 Newton 1, 2 en 3 1/4 25% 1v',
        'C1 Wrijving 2/2 100% 1v',
        'C2 Heel domein 1/2 50% 1v',
      ]);
    });

    it('with both schoolsoorten the havo name', () => {
      expect(newton([h, v], nu(['Havo', 'Vwo'], H, V))).toBe('C1 Wetten van Newton 5/8 63% 2v');
      expect(newton([v], nu(['Havo', 'Vwo'], H, V))).toBe('C1 Wetten van Newton 4/4 100% 1v');
    });
  });

  it('without toetsen there is nothing', () => {
    expect(profielOnderwerpen([], [], 'verdeeld')).toEqual({ toetsen: [], vakken: [] });
  });
});

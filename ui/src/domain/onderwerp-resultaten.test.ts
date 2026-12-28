// SPDX-License-Identifier: AGPL-3.0-or-later

// Every case is a question of docs/notes/M5.9-results-per-onderwerp.md (M5 decision 144).

import { describe, expect, it } from 'vitest';
import type { EindtermenLijst } from './eindtermen';
import { keuzeVakken, Onderwerpen, type KeuzeBron } from './onderwerp-keuze';
import { onderwerpIndeling, tellingVan, type Leerling } from './onderwerp-resultaten';
import { topicResults } from './statistics';
import type { Question } from './types';

const sub = (id: string, code: string, naam: string) => ({
  id,
  code,
  naam,
  keuze: false,
  examen: null,
  subdomeinen: [],
  eindtermen: [],
});
const ow = (id: string, onder: string, naam: string, more: object = {}) => ({
  id,
  onder,
  naam,
  ...more,
});

/** Domein C with C1 Afgeleide and C2 Technieken; ids start with `x`. */
function bron(
  x: string,
  schoolsoorten: string[],
  more: Partial<EindtermenLijst> = {},
  vak = 'wisb',
): KeuzeBron {
  const c = { ...sub(`${x}c`, 'C', 'Differentiëren'), subdomeinen: [] as ReturnType<typeof sub>[] };
  c.subdomeinen = [sub(`${x}c1`, 'C1', 'Afgeleide'), sub(`${x}c2`, 'C2', 'Technieken')];
  return {
    vak,
    soorten: schoolsoorten.slice(0, 1),
    jaarlagen: ['4'],
    catalogus: {
      programmas: [
        {
          id: `${x}p`,
          naam: 'Wiskunde',
          tm: null,
          jaarlagen: ['4'],
          domeinen: [c],
          suggesties: [],
        },
      ],
    },
    lijst: { id: `${vak}_${x}`, vak, schoolsoorten, domeinen: [], onderwerpen: [], ...more },
    nummers: { eigen: 'X1' },
    programma: `${x}p`,
    plan: { hoofdstukken: [] },
  };
}
const havo = bron('h', ['Havo'], {
  domeinen: [{ id: 'eigen', naam: 'Herhaling' }],
  onderwerpen: [
    ow('h-ke', 'hc2', 'Kettingregel'),
    ow('h-pr', 'hc2', 'Productregel'),
    ow('h-oud', 'hc2', 'Oude regel', { archief: true }),
    ow('h-br', 'eigen', 'Breuken'),
  ],
});
const vwo = bron('v', ['Vwo', 'Gymnasium'], {
  onderwerpen: [ow('v-ke', 'vc2', 'Kettingregel'), ow('v-ra', 'vc1', 'Raaklijnen')],
});
const q = (id: string, onderwerpen?: string[], max_points = 4, kind?: Question['kind']): Question =>
  ({ id, max_points, ...(onderwerpen && { onderwerpen }), ...(kind && { kind }) }) as Question;

const deel = (bronnen: KeuzeBron[], questions: Question[], ...elders: KeuzeBron[]) =>
  onderwerpIndeling(questions, new Onderwerpen(keuzeVakken(bronnen), ...elders));
/** The names of the lines that a question counts on for a student, with the totals above. */
function telt(d: ReturnType<typeof deel>, l: Leerling, id = '1'): string[] {
  const namen = new Map(
    d.vakken.flatMap((v) => [
      ...v.blokken.flatMap((b) => [
        [b.key, b.code] as const,
        ...b.regels.map((r) => [r.key, r.naam] as const),
      ]),
      [v.onbekend, 'onbekend'] as const,
    ]),
  );
  return (d.links(l)[id] ?? []).map((k) =>
    [k.vak, namen.get(k.item) ?? '?', ...k.totals.map((t) => namen.get(t) ?? '?')].join(' > '),
  );
}
const HAVO: Leerling = { schoolsoorten: ['Havo'], vak: 'wisb' };
const VWO: Leerling = { schoolsoorten: ['Vwo'], vak: 'wisb' };

describe('the lines', () => {
  it('stand under their subdomein in the order of the list, the whole one last', () => {
    const d = deel([havo], [q('1', ['h-br', 'hc2']), q('2', ['h-pr', 'h-ke']), q('3', ['h-oud'])]);
    expect(
      d.vakken[0]!.blokken.map((b) => [b.code, b.naam, b.eigen, ...b.regels.map((r) => r.naam)]),
    ).toEqual([
      ['C2', 'Technieken', false, 'Kettingregel', 'Productregel', 'Oude regel', 'Heel subdomein'],
      ['X1', 'Herhaling', true, 'Breuken'],
    ]);
  });

  it('the subdomeinen stand in the order of their code, also of havo and vwo together (M5 decision 172)', () => {
    const met = (x: string, soort: string, codes: string[]): KeuzeBron => {
      const b = bron(x, [soort], {
        domeinen: [{ id: `${x}-eigen`, naam: `Eigen ${x}` }],
        onderwerpen: [
          ow(`${x}-e`, `${x}-eigen`, `Los ${x}`),
          ...codes.map((c) => ow(`${x}-${c}`, `${x}${c}`, `Over ${c}`)),
        ],
      });
      b.catalogus.programmas[0]!.domeinen = codes.map((c) => sub(`${x}${c}`, c, `Domein ${c}`));
      return { ...b, nummers: { [`${x}-eigen`]: 'A' } };
    };
    const [H, V] = [met('h', 'Havo', ['B', 'C2', 'C10']), met('v', 'Vwo', ['C1', 'C3', 'D1'])];
    const ids = [H, V].flatMap((b) => b.lijst.onderwerpen.map((o) => o.id));
    for (const bronnen of [
      [H, V],
      [V, H],
    ]) {
      const d = deel(bronnen, [q('1', ids)]);
      const codes = d.vakken[0]!.blokken.map((b) => b.code);
      expect(codes.join(' ')).toBe('B C1 C2 C3 C10 D1 A A');
      // The rapport, where each student has the lines of their own list with a result.
      const namen = d.regels({ schoolsoorten: ['Vwo'], vak: 'wisb' }).map((r) => r.naam);
      expect(namen.slice(0, 6)).toEqual(
        ['B', 'C1', 'C2', 'C3', 'C10', 'D1'].map((c) => `Over ${c}`),
      );
    }
  });

  it('a question without an onderwerp is counted, a bonus question is not', () => {
    const d = deel([havo], [q('1'), q('2', []), q('3', ['h-ke']), q('4', undefined, 3, 'bonus')]);
    expect(d.zonder.map((x) => x.id)).toEqual(['1', '2']);
    expect(d.elders).toEqual([]);
  });
});

describe('what counts for a student', () => {
  it('question 1 and 2: a whole subdomein is a part and has its own line', () => {
    const d = deel([havo], [q('1', ['hc2', 'h-ke'])]);
    expect(telt(d, HAVO)).toEqual(['wisb > Heel subdomein > C2', 'wisb > Kettingregel > C2']);
  });

  it('question 3: only the student’s own list; one of both lists is one line', () => {
    const d = deel([havo, vwo], [q('1', ['h-ke', 'v-ke', 'v-ra'])]);
    expect(telt(d, HAVO)).toEqual(['wisb > Kettingregel > C2']);
    expect(telt(d, VWO)).toEqual(['wisb > Kettingregel > C2', 'wisb > Raaklijnen > C1']);
    expect(d.vakken[0]!.blokken.map((b) => b.regels.length)).toEqual([1, 1]);
  });

  it('question 4: of both lists while the question holds one of them', () => {
    const d = deel([havo, vwo], [q('1', ['v-ke'])]);
    expect(telt(d, HAVO)).toEqual(['wisb > Kettingregel > C2']);
  });

  it('several, no or another schoolsoort', () => {
    const d = deel([havo, vwo], [q('1', ['h-pr', 'v-ra'])]);
    const beide = ['wisb > Productregel > C2', 'wisb > Raaklijnen > C1'];
    const van = (...schoolsoorten: string[]) => telt(d, { schoolsoorten, vak: 'wisb' });
    expect(van('Havo', 'Vwo')).toEqual(beide);
    expect(van()).toEqual(beide);
    expect(van('Vmbo-tl')).toEqual(beide);
    // Gymnasium has the list of vwo, also in a toets for havo and vwo.
    expect(van('Gymnasium')).toEqual(['wisb > Raaklijnen > C1']);
  });

  it('question 5: the vak of the class; unknown: both vakken', () => {
    const a = bron('a', ['Vwo'], { onderwerpen: [ow('a-ve', 'ac1', 'Verbanden')] }, 'wisa');
    // A copy in the list of the other vak is another onderwerp.
    const c = bron(
      'c',
      ['Vwo'],
      { onderwerpen: [ow('c-ve', 'cc1', 'Verbanden', { herkomst: 'a-ve' })] },
      'wisc',
    );
    const d = deel([a, c], [q('1', ['a-ve', 'c-ve']), q('2', ['a-ve'])]);
    const van = (vak: string | null, id = '1') => telt(d, { schoolsoorten: ['Vwo'], vak }, id);
    expect(van('wisa')).toEqual(['wisa > Verbanden > C1']);
    expect(van('wisc')).toEqual(['wisc > Verbanden > C1']);
    expect(van('wisc', '2')).toEqual([]);
    for (const vak of [null, 'wisb'])
      expect(van(vak)).toEqual(['wisa > Verbanden > C1', 'wisc > Verbanden > C1']);
  });

  it('question 6: each unknown one keeps its part, on one line without a subdomein', () => {
    const d = deel([havo], [q('1', ['h-ke', 'weg-1', 'weg-2'])]);
    expect(telt(d, HAVO)).toEqual([
      'wisb > Kettingregel > C2',
      'wisb > ? > onbekend',
      'wisb > ? > onbekend',
    ]);
    const items = d.links(HAVO)['1']!.map((k) => k.item);
    expect(new Set(items).size).toBe(3);
  });

  it('an archived one counts and keeps its place', () => {
    const d = deel([havo], [q('1', ['h-oud'])]);
    expect(telt(d, HAVO)).toEqual(['wisb > Oude regel > C2']);
  });

  it('one of another vak or schoolsoort takes no part', () => {
    const d = deel([havo], [q('1', ['h-ke', 'v-ra']), q('2', ['v-ra'])], vwo);
    expect(telt(d, HAVO)).toEqual(['wisb > Kettingregel > C2']);
    expect(d.links(HAVO)['2']).toBeUndefined();
    expect([d.zonder.length, d.elders.map((x) => x.id)]).toEqual([0, ['2']]);
  });

  it('of the other list, but the same onderwerp: it counts, as the picker shows', () => {
    const d = deel([havo], [q('1', ['v-ke'])], vwo);
    expect(telt(d, HAVO)).toEqual(['wisb > Kettingregel > C2']);
  });

  it('an onderwerp of which the place is unknown has a line without a code', () => {
    const los = bron('l', ['Havo'], { onderwerpen: [ow('l-1', 'niet-bekend', 'Los')] });
    const d = deel([los], [q('1', ['l-1'])]);
    expect(d.vakken[0]!.blokken.map((b) => [b.code, b.naam])).toEqual([['', 'Zonder plek']]);
    expect(telt(d, HAVO)).toEqual(['wisb > Los > ']);
  });
});

// Review M5.9 M1, M5 decision 155: the example of the review.
describe('an onderwerp of havo and vwo that goes to the archive', () => {
  const oud = { archief: true };
  const newton = (x: string) => ow(`${x}-ne`, `${x}c1`, 'Newton');
  const lijst = (x: string, ...onderwerpen: ReturnType<typeof ow>[]) =>
    bron(x, x === 'h' ? ['Havo'] : ['Vwo', 'Gymnasium'], { onderwerpen });
  const wrijving = (x: string, more: object = {}, naam = 'Wrijving') =>
    lijst(x, ow(`${x}-wr`, `${x}c1`, naam, more), newton(x));
  const vragen = [
    { ...q('1', ['h-wr', 'v-wr', 'h-ne', 'v-ne']), rtti: 'R' },
    { ...q('2', ['h-ne', 'v-ne']), rtti: 'R' },
  ] as Question[];
  const BEIDE: Leerling = { schoolsoorten: ['Havo', 'Vwo'], vak: 'wisb' };
  /** Per line its points of the maximum and percentage: question 1 scored 0, question 2 scored 4. */
  function uitslag(d: ReturnType<typeof deel>, l: Leerling = BEIDE, qs = vragen): string[] {
    const { students } = topicResults(
      { id: 't', questions: qs } as never,
      [d.links(l)],
      [{ questionScores: { '1': 0, '2': 4 }, links: 0 }],
      [],
      'verdeeld',
    );
    return d.vakken[0]!.blokken.flatMap((b) =>
      b.regels.map((r) => {
        const p = students[0]!.items[r.key];
        return p ? `${r.naam} ${p.points.scored}/${p.points.max} ${p.pct}` : `${r.naam} —`;
      }),
    );
  }
  const EEN = ['Newton 4/6 67', 'Wrijving 0/2 0'];

  it.each([
    ['nothing', wrijving('h'), wrijving('v')],
    ['the havo one', wrijving('h', oud), wrijving('v')],
    ['the vwo one', wrijving('h'), wrijving('v', oud)],
    ['both', wrijving('h', oud), wrijving('v', oud)],
  ])('stays one line, with %s in the archive', (_, h, v) => {
    const d = deel([h, v], vragen);
    expect(uitslag(d).sort()).toEqual(EEN);
    // For one schoolsoort too, also when the question holds only the link of the other one.
    expect(uitslag(d, HAVO).sort()).toEqual(EEN);
    for (const id of ['h-wr', 'v-wr'])
      for (const l of [HAVO, VWO])
        expect(telt(deel([h, v], [q('1', [id])]), l)).toEqual(['wisb > Wrijving > C1']);
    // The other list is not one of the toets.
    expect(telt(deel([h], [q('1', ['h-wr', 'v-wr'])], v), HAVO)).toEqual(['wisb > Wrijving > C1']);
    expect(telt(deel([h], [q('1', ['v-wr'])], v), HAVO)).toEqual(['wisb > Wrijving > C1']);
  });

  it('renamed in one list they are two, also in the archive', () => {
    for (const more of [{}, oud])
      expect(
        uitslag(deel([wrijving('h', more, 'Weerstand'), wrijving('v')], vragen)).sort(),
      ).toEqual([
        'Newton 4/5.333333333 75',
        'Weerstand 0/1.333333333 0',
        'Wrijving 0/1.333333333 0',
      ]);
  });

  it('an own domein with what is in it stays one too, without a number', () => {
    const eigen = (x: string, more: object = {}) =>
      bron(x, x === 'h' ? ['Havo'] : ['Vwo'], {
        domeinen: [{ id: `${x}-d`, naam: 'Practicum', ...more }],
        onderwerpen: [ow(`${x}-me`, `${x}-d`, 'Meten', more)],
      });
    const d = deel([eigen('h', oud), eigen('v', oud)], [q('1', ['h-me', 'v-me', 'h-d', 'v-d'])]);
    expect(telt(d, BEIDE)).toEqual(['wisb > Meten > ', 'wisb > Heel domein > ']);
    expect(d.vakken[0]!.blokken).toHaveLength(1);
  });

  // M5 decision 158, question 3 (it was apart before).
  it('a name that is twice in one list: the archived one is one with the one that replaced it', () => {
    const nieuw = ow('h-wr2', 'hc1', 'Wrijving');
    const alles = [...vragen, q('3', ['h-wr2', 'v-wr'])];
    const h = lijst('h', ow('h-wr', 'hc1', 'Wrijving', oud), newton('h'), nieuw);
    for (const v of [wrijving('v'), wrijving('v', oud)]) {
      const d = deel([h, v], alles);
      expect(telt(d, BEIDE, '3')).toEqual(['wisb > Wrijving > C1']);
      expect(telt(d, BEIDE)).toEqual(['wisb > Wrijving > C1', 'wisb > Newton > C1']);
      expect(uitslag(d).sort()).toEqual(EEN);
    }
  });

  it('the picker does not offer it, and shows the two links apart', () => {
    const o = new Onderwerpen(keuzeVakken([wrijving('h', oud), wrijving('v')]));
    onderwerpIndeling(vragen, o);
    expect(o.vakken[0]!.plekken[0]!.onderwerpen.map((k) => [k.naam, k.ids])).toEqual([
      ['Newton', ['h-ne', 'v-ne']],
      ['Wrijving', ['v-wr']],
    ]);
    expect(o.koppelingen(['h-wr', 'v-wr']).map((k) => [k.ids, k.archief])).toEqual([
      [['h-wr'], true],
      [['v-wr'], false],
    ]);
  });
});

// M5 decision 158, question 3: the name decides within one list too.
describe('an archived onderwerp and another one with its name in one list', () => {
  const oud = { archief: true };
  const lijst = (...onderwerpen: ReturnType<typeof ow>[]) => bron('h', ['Havo'], { onderwerpen });
  /** How many lines the onderwerpen get, and what is offered. */
  const regels = (bronnen: KeuzeBron[], ids: string[]) =>
    deel(bronnen, [q('1', ids)]).vakken[0]!.blokken.flatMap((b) =>
      b.regels.map((r) => `${b.code} ${r.naam}`),
    );
  const actief = ow('n2', 'hc1', 'Newton');

  it('is one, at the place of the active one', () => {
    expect(regels([lijst(ow('n1', 'hc2', 'newton', oud), actief)], ['n1', 'n2'])).toEqual([
      'C1 Newton',
    ]);
    // Also when a question has only the old link.
    expect(regels([lijst(ow('n1', 'hc2', 'Newton', oud), actief)], ['n1'])).toEqual(['C1 Newton']);
  });

  it('stays one when the new one goes to the archive too', () => {
    const l = lijst(ow('n1', 'hc1', 'Newton', oud), ow('n2', 'hc1', 'Newton', oud));
    expect(regels([l], ['n1', 'n2'])).toEqual(['C1 Newton']);
  });

  it('two that are both offered stay two; an archived one joins the one at its place', () => {
    const twee = [actief, ow('n3', 'hc2', 'Newton')];
    expect(regels([lijst(...twee)], ['n2', 'n3'])).toEqual(['C1 Newton', 'C2 Newton']);
    const l = lijst(...twee, ow('n1', 'hc2', 'Newton', oud));
    expect(regels([l], ['n1', 'n2', 'n3'])).toEqual(['C1 Newton', 'C2 Newton']);
    expect(regels([l], ['n1'])).toEqual(['C2 Newton']);
  });

  // Review M5.10 m2.
  it('three or more in the archive and none offered are one, whatever their places and order', () => {
    const eigen = [{ id: 'eigen', naam: 'Herhaling' }];
    const newtons = (...plekken: string[]) => {
      const onderwerpen = plekken.map((p, i) => ow(`n${i}`, p, 'Newton', oud));
      return [bron('h', ['Havo'], { domeinen: eigen, onderwerpen })];
    };
    const ids = ['n0', 'n1', 'n2', 'n3'];
    // At the place of the last one, as with two.
    expect(regels(newtons('eigen', 'hc1', 'hc2'), ids)).toEqual(['C2 Newton']);
    expect(regels(newtons('eigen', 'hc2', 'hc1'), ids)).toEqual(['C1 Newton']);
    expect(regels(newtons('hc1', 'hc1', 'hc2', 'hc2'), ids)).toEqual(['C2 Newton']);
    for (const plekken of [
      ['hc1', 'hc1', 'hc2'],
      ['hc1', 'hc2', 'hc1'],
      ['hc2', 'hc1', 'hc1'],
    ])
      expect(regels(newtons(...plekken), ids)).toHaveLength(1);
    // One question with two of them gives the other onderwerpen no smaller part.
    const [h] = newtons('eigen', 'hc1', 'hc2');
    h!.lijst.onderwerpen.push(ow('w', 'hc1', 'Wrijving'));
    const d = deel([h!], [q('1', ['n0', 'n1', 'w'])]);
    expect(d.links({ schoolsoorten: ['Havo'], vak: 'wisb' })['1']).toHaveLength(2);
  });

  it('three in the archive go with the one that the other list offers, but not with two', () => {
    const h = bron('h', ['Havo'], {
      domeinen: [{ id: 'eigen', naam: 'Herhaling' }],
      onderwerpen: ['hc1', 'hc2', 'eigen'].map((p, i) => ow(`n${i + 1}`, p, 'Newton', oud)),
    });
    const vwo2 = (...o: ReturnType<typeof ow>[]) => bron('v', ['Vwo'], { onderwerpen: o });
    const een = vwo2(ow('v1', 'vc1', 'Newton'));
    for (const bronnen of [
      [h, een],
      [een, h],
    ])
      expect(regels(bronnen, ['n1', 'n2', 'n3', 'v1'])).toEqual(['C1 Newton']);
    const twee = vwo2(ow('v1', 'vc1', 'Newton'), ow('v2', 'vc2', 'Newton'));
    for (const bronnen of [
      [h, twee],
      [twee, h],
    ]) {
      const r = regels(bronnen, ['n1', 'n2', 'n3', 'v1', 'v2']);
      expect(r).toContain('C1 Newton');
      expect(r).toContain('C2 Newton');
    }
  });

  it('is one with the copies of both in the other list', () => {
    const vwo2 = (...o: ReturnType<typeof ow>[]) => bron('v', ['Vwo'], { onderwerpen: o });
    const h = lijst(ow('n1', 'hc1', 'Newton', oud), actief);
    for (const more of [{}, oud]) {
      const kopie = ow('v1', 'vc2', 'Newton', { herkomst: 'n1', ...more });
      for (const bronnen of [
        [h, vwo2(kopie)],
        [vwo2(kopie), h],
      ])
        expect(regels(bronnen, ['n1', 'n2', 'v1'])).toHaveLength(1);
      // Without a copy, at another place: the name.
      const los = ow('v1', 'vc2', 'Newton', more);
      for (const bronnen of [
        [h, vwo2(los)],
        [vwo2(los), h],
      ])
        expect(regels(bronnen, ['n1', 'n2', 'v1'])).toHaveLength(1);
    }
    // Never two that the other list both offers.
    const twee = vwo2(ow('v1', 'vc1', 'Weerstand', { herkomst: 'n1' }), ow('v2', 'vc1', 'Newton'));
    expect(regels([h, twee], ['v1', 'v2'])).toHaveLength(2);
  });

  it('the picker still has only what is offered', () => {
    const o = new Onderwerpen(keuzeVakken([lijst(ow('n1', 'hc1', 'Newton', oud), actief)]));
    onderwerpIndeling([q('1', ['n1', 'n2'])], o);
    expect(o.vakken[0]!.plekken.flatMap((p) => p.onderwerpen.map((k) => k.ids))).toEqual([['n2']]);
    expect(o.koppelingen(['n1', 'n2'])).toHaveLength(2);
  });
});

// Review M5.9 m1: core counts an unusable value as absent.
it('the choice of the sectie is Verdeelde punten unless it is Volle punten', () => {
  const van = (onderwerpTelling?: unknown) => tellingVan({ onderwerpTelling } as never);
  expect([van('vol'), van('verdeeld'), van(), van('half'), van(null)]).toEqual([
    ...['vol', 'verdeeld', 'verdeeld', 'verdeeld', 'verdeeld'],
  ]);
  expect(tellingVan(undefined)).toBe('verdeeld');
});

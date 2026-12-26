// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { EindtermenLijst, Hoofdstuk } from './eindtermen';
import {
  keuzeVakken,
  metOnderwerpen,
  periodesVan,
  Onderwerpen,
  programmaVan,
  soortenTekst,
  uitLeerlijn,
  zoekt,
  type KeuzeBron,
} from './onderwerp-keuze';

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
const hs = (jaarlaag: string, periodes: number[], items: string[]): Hoofdstuk => ({
  id: `hs-${items.join()}`,
  jaarlaag,
  periodes,
  items,
});

/** A list with domein C (C1 Kracht, C2 Energie) and Z (without subdomeinen); ids start with `x`. */
function bron(x: string, soort: string, more: Partial<EindtermenLijst> = {}): KeuzeBron {
  const c = { ...sub(`${x}c`, 'C', 'Beweging'), subdomeinen: [] as ReturnType<typeof sub>[] };
  c.subdomeinen = [sub(`${x}c1`, 'C1', 'Kracht'), sub(`${x}c2`, 'C2', 'Energie')];
  return {
    vak: 'nat',
    soorten: [soort],
    jaarlagen: ['4', '5'],
    catalogus: {
      programmas: [
        {
          id: `${x}p`,
          naam: 'Natuurkunde',
          tm: null,
          jaarlagen: ['4', '5'],
          domeinen: [c, sub(`${x}z`, 'Z', `Zelf ${x}`)],
          suggesties: [],
        },
      ],
    },
    lijst: {
      id: `nat_${x}`,
      vak: 'nat',
      schoolsoorten: [soort],
      domeinen: [],
      onderwerpen: [],
      ...more,
    },
    nummers: {},
    programma: `${x}p`,
    plan: { hoofdstukken: [] },
  };
}
const lees = (b: KeuzeBron[]) =>
  keuzeVakken(b)[0]!.plekken.flatMap((p) =>
    [p.heel, ...p.onderwerpen].map((k) => `${k.naam}: ${k.ids.join('+')} ${k.label}`.trim()),
  );

describe('the lists of one vak together (M5 decisions 46, 139)', () => {
  it('one list has no label', () => {
    const h = bron('h', 'Havo', { onderwerpen: [ow('a', 'hc1', 'Wrijving')] });
    expect(lees([h])).toEqual(['Kracht: hc1', 'Wrijving: a', 'Energie: hc2', 'Zelf h: hz']);
  });

  it('the same name is one choice that links both; what one list has says which', () => {
    const h = bron('h', 'Havo', {
      onderwerpen: [ow('a', 'hc1', 'Wrijving'), ow('b', 'hc2', 'Arbeid')],
    });
    const v = bron('v', 'Vwo', {
      onderwerpen: [ow('c', 'vc1', 'wrijving '), ow('d', 'vc1', 'Impuls')],
    });
    expect(lees([h, v])).toEqual([
      'Kracht: hc1+vc1 havo en vwo',
      'Wrijving: a+c havo en vwo',
      'Impuls: d vwo',
      'Energie: hc2+vc2 havo en vwo',
      'Arbeid: b havo',
      'Zelf h: hz havo',
      'Zelf v: vz vwo',
    ]);
  });

  it('another code in the other programme: both codes', () => {
    const h = bron('h', 'Havo');
    const v = bron('v', 'Vwo', { onderwerpen: [ow('c', 'vc1', 'Wrijving')] });
    v.catalogus.programmas[0]!.domeinen[0]!.subdomeinen[0]!.code = 'D4';
    const [kracht] = keuzeVakken([h, v])[0]!.plekken;
    expect([kracht!.heel.code, kracht!.onderwerpen[0]!.code]).toEqual(['C1 / D4', 'D4']);
  });

  it('a copy is the same under another name, and its name pairs with nothing else', () => {
    const h = bron('h', 'Havo', { onderwerpen: [ow('a', 'hc1', 'Wrijving')] });
    const v = bron('v', 'Vwo', {
      onderwerpen: [ow('c', 'vc1', 'Wrijving'), ow('d', 'vc1', 'Weerstand', { herkomst: 'a' })],
    });
    expect(lees([h, v]).slice(1, 3)).toEqual(['Wrijving: a+d havo en vwo', 'Wrijving: c vwo']);
  });

  it('a name that stands there twice pairs within its own subdomein only', () => {
    const h = bron('h', 'Havo', {
      onderwerpen: [ow('a', 'hc1', 'Grafieken'), ow('b', 'hc2', 'Grafieken')],
    });
    const v = bron('v', 'Vwo', {
      onderwerpen: [ow('c', 'vc2', 'Grafieken'), ow('d', 'vz', 'Grafieken')],
    });
    expect(lees([h, v]).filter((x) => x.startsWith('Grafieken'))).toEqual([
      'Grafieken: a havo',
      'Grafieken: b+c havo en vwo',
      'Grafieken: d vwo',
    ]);
  });

  it('the archive is not offered; two vakken stay apart', () => {
    const h = bron('h', 'Havo', { onderwerpen: [ow('a', 'hc1', 'Oud', { archief: true })] });
    expect(lees([h])).not.toContain('Oud: a');
    const w = { ...bron('w', 'Havo'), vak: 'wis' };
    expect(keuzeVakken([h, w]).map((v) => [v.vak, v.plekken[0]!.heel.ids])).toEqual([
      ['nat', ['hc1']],
      ['wis', ['wc1']],
    ]);
  });
});

describe('the leerlijn first', () => {
  const plan = {
    hoofdstukken: [
      hs('4', [2, 3], ['a']),
      hs('4', [1], ['hc2']),
      hs('5', [2], ['b']),
      hs('4', [4], ['hc', 'weg']),
    ],
  };
  const h = {
    ...bron('h', 'Havo', {
      onderwerpen: [ow('a', 'hc1', 'Wrijving'), ow('b', 'hc2', 'Arbeid')],
    }),
    plan,
  };
  const van = (jaarlaag: string | string[], periode: number | null) => {
    const [vak] = keuzeVakken([{ ...h, jaarlagen: [jaarlaag].flat() }]);
    return uitLeerlijn(vak!, periode).map((k) => k.ids[0]);
  };

  it('a hoofdstuk of two periodes counts in both; a whole (sub)domein gives what is in it', () => {
    expect(van('4', 3)).toEqual(['a']);
    expect(van('4', 1)).toEqual(['hc2', 'b']);
    expect(van('4', 4)).toEqual(['hc1', 'a', 'hc2', 'b']);
  });
  it('without a periode the whole year in the order of time, each once', () => {
    expect(van('4', null)).toEqual(['hc2', 'b', 'a', 'hc1']);
    expect(van('6', null)).toEqual([]);
  });
  it('an opdracht for several jaarlagen gets what each of them has', () => {
    expect(van(['4', '5'], 2)).toEqual(['a', 'b']);
  });
});

describe('one list with two programmes: an opdracht for klas 4 and 5', () => {
  const lijst = { onderwerpen: [ow('a', 'hc1', 'Wrijving')] };
  const oud = { ...bron('h', 'Havo', lijst), jaarlagen: ['5'], programma: 'oud' };
  oud.catalogus.programmas[0]!.id = 'oud';
  const nieuw = { ...bron('h', 'Havo', lijst), jaarlagen: ['4'] };
  nieuw.catalogus.programmas[0]!.domeinen[0]!.subdomeinen[0]!.code = 'D1';

  it('has its onderwerpen once, without a label, with both codes', () => {
    expect(lees([oud, nieuw])).toEqual([
      'Kracht: hc1',
      'Wrijving: a',
      'Energie: hc2',
      'Zelf h: hz',
    ]);
    expect(keuzeVakken([oud, nieuw])[0]!.plekken[0]!.heel.code).toBe('C1 / D1');
  });

  it('takes the leerlijn of a programme only for its own jaarlagen', () => {
    const plan = { hoofdstukken: [hs('4', [1], ['a']), hs('5', [2], ['hc2'])] };
    const [vak] = keuzeVakken([{ ...oud, plan }, nieuw]);
    expect(uitLeerlijn(vak!, null).map((k) => k.ids[0])).toEqual(['hc2']);
  });
});

describe('the periodes of an opdracht, through the leerlijn', () => {
  const lijst = { onderwerpen: [ow('a', 'hc1', 'Wrijving'), ow('b', 'hc2', 'Arbeid')] };
  const plan = {
    hoofdstukken: [hs('4', [2, 3], ['a']), hs('5', [1], ['hc']), hs('4', [5], ['b'])],
  };
  const v = keuzeVakken([
    { ...bron('h', 'Havo', lijst), plan },
    {
      ...bron('v', 'Vwo', { onderwerpen: [ow('c', 'vc1', 'Wrijving')] }),
      plan: { hoofdstukken: [hs('4', [4], ['c'])] },
    },
  ]);
  const van = (ids: string[], soort = 'Havo', jaarlagen = ['4']) =>
    [
      ...periodesVan(v, ids, {
        soort: (s) => s === soort,
        jaarlaag: (j) => jaarlagen.includes(j),
      }),
    ].sort();

  it('of the jaarlagen and schoolsoorten that pass, also for half a pair', () => {
    expect(van(['a'])).toEqual([2, 3]);
    expect(van(['a'], 'Vwo')).toEqual([4]);
    expect(van(['a'], 'Havo', ['4', '5'])).toEqual([1, 2, 3]);
    expect(van(['a', 'b'])).toEqual([2, 3, 5]);
  });

  it('a whole subdomein where a part of it stands; an unknown one nowhere', () => {
    expect(van(['hc1'])).toEqual([2, 3]);
    expect(van(['hc2'], 'Havo', ['5'])).toEqual([1]);
    expect(van(['weg'])).toEqual([]);
  });
});

describe('what a question has', () => {
  const h = bron('h', 'Havo', {
    onderwerpen: [ow('a', 'hc1', 'Wrijving'), ow('oud', 'hc1', 'Oud', { archief: true })],
  });
  const v = bron('v', 'Vwo', { onderwerpen: [ow('c', 'vc1', 'Wrijving')] });
  const o = new Onderwerpen(keuzeVakken([h, v]));
  const wrijving = o.vakken[0]!.plekken[0]!.onderwerpen[0]!;

  it('a pair once, the archive and what nobody knows by name', () => {
    expect(
      o
        .koppelingen(['a', 'oud', 'c', 'x', 'hc'])
        .map((k) => [k.naam, k.ids, k.archief, k.onbekend]),
    ).toEqual([
      ['Wrijving', ['a', 'c'], false, false],
      ['Oud', ['oud'], true, false],
      ['Onbekend onderwerp', ['x'], false, true],
      ['Beweging', ['hc'], false, false],
    ]);
  });

  it('choosing links both lists, taking it away unlinks both, also half a pair', () => {
    expect(o.erbij(['x'], wrijving)).toEqual(['x', 'a', 'c']);
    expect(o.eraf(['a', 'x', 'c'], wrijving)).toEqual(['x']);
    expect(o.erbij(['c'], wrijving)).toEqual(['c']);
    expect(o.eraf(['c'], wrijving)).toEqual([]);
  });

  it('a copy in a list of another schoolsoort is the choice of this one', () => {
    const gl = bron('g', 'Vmbo-gl', {
      onderwerpen: [ow('e', 'gc1', 'Kopie', { herkomst: 'a' }), ow('f', 'gc1', 'Anders')],
    });
    const o2 = new Onderwerpen(keuzeVakken([h]), gl);
    expect(o2.koppelingen(['e', 'f']).map((k) => k.naam)).toEqual(['Wrijving', 'Anders']);
    expect(o2.heeft(['e'], o2.vakken[0]!.plekken[0]!.onderwerpen[0]!)).toBe(true);
  });

  it('a pair stays one when only one of its lists has choices left, and goes as one (review M5.8 m1)', () => {
    const o2 = new Onderwerpen(keuzeVakken([h]), v);
    expect(o2.koppelingen(['a', 'c']).map((k) => [k.naam, k.ids])).toEqual([
      ['Wrijving', ['a', 'c']],
    ]);
    expect(o2.eraf(['a', 'x', 'c'], o2.vakken[0]!.plekken[0]!.onderwerpen[0]!)).toEqual(['x']);
    // Both of lists without choices, and of another vak.
    const gl = bron('g', 'Vmbo-gl');
    const o3 = new Onderwerpen(keuzeVakken([gl]), h, v);
    expect(o3.koppelingen(['c', 'a']).map((k) => k.ids)).toEqual([['c', 'a']]);
    const bio = { ...v, vak: 'bio' };
    expect(new Onderwerpen(keuzeVakken([h]), bio).koppelingen(['a', 'c'])).toHaveLength(2);
    // One in the archive is not offered, so it is no pair: it says that it is gone.
    expect(o2.koppelingen(['a', 'oud'])).toHaveLength(2);
  });

  it('without onderwerpen the field goes, the rest stays', () => {
    const q = { id: 'q1', nieuw: 1, onderwerpen: ['a'] };
    expect(metOnderwerpen(q, [])).toEqual({ id: 'q1', nieuw: 1 });
    expect(metOnderwerpen(q, ['b'])).toEqual({ id: 'q1', nieuw: 1, onderwerpen: ['b'] });
  });
});

it('the programme of the jaarlaag, else the newest cohort; the words of a label; search', () => {
  const p = (id: string, jaarlagen: string[]) => ({
    ...bron('h', 'Havo').catalogus.programmas[0]!,
    id,
    jaarlagen,
  });
  const programmas = [p('oud', ['5']), p('nieuw', ['4'])];
  expect(['5', '4', '3'].map((j) => programmaVan({ programmas }, j))).toEqual([
    'oud',
    'nieuw',
    'nieuw',
  ]);
  expect(programmaVan({ programmas: [] }, '1')).toBeNull();
  expect(soortenTekst(['Havo', 'Vwo'])).toBe('havo en vwo');
  expect(soortenTekst(['Vmbo-gl', 'Havo', 'Vwo'])).toBe('vmbo-gl, havo en vwo');
  expect(zoekt('KRACHT een', 'C1', 'Eén kracht')).toBe(true);
  expect(zoekt('', 'C1')).toBe(true);
  expect(zoekt('arbeid', 'C1', 'Kracht')).toBe(false);
});

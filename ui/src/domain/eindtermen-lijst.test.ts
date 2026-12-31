// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { CatalogusDomein, EindtermenLijst, Onderwerp } from './eindtermen';
import {
  bladen,
  eigenBladen,
  gelijk,
  handelAf,
  hernoemEigen,
  kopieVoorstel,
  lijstVan,
  naamBezet,
  neemVoorstel,
  onder,
  plekNaam,
  programmaBladen,
  schuifEigen,
  schuifOnderwerp,
  voegDomeinToe,
  voegOnderwerpToe,
  voegSubdomeinToe,
  wijzigOnderwerp,
  zonderPlek,
} from './eindtermen-lijst';

const cat = (id: string, code: string, naam: string, subs: CatalogusDomein[] = []) => ({
  id,
  code,
  naam,
  keuze: false,
  examen: null,
  subdomeinen: subs,
  eindtermen: [],
});
const DOMEINEN = [
  cat('b', 'B', 'Functies', [cat('b1', 'B1', 'Formules'), cat('b2', 'B2', 'Grafieken')]),
  cat('d', 'D', 'Meetkunde'),
];

it.each([
  ['Kracht', ' kracht ', true],
  ['\u00c9nergie', 'e\u0301nergie', true],
  ['Energie', '\u00c9nergie', false],
  ['Kracht 1', 'Kracht 2', false],
  ['', ' ', true],
])('gelijk: %j and %j: %s (case and spaces do not count, accents do)', (a, b, uit) => {
  expect(gelijk(a, b)).toBe(uit);
});

const ow = (id: string, at: string, naam: string, more: Partial<Onderwerp> = {}): Onderwerp => ({
  id,
  onder: at,
  naam,
  ...more,
});
const lijst = (more: Partial<EindtermenLijst> = {}): EindtermenLijst => ({
  id: 'x-wisob_vwo',
  vak: 'x-wisob',
  schoolsoorten: ['Vwo', 'Gymnasium'],
  domeinen: [],
  onderwerpen: [],
  ...more,
});
const namen = (l: EindtermenLijst, at: string) => onder(l, at).map((o) => o.naam);

describe('where an onderwerp can stand', () => {
  it('is a subdomein, or a domein without any', () => {
    expect(programmaBladen(DOMEINEN).map((b) => [b.code, b.domein.code])).toEqual([
      ['B1', 'B'],
      ['B2', 'B'],
      ['D', 'D'],
    ]);
  });

  it('counts own domeinen after the programme, with their numbers', () => {
    const l = lijst({
      domeinen: [
        { id: 'dom-1', naam: 'Getallen' },
        { id: 'dom-2', naam: 'Weg', archief: true },
        {
          id: 'dom-3',
          naam: 'Algebra',
          subdomeinen: [
            { id: 'sub-1', naam: 'Oud', archief: true },
            { id: 'sub-2', naam: 'Letters' },
          ],
        },
      ],
    });
    const nummers = { 'dom-1': 'X1', 'dom-3': 'X2', 'sub-2': 'X2.1' };
    const all = bladen({ programmas: [{ domeinen: DOMEINEN } as never] }, l, nummers);
    expect(all.map((b) => b.code)).toEqual(['B1', 'B2', 'D', 'X1', 'X2.1']);
  });

  it('has no place in a domein with only archived subdomeinen, as the core', () => {
    const l = lijst({
      domeinen: [{ id: 'dom-1', naam: 'A', subdomeinen: [{ id: 's', naam: 'B', archief: true }] }],
    });
    expect(eigenBladen(l, {})).toEqual([]);
  });

  it('finds what stands at an unknown place, not what is archived', () => {
    const l = lijst({
      onderwerpen: [ow('1', 'b1', 'A'), ow('2', 'zz', 'B'), ow('3', 'zz', 'C', { archief: true })],
    });
    expect(zonderPlek(l, programmaBladen(DOMEINEN)).map((o) => o.id)).toEqual(['2']);
  });
});

describe('changes to onderwerpen', () => {
  it('adds with a clean name, not twice at one place', () => {
    const l = lijst();
    voegOnderwerpToe(l, 'b1', '  Letters   in formules ');
    expect(namen(l, 'b1')).toEqual(['Letters in formules']);
    expect(() => voegOnderwerpToe(l, 'b1', 'letters in Formules')).toThrow('staat hier al');
    expect(() => voegOnderwerpToe(l, 'b1', '  ')).toThrow('Vul een naam in');
    voegOnderwerpToe(l, 'b2', 'Letters in formules');
    expect(l.onderwerpen).toHaveLength(2);
  });

  it('renames and moves, keeping id, bron and unknown fields', () => {
    const l = lijst({
      onderwerpen: [ow('1', 'b1', 'A', { bron: 's-1', later: 7 }), ow('2', 'b2', 'B')],
    });
    wijzigOnderwerp(l, ow('1', 'b1', 'A'), { naam: 'A2', onder: 'b2' });
    expect(l.onderwerpen[1]).toEqual({ id: '1', onder: 'b2', naam: 'A2', bron: 's-1', later: 7 });
    expect(namen(l, 'b2')).toEqual(['B', 'A2']);
    expect(() => wijzigOnderwerp(l, ow('1', 'b2', 'A2'), { naam: 'b', onder: 'b2' })).toThrow(
      'staat hier al',
    );
  });

  it('writes only what the user changed over the change of a colleague', () => {
    const was = ow('1', 'b1', 'A');
    const nu = () => lijst({ onderwerpen: [ow('1', 'b1', 'Collega')] });
    const l = nu();
    wijzigOnderwerp(l, was, { naam: 'A', onder: 'b2' });
    expect(l.onderwerpen).toEqual([ow('1', 'b2', 'Collega')]);
    expect(() => wijzigOnderwerp(nu(), was, { naam: 'Ik', onder: 'b1' })).toThrow(
      'Een collega heeft de naam van dit onderwerp intussen ook gewijzigd.',
    );
    wijzigOnderwerp(l, was, { naam: 'Collega', onder: 'b1' });
    expect(l.onderwerpen).toEqual([ow('1', 'b2', 'Collega')]);
  });

  it('sets, keeps and clears "Bereidt voor op"', () => {
    const l = lijst({
      onderwerpen: [ow('1', 'dom-1', 'A')],
      domeinen: [{ id: 'dom-1', naam: 'X' }],
    });
    const at = { naam: 'A', onder: 'dom-1' };
    const was = ow('1', 'dom-1', 'A');
    wijzigOnderwerp(l, was, { ...at, bereidtVoorOp: ['b1'] });
    expect(l.onderwerpen[0]!.bereidtVoorOp).toEqual(['b1']);
    wijzigOnderwerp(l, was, at);
    expect(l.onderwerpen[0]!.bereidtVoorOp).toEqual(['b1']);
    wijzigOnderwerp(l, was, { ...at, bereidtVoorOp: [] });
    expect(l.onderwerpen[0]).not.toHaveProperty('bereidtVoorOp');
  });

  it('moves within its own place only, past archived ones', () => {
    const l = lijst({
      onderwerpen: [
        ow('1', 'b1', 'A'),
        ow('2', 'b2', 'x'),
        ow('3', 'b1', 'oud', { archief: true }),
        ow('4', 'b1', 'B'),
      ],
    });
    schuifOnderwerp(l, '4', -1);
    expect(namen(l, 'b1')).toEqual(['B', 'A']);
    schuifOnderwerp(l, '4', -1);
    expect(namen(l, 'b1')).toEqual(['B', 'A']);
    expect(namen(l, 'b2')).toEqual(['x']);
  });

  it('says that a colleague was first when the item is gone', () => {
    const l = lijst({ onderwerpen: [ow('1', 'b1', 'A', { archief: true })] });
    const gone = 'een collega was je voor';
    expect(() => wijzigOnderwerp(l, ow('1', 'b1', 'A'), { naam: 'B', onder: 'b1' })).toThrow(gone);
    expect(() => schuifOnderwerp(l, '9', 1)).toThrow(gone);
    expect(() => hernoemEigen(l, 'dom-9', 'B')).toThrow(gone);
    expect(() => voegSubdomeinToe(l, 'dom-9', 'B')).toThrow(gone);
  });
});

describe('own domeinen', () => {
  it('get their subdomeinen, without the empty fields', () => {
    const l = lijst();
    voegDomeinToe(l, 'Statistiek', ['Diagrammen', ' ', 'Centrummaten']);
    voegDomeinToe(l, 'Kansen', ['']);
    expect(l.domeinen[0]!.subdomeinen!.map((s) => s.naam)).toEqual(['Diagrammen', 'Centrummaten']);
    expect(l.domeinen[1]).not.toHaveProperty('subdomeinen');
    expect(() => voegDomeinToe(l, 'statistiek', [])).toThrow('al een eigen domein');
    expect(() => voegDomeinToe(l, 'Nieuw', ['A', 'a'])).toThrow('dubbel');
  });

  it('the first subdomein takes over the onderwerpen, archived ones too', () => {
    const l = lijst({
      domeinen: [{ id: 'dom-1', naam: 'A' }],
      onderwerpen: [ow('1', 'dom-1', 'A'), ow('2', 'dom-1', 'B', { archief: true })],
    });
    const sub = voegSubdomeinToe(l, 'dom-1', 'Eerste');
    expect(l.onderwerpen.map((o) => o.onder)).toEqual([sub, sub]);
    const second = voegSubdomeinToe(l, 'dom-1', 'Tweede');
    expect(onder(l, second)).toEqual([]);
    // An onderwerp typed meanwhile for the domein itself has no place any more.
    expect(() => voegOnderwerpToe(l, 'dom-1', 'C')).toThrow('kies er een van');
  });

  it('are renamed and moved among the live ones', () => {
    const l = lijst({
      domeinen: [
        {
          id: 'dom-1',
          naam: 'A',
          subdomeinen: [
            { id: 'sub-1', naam: 'a' },
            { id: 'sub-2', naam: 'b' },
          ],
        },
        { id: 'dom-2', naam: 'Oud', archief: true },
        { id: 'dom-3', naam: 'B' },
      ],
    });
    schuifEigen(l, 'dom-3', -1);
    schuifEigen(l, 'sub-1', 1);
    expect(l.domeinen.map((d) => d.id)).toEqual(['dom-3', 'dom-2', 'dom-1']);
    expect(l.domeinen[2]!.subdomeinen!.map((s) => s.id)).toEqual(['sub-2', 'sub-1']);
    hernoemEigen(l, 'sub-1', 'c');
    expect(() => hernoemEigen(l, 'sub-1', 'B')).toThrow('staat hier al');
  });
});

describe('badges', () => {
  it('adding one suggestion leaves the others open', () => {
    const l = lijst({ afgehandeld: { s1: { nieuw: true }, s2: { nieuw: true } } });
    const s = { id: 's1', onder: 'b1', naam: 'Nieuw ding' };
    neemVoorstel(l, s);
    neemVoorstel(l, s);
    expect(l.onderwerpen).toMatchObject([{ bron: 's1', onder: 'b1' }]);
    expect(l.afgehandeld).toEqual({ s2: { nieuw: true } });
  });

  it('are handled one by one, or all domeinen of a programme together', () => {
    const l = lijst({ afgehandeld: { a: { nieuw: true } } });
    handelAf(l, [
      { soort: 'nieuw', id: 'n' },
      { soort: 'vervalt', id: 'a', onderwerp: null, tm: 2029 },
    ]);
    expect(l.afgehandeld).toEqual({ n: { nieuw: true }, a: { nieuw: true, tm: 2029 } });
  });
});

describe('copying', () => {
  const doelDomeinen = [
    cat('q', 'B', 'Functies', [cat('q1', 'B1', 'Formules'), cat('q3', 'B3', 'Grafieken')]),
  ];
  const doelBladen = programmaBladen(doelDomeinen);
  const bron = (l: EindtermenLijst) => ({
    lijst: l,
    bladen: [...programmaBladen(DOMEINEN), ...eigenBladen(l, {})],
    nummers: { 'dom-1': 'X1' },
  });

  it('fills in a place only when code and name agree', () => {
    const l = lijst({
      onderwerpen: [ow('1', 'b1', 'A'), ow('2', 'b2', 'B'), ow('3', 'd', 'C'), ow('4', 'zz', 'D')],
    });
    const { groepen } = kopieVoorstel(bron(l), { lijst: lijst(), bladen: doelBladen });
    expect(groepen.map((g) => [g.van?.code, g.naar, g.zelfdeNaam])).toEqual([
      ['B1', 'q1', ['q1']],
      ['B2', null, ['q3']],
      ['D', null, []],
      [undefined, null, []],
    ]);
  });

  it('knows what the target has: copied before, whatever it is called now', () => {
    const l = lijst({ onderwerpen: [ow('1', 'b1', 'A'), ow('2', 'b1', 'B', { herkomst: 'h' })] });
    const doel = lijst({
      onderwerpen: [
        ow('9', 'q1', 'Anders', { herkomst: '1' }),
        ow('8', 'q1', 'B', { herkomst: 'h', archief: true }),
      ],
    });
    const { groepen } = kopieVoorstel(bron(l), { lijst: doel, bladen: doelBladen });
    expect(groepen[0]!.rijen.map((r) => r.staatEr)).toEqual([true, false]);
    expect(naamBezet(doel, 'q1', 'anders')).toBe(true);
    expect(naamBezet(doel, 'q1', 'B')).toBe(false);
  });

  it('an own domein is there only when all that is in it is', () => {
    const l = lijst({
      domeinen: [{ id: 'dom-1', naam: 'Eigen', subdomeinen: [{ id: 'sub-1', naam: 's' }] }],
      onderwerpen: [ow('1', 'sub-1', 'A'), ow('2', 'sub-1', 'B')],
    });
    const copy = lijst({
      domeinen: [
        {
          id: 'dom-9',
          naam: 'Eigen',
          herkomst: 'dom-1',
          subdomeinen: [{ id: 'sub-9', naam: 's', herkomst: 'sub-1' }],
        },
      ],
      onderwerpen: [ow('9', 'sub-9', 'A', { herkomst: '1' })],
    });
    const at = (doel: EindtermenLijst) =>
      kopieVoorstel(bron(l), { lijst: doel, bladen: [] }).domeinen[0]!;
    expect(at(lijst())).toMatchObject({
      code: 'X1',
      subdomeinen: 1,
      onderwerpen: 2,
      staatEr: false,
    });
    expect(at(copy).staatEr).toBe(false);
    copy.onderwerpen.push(ow('8', 'sub-9', 'B', { herkomst: '2' }));
    expect(at(copy).staatEr).toBe(true);
  });

  it('says of an own domein what still comes in, and that its name is taken', () => {
    const l = lijst({
      domeinen: [
        {
          id: 'dom-1',
          naam: 'Eigen',
          subdomeinen: [
            { id: 'sub-1', naam: 's' },
            { id: 'sub-2', naam: 't' },
          ],
        },
        { id: 'dom-2', naam: 'Practicum' },
      ],
      onderwerpen: [ow('1', 'sub-1', 'A'), ow('2', 'sub-1', 'B'), ow('3', 'sub-2', 'C')],
    });
    const doel = lijst({
      domeinen: [
        {
          id: 'dom-9',
          naam: 'Eigen',
          herkomst: 'dom-1',
          subdomeinen: [{ id: 'sub-9', naam: 's', herkomst: 'sub-1' }],
        },
        { id: 'dom-8', naam: 'practicum ' },
      ],
      onderwerpen: [
        ow('9', 'sub-9', 'A', { herkomst: '1' }),
        ow('8', 'sub-9', 'B', { herkomst: '2', archief: true }),
      ],
    });
    const { domeinen } = kopieVoorstel(bron(l), { lijst: doel, bladen: [] });
    expect(domeinen).toMatchObject([
      { deels: { subdomeinen: 1, onderwerpen: 2 }, naamBezet: false, staatEr: false },
      { deels: null, naamBezet: true, staatEr: false },
    ]);
  });

  it('two programmes with the same subdomein: the place has the programme, and none is filled in', () => {
    const programma = (id: string, jaarlagen: string[]) => ({
      id,
      naam: 'Wiskunde B',
      tm: null,
      jaarlagen,
      domeinen: [cat(`${id}-b`, 'B', 'Functies', [cat(`${id}-b1`, 'B1', 'Formules')])],
      suggesties: [],
    });
    const twee = bladen(
      { programmas: [programma('oud', ['5', '6']), programma('nieuw', ['4'])] },
      lijst(),
      {},
    );
    expect(twee.map(plekNaam)).toEqual([
      'B1 Formules (Wiskunde B, klas 5, 6)',
      'B1 Formules (Wiskunde B, klas 4)',
    ]);
    const een = bladen({ programmas: [programma('oud', ['4'])] }, lijst(), {});
    expect(een.map(plekNaam)).toEqual(['B1 Formules']);

    const l = lijst({ onderwerpen: [ow('1', 'b1', 'A')] });
    const naar = (doelBladen: typeof twee) =>
      kopieVoorstel(bron(l), { lijst: lijst(), bladen: doelBladen }).groepen[0]!;
    expect(naar(twee)).toMatchObject({ naar: null, zelfdeNaam: ['oud-b1', 'nieuw-b1'] });
    expect(naar(een).naar).toBe('oud-b1');
  });
});

it('a list without a file is empty, one from a file keeps what it does not know', () => {
  const stand = { id: '1023_havo', schoolsoorten: ['Havo'] };
  expect(lijstVan({ ...stand, data: null })).toEqual({
    id: '1023_havo',
    vak: '1023',
    schoolsoorten: ['Havo'],
    domeinen: [],
    onderwerpen: [],
  });
  const data = { ...lijst(), later: true, onderwerpen: undefined } as never;
  expect(lijstVan({ ...stand, data })).toMatchObject({ later: true, onderwerpen: [] });
});

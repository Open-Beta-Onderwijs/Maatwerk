// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { CatalogusDomein, EindtermenLijst } from './eindtermen';
import {
  blokken,
  itemNaam,
  itemsVan,
  keuzeBoom,
  keuzeVerschil,
  leerlijnItems,
  schuifBlok,
  vinkjes,
  volgorde,
  waarHeel,
  type Blok,
} from './leerlijn-items';

const cat = (id: string, code: string, naam: string, subs: CatalogusDomein[] = []) => ({
  id,
  code,
  naam,
  keuze: false,
  examen: null,
  subdomeinen: subs,
  eindtermen: [],
});
const programma = (id: string, domeinen: CatalogusDomein[]) => ({
  id,
  naam: id,
  tm: null,
  jaarlagen: ['4'],
  domeinen,
  suggesties: [],
});
// C1 has three onderwerpen, C2 two, C3 none; D has no subdomeinen; X1 is of the sectie.
const catalogus = {
  programmas: [
    programma('nu', [
      cat('c', 'C', 'Differentiëren', [
        cat('c1', 'C1', 'Afgeleiden'),
        cat('c2', 'C2', 'Technieken'),
        cat('c3', 'C3', 'Primitieven'),
      ]),
      cat('d', 'D', 'Goniometrie'),
    ]),
  ],
};
const onderwerpen = [
  ['r', 'c1', 'Raaklijnen'],
  ['e', 'c1', 'Extremen'],
  ['b', 'c1', 'Buigpunten'],
  ['p', 'c2', 'Productregel'],
  ['k', 'c2', 'Kettingregel'],
  ['s', 'd', 'Sinusoïden'],
  ['t', 'd', 'Vergelijkingen'],
  ['x', 'x1', 'Breuken'],
].map(([id, onder, naam]) => ({ id: id!, onder: onder!, naam: naam! }));
const lijst: EindtermenLijst = {
  id: 'wisb_vwo',
  vak: 'wisb',
  schoolsoorten: ['Vwo'],
  domeinen: [{ id: 'x1', naam: 'Getallen' }],
  onderwerpen,
};
const nummers = { x1: 'X1' };
const items = leerlijnItems(catalogus, lijst, nummers);
const boom = keuzeBoom(catalogus, lijst, nummers, 'nu');

describe('the items of a leerlijn', () => {
  it('know their code, what holds them and what a whole one holds', () => {
    expect(items.get('k')).toMatchObject({ code: 'C2', eigen: false, boven: ['c2', 'c'] });
    expect(items.get('x')).toMatchObject({ code: 'X1', eigen: true, boven: ['x1'] });
    expect(items.get('c')!.inhoud).toEqual([
      'Raaklijnen',
      'Extremen',
      'Buigpunten',
      'Productregel',
      'Kettingregel',
    ]);
    expect(itemNaam(items.get('c1')!)).toBe('C1 Afgeleiden (heel subdomein)');
    expect(itemNaam(items.get('d')!)).toBe('D Goniometrie (heel domein)');
  });
  it('offer only the programme of the plan, and the own domeinen', () => {
    expect(keuzeBoom(catalogus, lijst, nummers, null).map((d) => d.id)).toEqual(['x1']);
    expect(boom.map((d) => [d.id, d.bladen.map((b) => b.id)])).toEqual([
      ['c', ['c1', 'c2', 'c3']],
      ['d', ['d']],
      ['x1', ['x1']],
    ]);
  });
});

describe('ticks', () => {
  it('a whole domein ticks all that is in it, a subdomein without onderwerpen itself', () => {
    expect([...vinkjes(boom, ['c'])]).toEqual(['r', 'e', 'b', 'p', 'k', 'c3']);
    expect([...vinkjes(boom, ['c1', 's'])]).toEqual(['r', 'e', 'b', 's']);
  });
  it('store the whole while all is ticked, else the onderwerpen; whole subdomeinen stay whole', () => {
    const aan = vinkjes(boom, ['c']);
    expect(itemsVan(boom, aan)).toEqual(['c']);
    aan.delete('e');
    expect(itemsVan(boom, aan)).toEqual(['r', 'b', 'c2', 'c3']);
    aan.delete('c3');
    expect(itemsVan(boom, aan)).toEqual(['r', 'b', 'c2']);
  });
  it('say what comes in and what goes; ticking the last one makes it whole again', () => {
    const aan = vinkjes(boom, ['c', 's']);
    aan.delete('e');
    expect(keuzeVerschil(boom, ['c', 's'], aan)).toEqual({
      erbij: ['r', 'b', 'c2', 'c3'],
      eraf: ['c'],
    });
    aan.add('e');
    expect(keuzeVerschil(boom, ['r', 'b', 'c2', 'c3', 's'], aan)).toEqual({
      erbij: ['c'],
      eraf: ['r', 'b', 'c2', 'c3'],
    });
  });
  it('leave what the window does not show (an item of another programme)', () => {
    expect(keuzeVerschil(boom, ['oud', 's'], vinkjes(boom, ['oud', 's']))).toEqual({
      erbij: [],
      eraf: [],
    });
  });
});

describe('blocks (weak link: a partly chosen subdomein or domein)', () => {
  /** `C1 2/3 [r b]` */
  const tekst = (b: Blok): string =>
    'item' in b ? b.item : `${b.deel} ${b.gekozen}/${b.van} [${b.in.map(tekst).join(' ')}]`;
  const van = (...ids: string[]) => blokken(boom, items, ids).map(tekst);

  it('a part of a subdomein is grouped under it; a whole one stands by itself', () => {
    expect(van('r', 'b')).toEqual(['c1 2/3 [r b]']);
    expect(van('d', 'r')).toEqual(['d', 'c1 1/3 [r]']);
  });
  it('a part of a domein without subdomeinen is grouped under the domein', () => {
    expect(van('t')).toEqual(['d 1/2 [t]']);
  });
  it('a domein with more than one of its subdomeinen there holds them, whole or not', () => {
    expect(van('c2', 'r', 'c3', 'b')).toEqual(['c 5/6 [c2 c1 2/3 [r b] c3]']);
    expect(van('c2', 'c3')).toEqual(['c 3/6 [c2 c3]']);
  });
  it('what stands apart in the file is drawn together, where the first one stands', () => {
    const b = blokken(boom, items, ['r', 'x', 'e']);
    expect(b.map(tekst)).toEqual(['c1 2/3 [r e]', 'x1 1/1 [x]']);
    expect(volgorde(b)).toEqual(['r', 'e', 'x']);
  });
  it('an onderwerp of another programme stands by itself, without "0 van 0"', () => {
    const twee = {
      programmas: [
        ...catalogus.programmas,
        programma('straks', [cat('n', 'N', 'Nieuw', [cat('n1', 'N1', 'Later')])]),
      ],
    };
    const met = { ...lijst, onderwerpen: [...onderwerpen, { id: 'l', onder: 'n1', naam: 'L' }] };
    const alle = leerlijnItems(twee, met, nummers);
    const nu = keuzeBoom(twee, met, nummers, 'nu');
    expect(blokken(nu, alle, ['l', 'n1', 'r']).map(tekst)).toEqual(['l', 'n1', 'c1 1/3 [r]']);
  });
  it('a step goes past the neighbour in its own block, and stops at its edge', () => {
    const b = blokken(boom, items, ['r', 'e', 'x', 'd']);
    const na = (id: string, by: -1 | 1) => {
      const out = schuifBlok(b, id, by);
      return out && volgorde(out);
    };
    expect(na('r', 1)).toEqual(['e', 'r', 'x', 'd']);
    expect(na('e', 1)).toBeNull();
    expect(na('d', -1)).toEqual(['r', 'e', 'd', 'x']);
    expect(na('d', 1)).toBeNull();
  });
  it('knows where the whole stands: a new onderwerp belongs there', () => {
    const hs = (id: string, ...it: string[]) => ({ id, jaarlaag: '4', periodes: [1], items: it });
    const plan = { hoofdstukken: [hs('h1', 'r'), hs('h2', 'c')] };
    expect(waarHeel(plan, items, 'c1')?.id).toBe('h2');
    expect(waarHeel(plan, items, 'd')).toBeUndefined();
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Hoofdstuk, Leerlijn } from './eindtermen';
import {
  bewaarHoofdstuk,
  haalWeg,
  inTijd,
  jaarlagenVan,
  kiesPeriode,
  ordenItems,
  periodesVanaf,
  plaatsHoofdstuk,
  plaatsItem,
  planVan,
  stap,
  verwijderHoofdstuk,
  type Richting,
} from './leerlijn';
import type { LeerlijnItem } from './leerlijn-items';

const it_ = (id: string, soort: LeerlijnItem['soort'], ...boven: string[]): LeerlijnItem => ({
  id,
  soort,
  code: id.toUpperCase(),
  naam: id,
  eigen: false,
  boven,
  inhoud: [],
});
const items = new Map(
  [
    it_('c', 'domein'),
    it_('c1', 'subdomein', 'c'),
    it_('c2', 'subdomein', 'c'),
    it_('r', 'onderwerp', 'c1', 'c'),
    it_('e', 'onderwerp', 'c1', 'c'),
    it_('z', 'onderwerp', 'c1', 'c'),
    it_('p', 'onderwerp', 'c2', 'c'),
    it_('q', 'onderwerp', 'c2', 'c'),
  ].map((x) => [x.id, x]),
);
const blad = (id: string, ...ids: string[]) => ({
  id,
  code: id.toUpperCase(),
  naam: id,
  onderwerpen: ids.map((x) => ({ id: x, naam: x })),
});
const bron = {
  items,
  boom: [
    {
      id: 'c',
      code: 'C',
      naam: 'c',
      eigen: false,
      bladen: [blad('c1', 'r', 'e', 'z'), blad('c2', 'p', 'q')],
    },
  ],
};
const hs = (id: string, jaarlaag: string, periodes: number[], ...ids: string[]): Hoofdstuk => ({
  id,
  naam: id.toUpperCase(),
  jaarlaag,
  periodes,
  items: ids,
});
const plan = (...hoofdstukken: Hoofdstuk[]): Leerlijn => ({
  id: 'wisb_vwo_nu',
  vak: 'wisb',
  schoolsoorten: ['Vwo'],
  programma: 'nu',
  hoofdstukken,
});
/** `h1 4.1-2 [r e]` in the order of time. */
const tekst = (p: Leerlijn) =>
  inTijd(p).map((x) => `${x.id} ${x.jaarlaag}.${x.periodes.join('-')} [${x.items.join(' ')}]`);

describe('the grid', () => {
  it('has the jaarlagen of the vak for the schoolsoort, and those of the plan', () => {
    expect(jaarlagenVan(['4', '5', '6'], ['Havo'], plan())).toEqual(['4', '5']);
    expect(jaarlagenVan(['4', '5', '6'], ['Havo'], plan(hs('h', '6', [1])))).toEqual([
      '4',
      '5',
      '6',
    ]);
  });
  it('is empty without a file', () => {
    expect(planVan({ id: 'wisb_vwo_nu', schoolsoorten: ['Vwo'], data: null }, 'nu')).toEqual(
      plan(),
    );
  });
});

describe('Hoofdstuk bewerken', () => {
  /** As a window that opens now has it. */
  const nu = (p: Leerlijn, id: string) => structuredClone(p.hoofdstukken.find((x) => x.id === id)!);
  const g = { naam: 'H1', jaarlaag: '4', periodes: [2], erbij: [], eraf: [] };
  it('makes a new one at the end of its periode', () => {
    const p = plan(hs('a', '4', [2]));
    const id = bewaarHoofdstuk(p, null, { ...g, naam: '  H1   Rekenen ', erbij: ['r'] }, bron);
    expect(tekst(p)).toEqual(['a 4.2 []', `${id} 4.2 [r]`]);
    expect(p.hoofdstukken[1]!.naam).toBe('H1 Rekenen');
  });
  it('puts a part where the whole stood, and the whole where its parts stood', () => {
    const p = plan(hs('a', '4', [2], 'p', 'c1', 'oud'));
    bewaarHoofdstuk(p, nu(p, 'a'), { ...g, erbij: ['r'], eraf: ['c1'] }, bron);
    expect(p.hoofdstukken[0]!.items).toEqual(['p', 'r', 'oud']);
    bewaarHoofdstuk(p, nu(p, 'a'), { ...g, erbij: ['c1'], eraf: ['r'] }, bron);
    expect(p.hoofdstukken[0]!.items).toEqual(['p', 'c1', 'oud']);
  });
  it('asks for a name, except for a block that has none', () => {
    const los = { id: 'los', jaarlaag: '4', periodes: [1], items: ['r'] };
    const p = plan(hs('a', '4', [1]), los);
    expect(() => bewaarHoofdstuk(p, nu(p, 'a'), { ...g, naam: ' ' }, bron)).toThrow(
      'Vul een naam in.',
    );
    bewaarHoofdstuk(p, nu(p, 'los'), { ...g, naam: '', eraf: ['r'] }, bron);
    expect(tekst(p)).toEqual(['a 4.1 []']);
  });
  it('refuses periodes that do not follow each other', () => {
    for (const periodes of [[], [1, 3], [1, 2, 3]])
      expect(() => bewaarHoofdstuk(plan(), null, { ...g, periodes }, bron)).toThrow(
        'Kies een periode.',
      );
  });
  describe('over the change of a colleague', () => {
    const was = hs('a', '4', [1], 'r');
    const zoals = { naam: 'A', jaarlaag: '4', periodes: [1], erbij: [], eraf: [] };
    const collega = (x: Partial<Hoofdstuk>) => plan({ ...structuredClone(was), ...x });
    it('writes only what the user changed', () => {
      const p = collega({ naam: 'Nieuw', jaarlaag: '5', periodes: [3] });
      bewaarHoofdstuk(p, was, { ...zoals, erbij: ['p'] }, bron);
      expect(p.hoofdstukken).toEqual([
        { id: 'a', naam: 'Nieuw', jaarlaag: '5', periodes: [3], items: ['r', 'p'] },
      ]);
      const q = collega({ naam: 'Nieuw' });
      bewaarHoofdstuk(q, was, { ...zoals, periodes: [1, 2] }, bron);
      expect(q.hoofdstukken[0]).toMatchObject({ naam: 'Nieuw', periodes: [1, 2] });
    });
    it('refuses a name or a place that both changed, unless they agree', () => {
      const mijn = { ...zoals, naam: 'Mijn', jaarlaag: '5' };
      expect(() => bewaarHoofdstuk(collega({ naam: 'Nieuw' }), was, mijn, bron)).toThrow(
        'Een collega heeft de naam van dit hoofdstuk intussen ook gewijzigd.',
      );
      expect(() => bewaarHoofdstuk(collega({ periodes: [2] }), was, mijn, bron)).toThrow(
        'de klas of periode van dit hoofdstuk intussen ook',
      );
      const p = collega({ naam: 'Mijn', jaarlaag: '5' });
      bewaarHoofdstuk(p, was, mijn, bron);
      expect(tekst(p)).toEqual(['a 5.1 [r]']);
    });
    it('a whole and a part of it never stand together', () => {
      const p = collega({ items: ['r', 'c2'] });
      bewaarHoofdstuk(p, was, { ...zoals, erbij: ['p'] }, bron);
      expect(p.hoofdstukken[0]!.items).toEqual(['r', 'c2']);
      const q = collega({ items: ['r', 'p'] });
      bewaarHoofdstuk(q, was, { ...zoals, erbij: ['c2'] }, bron);
      expect(q.hoofdstukken[0]!.items).toEqual(['r', 'c2']);
    });
    it('refuses to take out what a colleague made whole; what they took out too is fine', () => {
      const uit = { ...zoals, eraf: ['r'] };
      expect(() => bewaarHoofdstuk(collega({ items: ['c1'] }), was, uit, bron)).toThrow(
        'de onderwerpen van dit hoofdstuk intussen ook',
      );
      const p = collega({ items: ['e'] });
      bewaarHoofdstuk(p, was, uit, bron);
      expect(p.hoofdstukken[0]!.items).toEqual(['e']);
    });
    it('refuses to put back what a colleague moved away', () => {
      const intussen = 'de onderwerpen van dit hoofdstuk intussen ook';
      const bewaar = (nu: string[], toen: string[], erbij: string[], eraf: string[]) => {
        const p = collega({ items: nu });
        bewaarHoofdstuk(p, { ...was, items: toen }, { ...zoals, erbij, eraf }, bron);
        return p.hoofdstukken[0]?.items;
      };
      // The whole went; the user unticks a part of it.
      expect(() => bewaar(['p'], ['c1', 'p'], ['r', 'z'], ['c1'])).toThrow(intussen);
      // A part went; the user ticks the last one.
      expect(() => bewaar(['r'], ['r', 'e'], ['c1'], ['r', 'e'])).toThrow(intussen);
      // All was there one by one, and a part went.
      expect(() => bewaar(['r', 'e'], ['r', 'e', 'z'], ['c1'], ['r', 'e', 'z'])).toThrow(intussen);
      // The colleague made the same whole.
      expect(bewaar(['c1'], ['r', 'e'], ['c1'], ['r', 'e'])).toEqual(['c1']);
    });
    it('two people together complete a subdomein', () => {
      const p = collega({ items: ['p', 'r', 'z'] });
      bewaarHoofdstuk(p, was, { ...zoals, erbij: ['e'] }, bron);
      expect(p.hoofdstukken[0]!.items).toEqual(['p', 'c1']);
    });
  });
  it('says that a colleague removed it', () => {
    expect(() => bewaarHoofdstuk(plan(), hs('weg', '4', [2]), g, bron)).toThrow(
      'een collega was je voor',
    );
    expect(() => verwijderHoofdstuk(plan(), 'weg')).toThrow('een collega was je voor');
  });
  it('one periode, or a second one next to it', () => {
    expect(kiesPeriode([2], 3)).toEqual([2, 3]);
    expect(kiesPeriode([2, 3], 2)).toEqual([3]);
    expect(kiesPeriode([1, 2], 3)).toEqual([2, 3]);
    expect(kiesPeriode([1, 2], 4)).toEqual([4]);
    expect(kiesPeriode([1], 4)).toEqual([4]);
    expect(kiesPeriode([1], 1)).toEqual([1]);
  });
});

describe('moving a hoofdstuk', () => {
  const p = () =>
    plan(hs('a', '4', [1]), hs('b', '4', [1]), hs('w', '4', [3, 4]), hs('v', '5', [1]));
  const na = (id: string, r: Richting, start = p()) => {
    const naar = stap(start, id, r, { jaarlagen: ['4', '5'], aantal: 4 });
    if (naar) plaatsHoofdstuk(start, id, naar);
    return naar && tekst(start);
  };
  it('a step to another periode keeps its length and stops at the edge', () => {
    expect(na('w', 'eerder')).toContain('w 4.2-3 []');
    expect(na('w', 'later')).toBeNull();
    expect(na('a', 'eerder')).toBeNull();
  });
  it('up and down goes past its neighbour, then to the next jaarlaag', () => {
    expect(na('b', 'omhoog')!.slice(0, 2)).toEqual(['b 4.1 []', 'a 4.1 []']);
    expect(na('b', 'omlaag')!.slice(2)).toEqual(['b 5.1 []', 'v 5.1 []']);
    expect(na('v', 'omhoog')!.slice(0, 3)).toEqual(['a 4.1 []', 'b 4.1 []', 'v 4.1 []']);
    expect(na('a', 'omhoog')).toBeNull();
  });
  it('one in a periode that the school no longer has can only go back', () => {
    const hoog = () => plan(hs('h', '4', [5]));
    expect(na('h', 'later', hoog())).toBeNull();
    expect(na('h', 'eerder', hoog())).toEqual(['h 4.4 []']);
  });
  it('dropped with its second periode past the edge it stands against it', () => {
    expect(periodesVanaf(2, 4, 4)).toEqual([3, 4]);
    expect(periodesVanaf(2, 0, 4)).toEqual([1, 2]);
    expect(periodesVanaf(2, 1, 1)).toEqual([1]);
  });
});

describe('moving an onderwerp', () => {
  it('to another hoofdstuk, before the one under the pointer', () => {
    const p = plan(hs('a', '4', [1], 'r'), hs('b', '4', [2], 'e', 'p'));
    plaatsItem(p, bron, 'r', 'a', { hoofdstuk: 'b' }, 'p');
    expect(tekst(p)).toEqual(['a 4.1 []', 'b 4.2 [e r p]']);
  });
  it('to a periode without a hoofdstuk; an emptied block without a name goes', () => {
    const p = plan();
    plaatsItem(p, bron, 'r', null, { jaarlaag: '4', periode: 2 });
    plaatsItem(p, bron, 'e', null, { jaarlaag: '4', periode: 2 });
    expect(p.hoofdstukken.map((x) => x.items)).toEqual([['r', 'e']]);
    haalWeg(p, p.hoofdstukken[0]!.id, 'r');
    haalWeg(p, p.hoofdstukken[0]!.id, 'e');
    expect(p.hoofdstukken).toEqual([]);
  });
  it('a whole subdomein takes the place of its parts; a part of a whole one is refused', () => {
    const p = plan(hs('a', '4', [1], 'r', 'p'), hs('b', '4', [2], 'c'));
    plaatsItem(p, bron, 'c1', null, { hoofdstuk: 'a' });
    expect(p.hoofdstukken[0]!.items).toEqual(['p', 'c1']);
    expect(() => plaatsItem(p, bron, 'p', 'a', { hoofdstuk: 'b' })).toThrow(
      'Dat hoofdstuk heeft al het hele domein C c.',
    );
    expect(() => plaatsItem(p, bron, 'c1', null, { hoofdstuk: 'a' })).toThrow('staat al in');
  });
  it('the last missing onderwerp makes its subdomein whole, where its first part stood', () => {
    const p = plan(hs('a', '4', [1], 'p', 'r', 'oud', 'e'), hs('b', '4', [2], 'z', 'r'));
    expect(plaatsItem(p, bron, 'z', 'b', { hoofdstuk: 'a' })).toBe('c1');
    expect(tekst(p)).toEqual(['a 4.1 [p c1 oud]', 'b 4.2 [r]']);
    // And then the domein.
    expect(plaatsItem(p, bron, 'q', null, { hoofdstuk: 'a' })).toBe('c');
    expect(p.hoofdstukken[0]!.items).toEqual(['c', 'oud']);
  });
  it('a whole subdomein can complete the domein too; one that misses something does not', () => {
    const p = plan(hs('a', '4', [1], 'c2', 'r'));
    expect(plaatsItem(p, bron, 'e', null, { hoofdstuk: 'a' })).toBeNull();
    expect(p.hoofdstukken[0]!.items).toEqual(['c2', 'r', 'e']);
    expect(plaatsItem(p, bron, 'c1', null, { hoofdstuk: 'a' })).toBe('c');
    expect(p.hoofdstukken[0]!.items).toEqual(['c']);
  });
  it('what was complete already in loose onderwerpen stays as it is', () => {
    const p = plan(hs('a', '4', [1], 'p', 'q'));
    expect(plaatsItem(p, bron, 'r', null, { hoofdstuk: 'a' })).toBeNull();
    expect(p.hoofdstukken[0]!.items).toEqual(['p', 'q', 'r']);
    // Put in another order there: nothing came in.
    expect(plaatsItem(p, bron, 'q', 'a', { hoofdstuk: 'a' }, 'p')).toBeNull();
    expect(p.hoofdstukken[0]!.items).toEqual(['q', 'p', 'r']);
  });
  it('the order of what is drawn; what is not drawn stays', () => {
    const p = plan(hs('a', '4', [1], 'r', 'oud', 'e'));
    ordenItems(p, 'a', ['e', 'r', 'weg']);
    expect(p.hoofdstukken[0]!.items).toEqual(['e', 'r', 'oud']);
  });
});

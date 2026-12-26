// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { keuzeVakken, type KeuzeBron, Onderwerpen } from './onderwerp-keuze';
import {
  filterSleutel,
  ONBEKEND_ONDERWERP,
  onderwerpOpties,
  opdrachtKoppelingen,
  opdrachtPeriodes,
} from './opdracht-onderwerpen';

/** A list with domein C: C1 with `[id, naam]`, planned in klas 3 periode 2 (`heel`: C1 itself). */
function bron(x: string, soort: string, onderwerpen: [string, string][], heel = false): KeuzeBron {
  const leeg = { keuze: false, examen: null, eindtermen: [], subdomeinen: [] };
  const c1 = { ...leeg, id: `${x}c1`, code: 'C1', naam: 'Kracht' };
  const items = heel ? [c1.id] : onderwerpen.slice(0, 1).map(([id]) => id);
  return {
    vak: 'nat',
    soorten: [soort],
    jaarlagen: ['3', '4'],
    catalogus: {
      programmas: [
        {
          id: `${x}p`,
          naam: 'Natuurkunde',
          tm: null,
          jaarlagen: ['4'],
          suggesties: [],
          domeinen: [{ ...leeg, id: `${x}c`, code: 'C', naam: 'Beweging', subdomeinen: [c1] }],
        },
      ],
    },
    lijst: {
      id: `nat_${x}`,
      vak: 'nat',
      schoolsoorten: [soort],
      domeinen: [],
      onderwerpen: onderwerpen.map(([id, naam]) => ({ id, naam, onder: c1.id })),
    },
    nummers: {},
    programma: `${x}p`,
    plan: { hoofdstukken: [{ id: 'hs', jaarlaag: '3', periodes: [x === 'h' ? 2 : 4], items }] },
  };
}
const o = new Onderwerpen(
  keuzeVakken([
    bron('h', 'Havo', [
      ['a', 'Wrijving'],
      ['b', 'Arbeid'],
    ]),
    bron('v', 'Vwo', [['c', 'Wrijving']], true),
  ]),
);
const namen = new Map([
  ['bio-h', 'Osmose'],
  ['bio-v', 'Osmose'],
]);

describe('what an opdracht has', () => {
  it('a pair once, of another sectie by its name once, the rest unknown', () => {
    const k = opdrachtKoppelingen(o, ['bio-h', 'a', 'weg', 'c', 'bio-v', 'ook-weg'], namen);
    expect(k.map((x) => [x.naam, x.ids, x.elders, x.onbekend])).toEqual([
      ['Osmose', ['bio-h', 'bio-v'], true, false],
      ['Wrijving', ['a', 'c'], false, false],
      ['Onbekend onderwerp', ['weg'], false, true],
      ['Onbekend onderwerp', ['ook-weg'], false, true],
    ]);
  });

  it('half a pair, on two opdrachten, is one option; the unknown ones last', () => {
    const van = (ids: string[]) => opdrachtKoppelingen(o, ids, namen);
    expect(onderwerpOpties([van(['weg', 'bio-h']), van(['a', 'hc1']), van(['c', 'b'])])).toEqual([
      { id: 'b', naam: 'C1 Arbeid' },
      { id: 'hc1', naam: 'heel subdomein C1 Kracht' },
      { id: 'a', naam: 'C1 Wrijving' },
      { id: 'elders:Osmose', naam: 'Osmose' },
      { id: ONBEKEND_ONDERWERP, naam: 'Onbekend onderwerp' },
    ]);
    expect(filterSleutel(van(['c'])[0]!)).toBe('a');
  });
});

describe('its periodes', () => {
  const aan = { schoolsoorten: new Set(['Havo', 'Vwo']), jaarlagen: new Set(['3', '4']) };
  const van = (over: object, filter: typeof aan | null = aan) =>
    [...opdrachtPeriodes(o, { onderwerpen: ['a'], ...over }, filter)].sort();

  it('of its own schoolsoorten and jaarlagen, as far as the filters let them through', () => {
    expect(van({})).toEqual([2, 4]);
    expect(van({ schoolsoort: ['Havo'] })).toEqual([2]);
    expect(van({ jaarlagen: [4] })).toEqual([]);
    expect(van({ jaarlagen: [3, 4] }, { ...aan, schoolsoorten: new Set(['Vwo']) })).toEqual([4]);
    expect(van({ jaarlagen: [3, 4] }, { ...aan, jaarlagen: new Set(['4']) })).toEqual([]);
    expect(van({ jaarlagen: [3] }, null)).toEqual([2, 4]);
  });
  it('none without onderwerpen, or when the leerlijn has them nowhere', () => {
    expect(van({ onderwerpen: undefined })).toEqual([]);
    expect(van({ onderwerpen: ['b'], schoolsoort: ['Havo'] })).toEqual([]);
  });
});

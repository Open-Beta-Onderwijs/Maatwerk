// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  allVakken,
  copyTargets,
  orderedVakken,
  ownVakCopy,
  passesVakFilter,
  sectieCopyVakken,
  sectieKeys,
  sectieOf,
  vakkenFit,
  vakkenInJaarlaag,
  vakkenOf,
  vakTaught,
  type VakFilter,
} from './vakken';

describe('vakkenFit (SchoolVakken::owns, decision 136)', () => {
  it('a sectie owns its vakken and itself, in any case', () => {
    expect(vakkenFit(['1024'], 'wi')).toBe(true);
    expect(vakkenFit(['x-wisob', '1018'], 'WI')).toBe(true);
    expect(vakkenFit(['wi'], 'wi')).toBe(true);
    expect(vakkenFit(['1018', '1023'], 'nat')).toBe(true);
    expect(vakkenFit(['1024'], 'nat')).toBe(false);
    expect(vakkenFit(['1023'], 'wi')).toBe(false);
  });
  it('no vakken belong to no sectie', () => {
    expect(vakkenFit([], 'nat')).toBe(false);
    expect(vakkenFit(undefined, 'nat')).toBe(false);
  });
});

describe('the vakken of the school', () => {
  it('lists secties by name and their vakken in order', () => {
    expect(sectieKeys()).toEqual(['bio', 'nat', 'schk', 'wi']);
    expect(vakkenOf('wi').map(([k]) => k)).toEqual(['x-wisob', '1024', '1025', '1026', '1027']);
    expect(vakkenInJaarlaag('wi', 3).map(([k]) => k)).toEqual(['x-wisob']);
    expect(allVakken().slice(0, 2)).toEqual([
      ['1018', 'Biologie'],
      ['1023', 'Natuurkunde'],
    ]);
    expect(sectieOf('1026')).toBe('wi');
    expect(sectieOf('9999')).toBeUndefined();
    expect(orderedVakken(['1026', '1024', '1026'], 'wi')).toEqual(['1024', '1026']);
  });

  it('a vak is taught in its jaarlagen, on its schoolsoorten', () => {
    const c = vakkenOf('wi').find(([k]) => k === '1026')![1];
    expect(vakTaught(c, 5, ['Vwo'])).toBe(true);
    expect(vakTaught(c, 5, ['Havo'])).toBe(false);
    expect(vakTaught(c, 3)).toBe(false);
    expect(vakTaught(c, null)).toBe(true);
  });
});

describe('passesVakFilter (decision 138)', () => {
  const wi = (...on: string[]): VakFilter => ({ sectie: 'wi', on: new Set(on) });
  it('an item that names vakken of the sectie matches on those', () => {
    expect(passesVakFilter({ vakken: ['1025'], jaarlagen: [4] }, wi('1025'))).toBe(true);
    expect(passesVakFilter({ vakken: ['1025'], jaarlagen: [4] }, wi('1024'))).toBe(false);
    expect(passesVakFilter({ vakken: ['1024', '1025'] }, wi('1024'))).toBe(true);
  });
  it('another item matches when a vak that is on is taught in its jaarlagen', () => {
    expect(passesVakFilter({ jaarlagen: [2] }, wi('x-wisob'))).toBe(true);
    expect(passesVakFilter({ vakken: ['1018'], jaarlagen: [5] }, wi('x-wisob'))).toBe(false);
    expect(passesVakFilter({}, wi('1026'))).toBe(true);
    expect(passesVakFilter({}, wi())).toBe(false);
  });
  it('a sectie with one vak has no filter', () => {
    expect(passesVakFilter({ vakken: ['1023'] }, null)).toBe(true);
  });
});

describe('ownVakCopy (decision 136)', () => {
  it('sets the own vak and drops links to observaties of other vakken', () => {
    const o = { id: 'o1', naam: 'Kracht', vakken: ['1018'], observaties: ['a', 'b', 'c'] };
    const own = new Set(['b']);
    expect(ownVakCopy(o, ['1023'], (id) => own.has(id))).toEqual({
      fields: { vakken: ['1023'], observaties: ['b'] },
      dropped: 2,
      onderwerpen: [],
    });
    expect(ownVakCopy({}, ['1024', '1025'], () => true)).toEqual({
      fields: { vakken: ['1024', '1025'], observaties: [] },
      dropped: 0,
      onderwerpen: [],
    });
  });
  it('keeps the onderwerpen of its own examenprogramma and names the rest (M5.8)', () => {
    const o = { onderwerpen: ['ow-1', 'c1', 'ow-2'] };
    const some = ownVakCopy(o, ['1023'], () => true, new Set(['c1', 'c2']));
    expect([some.fields.onderwerpen, some.onderwerpen]).toEqual([['c1'], ['ow-1', 'ow-2']]);
    const none = ownVakCopy(o, ['1023'], () => true);
    expect('onderwerpen' in none.fields).toBe(true);
    expect(JSON.parse(JSON.stringify({ ...o, ...none.fields }))).toEqual({
      vakken: ['1023'],
      observaties: [],
    });
  });
});

describe('copyTargets (Kopieer naar…, decision 136)', () => {
  it('only secties the opdracht is not in yet, never the own', () => {
    const all = ['nat', 'bio', 'schk', 'wi'];
    expect(copyTargets(all, 'bio', ['1018'])).toEqual(['nat', 'schk', 'wi']);
    expect(copyTargets(all, 'bio', ['1018', '1023'])).toEqual(['schk', 'wi']);
    expect(copyTargets(all, 'nat', ['1023', '1025'])).toEqual(['bio', 'schk']);
    expect(copyTargets(all, 'nat', [])).toEqual(['bio', 'schk', 'wi']);
  });
});

describe('sectieCopyVakken (step 50.0b, as copy_to_sectie::copy_vakken)', () => {
  it('a sectie with several: at least one of its vakken, in its order, once each', () => {
    expect(sectieCopyVakken('wi', ['1026', 'x-wisob', '1026'])).toEqual(['x-wisob', '1026']);
    for (const bad of [[], ['wi'], ['1023'], ['1025', '1018']])
      expect(typeof sectieCopyVakken('wi', bad), JSON.stringify(bad)).toBe('string');
  });
  it('a sectie with one vak needs no pick', () => {
    expect(sectieCopyVakken('bio', [])).toEqual(['1018']);
    expect(typeof sectieCopyVakken('bio', ['1025'])).toBe('string');
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { copyTargets, ownVakCopy, sectieCopyVakken, vakkenFit } from './vakken';

describe('vakkenFit (rights::vakken_fit, decision 136)', () => {
  it('wi owns the wiskunde variants and itself, in any case', () => {
    expect(vakkenFit(['wisa'], 'wi')).toBe(true);
    expect(vakkenFit(['WISOB', 'bio'], 'wi')).toBe(true);
    expect(vakkenFit(['wi'], 'wi')).toBe(true);
    expect(vakkenFit(['bio', 'nat'], 'NAT')).toBe(true);
    expect(vakkenFit(['wisa'], 'nat')).toBe(false);
    expect(vakkenFit(['nat'], 'wi')).toBe(false);
  });
  it('no vakken belong to no vak', () => {
    expect(vakkenFit([], 'nat')).toBe(false);
    expect(vakkenFit(undefined, 'nat')).toBe(false);
  });
});

describe('ownVakCopy (decision 136)', () => {
  it('sets the own vak and drops links to observaties of other vakken', () => {
    const o = { id: 'o1', naam: 'Kracht', vakken: ['bio'], observaties: ['a', 'b', 'c'] };
    const own = new Set(['b']);
    expect(ownVakCopy(o, ['nat'], (id) => own.has(id))).toEqual({
      fields: { vakken: ['nat'], observaties: ['b'] },
      dropped: 2,
    });
    expect(ownVakCopy({}, ['wisa', 'wisb'], () => true)).toEqual({
      fields: { vakken: ['wisa', 'wisb'], observaties: [] },
      dropped: 0,
    });
  });
});

describe('copyTargets (Kopieer naar…, decision 136)', () => {
  it('only secties the opdracht is not in yet, never the own', () => {
    const all = ['nat', 'bio', 'schk', 'wi'];
    expect(copyTargets(all, 'bio', ['bio'])).toEqual(['nat', 'schk', 'wi']);
    expect(copyTargets(all, 'bio', ['bio', 'nat'])).toEqual(['schk', 'wi']);
    expect(copyTargets(all, 'nat', ['nat', 'wisb'])).toEqual(['bio', 'schk']);
    expect(copyTargets(all, 'nat', [])).toEqual(['bio', 'schk', 'wi']);
  });
});

describe('sectieCopyVakken (step 50.0b, as copy_to_sectie::copy_vakken)', () => {
  it('wiskunde: at least one variant, in chip order, once each; never the bare wi', () => {
    expect(sectieCopyVakken('wi', ['WisC', 'wisob', 'wisc'])).toEqual(['wisob', 'wisc']);
    for (const bad of [[], ['wi'], ['nat'], ['wisb', 'bio']])
      expect(typeof sectieCopyVakken('wi', bad), JSON.stringify(bad)).toBe('string');
  });
  it('another vak: the vak itself, no variants', () => {
    expect(sectieCopyVakken('bio', [])).toEqual(['bio']);
    expect(typeof sectieCopyVakken('bio', ['wisb'])).toBe('string');
  });
});

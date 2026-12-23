// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { filterGroups, type GroupFields, type GroupFilters } from './filter';

const group = (name: string, over: Partial<GroupFields> = {}): GroupFields => ({
  name,
  subject: 'nat',
  jaarlaag: 3,
  schoolsoort: ['Havo'],
  docenten: [],
  ...over,
});

const base: GroupFilters = {
  adminSubject: null,
  schoolsoort: null,
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  vak: null,
  eigenUser: null,
};
const names = (list: GroupFields[]) => list.map((g) => g.name);

describe('Groepen filters (review 1.0 m50)', () => {
  it("the admin's vak choice", () => {
    const list = [group('n'), group('b', { subject: 'bio' })];
    expect(names(filterGroups(list, { ...base, adminSubject: 'bio' }))).toEqual(['b']);
    expect(names(filterGroups(list, base))).toEqual(['b', 'n']);
  });

  it('schoolsoort: Alle shows every group; a choice only its own (M3 decision 44)', () => {
    const list = [
      group('a', { schoolsoort: ['Vwo'] }),
      group('b', { schoolsoort: ['Havo', 'Vwo'] }),
      group('c', { schoolsoort: [] }),
    ];
    const on = (key: string) => ({ ...base, schoolsoort: { sectie: 'nat', key } });
    expect(names(filterGroups(list, base))).toEqual(['a', 'b', 'c']);
    expect(names(filterGroups(list, on('Vwo')))).toEqual(['a']);
    expect(names(filterGroups(list, on('Havo+Vwo')))).toEqual(['b']);
  });

  it('jaarlaag: by the jaarlaag chips', () => {
    const list = [group('a', { jaarlaag: 3 }), group('b', { jaarlaag: '4' })];
    expect(names(filterGroups(list, { ...base, jaarlagen: new Set(['4']) }))).toEqual(['b']);
  });

  it('jaarlaag and the vak chips; an unknown vak passes when one that is on is taught there', () => {
    const list = [
      group('ob', { jaarlaag: 2, vak: 'x-wisob' }),
      group('a', { jaarlaag: 5, vak: '1024' }),
      group('b', { jaarlaag: 5, vak: '1025' }),
      group('none', { jaarlaag: 5 }),
      group('klas4', { jaarlaag: 4, vak: '1024' }),
    ];
    const f: GroupFilters = {
      ...base,
      jaarlagen: new Set(['2', '5']),
      vak: { sectie: 'wi', on: new Set(['1025']) },
    };
    expect(names(filterGroups(list, f))).toEqual(['b', 'none']);
    expect(
      names(filterGroups(list, { ...f, vak: { sectie: 'wi', on: new Set(['x-wisob', '1024']) } })),
    ).toEqual(['ob', 'a', 'none']);
  });

  it("eigen: the teacher's groups only", () => {
    const list = [
      group('a', { docenten: ['t1'] }),
      group('b', { docenten: ['t2'] }),
      group('c', { docenten: undefined }),
    ];
    expect(names(filterGroups(list, { ...base, eigenUser: 't1' }))).toEqual(['a']);
  });

  it('sorts by jaarlaag (numeric), then name; the input stays as it was', () => {
    const list = [
      group('H3b', { jaarlaag: 3 }),
      group('H10', { jaarlaag: 10 }),
      group('H3a', { jaarlaag: 3 }),
      group('H4a', { jaarlaag: 4 }),
    ];
    const f = { ...base, jaarlagen: new Set(['3', '4', '10']) };
    expect(names(filterGroups(list, f))).toEqual(['H3a', 'H3b', 'H4a', 'H10']);
    expect(names(list)).toEqual(['H3b', 'H10', 'H3a', 'H4a']);
  });
});

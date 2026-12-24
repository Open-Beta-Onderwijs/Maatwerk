// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  filterStudents,
  groupedStudentIds,
  type StudentFields,
  type StudentFilters,
} from './filter';

const student = (id: string, over: Partial<StudentFields> = {}): StudentFields => ({
  id,
  voornaam: `V${id}`,
  achternaam: `A${id}`,
  stamklas: 'H3a',
  jaarlaag: 3,
  schoolsoort: ['Havo'],
  ...over,
});

const base: StudentFilters = {
  schoolsoort: null,
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  vak: null,
  eigenUser: null,
  zonderGroep: true,
  query: '',
};
const ids = (list: StudentFields[]) => list.map((s) => s.id);

describe('Leerlingen filters (review 1.0 m50)', () => {
  it('schoolsoort: Alle shows every student, also one without', () => {
    const list = [
      student('1', { schoolsoort: ['Vwo'] }),
      student('2', { schoolsoort: ['Havo'] }),
      student('3', { schoolsoort: [] }),
      student('4', { schoolsoort: undefined }),
    ];
    expect(ids(filterStudents(list, base))).toEqual(['1', '2', '3', '4']);
    expect(
      ids(filterStudents(list, { ...base, schoolsoort: { sectie: 'nat', key: 'Vwo' } })),
    ).toEqual(['1']);
  });

  it('jaarlaag: by the jaarlaag chips', () => {
    const list = [
      student('1', { jaarlaag: 3 }),
      student('2', { jaarlaag: '4' }),
      student('3', { jaarlaag: undefined }),
    ];
    expect(ids(filterStudents(list, { ...base, jaarlagen: new Set(['4']) }))).toEqual(['2']);
  });

  it('jaarlaag: from the stamklas when the student has none, as the headings do (review M3.5 m3)', () => {
    const none = { stamklas: '', jaarlaag: '' };
    const list = [
      student('1', { stamklas: '4a', jaarlaag: undefined }),
      student('2', { stamklas: '1b', jaarlaag: '' }),
      student('3', none),
    ];
    expect(ids(filterStudents(list, base))).toEqual(['1', '2', '3']);
    expect(ids(filterStudents(list, { ...base, jaarlagen: new Set(['4']) }))).toEqual(['1']);
    const vak = { sectie: 'wi', on: new Set(['x-wisob']) };
    expect(ids(filterStudents(list, { ...base, vak }))).toEqual(['2', '3']);
  });

  it('vak: the jaarlagen in which a vak that is on is taught', () => {
    const list = [1, 2, 3, 4, 5, 6].map((j) => student(String(j), { jaarlaag: j }));
    const on = (...vakken: string[]) => ({ ...base, vak: { sectie: 'wi', on: new Set(vakken) } });
    expect(ids(filterStudents(list, on('x-wisob')))).toEqual(['1', '2', '3']);
    expect(ids(filterStudents(list, on('1027')))).toEqual(['4', '5', '6']);
    expect(
      ids(filterStudents(list, { ...on('x-wisob', '1024'), jaarlagen: new Set(['2', '5']) })),
    ).toEqual(['2', '5']);
    expect(ids(filterStudents(list, on()))).toEqual([]);
  });

  it('zonder groep off, or Eigen: no student without a group', () => {
    const list = [student('1'), student('2')];
    expect(ids(filterStudents(list, base))).toEqual(['1', '2']);
    expect(filterStudents(list, { ...base, zonderGroep: false })).toEqual([]);
    expect(filterStudents(list, { ...base, eigenUser: 't1' })).toEqual([]);
  });

  it('search: name, number or stamklas, in the order of the list', () => {
    const list = [
      student('101', { voornaam: 'Anna', achternaam: 'Jansen', stamklas: 'H3a' }),
      student('202', { voornaam: 'Bram', achternaam: 'de Vries', stamklas: 'V3b' }),
    ];
    expect(ids(filterStudents(list, { ...base, query: 'jansen' }))).toEqual(['101']);
    expect(ids(filterStudents(list, { ...base, query: '20' }))).toEqual(['202']);
    expect(ids(filterStudents(list, { ...base, query: 'v3' }))).toEqual(['202']);
    expect(ids(filterStudents(list, { ...base, query: 'xyz' }))).toEqual([]);
  });

  it('groupedStudentIds: every member of any group (review 1.0 n46)', () => {
    const set = groupedStudentIds([{ student_ids: ['1', '2'] }, { student_ids: ['2', '3'] }, {}]);
    expect([...set].sort()).toEqual(['1', '2', '3']);
  });
});

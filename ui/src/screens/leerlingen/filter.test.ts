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
  subject: 'nat',
  schoolsoort: new Set(['Havo', 'Vwo']),
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  klassen: new Set(),
  eigen: null,
  query: '',
};
const ids = (list: StudentFields[]) => list.map((s) => s.id);

describe('Leerlingen filters (review 1.0 m50)', () => {
  it('schoolsoort: one ticked is enough; a student without never passes', () => {
    const list = [
      student('1', { schoolsoort: ['Vwo'] }),
      student('2', { schoolsoort: ['Mavo'] }),
      student('3', { schoolsoort: [] }),
      student('4', { schoolsoort: undefined }),
    ];
    expect(ids(filterStudents(list, base))).toEqual(['1']);
  });

  it('jaarlaag (not wiskunde): by the jaarlaag chips', () => {
    const list = [
      student('1', { jaarlaag: 3 }),
      student('2', { jaarlaag: '4' }),
      student('3', { jaarlaag: undefined }),
    ];
    expect(ids(filterStudents(list, { ...base, jaarlagen: new Set(['4']) }))).toEqual(['2']);
  });

  it('wiskunde: klas, and OB = jaarlaag 1-3, any WisX = jaarlaag 4-6', () => {
    const list = [1, 2, 3, 4, 5, 6].map((j) => student(String(j), { jaarlaag: j }));
    const f: StudentFilters = {
      ...base,
      subject: 'wi',
      klassen: new Set(['1', '2', '3', '4', '5', '6']),
      jaarlagen: new Set(['OB']),
    };
    expect(ids(filterStudents(list, f))).toEqual(['1', '2', '3']);
    expect(ids(filterStudents(list, { ...f, jaarlagen: new Set(['WisD']) }))).toEqual([
      '4',
      '5',
      '6',
    ]);
    expect(
      ids(
        filterStudents(list, {
          ...f,
          jaarlagen: new Set(['OB', 'WisA']),
          klassen: new Set(['2', '5']),
        }),
      ),
    ).toEqual(['2', '5']);
    expect(ids(filterStudents(list, { ...f, jaarlagen: new Set() }))).toEqual([]);
  });

  it("eigen: in one of the teacher's groups", () => {
    const list = [student('1'), student('2'), student('3')];
    const groups = [
      { docenten: ['t1'], student_ids: ['1'] },
      { docenten: ['t2', 't1'], student_ids: ['3'] },
      { docenten: ['t2'], student_ids: ['2'] },
      { docenten: ['t1'] },
    ];
    expect(ids(filterStudents(list, { ...base, eigen: { userId: 't1', groups } }))).toEqual([
      '1',
      '3',
    ]);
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

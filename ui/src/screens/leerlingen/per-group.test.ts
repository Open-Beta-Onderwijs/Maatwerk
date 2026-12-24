// SPDX-License-Identifier: AGPL-3.0-or-later

import { beforeAll, describe, expect, it } from 'vitest';
import { useTestSchool } from '../../../tests/test-school';
import { setVakSources } from '../../domain/vakken';
import type { StudentFields, StudentFilters } from './filter';
import {
  grids,
  studentsPerGroup,
  walkFrom,
  zonderStartsFolded,
  type ScreenGroup,
} from './per-group';

beforeAll(useTestSchool);

const student = (id: string, jaarlaag: number, soort = 'Havo'): StudentFields => ({
  id,
  voornaam: `V${id}`,
  achternaam: `A${id}`,
  stamklas: `${jaarlaag}a`,
  jaarlaag,
  schoolsoort: [soort],
});
const group = (
  name: string,
  vak: string | null,
  ids: string[],
  over: Partial<ScreenGroup> = {},
): ScreenGroup => ({
  id: name,
  name,
  subject: 'wi',
  vak,
  jaarlaag: 4,
  schoolsoort: ['Havo'],
  docenten: ['t1'],
  student_ids: ids,
  ...over,
});

const STUDENTS = [student('1', 4), student('2', 4), student('3', 4), student('4', 4, 'Vwo')];
const GROUPS = [
  group('4h wisb1', '1025', ['2', '1']),
  group('4h wisa1', '1024', ['1'], { docenten: ['t2'] }),
];
const base: StudentFilters & { groups: ScreenGroup[] } = {
  schoolsoort: null,
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  vak: null,
  groups: GROUPS,
  eigenUser: null,
  zonderGroep: true,
  query: '',
};
/** "heading: group [students]", with the vak and "ook" of each card. */
const drawn = (f: Partial<typeof base> = {}, students = STUDENTS, sectie = 'wi') => {
  const p = studentsPerGroup(sectie, students, { ...base, ...f });
  return [
    ...p.groups.flatMap((s) =>
      s.items.map(
        (b) =>
          `${s.heading}: ${b.group.name} [${b.cards
            .map((c) => `${c.student.id}/${c.vak}${c.also.length ? ` ook ${c.also.join()}` : ''}`)
            .join('; ')}]`,
      ),
    ),
    ...p.zonder.map((s) => `zonder ${s.heading} [${s.items.map((x) => x.id).join('; ')}]`),
  ];
};

describe('Leerlingen per group (M3 decision 46)', () => {
  it('a card per group with its vak; without a group at the end', () => {
    expect(drawn()).toEqual([
      'Havo 4 wiskunde A: 4h wisa1 [1/1024 ook 4h wisb1]',
      'Havo 4 wiskunde B: 4h wisb1 [1/1025 ook 4h wisa1; 2/1025]',
      'zonder Havo 4 [3]',
      'zonder Vwo & gymnasium 4 [4]',
    ]);
  });

  it('Vorige / Volgende walk every student once, from the card that was clicked', () => {
    const list = grids(
      studentsPerGroup('wi', STUDENTS, {
        ...base,
        groups: [group('4h wisa1', '1024', ['2', '3']), group('4h wisb1', '1025', ['1', '2'])],
      }),
    );
    const from = (i: number) => walkFrom(list, i).map((s) => s.id);
    expect(from(0)).toEqual(['2', '3', '1', '4']);
    expect(from(1)).toEqual(['3', '1', '2', '4']);
  });

  it('Eigen: the own groups only, "ook" still names the other one', () => {
    expect(drawn({ eigenUser: 't2' })).toEqual([
      'Havo 4 wiskunde A: 4h wisa1 [1/1024 ook 4h wisb1]',
    ]);
  });

  it('Vak, Jaarlaag and Schoolsoort go by the group', () => {
    const younger = student('9', 4);
    const groups = [...GROUPS, group('5h wisb1', '1025', ['9'], { jaarlaag: 5 })];
    const f = { groups, zonderGroep: false };
    const students = [...STUDENTS, younger];
    expect(drawn({ ...f, jaarlagen: new Set(['5']) }, students)).toEqual([
      'Havo 5 wiskunde B: 5h wisb1 [9/1025]',
    ]);
    expect(drawn({ ...f, vak: { sectie: 'wi', on: new Set(['1024']) } }, students)).toEqual([
      'Havo 4 wiskunde A: 4h wisa1 [1/1024 ook 4h wisb1]',
    ]);
    expect(drawn({ ...f, schoolsoort: { sectie: 'wi', key: 'Vwo+Gymnasium' } }, students)).toEqual(
      [],
    );
  });

  it('the search: a student, or every student of the group it names', () => {
    expect(drawn({ query: 'v2' })).toEqual(['Havo 4 wiskunde B: 4h wisb1 [2/1025]']);
    expect(drawn({ query: 'wisb1' })).toEqual([
      'Havo 4 wiskunde B: 4h wisb1 [1/1025 ook 4h wisa1; 2/1025]',
    ]);
  });

  it('zonder groep: only what the sectie teaches, by schoolsoort and jaarlaag (M3 decision 107)', () => {
    const latijn = { naam: 'Latijn', jaarlagen: ['2', '3'], schoolsoorten: ['Gymnasium'] };
    setVakSources({
      school: () => ({
        vakken: { lat: latijn as never },
        secties: { kt: { naam: 'Klassieke talen', vakken: ['lat'] } },
      }),
    });
    const students = [
      student('1', 1, 'Gymnasium'),
      student('2', 3),
      student('3', 3, 'Gymnasium'),
      { ...student('4', 2), schoolsoort: undefined },
    ];
    const none = { groups: [] };
    expect(drawn(none, students, 'kt')).toEqual(['zonder Klas 2 [4]', 'zonder Gymnasium 3 [3]']);
    expect(drawn({ ...none, zonderGroep: false }, students, 'kt')).toEqual([]);
    useTestSchool();
  });

  it('zonder groep: not in a jaarlaag without groups, unless there is no group at all', () => {
    const students = [...STUDENTS, student('5', 5), { ...student('6', 4), jaarlaag: undefined }];
    const zonder = (groups: ScreenGroup[]) =>
      drawn({ groups }, students).filter((x) => x.startsWith('zonder'));
    expect(zonder(GROUPS)).toEqual(['zonder Havo 4 [3; 6]', 'zonder Vwo & gymnasium 4 [4]']);
    expect(zonder([])).toContain('zonder Havo 5 [5]');
  });

  it('zonder groep starts folded in klas 4-6', () => {
    expect([1, 3, 4, 6].map((j) => zonderStartsFolded([student('1', j)]))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('a group without a vak: the numbers of every exam; without a jaarlaag it still shows', () => {
    expect(drawn({ groups: [group('cluster', null, ['1'])], zonderGroep: false })).toEqual([
      'Havo 4 vak onbekend: cluster [1/null]',
    ]);
    expect(
      drawn({ groups: [group('x', '1025', ['1'], { jaarlaag: undefined })], zonderGroep: false }),
    ).toEqual(['Havo · jaarlaag onbekend: x [1/1025]']);
  });
});

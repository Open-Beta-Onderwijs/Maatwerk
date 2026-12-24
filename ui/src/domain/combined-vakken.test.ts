// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { TEST_SCHOOL } from '../../tests/test-school';
import { groupWrites, inBothText, newInBoth, splitInBoth } from './combined-vakken';
import type { Group } from './types';

// The test school combines wiskunde A (1024) and C (1026).
const group = (id: string, vak: string | undefined, ids: string[], jaarlaag = '5'): Group =>
  ({ id, name: id, subject: 'wi', vak, jaarlaag, student_ids: ids }) as unknown as Group;
const A = group('a', '1024', ['1']);
const C = group('c', '1026', ['2']);

describe('newInBoth (M3 decision 109)', () => {
  it('names who comes to take both vakken of a combination', () => {
    const after = [A, group('c', '1026', ['2', '1'])];
    const both = newInBoth(TEST_SCHOOL, [A, C], after);
    expect(both).toEqual([{ vakken: ['1024', '1026'], students: ['1'] }]);
    expect(inBothText(TEST_SCHOOL, both[0]!, (id) => `Jan (${id})`)).toBe(
      'Wiskunde A en Wiskunde C zijn gecombineerd: een leerling kan niet in groepen van beide ' +
        'vakken zitten. Dat zou nu gelden voor Jan (1). Wijzig de groepen, of laat eerst de ' +
        'combinatie opheffen bij Instellingen › Combinatievakken / -groepen.',
    );
  });
  it('leaves free: who is in both already, other vakken, another jaarlaag, an unknown vak', () => {
    const both = [A, group('c', '1026', ['1'])];
    expect(newInBoth(TEST_SCHOOL, both, [...both, group('a2', '1024', ['1'])])).toEqual([]);
    for (const other of [
      group('b', '1025', ['1']),
      group('c4', '1026', ['1'], '4'),
      group('x', undefined, ['1']),
    ])
      expect(newInBoth(TEST_SCHOOL, [A], [A, other])).toEqual([]);
  });
});

describe('splitInBoth (the CSV import)', () => {
  it('keeps the links that would put a student in both apart, also by an earlier row', () => {
    const link = (groupId: string, studentId: string) => ({ groupId, studentId });
    const rows = [link('c', '1'), link('c', '3'), link('a', '3'), link('a', '1'), link('a', '4')];
    const { fit, refused } = splitInBoth(TEST_SCHOOL, [A, C], rows);
    expect(fit).toEqual([rows[1], rows[3], rows[4]]);
    expect(refused.map((r) => r.assignment)).toEqual([rows[0], rows[2]]);
    expect(refused[0]!.vakken).toEqual(['1024', '1026']);
    expect(A.student_ids).toEqual(['1']);
  });
});

describe('groupWrites (Groep bewerken)', () => {
  it('a student who changes vak within a combination leaves the old group first', () => {
    const after = [group('a', '1024', ['2']), group('c', '1026', ['1'])];
    const changes = [
      { id: 'a', add: ['2'], remove: ['1'] },
      { id: 'c', add: ['1'], remove: ['2'] },
    ];
    expect(groupWrites(TEST_SCHOOL, after, changes, 'a', {})).toEqual([
      { id: 'a', add: [], remove: ['1'] },
      { id: 'c', add: [], remove: ['2'] },
      { id: 'a', add: ['2'], remove: [] },
      { id: 'c', add: ['1'], remove: [] },
    ]);
  });
  it('keeps the order of every other change', () => {
    const changes = [
      { id: 'a2', add: ['1'], remove: [] },
      { id: 'a', add: [], remove: ['1'] },
    ];
    const after = [group('a2', '1024', ['1']), group('a', '1024', [])];
    expect(groupWrites(TEST_SCHOOL, after, changes, 'a', {})).toEqual(changes);
    // Other fields go with the students of the group, in its place.
    const fields = { docenten: ['t1'] };
    expect(groupWrites(TEST_SCHOOL, after, changes, 'a2', fields)).toEqual([
      { ...changes[0], fields },
      changes[1],
    ]);
    expect(groupWrites(TEST_SCHOOL, after, [], 'a', fields)).toEqual([
      { id: 'a', add: [], remove: [], fields },
    ]);
  });
  it('a new vak and the students of the group are one write, the last (review M3.6 M1)', () => {
    // An empty group becomes wiskunde C; student 1 comes from wiskunde A.
    const after = [group('n', '1026', ['1', '3']), group('a', '1024', [])];
    const changes = [
      { id: 'n', add: ['1', '3'], remove: [] },
      { id: 'a', add: [], remove: ['1'] },
    ];
    expect(groupWrites(TEST_SCHOOL, after, changes, 'n', { vak: '1026' })).toEqual([
      { id: 'a', add: [], remove: ['1'] },
      { id: 'n', add: ['1', '3'], remove: [], fields: { vak: '1026' } },
    ]);
  });
});

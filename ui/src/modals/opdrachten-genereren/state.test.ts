// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Assignment } from '../../domain/opdrachten';
import type { Group, Opdracht, Student } from '../../domain/types';
import { rowsByClass } from './lists';
import { includedStudents, pairKey, type OgState } from './state';

const op = (id: string, naam: string) => ({ id, naam }) as unknown as Opdracht;
const st = (id: string, voornaam: string, achternaam: string) =>
  ({ id, voornaam, achternaam }) as unknown as Student;
const group = (name: string) => ({ name }) as unknown as Group;

const henk: Assignment = {
  student: st('1', 'Henk', 'Vries'),
  group: group('2anat'),
  items: [
    { opdracht: op('o2', 'Krachten'), obs: [] },
    { opdracht: op('o1', 'Breuken'), obs: [] },
  ],
};
const anna: Assignment = {
  student: st('2', 'Anna', 'Bakker'),
  group: group('2anat'),
  items: [{ opdracht: op('o2', 'Krachten'), obs: [] }],
};

const stateWith = (excluded: string[]) =>
  ({
    assignments: { students: [henk, anna] },
    excluded: new Set(excluded),
  }) as unknown as OgState;

describe('Opdrachten genereren: a row per student and opdracht (user, 2026-12-10)', () => {
  it('lists a student once per opdracht, by achternaam, then opdracht name', () => {
    const [cls, rows] = rowsByClass([henk, anna])[0]!;
    expect(cls).toBe('2anat');
    expect(rows.map((r) => `${r.assignment.student.achternaam}/${r.item.opdracht.naam}`)).toEqual([
      'Bakker/Krachten',
      'Vries/Breuken',
      'Vries/Krachten',
    ]);
  });

  it('unticking one opdracht keeps the student’s other opdrachten', () => {
    const included = includedStudents(stateWith([pairKey('1', 'o2')]));
    expect(included.map((a) => [a.student.id, a.items.map((i) => i.opdracht.id)])).toEqual([
      ['1', ['o1']],
      ['2', ['o2']],
    ]);
  });

  it('a student with every opdracht unticked is left out', () => {
    const included = includedStudents(stateWith([pairKey('2', 'o2')]));
    expect(included.map((a) => a.student.id)).toEqual(['1']);
  });
});

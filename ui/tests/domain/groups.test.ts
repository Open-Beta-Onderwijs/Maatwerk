// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { groupOverwrites, groupsFromCsvRows, withImportIds } from '../../src/domain/groups';
import type { Group } from '../../src/domain/types';

const group = (over: Partial<Group> = {}): Group => ({
  id: '3a-nat-2025-2026',
  name: '3a nat',
  jaarlaag: '3',
  subject: 'nat',
  schoolsoort: ['Havo'],
  docenten: ['gebr-1'],
  student_ids: ['900001', '900002'],
  ...over,
});

describe('groupsFromCsvRows (step 44c, decisions 109-110)', () => {
  const teachers = [
    {
      id: 'u-jan',
      voornaam: 'Jan',
      tussenvoegsel: 'de',
      achternaam: 'Vries',
      afkorting: 'Vr',
      actief: true,
      vakken: ['nat'],
    },
    { id: 'u-kim', voornaam: 'Kim', achternaam: 'Oost', afkorting: 'Ko', vakken: ['bio'] },
    { id: 'u-a', voornaam: 'Ad', achternaam: 'Bos', afkorting: 'Bo', vakken: ['nat'] },
    { id: 'u-b', voornaam: 'Bo', achternaam: 'Bos', afkorting: 'bo', vakken: ['nat'] },
  ];
  const row = (Naam: string, Vak: string, Docent: string) => ({
    Naam,
    Schoolsoort: 'havo',
    Vak,
    Leerjaar: '4',
    Docent,
  });

  it('takes the vak aliases and links every matched docent', () => {
    const { groups, rows, skipped } = groupsFromCsvRows(
      [row('4h na1', 'na', 'vR, kim oost'), row('4h wa', 'WA', ''), row('4h sk', 'sk', 'Vr, Vr')],
      teachers,
    );
    expect(skipped).toEqual([]);
    expect(groups.map((g) => [g.subject, g.schoolsoort, g.docenten])).toEqual([
      ['nat', ['Havo'], ['u-jan', 'u-kim']],
      ['wi', ['Havo'], []],
      ['schk', ['Havo'], ['u-jan']],
    ]);
    expect(rows.map((r) => r.vakRaw)).toEqual(['na', 'WA', 'sk']);
    // Kim does not teach natuurkunde: linked, marked for the amber note.
    expect(rows[0]!.docenten.map((m) => [m.raw, m.status, m.otherVak ?? false])).toEqual([
      ['vR', 'ok', false],
      ['kim oost', 'ok', true],
    ]);
  });

  it('makes no mixed class: a row has one schoolsoort (M6 decision 92)', () => {
    const mixed = ['Havo, Vwo', 'Havo/Vwo', 'Havo en Vwo'].map((Schoolsoort) => ({
      ...row('4hv na1', 'na', ''),
      Schoolsoort,
    }));
    const { groups, skipped } = groupsFromCsvRows(mixed, teachers);
    expect(groups).toEqual([]);
    expect(skipped).toHaveLength(3);
  });

  it('leaves an unknown or ambiguous docent out and says so', () => {
    const { groups, rows } = groupsFromCsvRows([row('4h na2', 'nat', 'Xy, bo, Vr')], teachers);
    expect(groups[0]!.docenten).toEqual(['u-jan']);
    expect(rows[0]!.docenten.map((m) => m.status)).toEqual(['unknown', 'ambiguous', 'ok']);
  });

  it('still skips an unknown vak', () => {
    const { groups, skipped } = groupsFromCsvRows([row('4h ak', 'ak', 'Vr')], teachers);
    expect(groups).toEqual([]);
    expect(skipped).toEqual(['Rij overgeslagen (4h ak): ongeldig Vak "ak".']);
  });
});

describe('groupOverwrites (D34)', () => {
  it('reports removed students and changed fields of an existing group', () => {
    const next = group({ docenten: [], student_ids: [] });
    expect(groupOverwrites([group()], [next])).toEqual([
      {
        id: '3a-nat-2025-2026',
        name: '3a nat',
        fields: [{ field: 'docenten', before: ['gebr-1'], after: [] }],
        removedStudentIds: ['900001', '900002'],
        addedStudentIds: [],
      },
    ]);
  });

  it('reports added students', () => {
    const next = group({ student_ids: ['900002', '900003'] });
    const [o] = groupOverwrites([group()], [next]);
    expect(o?.removedStudentIds).toEqual(['900001']);
    expect(o?.addedStudentIds).toEqual(['900003']);
  });

  it('leaves out new groups and groups that do not change', () => {
    const fresh = group({ id: 'nieuw-2025-2026', name: 'nieuw' });
    // Number vs string jaarlaag, missing vs empty vak: no change.
    const same = group({ jaarlaag: 3, vak: undefined });
    expect(groupOverwrites([group({ vak: null } as never)], [fresh, same])).toEqual([]);
  });
});

describe('withImportIds (C10)', () => {
  it('keeps the id of an existing group with the same name, new names get an opaque id', () => {
    const existing = [group(), group({ id: 'groep-x-aaaaaa', name: '4b wisb' })];
    const out = withImportIds(existing, [
      { name: ' 3A-Nat ' },
      { name: '5c bio' },
      { name: '5C bio' },
      { name: '4b wisb' },
    ]);
    expect(out[0]!.id).toBe('3a-nat-2025-2026');
    expect(out[1]!.id).toMatch(/^groep-/);
    expect(out[2]!.id).toBe(out[1]!.id);
    expect(out[3]!.id).toBe('groep-x-aaaaaa');
  });
});

describe('withImportIds: names beyond ASCII (review 1.0 m48)', () => {
  it('folds accents but keeps other letters apart; an empty key gets its own id', () => {
    const existing = [group({ id: 'groep-e-aaaaaa', name: '3É nat' })];
    const out = withImportIds(existing, [
      { name: '3e nat' },
      { name: 'Δ nat' },
      { name: 'Ж nat' },
      { name: '!!' },
      { name: '??' },
    ]);
    expect(out[0]!.id).toBe('groep-e-aaaaaa');
    expect(out[1]!.id).not.toBe(out[2]!.id);
    expect(out[3]!.id).not.toBe(out[4]!.id);
    expect(new Set(out.map((g) => g.id)).size).toBe(5);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock backend's `vakNumbers` (the TS mirror of maatwerk_core::numbers). Its numbers are
// checked against Rust by tools/numbers-parity.mjs; here the contract and the setting.

import { describe, expect, it } from 'vitest';
import seed from 'virtual:maatwerk-fixtures';
import { MockApi } from './mock-api';
import { vakNumbers, type NumbersFiles } from './mock-numbers';
import { readFormats } from '../../domain/numbers';
import { shownAverage } from '../../domain/statistics';

const YEAR = '2025-2026';

describe('MockApi vakNumbers', () => {
  it('refuses a year or vak that is not a plain name', async () => {
    const api = new MockApi(seed);
    await api.setFirstPin('admin', '12345', 'beheer');
    await expect(api.vakNumbers('../x', 'nat')).rejects.toThrow(/Geen geldig/);
    await expect(api.vakNumbers(YEAR, 'a/b')).rejects.toThrow(/Geen geldig/);
  });

  it('gives every student of the year, the exams and the groups of the vak', async () => {
    const api = new MockApi(seed);
    await api.setFirstPin('admin', '12345', 'beheer');
    const n = await api.vakNumbers(YEAR, 'nat');
    expect(n.formats.r).toEqual({ methode: 'afronden', decimalen: 1 });
    expect(Object.keys(n.students).length).toBeGreaterThan(0);
    expect(Object.keys(n.exams).length).toBeGreaterThan(0);
    expect(Object.keys(n.groups).length).toBeGreaterThan(0);
    const withAverage = Object.values(n.students).filter((s) => s.average);
    expect(withAverage.length).toBeGreaterThan(0);
    for (const s of withAverage) expect(s.average!.shown).toBe(shownAverage(s.average!.raw));
  });

  it('shows the averages under the school setting', async () => {
    const api = new MockApi(seed);
    await api.setFirstPin('admin', '12345', 'beheer');
    const inst = ((await api.readJson('instellingen.json')) ?? {}) as Record<string, unknown>;
    await api.writeJson('instellingen.json', {
      ...inst,
      gemiddelden: { r: { methode: 'afkappen', decimalen: 0 } },
    } as never);
    const n = await api.vakNumbers(YEAR, 'nat');
    expect(n.formats.r).toEqual({ methode: 'afkappen', decimalen: 0 });
    for (const s of Object.values(n.students)) {
      if (!s.average) continue;
      expect(s.average.shown).toBe(
        shownAverage(s.average.raw, { methode: 'afkappen', decimalen: 0 }),
      );
      expect(Number.isInteger(s.average.shown)).toBe(true);
      expect(s.average.fails).toBe(s.average.shown < 5.5);
    }
  });
});

/** A data folder of one year of nat: `exams`, and per student the grades as overrides. */
function folder(exams: object[], grades: Record<string, Record<string, number>>): NumbersFiles {
  const students = Object.keys(grades).map((id) => ({ id, stamklas: '5h1' }));
  const lists: Record<string, { name: string; data: unknown }[]> = {
    [`${YEAR}/exams`]: exams.map((e, i) => ({ name: `${i}.json`, data: { subject: 'nat', ...e } })),
    [`${YEAR}/scores/nat`]: Object.entries(grades).map(([id, g]) => ({
      name: `${id}.json`,
      data: {
        overrides: Object.fromEntries(Object.entries(g).map(([e, cijfer]) => [e, { cijfer }])),
      },
    })),
  };
  return {
    read: (rel) => (rel === `${YEAR}/students-${YEAR}.json` ? { students } : null),
    readAll: (dir) => lists[dir] ?? [],
    years: () => [YEAR],
  };
}

// The same cases as the unit tests of crates/maatwerk-core/src/numbers/compute.rs.
describe('vakNumbers on data the app does not write (review 1.0 Q1-Q3)', () => {
  const test = (id: string, volgnummer: number, more: object = {}) => ({
    id,
    volgnummer,
    weging: 1,
    n_term: 1,
    type: 'pta',
    questions: [{ id: 'q1', max_points: 10, rtti: 'R' }],
    ...more,
  });

  it('a resit of a resit counts for the original (m37)', () => {
    const exams = [
      test('a', 1),
      test('b', 1, { parent_id: 'a', attempt: 2 }),
      test('c', 1, { parent_id: 'b', attempt: 3 }),
      test('d', 2),
      test('self', 3, { parent_id: 'self' }),
    ];
    const grades = { x: { a: 6, b: 5, c: 7, d: 8 }, y: { a: 6, c: 7, d: 8, self: 3 } };
    const n = vakNumbers(folder(exams, grades), YEAR, 'nat', readFormats(null));
    const { x, y } = n.students;
    expect([x!.average?.raw, x!.se?.raw]).toEqual([7.5, 7.5]);
    expect(x!.bars.map((b) => [b.examId, b.grade])).toEqual([
      ['a', 7],
      ['d', 8],
    ]);
    expect([y!.average?.raw, y!.se?.raw]).toEqual([6, 6]);
    expect(n.summaries.a?.grades).toEqual([7, 7]);
  });

  it('a vmbo student in klas 3 has the SE average, one with havo has not (M5 decision 176)', () => {
    const LAST = '2024-2025';
    const files = (schoolsoort: string[]): NumbersFiles => {
      const lists: Record<string, object[]> = {
        [`${LAST}/exams`]: [{ ...test('oud', 1), subject: 'nat' }],
        [`${LAST}/scores/nat`]: [{ overrides: { oud: { cijfer: 8 } } }],
        [`${YEAR}/exams`]: [{ ...test('nu', 1, { type: 'regular' }), subject: 'nat' }],
        [`${YEAR}/scores/nat`]: [{ overrides: { nu: { cijfer: 6 } } }],
        [`${YEAR}/groups`]: [
          ...[{ id: 'g', subject: 'nat', jaarlaag: '3', schoolsoort, student_ids: ['s1'] }],
        ],
      };
      return {
        read: (rel) =>
          rel === `${YEAR}/students-${YEAR}.json`
            ? { students: [{ id: 's1', stamklas: '3a', schoolsoort }] }
            : null,
        readAll: (dir) => (lists[dir] ?? []).map((data) => ({ name: 's1.json', data })),
        years: () => [YEAR, LAST],
      };
    };
    const of = (...schoolsoort: string[]) => {
      const n = vakNumbers(files(schoolsoort), YEAR, 'nat', readFormats(null));
      const { s1, g } = { ...n.students, ...n.groups } as never as {
        s1: (typeof n.students)[string];
        g: (typeof n.groups)[string];
      };
      expect(s1.average?.shown).toBe(6);
      return [s1.upper, s1.se?.shown ?? null, g.upper, g.se?.mean ?? null];
    };
    expect(of('Vmbo-tl')).toEqual([true, 8, true, 8]);
    expect(of('Havo')).toEqual([false, null, false, null]);
    expect(of('Vmbo-tl', 'Havo')).toEqual([false, null, false, null]);
  });

  it('a card counts the students of the exam’s groups (M3 decision 47)', () => {
    const groepen = ['g'];
    const exams = [
      test('a', 1, { groepen }),
      test('h', 1, { groepen, parent_id: 'a', attempt: 2 }),
      test('b', 2),
    ];
    const f = folder(exams, { in: { a: 4, h: 6, b: 5 }, out: { a: 8, b: 9 } });
    const all = vakNumbers(f, YEAR, 'nat', readFormats(null));
    expect(all.exams.a!.grades).toEqual([4, 8]);
    const group = { id: 'g', subject: 'nat', jaarlaag: '5', student_ids: ['in'] };
    const n = vakNumbers(
      {
        ...f,
        readAll: (dir) =>
          dir === `${YEAR}/groups` ? [{ name: 'g.json', data: group }] : f.readAll(dir),
      },
      YEAR,
      'nat',
      readFormats(null),
    );
    expect(n.exams.a!.grades).toEqual([4]);
    expect(n.summaries.a!.grades).toEqual([6]);
    // An exam without `groepen` has every matching group: here the same one.
    expect(n.exams.b!.grades).toEqual([5]);
    expect(n.students).toEqual(all.students);
  });

  it('the trend compares with the average as shown (M16)', () => {
    const exams = [test('a', 1), test('b', 2)];
    const trendOf = (r?: object) =>
      vakNumbers(
        folder(exams, { x: { a: 4, b: 5.6 } }),
        YEAR,
        'nat',
        readFormats({ gemiddelden: { r } }),
      ).students.x!.trend;
    expect(trendOf()).toEqual({ last: 5.6, average: 4.8, d: 0.8, level: 'slightUp' });
    expect(trendOf({ methode: 'afkappen', decimalen: 0 })).toEqual({
      last: 5.6,
      average: 4,
      d: 1.6,
      level: 'strongUp',
    });
  });

  it('the last test for the trend is by periode, then volgnummer (M3 decision 94)', () => {
    const exams = [
      test('a', 303, { periode: '1' }),
      test('b', 301, { periode: '2' }),
      test('c', 302, { periode: '3' }),
    ];
    const n = vakNumbers(folder(exams, { x: { a: 4, b: 8 } }), YEAR, 'nat', readFormats(null));
    expect(n.students.x!.trend).toEqual({ last: 8, average: 6, d: 2, level: 'strongUp' });
  });

  it('a diagnostic test with a weging does not count, an override outside 1-10 does (m36)', () => {
    const exams = [test('a', 1), test('d', 2, { diagnostic: true }), test('o', 3)];
    const grades = { x: { a: 6, d: 3 }, y: { a: 6, o: 65 } };
    const n = vakNumbers(folder(exams, grades), YEAR, 'nat', readFormats(null));
    const { x, y } = n.students;
    expect([x!.average?.raw, x!.se?.raw, x!.trend?.last]).toEqual([6, 6, 6]);
    expect(x!.bars.map((b) => b.diagnostic)).toEqual([false, true]);
    expect(y!.average?.raw).toBe(35.5);
  });
});

describe('MockApi: only the admin changes the Cijfergemiddelden (rights, step 38)', () => {
  it('refuses a teacher every settings change (step 55a.3)', async () => {
    const api = new MockApi(seed);
    const inst = ((await api.readJson('instellingen.json')) ?? {}) as Record<string, unknown>;
    await api.setFirstPin('gebr-1756713600001', '12345', 'docent:nat');
    for (const change of [
      { gemiddelden: { r: { methode: 'afkappen', decimalen: 0 } } },
      { editor: { compileTimeoutSeconds: 60 } },
    ])
      await expect(
        api.writeJson('instellingen.json', { ...inst, ...change } as never),
      ).rejects.toMatchObject({
        code: 'forbidden',
        message: expect.stringMatching(/Alleen de beheerder/),
      });
  });
});

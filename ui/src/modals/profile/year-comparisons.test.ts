// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 19 m9 / 29c m7: which numbers the profile passes to the grade rules. The rules are
// tested in the crate; this checks the wiring: the peers per school year, the SE peers taken
// from the student's own last year (B16) and the formats of the core.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VakNumbers } from '../../domain/numbers';

const students: Record<string, { id: string; stamklas: string }[]> = {};
vi.mock('../../store', () => ({
  Store: {
    getActiveSubject: () => 'nat',
    generation: () => 1,
    getStudentsSync: (yr: string) => students[yr] ?? [],
  },
}));
const numbers: Record<string, VakNumbers> = {};
vi.mock('../../services/vak-numbers', () => ({
  vakNumbers: async (yr: string) => numbers[yr],
}));

import { yearComparisons, type ProfileData } from './data';
import { statsOfAverages } from '../../domain/statistics';

const shown = (raw: number) => ({ raw, shown: raw, fails: raw < 5.5 });
const fmt = { methode: 'afronden', decimalen: 1 } as const;

function year(avgs: Record<string, number>, se: Record<string, number> = {}): VakNumbers {
  const out: Record<string, unknown> = {};
  for (const id of new Set([...Object.keys(avgs), ...Object.keys(se)]))
    out[id] = {
      average: avgs[id] === undefined ? null : shown(avgs[id]),
      se: se[id] === undefined ? null : shown(se[id]),
    };
  return { students: out, formats: { r: fmt, se: fmt } } as unknown as VakNumbers;
}

beforeEach(() => {
  students['2024-2025'] = [
    { id: 's1', stamklas: '4a' },
    { id: 'p1', stamklas: '4b' },
    { id: 'x1', stamklas: '3a' }, // another jaarlaag: not a peer
  ];
  students['2025-2026'] = [
    { id: 's1', stamklas: '5a' },
    { id: 'p1', stamklas: '5b' },
    { id: 'p2', stamklas: '5c' }, // no SE yet: left out of the SE peers
  ];
  numbers['2024-2025'] = year({ s1: 6, p1: 8, x1: 3 });
  numbers['2025-2026'] = year({ s1: 7, p1: 5, p2: 9 }, { s1: 6.5, p1: 7.5 });
});

describe('yearComparisons (review 19 m9, 29c m7)', () => {
  const d = {
    student: { id: 's1' },
    years: ['2024-2025', '2025-2026'],
    jaarlaagByYear: { '2024-2025': '4', '2025-2026': '5' },
    currentJaarlaag: 5,
  } as unknown as ProfileData;

  it('compares each year with the peers of that year and jaarlaag', async () => {
    const out = await yearComparisons(d);
    expect(out.map((c) => c.key)).toEqual(['2024-2025', '2025-2026', 'se']);
    expect(out[0]!.student?.raw).toBe(6);
    expect(out[0]!.peers).toEqual(statsOfAverages([6, 8], fmt));
    expect(out[1]!.peers).toEqual(statsOfAverages([7, 5, 9], fmt));
  });

  it('takes the SE peers from the last year, the student first, peers without SE left out', async () => {
    const se = (await yearComparisons(d)).find((c) => c.key === 'se')!;
    expect(se.student?.raw).toBe(6.5);
    expect(se.peers).toEqual(statsOfAverages([6.5, 7.5], fmt));
  });

  it('no SE row without an SE average', async () => {
    numbers['2025-2026'] = year({ s1: 7, p1: 5 });
    const out = await yearComparisons(d);
    expect(out.map((c) => c.key)).toEqual(['2024-2025', '2025-2026']);
  });
});

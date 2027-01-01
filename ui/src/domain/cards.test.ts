// SPDX-License-Identifier: AGPL-3.0-or-later

// The card model from the Rust numbers (step 38). The numbers themselves are tested in Rust
// (maatwerk_core::numbers) and against the UI path by tools/numbers-parity.mjs.

import { describe, expect, it } from 'vitest';
import { isUpperSchool, studentCard } from './cards';
import type { Formats, Shown, StudentNumbers, VakNumbers } from './numbers';
import type { Exam } from './types';

const A1 = { methode: 'afronden', decimalen: 1 } as const;
const K0 = { methode: 'afkappen', decimalen: 0 } as const;
const FORMATS: Formats = { r: K0, se: A1 };

const shown = (raw: number, value: number): Shown => ({ raw, shown: value, fails: value < 5.5 });

const EXAMS = [
  { id: 'a', title: 'Krachten', volgnummer: 1 },
  { id: 'd', title: 'Diagnose', volgnummer: 2 },
] as Exam[];

const NUMBERS: StudentNumbers = {
  upper: false,
  results: { a: 6.4, d: 9.1 },
  bars: [
    { examId: 'a', grade: 6.4, diagnostic: false },
    { examId: 'd', grade: 9.1, diagnostic: true },
  ],
  average: shown(5.9, 5),
  trend: { last: 6.4, average: 5.9, d: 0.5, level: 'slightUp' },
  se: shown(6.84, 6.8),
};

const all = (s: StudentNumbers | undefined, over: Partial<VakNumbers> = {}) =>
  ({ formats: FORMATS, students: s ? { s1: s } : {}, ...over }) as VakNumbers;
const card = (s: StudentNumbers | undefined) => studentCard(all(s), 's1', null, EXAMS);

describe('student card from the Rust numbers (F-07, F-08, step 38)', () => {
  it('names the bars after the exams and keeps the shown average with its format', () => {
    const c = card(NUMBERS);
    expect(c.bars).toEqual([
      { grade: 6.4, title: '1 · Krachten: 6,4', diagnostic: false },
      { grade: 9.1, title: '2 · Diagnose: 9,1', diagnostic: true },
    ]);
    expect(c.average).toEqual({ value: 5, fails: true, fmt: K0 });
    expect(c.last).toBe(6.4);
    expect(c.trend?.level).toBe('slightUp');
  });

  it('shows the SE only in years 4-6 (the core also has it for other reasons)', () => {
    expect(card(NUMBERS).se).toBeNull();
    expect(card({ ...NUMBERS, upper: true }).se).toEqual({
      value: 6.8,
      fails: false,
      fmt: A1,
    });
  });

  it('in a group of a vak: the bars and numbers of that vak (M3 decision 46)', () => {
    const exams = [
      { id: 'a', title: 'Krachten', volgnummer: 1, vakken: ['1024'] },
      { id: 'd', title: 'Diagnose', volgnummer: 2, vakken: ['1025', '1026'] },
    ] as Exam[];
    const own = { average: shown(9.1, 9), trend: null, se: null };
    const numbers = all(NUMBERS, { byVak: { '1025': { s1: own }, '1024': {} } });
    const b = studentCard(numbers, 's1', '1025', exams);
    expect(b.bars.map((x) => x.grade)).toEqual([9.1]);
    expect(b.average?.value).toBe(9);
    expect(b.last).toBeNull();
    // No grade in that vak, and a card without a vak: every exam.
    expect(studentCard(numbers, 's1', '1024', exams).average).toBeNull();
    expect(studentCard(numbers, 's1', null, exams).bars).toHaveLength(2);
  });

  it('a student without numbers has an empty card', () => {
    expect(card(undefined)).toEqual({
      bars: [],
      average: null,
      last: null,
      trend: null,
      se: null,
    });
  });

  it('years 4 to 6 are upper school', () => {
    expect(['1', '3', '4', '6', 7, null].map((j) => isUpperSchool(j, ['Havo']))).toEqual([
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
  });

  it('on the vmbo from klas 3; with havo in it as havo (M5 decisions 173, 175, 176)', () => {
    const upper = (soorten?: string[]) =>
      ['', '1', '2', '3', '3a', '4', '5', '6', '7'].filter((j) => isUpperSchool(j, soorten)).join();
    expect(upper(['Vmbo-tl'])).toBe('3,4,5,6');
    expect(upper(['Vmbo-gl', 'Vmbo-tl'])).toBe('3,4,5,6');
    for (const other of [['Vmbo-tl', 'Havo'], ['Vwo'], [], undefined])
      expect(upper(other)).toBe('4,5,6');
  });
});

describe('two averages (M6 decision 63, board 165)', () => {
  const niveau = (n: 'havo' | 'vwo', raw: number) => ({
    niveau: n,
    results: { a: raw, d: 9.1 },
    bars: [
      { examId: 'a', grade: raw, diagnostic: false },
      { examId: 'd', grade: 9.1, diagnostic: true },
    ],
    average: shown(raw, Math.floor(raw)),
    trend: { last: raw, average: raw, d: 0, level: 'level' as const },
  });
  const met = (h: number, v: number) =>
    card({ ...NUMBERS, perNiveau: [niveau('havo', h), niveau('vwo', v)] });

  it('bars, average, last grade and arrow belong to the level', () => {
    const [h, v] = met(6.4, 4.9).perNiveau!;
    expect([h.niveau, h.bars[0]!.grade, h.average?.value, h.last]).toEqual(['havo', 6.4, 6, 6.4]);
    expect([v.niveau, v.bars[0]!.title, v.average?.fails, v.last]).toEqual([
      ...['vwo', '1 · Krachten: 4,9', true, 4.9],
    ]);
  });

  it('a card that shows the same for both does not fade', () => {
    expect(met(6.4, 6.4).perNiveau).toBeUndefined();
  });

  it('a vak without a toets with two marks has one average', () => {
    const own = { average: shown(9.1, 9), trend: null, se: null };
    const numbers = all(
      { ...NUMBERS, perNiveau: [niveau('havo', 6), niveau('vwo', 5)] },
      { byVak: { '1025': { s1: own } } },
    );
    expect(studentCard(numbers, 's1', '1025', []).perNiveau).toBeUndefined();
  });
});

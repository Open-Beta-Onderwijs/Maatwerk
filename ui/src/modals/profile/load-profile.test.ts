// SPDX-License-Identifier: AGPL-3.0-or-later

// Ultrareview 1.0 U7: the profile gives the grade rules the tests of every year, so a resit of a
// resit the student did not make is still an attempt at the original (decision 223).

import { describe, expect, it, vi } from 'vitest';
import type { Exam } from '../../domain/types';

const YEAR = '2025-2026';
const exam = (id: string, over: Partial<Exam> = {}): Exam =>
  ({
    id,
    title: id,
    subject: 'nat',
    jaarlaag: '4',
    n_term: 1,
    questions: [{ id: 'q1', max_points: 10, rtti: 'R' }],
    ...over,
  }) as unknown as Exam;
let exams = [
  exam('t'),
  exam('h1', { parent_id: 't', attempt: 2 }),
  exam('h2', { parent_id: 'h1', attempt: 3 }),
];
const made = (id: string, points: number) => ({
  exam: { ...exams.find((e) => e.id === id)!, academic_year: YEAR },
  questionScores: { q1: points },
});

/** The student per school year. */
let students: Record<string, object[]> = {};
let history = [made('t', 4), made('h2', 8)]; // never made h1

vi.mock('../../store', () => ({
  Store: {
    getStudents: async () => [{ id: 's1', stamklas: '4a' }],
    getStudentsSync: (yr: string) => students[yr] ?? [],
    getStudentHistory: async () => history,
    listYearsSync: () => [YEAR],
    getExamsSync: () => exams,
    getStudentScores: async () => null,
    getObservatiesSync: () => [],
  },
}));

import { loadProfile, seAttempts } from './data';

describe('loadProfile', () => {
  it('counts the original and a resit of a resit once', async () => {
    const d = await loadProfile('s1', YEAR);
    expect(d?.attempts.map((t) => t.exam.id)).toEqual(['t', 'h2']);
    expect(d?.counted.map((t) => t.exam.id)).toEqual(['h2']);
  });

  // M5 decisions 151 and 160: the order of the groepsoverzicht. The history itself stays by toetsnummer.
  it('orders the tests of a year by periode, then toetsnummer; a resit stands at its original', async () => {
    exams = [
      exam('late', { volgnummer: 401, periode: '3' }),
      exam('po', { volgnummer: 402, periode: 2, kind: 'po' }),
      exam('first', { volgnummer: 403, periode: '1' }),
      exam('resit', { volgnummer: 403, periode: '4', parent_id: 'first', attempt: 2 }),
      exam('added', { volgnummer: 404, periode: 1 }),
      exam('none', { volgnummer: 405 }),
    ];
    history = exams.map((e) => ({ ...made(e.id, 5), override: { cijfer: 6 } }));
    const d = await loadProfile('s1', YEAR);
    const ids = (tests: { exam: { id: string } }[] = []) => tests.map((t) => t.exam.id);
    expect(ids(d?.attempts)).toEqual(['first', 'resit', 'added', 'po', 'late', 'none']);
    expect(ids(d?.counted)).toEqual(['first', 'added', 'po', 'late', 'none']);
    expect(ids(d?.history)).toEqual(['late', 'po', 'first', 'added', 'none']);
  });

  // Review M5.10 m3: the history has them in the order in which the scores were entered.
  it('an original stands before its herkansing, whichever score came first', async () => {
    exams = [
      exam('t', { volgnummer: 401 }),
      exam('h1', { volgnummer: 401, parent_id: 't', attempt: 2 }),
      exam('h2', { volgnummer: 401, parent_id: 'h1', attempt: 3 }),
    ];
    history = ['h2', 'h1', 't'].map((id) => made(id, 5));
    const d = await loadProfile('s1', YEAR);
    expect(d?.attempts.map((t) => t.exam.id)).toEqual(['t', 'h1', 'h2']);
  });

  // M5 decision 166: the button SE of "Ten opzichte van het toetsgemiddelde".
  it('SE: every attempt of an SE-toets or SE-PO, by its original; never a diagnostic one', async () => {
    exams = [
      exam('se', { volgnummer: 401, type: 'pta' }),
      exam('resit', { volgnummer: 401, parent_id: 'se', attempt: 2 }),
      exam('toets', { volgnummer: 402 }),
      exam('toets-resit', { volgnummer: 402, parent_id: 'toets', attempt: 2, type: 'pta' }),
      exam('po', { volgnummer: 403, kind: 'po', type: 'pta' }),
      exam('diag', { volgnummer: 404, type: 'pta', diagnostic: true }),
    ];
    history = exams.map((e) => ({ ...made(e.id, 5), override: { cijfer: 6 } }));
    const d = (await loadProfile('s1', YEAR))!;
    expect(seAttempts(d).map((t) => t.exam.id)).toEqual(['se', 'resit', 'po']);
  });

  // M5 decision 173: a student who went from vmbo klas 3 to havo klas 4.
  it('the bouw of a toets: by the schoolsoort of the student in its year, else of the toets', async () => {
    const VORIG = '2024-2025';
    students = {
      [VORIG]: [{ id: 's1', schoolsoort: ['Vmbo-tl'] }],
      [YEAR]: [{ id: 's1', schoolsoort: ['Havo'] }],
    };
    const k3 = { jaarlaag: '3' };
    exams = [
      exam('k2', { volgnummer: 201, jaarlaag: '2' }),
      exam('k3', { volgnummer: 301, ...k3, schoolsoort: ['Havo'] }),
    ];
    const bouwen = async (year: string) => {
      history = exams.map((e) => {
        const m = made(e.id, 5);
        return { ...m, exam: { ...m.exam, academic_year: year } };
      });
      return (await loadProfile('s1', YEAR))!.counted.map((t) => t.bouw);
    };
    expect(await bouwen(VORIG)).toEqual(['onderbouw', 'bovenbouw']);
    expect(await bouwen(YEAR)).toEqual(['onderbouw', 'onderbouw']);
    students = {};
    expect(await bouwen(YEAR)).toEqual(['onderbouw', 'onderbouw']);
    exams = [exam('k3', { ...k3, schoolsoort: ['Vmbo-gl', 'Vmbo-tl'] })];
    expect(await bouwen(YEAR)).toEqual(['bovenbouw']);
  });

  it('two tests with the same periode and number follow the list of the year, not the scores', async () => {
    exams = [
      exam('h-original', { volgnummer: 401, periode: '1' }),
      exam('hv', { volgnummer: 401, periode: '1' }),
      exam('h-resit', { volgnummer: 401, periode: '1', parent_id: 'h-original', attempt: 2 }),
    ];
    history = ['hv', 'h-original', 'h-resit'].map((id) => made(id, 5));
    const d = await loadProfile('s1', YEAR);
    expect(d?.attempts.map((t) => t.exam.id)).toEqual(['h-original', 'h-resit', 'hv']);
  });
});

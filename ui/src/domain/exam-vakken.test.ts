// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188, M3 decision 58: a test or PO for several vakken of its sectie.

import { describe, expect, it } from 'vitest';
import { loadAdviesByVak } from '../services/rapport';
import { examNumber } from './exam-info';
import { nextVolgnummer } from './ids';
import { obsLockedValues } from './obs-locks';
import { opdrachtMatchesExam } from './opdrachten';
import {
  buildRapportData,
  defaultTabData,
  rttiExplFile,
  studentAdviesVak,
  type AdviesData,
} from './rapport';
import { renumberFor } from './renumber';
import type { Exam, Group, Opdracht } from './types';
import { examVakken, fitsExamVakken, groupFitsExam, missingVakken, sameVakken } from './vakken';

const [A, B, C, D] = ['1024', '1025', '1026', '1027'] as const;
const wi = (id: string, volgnummer: number, vakken: string[], jaarlaag = '5'): Exam => ({
  id,
  subject: 'wi',
  jaarlaag,
  schoolsoort: ['Vwo'],
  vakken,
  volgnummer,
  questions: [],
});

describe('groups, numbers and badges', () => {
  it('reads the vakken; two exams compare in any order', () => {
    expect(examVakken({ vakken: [C, A] })).toEqual([C, A]);
    expect(examVakken({})).toEqual([]);
    expect(examVakken(null)).toEqual([]);
    expect(sameVakken({ vakken: [C, A] }, { vakken: [A, C] })).toBe(true);
    expect(sameVakken({ vakken: [A] }, { vakken: [A, C] })).toBe(false);
  });

  it('a group fits when its vak is one of the exam', () => {
    const ac = { vakken: [A, C] };
    expect(groupFitsExam({ vak: A }, ac)).toBe(true);
    expect(groupFitsExam({ vak: C }, ac)).toBe(true);
    expect(groupFitsExam({ vak: B }, ac)).toBe(false);
    // Lenient (M3 decision 63): a group whose vak is unknown fits; an exam without vakken takes all.
    expect(groupFitsExam({}, ac)).toBe(true);
    expect(groupFitsExam({ vak: B }, {})).toBe(true);
  });

  it('shows the letters in the order of the sectie', () => {
    expect(examNumber(wi('x', 503, [C, A]))).toBe('VG5AC03');
  });

  it('A, C and A & C count in one category', () => {
    const existing = [wi('a1', 501, [A]), wi('c1', 502, [C])];
    expect(nextVolgnummer(existing, wi('', 0, [A, C]))).toBe(503);
    const withAc = [...existing, wi('ac', 503, [A, C])];
    expect(nextVolgnummer(withAc, wi('', 0, [A]))).toBe(504);
    expect(nextVolgnummer(withAc, wi('', 0, [B]))).toBe(501);
  });

  it('renumbers on a change of the vakken', () => {
    const b3 = wi('b3', 503, [B]);
    const others = [wi('a1', 501, [A]), wi('c2', 502, [C]), wi('b1', 501, [B])];
    expect(renumberFor(b3, [C, A], others)).toEqual({
      volgnummer: 503,
      before: 'VG5B03',
      after: 'VG5AC03',
    });
    expect(renumberFor(b3, [D], others)).toEqual({
      volgnummer: 501,
      before: 'VG5B03',
      after: 'VG5D01',
    });
    // Unchanged vakken keep the number.
    expect(renumberFor(b3, [B], others).volgnummer).toBe(503);
    // A new exam has no number yet: the Store gives it one when saving.
    expect(renumberFor({ ...b3, volgnummer: undefined }, [C], others).volgnummer).toBe(undefined);
  });
});

describe('observaties and opdrachten', () => {
  const ac = wi('t', 503, [A, C]);

  it('fit when they name one of the vakken', () => {
    expect(fitsExamVakken([A], ac)).toBe(true);
    expect(fitsExamVakken([B, C], ac)).toBe(true);
    expect(fitsExamVakken([B], ac)).toBe(false);
    expect(fitsExamVakken(['x-wisob'], ac)).toBe(false);
    // Without vakken: any vak of the sectie.
    expect(fitsExamVakken([D], { subject: 'wi' })).toBe(true);
    expect(fitsExamVakken(['1023'], { subject: 'wi' })).toBe(false);
    const opd = (vakken: string[]) => ({ id: 'x', vakken }) as Opdracht;
    expect(opdrachtMatchesExam(opd([C]), ac)).toBe(true);
    expect(opdrachtMatchesExam(opd([B]), ac)).toBe(false);
    expect(opdrachtMatchesExam(opd([B]), { subject: 'wi', jaarlaag: '5' })).toBe(true);
  });

  it('names the vakken an observatie misses', () => {
    expect(missingVakken([A], ac)).toEqual([C]);
    expect(missingVakken([A, C], ac)).toEqual([]);
    expect(missingVakken(['1023'], { subject: 'nat', vakken: ['1023'] })).toEqual([]);
  });

  it('locks the last chip that fits a linked test of given vakken', () => {
    const links = { tests: [{ subject: 'wi', vakken: [A, C] }], rubrics: [] };
    const scope = (subjects: string[]) => ({ jaarlagen: [], schoolsoort: [], subjects });
    const initial = scope([A, C, D]);
    expect(obsLockedValues(links, initial).vakken).toEqual([]);
    expect(obsLockedValues(links, initial, scope([C, D])).vakken).toEqual([C]);
    // It did not fit before: Gegevenscontrole's, nothing locked.
    expect(obsLockedValues(links, scope([B])).vakken).toEqual([]);
  });
});

describe('leeradvies per student', () => {
  const ac = wi('t', 503, [A, C]);
  const group = (id: string, vak: string, students: string[]): Group =>
    ({ id, name: id, vak, subject: 'wi', jaarlaag: '5', student_ids: students }) as Group;
  const groups = [group('ga', A, ['s1', 's3']), group('gc', C, ['s2', 's3'])];

  it("uses the student's own group's vak, the decision-17 group first", () => {
    expect(studentAdviesVak('s1', ac, groups, 'ga')).toBe(A);
    expect(studentAdviesVak('s2', ac, groups, null)).toBe(C);
    expect(studentAdviesVak('s3', ac, groups, 'gc')).toBe(C);
    expect(studentAdviesVak('s9', ac, groups, null)).toBe(null);
    expect(studentAdviesVak('s1', wi('a', 501, [A]), groups, 'ga')).toBe(null);
  });

  it("reads the file of the exam's one vak, or of the student's (M3 decision 69)", () => {
    expect(rttiExplFile(ac)).toBeNull();
    expect(rttiExplFile(ac, C)).toBe('templates/rtti/1026_5.json');
    expect(rttiExplFile(wi('a', 501, [A]))).toBe('templates/rtti/1024_5.json');
    expect(rttiExplFile({ subject: 'nat', jaarlaag: '3' })).toBe('templates/rtti/1023_3.json');
  });
});

describe('leeradvies per student in the rapport (review 53d M2)', () => {
  const exam: Exam = {
    ...wi('t', 503, [A, C]),
    questions: [{ id: 'q1', max_points: 10, rtti: 'R' }],
  };
  const advies = (text: string): AdviesData => {
    const d = defaultTabData();
    d.leeradvies.R = { laag: text, midden: text, hoog: text };
    return d;
  };
  const files: Record<string, AdviesData> = {
    'templates/rtti/1024_5.json': advies('advies A'),
    'templates/rtti/1026_5.json': advies('advies C'),
  };
  const api = { readJson: async (p: string) => files[p] ?? null } as never;

  it('loads per vak its own file, else the defaults', async () => {
    const by = await loadAdviesByVak(exam, api);
    expect(by[A]!.leeradvies.R!.laag).toBe('advies A');
    expect(by[C]!.leeradvies.R!.laag).toBe('advies C');
    const none = await loadAdviesByVak(exam, { readJson: async () => null } as never);
    expect(none[C]).toEqual(defaultTabData());
  });

  it("gives each student their own vak's rows", async () => {
    const student = (id: string) => ({ id, voornaam: id, achternaam: id, stamklas: '5V1' });
    const by = await loadAdviesByVak(exam, api);
    by[A]!.uitleg.R = 'uitleg A';
    const { studentData } = buildRapportData({
      exam,
      students: [student('sa'), student('sc')] as never,
      groups: [
        { id: 'ga', name: '5wisA1', vak: A, subject: 'wi', jaarlaag: '5', student_ids: ['sa'] },
        { id: 'gc', name: '5wisC1', vak: C, subject: 'wi', jaarlaag: '5', student_ids: ['sc'] },
      ] as unknown as Group[],
      recordOf: () => ({ scores: { t: { q1: 2 } } }) as never,
      observaties: [],
      adviesData: defaultTabData(),
      adviesByVak: by,
    });
    const text = (id: string) =>
      JSON.stringify(studentData.find((s) => s.student_nr === id)!.leeradvies_rows);
    expect(text('sa')).toContain('advies A');
    expect(text('sc')).toContain('advies C');
    expect(text('sc')).not.toContain('advies A');
    // The uitleg per student too (the template prefers it over the exam's).
    const uitleg = (id: string) => studentData.find((s) => s.student_nr === id)!.uitleg_rtti;
    expect(uitleg('sa')?.R).toBe('uitleg A');
    expect(uitleg('sc')?.R).toBe('');
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188, M3 decision 58: a test or PO for several vakken of its sectie.

import { afterEach, describe, expect, it } from 'vitest';
import { loadAdviesByVak } from '../services/rapport';
import { examNumber } from './exam-info';
import { groupVakAfterEdit, nextVolgnummer } from './ids';
import { obsLockedValues } from './obs-locks';
import { opdrachtMatchesExam } from './opdrachten';
import { legeTeksten, type AdviesData } from './niveau-teksten';
import { buildRapportData, niveauTekstenFile, studentAdviesVak } from './rapport';
import { renumberFor } from './renumber';
import type { Exam, Group, Opdracht } from './types';
import {
  examVakken,
  fitsExamVakken,
  groupFitsExam,
  missingVakken,
  sameVakken,
  setVakSources,
} from './vakken';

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
    expect(renumberFor(b3, { vakken: [C, A] }, others, [])).toEqual({
      vakken: [A, C],
      volgnummer: 503,
      before: 'VG5B03',
      after: 'VG5AC03',
    });
    expect(renumberFor(b3, { vakken: [D] }, others, [])).toEqual({
      vakken: [D],
      volgnummer: 501,
      before: 'VG5B03',
      after: 'VG5D01',
    });
    // Unchanged vakken keep the number.
    expect(renumberFor(b3, { vakken: [B] }, others, []).volgnummer).toBe(503);
    // A new exam has no number yet: the Store gives it one when saving.
    const fresh = { ...b3, volgnummer: undefined };
    expect(renumberFor(fresh, { vakken: [C] }, others, []).volgnummer).toBe(undefined);
  });

  it('keeps the number within the category: A becomes A & C', () => {
    const a1 = wi('a1', 501, [A]);
    const r = renumberFor(a1, { vakken: [A, C] }, [wi('c2', 502, [C])], []);
    expect(r).toMatchObject({ volgnummer: 501, before: 'VG5A01', after: 'VG5AC01' });
  });
});

describe('an exam with its groups (review M3.2)', () => {
  const group = (id: string, vak: string | undefined, soort: string, jaarlaag = '5'): Group =>
    ({
      id,
      name: id,
      vak,
      subject: 'wi',
      jaarlaag,
      schoolsoort: [soort],
      student_ids: [],
    }) as Group;
  const groups = [
    group('va', A, 'Vwo'),
    group('vb', B, 'Vwo'),
    group('vc', C, 'Vwo'),
    group('gc', C, 'Gymnasium'),
    group('ha', A, 'Havo'),
    group('hb', B, 'Havo'),
    group('v6a', A, 'Vwo', '6'),
  ];
  const useGroups = (list: Group[]) =>
    setVakSources({
      groups: (ids) =>
        list
          .filter((g) => ids.includes(g.id))
          .map((g) => ({ ...g, schoolsoort: g.schoolsoort as string[] })),
    });
  afterEach(() => useGroups([]));

  it('is numbered in the category of its groups, as its badge (M2)', () => {
    useGroups(groups);
    const taken: Exam = { ...wi('hv', 501, [B]), schoolsoort: ['Havo', 'Vwo'], groepen: ['vb'] };
    expect(examNumber(taken)).toBe('VG5B01');
    expect(nextVolgnummer([taken], wi('', 0, [B]))).toBe(502);
    expect(nextVolgnummer([taken], { ...wi('', 0, [B]), schoolsoort: ['Havo', 'Vwo'] })).toBe(501);
  });

  it('takes the groups of a vak that is added, and drops those of one that goes (M3)', () => {
    useGroups(groups);
    const a: Exam = { ...wi('t', 503, [A]), groepen: ['va'] };
    const added = renumberFor(a, { vakken: [A, C] }, [], groups);
    expect(added).toMatchObject({ groepen: ['va', 'vc', 'gc'], after: 'VG5AC03' });
    const back: Exam = { ...a, vakken: [A, C], groepen: added.groepen };
    expect(renumberFor(back, { vakken: [C] }, [], groups).groepen).toEqual(['vc', 'gc']);
    // Unchanged vakken keep the groups, also when a group was made since (M3 decision 72).
    expect(renumberFor(a, { vakken: [A] }, [], groups).groepen).toEqual(['va']);
    // An exam without groups stays without: every matching group counts (M3 decision 78).
    expect(renumberFor(wi('t', 503, [A]), { vakken: [A, C] }, [], groups).groepen).toBeUndefined();
  });

  it('a PO in another jaarlaag or schoolsoort gets a new number and groups (m4)', () => {
    useGroups(groups);
    const po: Exam = { ...wi('p', 503, [A]), kind: 'po', groepen: ['va'] };
    const others = [wi('a6', 601, [A], '6'), { ...wi('h1', 501, [A]), schoolsoort: ['Havo'] }];
    expect(renumberFor(po, { vakken: [A], jaarlaag: '6' }, others, groups)).toMatchObject({
      volgnummer: 602,
      groepen: ['v6a'],
      after: 'VG6A02',
    });
    expect(renumberFor(po, { vakken: [A], schoolsoort: ['Havo'] }, others, groups)).toMatchObject({
      volgnummer: 502,
      groepen: ['ha'],
      after: 'H5A02',
    });
  });
});

describe('the vak of an edited group (review M3.2 m5)', () => {
  const g = { name: '4wisa1', vak: A, subject: 'wi', jaarlaag: '4' };
  const after = (name: string, group: Pick<Group, 'name' | 'vak' | 'subject' | 'jaarlaag'> = g) =>
    groupVakAfterEdit(group, { name, subject: 'wi', jaarlaag: '4', schoolsoort: ['Vwo'] });

  it('follows a new name that names another vak', () => {
    expect(after('4wisb1')).toBe(B);
  });

  it('stays when the name names none, or the same one as before', () => {
    expect(after('4 extra')).toBe(A);
    expect(after('4wisa2', { ...g, vak: B })).toBe(B);
  });

  it('comes from the name in another jaarlaag', () => {
    const to = { name: '5wisb1', subject: 'wi', jaarlaag: '5', schoolsoort: ['Vwo'] };
    expect(groupVakAfterEdit(g, to)).toBe(B);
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
    // s3 is in both vakken of the combination: old data only, since M3 decision 109.
    expect(studentAdviesVak('s3', ac, groups, 'gc')).toBe(C);
    expect(studentAdviesVak('s9', ac, groups, null)).toBe(null);
    expect(studentAdviesVak('s1', wi('a', 501, [A]), groups, 'ga')).toBe(null);
  });

  it("reads the file of the exam's one vak, or of the student's (M3 decision 69)", () => {
    expect(niveauTekstenFile(ac)).toBeNull();
    expect(niveauTekstenFile(ac, C)).toBe('templates/rtti/1026_5.json');
    expect(niveauTekstenFile(wi('a', 501, [A]))).toBe('templates/rtti/1024_5.json');
    expect(niveauTekstenFile({ subject: 'nat', jaarlaag: '3' })).toBe('templates/rtti/1023_3.json');
  });
});

describe('leeradvies per student in the rapport (review 53d M2)', () => {
  const exam: Exam = {
    ...wi('t', 503, [A, C]),
    questions: [{ id: 'q1', max_points: 10, rtti: 'R' }],
  };
  const advies = (text: string): AdviesData => {
    const d = legeTeksten('rtti');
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
    expect(none[C]).toEqual(legeTeksten('rtti'));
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
      adviesData: legeTeksten('rtti'),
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

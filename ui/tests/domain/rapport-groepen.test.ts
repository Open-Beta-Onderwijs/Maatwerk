// SPDX-License-Identifier: AGPL-3.0-or-later

// The class results in the rapport count the students of the exam's groups (M3 decision 102), as
// its card does (M3 decision 47): checked against the card of the same data folder (`vakNumbers`,
// the mirror of `maatwerk_core::numbers`).

import { describe, expect, it } from 'vitest';
import { vakNumbers } from '../../src/bridge/mock/mock-numbers';
import { readFormats } from '../../src/domain/numbers';
import { legeTeksten } from '../../src/domain/niveau-teksten';
import { buildRapportData } from '../../src/domain/rapport';
import { ranking, rapportBins } from '../../src/domain/statistics';
import type { Exam, Group, ScoreRecord } from '../../src/domain/types';

const YEAR = '2025-2026';

const exam = (fields: Partial<Exam> = {}): Exam =>
  ({
    id: 'e',
    title: 'Toets',
    subject: 'nat',
    jaarlaag: '3',
    schoolsoort: ['Vwo'],
    n_term: 1,
    groepen: ['a', 'b'],
    questions: [{ id: 'q', max_points: 10, rtti: 'R', section: 'I', number: 1 }],
    ...fields,
  }) as unknown as Exam;

const group = (id: string, student_ids: string[]): Group =>
  ({
    id,
    name: `3${id}`,
    subject: 'nat',
    jaarlaag: '3',
    schoolsoort: ['Vwo'],
    student_ids,
  }) as Group;

/** Points out of 10 per student: a1-a10 in group a, b1-b3 in b. */
const POINTS: Record<string, number> = Object.fromEntries([
  ...[9, 8, 8, 7, 7, 6, 6, 5, 4, 3].map((p, i) => [`a${i + 1}`, p]),
  ...[10, 8, 2].map((p, i) => [`b${i + 1}`, p]),
]);
const IDS = Object.keys(POINTS);
const A = IDS.slice(0, 10);
const B = IDS.slice(10);

const recordsOf = (points: Record<string, number>, examId: string) =>
  Object.fromEntries(
    Object.entries(points).map(([id, p]) => [id, { scores: { [examId]: { q: p } } }]),
  ) as Record<string, ScoreRecord>;

/** b1-b3 are of klas 2 in the test that says so. */
let stamklas: (id: string) => string = () => '3a';

function rapport(e: Exam, groups: Group[], points = POINTS) {
  const records = recordsOf(points, e.id);
  const { studentData, examInfo } = buildRapportData({
    exam: e,
    students: IDS.map((id) => ({ id, voornaam: 'A', achternaam: id, stamklas: stamklas(id) })),
    groups,
    recordOf: (s) => records[s.id],
    observaties: [],
    adviesData: legeTeksten('rtti'),
  });
  return { of: new Map(studentData.map((s) => [s.student_nr, s])), info: examInfo };
}

/** The grades that the card of the exam counts. */
function cardGrades(e: Exam, groups: Group[], points = POINTS): number[] {
  const files: Record<string, unknown[]> = { exams: [e], groups };
  const records = recordsOf(points, e.id);
  const numbers = vakNumbers(
    {
      years: () => [YEAR],
      read: (rel) =>
        rel.endsWith(`students-${YEAR}.json`)
          ? { students: IDS.map((id) => ({ id, stamklas: stamklas(id) })) }
          : null,
      readAll: (dir) =>
        dir.includes('/scores/')
          ? Object.entries(records).map(([id, data]) => ({ name: `${id}.json`, data }))
          : (files[dir.split('/')[1]!] ?? []).map((data) => ({ name: 'x.json', data })),
    },
    YEAR,
    'nat',
    readFormats(null),
  );
  return numbers.exams[e.id]!.grades;
}

/** The rapport's class results are those of the students the card counts, `counted`. */
function expectAsCard(e: Exam, groups: Group[], counted: string[], points = POINTS) {
  const { of, info } = rapport(e, groups, points);
  const grades = cardGrades(e, groups, points);
  const scored = counted.filter((id) => points[id] !== undefined);
  expect(grades).toHaveLength(scored.length);
  expect(info.grade_bins).toEqual(rapportBins(grades));
  for (const [id, s] of of) {
    const line = scored.includes(id) ? ranking(s.grade_num!, grades) : null;
    expect([id, s.ranking]).toEqual([id, line]);
  }
  const mean = scored.reduce((sum, id) => sum + points[id]!, 0) / scored.length;
  for (const s of of.values()) expect(s.vragen[0]!.class_avg).toBeCloseTo(mean, 1);
  return of;
}

describe('M3 decision 102: the class results in the rapport follow the groups of the exam', () => {
  it('a student who left the group does not count, and keeps the own numbers', () => {
    const before = expectAsCard(exam(), [group('a', A), group('b', B)], IDS);
    const groups = [group('a', A), group('b', ['b2', 'b3'])];
    const after = expectAsCard(
      exam(),
      groups,
      IDS.filter((id) => id !== 'b1'),
    );
    expect(before.get('b1')!.ranking).toBe('top10');
    // The best grade of all, but no longer one of the results that count.
    expect(after.get('b1')!.ranking).toBeNull();
    expect(after.get('a1')!.ranking).toBe('top10');
    for (const id of IDS) {
      const own = (s: (typeof before extends Map<string, infer S> ? S : never) | undefined) => {
        const { score, max_score, grade, grade_num, score_pct, grade_bin, rtti_points } = s!;
        const { leeradvies_rows, vragen } = s!;
        const points = vragen.map((v) => [v.score, v.max, v.dot_color]);
        return {
          score,
          max_score,
          grade,
          grade_num,
          score_pct,
          grade_bin,
          rtti_points,
          leeradvies_rows,
          points,
        };
      };
      expect(own(after.get(id))).toEqual(own(before.get(id)));
    }
  });

  it('a grade equal to one that counts gives a student outside the groups no ranking line', () => {
    const points = { ...POINTS, b1: 9 };
    const of = expectAsCard(exam({ groepen: ['a'] }), [group('a', A), group('b', B)], A, points);
    expect([of.get('a1')!.ranking, of.get('b1')!.ranking]).toEqual(['top10', null]);
  });

  it('one group unticked: only the other one counts', () => {
    expectAsCard(exam({ groepen: ['a'] }), [group('a', A), group('b', B)], A);
  });

  it('chosen groups without a student: everyone with a score counts', () => {
    const groups = [group('a', A), group('b', B), group('leeg', [])];
    for (const groepen of [['leeg'], ['weg'], []]) expectAsCard(exam({ groepen }), groups, IDS);
  });

  it('nobody in the chosen groups has a score: no class results', () => {
    const points = Object.fromEntries(A.map((id) => [id, POINTS[id]!]));
    const e = exam({ groepen: ['b'] });
    const groups = [group('a', A), group('b', B)];
    expect(cardGrades(e, groups, points)).toEqual([]);
    const { of, info } = rapport(e, groups, points);
    expect([...of.keys()].sort()).toEqual([...A].sort());
    expect(info.grade_bins).toBeNull();
    for (const s of of.values()) {
      expect(s.ranking).toBeNull();
      expect(s.vragen[0]).toMatchObject({ class_avg: null, class_pct: null });
    }
    expect(of.get('a1')).toMatchObject({ grade: '9,1', score: 9 });
  });

  it('only overwritten grades in the chosen groups: a histogram, no result per question', () => {
    const records = recordsOf({ b1: 7 }, 'e');
    for (const id of A) records[id] = { overrides: { e: { cijfer: 6, berekend: null } } };
    const { studentData, examInfo } = buildRapportData({
      exam: exam({ groepen: ['a'] }),
      students: IDS.map((id) => ({ id, voornaam: 'A', achternaam: id, stamklas: '3a' })),
      groups: [group('a', A), group('b', B)],
      recordOf: (s) => records[s.id],
      observaties: [],
      adviesData: legeTeksten('rtti'),
    });
    expect(examInfo.grade_bins).toEqual(rapportBins(A.map(() => 6)));
    expect(studentData.find((s) => s.student_nr === 'b1')!.vragen[0]!.class_avg).toBeNull();
  });

  // M3 decision 108: one vak in a higher year.
  it('a student of another jaarlaag in a chosen group gets a rapport and counts', () => {
    const groups = [group('a', A), group('b', B)];
    const own = rapport(exam(), groups).of.get('b1')!;
    stamklas = (id) => (id.startsWith('b') ? '2c' : '3a');
    try {
      const of = expectAsCard(exam(), groups, IDS);
      expect([...of.keys()].sort()).toEqual([...IDS].sort());
      // Their own numbers and the class results of the group, as for anyone else in it.
      expect(of.get('b1')).toEqual(own);
      expect(of.get('b1')).toMatchObject({ group: '3b', grade: '10,0', score: 10 });
      // Without groepen: the groups that match the exam, so these two.
      const all = exam();
      delete all.groepen;
      expectAsCard(all, groups, IDS);
      // In no chosen group: no rapport, unless the student is of the jaarlaag.
      const some = expectAsCard(exam({ groepen: ['a'] }), groups, A);
      expect([...some.keys()].sort()).toEqual([...A].sort());
    } finally {
      stamklas = () => '3a';
    }
  });

  // M3 decision 110: "0" sorts before the exam's own group.
  describe('the group name and the leeradvies come from the groups of the exam', () => {
    const [WA, WB, WC] = ['1024', '1025', '1026'];
    const wi = exam({ subject: 'wi', jaarlaag: '5', vakken: [WA, WC], groepen: ['c'] });
    const wiGroup = (id: string, vak: string | undefined, ids: string[]) =>
      ({ ...group(id, ids), subject: 'wi', jaarlaag: '5', vak }) as unknown as Group;
    const advies = (text: string) => {
      const d = legeTeksten('rtti');
      d.leeradvies.R = { laag: text, midden: text, hoog: text };
      return d;
    };
    const of = (groups: Group[], e = wi) => {
      const { studentData } = buildRapportData({
        exam: e,
        students: [{ id: 's', voornaam: 'A', achternaam: 's', stamklas: '5v' }] as never,
        groups,
        recordOf: () => ({ scores: { e: { q: 5 } } }) as unknown as ScoreRecord,
        observaties: [],
        adviesData: advies('de toets'),
        adviesByVak: { [WA]: advies('A'), [WC]: advies('C') },
      });
      const s = studentData[0]!;
      return [s.group, JSON.stringify(s.leeradvies_rows).match(/"(A|C|de toets)"/)?.[1]];
    };

    it('for a student who is also in a group of another vak', () => {
      const [b, d] = [wiGroup('0', WB, ['s']), wiGroup('c', WC, ['s'])];
      expect(of([b, d])).toEqual(['3c', 'C']);
      expect(of([b, d], { ...wi, vakken: [WC] })).toEqual(['3c', 'de toets']);
    });
    // Old data only: since M3 decision 109 nobody gets both vakken of a combination.
    it('for a student in the groups of both vakken, in old data', () => {
      expect(of([wiGroup('0', WA, ['s']), wiGroup('c', WC, ['s'])])).toEqual(['3c', 'C']);
    });
    it('and as before for a student in none of them', () => {
      expect(of([wiGroup('0', WA, ['s']), wiGroup('c', WC, ['t'])])).toEqual(['30', 'A']);
      expect(of([wiGroup('c', WC, ['t'])])).toEqual(['—', 'de toets']);
    });
    it('a chosen group without a vak leaves the advice to the student’s other group', () => {
      expect(of([wiGroup('0', WA, ['s']), wiGroup('c', undefined, ['s'])])).toEqual(['3c', 'A']);
    });
  });

  it('a herkansing counts the students of its own groups', () => {
    const e = exam({ id: 'h', parent_id: 'e', attempt: 2, groepen: ['a'] });
    expectAsCard(e, [group('a', A), group('b', B)], A);
  });

  it('an exam without groepen counts the students of every matching group', () => {
    const e = exam();
    delete e.groepen;
    const other = { ...group('b', B), schoolsoort: ['Havo'] } as Group;
    expectAsCard(e, [group('a', A), group('b', B)], IDS);
    expectAsCard(e, [group('a', A), other], A);
  });
});

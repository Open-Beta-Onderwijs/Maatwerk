// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';

// The Store is only needed by data.ts's loader; these tests use the pure parts.
vi.mock('../../store', () => ({ Store: {} }));

import { Store } from '../../store';
import { calcResults } from '../../domain/grades';
import type { Exam, Group, ScoreRecord, Student } from '../../domain/types';
import { totalQuestions } from '../../domain/total-exam';
import { groupColor } from './charts';
import { reloadExamOverview, type ExamOverviewData, type StudentData } from './data';
import { overviewTabs } from './index';
import { resultatenHtml } from './resultaten';
import { observatiesHtml, verloopPoints } from './rtti-obs';

const exam = (fields: Partial<Exam>): Exam => ({
  id: 'x',
  subject: 'nat',
  jaarlaag: '3',
  n_term: 1,
  questions: [
    { id: 'q1', max_points: 10, rtti: 'R' },
    { id: 'q2', max_points: 10, rtti: 'T1' },
  ],
  ...fields,
});

describe('RTTI-verloop of the exam overview (decisions 32, 36)', () => {
  it('takes the originals of the jaarlaag by volgnummer, without PO’s', async () => {
    const exams = [
      exam({ id: 'b', volgnummer: 302 }),
      exam({ id: 'a', volgnummer: 301 }),
      exam({ id: 'a-h', volgnummer: 301, parent_id: 'a', description: 'HERKANSING' }),
      exam({ id: 'p', volgnummer: 309, kind: 'po', questions: [] }),
      exam({ id: 'c', volgnummer: 401, jaarlaag: '4' }),
      exam({ id: 'e', volgnummer: 303 }),
    ];
    const recs: Record<string, ScoreRecord> = {
      '1': { scores: { a: { q1: 5, q2: 10 }, b: { q1: 10 }, 'a-h': { q1: 10 } } },
      '2': { scores: { a: { q1: 10, q2: 0 } } },
    };
    const students: Student[] = [{ id: '1' }, { id: '2' }];
    const points = await verloopPoints(exams, '3', students, async (s) => recs[s.id] ?? null);
    // 303 has no scores: left out.
    expect(points.map((p) => p.exam.id)).toEqual(['a', 'b']);
    expect(points[0]!.pcts).toEqual([75, 50, null, null]);
    expect(points[1]!.pcts).toEqual([100, null, null, null]);
    // Only the students of the test's groups (M3 decision 47).
    const own = await verloopPoints(
      exams,
      '3',
      students,
      async (s) => recs[s.id] ?? null,
      (e) => (e.id === 'a' ? new Set(['2']) : null),
    );
    expect(own.map((p) => p.pcts[0])).toEqual([100, 100]);
  });
});

// M5 decisions 142, 146 and 150: what a groep of the open test takes, and what a student brought along
// only when it fits the schoolsoort and vak of a groep.
describe('RTTI-verloop: only the tests that belong to the groepen of the open test', () => {
  const klas = (id: string, ids: string[], more: Partial<Group> = {}): Group => ({
    ...{ id, name: id, jaarlaag: '1', student_ids: ids },
    ...more,
  });
  const toets = (id: string, volgnummer: number, fields: Partial<Exam> = {}) =>
    exam({ id, volgnummer, jaarlaag: '1', ...fields });
  const students: Student[] = [{ id: 'h' }, { id: 'hv' }, { id: 'v' }];
  /** Every student made the tests of `scores[id]`. */
  const verloop = (
    exams: Exam[],
    classes: Group[],
    scores: Record<string, Record<string, number>>,
    takersOf?: (e: Exam) => ReadonlySet<string> | null,
    current?: string,
  ) =>
    verloopPoints(
      exams,
      '1',
      students,
      async (s) => ({
        scores: Object.fromEntries(
          Object.entries(scores[s.id] ?? {}).map(([id, q1]) => [id, { q1 }]),
        ),
      }),
      takersOf,
      classes,
      current,
    );
  const ids = (points: Awaited<ReturnType<typeof verloop>>) => points.map((p) => p.exam.id);
  const mixed = klas('1b', ['hv'], { schoolsoort: ['havo', 'vwo'] });

  it('leaves out the havo-only and the vwo-only tests; the others keep their percentages', async () => {
    const exams = [
      toets('hv1', 101, { groepen: ['1b'] }),
      toets('h1', 101, { groepen: ['1a'] }),
      toets('v1', 101, { groepen: ['1c'] }),
      // Taken by the class and by another one: pooled over both, as before.
      toets('all', 102, { groepen: ['1a', '1b', '1c'] }),
    ];
    const scores = { h: { h1: 5, all: 2 }, hv: { hv1: 8, all: 6 }, v: { v1: 5, all: 10 } };
    const points = await verloop(exams, [mixed], scores);
    expect(ids(points)).toEqual(['hv1', 'all']);
    expect(points.map((p) => p.pcts[0])).toEqual([80, 60]);
  });

  it('a student who came from a havo class does not bring its tests and PO’s along', async () => {
    const exams = [
      toets('hv1', 101, { groepen: ['1b'] }),
      toets('h1', 102, { groepen: ['1a'], schoolsoort: ['havo'] }),
      toets('hPo', 103, { groepen: ['1a'], schoolsoort: ['havo'], kind: 'po', questions: [] }),
    ];
    const scores = { h: { h1: 5 }, hv: { hv1: 8, h1: 9, hPo: 7 } };
    expect(ids(await verloop(exams, [mixed], scores))).toEqual(['hv1']);
  });

  it('a toets of the parallel class that a student of the groep made is there', async () => {
    const both = { schoolsoort: ['havo', 'vwo'] };
    const exams = [
      toets('hv1', 101, { groepen: ['1b'], ...both }),
      toets('parallel', 102, { groepen: ['1d'], ...both }),
      // Nobody of 1b made this one.
      toets('other', 103, { groepen: ['1d'], ...both }),
      // The student did the herkansing only.
      toets('orig', 104, { groepen: ['1d'], ...both }),
      toets('orig-h', 104, { groepen: ['1d'], ...both, parent_id: 'orig' }),
    ];
    const scores = {
      h: { parallel: 2, other: 5, orig: 5 },
      hv: { hv1: 8, parallel: 6, 'orig-h': 7 },
    };
    const points = await verloop(exams, [mixed], scores);
    expect(ids(points)).toEqual(['hv1', 'parallel', 'orig']);
    // The percentages stay those of everybody in the groepen of that toets.
    expect(points[1]!.pcts[0]).toBe(40);
  });

  it('a toets must fit the schoolsoort and the vak of one and the same groep', async () => {
    const classes = [
      klas('a', ['hv'], { vak: '1024', schoolsoort: ['vwo'] }),
      klas('b', ['v'], { vak: '1025', schoolsoort: ['havo'] }),
    ];
    const exams = [
      toets('a-havo', 101, { groepen: ['x'], vakken: ['1024'], schoolsoort: ['havo'] }),
      toets('a-vwo', 102, { groepen: ['x'], vakken: ['1024'], schoolsoort: ['vwo'] }),
    ];
    const scores = { hv: { 'a-havo': 5, 'a-vwo': 5 } };
    expect(ids(await verloop(exams, classes, scores))).toEqual(['a-vwo']);
  });

  it('a groep without a schoolsoort or vak has every toets that its students made', async () => {
    const exams = [
      toets('own', 101, { groepen: ['1x'] }),
      toets('havo', 102, { groepen: ['1a'], schoolsoort: ['havo'], vakken: ['1025'] }),
      toets('other', 103, { groepen: ['1a'], schoolsoort: ['havo'], vakken: ['1025'] }),
    ];
    const scores = { h: { havo: 5, other: 5 }, hv: { own: 5, havo: 5 } };
    expect(ids(await verloop(exams, [klas('1x', ['hv'])], scores))).toEqual(['own', 'havo']);
  });

  it('a student who went from wiskunde B to A brings only what is also for wiskunde A', async () => {
    const wisa = klas('wisa', ['hv'], { vak: '1024' });
    const exams = [
      toets('a1', 101, { groepen: ['wisa'], vakken: ['1024'] }),
      toets('b1', 101, { groepen: ['wisb'], vakken: ['1025'] }),
      // Of both vakken, and only the class of wiskunde B takes it: it fits wiskunde A.
      toets('ab', 102, { groepen: ['wisb'], vakken: ['1024', '1025'] }),
    ];
    const scores = { h: { b1: 5, ab: 5 }, hv: { a1: 8, b1: 9, ab: 4 } };
    expect(ids(await verloop(exams, [wisa], scores))).toEqual(['a1', 'ab']);
  });

  it('a herkansing that a groep takes keeps its original', async () => {
    const exams = [
      toets('orig', 101, { groepen: ['1a'] }),
      toets('orig-h', 101, { groepen: ['1b'], parent_id: 'orig' }),
    ];
    expect(ids(await verloop(exams, [mixed], { h: { orig: 5 } }))).toEqual(['orig']);
  });

  it('a test without groepen (older data) fits by vak and by all schoolsoorten of the class', async () => {
    const hv = klas('1b', ['hv'], { vak: '1024', schoolsoort: ['havo', 'vwo'] });
    const exams = [
      toets('any', 101),
      toets('both', 102, { vakken: ['1024'], schoolsoort: ['havo', 'vwo'] }),
      toets('havo', 103, { schoolsoort: ['havo'] }),
      toets('wisb', 104, { vakken: ['1025'], schoolsoort: ['havo', 'vwo'] }),
    ];
    const scores = { hv: { any: 5, both: 5, havo: 5, wisb: 5 } };
    expect(ids(await verloop(exams, [hv], scores))).toEqual(['any', 'both']);
    // A havo class does the havo and the havo/vwo tests; an unknown schoolsoort fits every test.
    const havo = { ...hv, schoolsoort: ['havo'] };
    expect(ids(await verloop(exams, [havo], scores))).toEqual(['any', 'both', 'havo']);
    const unknown = { ...hv, schoolsoort: [] };
    expect(ids(await verloop(exams, [unknown], scores))).toEqual(['any', 'both', 'havo']);
  });

  it('the open test itself is always there', async () => {
    const hv = klas('1b', ['hv'], { schoolsoort: ['havo', 'vwo'] });
    const exams = [toets('havo', 101, { schoolsoort: ['havo'] }), toets('any', 102)];
    const scores = { hv: { havo: 5, any: 5 } };
    expect(ids(await verloop(exams, [hv], scores, undefined, 'havo'))).toEqual(['havo', 'any']);
  });

  // Review M5.9 n1: its groep had no vak yet when it was chosen.
  it('also when its vak is not that of the groep', async () => {
    const wisa = klas('1b', ['hv'], { vak: '1024' });
    const exams = [toets('b', 101, { vakken: ['1025'] }), toets('a', 102, { vakken: ['1024'] })];
    const scores = { hv: { a: 5, b: 5 } };
    expect(ids(await verloop(exams, [wisa], scores, undefined, 'b'))).toEqual(['b', 'a']);
  });

  it('without a groep to go by every test of the jaarlaag stays', async () => {
    const exams = [toets('a', 101, { groepen: ['gone'] }), toets('b', 102, { groepen: ['1c'] })];
    expect(ids(await verloop(exams, [], { h: { a: 5, b: 5 } }))).toEqual(['a', 'b']);
  });
});

describe('group colours', () => {
  it('is the accent for the first group, lighter for each next one', () => {
    expect(groupColor(0, 1)).toBe('color-mix(in srgb, var(--accent) 100%, var(--surface))');
    expect(groupColor(0, 3)).toContain('100%');
    expect(groupColor(2, 3)).toContain('45%');
  });
});

// Review 29 m7: the Resultaten footer per group and the Observaties denominators.
describe('Resultaten footer and Observaties denominators (spec 4.6)', () => {
  const ex = exam({ id: 'e', obs_ids: ['o1'] });
  const row = (
    id: string,
    qs: Record<string, number>,
    override?: number,
    obs: string[] = [],
  ): [string, StudentData] => {
    const ov = override === undefined ? undefined : { cijfer: override };
    const results = calcResults(ex, qs, ov ?? null);
    return [
      id,
      {
        exam: ex,
        questionScores: qs,
        override: ov,
        results,
        grade: results.grade,
        attempt: null,
        obs,
      },
    ];
  };
  const students = ['1', '2', '3', '4', '5'].map((id) => ({ id }) as Student);
  const byStudent = new Map<string, StudentData>([
    row('1', { q1: 5, q2: 10 }, undefined, ['o1']),
    row('2', { q1: 10, q2: 0 }),
    // Override-only: a grade without question scores.
    row('3', {}, 9, ['o1']),
    row('4', {}, 4),
  ]);
  const data = {
    exam: ex,
    year: '2025-2026',
    isSummary: false,
    students,
    byStudent,
    grades: [],
    graded: [],
    attempts: [],
    groups: [],
    observaties: [{ id: 'o1', naam: 'Netjes', icon: '★' }],
    obs: {},
  } as unknown as ExamOverviewData;
  /** The GEMIDDELDE row's cells of each section, tags stripped. */
  const means = (html: string) =>
    [...html.matchAll(/<tr class="ov-foot ov-foot--mean">(.*?)<\/tr>/g)].map((m) =>
      [...m[1]!.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => c[1]!.replace(/<[^>]+>/g, '')),
    );

  it('Totaal over rows with question scores, RTTI over graded rows with points, NVT when none', () => {
    const html = resultatenHtml(
      data,
      [
        { name: 'A', students: students.slice(0, 3) },
        { name: 'B', students: [students[3]!, students[4]!] },
      ],
      (s) => String(s.id),
    );
    const [a, b] = means(html);
    // Naam, Totaal, Cijfer, o1, R, T1, T2, I.
    expect(a).toEqual([
      'GEMIDDELDE',
      // (15 + 10) / 2: the override-only row has no Totaal.
      '12,5',
      // (7,8 + 5,5 + 9,0) / 3 over every graded row, the override-only one included.
      '7,4',
      // Ticked: students 1 and 3.
      '2',
      // R: (50 + 100) / 2; T1: (100 + 0) / 2; no T2 or I points.
      '75%',
      '50%',
      'NVT',
      'NVT',
    ]);
    // Only an override-only row (student 5 has no data): no Totaal, RTTI NVT.
    expect(b).toEqual(['GEMIDDELDE', '', '4,0', '0', 'NVT', 'NVT', 'NVT', 'NVT']);
    // Decision 195: the fails of the graded rows after the count (5,5 passes; the 4,0 override
    // fails, the ungraded row is left out of both numbers).
    // Without the tags: "onvoldoende" has one of its own, to be shortened (utils/krap.ts).
    const tekst = html.replace(/<[^>]*>/g, '');
    expect(tekst).toContain('A · 3 leerlingen · 0 onvoldoendes (0%)');
    expect(tekst).toContain('B · 2 leerlingen · 1 onvoldoende (100%)');
  });

  it('counts observaties against the students with a score, per group against its own', () => {
    const attempt = { exam: ex, questionScores: {}, grade: 6 };
    const html = observatiesHtml({
      ...data,
      grades: [6, 6, 6, 6],
      attempts: [attempt, attempt, attempt, attempt],
      groups: [
        { group: { id: 'g1', name: '3A' }, grades: [6], attempts: [attempt], graded: [] },
        {
          group: { id: 'g2', name: '3B' },
          grades: [6],
          attempts: [attempt, attempt, attempt],
          graded: [],
        },
      ],
      obs: { o1: { count: 2, byGroup: { g1: 1, g2: 1 }, byGradeGroup: [0, 0, 0, 2, 0, 0] } },
    } as unknown as ExamOverviewData);
    // 2 of 4 overall; 1 of 1 in 3A, 1 of 3 in 3B.
    // The bar labels ("n (p%)"), not any percentage (a group colour holds "100%").
    const labels = [...html.matchAll(/class="ov-obs__n">([^<]*)</g)].map((m) => m[1]);
    expect(labels).toEqual(['2 (50%)', '1 (100%)', '1 (33%)']);
  });
});

// Step 47b.4 (F-37, decision 99): an "alleen puntentotaal" exam has no questions or RTTI to show.
describe('exam overview of a total exam', () => {
  const total = exam({ id: 't', structureMode: 'total', questions: totalQuestions(28, 4, 5) });
  const greyed = (tabs: ReturnType<typeof overviewTabs>) =>
    tabs.filter((t) => t.disabled).map((t) => t.id);

  it('greys out Vraaganalyse, RTTI-analyse and Onderwerpen with a tooltip, also in the verzameloverzicht', () => {
    for (const isSummary of [false, true]) {
      const tabs = overviewTabs(total, isSummary);
      expect(greyed(tabs)).toEqual(['vraaganalyse', 'rtti-analyse', 'onderwerpen']);
      expect(tabs.find((t) => t.id === 'vraaganalyse')!.title).toContain('alleen een puntentotaal');
    }
    expect(greyed(overviewTabs(exam({}), false))).toEqual([]);
    expect(overviewTabs(exam({}), true).find((t) => t.disabled)!.title).toContain(
      'verzameloverzicht',
    );
  });

  it('Resultaten has no RTTI columns', () => {
    const qs = { P: 20, B: 2 };
    const results = calcResults(total, qs, null);
    const d = {
      exam: total,
      questionScores: qs,
      results,
      grade: results.grade,
      attempt: null,
      obs: [],
    };
    const data = {
      exam: total,
      isSummary: false,
      byStudent: new Map([['1', d]]),
      observaties: [],
    } as unknown as ExamOverviewData;
    const html = resultatenHtml(data, [{ name: 'A', students: [{ id: '1' }] }], () => 'Een');
    expect(html).not.toContain('xo-col-rtti');
    expect(html).toContain('colspan="3"');
    expect(html).toContain('22 / 28');
    // No RTTI and no observaties: no empty filler cell in the SD row.
    expect(html).not.toContain('colspan="0"');
  });

  // Review 47 m2 (user, 2026-12-04): the verzameloverzicht follows the attempts that count.
  it('Resultaten of a total original shows the RTTI of ordinary resits that count', () => {
    const ordinary = exam({ id: 't-h', parent_id: 't' });
    const row = (e: typeof total, qs: Record<string, number>) => {
      const results = calcResults(e, qs, null);
      return { exam: e, questionScores: qs, results, grade: results.grade, attempt: e, obs: [] };
    };
    const data = {
      exam: total,
      isSummary: true,
      byStudent: new Map([
        ['1', row(total, { P: 20 })],
        ['2', row(ordinary, { q1: 5, q2: 10 })],
      ]),
      observaties: [],
    } as unknown as ExamOverviewData;
    const students = [{ id: '1' }, { id: '2' }];
    const html = resultatenHtml(data, [{ name: 'A', students }], () => 'Een');
    expect(html).toContain('xo-col-rtti');
    expect(html).toContain('NVT'); // the total attempt's row
    // Only total attempts: no RTTI columns, as before.
    data.byStudent.delete('2');
    const onlyTotal = resultatenHtml(data, [{ name: 'A', students }], () => 'Een');
    expect(onlyTotal).not.toContain('xo-col-rtti');
  });

  it('is left out of the RTTI-verloop', async () => {
    const exams = [exam({ id: 'a', volgnummer: 301 }), { ...total, volgnummer: 302 }];
    const recs: ScoreRecord = { scores: { a: { q1: 5, q2: 10 }, t: { P: 20 } } };
    const points = await verloopPoints(exams, '3', [{ id: '1' }], async () => recs);
    expect(points.map((p) => p.exam.id)).toEqual(['a']);
  });
});

describe('background refresh of the exam overview (review 1.0 M10)', () => {
  it('reads the exam again, so a changed N-term reaches every grade', async () => {
    let exams: Exam[] = [exam({ id: 'x', n_term: 1 })];
    const recs: Record<string, ScoreRecord> = {
      '1': { scores: { x: { q1: 5, q2: 10 } } },
      '2': { scores: { x: { q1: 2, q2: 3 } } },
    };
    Object.assign(Store, {
      getExams: async () => exams,
      getStudentsSync: () => [{ id: '1' }, { id: '2' }],
      getGroupsSync: () => [],
      getObservatiesSync: () => [],
      preloadScores: async () => {},
      getStudentScores: async (id: string) => recs[id] ?? null,
    });
    const gradesUnder = (ex: Exam) =>
      ['1', '2'].map((id) => calcResults(ex, recs[id]!.scores![ex.id]!, null).grade);

    const before = await reloadExamOverview('x', '2026-2027', false);
    if (before === 'gone') throw new Error('exam gone');
    expect(before.grades).toEqual(gradesUnder(exams[0]!));

    // A colleague changes the N-term: the store holds a new exam object.
    exams = [exam({ id: 'x', n_term: 1.5 })];
    const after = await reloadExamOverview('x', '2026-2027', false);
    if (after === 'gone') throw new Error('exam gone');
    expect(after.exam.n_term).toBe(1.5);
    expect(after.grades).toEqual(gradesUnder(exams[0]!));
    expect(after.grades).not.toEqual(before.grades);

    // Deleted meanwhile: the overview closes with the notice.
    exams = [];
    expect(await reloadExamOverview('x', '2026-2027', false)).toBe('gone');
  });
});

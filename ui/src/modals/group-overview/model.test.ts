// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Exam, Group, Observatie, ScoreRecord, Student } from '../../domain/types';
import { boxHtml, rttiHtml, verdelingHtml } from './charts';
import { buildGroupModel, columnsOf, graphModel, obsFits, obsRows, rttiColumns } from './model';
import { heatPct } from './observaties';

const q = (id: string) => ({ id, max_points: 10, rtti: 'R' as const });
const exam = (fields: Partial<Exam>): Exam => ({
  id: 'x',
  subject: 'nat',
  jaarlaag: '3',
  n_term: 1,
  weging: 1,
  questions: [q('q1')],
  ...fields,
});

const group: Group = { id: 'g', name: '3a', jaarlaag: '3', student_ids: ['1', '2'] };
const students: Student[] = [
  { id: '1', voornaam: 'A' },
  { id: '2', voornaam: 'B' },
];

describe('columns', () => {
  it('takes originals of the jaarlaag with a volgnummer, by periode, resits attached', () => {
    const exams = [
      exam({ id: 'b', volgnummer: 302, periode: '2' }),
      exam({ id: 'a', volgnummer: 301, periode: '1' }),
      exam({ id: 'a-h', volgnummer: 301, parent_id: 'a', description: 'HERKANSING', attempt: 2 }),
      exam({ id: 'c', volgnummer: 401, jaarlaag: '4' }),
      exam({ id: 'd' }),
    ];
    const cols = columnsOf(group, exams);
    expect(cols.map((c) => c.original.id)).toEqual(['a', 'b']);
    expect(cols[0]!.attempts.map((e) => e.id)).toEqual(['a', 'a-h']);
  });

  // M5 decision 160, as the tab Toetsen.
  it('those without a periode come last', () => {
    const exams = [
      exam({ id: 'leeg', volgnummer: 301, periode: '' }),
      exam({ id: 'geen', volgnummer: 302 }),
      exam({ id: 'p10', volgnummer: 303, periode: '10' }),
      exam({ id: 'p2', volgnummer: 304, periode: '2' }),
    ];
    const cols = columnsOf(group, exams);
    expect(cols.map((c) => c.original.id)).toEqual(['p2', 'p10', 'leeg', 'geen']);
    expect(
      buildGroupModel({ group, students, yearExams: exams, records: new Map() }).periodes,
    ).toEqual([
      { label: 'PERIODE 2', span: 1 },
      { label: 'PERIODE 10', span: 1 },
      { label: 'GEEN PERIODE', span: 2 },
    ]);
  });

  it('the tables leave out a test the group does not take, unless a student has data for it', () => {
    const exams = [
      exam({ id: 'own', volgnummer: 301, groepen: ['g'] }),
      exam({ id: 'other', volgnummer: 302, groepen: ['h'] }),
      exam({ id: 'moved', volgnummer: 303, groepen: ['h'] }),
      exam({ id: 'old', volgnummer: 304 }),
    ];
    const records = new Map<string, ScoreRecord | null>([
      ['1', { scores: { moved: { q1: 8 } } }],
      ['2', null],
    ]);
    const ids = (cols: ReturnType<typeof columnsOf>) => cols.map((c) => c.original.id);
    expect(ids(columnsOf(group, exams, [group], records))).toEqual(['own', 'moved', 'old']);
    // A jaarlaag overview: the tests of every class.
    const classes = [group, { ...group, id: 'h' }];
    expect(ids(columnsOf({ ...group, id: 'jaarlaag' }, exams, classes))).toHaveLength(4);
  });

  // User, 2026-12-10: 5wisb3 shows only the wiskunde B tests (and those without a vak),
  // also for a student who has wiskunde D grades too.
  it('a class shows only the tests of its vak and averages over them', () => {
    const wi = (id: string, nr: number, vakken: string[]) =>
      exam({ id, volgnummer: nr, subject: 'wi', jaarlaag: '5', vakken });
    const exams = [wi('b1', 501, ['1025']), wi('d1', 502, ['1027']), wi('x', 503, [])];
    const wisb: Group = {
      id: 'gb',
      name: '5wisb3',
      vak: '1025',
      subject: 'wi',
      jaarlaag: '5',
      student_ids: ['1'],
    };
    expect(columnsOf(wisb, exams).map((c) => c.original.id)).toEqual(['b1', 'x']);
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { b1: { q1: 8 }, d1: { q1: 2 }, x: { q1: 6 } } }],
    ]);
    // Without the core's numbers: the crate's year average over b1 and x, (8,2 + 6,4) / 2.
    const m = buildGroupModel({ group: wisb, students: [students[0]!], yearExams: exams, records });
    expect(m.rows[0]!.year?.shown).toBe(7.3);
  });
});

// M5 decisions 146, 148 and 150: the graphs are about the toetsen of the groep, with what a student
// brought along only when it fits the groep; the tables have all of it.
describe('the graphs of a group with a student who changed class', () => {
  const observatie = { id: 'o1', naam: 'Netjes', toetstypes: ['toets', 'po'] } as Observatie;
  const klas = { ...group, name: '3b', schoolsoort: ['Havo', 'Vwo'] };
  const havo = { groepen: ['havo'], schoolsoort: ['Havo'] };
  const parallel = { groepen: ['h'], schoolsoort: ['Havo', 'Vwo'] };
  const exams = [
    exam({ id: 'h1', title: 'Havo-toets', volgnummer: 301, ...havo, obs_ids: ['o1'] }),
    exam({ id: 'hPo', title: 'Havo-PO', volgnummer: 302, ...havo, kind: 'po' }),
    exam({ id: 'hv1', title: 'Eigen toets', volgnummer: 303, groepen: ['g'], obs_ids: ['o1'] }),
  ];
  const records = new Map<string, ScoreRecord | null>([
    [
      '1',
      {
        scores: { h1: { q1: 2 }, hv1: { q1: 8 } },
        overrides: { hPo: { cijfer: 7 } },
        observations: { h1: ['o1'] },
      },
    ],
    ['2', { scores: { hv1: { q1: 6 } } }],
  ]);
  const m = buildGroupModel({ group: klas, students, yearExams: exams, records });
  const titles = (html: string) =>
    ['Havo-toets', 'Havo-PO', 'Eigen toets'].filter((t) => html.includes(t));

  it('Cijferverdeling, Boxplot and RTTI-analyse show only the toetsen of the group', () => {
    const g = graphModel(m);
    expect(titles(verdelingHtml(g))).toEqual(['Eigen toets']);
    expect(titles(boxHtml(g, (s) => s.id))).toEqual(['Eigen toets']);
    // Nor in the note about PO's under the RTTI-verloop.
    expect(titles(rttiHtml(g, 800))).toEqual(['Eigen toets']);
    expect(rttiColumns(g).map((c) => c.pcts[0])).toEqual([70]);
    expect(g.rows.map((r) => r.cells.map((c) => c.grade))).toEqual([[8.2], [6.4]]);
  });

  it('a toets and a PO of the parallel class that a student made are in the graphs', () => {
    const more = [
      ...exams,
      exam({ id: 'par', title: 'Parallel', volgnummer: 304, ...parallel }),
      exam({ id: 'parPo', title: 'Parallel-PO', volgnummer: 305, ...parallel, kind: 'po' }),
      // Nobody here made this one.
      exam({ id: 'not', title: 'Ander', volgnummer: 306, ...parallel }),
    ];
    const recs = new Map(records);
    recs.set('2', {
      scores: { hv1: { q1: 6 }, par: { q1: 4 } },
      overrides: { parPo: { cijfer: 6 } },
    });
    const of = (g: Group) =>
      graphModel(
        buildGroupModel({ group: g, students, yearExams: more, records: recs }),
      ).columns.map((c) => c.original.id);
    expect(of(klas)).toEqual(['hv1', 'par', 'parPo']);
    // In a havo klas the havo ones fit too.
    expect(of({ ...klas, schoolsoort: ['Havo'] })).toEqual(['h1', 'hPo', 'hv1', 'par', 'parPo']);
    // A klas without a schoolsoort: nothing to go by, so every one that a student made.
    expect(of({ ...klas, schoolsoort: [] })).toEqual(['h1', 'hPo', 'hv1', 'par', 'parPo']);
  });

  it('Resultaten, Observaties and the year average keep the others', () => {
    expect(m.columns.map((c) => c.original.id)).toEqual(['h1', 'hPo', 'hv1']);
    expect(obsRows(m, [observatie])[0]!.total).toBe(1);
    expect(graphModel(m).rows.map((r) => r.year)).toEqual(m.rows.map((r) => r.year));
  });

  it('a wiskunde A class has no graph of a wiskunde B toets of a student', () => {
    const wisa: Group = { ...klas, vak: '1024' };
    const wi = [
      exam({ id: 'a1', volgnummer: 301, groepen: ['g'], vakken: ['1024'] }),
      exam({ id: 'b1', volgnummer: 301, groepen: ['b'], vakken: ['1025'] }),
      exam({ id: 'ab', volgnummer: 302, groepen: ['b'], vakken: ['1024', '1025'] }),
    ];
    const recs = new Map([['1', { scores: { a1: { q1: 5 }, b1: { q1: 5 }, ab: { q1: 5 } } }]]);
    const model = buildGroupModel({ group: wisa, students, yearExams: wi, records: recs });
    expect(model.columns.map((c) => c.original.id)).toEqual(['a1', 'ab']);
    expect(graphModel(model).columns.map((c) => c.original.id)).toEqual(['a1', 'ab']);
  });
});

// M3 decision 61: wiskunde A and C combined are one overview.
describe('the overview of a combination', () => {
  const wi = (id: string, nr: number, vakken: string[]) =>
    exam({ id, volgnummer: nr, subject: 'wi', jaarlaag: '5', vakken });
  const klas = (id: string, vak: string, ids: string[]): Group => ({
    ...{ id, name: id, vak, subject: 'wi', jaarlaag: '5', student_ids: ids },
  });
  const classes = [klas('a', '1024', ['1', '2']), klas('c', '1026', ['2', '3'])];
  const exams = [wi('ac', 501, ['1024', '1026']), wi('c', 502, ['1026']), wi('b', 503, ['1025'])];
  const scores = (all: Record<string, number>): ScoreRecord => ({
    scores: Object.fromEntries(Object.entries(all).map(([id, q1]) => [id, { q1 }])),
  });
  const model = buildGroupModel({
    group: { ...classes[0]!, id: 'key' },
    students: ['1', '2', '3'].map((id) => ({ id })),
    yearExams: exams,
    // 1 has an old wiskunde C grade; 2 is in both classes and counts in the first, wiskunde A.
    records: new Map([
      ['1', scores({ ac: 7, c: 2 })],
      ['2', scores({ ac: 6, c: 9 })],
      ['3', scores({ ac: 5, c: 8 })],
    ]),
    classes,
  });

  it('has the tests of both vakken; each student those of the vak of their class', () => {
    expect(model.columns.map((c) => c.original.id)).toEqual(['ac', 'c']);
    expect(model.rows.map((r) => r.cells.map((c) => c.grade))).toEqual([
      [7.3, null],
      [6.4, null],
      [5.5, 8.2],
    ]);
  });

  it('averages each student over the tests of that vak', () => {
    expect(model.rows.map((r) => r.year?.shown)).toEqual([7.3, 6.4, 6.9]);
  });
});

describe('cells', () => {
  it('holds the attempt that counts with its resit dot and the original grade', () => {
    const exams = [
      exam({ id: 'a', volgnummer: 301, obs_ids: ['o1'] }),
      exam({ id: 'a-h', volgnummer: 301, parent_id: 'a', description: 'HERKANSING', attempt: 2 }),
    ];
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { a: { q1: 3 }, 'a-h': { q1: 8 } }, observations: { 'a-h': ['o1'] } }],
      ['2', { scores: { a: { q1: 6 } } }],
    ]);
    const m = buildGroupModel({ group, students, yearExams: exams, records });
    const c = m.rows[0]!.cells[0]!;
    expect(c.grade).toBe(8.2);
    expect(c.resit?.title).toBe('Herkansing (poging 2)');
    expect(c.originalGrade).toBe(3.7);
    expect(c.obs).toEqual(['o1']);
    expect(m.rows[1]!.cells[0]!.resit).toBeNull();
    expect(m.showSe).toBe(false);
  });

  it('gives a student outside every projectgroep no PO grade', () => {
    const po = exam({
      id: 'p',
      volgnummer: 309,
      kind: 'po',
      questions: [],
      projectgroepen: [{ id: 'pg', naam: 'Valtoren', student_ids: ['1'] }],
    });
    const m = buildGroupModel({ group, students, yearExams: [po], records: new Map() });
    expect(m.rows[0]!.cells[0]!.projectgroep).toBe('Valtoren');
    expect(m.rows[0]!.cells[0]!.unplaced).toBe(false);
    expect(m.rows[1]!.cells[0]!.unplaced).toBe(true);
    expect(m.rows[1]!.cells[0]!.grade).toBeNull();
  });

  it('shows the SE column for an upper-school group or a PTA test', () => {
    const pta = exam({ id: 'a', volgnummer: 301, type: 'pta' });
    expect(buildGroupModel({ group, students, yearExams: [pta], records: new Map() }).showSe).toBe(
      true,
    );
    const upper = { ...group, jaarlaag: '4' };
    expect(
      buildGroupModel({ group: upper, students, yearExams: [], records: new Map() }).showSe,
    ).toBe(true);
    // M5 decision 176: on the vmbo from klas 3, not when havo is in it.
    const klas3 = (...soorten: string[][]) => {
      const classes = soorten.map((schoolsoort) => ({ ...group, jaarlaag: '3', schoolsoort }));
      const input = { group: classes[0]!, classes, students, yearExams: [], records: new Map() };
      return buildGroupModel(input).showSe;
    };
    expect([
      ...[klas3(['Vmbo-tl']), klas3(['Vmbo-tl'], ['Vmbo-gl'])],
      ...[klas3(['Havo']), klas3(['Vmbo-tl', 'Havo']), klas3(['Vmbo-tl'], ['Havo'])],
    ]).toEqual([true, true, false, false, false]);
    // Not written by the app: something else than a text in the list does not break the overview.
    expect(klas3(['Vmbo-tl', null as unknown as string])).toBe(true);
  });
});

describe('observaties (decision 34)', () => {
  const obs = (id: string, naam: string, toetstypes = ['toets']): Observatie => ({
    id,
    naam,
    toetstypes,
  });

  it('fits by toetstypes', () => {
    const [col] = columnsOf(group, [exam({ id: 'a', volgnummer: 301 })]);
    expect(obsFits(obs('o', 'x'), col!)).toBe(true);
    expect(obsFits(obs('o', 'x', ['po']), col!)).toBe(false);
  });

  it('counts students per column, alphabetically, empty where it does not fit', () => {
    const exams = [exam({ id: 'a', volgnummer: 301, obs_ids: ['o1', 'o2'] })];
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { a: { q1: 5 } }, observations: { a: ['o1', 'o2'] } }],
      ['2', { scores: { a: { q1: 5 } }, observations: { a: ['o1'] } }],
    ]);
    const m = buildGroupModel({ group, students, yearExams: exams, records });
    const rows = obsRows(m, [
      obs('o1', 'Rekenfout'),
      obs('o2', 'Eenheid'),
      obs('o3', 'PO', ['po']),
    ]);
    expect(rows.map((r) => r.obs.naam)).toEqual(['Eenheid', 'Rekenfout']);
    expect(rows.map((r) => r.counts)).toEqual([[1], [2]]);
    expect(rows[1]!.total).toBe(2);
  });

  it('tints by intensity, full at half the group', () => {
    expect(heatPct(0, 10)).toBe(0);
    expect(heatPct(5, 10)).toBe(84);
    expect(heatPct(9, 10)).toBe(84);
    expect(heatPct(1, 10)).toBeLessThan(heatPct(3, 10));
  });
});

describe('RTTI of an "alleen puntentotaal" test (decision 99)', () => {
  it('leaves the column out of the RTTI tab, with a note', () => {
    const exams = [
      exam({ id: 'a', volgnummer: 301 }),
      exam({
        id: 't',
        volgnummer: 302,
        title: 'Puntentoets',
        structureMode: 'total',
        questions: [
          { id: 'P', max_points: 10, rtti: '', kind: 'normal' },
          { id: 'B', max_points: 0, rtti: '', kind: 'bonus' },
          { id: 'D', max_points: 0, rtti: '', kind: 'diag' },
        ],
      }),
    ];
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { a: { q1: 5 }, t: { P: 7 } } }],
    ]);
    const m = buildGroupModel({ group, students, yearExams: exams, records });
    expect(m.columns.map((c) => c.total)).toEqual([false, true]);
    expect(rttiColumns(m).map((c) => c.col.original.id)).toEqual(['a']);
    expect(rttiHtml(m, 600)).toContain(
      '302 Puntentoets is een toets met alleen een puntentotaal en heeft geen RTTI-verdeling.',
    );
  });

  // Review 47 m2 (user, 2026-12-04): RTTI per counted attempt in a family that mixes both modes.
  const totalQs = [
    { id: 'P', max_points: 10, rtti: '' as const, kind: 'normal' as const },
    { id: 'B', max_points: 0, rtti: '' as const, kind: 'bonus' as const },
    { id: 'D', max_points: 0, rtti: '' as const, kind: 'diag' as const },
  ];
  const resit = { description: 'HERKANSING', attempt: 2 };

  it('leaves out a student whose counted attempt is a total resit, and says so', () => {
    const exams = [
      exam({ id: 'a', volgnummer: 301, title: 'Krachten' }),
      exam({
        id: 'a-h',
        volgnummer: 301,
        parent_id: 'a',
        ...resit,
        structureMode: 'total',
        questions: totalQs,
      }),
    ];
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { a: { q1: 2 }, 'a-h': { P: 9 } } }],
      ['2', { scores: { a: { q1: 8 } } }],
    ]);
    const m = buildGroupModel({ group, students, yearExams: exams, records });
    expect(m.rows.map((r) => r.cells[0]!.attempt?.id)).toEqual(['a-h', 'a']);
    const [col] = rttiColumns(m);
    expect(col?.skipped).toBe(1);
    expect(col?.pcts[0]).toBe(80); // R: only student 2's 8 of 10
    expect(rttiHtml(m, 600)).toContain(
      'Bij 301 Krachten telt 1 leerling met een toets met alleen een puntentotaal niet mee.',
    );
  });

  it('shows the RTTI of ordinary resits of a total original', () => {
    const exams = [
      exam({
        id: 't',
        volgnummer: 302,
        title: 'Puntentoets',
        structureMode: 'total',
        questions: totalQs,
      }),
      exam({ id: 't-h', volgnummer: 302, parent_id: 't', ...resit }),
    ];
    const records = new Map<string, ScoreRecord>([
      ['1', { scores: { t: { P: 2 }, 't-h': { q1: 9 } } }],
      ['2', { scores: { t: { P: 8 } } }],
    ]);
    const m = buildGroupModel({ group, students, yearExams: exams, records });
    const [col] = rttiColumns(m);
    expect(col?.col.original.id).toBe('t');
    expect(col?.pcts[0]).toBe(90);
    expect(col?.skipped).toBe(1);
    const html = rttiHtml(m, 600);
    expect(html).not.toContain('heeft geen RTTI-verdeling');
    expect(html).toContain('Bij 302 Puntentoets telt 1 leerling');
  });
});

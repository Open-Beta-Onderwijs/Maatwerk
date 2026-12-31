// SPDX-License-Identifier: AGPL-3.0-or-later

// The score lock as the core has it (`maatwerk-core/src/rights/tests.rs`, same cases). Most of
// these functions serve the mock backend's copy of the core's rule (e2e); `editableStudents` and
// `lockTitle` are the app's own (step 42 audit).

import { describe, expect, it } from 'vitest';
import {
  bestuurOf,
  changedExams,
  editableStudents,
  forbiddenMessage,
  lockTitle,
  ownStudentIds,
  rttiTemplateVak,
  scoreFile,
  teacherMayWrite,
  type ExamLike,
  type GroupLike,
  type ScoreWriteContext,
} from './rights';
import { groupFitsExam } from './vakken';

describe('rttiTemplateVak (as rights::rtti_template_vak, step 45)', () => {
  it('names the vak of an RTTI uitleg file', () => {
    expect(rttiTemplateVak('templates/rtti/1023_3.json')).toBe('1023');
    expect(rttiTemplateVak('Templates/RTTI/X-WISOB_1.JSON')).toBe('x-wisob');
    expect(rttiTemplateVak('templates/obit/1023_3.json')).toBe('1023');
    expect(rttiTemplateVak('Templates/Bloom/1023_3.json')).toBe('1023');
    expect(rttiTemplateVak('templates/geen/1023_3.json')).toBeNull();
    expect(rttiTemplateVak('templates/rtti/nat.json')).toBeNull();
    expect(rttiTemplateVak('templates/rtti/_3.json')).toBeNull();
    expect(rttiTemplateVak('templates/rtti/sub/nat_3.json')).toBeNull();
    expect(rttiTemplateVak('templates/other/nat_3.json')).toBeNull();
  });
});

const exams: Record<string, ExamLike> = {
  t1: { kind: 'toets', obs_ids: ['o1', 'o2'] },
  p1: {
    kind: 'po',
    projectgroepen: [
      { id: 'g1', student_ids: ['1', '3'] },
      { id: 'g2', student_ids: ['4'] },
    ],
  },
  p2: { kind: 'po', projectgroepen: [{ id: 'h1', student_ids: ['3', '4'] }] },
};

function ctx(records: Record<string, Record<string, unknown>> = {}): ScoreWriteContext {
  return {
    own: () => new Set(['1', '2']),
    exam: (id) => exams[id] ?? null,
    record: (id) => records[id] ?? null,
  };
}

describe('rights', () => {
  it('finds the own students of a vak and the bestuur', () => {
    const groups = [
      { id: 'g1', subject: 'nat', docenten: ['a'], student_ids: ['1', '2'] },
      { id: 'g2', subject: 'nat', docenten: ['b'], student_ids: ['3'] },
      { id: 'g3', subject: 'bio', docenten: ['a'], student_ids: ['4'] },
    ];
    expect([...ownStudentIds(groups, 'nat', 'a')]).toEqual(['1', '2']);
    // The score grid's lock (services/score-lock.ts): bestuur and admin change every row.
    expect([...editableStudents(groups, 'nat', 'a', false)!]).toEqual(['1', '2']);
    expect([...editableStudents(groups, 'nat', 'c', false)!]).toEqual([]);
    expect(editableStudents(groups, 'nat', 'c', true)).toBeNull();
    expect(bestuurOf({ secties: { nat: { voorzitter: 'v', secretaris: 's' } } }, 'nat')).toEqual([
      'v',
      's',
    ]);
    expect(bestuurOf({}, 'nat')).toEqual([]);
  });

  it('recognises score paths', () => {
    expect(scoreFile('2025-2026/scores/nat/900001.json')).toEqual(['2025-2026', 'nat', '900001']);
    expect(scoreFile('2025-2026/exams/t1.json')).toBeNull();
  });

  it('lists changes per exam, ignoring bookkeeping and key order', () => {
    expect([
      ...changedExams(
        { scores: { t1: { a: 1, b: 2 } } },
        { scores: { t1: { b: 2, a: 1 } }, _meta: {} },
      ),
    ]).toEqual([]);
    expect([...changedExams(null, { scores: { t1: {} }, extra: 1 })].sort()).toEqual(['*', 't1']);
  });

  it('lets a teacher change own students only', () => {
    const next = { scores: { t1: { q1: 3 } } };
    expect(teacherMayWrite('1', null, next, ctx())).toBe(true);
    expect(teacherMayWrite('3', null, next, ctx())).toBe(false);
    expect(teacherMayWrite('3', { a: 1 }, { a: 1 }, ctx())).toBe(true);
  });

  it('allows dropping observaties the exam no longer lists', () => {
    const old = { observations: { t1: ['o1', 'o9'] } };
    expect(teacherMayWrite('3', old, { observations: { t1: ['o1'] } }, ctx())).toBe(true);
    expect(teacherMayWrite('3', old, { observations: { t1: ['o9'] } }, ctx())).toBe(false);
  });

  it('grades a projectgroep with an own student, never foreign own lines', () => {
    const graded = { scores: { p1: { c1: 4 } }, po: { p1: { projectgroep: 'g1', ownLines: [] } } };
    expect(teacherMayWrite('3', null, graded, ctx())).toBe(true);
    expect(
      teacherMayWrite(
        '4',
        null,
        { scores: { p1: { c1: 4 } }, po: { p1: { projectgroep: 'g2' } } },
        ctx(),
      ),
    ).toBe(false);
    const lines = { po: { p1: { projectgroep: 'g1', ownLines: [{ label: 'x', value: 1 }] } } };
    expect(teacherMayWrite('3', { po: { p1: { projectgroep: 'g1' } } }, lines, ctx())).toBe(false);
  });

  it('allows a move that copies a staying member’s grading', () => {
    const records = {
      '3': {
        scores: { p2: { c1: 2 } },
        po: { p2: { projectgroep: 'h1', comment: 'ok', categoryObs: {} } },
      },
    };
    const old = { po: { p2: { projectgroep: 'old' } } };
    const moved = { scores: { p2: { c1: 2 } }, po: { p2: { projectgroep: 'h1', comment: 'ok' } } };
    expect(teacherMayWrite('4', old, moved, ctx(records))).toBe(true);
    const other = { scores: { p2: { c1: 5 } }, po: { p2: { projectgroep: 'h1', comment: 'ok' } } };
    expect(teacherMayWrite('4', old, other, ctx(records))).toBe(false);
    expect(teacherMayWrite('4', moved, other, ctx(records))).toBe(false);
  });

  it('does not let another teacher clear a grading without projectgroep (review m3)', () => {
    const old = { scores: { p1: { c1: 3 } } };
    expect(teacherMayWrite('4', old, { scores: {} }, ctx())).toBe(false);
  });

  // Review 1.0 m14: an id is a text, a number is no id, as the core's `ids.rs`.
  it('reads observatie, projectgroep, teacher and student ids only as text', () => {
    exams.t3 = { kind: 'toets', obs_ids: [7] as unknown as string[] };
    const old = { observations: { t3: ['7'] } };
    // The exam lists no observatie '7', so dropping it is allowed.
    expect(teacherMayWrite('3', old, { observations: { t3: [] } }, ctx())).toBe(true);

    const numeric = [
      { subject: 'nat', docenten: [5], student_ids: ['1'] },
      { subject: 'nat', docenten: ['5'], student_ids: [2, '3'] },
    ] as unknown as GroupLike[];
    expect([...ownStudentIds(numeric, 'nat', '5')]).toEqual(['3']);

    exams.p3 = {
      kind: 'po',
      projectgroepen: [{ id: 5 as unknown as string, student_ids: ['4', '6'] }],
    };
    const grading = { scores: { p3: { c1: 2 } }, po: { p3: { projectgroep: 5 } } };
    // The core sees no group id, so no move into the group.
    expect(teacherMayWrite('4', null, grading, ctx({ '6': grading }))).toBe(false);

    // A numeric member is no member: no own student in the projectgroep.
    exams.p4 = {
      kind: 'po',
      projectgroepen: [{ id: 'g', student_ids: [1, '3'] as unknown as string[] }],
    };
    const p4 = { scores: { p4: { c1: 2 } }, po: { p4: { projectgroep: 'g' } } };
    expect(teacherMayWrite('3', null, p4, ctx())).toBe(false);
  });

  // Review 1.0 n41: as the core's `same_json`.
  it('takes 7 and 7.0 as one number', () => {
    const rec = (text: string) => JSON.parse(text) as Record<string, unknown>;
    const changed = changedExams(
      rec('{"scores":{"t1":{"q1":7}},"x":[1]}'),
      rec('{"scores":{"t1":{"q1":7.0}},"x":[1.0]}'),
    );
    expect([...changed]).toEqual([]);
  });
});

describe('lockTitle', () => {
  const V = { name: 'Vera Vos', role: 'voorzitter' } as const;
  const S = { name: 'Sam Smit', role: 'secretaris' } as const;

  it('names the bestuur with the role they need to log in with (manual check 35-36)', () => {
    expect(lockTitle(['Ann Aap'], [V, S])).toBe(
      'Alleen-lezen: Ann Aap, Vera Vos (als Sectievoorzitter) of Sam Smit (als Sectiesecretaris) kan deze scores wijzigen.',
    );
  });

  it('gives a teacher of the group no role, even when that teacher is the voorzitter', () => {
    expect(lockTitle(['Vera Vos'], [V])).toBe('Alleen-lezen: Vera Vos kan deze scores wijzigen.');
  });

  it('joins both roles of one person', () => {
    expect(lockTitle([], [V, { name: 'Vera Vos', role: 'secretaris' }])).toBe(
      'Alleen-lezen: Vera Vos (als Sectievoorzitter of Sectiesecretaris) kan deze scores wijzigen.',
    );
  });

  it('falls back to the roles when nobody is named', () => {
    expect(lockTitle([], [])).toBe(
      'Alleen-lezen: alleen de sectievoorzitter of -secretaris kan deze scores wijzigen.',
    );
  });

  it('wiskunde: the lock and the roster follow the vakken of the exam (user 2026-12-09)', () => {
    // T1 teaches 4wisD1 and 4wisB1, T2 4wisB2; S1 is in 4wisD1 and 4wisB2 (core test, same case).
    const groups = [
      {
        id: '4wisD1',
        name: '4wisD1',
        vak: '1027',
        subject: 'wi',
        docenten: ['t1'],
        student_ids: ['s1'],
      },
      {
        id: '4wisB1',
        name: '4wisB1',
        vak: '1025',
        subject: 'wi',
        docenten: ['t1'],
        student_ids: ['s2'],
      },
      {
        id: '4wisB2',
        name: '4wisB2',
        vak: '1025',
        subject: 'wi',
        docenten: ['t2'],
        student_ids: ['s1', 's3'],
      },
      { id: '4awi', name: '4awi', subject: 'wi', docenten: ['t2'], student_ids: ['s4'] },
    ];
    const wiExams: Record<string, ExamLike> = {
      wb: { kind: 'toets', vakken: ['1025'] },
      wd: { kind: 'toets', vakken: ['1027'] },
      wold: { kind: 'toets' },
      pb: {
        kind: 'po',
        vakken: ['1025'],
        projectgroepen: [{ id: 'pg', student_ids: ['s1', 's3'] }],
      },
    };
    const wiCtx = (user: string): ScoreWriteContext => ({
      own: (exam) => ownStudentIds(groups, 'wi', user, exam),
      exam: (id) => wiExams[id] ?? null,
      record: () => null,
    });
    const score = (exam: string) => ({ scores: { [exam]: { q1: 3 } } });
    // "4awi" (vak unknown) fits every exam: lenient (review 53 M2).
    expect(groups.filter((g) => groupFitsExam(g, wiExams.wb)).map((g) => g.name)).toEqual([
      '4wisB1',
      '4wisB2',
      '4awi',
    ]);
    expect(groups.filter((g) => groupFitsExam(g, wiExams.wold))).toHaveLength(4);
    expect(teacherMayWrite('s1', null, score('wd'), wiCtx('t1'))).toBe(true);
    expect(teacherMayWrite('s1', null, score('wb'), wiCtx('t1'))).toBe(false);
    expect(teacherMayWrite('s1', null, score('wb'), wiCtx('t2'))).toBe(true);
    expect(teacherMayWrite('s2', null, score('wb'), wiCtx('t1'))).toBe(true);
    const graded = { scores: { pb: { c1: 4 } }, po: { pb: { projectgroep: 'pg' } } };
    expect(teacherMayWrite('s1', null, graded, wiCtx('t1'))).toBe(false);
    expect(teacherMayWrite('s1', null, graded, wiCtx('t2'))).toBe(true);
    expect(teacherMayWrite('s1', null, score('wold'), wiCtx('t1'))).toBe(true);
    expect(teacherMayWrite('s4', null, score('wold'), wiCtx('t2'))).toBe(true);
    expect(teacherMayWrite('s4', null, score('wb'), wiCtx('t2'))).toBe(true);
    expect(teacherMayWrite('s4', null, score('wd'), wiCtx('t2'))).toBe(true);
    expect(teacherMayWrite('s4', null, score('wb'), wiCtx('t1'))).toBe(false);
    expect(forbiddenMessage('s1', true)).toContain('je groepen voor deze toets.');
    expect(forbiddenMessage('s3')).toContain('niet in een van je groepen.');
    // The score grid's lock.
    expect([...editableStudents(groups, 'wi', 't1', false, wiExams.wb)!]).toEqual(['s2']);
    expect([...editableStudents(groups, 'wi', 't1', false, wiExams.wd)!]).toEqual(['s1']);
    // An exam that names its groups: only their teachers (M3 decision 47).
    wiExams.wb!.groepen = ['4wisB2'];
    expect(teacherMayWrite('s2', null, score('wb'), wiCtx('t1'))).toBe(false);
    expect(teacherMayWrite('s4', null, score('wb'), wiCtx('t2'))).toBe(false);
    expect(teacherMayWrite('s1', null, score('wb'), wiCtx('t2'))).toBe(true);
  });
});

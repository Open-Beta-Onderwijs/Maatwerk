// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { bestAttempt, resolveBestAttempts } from './attempts';
import { calcResults, examResults, poLineValid, poLinesSum, poWithLines } from './grades';
import { compareStudents } from './ids';
import {
  classesByStudent,
  copyGroups,
  forGrading,
  gradeFormula,
  groupName,
  groupsToSave,
  leftStudents,
  matchingClasses,
  matchingRubrics,
  memberCount,
  movedStudents,
  newGroupId,
  placeStudent,
  randomGroups,
  rubricFilterNote,
  rubricOption,
  setRubricLookup,
  unplaced,
  type Projectgroep,
} from './po';
import { newRubric, type Rubric } from './rubric';
import { seAverage, yearAverage } from './statistics';
import { assignOpdrachten, examObsIds } from './opdrachten';
import type { Exam, Observatie, Opdracht, ScoreRecord, Student } from './types';

const rubric = (fields: Partial<Rubric>): Rubric => newRubric('nat', fields);

describe('which rubrics and classes fit a PO (decision 22)', () => {
  const rubrics = [
    rubric({ id: 'r1', naam: 'Verslag', schoolsoort: ['Havo', 'Vwo'], jaarlagen: ['3', '4'] }),
    rubric({ id: 'r2', naam: 'Practicum', schoolsoort: ['Havo'], jaarlagen: ['3'] }),
    rubric({ id: 'r3', naam: 'Poster', schoolsoort: ['Vwo'], jaarlagen: ['5'] }),
    {
      ...rubric({ id: 'r4', naam: 'Biologie', schoolsoort: ['Havo'], jaarlagen: ['3'] }),
      subject: 'bio',
    },
  ];

  it('same vak, a shared schoolsoort and the jaarlaag; sorted by name', () => {
    const ids = (s: Parameters<typeof matchingRubrics>[1]) =>
      matchingRubrics(rubrics, s).map((r) => r.id);
    expect(ids({ subject: 'nat', schoolsoort: ['Havo'], jaarlaag: '3' })).toEqual(['r2', 'r1']);
    expect(ids({ subject: 'nat', schoolsoort: ['Vwo'], jaarlaag: 3 })).toEqual(['r1']);
    expect(ids({ subject: 'nat', schoolsoort: ['Gymnasium'], jaarlaag: '3' })).toEqual([]);
    expect(ids({ subject: 'nat', schoolsoort: ['Havo'], jaarlaag: null })).toEqual([]);
  });

  it('classes: vak, jaarlaag and a shared schoolsoort; students with their class names', () => {
    const classes = [
      {
        id: 'a',
        name: '3b nat',
        subject: 'nat',
        jaarlaag: 3,
        schoolsoort: ['Havo'],
        student_ids: ['1', '2'],
      },
      {
        id: 'b',
        name: '3a nat',
        subject: 'nat',
        jaarlaag: '3',
        schoolsoort: ['Vwo'],
        student_ids: ['2', '3'],
      },
      {
        id: 'c',
        name: '4a nat',
        subject: 'nat',
        jaarlaag: '4',
        schoolsoort: ['Havo'],
        student_ids: ['4'],
      },
      {
        id: 'd',
        name: '3 bio',
        subject: 'bio',
        jaarlaag: '3',
        schoolsoort: ['Havo'],
        student_ids: ['5'],
      },
    ];
    const m = matchingClasses(classes, {
      subject: 'nat',
      schoolsoort: ['Havo', 'Vwo'],
      jaarlaag: '3',
    });
    expect(m.map((c) => c.id)).toEqual(['b', 'a']);
    // The PO names its groups (M3 decision 47).
    expect(matchingClasses(classes, { subject: 'nat', groepen: ['a'] }).map((c) => c.id)).toEqual([
      'a',
    ]);
    expect([...classesByStudent(m)]).toEqual([
      ['2', ['3a nat', '3b nat']],
      ['3', ['3a nat']],
      ['1', ['3b nat']],
    ]);
  });

  it('texts of the PO dialog and card (spec 4.13)', () => {
    const t = { categories: 4, normal: 17, bonus: 4, diagnostic: 3 };
    expect(rubricOption(rubric({ naam: 'Verslag' }), t)).toBe('Verslag (17 + 4 bonus)');
    expect(rubricOption(rubric({ naam: 'P' }), { ...t, bonus: 0 })).toBe('P (17)');
    expect(gradeFormula(17)).toBe(
      'Cijfer = 10 × punten ÷ 17, minimaal 1,0 en hoogstens 10,0. Bonuspunten tellen mee in de punten, niet in het maximum.',
    );
    expect(rubricFilterNote({ schoolsoort: ['Gymnasium'], jaarlaag: '5' }, 'Natuurkunde')).toBe(
      'Alleen rubrics voor Gymnasium · Natuurkunde · jaarlaag 5',
    );
    expect(memberCount(1)).toBe('1 ll');
    expect(memberCount(2)).toBe('2 lln');
    expect(groupName({ id: 'g', naam: '  ', student_ids: [] }, 2)).toBe('Projectgroep 3');
    expect(groupName({ id: 'g', naam: 'Valtoren', student_ids: [] }, 0)).toBe('Valtoren');
  });
});

describe('projectgroepen (decisions 18, 19)', () => {
  const groups: Projectgroep[] = [
    { id: 'g1', naam: 'A', student_ids: ['1', '2'] },
    { id: 'g2', student_ids: ['3'] },
    { id: 'g3', naam: ' ', student_ids: [] },
  ];

  it('students sort by achternaam, then voornaam; the tussenvoegsel does not count', () => {
    const s = (id: string, voornaam: string, tussenvoegsel: string, achternaam: string) => ({
      id,
      voornaam,
      tussenvoegsel,
      achternaam,
    });
    const list = [
      s('1', 'Sem', 'van den', 'Dekker'),
      s('2', 'Mila', 'de', 'Meijer'),
      s('3', 'Bram', '', 'Bakker'),
      s('4', 'Anna', '', 'Meijer'),
      s('5', 'Éva', '', 'Ölsen'),
    ];
    expect([...list].sort(compareStudents).map((x) => x.id)).toEqual(['3', '1', '4', '2', '5']);
    expect([undefined, list[0]].sort(compareStudents)[0]).toBe(list[0]);
  });

  it('unplaced keeps the order of the students', () => {
    expect(unplaced(['5', '3', '4', '1'], groups)).toEqual(['5', '4']);
  });

  it('a student moves to one group, or out of all', () => {
    const moved = placeStudent(groups, '2', 'g2');
    expect(moved.map((g) => g.student_ids)).toEqual([['1'], ['3', '2'], []]);
    expect(placeStudent(moved, '3', null).map((g) => g.student_ids)).toEqual([['1'], ['2'], []]);
  });

  it('random groups are at most the size and as even as possible', () => {
    const ten = Array.from({ length: 10 }, (_, i) => String(i));
    let x = 0.37;
    const rng = () => (x = (x * 9301 + 0.49297) % 1);
    const out = randomGroups(ten, 3, rng);
    expect(out.map((g) => g.length)).toEqual([3, 3, 2, 2]);
    expect(out.flat().sort()).toEqual(ten.sort());
    expect(randomGroups(['a'], 0).map((g) => g.length)).toEqual([1]);
    expect(randomGroups([], 3)).toEqual([]);
  });

  it('saving drops empty groups and blank names', () => {
    expect(groupsToSave(groups)).toEqual([
      { id: 'g1', naam: 'A', student_ids: ['1', '2'] },
      { id: 'g2', student_ids: ['3'] },
    ]);
  });

  it('a herkansing copies the groups with new ids', () => {
    const copy = copyGroups(groups);
    expect(copy.map((g) => g.student_ids)).toEqual(groups.map((g) => g.student_ids));
    expect(copy.every((g, i) => g.id !== groups[i]?.id)).toBe(true);
    copy[0]?.student_ids.push('9');
    expect(groups[0]?.student_ids).toEqual(['1', '2']);
  });

  it('students in no group after the change have left (review 22 M2)', () => {
    const after: Projectgroep[] = [{ id: 'g2', student_ids: ['3', '1', '9'] }];
    expect(leftStudents(groups, after)).toEqual(['2']);
    expect(leftStudents(groups, groups)).toEqual([]);
  });

  it('only students who change group count as moved', () => {
    const after: Projectgroep[] = [
      { id: 'g1', student_ids: ['1'] },
      { id: 'g2', student_ids: ['3', '2'] },
      { id: 'g4', student_ids: ['7'] },
    ];
    expect(movedStudents(groups, after)).toEqual(['2']);
  });
});

describe('a PO is graded with its rubric (step 22, decision 16)', () => {
  const r = {
    ...rubric({ id: 'rx' }),
    categories: [
      { id: 'c1', naam: 'A', max: 8, soort: 'normaal' as const, obs_ids: [], niveaus: [] },
      { id: 'c2', naam: 'B', max: 2, soort: 'normaal' as const, obs_ids: [], niveaus: [] },
      { id: 'c3', naam: 'X', max: 4, soort: 'bonus' as const, obs_ids: [], niveaus: [] },
    ],
  };
  const po: Exam = {
    id: 'p',
    kind: 'po',
    subject: 'nat',
    rubric_id: 'rx',
    weging: 1,
    questions: [],
  };
  const rec = { scores: { p: { c1: 6, c3: 1 } } };

  it('attaches the rubric for the rules only', () => {
    setRubricLookup((id) => (id === 'rx' ? r : undefined));
    expect((forGrading(po) as { rubric?: unknown }).rubric).toBe(r);
    expect('rubric' in po).toBe(false);
    const toets: Exam = { id: 't', questions: [] };
    expect(forGrading(toets)).toBe(toets);
  });

  it('grade 10 × 7 ÷ 10 = 7,0; it counts in the year average', () => {
    setRubricLookup((id) => (id === 'rx' ? r : undefined));
    const res = examResults(rec, po)!;
    expect([res.scored, res.normalMax, res.bonusMax, res.grade]).toEqual([7, 10, 4, 7]);
    expect(res.R).toBe('NVT');
    expect(yearAverage([po], rec)).toBe(7);
  });

  it('the best attempt of a PO family is graded with the rubric (review 22 M1)', () => {
    setRubricLookup((id) => (id === 'rx' ? r : undefined));
    const resit: Exam = { ...po, id: 'p2', parent_id: 'p', attempt: 2 };
    const rec2 = { scores: { p: { c1: 4 }, p2: { c1: 8, c3: 2 } } };
    const best = bestAttempt(rec2, [po, resit])!;
    expect([best.examId, best.grade]).toEqual(['p2', 10]);
    expect(best.questionScores).toEqual({ c1: 8, c3: 2 });
    const history = [po, resit].map((exam) => ({
      exam,
      questionScores: rec2.scores[exam.id as 'p' | 'p2'],
    }));
    expect(resolveBestAttempts(history).map((h) => h.exam.id)).toEqual(['p2']);
  });

  it('without its rubric no grade', () => {
    setRubricLookup(() => undefined);
    // Without categories none of its scores are read: no results at all.
    expect(examResults(rec, po)).toBeNull();
    expect(yearAverage([po], rec)).toBeNull();
  });

  it('opdrachten follow the general and category observaties of a PO (step 23)', () => {
    const withObs = {
      ...r,
      obs_ids: ['g1'],
      categories: r.categories.map((c, i) => (i === 0 ? { ...c, obs_ids: ['c1o', 'g1'] } : c)),
    };
    setRubricLookup((id) => (id === 'rx' ? withObs : undefined));
    expect(examObsIds(po)).toEqual(['g1', 'c1o']);
    const recs: Record<string, ScoreRecord> = {
      '1': { scores: { p: { c1: 6 } }, po: { p: { categoryObs: { c1: ['c1o'] } } } },
      '2': { scores: { p: { c1: 6 } }, observations: { p: ['g1'] } },
    };
    const out = assignOpdrachten({
      exam: po,
      students: [{ id: '1' }, { id: '2' }] as Student[],
      recordOf: (id) => recs[String(id)],
      observaties: [
        { id: 'g1', naam: 'Algemeen', icon: 'a' },
        { id: 'c1o', naam: 'Categorie', icon: 'c' },
      ] as Observatie[],
      opdrachten: [{ id: 'op1' }, { id: 'op2' }] as Opdracht[],
      groups: [],
      coupling: { g1: ['op2'], c1o: ['op1'] },
    });
    expect(out.obsStudents).toEqual({ g1: ['2'], c1o: ['1'] });
    expect(out.students.map((s) => [s.student.id, s.items.map((i) => i.opdracht.id)])).toEqual([
      ['1', ['op1']],
      ['2', ['op2']],
    ]);
  });

  it('bonus/malus lines count everywhere (step 23, decision 28)', () => {
    setRubricLookup((id) => (id === 'rx' ? r : undefined));
    const withLines = {
      ...rec,
      po: {
        p: {
          projectgroep: 'g1',
          groupLines: [{ label: 'Te laat', value: -0.5 }],
          ownLines: [{ label: 'Extra', value: 0.2 }],
        },
      },
    };
    const res = examResults(withLines, po)!;
    expect([res.rubricGrade, res.grade]).toEqual([7, 6.7]);
    expect(calcResults(po, rec.scores.p, null, withLines.po.p).grade).toBe(6.7);
    expect(yearAverage([po], withLines)).toBe(6.7);
    expect(bestAttempt(withLines, [po])?.grade).toBe(6.7);
    const pta: Exam = { ...po, type: 'pta', academic_year: '2026-2027' };
    const history = [{ exam: pta, questionScores: rec.scores.p, po: withLines.po.p }];
    expect(seAverage(history, [pta])).toBe(6.7);
    expect([poLineValid(0.5), poLineValid(0.25), poLineValid('x'), poLineValid(0)]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(
      poLinesSum([
        { label: '', value: 0.1 },
        { label: '', value: 0.2 },
      ]),
    ).toBe(0.3);
    expect(poWithLines(9.8, 0.5)).toBe(10);
  });
});

describe('review 1.0 n38: a projectgroep id carries a random part', () => {
  it('is an opaque id', () => {
    expect(newGroupId()).toMatch(/^pg-[a-z0-9]+-[a-z0-9]{6}$/);
  });
});

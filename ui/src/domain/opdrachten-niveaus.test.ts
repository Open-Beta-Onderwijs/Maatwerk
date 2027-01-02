// SPDX-License-Identifier: AGPL-3.0-or-later

// "Cijfer onder …" on a toets with two marks (M6.5 c; M6 decisions 57, 88 and 102).

import { describe, expect, it } from 'vitest';
import { assignOpdrachten, cijferCardReason, opdrachtCijferCards } from './opdrachten';
import type { CijferCard, Exam, Group, Opdracht, ScoreRecord, Student } from './types';

const OPS = [{ id: 'op1' }, { id: 'op2' }] as Opdracht[];
const cesuur = (percentage: number) => ({ percentage, cijfer: 5.5 });
const TWEE = { methode: 'cesuur', apart: { havo: cesuur(50), vwo: cesuur(60) } };
const toets = (norm?: unknown, opdrachtenCijfer: Partial<CijferCard>[] = []): Exam =>
  ({
    ...{ id: 'e', subject: 'wi', vakken: ['1024'], jaarlaag: '2', n_term: 1 },
    questions: [{ id: 'q1', max_points: 40, rtti: 'R' }],
    opdrachtenCijfer,
    ...(norm ? { norm } : {}),
  }) as unknown as Exam;
const regels = (exam: Exam) =>
  opdrachtCijferCards(exam, OPS).map((c) => `${c.id} ${c.voor ?? '-'} ${c.onder}`);

describe('the rules by the marks of the toets', () => {
  const oud = { id: 'c1', onder: 5.5, opdrachten: ['op1', 'gone'] };

  it('an old rule on a toets with two marks is one for each, with the same opdrachten', () => {
    const exam = toets(TWEE, [oud]);
    expect(regels(exam)).toEqual(['c1 havo 5.5', 'c1-vwo vwo 5.5']);
    expect(opdrachtCijferCards(exam, OPS).map((c) => c.opdrachten)).toEqual([['op1'], ['op1']]);
    // What was split and saved stays as it is.
    expect(regels({ ...exam, opdrachtenCijfer: opdrachtCijferCards(exam, OPS) })).toEqual(
      regels(exam),
    );
  });

  it('a rule for a level that the toets no longer has is one for each mark, once (review M6.5 m2)', () => {
    const vmbo = { methode: 'cesuur', apart: { vmbo: cesuur(50), havo: cesuur(60) } };
    expect(regels(toets(vmbo, [{ ...oud, voor: 'vwo' }]))).toEqual([
      'c1 vmbo 5.5',
      'c1-havo havo 5.5',
    ]);
    // From havo and vwo: the havo rule is there already.
    const twee = [
      { ...oud, voor: 'havo' as const },
      { ...oud, id: 'c2', voor: 'vwo' as const },
    ];
    expect(regels(toets(vmbo, twee))).toEqual(['c1 havo 5.5', 'c2 vmbo 5.5']);
    // Two rules that the teacher made for one level stay, also when they say the same.
    expect(regels(toets(TWEE, [twee[0]!, { ...twee[0]!, id: 'c3' }]))).toEqual([
      'c1 havo 5.5',
      'c3 havo 5.5',
    ]);
  });

  it('back to one mark: no level, and two rules that say the same are one', () => {
    const twee = [
      { ...oud, voor: 'havo' as const },
      { ...oud, id: 'c2', voor: 'vwo' as const },
      { ...oud, id: 'c3', voor: 'vwo' as const, onder: 4 },
    ];
    expect(regels(toets(undefined, twee))).toEqual(['c1 - 5.5', 'c3 - 4']);
    // Rules without a level stay as they are, also when they say the same.
    expect(regels(toets(undefined, [oud, { ...oud, id: 'c2' }]))).toEqual(['c1 - 5.5', 'c2 - 5.5']);
  });

  it('a damaged norm leaves the rules alone', () => {
    const kapot = { methode: 'cesuur', apart: { havo: {} } };
    expect(regels(toets(kapot, [oud, { ...oud, id: 'c2', voor: 'vwo' }]))).toEqual([
      'c1 - 5.5',
      'c2 vwo 5.5',
    ]);
  });

  it('the reason names the level', () => {
    expect(cijferCardReason({ onder: 5.5, voor: 'vwo' }).naam).toBe('Cijfer vwo onder 5,5');
    expect(cijferCardReason({ onder: 5.5 }).naam).toBe('Cijfer onder 5,5');
  });
});

describe('who is below it', () => {
  // 20 of 40 punten: havo 5,5 and vwo 4,8; 16: havo 4,6 and vwo 4,0; 30: both above.
  const scores: Record<string, number> = { hv20: 20, hv16: 16, hv30: 30, v20: 20, h16: 16 };
  const klas = (id: string, schoolsoort: string[]) =>
    ({
      ...{ id, name: id, subject: 'wi', vak: '1024', jaarlaag: '2', schoolsoort },
      student_ids: Object.keys(scores).filter((s) => s.replace(/\d+/, '') === id),
    }) as unknown as Group;
  const wie = (exam: Exam, cards: CijferCard[]) =>
    assignOpdrachten({
      exam,
      students: Object.keys(scores).map((id) => ({ id, achternaam: id })) as unknown as Student[],
      recordOf: (id) => ({ scores: { e: { q1: scores[id]! } } }) as ScoreRecord,
      observaties: [],
      opdrachten: OPS,
      groups: [klas('hv', ['Havo', 'Vwo']), klas('v', ['Vwo']), klas('h', ['Havo'])],
      coupling: {},
      cijferCards: cards,
    });

  it('the mark of the rule counts, for who gets that mark (review M6.4 m2)', () => {
    const exam = toets(TWEE, [{ id: 'c1', onder: 5.5, opdrachten: ['op1'] }]);
    const uit = wie(exam, opdrachtCijferCards(exam, OPS));
    expect(uit.cijferStudents).toEqual({
      c1: ['hv16', 'h16'],
      'c1-vwo': ['hv20', 'hv16', 'v20'],
    });
    // Below both: the opdracht once, with both reasons.
    const beide = uit.students.find((s) => s.student.id === 'hv16')!;
    expect(beide.items.map((i) => i.obs.map((o) => o.naam))).toEqual([
      ['Cijfer havo onder 5,5', 'Cijfer vwo onder 5,5'],
    ]);
  });

  it('an overwritten mark counts for its own level', () => {
    const exam = toets(TWEE, [{ id: 'c1', onder: 5.5, opdrachten: ['op1'] }]);
    const uit = assignOpdrachten({
      ...{
        exam,
        observaties: [],
        opdrachten: OPS,
        coupling: {},
        groups: [klas('hv', ['Havo', 'Vwo'])],
      },
      students: [{ id: 'hv16' }] as Student[],
      recordOf: () =>
        ({
          scores: { e: { q1: 16 } },
          overrides: { e: { apart: { vwo: { cijfer: 6 } } } },
        }) as ScoreRecord,
      cijferCards: opdrachtCijferCards(exam, OPS),
    });
    expect(uit.cijferStudents).toEqual({ c1: ['hv16'], 'c1-vwo': [] });
  });

  it('with one mark nothing changes', () => {
    const exam = toets({ methode: 'cesuur', ...cesuur(50) });
    const uit = wie(exam, [{ id: 'c1', onder: 5.5, opdrachten: ['op1'] }]);
    expect(uit.cijferStudents).toEqual({ c1: ['hv16', 'h16'] });
  });
});

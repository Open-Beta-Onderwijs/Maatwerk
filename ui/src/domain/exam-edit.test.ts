// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { editedExam, type EditedExamOptions, type ExamForm } from './exam-edit';
import type { Exam } from './types';

const exam = (more: object = {}) =>
  ({
    id: 't1',
    title: 'Toets',
    jaarlaag: '4',
    type: 'pta',
    weging: 2,
    extra: [1],
    ...more,
  }) as unknown as Exam;

/** What the window shows for that exam. */
const form = (more: Partial<ExamForm> = {}): ExamForm => ({
  title: 'Toets',
  n_term: 1,
  norm: undefined,
  taxonomie: undefined,
  soort: { diagnostic: false, type: 'pta', weging: 2 },
  weging_se: 2,
  periode: null,
  obs: [],
  groepen: ['g1'],
  questions: [],
  ...more,
});

const save = (e: Exam, now: Partial<ExamForm>, o: Partial<EditedExamOptions> = {}, was = form()) =>
  editedExam(
    e,
    was,
    { ...was, ...now },
    { nieuw: false, family: false, offered: [], scope: () => ({ volgnummer: 7 }), ...o },
  );

describe('editedExam', () => {
  it('without a change is the exam as it was', () => {
    expect(save(exam(), {})).toEqual(exam());
  });

  it('writes one changed field and leaves the others missing', () => {
    expect(save(exam(), { n_term: 1.2 })).toEqual(exam({ n_term: 1.2 }));
    expect(save(exam(), { periode: '3' })).toEqual(exam({ periode: '3' }));
  });

  it('another Weging writes the Weging SE that was shown', () => {
    const soort = { diagnostic: false, type: 'pta', weging: 3 } as const;
    expect(save(exam(), { soort })).toEqual(exam({ diagnostic: false, weging: 3, weging_se: 2 }));
  });

  it('diagnostic to PTA writes the Weging SE that was shown', () => {
    const was = form({ soort: { diagnostic: true, type: 'regular', weging: 0 }, weging_se: 0 });
    const soort = { diagnostic: false, type: 'pta', weging: 1 } as const;
    expect(save(exam({ weging: 0 }), { soort }, {}, was)).toMatchObject({
      weging: 1,
      weging_se: 0,
    });
  });

  it('renumbers only for another vak or groep', () => {
    expect(save(exam(), { groepen: ['g1', 'g2'] }).volgnummer).toBe(7);
    expect(save(exam(), { title: 'Anders' })).not.toHaveProperty('volgnummer');
  });

  it('a family keeps its shared fields', () => {
    const now = { title: 'Anders', weging_se: 9, periode: '2', groepen: [] };
    expect(save(exam(), now, { family: true })).toEqual(exam({ title: 'Anders' }));
  });

  it('keeps an observatie that is not on offer, and the order', () => {
    const e = exam({ obs_ids: ['weg', 'a', 'b'] });
    const was = form({ obs: ['a', 'b'] });
    expect(save(e, { obs: ['b', 'c'] }, { offered: ['a', 'b', 'c'] }, was).obs_ids).toEqual([
      'weg',
      'b',
      'c',
    ]);
  });

  it('a new attempt has every field, with the observaties of its original', () => {
    const e = exam({ obs_ids: ['a'] });
    expect(save(e, {}, { nieuw: true, family: true, offered: null })).toEqual({
      ...e,
      n_term: 1,
      questions: [],
    });
  });
});

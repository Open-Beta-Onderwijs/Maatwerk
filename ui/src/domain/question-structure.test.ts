// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  addOpgave,
  addQuestion,
  blankQuestions,
  examQuestionLabels,
  freshQuestion,
  MAX_OPGAVEN,
  mergeWithPrevious,
  type NumberedQuestion,
  numbered,
  opgavenOf,
  questionLabel,
  questionLabels,
  removeQuestion,
  splitFrom,
  withOpgaven,
} from './question-structure';

/** Questions q1, q2, … in the opgaven `sizes`, numbered through. */
function exam(sizes: number[], mode: string): NumberedQuestion[] {
  let qs: NumberedQuestion[] = [];
  let n = 0;
  sizes.forEach((size, o) => {
    for (let i = 0; i < size; i++) {
      const q = freshQuestion(`q${++n}`, qs[qs.length - 1]);
      qs = i === 0 && o > 0 ? addOpgave(qs, q, mode) : addQuestion(qs, qs.length - 1, q, mode);
    }
  });
  return qs;
}

describe('question structure', () => {
  it('gets the opgaven back after 1 2 3, without the ones that went and with new questions', () => {
    const before = exam([2, 1, 2], 'roman');
    let seq = numbered(before, 'seq');
    seq = addQuestion(seq, 2, freshQuestion('q6', undefined), 'seq');
    seq = removeQuestion(seq, 0, 'seq');
    const back = numbered(withOpgaven(seq, before), 'alpha');
    expect(back.map((q) => q.id)).toEqual(['q2', 'q3', 'q6', 'q4', 'q5']);
    expect(questionLabels(back, 'alpha')).toEqual(['1', '2a', '2b', '3a', '3b']);
    // The first ones are new: they join the first opgave that is left.
    const nieuw = numbered(
      withOpgaven([freshQuestion('q9', undefined), ...before], before),
      'roman',
    );
    expect(questionLabels(nieuw, 'roman')).toEqual(['I1', 'I2', 'I3', 'II4', 'III5', 'III6']);
  });

  it('numbers in each mode from the same opgaven', () => {
    const labels = (mode: string) => exam([2, 1], mode).map((q) => questionLabel(q, mode));
    expect(labels('roman')).toEqual(['I1', 'I2', 'II3']);
    expect(labels('alpha2')).toEqual(['A1', 'A2', 'B3']);
    expect(labels('alpha')).toEqual(['1a', '1b', '2a']);
    const seq = numbered(blankQuestions(3), 'seq');
    expect(seq.map((q) => questionLabel(q, 'seq'))).toEqual(['1', '2', '3']);
  });

  it('shows a lone vraag in an alpha opgave without its letter (user, 2026-12-10)', () => {
    const sizes = [3, 1, 1, 2, 1, 2];
    const qs = exam(sizes, 'alpha');
    expect(qs.map((q) => questionLabel(q, 'alpha')).join(' ')).toBe(
      '1a 1b 1c 2a 3a 4a 4b 5a 6a 6b',
    );
    expect(questionLabels(qs, 'alpha').join(' ')).toBe('1a 1b 1c 2 3 4a 4b 5 6a 6b');
    // Display only: the saved number keeps its letter.
    expect(qs[3]!.number).toBe('a');
    // Other modes number straight through and do not change.
    expect(questionLabels(exam(sizes, 'roman'), 'roman').slice(2, 5)).toEqual([
      'I3',
      'II4',
      'III5',
    ]);
  });

  it('labels an exam by its structure mode', () => {
    const qs = exam([2, 1], 'alpha');
    const labels = examQuestionLabels({ questions: qs, structureMode: 'alpha' });
    expect([...labels.values()]).toEqual(['1a', '1b', '2']);
    expect(examQuestionLabels({ questions: qs, structureMode: 'total' }).get('q1')).toBe('q1');
  });
});

describe('opgaven (M5 decision 59)', () => {
  const MODES = ['roman', 'alpha', 'alpha2'] as const;
  const SECTIONS = {
    roman: ['I', 'II', 'III', 'IV'],
    alpha: ['1', '2', '3', '4'],
    alpha2: ['A', 'B', 'C', 'D'],
  };

  const labels = (qs: NumberedQuestion[], mode: string) => questionLabels(qs, mode).join(' ');
  const ids = (qs: NumberedQuestion[]) => qs.map((q) => q.id).join(' ');

  it('groups the questions by opgave, with their labels', () => {
    expect(opgavenOf(exam([3, 2], 'roman'), 'roman')).toEqual([
      { label: 'I', start: 0, end: 3 },
      { label: 'II', start: 3, end: 5 },
    ]);
    expect(opgavenOf(exam([1, 1], 'alpha'), 'alpha').map((o) => o.label)).toEqual(['1', '2']);
    expect(opgavenOf([], 'roman')).toEqual([]);
  });

  it('1 2 3 is one block without a label', () => {
    expect(opgavenOf(exam([3], 'seq'), 'seq')).toEqual([{ label: '', start: 0, end: 3 }]);
  });

  it.each(MODES)('%s: a split starts an opgave there and moves the rest up', (mode) => {
    const qs = splitFrom(exam([4, 2], mode), 2, mode);
    expect(qs.map((q) => q.section)).toEqual([0, 0, 1, 1, 2, 2].map((i) => SECTIONS[mode][i]));
    expect(ids(qs)).toBe('q1 q2 q3 q4 q5 q6');
  });

  it('a split at the first question of an opgave changes nothing', () => {
    const qs = exam([2, 2], 'roman');
    expect(splitFrom(qs, 0, 'roman')).toEqual(qs);
    expect(splitFrom(qs, 2, 'roman')).toEqual(qs);
  });

  it.each(MODES)('%s: merging joins the previous opgave and moves the rest down', (mode) => {
    const qs = mergeWithPrevious(exam([2, 1, 2], mode), 2, mode);
    expect(qs.map((q) => q.section)).toEqual([0, 0, 0, 1, 1].map((i) => SECTIONS[mode][i]));
    expect(ids(qs)).toBe('q1 q2 q3 q4 q5');
    // The first has none before it.
    expect(mergeWithPrevious(qs, 0, mode)).toEqual(qs);
  });

  it('split and merge undo each other, with every other field', () => {
    const qs = exam([3, 2], 'alpha').map((q, i) => ({ ...q, max_points: i, eigen: `x${i}` }));
    expect(mergeWithPrevious(splitFrom(qs, 1, 'alpha'), 1, 'alpha')).toEqual(qs);
  });

  it('a question is added to its own opgave, and what follows is renumbered', () => {
    const before = exam([2, 2], 'roman');
    const qs = addQuestion(before, 1, freshQuestion('q9', before[1]), 'roman');
    expect(labels(qs, 'roman')).toBe('I1 I2 I3 II4 II5');
    expect(ids(qs)).toBe('q1 q2 q9 q3 q4');
    const abc = exam([2, 2], 'alpha');
    expect(labels(addQuestion(abc, 1, freshQuestion('q9', abc[1]), 'alpha'), 'alpha')).toBe(
      '1a 1b 1c 2a 2b',
    );
    const seq = exam([2], 'seq');
    expect(labels(addQuestion(seq, 1, freshQuestion('q9', seq[1]), 'seq'), 'seq')).toBe('1 2 3');
  });

  it('removing the only question of an opgave removes the opgave', () => {
    const qs = removeQuestion(exam([2, 1, 2], 'roman'), 2, 'roman');
    expect(labels(qs, 'roman')).toBe('I1 I2 II3 II4');
    expect(ids(qs)).toBe('q1 q2 q4 q5');
    expect(labels(removeQuestion(exam([1, 2], 'alpha'), 0, 'alpha'), 'alpha')).toBe('1a 1b');
  });

  it('the last question stays', () => {
    const qs = exam([1], 'roman');
    expect(removeQuestion(qs, 0, 'roman')).toEqual(qs);
  });

  it('at most 20 opgaven: I-XX, 1-20, A-T (M5 decision 73)', () => {
    expect(MAX_OPGAVEN).toBe(20);
    for (const [mode, last] of [
      ['roman', 'XX'],
      ['alpha', '20'],
      ['alpha2', 'T'],
    ] as const) {
      const qs = exam(Array<number>(20).fill(2), mode);
      const all = opgavenOf(qs, mode).map((o) => o.label);
      expect(new Set(all).size).toBe(20);
      expect(all[19]).toBe(last);
      expect(addOpgave(qs, freshQuestion('q99', qs[39]), mode)).toEqual(qs);
      expect(splitFrom(qs, 1, mode)).toEqual(qs);
    }
  });

  it('an exam that skips an opgave shows as stored; only an action renumbers it', () => {
    const stored = ['I', 'I', 'III', 'III', 'V'].map((section, i) => ({
      ...freshQuestion(`q${i + 1}`, undefined),
      section,
      number: i + 1,
    }));
    const before = structuredClone(stored);
    expect(opgavenOf(stored, 'roman').map((o) => o.label)).toEqual(['I', 'III', 'V']);
    expect(labels(addQuestion(stored, 4, freshQuestion('q6', stored[4]), 'roman'), 'roman')).toBe(
      'I1 I2 II3 II4 III5 III6',
    );
    expect(stored).toEqual(before);
  });

  it('one that goes back to an earlier opgave keeps its blocks apart, also when renumbered', () => {
    const stored = ['I', 'II', 'I'].map((section, i) => ({
      ...freshQuestion(`q${i + 1}`, undefined),
      section,
      number: i + 1,
    }));
    expect(opgavenOf(stored, 'roman').map((o) => [o.label, o.start])).toEqual([
      ['I', 0],
      ['II', 1],
      ['I', 2],
    ]);
    expect(labels(addQuestion(stored, 0, freshQuestion('q4', stored[0]), 'roman'), 'roman')).toBe(
      'I1 I2 II3 III4',
    );
  });

  it('more blocks than opgaven: the last opgave takes the rest, so no label comes twice', () => {
    const stored = Array.from({ length: 23 }, (_, i) => ({
      ...freshQuestion(`q${i + 1}`, undefined),
      section: i % 2 ? '1' : '2',
      number: 'a',
    }));
    for (const mode of ['alpha', 'roman', 'alpha2']) {
      const names = labels(numbered(stored, mode), mode);
      expect(new Set(names.split(' ')).size).toBe(23);
    }
    expect(labels(numbered(stored, 'alpha'), 'alpha')).toMatch(/ 19 20a 20b 20c 20d$/);
  });

  it('a new question takes the points and type of the one before it, T1 and normal', () => {
    const mc: NumberedQuestion = {
      id: 'q1',
      section: 'I',
      number: 1,
      max_points: 3,
      rtti: 'I',
      kind: 'bonus',
      type: 'mc',
      opties: 5,
      onderwerpen: ['ow-1'],
    };
    expect(freshQuestion('q2', mc)).toEqual({
      id: 'q2',
      section: '',
      number: 0,
      max_points: 3,
      rtti: 'T1',
      type: 'mc',
      opties: 5,
    });
    expect(freshQuestion('q1', undefined)).toEqual({
      id: 'q1',
      section: '',
      number: 0,
      max_points: 2,
      rtti: 'T1',
    });
  });

  it('numbers the blank questions of a new exam in its own mode', () => {
    expect(numbered(blankQuestions(3), 'alpha').map((q) => q.section)).toEqual(['1', '1', '1']);
    expect(labels(numbered(blankQuestions(2), 'alpha2'), 'alpha2')).toBe('A1 A2');
    expect(labels(numbered(blankQuestions(2), 'seq'), 'seq')).toBe('1 2');
  });
});

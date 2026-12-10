// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  blankQuestions,
  cascadeStructure,
  extractBoundaries,
  guessStructureMode,
  examQuestionLabels,
  questionLabel,
  questionLabels,
  sectionLabels,
} from './question-structure';

describe('question structure', () => {
  it('numbers in each mode from the same boundaries', () => {
    const labels = (mode: string) => {
      const qs = blankQuestions(3);
      cascadeStructure(qs, [1, null, 2], mode);
      return qs.map((q) => questionLabel(q, mode));
    };
    expect(labels('roman')).toEqual(['I1', 'I2', 'II3']);
    expect(labels('alpha2')).toEqual(['A1', 'A2', 'B3']);
    expect(labels('alpha')).toEqual(['1a', '1b', '2a']);
    expect(labels('seq')).toEqual(['1', '2', '3']);
  });

  it('shows a lone vraag in an alpha opgave without its letter (user, 2026-12-10)', () => {
    const qs = blankQuestions(10);
    cascadeStructure(qs, [1, null, null, 2, 3, 4, null, 5, 6, null], 'alpha');
    expect(qs.map((q) => questionLabel(q, 'alpha')).join(' ')).toBe(
      '1a 1b 1c 2a 3a 4a 4b 5a 6a 6b',
    );
    expect(questionLabels(qs, 'alpha').join(' ')).toBe('1a 1b 1c 2 3 4a 4b 5 6a 6b');
    // Display only: the saved number keeps its letter.
    expect(qs[3]!.number).toBe('a');
    // Other modes number straight through and do not change.
    cascadeStructure(qs, [1, null, null, 2, 3, 4, null, 5, 6, null], 'roman');
    expect(questionLabels(qs, 'roman').slice(2, 5)).toEqual(['I3', 'II4', 'III5']);
  });

  it('labels an old exam without a structure mode by its guessed mode', () => {
    const qs = blankQuestions(3);
    cascadeStructure(qs, [1, null, 2], 'alpha');
    const labels = examQuestionLabels({ questions: qs });
    expect([...labels.values()]).toEqual(['1a', '1b', '2']);
    expect(examQuestionLabels({ questions: qs, structureMode: 'total' }).get('q1')).toBe('q1');
  });

  it('reads the boundaries back from numbered questions', () => {
    const qs = blankQuestions(4);
    cascadeStructure(qs, [1, null, 3, null], 'roman');
    expect(extractBoundaries(qs, 'roman')).toEqual([1, null, 3, null]);
    expect(extractBoundaries([], 'roman')).toEqual([]);
  });

  it('guesses the mode of an old exam from its first question', () => {
    expect(guessStructureMode('II')).toBe('roman');
    expect(guessStructureMode('B')).toBe('alpha2');
    expect(guessStructureMode('3')).toBe('alpha');
    expect(guessStructureMode('')).toBe('seq');
    expect(guessStructureMode(null)).toBe('seq');
  });

  it('has ten section buttons in every mode', () => {
    for (const mode of ['roman', 'alpha2', 'alpha', 'seq']) {
      expect(sectionLabels(mode)).toHaveLength(10);
    }
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { totalQuestions } from '../domain/total-exam';
import { readTotalQuestions, totalMaximaChanged, totalPointsHtml } from './toets-edit-total';

function render(p: number, highest: Record<string, number>) {
  const questions = totalQuestions(p, 4, 0);
  const root = document.createElement('div');
  root.innerHTML = totalPointsHtml({ questions }, highest);
  return { root, questions };
}

describe('totalPointsHtml', () => {
  it('stops the stepper at the highest score entered', () => {
    const { root } = render(28, { P: 20 });
    const p = root.querySelector('#f-etot-P');
    expect(p?.getAttribute('data-min')).toBe('20');
  });

  // Review 47 m1: a stored score above the maximum must not raise the maximum by itself, or any
  // save (even a title-only one) asks the "change after scores" question.
  it('keeps the maximum when a stored score is above it', () => {
    const { root, questions } = render(28, { P: 30 });
    const after = readTotalQuestions(root, questions);
    expect(after.find((q) => q.id === 'P')?.max_points).toBe(28);
    expect(totalMaximaChanged(questions, after)).toBe(false);
  });
});

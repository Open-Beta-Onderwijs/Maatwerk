// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

import type { Exam } from '../../domain/types';
import { setSpinnerValue, spinnerValue } from '../../utils/spinners';
import { saveNTerm } from './nterm';

function spinner(value: number): HTMLElement {
  const sp = document.createElement('span');
  sp.className = 'num-spinner';
  sp.innerHTML = '<input class="spin-val" />';
  setSpinnerValue(sp, value);
  return sp;
}

describe('saveNTerm (review 1.0 M9, 08 m3)', () => {
  it('a saved N-term goes into the exam', async () => {
    const sp = spinner(1.2);
    const exam = { n_term: 1 } as Exam;
    expect(await saveNTerm(sp, exam, () => Promise.resolve())).toBe(true);
    expect(exam.n_term).toBe(1.2);
  });

  it('a refused N-term: the box and the exam keep the saved value, the refusal is reported', async () => {
    const sp = spinner(1.5);
    const exam = { n_term: 1 } as Exam;
    const report = vi.fn();
    const refusal = Object.assign(new Error('conflict'), { code: 'conflict' });
    expect(await saveNTerm(sp, exam, () => Promise.reject(refusal), report)).toBe(false);
    expect(exam.n_term).toBe(1);
    expect(spinnerValue(sp)).toBe(1);
    expect(sp.querySelector('input')!.value).toBe('1');
    expect(report).toHaveBeenCalledWith(refusal);
  });

  it('a value typed meanwhile stays in the box', async () => {
    const sp = spinner(1.5);
    const exam = { n_term: 1 } as Exam;
    const ok = saveNTerm(
      sp,
      exam,
      () => {
        setSpinnerValue(sp, 1.7);
        return Promise.reject(new Error('x'));
      },
      vi.fn(),
    );
    expect(await ok).toBe(false);
    expect(spinnerValue(sp)).toBe(1.7);
  });
});

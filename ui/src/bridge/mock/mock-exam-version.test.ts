// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { needs15 } from './mock-eindtermen';
import { newIn15 } from '../../domain/exam-version';
import {
  addOpgave,
  blankQuestions,
  freshQuestion,
  numbered,
} from '../../domain/question-structure';
import type { NumberedQuestion } from '../../domain/question-structure';
import { totalQuestions } from '../../domain/total-exam';

const exam = (questions: NumberedQuestion[], structureMode?: string) => ({
  questions,
  ...(structureMode ? { structureMode } : {}),
});

describe('newIn15 (M5 decision 107)', () => {
  it('names what is new, and agrees with the rule that raises minAppVersion', () => {
    const cases: [ReturnType<typeof exam>, string | null][] = [
      [exam(blankQuestions(3), 'roman'), null],
      [exam(blankQuestions(3)), null],
      [exam(totalQuestions(28, 4, 0), 'total'), null],
      [exam([{ ...blankQuestions(1)[0]!, type: 'mc', opties: 4 }]), 'een meerkeuzevraag'],
      [exam([{ ...blankQuestions(1)[0]!, onderwerpen: ['ow-1'] }]), 'onderwerpen'],
      [exam([{ ...blankQuestions(1)[0]!, onderwerpen: [] }]), null],
    ];
    for (const mode of ['roman', 'alpha', 'alpha2']) {
      let qs = numbered(blankQuestions(1), mode);
      for (let n = 2; n <= 20; n++) {
        qs = addOpgave(qs, freshQuestion(`q${n}`, undefined), mode);
        cases.push([exam(qs, mode), n > 10 ? 'meer dan 10 opgaven' : null]);
      }
    }
    // Many questions numbered through are no opgaven.
    cases.push([exam(numbered(blankQuestions(40), 'seq'), 'seq'), null]);
    for (const [e, reason] of cases) {
      expect(newIn15(e)).toBe(reason);
      expect(needs15('2025-2026/exams/x.json', e)).toBe(reason !== null);
    }
  });
});

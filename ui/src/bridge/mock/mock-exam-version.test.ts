// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { needs16 } from './mock-beoordeling';
import { needs15 } from './mock-eindtermen';
import { newIn15, newIn16 } from '../../domain/exam-version';
import {
  addOpgave,
  blankQuestions,
  freshQuestion,
  numbered,
} from '../../domain/question-structure';
import type { NumberedQuestion } from '../../domain/question-structure';
import { totalQuestions } from '../../domain/total-exam';
import type { Exam } from '../../domain/types';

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

describe('newIn16 (M6 decisions 70 and 87)', () => {
  it('names what is new, and agrees with the rule that raises minAppVersion', () => {
    const cesuur = { methode: 'cesuur', percentage: 60, cijfer: 5.5 };
    const apart = { methode: 'nterm', apart: { havo: { n: 1 }, vwo: { n: 0.5 } } };
    const cases: [Record<string, unknown>, string | null][] = [
      [{}, null],
      [{ n_term: 1.3, taxonomie: undefined, norm: undefined }, null],
      [{ questions: [{ ...blankQuestions(1)[0]!, type: 'mc', opties: 4 }] }, null],
      [{ norm: apart }, 'twee cijfers'],
      [{ norm: cesuur }, 'een andere cijferbepaling dan de N-term'],
      [{ norm: cesuur, taxonomie: 'obit' }, 'een andere cijferbepaling dan de N-term'],
      [{ taxonomie: 'obit' }, 'een andere taxonomie dan RTTI'],
      [{ taxonomie: 'geen' }, 'geen taxonomie'],
      [{ questions: blankQuestions(1, 'bloom') }, 'een andere taxonomie dan RTTI'],
    ];
    for (const [velden, reden] of cases) {
      const e = { questions: blankQuestions(2), ...velden } as unknown as Exam;
      expect(newIn16(e)?.reden ?? null).toBe(reden);
      // Also when only an attempt has it.
      expect(newIn16({ questions: [] }, e)?.reden ?? null).toBe(reden);
      expect(needs16('2025-2026/exams/x.json', e)).toBe(reden !== null);
    }
  });
});

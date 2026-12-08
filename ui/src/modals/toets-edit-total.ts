// SPDX-License-Identifier: AGPL-3.0-or-later

// The "2 · Vragen" part of an "alleen puntentotaal" exam (step 47, F-37, decision 99): three
// steppers in one row (Puntentotaal, Bonuspunten, Diag. punten) instead of the question table.
// A maximum never goes below a score already entered (decision 11): the stepper stops there.

import { maxRefusal } from '../domain/question-locks';
import { TOTAL_QUESTIONS, totalMaxima, totalQuestions } from '../domain/total-exam';
import type { Exam, Question } from '../domain/types';
import { esc } from '../utils/html';
import { spinnerValue } from '../utils/spinners';
import { stepperField } from './exam-fields';

const LABELS: Record<string, string> = {
  P: 'Puntentotaal',
  B: 'Bonuspunten',
  D: 'Diag. punten',
};

/** What each number does and how its scores count (user 2026-12-04, backlog 47). */
export const TOTAL_EXPLAINED: Record<string, string> = {
  P: 'De punten waaruit het cijfer berekend wordt, met de N-term. Per leerling voer je het behaalde aantal in.',
  B: 'Bonuspunten tellen op bij de behaalde punten, maar niet bij het maximum. Een cijfer komt nooit boven de 10.',
  D: 'Diagnostische punten voer je wel in, maar ze tellen in geen enkel cijfer mee.',
};

const spinnerId = (id: string) => `f-etot-${id}`;

/** The lowest maximum a question may get: 1 for P (a grade needs points), else 0, and never
 * below the highest score entered for it. */
function lowest(id: string, highest: Readonly<Record<string, number>>): number {
  return Math.max(id === 'P' ? 1 : 0, Math.ceil(highest[id] ?? 0));
}

/** The row of three steppers for a total exam. */
export function totalPointsHtml(
  exam: Pick<Exam, 'questions'>,
  highest: Readonly<Record<string, number>>,
): string {
  const max = totalMaxima(exam);
  const steppers = TOTAL_QUESTIONS.map(([id], i) => {
    const floor = lowest(id, highest);
    const current = max[i] ?? 0;
    // The stepper stops at the highest score entered; its tooltip says why. A maximum already
    // below that floor (a stored score above it) is kept, never raised implicitly (review 47 m1).
    const min = Math.min(floor, current);
    const why = floor > (id === 'P' ? 1 : 0) ? maxRefusal(highest, id, floor - 1) : null;
    const field = stepperField(LABELS[id] ?? id, spinnerId(id), {
      value: current,
      step: 1,
      min,
      max: 999,
    });
    const stepper = why ? `<div title="${esc(why)}">${field}</div>` : field;
    return `<div class="exam-total-item">${stepper}<p class="exam-total-text">${esc(TOTAL_EXPLAINED[id] ?? '')}</p></div>`;
  }).join('');
  return `<div class="exam-total-row" id="f-total-points">${steppers}</div>`;
}

/** The questions P, B, D from the steppers, keeping any other field the questions had. */
export function readTotalQuestions(root: ParentNode, before: readonly Question[]): Question[] {
  const value = (id: string) =>
    spinnerValue(root.querySelector<HTMLElement>(`#${spinnerId(id)}`)) || 0;
  return totalQuestions(value('P'), value('B'), value('D')).map((q) => ({
    ...before.find((b) => b.id === q.id),
    ...q,
  }));
}

/** Whether a maximum differs from what the exam had when the editor opened. */
export function totalMaximaChanged(before: readonly Question[], after: readonly Question[]) {
  return after.some((q) => before.find((b) => b.id === q.id)?.max_points !== q.max_points);
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The score modal's N-term box (review 1.0 M9, 08 m3): the exam takes the new value only once
// the save succeeded; a refused save puts the saved value back in the box and says why.

import type { Exam } from '../../domain/types';
import { reportSave } from '../../components/button';
import { setSpinnerValue, spinnerValue } from '../../utils/spinners';

/**
 * Saves the N-term shown in `sp` for `active`. True when it was saved and `active.n_term` holds
 * it (the caller recomputes the rows); false when nothing changed or the save was refused.
 */
export async function saveNTerm(
  sp: HTMLElement,
  active: Exam,
  save: (nTerm: number) => Promise<unknown>,
  report: (error: unknown) => void = reportSave,
): Promise<boolean> {
  const val = spinnerValue(sp);
  if (isNaN(val)) return false;
  const before = active.n_term ?? 1;
  try {
    await save(val);
  } catch (e) {
    // Only when the box still shows this attempt: a later change of the teacher's stays.
    if (spinnerValue(sp) === val) setSpinnerValue(sp, before);
    report(e);
    return false;
  }
  active.n_term = val;
  return true;
}

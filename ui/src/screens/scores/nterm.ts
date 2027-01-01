// SPDX-License-Identifier: AGPL-3.0-or-later

// Saving a value of the norm in the score modal (review 1.0 M9, 08 m3): the exam takes the new
// value only once the save succeeded; a refused save puts the saved value back in the box and says
// why.

import type { Exam } from '../../domain/types';
import { reportSave } from '../../components/button';
import { setSpinnerValue, spinnerValue } from '../../utils/spinners';

/** Saves the value shown in `sp`; `terug` puts the saved one back in the box. True when saved. */
export async function saveWaarde(
  sp: HTMLElement,
  save: (value: number) => Promise<unknown>,
  terug: () => void,
  report: (error: unknown) => void,
): Promise<boolean> {
  const val = spinnerValue(sp);
  if (isNaN(val)) return false;
  try {
    await save(val);
  } catch (e) {
    // Only when the box still shows this attempt: a later change of the teacher's stays.
    if (spinnerValue(sp) === val) terug();
    report(e);
    return false;
  }
  return true;
}

/**
 * Saves the N-term shown in `sp` for `active`. True when it was saved and `active.n_term` holds
 * it (the caller recomputes the rows); false when the save was refused.
 */
export async function saveNTerm(
  sp: HTMLElement,
  active: Exam,
  save: (nTerm: number) => Promise<unknown>,
  report: (error: unknown) => void = reportSave,
): Promise<boolean> {
  const val = spinnerValue(sp);
  // Of now: an earlier save can have succeeded meanwhile.
  const terug = () => setSpinnerValue(sp, active.n_term ?? 1);
  if (!(await saveWaarde(sp, save, terug, report))) return false;
  active.n_term = val;
  return true;
}

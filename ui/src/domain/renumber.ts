// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188, M3 decision 41: a test or PO that moves to another category (its vakken change)
// gets the next free number there; the dialog says so first.

import { examNumber, type AttemptFields } from './exam-info';
import { nextVolgnummer } from './ids';
import type { Exam } from './types';
import { orderedVakken, sameVakken } from './vakken';

export interface Renumbered {
  /** The stored number after the change (unchanged when the vakken are). */
  volgnummer: number | undefined;
  /** The numbers as shown, before and after; equal when nothing changes. */
  before: string;
  after: string;
}

/**
 * The number `exam` gets with `vakken`; `others` are the year's exams of the sectie outside its
 * family (the attempts share the original's number). A new exam (no number yet) and unchanged
 * vakken keep theirs.
 */
export function renumberFor(
  exam: Exam,
  vakken: readonly string[],
  others: readonly Exam[],
): Renumbered {
  const next: Exam = { ...exam, vakken: orderedVakken(vakken, exam.subject) };
  const before = examNumber(exam as AttemptFields);
  if (exam.volgnummer == null || sameVakken(exam, next))
    return { volgnummer: exam.volgnummer, before, after: examNumber(next as AttemptFields) };
  const volgnummer = nextVolgnummer([...others], next) ?? exam.volgnummer;
  return { volgnummer, before, after: examNumber({ ...next, volgnummer } as AttemptFields) };
}

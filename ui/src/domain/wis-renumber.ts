// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188: a wiskunde test or PO whose subcategories change gets the next free number of
// its new subcategories (5A03 + C, with 5C03 present, becomes 5AC04); the dialog says so first.

import { examNumber, type AttemptFields } from './exam-info';
import { nextVolgnummer } from './ids';
import type { Exam } from './types';
import { sameWisSubs, withWisSubs } from './wis-subs';

export interface Renumbered {
  /** The stored number after the change (unchanged when the subcategories are). */
  volgnummer: number | undefined;
  /** The numbers as shown, before and after; equal when nothing changes. */
  before: string;
  after: string;
}

/**
 * The number `exam` gets with subcategories `subs`; `others` are the year's exams of the vak
 * outside its family (the attempts share the original's number). A new exam (no number yet) and
 * unchanged subcategories keep theirs.
 */
export function renumberFor(
  exam: Exam,
  subs: readonly string[],
  others: readonly Exam[],
): Renumbered {
  const next = withWisSubs(exam, subs);
  const before = examNumber(exam as AttemptFields);
  if (exam.volgnummer == null || sameWisSubs(exam, next))
    return { volgnummer: exam.volgnummer, before, after: examNumber(next as AttemptFields) };
  const volgnummer = nextVolgnummer([...others], exam.jaarlaag, next) ?? exam.volgnummer;
  return { volgnummer, before, after: examNumber({ ...next, volgnummer } as AttemptFields) };
}

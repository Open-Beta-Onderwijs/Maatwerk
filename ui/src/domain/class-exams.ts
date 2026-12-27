// SPDX-License-Identifier: AGPL-3.0-or-later

// Which tests belong to a set of classes: the columns of the groepsoverzicht and, for the groepen
// of the open test, the RTTI-verloop of the toetsoverzicht (M5 decision 142). One rule for both, so
// that the two show the same tests.

import { hasData } from './has-data';
import type { Exam, ScoreRecord } from './types';

/**
 * Whether a test with its resits (`attempts`) belongs to `classes`: one of them takes it (M3
 * decision 47), or a student of theirs (`records`) has data for it. An exam without `groepen` belongs
 * to every class; the caller looks at the jaarlaag and the vak.
 */
export function familyOfClasses(
  attempts: readonly Exam[],
  classes: readonly { id: string }[],
  records: readonly (ScoreRecord | null)[],
): boolean {
  return attempts.some(
    (e) =>
      !e.groepen ||
      classes.some((g) => e.groepen!.includes(g.id)) ||
      records.some((r) => hasData(r, e.id)),
  );
}

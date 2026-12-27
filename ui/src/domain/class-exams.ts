// SPDX-License-Identifier: AGPL-3.0-or-later

// Which tests belong to a set of classes. The graphs over a year (`inGraphsOfClasses`; M5 decisions
// 146 and 150: the RTTI-verloop of the toetsoverzicht and the graphs of the groepsoverzicht) show what
// the classes take, and what a student brought along only when it fits a class. The tables of the
// groepsoverzicht have everything a student brought along (`familyOfClasses`; M5 decision 148), as
// that counts in the year average of the student.

import { hasData } from './has-data';
import type { Exam, ScoreRecord } from './types';
import { groupFitsExam, type TakerGroup } from './vakken';

type Klas = Pick<TakerGroup, 'id' | 'vak' | 'schoolsoort'>;
type Records = readonly (ScoreRecord | null)[];

/**
 * Whether the test is for the vak and for every schoolsoort of the class, unlike in
 * `groupMatchesExam`: a havo test has havo in common with a havo/vwo class, but is not a test of that
 * class. What the test or the class does not say (no schoolsoort, an unknown vak) fits.
 */
function fits(g: Klas, e: Exam): boolean {
  const soorten = e.schoolsoort ?? [];
  return (
    groupFitsExam(g, e) &&
    (!soorten.length || (g.schoolsoort ?? []).every((s) => soorten.includes(s)))
  );
}

/**
 * Whether the class takes the test: it is one of its `groepen` (M3 decision 47); a test without them
 * (older data) must fit the class.
 */
const takes = (g: Klas, e: Exam): boolean => (e.groepen ? e.groepen.includes(g.id) : fits(g, e));

/** Whether a student (`records`) has data for a test or one of its resits (`attempts`). */
const anyData = (attempts: readonly Exam[], records: Records): boolean =>
  attempts.some((e) => records.some((r) => hasData(r, e.id)));

/**
 * Whether a test with its resits (`attempts`) is in the graphs of `classes`: one of them takes it, or
 * a student of theirs (`records`) has data for it and it fits one of them, as a test of the parallel
 * class. The caller looks at the jaarlaag.
 */
export function inGraphsOfClasses(
  attempts: readonly Exam[],
  classes: readonly Klas[],
  records: Records,
): boolean {
  const some = (test: (g: Klas, e: Exam) => boolean) =>
    attempts.some((e) => classes.some((g) => test(g, e)));
  return some(takes) || (some(fits) && anyData(attempts, records));
}

/**
 * Whether a test with its resits (`attempts`) has a column in the tables of `classes`: one of them
 * takes it, or a student of theirs (`records`) has data for it. An exam without `groepen` belongs to
 * every class; the caller looks at the jaarlaag and the vak.
 */
export function familyOfClasses(
  attempts: readonly Exam[],
  classes: readonly Klas[],
  records: Records,
): boolean {
  return (
    attempts.some((e) => !e.groepen || classes.some((g) => takes(g, e))) ||
    anyData(attempts, records)
  );
}

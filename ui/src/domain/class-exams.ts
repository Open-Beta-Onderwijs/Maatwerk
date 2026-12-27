// SPDX-License-Identifier: AGPL-3.0-or-later

// Which tests belong to a set of classes. The graphs over a year show what the classes take
// (`takenByClasses`; M5 decision 146): the RTTI-verloop of the toetsoverzicht and the graphs of the
// groepsoverzicht. The tables of the groepsoverzicht also have what a student brought along
// (`familyOfClasses`; M5 decision 148), as that counts in the year average of the student.

import { hasData } from './has-data';
import type { Exam, ScoreRecord } from './types';
import type { TakerGroup } from './vakken';

type Klas = Pick<TakerGroup, 'id' | 'schoolsoort'>;

/**
 * Whether the class takes the test: it is one of its `groepen` (M3 decision 47). A test without them
 * (older data) must be for every schoolsoort of the class, unlike in `groupMatchesExam`: a havo test
 * has havo in common with a havo/vwo class, but is not a test of that class. An unknown schoolsoort
 * fits.
 */
function takes(g: Klas, e: Exam): boolean {
  if (e.groepen) return e.groepen.includes(g.id);
  const soorten = e.schoolsoort ?? [];
  return !soorten.length || (g.schoolsoort ?? []).every((s) => soorten.includes(s));
}

/**
 * Whether one of `classes` takes a test or one of its resits (`attempts`). The caller looks at the
 * jaarlaag and the vak.
 */
export function takenByClasses(attempts: readonly Exam[], classes: readonly Klas[]): boolean {
  return attempts.some((e) => classes.some((g) => takes(g, e)));
}

/**
 * Whether a test with its resits (`attempts`) has a column in the tables of `classes`: one of them
 * takes it, or a student of theirs (`records`) has data for it. An exam without `groepen` belongs to
 * every class; the caller looks at the jaarlaag and the vak.
 */
export function familyOfClasses(
  attempts: readonly Exam[],
  classes: readonly Klas[],
  records: readonly (ScoreRecord | null)[],
): boolean {
  return (
    takenByClasses(attempts, classes) ||
    attempts.some((e) => !e.groepen || records.some((r) => hasData(r, e.id)))
  );
}

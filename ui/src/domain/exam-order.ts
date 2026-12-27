// SPDX-License-Identifier: AGPL-3.0-or-later

// The order of the toetsen and PO's within one school year, in the groepsoverzicht and the
// leerlingprofiel (M5 decision 151): by periode, then toetsnummer. Those without a periode come
// last, as in the tab Toetsen (M5 decision 160). Only an order: what counts and every number is `maatwerk-grades`.

import { families } from './attempts';
import type { Exam } from './types';

/** The periode as the groepsoverzicht shows it. */
export const periodeOf = (e: Exam): string =>
  e.periode == null || e.periode === '' ? '—' : String(e.periode);

/** The periode as a number for sorting; none last. */
export function periodeNr(e: Exam): number {
  const n = parseInt(String(e.periode ?? ''), 10);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/** Of two originals in one school year. */
export const compareInYear = (a: Exam, b: Exam): number =>
  periodeNr(a) - periodeNr(b) ||
  periodeOf(a).localeCompare(periodeOf(b), undefined, { numeric: true }) ||
  (a.volgnummer ?? 0) - (b.volgnummer ?? 0);

/** Of the attempts at one toets: the original, then its resits, as the groepsoverzicht. */
const compareAttempts = (a: Exam, b: Exam): number =>
  Number(!!a.parent_id) - Number(!!b.parent_id) || (a.attempt ?? 1) - (b.attempt ?? 1);

type YearExam = Exam & { academic_year?: string };

/**
 * A student's tests by school year, then in the order of the year. A resit stands at its original,
 * whatever its own periode (as a column of the groepsoverzicht has all attempts); `exams`: the tests
 * of all years, to find that original. Two with the same periode and number (a havo and a havo/vwo
 * toets) follow the order of `exams`, as the columns do.
 */
export function inOrder<T extends { exam: YearExam }>(
  tests: readonly T[],
  exams: readonly YearExam[],
): T[] {
  const yearOf = (e: YearExam) => e.academic_year ?? '';
  const places = new Map<T, { head: YearExam; nr: number }>();
  for (const year of new Set(tests.map((t) => yearOf(t.exam)))) {
    const ofYear = exams.filter((e) => yearOf(e) === year);
    const nrOf = new Map(ofYear.map((e, nr) => [e.id, nr]));
    const headOf = new Map(families(ofYear).flatMap((f) => f.attempts.map((id) => [id, f.head])));
    for (const t of tests) {
      if (yearOf(t.exam) !== year) continue;
      const nr = nrOf.get(headOf.get(t.exam.id) ?? t.exam.id);
      places.set(t, nr === undefined ? { head: t.exam, nr: -1 } : { head: ofYear[nr]!, nr });
    }
  }
  return [...tests].sort((a, b) => {
    const [x, y] = [places.get(a)!, places.get(b)!];
    return (
      yearOf(a.exam).localeCompare(yearOf(b.exam)) ||
      compareInYear(x.head, y.head) ||
      x.nr - y.nr ||
      compareAttempts(a.exam, b.exam)
    );
  });
}

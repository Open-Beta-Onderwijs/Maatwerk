// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsen filters, pure (review 1.0 m50: they were inline in the screen; now beside
// observaties/filter.ts and opdrachten/filter.ts, and tested). An exam without schoolsoort or
// wiskunde variant always passes that filter.

import { matchesPeriode } from '../../shell/filter-labels';
import { examWiVariants } from '../../domain/wis-subs';
import type { Exam } from '../../domain/types';
import { periodeNr } from './cards';

/** The Subvak filter key of each wiskunde variant (`examWiVariants`). */
const VARIANT_TO_FILTER: Record<string, string> = {
  wisob: 'OB',
  wisa: 'WisA',
  wisb: 'WisB',
  wisc: 'WisC',
  wisd: 'WisD',
};

export interface ExamGroup {
  docenten?: string[];
  jaarlaag?: unknown;
  schoolsoort?: string[];
}

export interface ExamFilters {
  /** The vak of the list (the admin's choice, else the active vak); `wi` reads klas and variant. */
  subject: string | null;
  schoolsoort: ReadonlySet<string>;
  /** Jaarlagen 1-6, or for wiskunde the chips OB, WisA..WisD. */
  jaarlagen: ReadonlySet<string>;
  /** Wiskunde only: klas 1-6. */
  klassen: ReadonlySet<string>;
  periodes: ReadonlySet<string>;
  /**
   * "Eigen": the teacher and the groups of the year; an exam shows when one of the teacher's
   * groups has its jaarlaag and shares a schoolsoort. Null for all.
   */
  eigen: { userId: string; groups: readonly ExamGroup[] } | null;
}

/** The exams that pass the filter bar, in list order. */
export function filterExams<T extends Exam>(list: readonly T[], f: ExamFilters): T[] {
  let exams = list.filter(
    (e) =>
      !(e.schoolsoort ?? []).length || (e.schoolsoort ?? []).some((ss) => f.schoolsoort.has(ss)),
  );

  if (f.subject === 'wi') {
    // Klas 1-6 filter (by numeric jaarlaag)
    exams = exams.filter((e) => f.klassen.has(String(e.jaarlaag ?? '')));
    // Subcategory filter (OB / WisA / WisB / WisC / WisD); an exam of several shows when any of
    // its subcategories is on (decision 188).
    exams = exams.filter((e) => {
      const keys = examWiVariants(e).map((v) => VARIANT_TO_FILTER[v]!);
      return !keys.length || keys.some((k) => f.jaarlagen.has(k));
    });
  } else {
    exams = exams.filter((e) => f.jaarlagen.has(String(e.jaarlaag ?? '')));
  }

  // Periode filter (user, 2026-12-10).
  exams = exams.filter((e) => matchesPeriode(e.periode, f.periodes));

  if (f.eigen) {
    const own = groupsOf(f.eigen.groups, f.eigen.userId);
    exams = exams.filter((e) =>
      own.some(
        (g) =>
          String(g.jaarlaag) === String(e.jaarlaag) &&
          (g.schoolsoort ?? []).some((ss) => (e.schoolsoort ?? []).includes(ss)),
      ),
    );
  }

  const byId = new Map(exams.map((e) => [e.id, e]));
  return exams.sort(
    (a, b) =>
      String(a.jaarlaag).localeCompare(String(b.jaarlaag), undefined, { numeric: true }) ||
      // The periodes in reading order (decision 41); the attempts follow their original.
      periodeNr(a.parent_id ? (byId.get(a.parent_id) ?? a) : a) -
        periodeNr(b.parent_id ? (byId.get(b.parent_id) ?? b) : b) ||
      (a.volgnummer ?? 0) - (b.volgnummer ?? 0) ||
      (a.attempt ?? 1) - (b.attempt ?? 1),
  );
}

/** The groups `userId` teaches. */
function groupsOf<G extends { docenten?: string[] }>(groups: readonly G[], userId: string): G[] {
  return groups.filter((g) => (g.docenten ?? []).includes(userId));
}

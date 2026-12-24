// SPDX-License-Identifier: AGPL-3.0-or-later

// The Leerlingen filters and search, pure (review 1.0 m50: they were inline in the screen; now
// beside observaties/filter.ts and opdrachten/filter.ts, and tested).

import { fullName, studentJaarlaag } from '../../domain/ids';
import { KLAS_OPTIONS } from '../../shell/filter-labels';
import {
  passesSoortFilter,
  passesVakFilter,
  type SoortFilter,
  type VakFilter,
} from '../../domain/vakken';

export interface StudentFields {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  stamklas?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
}

export interface StudentGroup {
  student_ids?: string[];
}

export interface StudentFilters {
  /** Null: "Alle". */
  schoolsoort: SoortFilter | null;
  /** Jaarlagen 1-6. */
  jaarlagen: ReadonlySet<string>;
  /** Null: "Alle". */
  vak: VakFilter | null;
  /** "Eigen": the teacher whose groups show. */
  eigenUser: string | null;
  /** Students in no group show too (not with Eigen). */
  zonderGroep: boolean;
  /** The search text, trimmed and lower case; empty for none. */
  query: string;
}

/**
 * The students in no group (or, for the admin, all of them) that the filters and the search leave, in
 * list order. A student in a group goes by the group (per-group.ts); here a vak passes when it is
 * taught in the jaarlaag.
 */
export function filterStudents<T extends StudentFields>(
  list: readonly T[],
  f: StudentFilters,
): T[] {
  if (f.eigenUser || !f.zonderGroep) return [];
  return list.filter((s) => {
    // The jaarlaag of the headings (from the stamklas when the student has none).
    const jaarlaag = studentJaarlaag(s);
    return (
      passesSoortFilter(s.schoolsoort, f.schoolsoort) &&
      passesJaarlagen(jaarlaag, f.jaarlagen) &&
      passesVakFilter({ jaarlagen: jaarlaag ? [jaarlaag] : [] }, f.vak) &&
      matchesStudent(s, f.query)
    );
  });
}

/** An item without a jaarlaag shows while every jaarlaag is on (review M3.5 m3). */
export function passesJaarlagen(jaarlaag: string, on: ReadonlySet<string>): boolean {
  return jaarlaag ? on.has(jaarlaag) : KLAS_OPTIONS.every((o) => on.has(o.key));
}

/** Whether the search text is in the name, number or stamklas of the student. */
export function matchesStudent(s: StudentFields, q: string): boolean {
  return (
    fullName(s).toLowerCase().includes(q) ||
    String(s.id).includes(q) ||
    (s.stamklas ?? '').toLowerCase().includes(q)
  );
}

/** The ids of the students in at least one of `groups` (one set, not a scan per student). */
export function groupedStudentIds(groups: readonly StudentGroup[]): Set<string> {
  return new Set(groups.flatMap((g) => g.student_ids ?? []));
}

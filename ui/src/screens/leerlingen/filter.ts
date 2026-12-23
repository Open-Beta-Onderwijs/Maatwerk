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
  vak?: string | null;
  jaarlaag?: string | number;
  docenten?: string[];
  student_ids?: string[];
}

export interface StudentFilters {
  /** Null: "Alle". */
  schoolsoort: SoortFilter | null;
  /** Jaarlagen 1-6. */
  jaarlagen: ReadonlySet<string>;
  /**
   * A student passes with a group of that vak; one without a group when the vak is taught in their
   * jaarlaag. Null: "Alle".
   */
  vak: VakFilter | null;
  /** The groups of the sectie in the year. */
  groups: readonly StudentGroup[];
  /** "Eigen": the teacher; a student shows when one of the teacher's groups has the student. */
  eigenUser: string | null;
  /** Students in none of `groups` show too. */
  zonderGroep: boolean;
  /** The search text, trimmed and lower case; empty for none. */
  query: string;
}

/** The students the filters, the eigen choice and the search leave, in list order. */
export function filterStudents<T extends StudentFields>(
  list: readonly T[],
  f: StudentFilters,
): T[] {
  // The jaarlaag of the headings (from the stamklas when the student has none).
  let students = list.filter(
    (s) =>
      passesSoortFilter(s.schoolsoort, f.schoolsoort) &&
      passesJaarlagen(studentJaarlaag(s), f.jaarlagen),
  );

  if (f.vak) {
    const { vak } = f;
    const grouped = groupedStudentIds(f.groups);
    const inVak = groupedStudentIds(
      f.groups.filter((g) =>
        passesVakFilter({ vakken: g.vak ? [g.vak] : [], jaarlagen: [g.jaarlaag] }, vak),
      ),
    );
    const taught = (jaarlaag: string) =>
      passesVakFilter({ jaarlagen: jaarlaag ? [jaarlaag] : [] }, vak);
    students = students.filter((s) =>
      grouped.has(s.id) ? inVak.has(s.id) : taught(studentJaarlaag(s)),
    );
  }

  const user = f.eigenUser;
  if (user || !f.zonderGroep) {
    const shown = groupedStudentIds(
      user ? f.groups.filter((g) => (g.docenten ?? []).includes(user)) : f.groups,
    );
    students = students.filter((s) => shown.has(s.id));
  }

  return students.filter((s) => matchesStudent(s, f.query));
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

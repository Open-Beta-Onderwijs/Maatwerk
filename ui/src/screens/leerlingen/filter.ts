// SPDX-License-Identifier: AGPL-3.0-or-later

// The Leerlingen filters and search, pure (review 1.0 m50: they were inline in the screen; now
// beside observaties/filter.ts and opdrachten/filter.ts, and tested). A student without
// schoolsoort never passes (an empty schoolsoort filter shows nothing).

import { fullName } from '../../domain/ids';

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
  docenten?: string[];
  student_ids?: string[];
}

export interface StudentFilters {
  /** The active vak; `wi` reads klas and the OB / WisX chips. */
  subject: string | null;
  schoolsoort: ReadonlySet<string>;
  /** Jaarlagen 1-6, or for wiskunde the chips OB, WisA..WisD. */
  jaarlagen: ReadonlySet<string>;
  /** Wiskunde only: klas 1-6. */
  klassen: ReadonlySet<string>;
  /**
   * "Eigen": the teacher and the groups of the year; a student shows when one of the teacher's
   * groups has the student. Null for all.
   */
  eigen: { userId: string; groups: readonly StudentGroup[] } | null;
  /** The search text, trimmed and lower case; empty for none. */
  query: string;
}

/** Wiskunde: OB covers jaarlaag 1-3; any of WisA..WisD covers jaarlaag 4-6. */
function wiskundeJaarlagen(chips: ReadonlySet<string>): Set<string> {
  const allowed = new Set<string>();
  if (chips.has('OB')) ['1', '2', '3'].forEach((j) => allowed.add(j));
  if (['WisA', 'WisB', 'WisC', 'WisD'].some((w) => chips.has(w)))
    ['4', '5', '6'].forEach((j) => allowed.add(j));
  return allowed;
}

/** The students the filters, the eigen toggle and the search leave, in list order. */
export function filterStudents<T extends StudentFields>(
  list: readonly T[],
  f: StudentFilters,
): T[] {
  let students = list.filter((s) => (s.schoolsoort ?? []).some((ss) => f.schoolsoort.has(ss)));

  if (f.subject === 'wi') {
    const allowed = wiskundeJaarlagen(f.jaarlagen);
    students = students.filter((s) => {
      const jl = String(s.jaarlaag ?? '');
      return f.klassen.has(jl) && allowed.has(jl);
    });
  } else {
    students = students.filter((s) => f.jaarlagen.has(String(s.jaarlaag ?? '')));
  }

  if (f.eigen) {
    const { userId } = f.eigen;
    const mine = new Set(
      f.eigen.groups
        .filter((g) => (g.docenten ?? []).includes(userId))
        .flatMap((g) => g.student_ids ?? []),
    );
    students = students.filter((s) => mine.has(s.id));
  }

  const q = f.query;
  if (q) {
    students = students.filter(
      (s) =>
        fullName(s).toLowerCase().includes(q) ||
        String(s.id).includes(q) ||
        (s.stamklas ?? '').toLowerCase().includes(q),
    );
  }
  return students;
}

/** The ids of the students in at least one of `groups` (one set, not a scan per student). */
export function groupedStudentIds(groups: readonly StudentGroup[]): Set<string> {
  return new Set(groups.flatMap((g) => g.student_ids ?? []));
}

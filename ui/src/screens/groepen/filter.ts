// SPDX-License-Identifier: AGPL-3.0-or-later

// The Groepen filters, pure (review 1.0 m50: they were inline in the screen; now beside
// observaties/filter.ts and opdrachten/filter.ts, and tested). A group without schoolsoort never
// passes (an empty schoolsoort filter shows nothing); a group whose vak is
// unknown passes with the vakken of its jaarlaag.

import { passesVakFilter, type VakFilter } from '../../domain/vakken';

export interface GroupFields {
  name: string;
  subject?: string;
  vak?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  docenten?: string[];
}

export interface GroupFilters {
  /** The admin's vak choice: only that vak's groups; null for all (and for a teacher). */
  adminSubject: string | null;
  schoolsoort: ReadonlySet<string>;
  /** Jaarlagen 1-6. */
  jaarlagen: ReadonlySet<string>;
  vak: VakFilter | null;
  /** "Eigen": the teacher whose groups show, or null for all. */
  eigenUser: string | null;
}

/** The groups that pass the filter bar, by jaarlaag then name. */
export function filterGroups<T extends GroupFields>(list: readonly T[], f: GroupFilters): T[] {
  let groups = [...list];
  if (f.adminSubject) groups = groups.filter((g) => g.subject === f.adminSubject);

  groups = groups.filter((g) => (g.schoolsoort ?? []).some((ss) => f.schoolsoort.has(ss)));

  groups = groups.filter(
    (g) =>
      f.jaarlagen.has(String(g.jaarlaag)) &&
      passesVakFilter({ vakken: g.vak ? [g.vak] : [], jaarlagen: [g.jaarlaag] }, f.vak),
  );

  const user = f.eigenUser;
  if (user) groups = groups.filter((g) => (g.docenten ?? []).includes(user));

  return groups.sort(
    (a, b) =>
      String(a.jaarlaag).localeCompare(String(b.jaarlaag), undefined, { numeric: true }) ||
      a.name.localeCompare(b.name),
  );
}

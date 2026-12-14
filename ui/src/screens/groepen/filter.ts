// SPDX-License-Identifier: AGPL-3.0-or-later

// The Groepen filters, pure (review 1.0 m50: they were inline in the screen; now beside
// observaties/filter.ts and opdrachten/filter.ts, and tested). A group without schoolsoort never
// passes (an empty schoolsoort filter shows nothing); a wiskunde group without a known
// subcategory passes the subcategory chips.

export interface GroupFields {
  name: string;
  subject?: string;
  subcategory?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  docenten?: string[];
}

export interface GroupFilters {
  /** The admin's vak choice: only that vak's groups; null for all (and for a teacher). */
  adminSubject: string | null;
  /** The vak of the list (the admin's choice, else the active vak); `wi` reads klas and chips. */
  subject: string | null;
  schoolsoort: ReadonlySet<string>;
  /** Jaarlagen 1-6, or for wiskunde the chips OB, WisA..WisD. */
  jaarlagen: ReadonlySet<string>;
  /** Wiskunde only: klas 1-6. */
  klassen: ReadonlySet<string>;
  /** "Eigen": the teacher whose groups show, or null for all. */
  eigenUser: string | null;
}

const SUBCATEGORY_TO_FILTER: Record<string, string> = {
  onderbouw: 'OB',
  wisa: 'WisA',
  wisb: 'WisB',
  wisc: 'WisC',
  wisd: 'WisD',
};

/** The groups that pass the filter bar, by jaarlaag then name. */
export function filterGroups<T extends GroupFields>(list: readonly T[], f: GroupFilters): T[] {
  let groups = [...list];
  if (f.adminSubject) groups = groups.filter((g) => g.subject === f.adminSubject);

  groups = groups.filter((g) => (g.schoolsoort ?? []).some((ss) => f.schoolsoort.has(ss)));

  if (f.subject === 'wi') {
    groups = groups.filter((g) => {
      const filterKey = SUBCATEGORY_TO_FILTER[g.subcategory ?? ''];
      return f.klassen.has(String(g.jaarlaag)) && (!filterKey || f.jaarlagen.has(filterKey));
    });
  } else {
    groups = groups.filter((g) => f.jaarlagen.has(String(g.jaarlaag)));
  }

  const user = f.eigenUser;
  if (user) groups = groups.filter((g) => (g.docenten ?? []).includes(user));

  return groups.sort(
    (a, b) =>
      String(a.jaarlaag).localeCompare(String(b.jaarlaag), undefined, { numeric: true }) ||
      a.name.localeCompare(b.name),
  );
}

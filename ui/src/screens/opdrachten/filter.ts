// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdrachten filters, pure (review 34 m6: they were inline in renderOpdrachten; now beside
// observaties/filter.ts and tested). An item without schoolsoort, jaarlagen or vakken always
// passes that filter.

export interface OpdFilterFields {
  schoolsoort?: string[];
  jaarlagen?: unknown[];
  vakken?: string[];
  observaties?: string[];
}

export interface OpdFilters {
  /** The ticked schoolsoorten. */
  schoolsoort: ReadonlySet<string>;
  /** The admin's vak filter (`wi` takes every `wis*` vak), or null for all. */
  subject: string | null;
  /** The jaarlaag filter of the filter bar. */
  jaarlaag: (jaarlagen: unknown[] | undefined) => boolean;
  /** Linked to at least one of these observaties, or null for no observatie filter. */
  observaties: ReadonlySet<string> | null;
}

export function matchesSchoolsoort(
  item: { schoolsoort?: string[] },
  ticked: ReadonlySet<string>,
): boolean {
  const list = item.schoolsoort ?? [];
  return !list.length || list.some((ss) => ticked.has(ss));
}

export function matchesVak(item: { vakken?: string[] }, subject: string | null): boolean {
  const list = item.vakken ?? [];
  if (!subject || !list.length) return true;
  return list.some((v) => (subject === 'wi' ? v.startsWith('wis') : v === subject));
}

export function filterOpdrachten<T extends OpdFilterFields>(
  list: readonly T[],
  f: OpdFilters,
): T[] {
  const obs = f.observaties;
  return list.filter(
    (o) =>
      matchesSchoolsoort(o, f.schoolsoort) &&
      f.jaarlaag(o.jaarlagen) &&
      matchesVak(o, f.subject) &&
      (!obs || (o.observaties ?? []).some((id) => obs.has(id))),
  );
}

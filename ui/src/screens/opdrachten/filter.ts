// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdrachten filters, pure (review 34 m6: they were inline in renderOpdrachten; now beside
// observaties/filter.ts and tested). An item without schoolsoort or jaarlagen always passes that
// filter; one without vakken is the admin's only (decision 137).

import { vakkenFit } from '../../domain/vakken';
import { ZONDER_OBSERVATIE, ZONDER_ONDERWERP } from '../../shell/filter-labels';

export interface OpdFilterFields {
  schoolsoort?: string[];
  jaarlagen?: unknown[];
  vakken?: string[];
  observaties?: string[];
}

export { ZONDER_OBSERVATIE };

export interface OpdFilters {
  /** The ticked schoolsoorten. */
  schoolsoort: ReadonlySet<string>;
  /**
   * The vak the opdrachten must belong to (`wi` takes every `wis*` vak): the teacher's own vak
   * ("Mijn vak"), the gast's, or the admin's choice; null for all vakken.
   */
  subject: string | null;
  /** The admin sees opdrachten without a vak too (decision 137). */
  admin: boolean;
  /** The jaarlaag filter of the filter bar (wiskunde also reads the vakken, decision 138). */
  jaarlaag: (jaarlagen: unknown[] | undefined, vakken: string[] | undefined) => boolean;
  /**
   * Linked to at least one of these observaties (or none, with `ZONDER_OBSERVATIE`), or null
   * for no observatie filter.
   */
  observaties: ReadonlySet<string> | null;
}

export function matchesSchoolsoort(
  item: { schoolsoort?: string[] },
  ticked: ReadonlySet<string>,
): boolean {
  const list = item.schoolsoort ?? [];
  return !list.length || list.some((ss) => ticked.has(ss));
}

/** The vak scope (decisions 136-137): an opdracht without a vak passes for the admin only. */
export function matchesVak(
  item: { vakken?: string[] },
  subject: string | null,
  admin: boolean,
): boolean {
  const list = item.vakken ?? [];
  if (!list.length) return admin;
  return !subject || vakkenFit(list, subject);
}

function matchesObservaties(
  item: { observaties?: string[] },
  obs: ReadonlySet<string> | null,
): boolean {
  if (!obs) return true;
  const linked = item.observaties ?? [];
  return linked.length ? linked.some((id) => obs.has(id)) : obs.has(ZONDER_OBSERVATIE);
}

/** Linked to one of the ticked onderwerpen (M5.8); `sleutels`: what the opdracht is found by. */
export function matchesOnderwerp(
  sleutels: readonly string[],
  ticked: ReadonlySet<string> | null,
): boolean {
  if (!ticked) return true;
  return sleutels.length ? sleutels.some((s) => ticked.has(s)) : ticked.has(ZONDER_ONDERWERP);
}

export function filterOpdrachten<T extends OpdFilterFields>(
  list: readonly T[],
  f: OpdFilters,
): T[] {
  return list.filter(
    (o) =>
      matchesSchoolsoort(o, f.schoolsoort) &&
      f.jaarlaag(o.jaarlagen, o.vakken) &&
      matchesVak(o, f.subject, f.admin) &&
      matchesObservaties(o, f.observaties),
  );
}

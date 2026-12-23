// SPDX-License-Identifier: AGPL-3.0-or-later

// The Observaties tab's filters (unchanged from the JS screen): toetstype, schoolsoort, jaarlaag
// and vak (a sectie with several: the observatie's own vakken, decision 138), and "eigen groepen".
// An observatie without schoolsoort or jaarlagen passes that filter.

import { compareNames } from '../../domain/ids';
import { obsToetstypes, type Toetstype } from '../../domain/rubric';
import { passesVakFilter, vakkenFit, type VakFilter } from '../../domain/vakken';
import { matchesJaarlaag } from '../../shell/filter-labels';
import type { ObsFields } from './card';

export interface ObsFilters {
  toetstype: 'alle' | Toetstype;
  schoolsoort: ReadonlySet<string>;
  /** Jaarlagen 1-6. */
  jaarlagen: ReadonlySet<string>;
  vak: VakFilter | null;
  /** "Observaties eigen groepen": the teacher's groups, or null for all. */
  ownGroups:
    | readonly { subject?: string; vak?: string; schoolsoort?: string[]; jaarlaag?: unknown }[]
    | null;
}

const some = (list: readonly unknown[] | undefined, ok: (s: string) => boolean): boolean =>
  !(list ?? []).length || (list ?? []).some((v) => ok(String(v)));

export function filterObservaties<T extends ObsFields>(list: readonly T[], f: ObsFilters): T[] {
  let obs = list.filter(
    (o) =>
      (f.toetstype === 'alle' || obsToetstypes(o).includes(f.toetstype)) &&
      some(o.schoolsoort, (ss) => f.schoolsoort.has(ss)),
  );
  obs = obs.filter(
    (o) =>
      matchesJaarlaag(o.jaarlagen, f.jaarlagen) &&
      passesVakFilter({ vakken: o.subjects, jaarlagen: o.jaarlagen }, f.vak),
  );
  const own = f.ownGroups;
  if (own) {
    obs = obs.filter((o) =>
      own.some(
        (g) =>
          (g.vak ? (o.subjects ?? []).includes(g.vak) : vakkenFit(o.subjects, g.subject ?? '')) &&
          (o.schoolsoort ?? []).some((ss) => (g.schoolsoort ?? []).includes(ss)) &&
          (o.jaarlagen ?? []).map(String).includes(String(g.jaarlaag)),
      ),
    );
  }
  return obs.sort((a, b) => compareNames(a.naam, b.naam));
}

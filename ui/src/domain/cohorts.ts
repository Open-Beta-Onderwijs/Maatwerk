// SPDX-License-Identifier: AGPL-3.0-or-later

// The verzamelkaart of Groepen (step 53b, decisions 161, 173, 174): the classes of one jaarlaag,
// vak and schoolsoort (wiskunde bovenbouw: and variant A-D) form a cohort; a cohort of two or
// more classes gets a card first in its run of classes and opens the jaarlaag overview. The
// cohort always counts every class of the year, not only the filtered ones. Pure: the grade
// numbers of the card come from the crate (`cohortCardNumbers`).

import { WI_VARIANT_NAMES } from './vakken';
import { isUpperSchool, type GroupCardNumbers } from './cards';
import { numbersInVariant, type VakNumbers } from './numbers';
import { groupWisSub } from './rights';
import { SCHOOLSOORTEN } from './schoolsoort';
import { histogramOfAverages, statsOfAverages } from './statistics';

export interface CohortGroup {
  id: string;
  name: string;
  subject?: string;
  subcategory?: string | null;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  student_ids: (string | number)[];
}

export interface Cohort<G extends CohortGroup = CohortGroup> {
  key: string;
  jaarlaag: string;
  subject: string;
  /** The classes' schoolsoorten, in display order ("Havo, Vwo" for a combined class). */
  schoolsoort: string[];
  /** Wiskunde bovenbouw: `wisa`-`wisd`; else null. */
  variant: string | null;
  /** Every class of the cohort, by name. */
  groups: G[];
  /** "Jaarlaag 1", "4 wiskunde A"; " · Havo" when the jaarlaag has more than one schoolsoort. */
  title: string;
  /** Distinct students of all classes. */
  studentIds: string[];
}

const VARIANTS = ['wisa', 'wisb', 'wisc', 'wisd'];
/** "wiskunde A": the variant name inside a title ("4 wiskunde A"). */
const VARIANT_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(WI_VARIANT_NAMES).map(([k, n]) => [k, n.charAt(0).toLowerCase() + n.slice(1)]),
);

/** The schoolsoorten of a class in display order. */
function soorten(g: CohortGroup): string[] {
  const rank = (s: string) => {
    const i = (SCHOOLSOORTEN as readonly string[]).indexOf(s);
    return i < 0 ? SCHOOLSOORTEN.length : i;
  };
  return [...new Set(g.schoolsoort ?? [])].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b, 'nl'),
  );
}

/**
 * The variant of a wiskunde class: `wisa`-`wisd`, null for a class without one (onderbouw, other
 * vakken), `unknown` for a bovenbouw wiskunde class whose variant is not known (decision 174).
 */
export function variantOf(g: CohortGroup): string | null {
  if ((g.subject ?? '').toLowerCase() !== 'wi') return null;
  const sub = groupWisSub(g);
  if (sub && VARIANTS.includes(sub)) return sub;
  return isUpperSchool(g.jaarlaag) && sub !== 'onderbouw' ? 'unknown' : null;
}

/** The cohort key of a class, or null for an unknown wiskunde variant (no verzamelkaart). */
export function cohortKey(g: CohortGroup): string | null {
  const variant = variantOf(g);
  if (variant === 'unknown') return null;
  return [String(g.jaarlaag ?? ''), g.subject ?? '', variant ?? '', soorten(g).join(',')].join('|');
}

/** Sort rank of a class within its jaarlaag: vak, variant A-D then unknown, schoolsoort, name. */
function orderKey(g: CohortGroup): [string, number, string] {
  const v = variantOf(g);
  const vRank = v === null ? 0 : v === 'unknown' ? VARIANTS.length + 1 : VARIANTS.indexOf(v) + 1;
  return [g.subject ?? '', vRank, soorten(g).join(',')];
}

export function compareGroups(a: CohortGroup, b: CohortGroup): number {
  const ka = orderKey(a);
  const kb = orderKey(b);
  const soortRank = (key: string) => {
    const first = key.split(',')[0] ?? '';
    const i = (SCHOOLSOORTEN as readonly string[]).indexOf(first);
    return i < 0 ? SCHOOLSOORTEN.length : i;
  };
  return (
    String(a.jaarlaag ?? '').localeCompare(String(b.jaarlaag ?? ''), 'nl', {
      numeric: true,
    }) ||
    ka[0].localeCompare(kb[0], 'nl') ||
    ka[1] - kb[1] ||
    soortRank(ka[2]) - soortRank(kb[2]) ||
    ka[2].localeCompare(kb[2], 'nl') ||
    a.name.localeCompare(b.name, 'nl', { numeric: true })
  );
}

/** The cohorts of two or more classes among `all` (every class of the year), by key. */
export function cohortsOf<G extends CohortGroup>(all: readonly G[]): Map<string, Cohort<G>> {
  const byKey = new Map<string, G[]>();
  for (const g of all) {
    const key = cohortKey(g);
    if (key === null) continue;
    byKey.set(key, [...(byKey.get(key) ?? []), g]);
  }
  // Per jaarlaag and vak: the schoolsoort keys, to tell cohorts apart in the title.
  const soortKeys = new Map<string, Set<string>>();
  for (const g of all) {
    const jl = `${String(g.jaarlaag ?? '')}|${g.subject ?? ''}`;
    soortKeys.set(jl, (soortKeys.get(jl) ?? new Set()).add(soorten(g).join(',')));
  }
  const out = new Map<string, Cohort<G>>();
  for (const [key, groups] of byKey) {
    if (groups.length < 2) continue;
    const g0 = groups[0]!;
    const jaarlaag = String(g0.jaarlaag ?? '');
    const variant = variantOf(g0);
    const schoolsoort = soorten(g0);
    const base = variant ? `${jaarlaag} ${VARIANT_NAMES[variant]}` : `Jaarlaag ${jaarlaag}`;
    const mixed = (soortKeys.get(`${jaarlaag}|${g0.subject ?? ''}`)?.size ?? 0) > 1;
    const title = mixed && schoolsoort.length ? `${base} · ${schoolsoort.join(', ')}` : base;
    out.set(key, {
      key,
      jaarlaag,
      subject: g0.subject ?? '',
      schoolsoort,
      variant,
      groups: [...groups].sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true })),
      title,
      studentIds: [...new Set(groups.flatMap((g) => g.student_ids.map(String)))],
    });
  }
  return out;
}

export type CardItem<G extends CohortGroup> =
  { kind: 'cohort'; cohort: Cohort<G> } | { kind: 'group'; group: G };

/**
 * The cards in order: the shown classes sorted per jaarlaag (vak, variant, schoolsoort, name),
 * each cohort's card before the first of its shown classes. A cohort none of whose classes is
 * shown (filtered out) gets no card.
 */
export function arrangeCards<G extends CohortGroup>(
  shown: readonly G[],
  cohorts: ReadonlyMap<string, Cohort<G>>,
): CardItem<G>[] {
  const out: CardItem<G>[] = [];
  const placed = new Set<string>();
  for (const g of [...shown].sort(compareGroups)) {
    const key = cohortKey(g);
    const cohort = key === null ? undefined : cohorts.get(key);
    if (cohort && !placed.has(cohort.key)) {
      placed.add(cohort.key);
      out.push({ kind: 'cohort', cohort });
    }
    out.push({ kind: 'group', group: g });
  }
  return out;
}

/**
 * The card's numbers (decisions 21, 92, 161): mean, SD, % onvoldoende and the distribution of
 * the shown year averages of all the cohort's students together, by the crate's
 * `statsOfAverages` and `histogramOfAverages` (as the core does per group). Upper school: the SE
 * averages too.
 */
export function cohortCardNumbers(cohort: Cohort, numbers: VakNumbers): GroupCardNumbers {
  const upper =
    isUpperSchool(cohort.jaarlaag) || cohort.groups.some((g) => numbers.groups[g.id]?.upper);
  const raws = (pick: 'average' | 'se') =>
    cohort.studentIds
      .map((id) => numbersInVariant(numbers, id, cohort.variant)?.[pick]?.raw ?? null)
      .filter((x): x is number => x !== null);
  const of = (pick: 'average' | 'se', fmt: VakNumbers['formats']['r']) => {
    const xs = raws(pick);
    const stats = xs.length ? statsOfAverages(xs, fmt) : null;
    return { stats, hist: stats ? histogramOfAverages(xs, fmt) : null };
  };
  const year = of('average', numbers.formats.r);
  const se = upper ? of('se', numbers.formats.se) : { stats: null, hist: null };
  return { year: year.stats, se: se.stats, yearHistogram: year.hist, seHistogram: se.hist };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The verzamelkaart of Groepen (step 53b, decision 161; M3 decisions 49, 53, 61): the classes of one
// category (jaarlaag, schoolsoorten and vakken, joined by the combinations of the sectie) form a
// cohort; a cohort of two or more classes gets a card first in its section and opens the jaarlaag
// overview. The cohort always counts every class of the year, not only the filtered ones, and every
// student once, with the average in the vak of their own class. Pure: the grade numbers of the card
// come from the crate (`cohortCardNumbers`).

import { isUpperSchool, type GroupCardNumbers } from './cards';
import { atNiveau } from './cijfer-niveaus';
import { numbersInVak, type Shown, type VakNumbers } from './numbers';
import { classVak, groupPlace, placeHeading, placeKey } from './category-sections';
import { vakkenOf } from './vakken';
import { SCHOOLSOORTEN } from './schoolsoort';
import type { Niveau } from './types';
import { histogramOfAverages, statsOfAverages } from './statistics';

export interface CohortGroup {
  id: string;
  name: string;
  subject?: string;
  vak?: string | null;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  student_ids: (string | number)[];
}

export interface Cohort<G extends CohortGroup = CohortGroup> {
  /** `placeKey` of the category. */
  key: string;
  jaarlaag: string;
  subject: string;
  /** Every class of the cohort, in the order of the cards. */
  groups: G[];
  /** The heading of the category: "Vwo & gymnasium 4 wiskunde A & wiskunde C". */
  title: string;
  /** Distinct students of all classes. */
  studentIds: string[];
}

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

/** The cohort key of a class, or null for an unknown vak (no verzamelkaart). */
export function cohortKey(g: CohortGroup): string | null {
  return classVak(g) === 'unknown' ? null : placeKey(groupPlace(g));
}

/** Rank of the vak in the order of its sectie; an unknown one last. */
function vakRank(g: CohortGroup): number {
  const v = classVak(g);
  const order = vakkenOf(g.subject).map(([key]) => key);
  return v === null ? 0 : order.includes(v) ? order.indexOf(v) + 1 : order.length + 1;
}

/** The order of groups: jaarlaag, sectie, schoolsoort, vak, name (M3 decision 42). */
export function compareGroups(a: CohortGroup, b: CohortGroup): number {
  const sa = soorten(a);
  const sb = soorten(b);
  const soortRank = (first = '') => {
    const i = (SCHOOLSOORTEN as readonly string[]).indexOf(first);
    return i < 0 ? SCHOOLSOORTEN.length : i;
  };
  return (
    String(a.jaarlaag ?? '').localeCompare(String(b.jaarlaag ?? ''), 'nl', {
      numeric: true,
    }) ||
    (a.subject ?? '').localeCompare(b.subject ?? '', 'nl') ||
    soortRank(sa[0]) - soortRank(sb[0]) ||
    sa.join().localeCompare(sb.join(), 'nl') ||
    vakRank(a) - vakRank(b) ||
    a.name.localeCompare(b.name, 'nl', { numeric: true })
  );
}

/**
 * The cohorts of two or more classes among `all` (every class of the year), by key. The title is the
 * heading of the category, `everySectie` as for its section ({@link placeHeading}).
 */
export function cohortsOf<G extends CohortGroup>(
  all: readonly G[],
  { everySectie = false } = {},
): Map<string, Cohort<G>> {
  const byKey = new Map<string, G[]>();
  for (const g of all) {
    const key = cohortKey(g);
    if (key === null) continue;
    byKey.set(key, [...(byKey.get(key) ?? []), g]);
  }
  const out = new Map<string, Cohort<G>>();
  for (const [key, classes] of byKey) {
    if (classes.length < 2) continue;
    const groups = classes.sort(compareGroups);
    const g0 = groups[0]!;
    out.set(key, {
      key,
      jaarlaag: String(g0.jaarlaag ?? ''),
      subject: g0.subject ?? '',
      groups,
      title: placeHeading(groupPlace(g0), everySectie),
      studentIds: [...new Set(groups.flatMap((g) => g.student_ids.map(String)))],
    });
  }
  return out;
}

/**
 * The class each student counts in: the first of `classes` that has them. Two vakken of a
 * combination do not go together (M3 decision 109); where older data still has a student in both,
 * they count once, in the first class.
 */
export function classOfStudents<G extends Pick<CohortGroup, 'student_ids'>>(
  classes: readonly G[],
): Map<string, G> {
  const out = new Map<string, G>();
  for (const g of classes)
    for (const id of g.student_ids) if (!out.has(String(id))) out.set(String(id), g);
  return out;
}

export type CardItem<G extends CohortGroup> =
  { kind: 'cohort'; cohort: Cohort<G> } | { kind: 'group'; group: G };

/**
 * The cards in order: the shown classes sorted per jaarlaag (sectie, schoolsoort, vak, name),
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
 * The card's numbers (decisions 21, 92, 161; M3 decision 53): mean, SD, % onvoldoende and the
 * distribution of the shown year averages of the cohort's students together, each over the vak of
 * their own class, by the crate's `statsOfAverages` and `histogramOfAverages` (as the core does per
 * group). Upper school: the SE averages too. Classes with two averages: both, over every student, one
 * with a single average in both (M6 decision 84).
 */
export function cohortCardNumbers(cohort: Cohort, numbers: VakNumbers): GroupCardNumbers {
  const own = [...classOfStudents(cohort.groups)];
  const upper = isUpperSchool(
    cohort.jaarlaag,
    cohort.groups.flatMap((g) => g.schoolsoort ?? []),
  );
  const numbersOf = own.map(([id, g]) => numbersInVak(numbers, id, classVak(g)));
  const of = (averages: (Shown | null | undefined)[], fmt: VakNumbers['formats']['r']) => {
    const xs = averages.flatMap((s) => (s ? [s.raw] : []));
    const stats = xs.length ? statsOfAverages(xs, fmt) : null;
    return { stats, hist: stats ? histogramOfAverages(xs, fmt) : null };
  };
  const yearOf = (at: Niveau | null) => {
    const year = of(
      numbersOf.map((n) => (atNiveau(n?.perNiveau, at) ?? n)?.average),
      numbers.formats.r,
    );
    return { year: year.stats, yearHistogram: year.hist };
  };
  const se = upper
    ? of(
        numbersOf.map((n) => n?.se),
        numbers.formats.se,
      )
    : { stats: null, hist: null };
  const niveaus = cohort.groups
    .map((g) => numbers.groups[g.id]?.perNiveau?.map((p) => p.niveau) ?? [])
    .find((n) => n.length);
  return {
    ...yearOf(null),
    se: se.stats,
    seHistogram: se.hist,
    ...(niveaus && { perNiveau: niveaus.map((niveau) => ({ niveau, ...yearOf(niveau) })) }),
  };
}

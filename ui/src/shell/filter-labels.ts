// SPDX-License-Identifier: AGPL-3.0-or-later

// The pure part of the filter bar (step 44b): its options, the button labels and the jaarlaag
// match. No DOM, so it has unit tests (filter-labels.test.ts).

import { soortOptions, vakChoices } from '../domain/categories';
import { periodeKeuzes } from '../domain/periodes';
import { sectieKeys, sectieNaam, vakkenOf, vakSchool } from '../domain/vakken';

export interface FilterOption {
  key: string;
  label: string;
}

/** The admin's vak filter: the secties of the school. */
export const sectieOptions = (): FilterOption[] =>
  sectieKeys().map((key) => ({ key, label: sectieNaam(key) }));

/** The vakken of a sectie with several (null: the admin without a vak filter); else none. */
export function vakOptions(sectie: string | null): FilterOption[] {
  const vakken = vakkenOf(sectie);
  return vakken.length > 1 ? vakken.map(([key, vak]) => ({ key, label: vak.naam })) : [];
}

/** "Alle" on top of a radio group; the key of no choice. */
const ALLE: FilterOption = { key: '', label: 'Alle' };

/** With one choice (or none) there is nothing to filter (M3 decision 39). */
const orNone = (options: FilterOption[]): FilterOption[] =>
  options.length > 1 ? [ALLE, ...options] : [];

/**
 * The Schoolsoort choices of a tab (M3 decisions 39, 44): the soorten of the sectie's vakken that
 * the school has, a combination once, and `mixes`, what its items have besides ("Havo / vwo").
 */
export function soortChoices(
  sectie: string | null,
  mixes: readonly (readonly string[])[],
): FilterOption[] {
  const school = vakSchool();
  const taught = new Set(vakkenOf(sectie).flatMap(([, vak]) => vak.schoolsoorten));
  const known = (s: string) => !taught.size || taught.has(s);
  return orNone(
    soortOptions(
      school,
      sectie ?? '',
      (school.schoolsoort ?? []).filter(known),
      mixes.filter((m) => m.every(known)),
    ).map((o) => ({ key: o.soorten.join('+'), label: o.label })),
  );
}

/** The Vak choices of a tab: the vakken of the sectie, combined ones as one (M3 decision 44). */
export function vakFilterChoices(sectie: string | null): FilterOption[] {
  return orNone(
    vakChoices(vakSchool(), sectie ?? '').map((o) => ({ key: o.vakken.join('+'), label: o.label })),
  );
}

export const KLAS_OPTIONS: readonly FilterOption[] = ['1', '2', '3', '4', '5', '6'].map((k) => ({
  key: k,
  label: `Klas ${k}`,
}));

/** The Toetsen Periode filter (user, 2026-12-10): the periodes a test can have, and none. */
const GEEN_PERIODE = 'geen';
const PERIODE_OPTIONS: readonly FilterOption[] = [
  ...['1', '2', '3', '4', '5'].map((k) => ({ key: k, label: `Periode ${k}` })),
  { key: GEEN_PERIODE, label: 'Zonder periode' },
];

/** Every periode on. */
export const allePeriodes = (): Set<string> => new Set(PERIODE_OPTIONS.map((o) => o.key));

/** The options of a school with `n` periodes, and the higher ones that the shown tests have. */
export function periodeOptions(n: number, inGebruik: Iterable<unknown>): readonly FilterOption[] {
  const shown = new Set([...periodeKeuzes(n, inGebruik).map(String), GEEN_PERIODE]);
  return PERIODE_OPTIONS.filter((o) => shown.has(o.key));
}

/**
 * The selection to keep when `shown` are the options. One that is not shown follows the others: on
 * while nothing is filtered, else off, so it does not surprise in a year that does have it.
 */
export const periodeSelectie = (
  shown: readonly FilterOption[],
  on: ReadonlySet<string>,
): Set<string> =>
  shown.every((o) => on.has(o.key))
    ? allePeriodes()
    : new Set(shown.map((o) => o.key).filter((k) => on.has(k)));

/** Whether an opdracht with these periodes of the leerlijn passes the Periode filter (M5.8). */
export const matchesPeriodes = (
  periodes: ReadonlySet<number>,
  selected: ReadonlySet<string> | null,
): boolean =>
  !selected ||
  (periodes.size
    ? [...periodes].some((p) => matchesPeriode(p, selected))
    : selected.has(GEEN_PERIODE));

/** Whether a test with this periode passes the Periode filter. */
export function matchesPeriode(
  periode: string | number | null | undefined,
  selected: ReadonlySet<string>,
): boolean {
  const key = periode == null || periode === '' ? GEEN_PERIODE : String(periode);
  // A periode outside 1-5 (imported data) is not an option: it is never filtered out.
  return selected.has(key) || !PERIODE_OPTIONS.some((o) => o.key === key);
}

/** Whether an item with these jaarlagen passes the Jaarlaag filter; one without always does. */
export function matchesJaarlaag(
  jaarlagen: readonly unknown[] | null | undefined,
  selected: ReadonlySet<string>,
): boolean {
  const jls = (jaarlagen ?? []).map(String);
  return !jls.length || jls.some((jl) => selected.has(jl));
}

/** The "eigen" toggle's label per screen: [off, on]. */
export const EIGEN_LABELS: Partial<Record<string, readonly [string, string]>> = {
  leerlingen: ['Alle leerlingen', 'Eigen leerlingen'],
  groepen: ['Alle groepen', 'Eigen groepen'],
  toetsen: ['Alle toetsen', 'Eigen toetsen'],
  observaties: ['Alle observaties', 'Observaties eigen groepen'],
};

/** The Observatie filter's "Zonder observatie" option (decision 137): opdrachten without one. */
export const ZONDER_OBSERVATIE = '__zonder__';

/** The same of the Onderwerp filter (M5.8). */
export const ZONDER_ONDERWERP = '__zonder__';

/** What the opdrachten on the tab have, for the filters Onderwerp and Periode (M5.8). */
export interface OnderwerpGroepen {
  opties: { id: string; naam: string }[];
  /** The periodes in which the leerlijn has them; none: no Periode filter. */
  periodes: number[];
}

export interface ObservatieOption {
  id: string;
  naam?: string;
  icon?: string;
}

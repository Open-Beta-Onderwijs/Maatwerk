// SPDX-License-Identifier: AGPL-3.0-or-later

// The pure part of the filter bar (step 44b): its options, the button labels and the jaarlaag
// match. No DOM, so it has unit tests (filter-labels.test.ts).

import { sectieKeys, sectieNaam, vakkenOf } from '../domain/vakken';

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

export const KLAS_OPTIONS: readonly FilterOption[] = ['1', '2', '3', '4', '5', '6'].map((k) => ({
  key: k,
  label: `Klas ${k}`,
}));

/** The Toetsen Periode filter (user, 2026-12-10): the periodes a test can have, and none. */
const GEEN_PERIODE = 'geen';
export const PERIODE_OPTIONS: readonly FilterOption[] = [
  ...['1', '2', '3', '4', '5'].map((k) => ({ key: k, label: `Periode ${k}` })),
  { key: GEEN_PERIODE, label: 'Zonder periode' },
];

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

export interface ObservatieOption {
  id: string;
  naam?: string;
  icon?: string;
}

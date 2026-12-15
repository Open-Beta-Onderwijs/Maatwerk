// SPDX-License-Identifier: AGPL-3.0-or-later

// The pure part of the filter bar (step 44b): its options, the button labels and the jaarlaag
// match. No DOM, so it has unit tests (filter-labels.test.ts).

import { VAK_NAMES, WI_VARIANT_NAMES } from '../domain/vakken';

export interface FilterOption {
  key: string;
  label: string;
}

export const VAKKEN_OPTIONS: readonly FilterOption[] = Object.entries(VAK_NAMES).map(
  ([key, label]) => ({ key, label }),
);

/** Wiskunde's jaarlaag filter: onderbouw and the four bovenbouw kinds. */
export const WI_JAARLAAG_OPTIONS: readonly FilterOption[] = [
  { key: 'OB', label: 'Onderbouw' },
  { key: 'WisA', label: WI_VARIANT_NAMES.wisa! },
  { key: 'WisB', label: WI_VARIANT_NAMES.wisb! },
  { key: 'WisC', label: WI_VARIANT_NAMES.wisc! },
  { key: 'WisD', label: WI_VARIANT_NAMES.wisd! },
];
const WIS_KEYS = ['WisA', 'WisB', 'WisC', 'WisD'];

export const KLAS_OPTIONS: readonly FilterOption[] = ['1', '2', '3', '4', '5', '6'].map((k) => ({
  key: k,
  label: `Klas ${k}`,
}));

/** The Toetsen Periode filter (user, 2026-12-10): the periodes a test can have, and none. */
export const GEEN_PERIODE = 'geen';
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

/** The jaarlaag options of a vak (null: the admin without a vak filter). */
export function jaarlaagOptions(subject: string | null): readonly FilterOption[] {
  return subject === 'wi' ? WI_JAARLAAG_OPTIONS : KLAS_OPTIONS;
}

/** "a", "a & b", "a, b & c", with an optional prefix ("Wis A & B"). */
export function listLabel(items: readonly string[], prefix = ''): string {
  if (items.length === 1) return prefix + items[0];
  return prefix + items.slice(0, -1).join(', ') + ' & ' + items[items.length - 1];
}

export function schoolsoortLabel(selected: ReadonlySet<string>, all: readonly string[]): string {
  if (selected.size === all.length) return 'Alle schoolsoorten';
  const arr = all.filter((s) => selected.has(s));
  if (arr.length === 0) return 'Geen schoolsoorten';
  if (arr.length === 1) return arr[0]!;
  if (arr.length === 2) return `${arr[0]} & ${arr[1]}`;
  return `${arr[0]}, ${arr[1]} +${arr.length - 2}`;
}

export function jaarlaagLabel(
  selected: ReadonlySet<string>,
  options: readonly FilterOption[],
): string {
  const wi = options === WI_JAARLAAG_OPTIONS;
  if (selected.size === options.length && options.every((o) => selected.has(o.key))) {
    return wi ? 'Onder- & bovenbouw' : 'Alle jaarlagen';
  }
  if (wi) {
    if (selected.size === 0) return 'Geen';
    const hasOB = selected.has('OB');
    const selWis = WIS_KEYS.filter((k) => selected.has(k));
    if (!hasOB && selWis.length === WIS_KEYS.length) return 'Bovenbouw';
    if (hasOB && selWis.length === 0) return 'Onderbouw';
    const wisStr =
      selWis.length === 0
        ? ''
        : listLabel(
            selWis.map((k) => k.replace('Wis', '')),
            'Wis ',
          );
    return hasOB ? `OB & ${wisStr}` : wisStr;
  }
  const klassen = [...selected].sort((a, b) => Number(a) - Number(b));
  if (klassen.length === 0) return 'Geen klassen';
  return 'Klas ' + listLabel(klassen);
}

/**
 * True when an item with these jaarlagen passes the jaarlaag filter(s). Items without
 * jaarlagen always pass. For wiskunde the OB/WisX filter maps to klas 1-3 / 4-6 and is combined
 * with the Klas 1-6 filter.
 */
export function matchesJaarlaag(
  jaarlagen: readonly unknown[] | null | undefined,
  filter: { wi: boolean; jaarlagen: ReadonlySet<string>; klassen: ReadonlySet<string> },
): boolean {
  const jls = (jaarlagen ?? []).map(String);
  if (jls.length === 0) return true;
  if (!filter.wi) return jls.some((jl) => filter.jaarlagen.has(jl));
  const allowed = new Set<string>();
  if (filter.jaarlagen.has('OB')) ['1', '2', '3'].forEach((k) => allowed.add(k));
  if (WIS_KEYS.some((k) => filter.jaarlagen.has(k))) ['4', '5', '6'].forEach((k) => allowed.add(k));
  return jls.some((jl) => allowed.has(jl) && filter.klassen.has(jl));
}

/** The wiskunde vak codes and the jaarlaag filter keys they stand for (decision 138). */
const WI_VARIANT_KEYS: Readonly<Record<string, string>> = {
  wisob: 'OB',
  wisa: 'WisA',
  wisb: 'WisB',
  wisc: 'WisC',
  wisd: 'WisD',
};

/**
 * Wiskunde's jaarlaag filter for an item with vakken (Opdrachten, Observaties; decision 138): an
 * item that names wiskunde variants matches Onderbouw / Wiskunde A-D on those codes, as Toetsen
 * matches the subcategory, and the Klas 1-6 filter on its jaarlagen. An item without a variant
 * keeps the jaarlaag meaning (Onderbouw = klas 1-3, A-D = klas 4-6).
 */
export function matchesWiskunde(
  vakken: readonly string[] | undefined,
  jaarlagen: readonly unknown[] | null | undefined,
  filter: { jaarlagen: ReadonlySet<string>; klassen: ReadonlySet<string> },
): boolean {
  const keys = (vakken ?? []).flatMap((v) => WI_VARIANT_KEYS[v.toLowerCase()] ?? []);
  if (!keys.length) return matchesJaarlaag(jaarlagen, { wi: true, ...filter });
  const jls = (jaarlagen ?? []).map(String);
  const klasOk = !jls.length || jls.some((jl) => filter.klassen.has(jl));
  return klasOk && keys.some((k) => filter.jaarlagen.has(k));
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

export function observatieLabel(
  selected: ReadonlySet<string> | null,
  options: readonly ObservatieOption[],
): string {
  if (!selected) return 'Alle observaties';
  if (selected.size === 0) return 'Geen observaties';
  if (selected.size === 1) {
    const obs = options.find((o) => selected.has(o.id));
    return `${obs?.icon ?? ''} ${obs?.naam ?? ''}`.trim();
  }
  return `${selected.size} observaties`;
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The periodes of the school (M5 decision 49): 1 to 5, set by the admin under Instellingen ›
// School. What sits in a higher periode keeps it and shows it.

/** The numbers the school can choose from. */
export const PERIODE_AANTALLEN = [1, 2, 3, 4, 5] as const;
/** Without the setting, or with one that this version does not know. */
const STANDAARD = 5;

export const aantalPeriodes = (school: { periodes?: unknown } | null | undefined): number =>
  PERIODE_AANTALLEN.find((n) => n === school?.periodes) ?? STANDAARD;

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);

/** The higher periodes among `waarden` (numbers or text), in order. */
export function hogerePeriodes(n: number, waarden: Iterable<unknown>): number[] {
  const hoger = [...waarden]
    .map((w) => (w === null || w === '' ? NaN : Number(w)))
    .filter((w) => Number.isInteger(w) && w > n);
  return [...new Set(hoger)].sort((a, b) => a - b);
}

/** The periodes to choose from: those of the school, and the higher ones that are in use. */
export const periodeKeuzes = (n: number, inGebruik: Iterable<unknown> = []): number[] => [
  ...range(n),
  ...hogerePeriodes(n, inGebruik),
];

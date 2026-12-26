// SPDX-License-Identifier: AGPL-3.0-or-later

// The periodes of the school (M5 decisions 49 and 134): 1 to 5, set by the admin under
// Instellingen › School. What sits in a higher periode keeps it and shows it.

import type { PeriodeGebruik, PeriodeGebruiken } from './vak-catalogue';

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

const telling = (n: number, een: string, meer: string): string => `${n} ${n === 1 ? een : meer}`;

/** "2 toetsen en 1 PO": what holds a periode; '' when nothing does. */
export const vastInPeriode = (u: PeriodeGebruik | undefined): string =>
  [
    ...(u?.toetsen ? [telling(u.toetsen, 'toets', 'toetsen')] : []),
    ...(u?.po ? [telling(u.po, 'PO', "PO's")] : []),
  ].join(' en ');

/** Why the school cannot go from `van` to `naar` periodes; null when it can. As core refuses it. */
export function verlaagReden(
  van: number,
  naar: number,
  gebruik: PeriodeGebruiken | null,
): string | null {
  if (naar >= van) return null;
  if (!gebruik)
    return 'Maatwerk kan nu niet nagaan in welke periodes toetsen staan. Verlagen kan daarom niet.';
  const vast = range(van)
    .filter((p) => p > naar && vastInPeriode(gebruik[p]))
    .map((p) => `periode ${p}: ${vastInPeriode(gebruik[p])}`);
  return vast.length
    ? `Het aantal periodes kan niet naar ${naar}: er staan toetsen of PO's van dit schooljaar ` +
        `of later in een periode die dan vervalt (${vast.join('; ')}).`
    : null;
}

/** The line under the choice: the lowest number that can be chosen and why; null when all can. */
export function laagsteUitleg(van: number, gebruik: PeriodeGebruiken | null): string | null {
  if (!gebruik) return verlaagReden(van, van - 1, null);
  const vast = Math.max(1, ...range(van).filter((p) => vastInPeriode(gebruik[p])));
  if (vast === 1) return null;
  return (
    `Minder dan ${vast} kan niet: in periode ${vast} ` +
    `${meervoud(gebruik[vast]!.toetsen + gebruik[vast]!.po)} ${vastInPeriode(gebruik[vast])} ` +
    'van dit schooljaar of later.'
  );
}
const meervoud = (n: number): string => (n === 1 ? 'staat' : 'staan');

/** What stays in a periode above `n`, for before the save; null when nothing does. */
export function blijftStaan(n: number, gebruik: PeriodeGebruiken | null): string | null {
  const boven = Object.entries(gebruik ?? {}).flatMap(([p, u]) => (u && Number(p) > n ? [u] : []));
  const som = (k: 'hoofdstukken' | 'eerder') => boven.reduce((t, u) => t + u[k], 0);
  const [hoofdstukken, eerder] = [som('hoofdstukken'), som('eerder')];
  if (!hoofdstukken && !eerder) return null;
  const wat = [
    ...(hoofdstukken ? [telling(hoofdstukken, 'hoofdstuk', 'hoofdstukken')] : []),
    ...(eerder
      ? [`${telling(eerder, 'toets of PO', "toetsen en PO's")} van eerdere schooljaren`]
      : []),
  ];
  const samen = hoofdstukken + eerder;
  return (
    `Boven periode ${n} ${meervoud(samen)} ${wat.join(' en ')}. ` +
    `${samen === 1 ? 'Dat blijft daar staan en blijft' : 'Die blijven daar staan en blijven'} zichtbaar.`
  );
}

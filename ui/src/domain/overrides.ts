// SPDX-License-Identifier: AGPL-3.0-or-later

// The overwritten grade of one student in one toets, for one mark or for two (M6 decisions 51 and
// 79; the file: section 4.4 of M6.2-rules.md). Which one counts is for the grade rules
// (crates/maatwerk-grades/src/grade/marks.rs); here what a change writes.

import type { Niveau, Override } from './types';

/** One overwritten mark, with the calculated grade of that moment. */
export interface MarkOverride {
  cijfer: number;
  berekend: number | null;
}

type Stored = Partial<Override> | null | undefined;

const apartOf = (ov: Stored) => (ov?.apart && typeof ov.apart === 'object' ? ov.apart : undefined);

/** The overwritten mark of a level; `niveau` null: of a toets with one mark. */
export function markOf(ov: Stored, niveau: Niveau | null): MarkOverride | undefined {
  const own = niveau && apartOf(ov) ? apartOf(ov)![niveau] : ov;
  const cijfer = own?.cijfer ?? null;
  return cijfer === null ? undefined : { cijfer, berekend: own!.berekend ?? null };
}

/**
 * `ov` with this mark overwritten, or without (`mark` undefined). Of two marks the other one stays:
 * a grade that counted for both is first copied to it. `niveaus`: the two of the toets.
 */
export function withMark(
  ov: Override | undefined,
  niveau: Niveau | null,
  mark: MarkOverride | undefined,
  niveaus: readonly Niveau[],
): Override | undefined {
  if (!niveau) return mark;
  const apart: NonNullable<Override['apart']> = {};
  for (const n of niveaus) {
    const own = n === niveau ? mark : markOf(ov, n);
    if (own) apart[n] = own;
  }
  return Object.keys(apart).length ? { apart } : undefined;
}

const sameMark = (a: Stored | MarkOverride, b: Stored | MarkOverride) =>
  (a?.cijfer ?? null) === (b?.cijfer ?? null) && (a?.berekend ?? null) === (b?.berekend ?? null);

/** The same overwritten mark of a level. */
export const sameMarkOf = (a: Stored, b: Stored, niveau: Niveau | null): boolean =>
  sameMark(markOf(a, niveau), markOf(b, niveau));

/** The same in the file: the mark of one, and those of every level. */
export const sameOverride = (a: Stored, b: Stored): boolean =>
  sameMark(a, b) &&
  !apartOf(a) === !apartOf(b) &&
  (['vmbo', 'havo', 'vwo'] as const).every((n) => sameMark(apartOf(a)?.[n], apartOf(b)?.[n]));

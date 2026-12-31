// SPDX-License-Identifier: AGPL-3.0-or-later

// The tooltip of an overwritten grade, one text for Scores invoeren and the Toetsoverzicht (M5
// decision 197, step M6.1).

import { formatGrade } from '../domain/format';
import type { TipContent } from './tooltip';

export interface OverriddenGrade {
  calculatedGrade: number | null;
  /** The calculated grade changed since the grade was overwritten. */
  stale: boolean;
  /** The calculated grade at that moment. */
  berekend: number | null;
}

/** `editable`: the grade can be changed right there, so the tooltip says how. */
export function overriddenGradeTip(g: OverriddenGrade, editable: boolean): TipContent {
  const changed = `Let op: het berekende cijfer is gewijzigd sinds het overschrijven (was ${formatGrade(g.berekend)}).`;
  return {
    head: 'Met de hand overschreven cijfer',
    sub: `Berekend cijfer: ${formatGrade(g.calculatedGrade)}`,
    extra: [
      ...(g.stale
        ? [editable ? `${changed} Vul het cijfer opnieuw in om dit te bevestigen.` : changed]
        : []),
      ...(editable ? ['Leegmaken of rechtermuisklik herstelt het berekende cijfer.'] : []),
    ],
    obs: null,
  };
}

/** The same text for a screen reader (`aria-description`). */
export const tipDescription = ({ head, sub, extra = [] }: TipContent): string =>
  [`${head}.`, `${sub}.`, ...extra].join(' ');

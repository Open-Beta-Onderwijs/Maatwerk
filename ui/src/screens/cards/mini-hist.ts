// SPDX-License-Identifier: AGPL-3.0-or-later

// The mini histogram of the exam cards (spec 3.10, 104 x 46) and the Groepen cards (step 46):
// crate bins (step 1) as bars in grade colours with the dashed pass line. Shared by both screens.

import { esc } from '../../utils/html';
import { formatFixed } from '../../domain/format';
import { gradeBarColor } from '../../domain/grade-colors';
import type { Histogram } from '../../domain/statistics';

export interface MiniBar {
  /** Height in px; an empty bin is a 1 px line. */
  height: number;
  /** Hex colour; null for an empty bin (the border colour). */
  color: string | null;
  /** "≥5,5 en <6,5: 3" */
  title: string;
}

/** Height of the mini histogram (spec: 104 × 46). */
export const MINI_HIST_H = 46;

/** The mini histogram of crate bins (step 1), as the exam card draws them; also the Groepen card. */
export function miniBars({ bins, upper, passBin }: Histogram): {
  bars: MiniBar[];
  passPct: number;
} {
  const max = Math.max(1, ...bins);
  const label = (i: number) => (i === upper.length - 1 ? '≤' : '<') + formatFixed(upper[i]!);
  const bars = bins.map((n, i) => ({
    height: n ? Math.round((n / max) * (MINI_HIST_H - 6)) + 2 : 1,
    color: n ? gradeBarColor(0.5 + (i + 0.5)) : null,
    title: `${i ? `≥${formatFixed(upper[i - 1]!)} en ` : ''}${label(i)}: ${n}`,
  }));
  return { bars, passPct: (passBin / bins.length) * 100 };
}

/** The mini histogram's bars, as style data (the CSP): applyStyleData must follow. */
export function miniHistHtml(bars: readonly MiniBar[], passPct: number): string {
  return (
    bars
      .map(
        (b) =>
          `<span class="tcard-bin${b.color ? '' : ' tcard-bin--empty'}" title="${esc(b.title)}" data-h="${b.height}px"${b.color ? ` data-bg="${b.color}"` : ''}></span>`,
      )
      .join('') + `<span class="tcard-pass" data-left="${passPct}%" aria-hidden="true"></span>`
  );
}

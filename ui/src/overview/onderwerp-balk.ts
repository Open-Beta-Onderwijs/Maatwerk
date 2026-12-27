// SPDX-License-Identifier: AGPL-3.0-or-later

// The bar of an onderwerp, in the Toetsoverzicht and the leerlingprofiel (boards 144 A and 145 A).

import type { TopicPoints } from '../domain/statistics';

export const vragenText = (n: number): string => `${n} ${n === 1 ? 'vraag' : 'vragen'}`;

export const pctText = (p: TopicPoints | undefined): string =>
  !p ? '—' : p.pct === 'NVT' ? 'NVT' : `${p.pct}%`;

/** The step of the colour scale of a bar or cell. */
export const trede = (pct: number): string => (pct >= 80 ? 'hoog' : pct >= 55 ? 'midden' : 'laag');

/** Not read aloud: the percentage stands next to it. */
export function balkHtml(p: TopicPoints | undefined): string {
  const bar =
    p && typeof p.pct === 'number'
      ? `<span class="xo-ow__bar xo-ow__bar--${trede(p.pct)}" data-w="${p.pct}%"></span>`
      : '';
  return `<span class="xo-ow__track" aria-hidden="true">${bar}</span>`;
}

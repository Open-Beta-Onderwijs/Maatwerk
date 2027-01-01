// SPDX-License-Identifier: AGPL-3.0-or-later

// The card of the levels (design spec 3.10): badge and title, a bar per level of the taxonomie in its
// colour (2.6) with the percentage above and the letter below: R/T1/T2/I, or those of OBIT or Bloom. A
// level without points shows "NVT" and a 2 px line.

import type { TaxonomieMetNiveaus } from '../domain/grades';
import { niveauStijlen } from '../domain/niveau-stijl';
import { TAXONOMIEEN } from '../domain/taxonomie';
import { esc } from '../utils/html';

/** Bar area height in px; 100 % fills it minus room for the value. */
const AREA = 170;
const ROOM = 30;

export interface RttiCardOptions {
  /** Badge (and anything else before the title) as HTML; the caller escapes it. */
  leadHtml?: string;
  title: string;
  /** Per level from low to high in percent; null where there are no such points. */
  pcts: (number | null)[];
  taxonomie?: TaxonomieMetNiveaus;
  /** Extra classes on the card. */
  className?: string;
}

export function rttiCardHtml({
  leadHtml = '',
  title,
  pcts,
  taxonomie = 'rtti',
  className,
}: RttiCardOptions): string {
  const niveaus = niveauStijlen(taxonomie);
  const bars = niveaus
    .map(({ letter, naam, kleur }, i) => {
      const v = pcts[i];
      const h = v == null ? 2 : Math.max(2, Math.round((v / 100) * (AREA - ROOM)));
      const text = v == null ? 'NVT' : `${v}%`;
      return (
        `<div class="ov-rcard__col" title="${esc(`${letter} ${naam}: ${text}`)}">` +
        `<span class="ov-rcard__v${v == null ? ' ov-rcard__v--nvt' : ''}">${text}</span>` +
        `<div class="ov-rcard__bar ov-rtti--${kleur}" data-h="${h}px"></div></div>`
      );
    })
    .join('');
  const keys = niveaus.map((n) => `<span>${n.letter}</span>`).join('');
  const values = niveaus.map((n, i) => `${n.letter} ${pcts[i] == null ? 'NVT' : `${pcts[i]}%`}`);
  const label = `${TAXONOMIEEN[taxonomie].naam} ${title}: ${values.join(', ')}`;
  const zes = niveaus.length > 4 ? ' ov-rcard--zes' : '';
  return (
    `<div class="ov-card ov-rcard${zes}${className ? ` ${className}` : ''}"><div class="ov-card__head">${leadHtml}<span class="ov-card__title">${esc(title)}</span></div>` +
    `<div class="ov-rcard__bars" role="img" aria-label="${esc(label)}">${bars}</div>` +
    `<div class="ov-rcard__keys">${keys}</div></div>`
  );
}

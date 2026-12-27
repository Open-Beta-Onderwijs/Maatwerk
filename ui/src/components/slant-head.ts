// SPDX-License-Identifier: AGPL-3.0-or-later

// A slanted column heading (styles/slant-head.css), for narrow columns with long names: the rubric
// categories in Scores invoeren of a PO, the onderwerpen in the Toetsoverzicht.

import { esc } from '../utils/html';

/**
 * The content of the `th`. A long name ends in "…", so give the `th` the full text as its title;
 * `before` and `after` (HTML) always stay whole.
 */
export function slantHeadHtml(name: string, { before = '', after = '' } = {}): string {
  const parts = [before, `<span class="slant__name">${esc(name)}</span>`, after];
  return `<div class="slant"><span>${parts.filter(Boolean).join(' ')}</span></div>`;
}

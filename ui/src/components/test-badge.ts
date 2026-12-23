// SPDX-License-Identifier: AGPL-3.0-or-later

// The badge of a test or PO in two halves (M3.4, board 114 B): schoolsoort and jaarlaag light,
// vak letters and number in the colour of its type (design spec 2.5).

import { testBadgeClass, type TestTypeFields } from '../domain/test-type';
import { esc } from '../utils/html';

/** `H4A01-H` as `['H4', 'A01-H']`; a code of another shape is one half (`['', code]`). */
export function badgeHalves(code: string): [pre: string, post: string] {
  const m = /^([A-Z]+\d)([A-Z]*\d{2}(?:-.*)?)$/.exec(code);
  return m ? [m[1]!, m[2]!] : ['', code];
}

/** The badge, with an optional tooltip. The halves are inline: they read as one word. */
export function testBadgeHtml(
  exam: TestTypeFields | null | undefined,
  code: string,
  title?: string,
): string {
  const [pre, post] = badgeHalves(code);
  return (
    `<span class="${testBadgeClass(exam)}"${title ? ` title="${esc(title)}"` : ''}>` +
    `${pre ? `<span class="test-badge__pre">${esc(pre)}</span>` : ''}${esc(post)}</span>`
  );
}

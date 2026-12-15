// SPDX-License-Identifier: AGPL-3.0-or-later

// The notice above a PO rapport: who gets none and why (markup for the rapport modal; the data
// comes from `domain/po-rapport`, review 1.0 n39).

import type { PoRapportSkipped } from '../domain/po-rapport';
import { esc } from '../utils/html';

/** "Lotte Bakker en Daan Jansen": names as one line. */
function names(list: readonly string[]): string {
  return list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} en ${list.at(-1)}`;
}

/** The notice above the rapport: who gets none and why, and groups graded in part (24 n1). */
export function skippedNoticeHtml(s: PoRapportSkipped): string {
  const p = (text: string) => `<p class="rapport-skipped">${text}</p>`;
  const none = (list: string[], why: string) =>
    list.length ? p(`Geen rapport voor ${esc(names(list))}: ${why}`) : '';
  return (
    none(s.unplaced, 'niet ingedeeld in een projectgroep.') +
    none(s.ungraded, 'nog geen cijfer.') +
    none(
      s.otherGroup,
      'beoordeeld in een andere projectgroep. Beoordeel de eigen projectgroep opnieuw via Scores invoeren.',
    ) +
    (s.partial.length
      ? p(
          `Let op: ${esc(names(s.partial))} ${s.partial.length === 1 ? 'is' : 'zijn'} nog niet helemaal beoordeeld. Een categorie zonder score staat in het rapport als —.`,
        )
      : '')
  );
}

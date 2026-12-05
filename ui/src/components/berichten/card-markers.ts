// SPDX-License-Identifier: AGPL-3.0-or-later

// The thread marker on exam/PO and opdracht cards (step 48b, design 5, board 68 variant B): a
// red pill left of ⋮ with a speech bubble and the unread count, "@ 2" when the user is tagged,
// **only when there are unread messages**. A click opens the thread at its place (the message
// menu's way); the card's own click still opens the overview or preview.
//
// Every attempt has its own thread (review 48 M1). A closed stack's Verzamelkaart shows the sum of
// its attempts' unread messages; its click opens the stack, where each attempt card shows its own.
// While the stack is open the Verzamelkaart's pill is hidden (CSS, `.tgrid-cell--open`).

import type { ThreadSummary } from '../../bridge/api';
import { ICONS } from '../../utils/icons';
import { threadList } from './threads';

/** "@ 2" tagged, "2" else (board 68). */
export function markerText(s: Pick<ThreadSummary, 'unread' | 'tagged'>): string {
  return `${s.tagged > 0 ? '@ ' : ''}${s.unread}`;
}

/** "Berichten: 2 ongelezen, je bent getagd". */
export function markerAria(s: Pick<ThreadSummary, 'unread' | 'tagged'>): string {
  return `Berichten: ${s.unread} ongelezen${s.tagged > 0 ? ', je bent getagd' : ''}`;
}

export interface MarkerOptions {
  /** The cards' list. */
  container: HTMLElement;
  /** The ⋮ buttons that get a marker before them. */
  menuSelector: string;
  /** The thread of a ⋮ button's card, or null. */
  threadOf(menuBtn: HTMLElement): string | null;
  /** A marker was clicked. */
  onOpen(row: ThreadSummary): void;
  /**
   * A ⋮ button whose card stands for several threads (a stack's Verzamelkaart): those threads and
   * what its marker's click does. Null for a card of one thread.
   */
  familyOf?(menuBtn: HTMLElement): { threads: readonly string[]; open(): void } | null;
}

/** The Verzamelkaart's tooltip: where the messages are. */
export const FAMILY_TITLE =
  'Berichten bij een van de pogingen: klap de pogingen uit om te zien bij welke';

function pillEl(counts: Pick<ThreadSummary, 'unread' | 'tagged'>, title: string): HTMLElement {
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'ber-card-pill';
  pill.title = title;
  pill.setAttribute('aria-label', markerAria(counts));
  pill.innerHTML = `${ICONS.message}<span>${markerText(counts)}</span>`;
  return pill;
}

/** Draws the markers of `rows` (the user's threads) on the cards in `o.container`. */
export function drawMarkers(o: MarkerOptions, rows: readonly ThreadSummary[]): void {
  const byThread = new Map(rows.map((r) => [r.thread, r]));
  for (const old of o.container.querySelectorAll('.ber-card-pill')) old.remove();
  for (const menu of o.container.querySelectorAll<HTMLElement>(o.menuSelector)) {
    const family = o.familyOf?.(menu);
    if (family) {
      const counts = { unread: 0, tagged: 0 };
      for (const t of family.threads) {
        const r = byThread.get(t);
        counts.unread += r?.unread ?? 0;
        counts.tagged += r?.tagged ?? 0;
      }
      if (counts.unread <= 0) continue;
      const pill = pillEl(counts, FAMILY_TITLE);
      pill.classList.add('ber-card-pill--family');
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        family.open();
      });
      menu.before(pill);
      continue;
    }
    const thread = o.threadOf(menu);
    const row = thread ? byThread.get(thread) : undefined;
    if (!row || row.unread <= 0) continue;
    const pill = pillEl(row, 'Berichten openen');
    pill.addEventListener('click', (e) => {
      e.stopPropagation(); // not the card's own click (overview, preview)
      o.onOpen(row);
    });
    menu.before(pill);
  }
}

/** Reads the user's threads and draws the markers (none for a Gast: the list is empty). */
export async function fillMarkers(o: MarkerOptions): Promise<void> {
  const rows = await threadList().catch(() => null);
  if (rows && o.container.isConnected) drawMarkers(o, rows);
}

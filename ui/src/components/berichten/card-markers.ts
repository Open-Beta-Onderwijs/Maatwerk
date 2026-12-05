// SPDX-License-Identifier: AGPL-3.0-or-later

// The thread marker on exam/PO and opdracht cards (step 48b, design 5, board 68 variant B): a
// red pill left of ⋮ with a speech bubble and the unread count, "@ 2" when the user is tagged,
// **only when there are unread messages**. A click opens the thread at its place (the message
// menu's way); the card's own click still opens the overview or preview.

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
}

/** Draws the markers of `rows` (the user's threads) on the cards in `o.container`. */
export function drawMarkers(o: MarkerOptions, rows: readonly ThreadSummary[]): void {
  const byThread = new Map(rows.map((r) => [r.thread, r]));
  for (const old of o.container.querySelectorAll('.ber-card-pill')) old.remove();
  for (const menu of o.container.querySelectorAll<HTMLElement>(o.menuSelector)) {
    const thread = o.threadOf(menu);
    const row = thread ? byThread.get(thread) : undefined;
    if (!row || row.unread <= 0) continue;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ber-card-pill';
    pill.title = 'Berichten openen';
    pill.setAttribute('aria-label', markerAria(row));
    pill.innerHTML = `${ICONS.message}<span>${markerText(row)}</span>`;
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

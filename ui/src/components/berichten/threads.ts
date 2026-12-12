// SPDX-License-Identifier: AGPL-3.0-or-later

// The user's thread list, read once per change (review 48 M4). `list_threads` scans every
// message file; the button, the card markers, the open pills and the editor all want it after
// the same event. They read it through `threadList()`, which shares one call until something
// changes: a message on disk (the watcher), the user's own read state (another PC of this user)
// or a read in this window. `onThreadsChanged` tells them after the list was invalidated.

import type { ThreadSummary } from '../../bridge/api';
import { Store } from '../../store';
import * as Sync from '../../sync';
import { onRead } from './signals';

let current: Promise<ThreadSummary[]> | null = null;
const listeners = new Set<() => void>();

/** The threads the user reads, newest first; one backend call per change. */
export function threadList(): Promise<ThreadSummary[]> {
  if (!current) {
    const call = window.maatwerk.berichtenThreads();
    current = call;
    // A failed read is not kept: the next caller tries again.
    call.catch(() => {
      if (current === call) current = null;
    });
  }
  return current;
}

/** Drops the shared list (a post, a logout) without telling the listeners. */
export function invalidateThreads(): void {
  current = null;
}

function changed(): void {
  current = null;
  listeners.forEach((l) => l());
}

/** Calls `fn` after every change of the list; returns the unsubscribe. */
export function onThreadsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

Sync.on('bericht', changed);
// Only the user's own read state matters here: a read mark on their other PC (0.47, decision
// 199: `berichten-gelezen/<id>.json`; before the normalise run, the user file; review 54a m2).
Sync.on('berichtGelezen', (ev) => {
  if (ev.id === Store.getActiveUser()?.id) changed();
});
Sync.on('gebruikers', (ev) => {
  if (ev.id === Store.getActiveUser()?.id) changed();
});
onRead(() => changed());

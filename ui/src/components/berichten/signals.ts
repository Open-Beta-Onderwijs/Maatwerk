// SPDX-License-Identifier: AGPL-3.0-or-later

// Small signals between the message button (shell/berichten-button.ts) and the places that show
// a thread (step 48b, design 4): a thread was read here (the button's count drops at once; the
// watcher only reports other machines), and "open this thread when your panel is wired" (the
// menu opened the modal or preview that holds it).

import type { ThreadSummary } from '../../bridge/api';

const READ_EVENT = 'maatwerk:berichten-read';

/** A thread was read in this window. */
export function announceRead(thread: string): void {
  document.dispatchEvent(new CustomEvent(READ_EVENT, { detail: thread }));
}

/** Calls `fn` after every read in this window; returns the unsubscribe. */
export function onRead(fn: (thread: string) => void): () => void {
  const h = (e: Event) => fn(String((e as CustomEvent).detail ?? ''));
  document.addEventListener(READ_EVENT, h);
  return () => document.removeEventListener(READ_EVENT, h);
}

let pending: string | null = null;

/** The next panel or drawer wired for `thread` opens at once. */
export function requestThreadOpen(thread: string): void {
  pending = thread;
}

/** True once, for the panel of the requested thread. */
export function takeThreadOpen(thread: string): boolean {
  if (pending !== thread) return false;
  pending = null;
  return true;
}

/**
 * Drops a request that found no panel (the modal did not open). With `thread`, only that
 * request: a later pick's request stays (review 48 m4, the 8 s timer).
 */
export function clearThreadOpen(thread?: string): void {
  if (thread === undefined || pending === thread) pending = null;
}

let opener: ((row: ThreadSummary) => void) | null = null;

/** The shell registers how a thread opens at its place (screens/berichten-nav.ts). */
export function setThreadOpener(fn: (row: ThreadSummary) => void): void {
  opener = fn;
}

/** Opens a thread at its place (a card marker); the screens need not import the navigation. */
export function openThread(row: ThreadSummary): void {
  opener?.(row);
}

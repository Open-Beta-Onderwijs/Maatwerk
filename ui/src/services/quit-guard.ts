// SPDX-License-Identifier: AGPL-3.0-or-later

// The unsaved-work registry (step 37, review 23 m4, review 1.0 M8): what the window close and
// the logout consult before work of this session is dropped. Three kinds of entry:
//
// - _ask_ (`askBeforeLeaving`): asks on its own and may save (Instellingen's "Wijzigingen
//   opslaan?"); resolving false stops the close.
// - _flush_ (`beforeQuit`): saves what is pending (the score grid's queued saves, Projectgroep
//   beoordelen, the editor); resolves `false` (or throws) when the save did not succeed.
// - _dirty_: every open dialog whose close guard says it holds unsaved input
//   (`components/dialog.ts`, `openModal` and `openDialog` alike).
//
// `confirmUnsavedWork` runs the asks, then the flushes behind "Gegevens opslaan…" (at most
// `QUIT_WAIT_MS`, so a stuck save never keeps the app open unasked), then asks once when a flush
// failed or a dialog is still dirty.

import type { MaatwerkApi } from '../bridge/api';
import { showBusy } from '../components/busy-overlay';
import { confirmDialog, hasDirtyDialog } from '../components/dialog';

export const QUIT_WAIT_MS = 8000;
export const QUIT_TEXT = 'Gegevens opslaan, dan afsluiten…';
export const QUIT_UNSAVED_TEXT =
  'Niet alles is opgeslagen. Sluit je de app nu, dan gaan de laatste wijzigingen verloren.';
export const LOGOUT_TEXT = 'Gegevens opslaan, dan uitloggen…';
export const LOGOUT_UNSAVED_TEXT =
  'Niet alles is opgeslagen. Log je nu uit, dan gaan de laatste wijzigingen verloren.';

/** A task resolves `false` (or throws) when its save did not succeed. */
export type QuitTask = () => Promise<unknown>;
/** Asks (and saves or drops) on its own; resolves true when the teacher may go on. */
export type LeaveAsk = () => Promise<boolean>;

const tasks = new Set<QuitTask>();
const asks = new Set<LeaveAsk>();

/**
 * Runs `task` before the app closes or the teacher logs out, until the returned function removes
 * it.
 */
export function beforeQuit(task: QuitTask): () => void {
  tasks.add(task);
  return () => {
    tasks.delete(task);
  };
}

/**
 * Asks `ask` first when the app closes or the teacher logs out, until the returned function
 * removes it.
 */
export function askBeforeLeaving(ask: LeaveAsk): () => void {
  asks.add(ask);
  return () => {
    asks.delete(ask);
  };
}

/**
 * Runs every task and waits at most `waitMs`. Resolves true when every task succeeded in time,
 * false when one failed (logged, not thrown) or was still running.
 */
export async function runBeforeQuit(waitMs = QUIT_WAIT_MS, text = QUIT_TEXT): Promise<boolean> {
  if (!tasks.size) return true;
  const hide = showBusy(text);
  try {
    const all = Promise.all(
      [...tasks].map((t) =>
        Promise.resolve()
          .then(t)
          .then((r) => r !== false)
          .catch((e: unknown) => {
            console.warn('[quit] save', e);
            return false;
          }),
      ),
    ).then((oks) => oks.every(Boolean));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), waitMs);
    });
    const ok = await Promise.race([all, late]);
    clearTimeout(timer);
    return ok;
  } finally {
    hide();
  }
}

/** Asks the teacher whether to go on although not everything was saved. */
export type AskQuit = () => Promise<boolean>;

const askQuit: AskQuit = () =>
  confirmDialog(QUIT_UNSAVED_TEXT, {
    title: 'Toch afsluiten?',
    okLabel: 'Toch afsluiten',
    cancelLabel: 'Terug naar de app',
    danger: true,
  });

const askLogout: AskQuit = () =>
  confirmDialog(LOGOUT_UNSAVED_TEXT, {
    title: 'Toch uitloggen?',
    okLabel: 'Toch uitloggen',
    cancelLabel: 'Terug naar de app',
    danger: true,
  });

/**
 * The registry's question before this session's work is dropped (the window close, a logout):
 * the asks in turn, then the flushes, then one question when a flush failed or a dialog still
 * holds unsaved input. True when the caller may go on.
 */
export async function confirmUnsavedWork({
  ask = askQuit,
  waitMs = QUIT_WAIT_MS,
  busyText = QUIT_TEXT,
}: { ask?: AskQuit; waitMs?: number; busyText?: string } = {}): Promise<boolean> {
  // A copy: an ask that lets the teacher go removes itself (shell/nav.ts).
  for (const leave of [...asks]) if (!(await leave())) return false;
  const saved = await runBeforeQuit(waitMs, busyText);
  if (saved && !hasDirtyDialog()) return true;
  return ask();
}

/** Before a logout: as the window close, with the logout's texts. */
export function confirmLogout(): Promise<boolean> {
  return confirmUnsavedWork({ ask: askLogout, busyText: LOGOUT_TEXT });
}

/**
 * Called once at start-up: the window closes only after the registry let it (resolving false
 * keeps the window open).
 */
export function installQuitGuard(
  api: Pick<MaatwerkApi, 'onCloseRequested'>,
  ask: AskQuit = askQuit,
  waitMs = QUIT_WAIT_MS,
): void {
  api.onCloseRequested(() => confirmUnsavedWork({ ask, waitMs }));
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// What the teacher hears when a save fails (review 1.0 M9; split from shell/notices.ts): a
// colleague's change, a read-only app, an afgeschermd file, a refusal by the core. Used for the
// saves nobody handled (shell/notices.ts, unhandledrejection) and by `runSave`
// (components/button.ts), which reports the failure itself after restoring the form.

import { userMessage } from '../bridge/errors';
import { fullName } from '../domain/ids';
import { isTamperedError, tamperedNotice } from '../domain/tampered';
import { reportUnexpected } from '../services/problems';
import { READ_ONLY_SAVE_TEXT, isReadOnlyError, noteReadOnly } from '../services/read-only';
import { Store, type StoreError } from '../store';
import { persistentError } from './toast';

const TAMPERED_CHECK_DELAY_MS = 2000;
let tamperedTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Afgeschermde files that do not open (ADR-0012 item 7): the core skips them in lists and
 * refuses saves to them; every user hears which, a moment after the screens that read them
 * (start, a background change, a refused read or save).
 */
export function scheduleTamperedCheck(): void {
  clearTimeout(tamperedTimer);
  tamperedTimer = setTimeout(() => void checkTampered(), TAMPERED_CHECK_DELAY_MS);
}

async function checkTampered(): Promise<void> {
  try {
    const user = Store.getActiveUser();
    if (!user) return;
    const notice = tamperedNotice(await window.maatwerk.tamperedFiles(), !!user.isAdmin);
    if (notice) persistentError(notice);
  } catch (e) {
    console.warn('[tampered]', e);
  }
}

async function conflictText(updatedBy: string | null | undefined): Promise<string> {
  const users = await Store.loadUsers();
  const other = users.find((u) => u.id === updatedBy);
  const door = other ? ` door ${fullName(other)}` : '';
  return `Niet opgeslagen: dit is intussen${door} gewijzigd. Sluit het venster en open het opnieuw.`;
}

/**
 * The reason of a save the core refused that the teacher can act on (an edit lock, step 41; the
 * rubric lock; a score file of another teacher's student; a file in use), else null.
 */
function refusedSaveReason(err: StoreError): string | null {
  if (err.code === 'edit_locked') return typeof err.message === 'string' ? err.message : null;
  if (err.code !== 'save_failed') return null;
  if (typeof err.reason !== 'string' || !err.reason) return null;
  if (err.reason === 'conflict' || err.reason === 'read_only') return null;
  return userMessage(err);
}

/**
 * Shows the message of a refused save that has its own text (a conflict, read-only, an
 * afgeschermd file, a refusal by the core). False for anything else.
 */
export function showRefusedSave(reason: unknown): boolean {
  if (isTamperedError(reason)) {
    scheduleTamperedCheck();
    return true;
  }
  const err = (reason ?? {}) as StoreError;
  // The Store throws `conflict` when saving something another teacher changed after it was
  // opened here. The save is aborted, so the open modal stays as it is.
  if (err.code === 'conflict') {
    void conflictText(err.updatedBy).then(persistentError);
    return true;
  }
  // A save refused because school.json asks for a newer app (PLAN-2 decision 5).
  if (isReadOnlyError(reason)) {
    noteReadOnly();
    persistentError(READ_ONLY_SAVE_TEXT);
    return true;
  }
  const refused = refusedSaveReason(err);
  if (refused) {
    persistentError(`Niet opgeslagen: ${refused}`);
    return true;
  }
  return false;
}

/** A failed save, always reported: its own text, a Dutch text per code, or "onverwacht". */
export function reportSaveError(reason: unknown): void {
  if (showRefusedSave(reason)) return;
  const code = (reason as { code?: unknown } | null)?.code;
  const ownText =
    (typeof code === 'string' && code !== 'internal' && code !== 'unknown') ||
    (reason instanceof Error && reason.name === 'Error' && !!reason.message);
  if (ownText) persistentError(`Niet opgeslagen: ${userMessage(reason)}`);
  // A bug or a failure of the shell: logged, with the general text (services/problems.ts).
  else reportUnexpected(window.maatwerk, persistentError, 'rejection', reason);
}

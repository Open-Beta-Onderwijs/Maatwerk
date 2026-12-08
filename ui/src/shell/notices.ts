// SPDX-License-Identifier: AGPL-3.0-or-later

// What the app tells the teacher without being asked (split from app.js in step 44b): refused
// saves, afgeschermde files that do not open, the admin's data check, the read-only banner and a
// colleague's new exam. `installNotices()` registers the listeners once at start.

import { ADMIN_SETTINGS, rememberSettingsItem } from '../components/settings-menu';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../components/avatar';
import { showReadOnlyBanner } from '../components/read-only-banner';
import { fullName } from '../domain/ids';
import { isTamperedError, tamperedNotice } from '../domain/tampered';
import type { Exam } from '../domain/types';
import { needsAttention } from '../screens/instellingen/gegevens';
import {
  READ_ONLY_SAVE_TEXT,
  isReadOnly,
  isReadOnlyError,
  noteReadOnly,
  onReadOnly,
} from '../services/read-only';
import { Store, type StoreError } from '../store';
import * as Sync from '../sync';
import { esc } from '../utils/html';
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

/**
 * validate-data at start (step 7a, C19): the admin hears about files changed outside Maatwerk
 * and broken data without having to look. Never blocks.
 */
export async function checkDataInBackground(): Promise<void> {
  try {
    const check = await window.maatwerk.validateDataFolder();
    if (!needsAttention(check)) return;
    const changed = check.issues.filter((i) => i.kind === 'stamp').length;
    const errors = check.issues.filter((i) => i.severity === 'error').length;
    const parts = [
      changed
        ? `${changed} ${changed === 1 ? 'bestand' : 'bestanden'} buiten Maatwerk gewijzigd`
        : '',
      errors ? `${errors} ${errors === 1 ? 'fout' : 'fouten'}` : '',
    ].filter(Boolean);
    persistentError(`Gegevenscontrole: ${parts.join(', ')}. Zie Instellingen › Gegevenscontrole.`);
    // The admin's next visit to Instellingen opens that item (review 45 m4).
    rememberSettingsItem(ADMIN_SETTINGS, 'gegevens');
  } catch (e) {
    console.warn('[gegevens]', e);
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
 * rubric lock; a score file of another teacher's student), else null.
 */
function refusedSaveReason(err: StoreError): string | null {
  const text =
    err.code === 'edit_locked' ? err.message : err.code === 'save_failed' ? err.reason : null;
  if (typeof text !== 'string' || !text || text === 'conflict' || text === 'read_only') {
    return null;
  }
  return text;
}

/** Saves nobody handled: a Dutch message instead of "unexpected error". */
function onUnhandledRejection(e: PromiseRejectionEvent): void {
  const reason: unknown = e.reason;
  if (isTamperedError(reason)) {
    e.preventDefault();
    scheduleTamperedCheck();
    return;
  }
  const err = (reason ?? {}) as StoreError;
  // The Store throws `conflict` when saving something another teacher changed after it was
  // opened here. The save is aborted, so the open modal stays as it is.
  if (err.code === 'conflict') {
    e.preventDefault();
    void conflictText(err.updatedBy).then(persistentError);
    return;
  }
  // A save refused because school.json asks for a newer app (PLAN-2 decision 5).
  if (isReadOnlyError(reason)) {
    e.preventDefault();
    noteReadOnly();
    persistentError(READ_ONLY_SAVE_TEXT);
    return;
  }
  const refused = refusedSaveReason(err);
  if (refused) {
    e.preventDefault();
    persistentError(`Niet opgeslagen: ${refused}`);
  }
}

/** A colleague added an exam in the active subject and year: who added what, until clicked. */
async function showExamAddedNotice(exam: Exam, year: string): Promise<void> {
  const creatorId = exam._meta?.createdBy;
  const creator = creatorId ? (await Store.loadUsers()).find((u) => u.id === creatorId) : null;
  let container = document.getElementById('bg-notices');
  if (!container) {
    container = document.createElement('div');
    container.id = 'bg-notices';
    document.body.appendChild(container);
  }
  const schoolsoort = (exam.schoolsoort ?? []).join(' / ');
  const details = [
    `Klas ${exam.jaarlaag}${schoolsoort ? ` ${schoolsoort}` : ''}`,
    exam.periode ? `periode ${exam.periode}` : null,
    year,
  ]
    .filter(Boolean)
    .join(' · ');
  const card = document.createElement('div');
  card.className = 'bg-notice';
  card.setAttribute('role', 'status');
  card.title = 'Klik om te sluiten';
  card.innerHTML = `
    ${avatarHtml(creator ?? {}, { size: 30, className: 'bg-notice-avatar' })}
    <div class="bg-notice-body">
      <div class="bg-notice-title">Nieuwe toets toegevoegd</div>
      <div class="bg-notice-exam">${esc(exam.title)}</div>
      <div class="bg-notice-meta">${esc(details)}</div>
      <div class="bg-notice-meta">door ${esc(creator ? fullName(creator) : 'een collega')}</div>
    </div>
    <button class="bg-notice-close" aria-label="Melding sluiten">✕</button>`;
  card.addEventListener('click', () => card.remove());
  container.appendChild(card);
  void loadAvatarPhotos(card, readPhoto);
}

let installed = false;

export function installNotices(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  // The banner, also when a colleague's newer app raised the minimum while this app runs
  // (review 15 M1): the start status has the versions.
  onReadOnly(async () => {
    try {
      const status = await window.maatwerk.dataFolderStatus();
      showReadOnlyBanner(status.readOnly ?? '?', status.appVersion);
    } catch (e) {
      console.warn('[read-only]', e);
    }
  });

  // A colleague's newer app raised `minAppVersion` (user 2026-12-08): show the banner at once,
  // before this teacher types something that the next save would lose.
  Sync.on('school', () => {
    if (isReadOnly()) return;
    window.maatwerk.dataFolderStatus().then(
      (status) => {
        if (status.readOnly) noteReadOnly();
      },
      (e: unknown) => console.warn('[read-only]', e),
    );
  });

  Sync.on('*', () => scheduleTamperedCheck());
  Sync.on('exam', (ev) => {
    if (ev.kind !== 'added' || !ev.after || !ev.inScope) return;
    const me = Store.getActiveUser();
    if (!me || ev.after._meta?.createdBy === me.id) return;
    void showExamAddedNotice(ev.after, ev.year);
  });
}

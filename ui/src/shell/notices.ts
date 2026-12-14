// SPDX-License-Identifier: AGPL-3.0-or-later

// What the app tells the teacher without being asked (split from app.js in step 44b): refused
// saves, afgeschermde files that do not open, the admin's data check, the read-only banner and a
// colleague's new exam. `installNotices()` registers the listeners once at start.

import { ADMIN_SETTINGS, rememberSettingsItem } from '../components/settings-menu';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../components/avatar';
import { setSaveReporter } from '../components/button';
import { showReadOnlyBanner } from '../components/read-only-banner';
import { fullName } from '../domain/ids';
import type { Exam } from '../domain/types';
import { needsAttention } from '../screens/instellingen/gegevens';
import { isReadOnly, noteReadOnly, onReadOnly } from '../services/read-only';
import { Store } from '../store';
import * as Sync from '../sync';
import { esc } from '../utils/html';
import { reportSaveError, scheduleTamperedCheck, showRefusedSave } from './save-errors';
import { persistentError } from './toast';

export { scheduleTamperedCheck };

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
    persistentError(`Gegevenscontrole: ${parts.join(', ')}. Zie Instellingen › Onderhoud.`);
    // The admin's next visit to Instellingen opens that item (review 45 m4).
    rememberSettingsItem(ADMIN_SETTINGS, 'onderhoud');
  } catch (e) {
    console.warn('[gegevens]', e);
  }
}

/** Saves nobody handled: a Dutch message instead of "unexpected error". */
function onUnhandledRejection(e: PromiseRejectionEvent): void {
  if (showRefusedSave(e.reason)) e.preventDefault();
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
  // runSave and the settings menu report a failed save here (review 1.0 M9).
  setSaveReporter(reportSaveError);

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

// SPDX-License-Identifier: AGPL-3.0-or-later

// "Nieuw in deze versie" (decision 190): after a login on a newer version, the changes since the
// version this user saw last (stored in their own file; a gast's on this PC); again from the
// user menu and Over Maatwerk, there only the versions of the last three months.

import changelogMd from '../changelog/wat-is-nieuw.md?raw';
import { esc } from '../components/dialog';
import {
  compareVersions,
  entriesSince,
  itemHtml,
  parseChangelog,
  recentEntries,
  type ChangelogEntry,
} from '../domain/changelog';
import { savedLastSeenVersion } from '../domain/preferences';
import { openModal } from '../shell/modals';
import { Store, type User } from '../store';

const ENTRIES = parseChangelog(changelogMd);

function entriesHtml(entries: readonly ChangelogEntry[]): string {
  if (!entries.length)
    return '<p class="muted">Er zijn de afgelopen drie maanden geen wijzigingen geweest.</p>';
  return entries
    .map(
      (e) => `
      <section class="wat-is-nieuw__versie">
        <h3>Versie ${esc(e.version)}${e.dateText ? ` <span class="muted">· ${esc(e.dateText)}</span>` : ''}</h3>
        <ul>${e.items.map((i) => `<li>${itemHtml(i)}</li>`).join('')}</ul>
      </section>`,
    )
    .join('');
}

function show(entries: readonly ChangelogEntry[], onClose?: () => void): void {
  openModal({
    title: 'Nieuw in deze versie',
    key: 'wat-is-nieuw',
    size: 'md',
    className: 'dlg--wat-is-nieuw',
    body: `<div class="wat-is-nieuw">${entriesHtml(entries)}</div>`,
    footer: [{ label: 'Sluiten', variant: 'primary', id: 'wat-is-nieuw-ok', onClick: 'close' }],
    onClose,
  });
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** From the user menu or Over Maatwerk: the versions of the last three months. */
export function showRecentChanges(): void {
  show(recentEntries(ENTRIES, __MAATWERK_VERSION__, today()));
}

/** The last version a gast saw on this PC (a gast cannot write a gebruiker file). */
async function gastLastSeen(userId: string): Promise<string | null> {
  const session = (await window.maatwerk.readLocalSession().catch(() => null)) as {
    lastSeenByUser?: Record<string, string>;
  } | null;
  return session?.lastSeenByUser?.[userId] ?? null;
}

async function storeSeen(user: User, gast: boolean, version: string): Promise<void> {
  if (!gast) {
    await Store.savePreferences({ lastSeenVersion: version });
    return;
  }
  const session = ((await window.maatwerk.readLocalSession().catch(() => null)) ?? {}) as Record<
    string,
    unknown
  > & { lastSeenByUser?: Record<string, string> };
  await window.maatwerk.writeLocalSession({
    ...session,
    lastSeenByUser: { ...(session.lastSeenByUser ?? {}), [user.id]: version },
  });
}

/**
 * After a login: the changes since the version this user saw last, once per version. The mock
 * build (e2e) shows it only when a test asks for it (`__maatwerkWatIsNieuw`), so the other tests
 * log in as before.
 */
export async function showChangesAfterLogin(user: User, gast: boolean): Promise<void> {
  if (
    import.meta.env.MODE === 'mock' &&
    !(window as unknown as { __maatwerkWatIsNieuw?: boolean }).__maatwerkWatIsNieuw
  )
    return;
  const current = __MAATWERK_VERSION__;
  const lastSeen = gast ? await gastLastSeen(user.id) : savedLastSeenVersion(user);
  if (lastSeen !== null && compareVersions(lastSeen, current) >= 0) return;
  const entries = entriesSince(ENTRIES, lastSeen, current);
  // Stored at once: a closed app or a second login does not show it again.
  const stored = storeSeen(user, gast, current).catch(() => undefined);
  if (entries.length) show(entries);
  await stored;
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// What the migration to 1.3 changed (M3 decision 87): the notices, and the "Lijst met oude en
// nieuwe toetsnummers" with the notices in it. On the done screen of the migration
// (screens/migration.ts) and later in Instellingen › Snapshots.

import type { MaatwerkApi, MigrationStatus } from '../bridge/api';
import { userMessage } from '../bridge/errors';
import { h } from '../utils/dom';
import { settingsCard } from './instellingen/card';

export type MigrationReport = NonNullable<MigrationStatus['report']>;

/** "1 melding om na te kijken", "12 meldingen om na te kijken", "Geen meldingen". */
export function noticeCount(n: number): string {
  if (!n) return 'Geen meldingen';
  return `${n} ${n === 1 ? 'melding' : 'meldingen'} om na te kijken`;
}

/** The exams whose number changed. */
export const renumbered = (report: MigrationReport) =>
  report.nummers.filter((n) => n.before !== n.after);

/** The notices in a box that scrolls when there are many. */
export function noticeList(meldingen: readonly string[], label: string): HTMLElement {
  return h(
    'div',
    { class: 'migratie-scroll', tabindex: 0, role: 'region', 'aria-label': label },
    h('ul', { class: 'migratie-meldingen' }, ...meldingen.map((m) => h('li', {}, m))),
  );
}

function numberTable(nummers: MigrationReport['nummers']): HTMLElement {
  const head = ['Schooljaar', 'Categorie', 'Toets', 'Oud', 'Nieuw'];
  return h(
    'div',
    { class: 'migratie-scroll', tabindex: 0, role: 'region', 'aria-label': 'Toetsnummers' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, ...head.map((t) => h('th', { scope: 'col' }, t)))),
      h(
        'tbody',
        {},
        ...nummers.map((n) =>
          h(
            'tr',
            {},
            ...[n.year, n.heading, n.title, n.before, n.after].map((t) => h('td', {}, t)),
          ),
        ),
      ),
    ),
  );
}

/** The list to open: the numbers that changed and the notices; `null` without either. */
export function migrationList(report: MigrationReport): HTMLElement | null {
  const nummers = renumbered(report);
  const { meldingen } = report;
  if (!nummers.length && !meldingen.length) return null;
  return h(
    'details',
    { class: 'migratie-list' },
    h('summary', {}, 'Lijst met oude en nieuwe toetsnummers'),
    nummers.length
      ? numberTable(nummers)
      : h('p', { class: 'migratie-note' }, 'Geen enkele toets kreeg een nieuw nummer.'),
    h('p', { class: 'migratie-subhead' }, noticeCount(meldingen.length)),
    meldingen.length > 0 && noticeList(meldingen, 'Meldingen in de lijst'),
  );
}

/** The card in Instellingen › Snapshots; `null` for a folder that started in 1.3. */
export async function migrationCard(
  api: Pick<MaatwerkApi, 'migrationReport'>,
): Promise<HTMLElement | null> {
  const title = 'Bijgewerkt naar Maatwerk 1.3';
  let report: MigrationReport | null;
  try {
    report = await api.migrationReport();
  } catch (e) {
    const { card, body } = settingsCard({ title });
    body.append(h('p', { class: 'hint' }, `De lijst laden is mislukt. ${userMessage(e)}`));
    return card;
  }
  if (!report) return null;
  const { card, body } = settingsCard({
    title,
    line:
      'De oude en nieuwe toetsnummers en de meldingen van het bijwerken. De back-up van ervoor ' +
      `is ${report.backup}.`,
    className: 'inst-migratie',
  });
  body.append(
    migrationList(report) ??
      h('p', { class: 'hint' }, 'Geen enkele toets kreeg een nieuw nummer. Geen meldingen.'),
  );
  return card;
}

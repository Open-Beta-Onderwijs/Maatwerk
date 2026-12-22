// SPDX-License-Identifier: AGPL-3.0-or-later

// The screen of the migration to 1.3 (board 117, M3 decisions 65, 66): shown at start while the
// backend rewrites the data folder, before anyone can log in. Only a folder of 1.2 gets here.

import type { DataCheck, MaatwerkApi, MigrationStatus } from '../bridge/api';
import { userMessage } from '../bridge/errors';
import { hideSplash } from '../shell/splash';
import { h } from '../utils/dom';

const asset = (name: string) => new URL(`../assets/brand/${name}`, import.meta.url).href;

type Api = Pick<
  MaatwerkApi,
  | 'migrationStatus'
  | 'onMigrationChanged'
  | 'migrationCheck'
  | 'migrationOpenFolder'
  | 'restartApp'
  | 'closeApp'
>;
type StepKey = NonNullable<MigrationStatus['step']>;
type Shown = Exclude<MigrationStatus['state'], 'geen'>;

/** Per step: the text once it is done, and before that. */
const STEPS: [StepKey, string, string][] = [
  ['backup', 'Back-up gemaakt', 'Back-up maken'],
  ['vakken', 'Vakken omgezet naar vakcodes', 'Vakken omzetten naar vakcodes'],
  ['toetsen', 'Toetsnummers per categorie', 'Toetsnummers per categorie'],
  ['items', 'Observaties en opdrachten', 'Observaties en opdrachten'],
  ['controle', 'Controle', 'Controle'],
];

const TITLES: Record<Shown, string> = {
  bezig: 'Maatwerk 1.3 werkt de gegevensmap bij',
  klaar: 'De gegevensmap is bijgewerkt',
  wachten: 'Een collega werkt de map al bij',
  fout: 'Bijwerken is niet gelukt',
};

export function migrationText(s: MigrationStatus): string {
  switch (s.state) {
    case 'bezig':
      return (
        'Dit gebeurt één keer. Vakken krijgen hun wettelijke vakcode en toetsen een nieuw nummer ' +
        'per categorie. Daarna opent de map alleen nog met Maatwerk 1.3 of nieuwer; collega’s ' +
        'met een oudere versie zien dat ze moeten bijwerken.'
      );
    case 'klaar':
      return (
        'Alles is omgezet. Nieuwe toetsnummers staan voortaan op de kaarten, in de rapporten en ' +
        'in Berichten.'
      );
    case 'wachten':
      return (
        `Maatwerk op ${s.by ?? 'een andere computer'} is de gegevensmap aan het bijwerken. Dit ` +
        'scherm gaat vanzelf verder als dat klaar is.'
      );
    case 'fout':
      return (
        (s.begun
          ? 'Er is niets kwijt: bij de volgende poging gaat Maatwerk verder waar het was gebleven. '
          : 'Er is nog niets gewijzigd. ') +
        'Los de melding hieronder op en probeer het opnieuw, of vraag de beheerder.'
      );
    default:
      return '';
  }
}

/** How far the whole run is, 0-100: every step counts the same. */
export function migrationPercent(s: MigrationStatus): number {
  const at = STEPS.findIndex(([key]) => key === s.step);
  if (at < 0) return 0;
  const within = s.total ? s.done / s.total : 0;
  return Math.round(((at + within) / STEPS.length) * 100);
}

function stepRows(s: MigrationStatus): HTMLElement[] {
  const at = STEPS.findIndex(([key]) => key === s.step);
  return STEPS.map(([, done, todo], i) => {
    const here = s.state === 'fout' ? 'fout' : 'bezig';
    const state = i < at ? 'klaar' : i === at ? here : 'straks';
    const count = state === 'bezig' && s.total > 1 ? `${s.done} van ${s.total}` : '';
    return h(
      'li',
      { class: 'migratie-step', 'data-state': state, 'aria-current': state === here && 'step' },
      h('span', { class: 'migratie-dot', 'aria-hidden': 'true' }),
      h('span', {}, state === 'klaar' ? done : todo),
      count && h('span', { class: 'migratie-count' }, count),
    );
  });
}

const button = (label: string, primary: boolean, onclick: (b: HTMLButtonElement) => void) =>
  h(
    'button',
    {
      type: 'button',
      class: `btn ${primary ? 'btn--primary' : 'btn--secondary'}`,
      onclick: (e: Event) => onclick(e.currentTarget as HTMLButtonElement),
    },
    label,
  );

/** The counts, the backup and the list of old and new numbers. */
function reportParts(report: NonNullable<MigrationStatus['report']>): HTMLElement[] {
  const changed = report.nummers.filter((n) => n.before !== n.after);
  const cell = (n: number, label: string) =>
    h('div', { class: 'migratie-cell' }, h('b', {}, String(n)), h('span', {}, label));
  const parts: HTMLElement[] = [
    h(
      'div',
      { class: 'migratie-counts' },
      cell(report.groepen, 'groepen'),
      cell(report.toetsen, `toetsen, ${changed.length} met een nieuw nummer`),
      cell(report.observaties, 'observaties'),
      cell(report.opdrachten, 'opdrachten'),
    ),
    h(
      'p',
      { class: 'migratie-note' },
      'De back-up staat in ',
      h('code', {}, `snapshots/${report.backup}`),
      '.',
    ),
  ];
  if (!changed.length) return parts;
  const head = ['Schooljaar', 'Categorie', 'Toets', 'Oud', 'Nieuw'];
  parts.push(
    h(
      'details',
      { class: 'migratie-list' },
      h('summary', {}, 'Lijst met oude en nieuwe toetsnummers'),
      h(
        'div',
        { class: 'migratie-scroll', tabindex: 0, role: 'region', 'aria-label': 'Toetsnummers' },
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, ...head.map((t) => h('th', { scope: 'col' }, t)))),
          h(
            'tbody',
            {},
            ...changed.map((n) =>
              h(
                'tr',
                {},
                ...[n.year, n.heading, n.title, n.before, n.after].map((t) => h('td', {}, t)),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  return parts;
}

/** The result of "Gegevenscontrole" as lines of text. */
export function checkText(check: DataCheck): string {
  const n = check.issues.length;
  const head = `${check.filesChecked} bestanden gecontroleerd, ${n} ${n === 1 ? 'melding' : 'meldingen'}.`;
  return [head, ...check.issues.map((i) => `${i.path}: ${i.message}`)].join('\n');
}

function errorParts(s: MigrationStatus, api: Api): HTMLElement[] {
  const out = h('pre', { class: 'migratie-pre', role: 'status', hidden: true });
  const show = (text: string) => {
    out.hidden = false;
    out.textContent = text;
  };
  const run = (b: HTMLButtonElement, task: () => Promise<void>) => {
    b.disabled = true;
    void task()
      .catch((e: unknown) => show(userMessage(e)))
      .finally(() => {
        b.disabled = false;
      });
  };
  return [
    h('pre', { class: 'migratie-pre' }, s.errors.join('\n')),
    out,
    h(
      'div',
      { class: 'migratie-actions' },
      button('Map openen', false, (b) => run(b, () => api.migrationOpenFolder())),
      button('Gegevenscontrole', false, (b) =>
        run(b, async () => {
          show('Bezig met controleren…');
          show(checkText(await api.migrationCheck()));
        }),
      ),
      button('Opnieuw proberen', true, (b) => run(b, () => api.restartApp())),
    ),
  ];
}

function brand(): HTMLElement {
  return h(
    'div',
    { class: 'migratie-brand' },
    ...(['light', 'dark'] as const).map((theme) =>
      h('img', {
        class: `migratie-wordmark theme-${theme}-only`,
        src: asset(theme === 'light' ? 'maatwerk-wordmark.svg' : 'maatwerk-wordmark-dark.svg'),
        alt: 'Maatwerk',
      }),
    ),
  );
}

/**
 * Follows the migration while the data folder opens: call it before `dataFolderStatus`, which
 * waits for the migration. `finish` ends it: `false` when the folder stays closed (the screen
 * shows why), else `true`, after the teacher has seen the result.
 */
export function watchMigration(
  container: HTMLElement,
  api: Api,
): { finish: () => Promise<boolean> } {
  let shown: MigrationStatus['state'] = 'geen';
  let steps: HTMLElement | null = null;
  let bar: HTMLElement | null = null;
  let onward = () => {};
  const seen = new Promise<void>((resolve) => {
    onward = resolve;
  });

  const progress = (s: MigrationStatus) => {
    steps?.replaceChildren(...stepRows(s));
    if (!bar) return;
    const percent = migrationPercent(s);
    bar.setAttribute('aria-valuenow', String(percent));
    (bar.firstElementChild as HTMLElement).style.width = `${percent}%`;
  };

  const draw = (s: MigrationStatus) => {
    if (s.state === 'geen') return;
    if (s.state === shown) {
      progress(s);
      return;
    }
    const state: Shown = s.state;
    shown = state;
    steps =
      state === 'bezig' || (state === 'fout' && s.step)
        ? h('ol', { class: 'migratie-steps' })
        : null;
    bar =
      state === 'bezig'
        ? h(
            'div',
            {
              class: 'migratie-bar',
              role: 'progressbar',
              'aria-label': 'Voortgang',
              'aria-valuemin': 0,
              'aria-valuemax': 100,
            },
            h('div', {}),
          )
        : null;
    const card = h(
      'section',
      { class: 'migratie-card', 'data-state': state, 'aria-labelledby': 'migratie-title' },
      h(
        'div',
        { role: state === 'fout' ? 'alert' : 'status' },
        h(
          'div',
          { class: 'migratie-head' },
          h('span', { class: 'migratie-icon', 'aria-hidden': 'true' }),
          h('h1', { id: 'migratie-title' }, TITLES[state]),
        ),
        h('p', { class: 'migratie-text' }, migrationText(s)),
      ),
      steps,
      bar,
      bar &&
        h('p', { class: 'migratie-note' }, 'Dit duurt een paar minuten. Sluit Maatwerk niet af.'),
    );
    if (state === 'klaar') {
      if (s.report) card.append(...reportParts(s.report));
      card.append(
        h(
          'div',
          { class: 'migratie-actions' },
          button('Verder naar inloggen', true, () => onward()),
        ),
      );
    }
    if (state === 'wachten')
      card.append(
        h(
          'div',
          { class: 'migratie-actions' },
          button('Afsluiten', false, () => void api.closeApp()),
        ),
      );
    if (state === 'fout') card.append(...errorParts(s, api));
    progress(s);
    container.replaceChildren(
      h(
        'div',
        { class: 'migratie' },
        brand(),
        card,
        h(
          'p',
          { class: 'migratie-note' },
          `Maatwerk ${__MAATWERK_VERSION__} · Gegevensmap: ${s.dataDir}`,
        ),
      ),
    );
    if (state === 'klaar') card.querySelector<HTMLElement>('.btn--primary')?.focus();
    hideSplash();
  };

  const stop = api.onMigrationChanged(draw);
  const now = async (): Promise<MigrationStatus | null> => {
    const s = await api.migrationStatus().catch((e: unknown) => {
      console.warn('[migration]', e);
      return null;
    });
    if (s) draw(s);
    return s;
  };
  void now();

  return {
    async finish() {
      const s = await now();
      stop();
      if (s?.state === 'fout') return false;
      if (s?.state === 'klaar') await seen;
      return true;
    },
  };
}

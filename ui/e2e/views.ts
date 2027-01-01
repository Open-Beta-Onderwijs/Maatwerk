// SPDX-License-Identifier: AGPL-3.0-or-later

// Every screen and modal of the app, reachable on the mock build (tiny
// fixture). Used by the ARIA snapshots and the CSP walkthrough.

import { expect, type Page } from '@playwright/test';
import {
  cardMenu,
  examMenuItem,
  login,
  openExamMenu,
  openOpdrachtEditor,
  seedFiles,
  openSettings,
  toetsTab,
} from './helpers';
import {
  OPDRACHT,
  OPDRACHT_2,
  openOpdrachten,
  openVragen,
  onderwerpenSeed,
  opdrachtenSeed,
  openProfiel,
  openResultaten,
  profielSeed,
  resultatenSeed,
} from './onderwerpen-seed';
import {
  eindtermenSeed,
  gebruikSeed,
  openEindtermen,
  openGebruik,
  VENSTERS,
} from './eindtermen-seed';
import { LEERLIJN_VENSTERS, leerlijnSeed, openLeerlijn } from './leerlijn-seed';
import { poSeed } from './po-seed';

export interface View {
  /** Also the ARIA snapshot's file name. */
  name: string;
  /** Who logs in first: the nat teacher, the admin, or nobody (startup screen). */
  user: 'teacher' | 'admin' | 'none';
  /** What to compare: the whole page or the modal box. */
  target: 'page' | 'modal';
  /** Files to seed before the login (step 22: the PO views; the shared fixture has no PO). */
  seed?(page: Page): Promise<Record<string, unknown>>;
  open(page: Page): Promise<void>;
}

/** Nieuwe praktische opdracht, step 1 filled in (Havo + Vwo, jaarlaag 3, Onderzoeksverslag). */
async function poStep1(p: Page): Promise<void> {
  await screen(p, 'toetsen');
  await p.locator('#btn-add-po').click();
  const d = p.locator('.dlg--po');
  await d.locator('#po-naam').fill('PO Onderzoek valbeweging');
  await d.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await d.locator('.jl-btn[data-jl="3"]').click();
  await d.locator('.per-btn[data-per="2"]').click();
  await d.locator('#po-rubric-host .csel-trigger').click();
  await d.locator('#po-rubric-host .csel-option[data-value="rubric-onderzoek"]').click();
}

export async function screen(page: Page, name: string) {
  await page.locator(`.nav-btn[data-screen="${name}"]`).click();
  await expect(page.locator(`#screen-${name}`)).toHaveClass(/\bactive\b/);
}

async function examMenu(page: Page, item: string, kind = ':not([data-kind="summary"])') {
  await screen(page, 'toetsen');
  await openExamMenu(page, `[data-action="exam-menu"]${kind}`);
  await page.getByRole('menuitem', { name: item }).click();
}

const click =
  (screenName: string, selector: string, nth = 0) =>
  async (page: Page) => {
    await screen(page, screenName);
    await page.locator(selector).nth(nth).click();
  };

const OVERVIEW_TABS = [
  'resultaten',
  'cijferverdeling',
  'boxplots',
  'rtti-analyse',
  'vraaganalyse',
  'observaties',
];

/** What the backend reports in each state of the migration (`MigrationStatus`). */
const MIGRATION = {
  bezig: { state: 'bezig', step: 'toetsen', done: 380, total: 612 },
  wachten: { state: 'wachten', by: 'LOK-214' },
  fout: {
    state: 'fout',
    step: 'backup',
    errors: ['2025-2026/groups/4havo.json: het vak is niet te bepalen'],
  },
  klaar: {
    state: 'klaar',
    report: {
      backup: 'voor-1.3-2026-12-22.zip',
      groepen: 214,
      toetsen: 612,
      observaties: 96,
      opdrachten: 143,
      nummers: [
        {
          year: '2025-2026',
          heading: '4 havo',
          title: 'Krachten',
          before: 'H407',
          after: 'H401',
        },
        { year: '2025-2026', heading: '4 havo', title: 'Golven', before: 'H402', after: 'H402' },
      ],
      // As `migrate_13` writes them (M3 decision 87).
      meldingen: [
        '2025-2026: toets "Krachten" (oud nummer H407) is niet gekoppeld aan groep 4hv1, maar 1 van de 24 leerlingen uit die groep heeft er wel een score voor. Die scores blijven bewaard.',
        'Observatie "Matrix" hoorde bij wiskunde C. De school heeft dat vak niet, dus het is daar weggehaald.',
      ],
    },
  },
};

export const VIEWS: View[] = [
  {
    name: 'startup',
    user: 'none',
    target: 'page',
    open: async (p) => {
      await p.goto('/');
      await p.locator('.subject-card[data-subject="nat"]').click();
    },
  },
  {
    // The splash alone (F-06): no script runs, as before the bundle loads.
    name: 'splash',
    user: 'none',
    target: 'page',
    open: async (p) => {
      await p.route('**/*.js', (r) => r.abort());
      await p.goto('/');
      await p.locator('#splash').waitFor();
    },
  },
  // The migration to 1.3 (M3.2), before login.
  ...(['bezig', 'klaar', 'wachten', 'fout'] as const).map((state): View => ({
    name: `migratie-${state}`,
    user: 'none',
    target: 'page',
    open: async (p) => {
      await p.addInitScript((s) => {
        (window as unknown as { __maatwerkMockMigration: unknown }).__maatwerkMockMigration = s;
      }, MIGRATION[state]);
      await p.goto('/');
      await p.locator(`.migratie-card[data-state="${state}"]`).waitFor();
    },
  })),
  {
    name: 'login-start',
    user: 'none',
    target: 'page',
    open: async (p) => {
      await p.goto('/');
      await p.locator('.login[data-stage="start"]').waitFor();
    },
  },
  {
    name: 'login-pin',
    user: 'none',
    target: 'page',
    open: async (p) => {
      await p.goto('/');
      await p.locator('.subject-card[data-subject="nat"]').click();
      await p.locator('.user-badge[data-user-id="admin"]').click();
      await p.locator('#pin-new').waitFor();
    },
  },
  ...['leerlingen', 'groepen', 'toetsen', 'rubrics', 'observaties', 'opdrachten'].map(
    (name): View => ({
      name: `screen-${name}`,
      user: 'teacher',
      target: 'page',
      open: (p) => screen(p, name),
    }),
  ),
  ...['leerlingen', 'groepen', 'gebruikers'].map((name): View => ({
    name: `admin-${name}`,
    user: 'admin',
    target: 'page',
    open: (p) => screen(p, name),
  })),
  // Step 45: Instellingen is a settings menu; one view per page.
  ...[
    'school',
    'vakken',
    'secties',
    'combinaties',
    'eindtermen',
    'leerlijn',
    'gemiddelden',
    'taxonomieen',
    'snapshots',
    'onderhoud',
    'programma',
  ].map((item): View => ({
    name: `admin-instellingen-${item}`,
    user: 'admin',
    target: 'page',
    open: async (p) => {
      // Gegevenscontrole shows the time of the check: a fixed clock keeps the image stable.
      if (item === 'onderhoud') await p.clock.setFixedTime(new Date(2026, 10, 4, 11, 18));
      await openSettings(p, item);
    },
  })),
  // M5.8: the picker of the column Onderwerpen, with a chip of each kind behind it.
  {
    name: 'modal-toets-onderwerp-kiezen',
    user: 'none',
    target: 'modal',
    seed: (p) =>
      onderwerpenSeed(p, { onderwerpen: { q1: ['ow-h1', 'ow-v1'], q2: ['ow-h6', 'weg'] } }),
    open: async (p) => {
      await openVragen(p);
      await p.locator('.q-ow__plus').first().click();
      await p.locator('.ow-kiezer__groep').first().waitFor();
    },
  },
  // M5.8: the tab and the window with onderwerpen, one of another sectie and an unknown one.
  ...(['screen-opdrachten-onderwerpen', 'modal-opdracht-onderwerpen'] as const).map(
    (name): View => ({
      name,
      user: 'none',
      target: name.startsWith('modal') ? 'modal' : 'page',
      seed: (p) =>
        opdrachtenSeed(p, {
          [OPDRACHT]: {
            vakken: ['1023', '1018'],
            onderwerpen: ['ow-h1', 'ow-v1', 'ow-bio', 'weg'],
          },
          [OPDRACHT_2]: { onderwerpen: ['ow-h2', 'ow-v2', 'ow-h5'] },
        }),
      open: async (p) => {
        await openOpdrachten(p);
        if (!name.startsWith('modal')) return;
        await cardMenu(p.locator(`[data-opd-card="${OPDRACHT}"]`), 'Bewerken');
        await p.locator('.opd-ow .q-chip__weg').first().waitFor();
      },
    }),
  ),
  // M5.5: Eindtermen for a docent (to read), the voorzitter, and its windows.
  {
    name: 'instellingen-eindtermen-docent',
    user: 'teacher',
    target: 'page',
    seed: (p) => eindtermenSeed(p),
    open: (p) => openSettings(p, 'eindtermen'),
  },
  {
    name: 'instellingen-eindtermen-voorzitter',
    user: 'none',
    target: 'page',
    seed: (p) => eindtermenSeed(p),
    open: openEindtermen,
  },
  // M5.8: the names of what uses an onderwerp.
  {
    name: 'instellingen-eindtermen-gebruik',
    user: 'none',
    target: 'page',
    seed: (p) => gebruikSeed(p),
    open: async (p) => {
      await openEindtermen(p);
      await openGebruik(p);
    },
  },
  ...VENSTERS.map(({ naam, min, open }): View => ({
    name: `modal-eindtermen-${naam}`,
    user: 'none',
    target: 'modal',
    seed: (p) => eindtermenSeed(p, min),
    open: async (p) => {
      await openEindtermen(p);
      await open(p);
      await p.locator('.dlg').last().waitFor();
    },
  })),
  // M5.6: the Doorlopende leerlijn, the same three.
  {
    name: 'instellingen-leerlijn-docent',
    user: 'teacher',
    target: 'page',
    seed: (p) => leerlijnSeed(p),
    open: (p) => openSettings(p, 'leerlijn'),
  },
  {
    name: 'instellingen-leerlijn-voorzitter',
    user: 'none',
    target: 'page',
    seed: (p) => leerlijnSeed(p),
    open: openLeerlijn,
  },
  ...LEERLIJN_VENSTERS.map(({ naam, open }): View => ({
    name: `modal-leerlijn-${naam}`,
    user: 'none',
    target: 'modal',
    seed: (p) => leerlijnSeed(p),
    open: async (p) => {
      await openLeerlijn(p);
      await open(p);
      await p.locator('.dlg').last().waitFor();
    },
  })),
  ...(
    [
      ['leerling-edit', click('leerlingen', '[data-action="edit-student"]')],
      ['leerling-csv-year', click('leerlingen', '#btn-import-students')],
      [
        'groep-edit',
        async (p: Page) => {
          await screen(p, 'groepen');
          await cardMenu(p.locator('[data-group-card]').first(), 'Bewerken');
        },
      ],
      ['groep-csv-year', click('groepen', '#btn-import-groups')],
    ] as const
  ).map(([name, open]): View => ({
    name: `admin-modal-${name}`,
    user: 'admin',
    target: 'modal',
    open,
  })),
  {
    name: 'modal-gebruiker',
    user: 'admin',
    target: 'modal',
    open: click('gebruikers', '[data-action="edit-user"][data-id="gebr-1756713600002"]'),
  },
  ...(
    [
      ['groep-leerlingen', click('groepen', '[data-action="open-group"]')],
      ['toets-new', click('toetsen', '#btn-add-exam')],
      [
        'toets-new-vragen',
        async (p: Page) => {
          await click('toetsen', '#btn-add-exam')(p);
          await p.locator('#f-etitle').fill('Toets H5 Licht');
          await p.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
          await p.locator('.jl-btn[data-jl="3"]').click();
          await p.locator('#f-e-next').click();
        },
      ],
      ['toets-edit', (p: Page) => examMenu(p, 'Toets bewerken')],
      ...(['vragen', 'observaties'] as const).map(
        (tab) =>
          [
            `toets-edit-${tab}`,
            async (p: Page) => {
              await examMenu(p, 'Toets bewerken');
              await toetsTab(p, tab);
            },
          ] as const,
      ),
      ['scores', (p: Page) => examMenu(p, 'Scores invoeren')],
      ['rapport', (p: Page) => examMenu(p, 'Rapport genereren')],
      ['opdrachten-genereren', (p: Page) => examMenu(p, 'Opdrachten genereren')],
      [
        'herkansing',
        (p: Page) => examMenu(p, 'Inhaal / herkansing toevoegen', '[data-kind="solo"]'),
      ],
      [
        'verzamelkaart',
        (p: Page) => examMenu(p, 'Verzamelkaart bewerken', '[data-kind="summary"]'),
      ],
      // Step 21: the rubric editor (fixture rubric with bonus and diagnostic categories).
      [
        'rubric-edit',
        async (page: Page) => {
          await click('rubrics', '.rubric-card [data-action="rubric-menu"]')(page);
          await page.getByRole('menuitem', { name: 'Bewerken' }).click();
        },
      ],
      ['rubric-new', click('rubrics', '#btn-add-rubric')],
      ['observatie-edit', click('observaties', '[data-action="edit-obs"]')],
      ['observatie-new', click('observaties', '#btn-add-obs')],
      [
        'opdracht-edit',
        async (p: Page) => {
          await screen(p, 'opdrachten');
          await cardMenu(p.locator('#opdracht-list .icard').first(), 'Bewerken');
        },
      ],
    ] as const
  ).map(([name, open]): View => ({
    name: `modal-${name}`,
    user: 'teacher',
    target: 'modal',
    open,
  })),
  ...OVERVIEW_TABS.map((tab): View => ({
    name: `modal-overzicht-${tab}`,
    user: 'teacher',
    target: 'modal',
    open: async (p) => {
      await click('toetsen', '[data-action="exam-overview"]')(p);
      await p.locator(`.dlg [data-tab="${tab}"]`).click();
    },
  })),
  // M5.9: the tab that needs questions with onderwerpen.
  {
    name: 'modal-overzicht-onderwerpen',
    user: 'none',
    target: 'modal',
    seed: (p) => resultatenSeed(p),
    open: async (p) => {
      await openResultaten(p);
      await p.locator('.xo-ow-table').waitFor();
    },
  },
  ...['cijferverloop', 'analyse'].map((tab): View => ({
    name: `modal-profiel-${tab}`,
    user: 'teacher',
    target: 'modal',
    open: async (p) => {
      // In the class, not the cluster above it: Volgende follows the group (M3 decision 46).
      await click(
        'leerlingen',
        '.cat-sub:has-text("3a nat") + .s-cards [data-action="profile"]',
      )(p);
      await p.locator(`.dlg [data-tab="${tab}"]`).click();
    },
  })),
  // M5.10: the tab that needs questions with onderwerpen, over two school years.
  {
    name: 'modal-profiel-onderwerpen',
    user: 'none',
    target: 'modal',
    seed: (p) => profielSeed(p),
    open: async (p) => {
      await openProfiel(p);
      await p.getByRole('button', { name: 'Onderbouw' }).click();
      await p.locator('.pf-ow-host .xo-ow').first().waitFor();
    },
  },
  // Step 22: a PO on the Toetsen screen (seeded with grades), PO toevoegen and Projectgroepen.
  {
    name: 'screen-toetsen-po',
    user: 'teacher',
    target: 'page',
    seed: (p) => poSeed(p, { scores: true }),
    open: async (p) => {
      await screen(p, 'toetsen');
      await expect(p.locator('[data-exam-card="po-valbeweging"] .tcard-mean b')).toBeVisible();
    },
  },
  { name: 'modal-po-new', user: 'teacher', target: 'modal', open: poStep1 },
  {
    name: 'modal-foto-wijzigen',
    user: 'teacher',
    target: 'modal',
    open: async (p) => {
      await p.locator('#user-badge-btn').click();
      await p.locator('#acc-photo').click();
      await p.locator('.photo-crop__frame').waitFor();
    },
  },
  {
    name: 'modal-po-groepen',
    user: 'teacher',
    target: 'modal',
    seed: (p) => poSeed(p),
    open: async (p) => {
      await poStep1(p);
      await p.locator('#po-next').click();
      const d = p.locator('.dlg--po-groups');
      for (const id of ['900101', '900001'])
        await d.locator(`.po-stu[data-student="${id}"]`).click();
      await d.locator('.po-group-name').first().fill('Valtoren');
      await d.locator('#po-add-group').click();
      await d.locator('.po-stu[data-student="900002"]').click();
      await d.locator('#po-add-group').click();
    },
  },
  // Step 23: the PO score table and a projectgroep's grading (board 18).
  {
    name: 'modal-po-scores',
    user: 'teacher',
    target: 'modal',
    seed: (p) => poSeed(p, { grading: true }),
    open: async (p) => {
      await screen(p, 'toetsen');
      await examMenuItem(p, 'po-valbeweging', 'Scores invoeren');
      await expect(p.locator('.po-sc-row[data-student="900101"] .po-sc-grade')).toHaveText('8,6');
    },
  },
  {
    name: 'modal-po-grade',
    user: 'teacher',
    target: 'modal',
    seed: (p) => poSeed(p, { grading: true }),
    open: async (p) => {
      await screen(p, 'toetsen');
      await examMenuItem(p, 'po-valbeweging', 'Scores invoeren');
      await p.locator('[data-grade-group="pg-1"]').click();
      await expect(p.locator('.dlg--po-grade #po-gr-points')).toContainText('8,3');
    },
  },
  // Step 29c: the PO overview (board 43), every tab; Resultaten also Per projectgroep.
  ...['resultaten', 'groep', 'cijferverdeling', 'boxplot', 'categorieen', 'observaties'].map(
    (tab): View => ({
      name: `modal-po-overzicht-${tab}`,
      user: 'teacher',
      target: 'modal',
      seed: (p) => poSeed(p, { grading: true }),
      open: async (p) => {
        await screen(p, 'toetsen');
        await p.locator('[data-exam-card="po-valbeweging"] .tcard-title').click();
        const d = p.locator('.modal-po-overview');
        await expect(d.locator('.po-ov-table')).toBeVisible();
        if (tab === 'groep') await d.getByRole('button', { name: 'Per projectgroep' }).click();
        else if (tab !== 'resultaten') await d.locator(`[data-tab="${tab}"]`).click();
      },
    }),
  ),
  {
    name: 'exam-menu',
    user: 'teacher',
    target: 'page',
    open: click('toetsen', '[data-action="exam-menu"]'),
  },
  // The user menu (F-17, spec 3.6): a dropdown under the avatar.
  ...(['teacher', 'admin'] as const).map((user): View => ({
    name: `user-menu-${user}`,
    user,
    target: 'page',
    open: async (p) => {
      await p.locator('#user-badge-btn').click();
      await expect(p.locator('#user-menu')).toBeVisible();
    },
  })),
  {
    name: 'editor',
    user: 'teacher',
    target: 'page',
    open: async (p) => {
      await screen(p, 'opdrachten');
      await openOpdrachtEditor(p);
      await expect(p.frameLocator('#editor-frame').locator('.cm-content')).toBeVisible();
    },
  },
];

/** Logs in as the view's user and opens it. */
export async function openView(page: Page, view: View): Promise<void> {
  if (view.seed) await seedFiles(page, await view.seed(page));
  if (view.user === 'teacher') await login(page);
  if (view.user === 'admin') await login(page, 'nat', 'admin');
  await view.open(page);
}

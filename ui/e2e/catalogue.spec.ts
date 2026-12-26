// SPDX-License-Identifier: AGPL-3.0-or-later

// The screen catalogue (step 53b, user 2026-12-09): numbered 1500x1500 screenshots of every
// view, in the order a user meets them, for design reviews (001.png, 002.png, …: a number to
// hand to Claude Design). Mock build of the `school` fixture, light look; the admin for most
// screens, the nat teacher for the docent tabs, a Gast where it looks different. Previews and
// PDFs are real Typst renders: `maatwerk-cli render-serve` on the same synthetic fixture.
//
//   cargo build --release -p maatwerk-cli        (PowerShell)
//   npm run catalogue -w ui                      (all sections, to ~/Pictures/maatwerk-shots/<date>)
//   npm run catalogue -w ui -- --views toetsen,po --out <dir>   (some sections, another folder)
//
// `--views` takes the section tags below (`@toetsen` -> `toetsen`); tools/catalogue.mjs runs
// Playwright with them. Before/after of a step: tools/catalogue-compare.mjs (docs/testing.md).
//
// Not a test: it is not in test:e2e or CI (playwright.catalogue.config.ts). The numbers follow
// the order of the shots below, so a rerun of the same script gives the same numbers; a step
// that fails is logged and skipped, which shifts the numbers after it.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { EXAMS } from './grid-driver';
import {
  cardMenu,
  chooseVak,
  enterPin,
  examMenuItem,
  openMenuAt,
  openSettings,
  readMockJson,
  seedFiles,
  settingsItem,
  TEACHER,
  toetsTab,
  viewSettled,
  withMock,
  withRoles,
} from './helpers';
import { eindtermenSeed, openEindtermen, VENSTERS } from './eindtermen-seed';
import { LEERLIJN_VENSTERS, leerlijnSeed, openLeerlijn } from './leerlijn-seed';
import { PO_ID, poSeed } from './po-seed';
import { bootRenders, realRenders, stopRenderer } from './real-renders';
import { VIEWS } from './views';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const OUT = process.env.CATALOGUE_OUT ?? join(homedir(), 'Pictures', 'maatwerk-shots', today);
/** number -> name, for the report; kept in target/ (the counter survives a worker restart). */
const INDEX = join(ROOT, 'target', 'catalogue-index.txt');
const FAILED = join(ROOT, 'target', 'catalogue-failed.txt');

test.describe.configure({ mode: 'default' });

// Real Typst renders: e2e/real-renders.ts (the `school` fixture, as the build).
test.afterAll(stopRenderer);

// ── Shots ──────────────────────────────────────────────────────────────────────────────────

function nextNumber(): number {
  return existsSync(INDEX) ? readFileSync(INDEX, 'utf8').split('\n').filter(Boolean).length + 1 : 1;
}

/** Waits until the view is still, then saves the next number. */
async function shot(page: Page, name: string): Promise<void> {
  await viewSettled(page).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // pdf.js and the preview panels draw after their data arrives.
  await page.waitForTimeout(350);
  const n = String(nextNumber()).padStart(3, '0');
  await page.screenshot({ path: join(OUT, `${n}.png`), animations: 'disabled', caret: 'hide' });
  const line = `${n}  ${test.info().title} › ${name}\n`;
  appendFileSync(INDEX, line);
  // A copy next to the images: catalogue-compare.mjs pairs before/after shots by name.
  appendFileSync(join(OUT, 'index.txt'), line);
}

/** One step of a section: a failure is logged and the section goes on (Escape closes what is open). */
async function step(
  page: Page,
  label: string,
  fn: () => Promise<void>,
  limitMs = 90_000,
): Promise<void> {
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`step took longer than ${limitMs / 1000} s`)),
          limitMs,
        );
      }),
    ]).finally(() => clearTimeout(timer));
  } catch (e) {
    const msg = String((e as Error).message ?? e).split('\n')[0];
    appendFileSync(FAILED, `${test.info().title} › ${label}: ${msg}\n`);
    // What the page showed when the step failed (target/catalogue-debug/), to fix the step.
    const safe = `${test.info().title}-${label}`.replace(/[^\w-]+/g, '_');
    await page
      .screenshot({ path: join(ROOT, 'target', 'catalogue-debug', `${safe}.png`), timeout: 5_000 })
      .catch(() => {});
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
  }
}

// ── Navigation ─────────────────────────────────────────────────────────────────────────────

const ADMIN = 'admin';

async function boot(page: Page): Promise<void> {
  await bootRenders(page);
}

async function loginAs(page: Page, userId = TEACHER, subject = 'nat'): Promise<void> {
  await boot(page);
  await page.goto('/');
  await chooseVak(page, subject);
  await page.locator(`.user-badge[data-user-id="${userId}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
  await realRenders(page);
  await viewSettled(page);
}

async function screen(page: Page, name: string): Promise<void> {
  await page.locator(`.nav-btn[data-screen="${name}"]`).click();
  await expect(page.locator(`#screen-${name}`)).toHaveClass(/\bactive\b/);
  await viewSettled(page);
}

const dialog = (page: Page): Locator => page.locator('.dlg').filter({ visible: true }).last();

/** Closes the top dialog (its ✕ or Annuleren, else Escape). */
async function closeDialog(page: Page): Promise<void> {
  const d = dialog(page);
  if (!(await d.count())) return;
  const close = d
    .locator(
      '.dlg-close, [aria-label="Sluiten"], button:has-text("Annuleren"), button:has-text("Sluiten")',
    )
    .filter({ visible: true })
    .first();
  if (await close.count()) await close.click();
  else await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  // An "unsaved changes" question: leave without saving.
  const leave = page.getByRole('button', {
    name: /Niet opslaan|Wijzigingen weggooien|Sluiten zonder/,
  });
  if (await leave.filter({ visible: true }).count()) await leave.first().click();
}

/** Shoots every tab ([data-tab]) of the top dialog after the first. */
async function shootTabs(page: Page, prefix: string): Promise<void> {
  const tabs = dialog(page).locator('[data-tab]').filter({ visible: true });
  const n = await tabs.count();
  for (let i = 0; i < n; i++) {
    const tab = tabs.nth(i);
    const name = (await tab.getAttribute('data-tab')) ?? String(i);
    // The tab that is already open was shot with the dialog.
    const open = await tab.evaluate(
      (e) => e.getAttribute('aria-selected') === 'true' || e.classList.contains('active'),
    );
    if (open) continue;
    await tab.click();
    await shot(page, `${prefix} tab ${name}`);
  }
}

async function pick(page: Page, item: string): Promise<void> {
  await page.getByRole('menuitem', { name: item }).filter({ visible: true }).first().click();
}

/** Opens a card's ⋮ menu and picks an item. */
async function cardPick(card: Locator, item: string): Promise<void> {
  await cardMenu(card, item);
}

// ── The catalogue ──────────────────────────────────────────────────────────────────────────

test('reset', { tag: '@reset' }, () => {
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^\d{3}\.png$/.test(f)) rmSync(join(OUT, f));
  writeFileSync(INDEX, '');
  writeFileSync(join(OUT, 'index.txt'), '');
  writeFileSync(FAILED, '');
});

// The start of 1.3 on a 1.2 folder (M3.2): the states of e2e/views.ts.
test('Migratie naar 1.3', { tag: '@migratie' }, async ({ page }) => {
  await boot(page);
  for (const state of ['bezig', 'klaar', 'wachten', 'fout']) {
    await step(page, state, async () => {
      await VIEWS.find((v) => v.name === `migratie-${state}`)?.open(page);
      await shot(page, `Migratie: ${state}`);
      if (state !== 'klaar') return;
      await page.getByText('Lijst met oude en nieuwe toetsnummers').click();
      await shot(page, 'Migratie: klaar, lijst open');
    });
  }
});

test('Start en inloggen', { tag: '@start' }, async ({ page }) => {
  await boot(page);
  await step(page, 'splash', async () => {
    await page.route('**/*.js', (r) => r.abort());
    await page.goto('/');
    await page.locator('#splash').waitFor();
    await shot(page, 'splash');
    await page.unroute('**/*.js');
  });
  await step(page, 'login', async () => {
    await page.goto('/');
    await page.locator('.login[data-stage="start"]').waitFor();
    await shot(page, 'login 1: vak kiezen');
    await chooseVak(page, 'nat');
    await shot(page, 'login 2: gebruiker kiezen');
    await page.locator(`.user-badge[data-user-id="${ADMIN}"]`).click();
    await page.locator('#pin-new').waitFor();
    await shot(page, 'login 3: pincode kiezen (eerste keer)');
    await page.locator('#pin-new').fill('12345');
    await page.locator('#pin-repeat').fill('54321');
    await page.locator('#pin-ok').click();
    await shot(page, 'login 3: pincodes verschillen (fout)');
    await page.locator('#pin-repeat').fill('12345');
    await page.locator('#pin-ok').click();
    await page.locator('#codes-kept').waitFor();
    await shot(page, 'login: herstelcodes (admin, eerste keer)');
  });
  await step(page, 'over', async () => {
    await page.goto('/');
    await page.getByText('Over Maatwerk').click();
    await page.waitForTimeout(400);
    await shot(page, 'Over Maatwerk');
    await page.keyboard.press('Escape');
  });
  await step(page, 'login pin', async () => {
    const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${TEACHER}.json`);
    await seedFiles(page, { [`gebruikers/${TEACHER}.json`]: { ...user, pinHash: 'mock$12345' } });
    await page.goto('/');
    await chooseVak(page, 'nat');
    await page.locator(`.user-badge[data-user-id="${TEACHER}"]`).click();
    await page.locator('#pin-input').waitFor();
    await shot(page, 'login 3: pincode invoeren');
    await page.locator('#pin-input').fill('99999');
    await page.locator('#pin-ok').click();
    await page.waitForTimeout(300);
    await shot(page, 'login 3: verkeerde pincode');
  });
  await step(page, 'login tijdelijke pincode', async () => {
    // M2.1: a second admin with a temporary PIN an admin set.
    const hash = 'mock$24680';
    await seedFiles(page, {
      'gebruikers/gebr-beheer2.json': {
        id: 'gebr-beheer2',
        voornaam: 'Bea',
        tussenvoegsel: '',
        achternaam: 'Beheer',
        afkorting: 'BB',
        kleur: '#0F7F86',
        foto: null,
        vakken: ['nat', 'bio', 'schk', 'wi'],
        isAdmin: true,
        actief: true,
        pinHash: hash,
        pinTemporary: hash,
      },
    });
    await page.goto('/');
    await chooseVak(page, 'nat');
    await shot(page, 'login 2: twee beheerders');
    await page.locator('.user-badge[data-user-id="gebr-beheer2"]').click();
    await page.locator('#pin-input').fill('24680');
    await page.locator('#pin-ok').click();
    await page.locator('#pin-new').waitFor();
    await shot(page, 'login 3: tijdelijke pincode vervangen');
  });
});

test('Docent: Leerlingen', { tag: '@leerlingen' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'leerlingen');
    await shot(page, 'Leerlingen');
  });
  await step(page, 'filters', async () => {
    const box = page.locator('#screen-leerlingen input[type="search"]').first();
    await box.fill('van');
    await page
      .locator('#filter-sidebar .fs-group[data-group="jaarlaag"] label.fs-opt input')
      .first()
      .click();
    await shot(page, 'Leerlingen: filter en zoeken in gebruik');
    await box.fill('xyzzy');
    await shot(page, 'Leerlingen: leeg (niets gevonden)');
    await box.fill('');
  });
  await step(page, 'profiel', async () => {
    await screen(page, 'leerlingen');
    await page.locator('[data-action="profile"]').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Leerlingprofiel');
    await shootTabs(page, 'Leerlingprofiel');
    await closeDialog(page);
  });
});

test('Docent: Groepen', { tag: '@groepen' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'groepen');
    await shot(page, 'Groepen');
  });
  await step(page, 'groepsoverzicht', async () => {
    await page.locator('[data-action="open-group"]').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Groepsoverzicht');
    await shootTabs(page, 'Groepsoverzicht');
    await closeDialog(page);
  });
});

test('Docent: Toetsen', { tag: '@toetsen' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'toetsen');
    await shot(page, 'Toetsen');
  });
  await step(page, 'stack', async () => {
    const toggle = page.locator('[data-action="exam-attempts"]').first();
    await toggle.click();
    await shot(page, 'Toetsen: pogingen uitgeklapt');
    await toggle.click();
  });
  await step(page, 'filters', async () => {
    const box = page.locator('#screen-toetsen input[type="search"]').first();
    await box.fill('H1');
    await shot(page, 'Toetsen: zoeken in gebruik');
    await box.fill('xyzzy');
    await shot(page, 'Toetsen: leeg (niets gevonden)');
    await box.fill('');
  });
  await step(page, 'menu', async () => {
    await openMenuAt(page.locator('[data-action="exam-menu"]:not([data-kind="summary"])').first());
    await shot(page, 'Toetsen: ⋮ menu toets');
    await page.keyboard.press('Escape');
    await openMenuAt(page.locator('[data-action="exam-menu"][data-kind="summary"]').first());
    await shot(page, 'Toetsen: ⋮ menu verzamelkaart');
    await page.keyboard.press('Escape');
  });
  await step(page, 'overzicht', async () => {
    await page.locator('[data-action="exam-overview"]').filter({ hasText: 'H2' }).first().click();
    await dialog(page).waitFor();
    await shot(page, 'Toetsoverzicht');
    await shootTabs(page, 'Toetsoverzicht');
    await closeDialog(page);
  });
  await step(page, 'scores', async () => {
    await examMenuItem(page, EXAMS.h2, 'Scores invoeren');
    await page.locator('.dlg.modal-scores').waitFor();
    await shot(page, 'Scores invoeren');
    await page.locator('#sc-berichten').click();
    const input = page.locator('.sc-ber-side .ber-input');
    await input.click();
    await page.keyboard.type('Vraag 3 is lastig nagekeken, graag even kijken.');
    await page.keyboard.press('Enter');
    await shot(page, 'Scores invoeren: Berichten open');
    await closeDialog(page);
  });
  await step(page, 'rapport', async () => {
    await examMenuItem(page, EXAMS.h2, 'Rapport genereren');
    await expect(page.frameLocator('.rapport-pdf-frame').locator('canvas').first()).toBeVisible({
      timeout: 60_000,
    });
    await shot(page, 'Rapport genereren (echte PDF)');
    await closeDialog(page);
  });
  await step(
    page,
    'opdrachten genereren',
    async () => {
      await examMenuItem(page, EXAMS.h2, 'Opdrachten genereren');
      await dialog(page).waitFor();
      await shot(page, 'Opdrachten genereren');
      const go = dialog(page)
        .getByRole('button', { name: /Genereren/ })
        .filter({ visible: true })
        .last();
      if (await go.isEnabled().catch(() => false)) {
        await go.click();
        await shot(page, 'Opdrachten genereren: bezig');
        // Every student's opdracht is a real Typst compile: this takes a while.
        await expect(dialog(page).getByText('Opdrachten worden gegenereerd')).toBeHidden({
          timeout: 280_000,
        });
        await page.waitForTimeout(2_000);
        await shot(page, 'Opdrachten genereren: resultaat');
      }
      await closeDialog(page);
    },
    300_000,
  );
  await step(page, 'herkansing', async () => {
    await examMenuItem(page, EXAMS.h2, 'Inhaal / herkansing toevoegen');
    await dialog(page).waitFor();
    await shot(page, 'Inhaal / herkansing toevoegen');
    await closeDialog(page);
  });
  await step(page, 'toets bewerken', async () => {
    await examMenuItem(page, EXAMS.h2, 'Toets bewerken');
    await dialog(page).waitFor();
    await shot(page, 'Toets bewerken');
    await toetsTab(page, 'vragen');
    await shot(page, 'Toets bewerken, vragen');
    await closeDialog(page);
  });
  await step(page, 'verzamelkaart', async () => {
    await openMenuAt(page.locator('[data-action="exam-menu"][data-kind="summary"]').first());
    await pick(page, 'Verzamelkaart bewerken');
    await dialog(page).waitFor();
    await shot(page, 'Verzamelkaart bewerken');
    await closeDialog(page);
  });
  await step(page, 'verwijderen', async () => {
    await examMenuItem(page, EXAMS.empty, 'Toets verwijderen');
    await dialog(page).waitFor();
    await shot(page, 'Toets verwijderen: bevestigen');
    await closeDialog(page);
  });
  await step(page, 'toets nieuw', async () => {
    await page.locator('#btn-add-exam').click();
    await dialog(page).waitFor();
    await shot(page, 'Toets toevoegen, stap 1');
    await page.locator('#f-e-next').click();
    await page.waitForTimeout(200);
    await shot(page, 'Toets toevoegen: verplichte velden (fout)');
    await page.locator('#f-etitle').fill('Toets H5 Licht');
    const d = dialog(page);
    for (const sel of [
      '.ss-btn:not([disabled])',
      // Natuurkunde has no groups in klas 1.
      '.jl-btn:not([disabled]):text-is("2")',
      '.per-btn:not([disabled])',
    ]) {
      const b = d.locator(sel).filter({ visible: true }).first();
      if (await b.count()) await b.click();
    }
    await page.locator('#f-e-next').click();
    await page.waitForTimeout(300);
    await shot(page, 'Toets toevoegen, stap 2');
    await closeDialog(page);
  });
});

/** The tabs of M3.5 (header and filters): a sectie with several vakken, one filter on, narrow. */
const LIST_TABS = ['leerlingen', 'groepen', 'toetsen'] as const;
const lastOption = (page: Page, group: string): Locator =>
  page.locator(`#filter-sidebar .fs-group[data-group="${group}"] label.fs-opt input`).last();

for (const [sectie, name, user] of [
  ['wi', 'Wiskunde', TEACHER],
  ['kt', 'Klassieke talen', 'gebr-1756713600004'],
] as const) {
  test(`Docent: tabbladen van ${name}`, { tag: '@filters' }, async ({ page }) => {
    await boot(page);
    await page.goto('/');
    const rel = `gebruikers/${user}.json`;
    const docent = await readMockJson<object>(page, rel);
    await seedFiles(page, { [rel]: { ...docent, vakken: ['nat', sectie] } });
    await loginAs(page, user, sectie);
    for (const tab of LIST_TABS) {
      await step(page, tab, async () => {
        await screen(page, tab);
        await shot(page, `${name}: ${tab}`);
        await lastOption(page, 'subvak').click();
        await lastOption(page, 'eigen').click();
        await shot(page, `${name}: ${tab}, filters in gebruik`);
        await page.locator('.screen.active .filter-row .filter-clear').click();
        await page.locator('#filter-sidebar [data-group="eigen"] input').first().click();
      });
    }
  });
}

test('Docent: tabbladen in een smal venster', { tag: '@filters' }, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await loginAs(page);
  for (const tab of LIST_TABS) {
    await step(page, tab, async () => {
      await screen(page, tab);
      await shot(page, `Smal venster: ${tab}`);
      await page.locator('#btn-filters').click();
      await lastOption(page, 'jaarlaag').click();
      await shot(page, `Smal venster: ${tab}, filters open`);
      await page.keyboard.press('Escape');
    });
  }
});

test('Docent: Praktische opdracht (PO)', { tag: '@po' }, async ({ page }) => {
  await boot(page);
  await page.goto('/');
  // Students of 3a and 3b, whose docent grades them.
  const members = ['900201', '900226', '900202', '900227'] as const;
  await seedFiles(page, await poSeed(page, { grading: true, members }));
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'toetsen');
    await page.locator(`[data-exam-card="${PO_ID}"]`).scrollIntoViewIfNeeded();
    await shot(page, 'Toetsen met PO-kaart');
  });
  await step(page, 'menu', async () => {
    await openMenuAt(page.locator(`[data-action="exam-menu"][data-id="${PO_ID}"]`).first());
    await shot(page, 'PO: ⋮ menu');
    await page.keyboard.press('Escape');
  });
  await step(page, 'overzicht', async () => {
    await page.locator(`[data-exam-card="${PO_ID}"] .tcard-title`).click();
    await dialog(page).waitFor();
    await shot(page, 'PO-overzicht');
    await shootTabs(page, 'PO-overzicht');
    const per = dialog(page).getByRole('button', { name: 'Per projectgroep' });
    if (await per.count()) {
      await per.click();
      await shot(page, 'PO-overzicht: per projectgroep');
    }
    await closeDialog(page);
  });
  await step(page, 'scores', async () => {
    await examMenuItem(page, PO_ID, 'Scores invoeren');
    await dialog(page).waitFor();
    await shot(page, 'PO: scores');
    await page.locator('[data-grade-group]').first().click();
    await page.locator('.dlg--po-grade').waitFor();
    await shot(page, 'PO beoordelen (projectgroep)');
    await closeDialog(page);
    await closeDialog(page);
  });
  await step(page, 'rapport', async () => {
    await examMenuItem(page, PO_ID, 'Rapport genereren');
    await expect(page.frameLocator('.rapport-pdf-frame').locator('canvas').first()).toBeVisible({
      timeout: 60_000,
    });
    await shot(page, 'PO-rapport (echte PDF)');
    await closeDialog(page);
  });
  await step(page, 'po bewerken', async () => {
    await examMenuItem(page, PO_ID, 'Toets bewerken').catch(async () => {
      await page.keyboard.press('Escape');
      await examMenuItem(page, PO_ID, 'PO bewerken');
    });
    await dialog(page).waitFor();
    await shot(page, 'PO bewerken');
    await closeDialog(page);
  });
  await step(page, 'po nieuw', async () => {
    await screen(page, 'toetsen');
    await page.locator('#btn-add-po').click();
    const d = page.locator('.dlg--po');
    await d.waitFor();
    await shot(page, 'PO toevoegen, stap 1');
    await d.locator('#po-naam').fill('PO Onderzoek valbeweging 2');
    await d.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
    await d.locator('.jl-btn[data-jl="3"]').click();
    await d.locator('.per-btn[data-per="2"]').click();
    await d.locator('#po-rubric-host .csel-trigger').click();
    await shot(page, 'PO toevoegen: rubric kiezen');
    await d.locator('#po-rubric-host .csel-option').first().click();
    await d.locator('#po-next').click();
    const g = page.locator('.dlg--po-groups');
    await g.waitFor();
    await shot(page, 'PO toevoegen, stap 2: projectgroepen');
    await g.locator('.po-stu').first().click();
    await g.locator('.po-stu').nth(1).click();
    await g.locator('.po-group-name').first().fill('Valtoren');
    await g.locator('#po-add-group').click();
    await shot(page, 'PO toevoegen, stap 2: een groep gemaakt');
    await closeDialog(page);
    await closeDialog(page);
  });
});

test('Docent: Rubrics', { tag: '@rubrics' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'rubrics');
    await shot(page, 'Rubrics');
  });
  await step(page, 'preview', async () => {
    await page.locator('#screen-rubrics [data-action="preview"]').first().click();
    await page.waitForTimeout(800);
    await shot(page, 'Rubrics: voorbeeldpaneel (echte render)');
  });
  await step(page, 'menu', async () => {
    await openMenuAt(page.locator('#screen-rubrics [data-action="rubric-menu"]').first());
    await shot(page, 'Rubrics: ⋮ menu');
    await page.keyboard.press('Escape');
  });
  await step(page, 'bewerken', async () => {
    await openMenuAt(page.locator('#screen-rubrics [data-action="rubric-menu"]').first());
    await pick(page, 'Bewerken');
    await dialog(page).waitFor();
    await shot(page, 'Rubric bewerken');
    const ber = dialog(page)
      .getByRole('button', { name: /Berichten/ })
      .first();
    if (await ber.count()) {
      await ber.click();
      await page.waitForTimeout(300);
      await shot(page, 'Rubric bewerken: Berichten open');
    }
    await closeDialog(page);
  });
  await step(page, 'afdrukken', async () => {
    await openMenuAt(page.locator('#screen-rubrics [data-action="rubric-menu"]').first());
    await pick(page, 'Afdrukken');
    await page.waitForTimeout(1500);
    await shot(page, 'Rubric afdrukken');
    await closeDialog(page);
  });
  await step(page, 'nieuw', async () => {
    await page.locator('#btn-add-rubric').click();
    await dialog(page).waitFor();
    // Opslaan stays disabled while the rubric is invalid: no separate error shot.
    await shot(page, 'Rubric toevoegen');
    await closeDialog(page);
  });
});

test('Docent: Observaties', { tag: '@observaties' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'screen', async () => {
    await screen(page, 'observaties');
    await shot(page, 'Observaties');
  });
  await step(page, 'menu', async () => {
    await openMenuAt(page.locator('#screen-observaties button[aria-label="Meer acties"]').first());
    await shot(page, 'Observaties: ⋮ menu');
    await page.keyboard.press('Escape');
  });
  await step(page, 'bewerken', async () => {
    await page.locator('[data-action="edit-obs"]').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Observatie bewerken');
    await closeDialog(page);
  });
  await step(page, 'nieuw', async () => {
    await page.locator('#btn-add-obs').click();
    await dialog(page).waitFor();
    await shot(page, 'Observatie toevoegen');
    await dialog(page)
      .getByRole('button', { name: /Opslaan|Toevoegen/ })
      .last()
      .click();
    await page.waitForTimeout(250);
    await shot(page, 'Observatie toevoegen: verplichte velden (fout)');
    await closeDialog(page);
  });
  // No delete shot: Verwijderen is disabled for every observatie of the fixture (in use or not
  // the teacher's own); the toets and opdracht delete dialogs show the confirm.
});

test('Docent: Opdrachten', { tag: '@opdrachten' }, async ({ page }) => {
  await loginAs(page);
  const first = () => page.locator('#opdracht-list .icard').first();
  await step(page, 'screen', async () => {
    await screen(page, 'opdrachten');
    await shot(page, 'Opdrachten');
  });
  await step(page, 'filters', async () => {
    const box = page.locator('#screen-opdrachten input[type="search"]').first();
    await box.fill('xyzzy');
    await shot(page, 'Opdrachten: leeg (niets gevonden)');
    await box.fill('');
  });
  await step(page, 'preview', async () => {
    await page.locator('#screen-opdrachten [data-action="preview"]').first().click();
    await page.waitForTimeout(1500);
    await shot(page, 'Opdrachten: voorbeeldpaneel (echte render)');
  });
  await step(page, 'menu', async () => {
    await openMenuAt(first().getByRole('button', { name: 'Meer acties' }));
    await shot(page, 'Opdrachten: ⋮ menu');
    await page.keyboard.press('Escape');
  });
  await step(page, 'bewerken', async () => {
    await cardPick(first(), 'Bewerken');
    await dialog(page).waitFor();
    await shot(page, 'Opdracht bewerken');
    await closeDialog(page);
  });
  await step(page, 'afdrukken', async () => {
    await cardPick(first(), 'Afdrukken');
    await dialog(page).waitFor();
    await page.waitForTimeout(1000);
    await shot(page, 'Opdracht afdrukken');
    await closeDialog(page);
  });
  await step(page, 'kopiëren', async () => {
    await cardPick(first(), 'Kopiëren');
    await page.locator('.toast').first().waitFor();
    await shot(page, 'Opdracht gekopieerd: melding (toast)');
  });
  /** One toast per shot: the earlier ones fade first. */
  const noToasts = () => expect(page.locator('.toast')).toHaveCount(0, { timeout: 20_000 });
  await step(page, 'fout', async () => {
    await noToasts();
    await withMock(page, (m) => m.fail('writeJson', 'opdrachten/'));
    await cardPick(first(), 'Kopiëren');
    await page.locator('.toast-error').first().waitFor();
    await shot(page, 'Foutmelding (toast)');
    await withMock(page, (m) => m.clearFaults());
  });
  await step(page, 'versie', async () => {
    await noToasts();
    // The item's name includes its description ("Deze opdracht wordt Versie A; …").
    await first().getByRole('button', { name: 'Meer acties' }).click();
    await page.getByRole('menuitem', { name: /^Versie toevoegen/ }).click();
    await page.waitForTimeout(500);
    await closeDialog(page);
    await shot(page, 'Opdrachten: versiegroep');
    const pill = page.locator('#opdracht-list [data-action="versions"]').first();
    if (await pill.count()) {
      await expect(async () => {
        if ((await pill.getAttribute('aria-expanded')) !== 'true') await pill.click();
        await expect(pill).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 });
      }).toPass({ timeout: 10_000 });
      await shot(page, 'Opdrachten: versies uitgeklapt');
    }
  });
  await step(page, 'verwijderen', async () => {
    await cardPick(first(), 'Verwijderen');
    await dialog(page).waitFor();
    await shot(page, 'Opdracht verwijderen: bevestigen');
    await closeDialog(page);
  });
  await step(page, 'nieuw', async () => {
    await page.locator('#btn-add-opdracht').click();
    await dialog(page).waitFor();
    await shot(page, 'Opdracht toevoegen');
    await dialog(page)
      .getByRole('button', { name: /Opslaan|Toevoegen|Aanmaken/ })
      .last()
      .click();
    await page.waitForTimeout(250);
    await shot(page, 'Opdracht toevoegen: verplichte velden (fout)');
    await closeDialog(page);
  });
});

test('Docent: Editor en AI-assistent', { tag: '@editor' }, async ({ page }) => {
  await loginAs(page);
  await withMock(
    page,
    (m, g) => m.ai.saveSettings(g, { enabled: true, timeLimitMinutes: 5, noticeSeen: true }),
    TEACHER,
  );
  const frame = page.frameLocator('#editor-frame');
  await step(page, 'editor', async () => {
    await screen(page, 'opdrachten');
    await cardPick(page.locator('#opdracht-list .icard').first(), 'Openen in de editor');
    await expect(frame.locator('.cm-content')).toBeVisible();
    await expect(frame.locator('.svg-page').first()).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    await shot(page, 'Editor (echte preview)');
  });
  await step(page, 'editor fout', async () => {
    await frame.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n#oeps(');
    await page.waitForTimeout(1500);
    await shot(page, 'Editor: compileerfout');
    // Remove the line again (the editor may have closed the bracket).
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Home');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await expect(frame.locator('.cm-content')).not.toContainText('#oeps');
    await page.waitForTimeout(1500);
  });
  await step(page, 'editor berichten', async () => {
    // The BERICHT button in the editor's right rail.
    const ber = frame.locator('.ber-rail-btn');
    await ber.click();
    await page.waitForTimeout(400);
    await shot(page, 'Editor: Berichten open');
    await ber.click();
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await step(page, 'ai leeg', async () => {
    await frame.getByRole('button', { name: 'Claude Code', exact: true }).click();
    await expect(
      frame.getByRole('heading', { name: 'Waar kan Claude Code mee helpen?' }),
    ).toBeVisible();
    await shot(page, 'AI-assistent: leeg gesprek');
  });
  await step(page, 'ai run', async () => {
    await withMock(page, (m) => {
      m.ai.stepDelayMs = 1500;
    });
    await panel
      .getByRole('textbox', { name: 'Bericht' })
      .fill('Voeg een vraag over valversnelling toe');
    await panel.getByRole('button', { name: 'Versturen' }).click();
    await expect(panel.locator('.ai-status-card')).toBeVisible();
    await shot(page, 'AI-assistent: bezig');
    await expect(panel.locator('.ai-diff-card')).toContainText('Voorstel', { timeout: 30_000 });
    await shot(page, 'AI-assistent: voorstel');
    await panel.locator('.ai-diff-card').getByRole('button', { name: 'Bekijken' }).click();
    await expect(frame.getByRole('dialog', { name: 'Voorstel van Claude Code' })).toBeVisible();
    await page.waitForTimeout(1000);
    await shot(page, 'AI-assistent: voorstel bekijken');
    await page.keyboard.press('Escape');
    await panel.locator('.ai-diff-card').getByRole('button', { name: 'Toepassen' }).click();
    await shot(page, 'AI-assistent: toegepast');
  });
  // No "unsaved changes" shot: the editor saves as you type.
});

test('Docent: gebruikersmenu', { tag: '@gebruikersmenu' }, async ({ page }) => {
  await loginAs(page);
  await step(page, 'menu', async () => {
    await page.locator('#user-badge-btn').click();
    await expect(page.locator('#user-menu')).toBeVisible();
    await shot(page, 'Gebruikersmenu (docent)');
  });
  for (const [id, name] of [
    ['#acc-photo', 'Foto wijzigen'],
    ['#acc-pin', 'Pincode wijzigen'],
    ['#acc-ai', 'AI-instellingen'],
  ] as const) {
    await step(page, name, async () => {
      if (!(await page.locator('#user-menu').isVisible()))
        await page.locator('#user-badge-btn').click();
      await page.locator(id).click();
      await page.waitForTimeout(400);
      await shot(page, name);
      await closeDialog(page);
    });
  }
  await step(page, 'berichten-nav', async () => {
    const b = page
      .locator('#topbar')
      .getByRole('button', { name: /Berichten/ })
      .first();
    if (await b.count()) {
      await b.click();
      await page.waitForTimeout(400);
      await shot(page, 'Berichten (bovenbalk)');
      await page.keyboard.press('Escape');
    }
  });
});

test('Admin: tabbladen en modals', { tag: '@admin' }, async ({ page }) => {
  await loginAs(page, ADMIN);
  await step(page, 'leerlingen', async () => {
    await screen(page, 'leerlingen');
    await shot(page, 'Admin: Leerlingen');
    await page.locator('[data-action="edit-student"]').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Leerling bewerken');
    await dialog(page).locator('input[type="text"]').first().fill('');
    await dialog(page)
      .getByRole('button', { name: /Opslaan/ })
      .last()
      .click();
    await page.waitForTimeout(250);
    await shot(page, 'Leerling bewerken: verplicht veld (fout)');
    await closeDialog(page);
    await page.locator('#btn-add-student').click();
    await dialog(page).waitFor();
    await shot(page, 'Leerling toevoegen');
    await closeDialog(page);
  });
  await step(page, 'leerling verwijderen', async () => {
    // Most students have grades, which disables their trash button: take one that can go.
    const del = page.locator('[data-action="del-student"]:not([disabled])').first();
    if (!(await del.count())) return;
    await del.scrollIntoViewIfNeeded();
    await del.click();
    await dialog(page).waitFor();
    await shot(page, 'Leerling verwijderen: bevestigen');
    await closeDialog(page);
  });
  await step(page, 'leerlingen csv', async () => {
    await page.locator('#btn-import-students').click();
    await dialog(page).waitFor();
    await shot(page, 'Leerlingen CSV importeren');
    await closeDialog(page);
  });
  await step(page, 'groepen', async () => {
    await screen(page, 'groepen');
    await shot(page, 'Admin: Groepen');
    const wiskunde = page.locator('#filter-sidebar [data-group="vak"] input[value="wi"]');
    await wiskunde.check();
    await shot(page, 'Admin: Groepen van één sectie');
    await page.locator('#filter-sidebar [data-group="vak"] input').first().check();
    await openMenuAt(page.locator('[data-action="group-menu"]').first());
    await shot(page, 'Admin: Groepen ⋮ menu');
    await pick(page, 'Bewerken');
    await dialog(page).waitFor();
    await shot(page, 'Groep bewerken');
    await closeDialog(page);
    await page.locator('#btn-add-group').click();
    await dialog(page).waitFor();
    await shot(page, 'Groep toevoegen');
    await closeDialog(page);
    await page.locator('#btn-import-groups').click();
    await dialog(page).waitFor();
    await shot(page, 'Groepen CSV importeren');
    await closeDialog(page);
    await page.locator('#btn-import-group-assignment').click();
    await dialog(page).waitFor();
    await shot(page, 'Groepsindeling CSV importeren');
    await closeDialog(page);
  });
  await step(page, 'opdrachten', async () => {
    await screen(page, 'opdrachten');
    await shot(page, 'Admin: Opdrachten');
  });
  await step(page, 'gebruikers', async () => {
    await screen(page, 'gebruikers');
    await shot(page, 'Admin: Gebruikers');
    await page.locator('[data-action="edit-user"]').nth(1).click();
    await dialog(page).waitFor();
    await shot(page, 'Gebruiker bewerken');
    await closeDialog(page);
    await page.locator('#btn-add-user').click();
    await dialog(page).waitFor();
    await shot(page, 'Gebruiker toevoegen');
    await closeDialog(page);
    await page.locator('#btn-import-users').click();
    await dialog(page).waitFor();
    await shot(page, 'Gebruikers importeren');
    await closeDialog(page);
    await page.locator('[data-action="change-pin"]').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Pincode wijzigen (admin)');
    await closeDialog(page);
    await page.locator('[data-action="toggle-user"]').first().click();
    await page.waitForTimeout(300);
    await shot(page, 'Gebruiker deactiveren');
    await closeDialog(page);
  });
  await step(page, 'beheerders', async () => {
    // M2.1: Beheerder toevoegen, two admins, another admin's temporary PIN.
    await page.locator('#btn-add-admin').click();
    await dialog(page).waitFor();
    await shot(page, 'Beheerder toevoegen');
    await page.locator('#f-uvoornaam').fill('Bea');
    await page.locator('#f-uachter').fill('Beheer');
    await page.locator('#f-uafkorting').fill('BB');
    await page.locator('#f-upin').fill('24680');
    await page.locator('#f-upin-repeat').fill('24680');
    await page.locator('#f-u-save').click();
    await page.locator('.gebruiker-card', { hasText: 'Bea Beheer' }).waitFor();
    await shot(page, 'Admin: Gebruikers met twee beheerders');
    await page
      .locator('.gebruiker-card', { hasText: 'Bea Beheer' })
      .locator('[data-action="reset-pin"]')
      .click();
    await dialog(page).waitFor();
    await shot(page, 'Pincode resetten (beheerder, tijdelijke pincode)');
    await closeDialog(page);
  });
  await step(page, 'gebruikersmenu', async () => {
    await page.locator('#user-badge-btn').click();
    await expect(page.locator('#user-menu')).toBeVisible();
    await shot(page, 'Gebruikersmenu (admin)');
    await page.locator('#acc-codes').click();
    await page.waitForTimeout(400);
    await shot(page, 'Nieuwe herstelcodes');
    await closeDialog(page);
  });
});

test('Admin: Instellingen', { tag: '@instellingen' }, async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 11, 18));
  await loginAs(page, ADMIN);
  await screen(page, 'instellingen');
  const items = await page
    .locator('.settings-menu__item')
    .evaluateAll((es) =>
      es.map((e) => [(e as HTMLElement).dataset.item!, e.textContent!.trim()] as const),
    );
  for (const [item, label] of items) {
    await step(page, item, async () => {
      await settingsItem(page, item);
      await shot(page, `Instellingen: ${label}`);
      const pane = page.locator(`.settings-menu__pane[data-item="${item}"]`);
      // The pane's own dialogs (Logo wijzigen, Watermerk wijzigen, a field's edit, …).
      const buttons = pane
        .locator('button[id^="btn-edit"], [data-action^="edit"]')
        .filter({ visible: true });
      // Labels first: an inline edit replaces its button while it is open.
      const whats = await buttons.evaluateAll((bs) =>
        bs.map(
          (b) =>
            b.textContent?.trim() || b.getAttribute('aria-label') || b.getAttribute('title') || '',
        ),
      );
      for (let i = 0; i < whats.length; i++) {
        const what = whats[i] || `knop ${i + 1}`;
        const b = pane
          .locator('button[id^="btn-edit"], [data-action^="edit"]')
          .filter({ visible: true })
          .nth(i);
        if (!(await b.count())) continue;
        await b.click({ timeout: 5_000 });
        await page.waitForTimeout(300);
        if (await dialog(page).count()) {
          await shot(page, `Instellingen: ${label}: ${what}`);
          await closeDialog(page);
        } else if (await pane.locator('input:focus, textarea:focus').count()) {
          await shot(page, `Instellingen: ${label}: ${what} (bewerken)`);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(200);
        }
      }
    });
  }
});

test('Admin: Vakken en secties', { tag: '@instellingen' }, async ({ page }) => {
  // The dialogs of M3.3, after the pages above so their numbers stay.
  await loginAs(page, ADMIN);
  await screen(page, 'instellingen');
  const dialogOf = (item: string, name: string, open: () => Promise<void>) =>
    step(page, name, async () => {
      await settingsItem(page, item);
      await open();
      await dialog(page).waitFor();
      await shot(page, name);
      await closeDialog(page);
    });
  await dialogOf('vakken', 'Vakken uit de vakcodetabel', () =>
    page.locator('#btn-vakcodetabel').click(),
  );
  await dialogOf('vakken', 'Eigen vak', () => page.locator('#btn-eigen-vak').click());
  await dialogOf('vakken', 'Vak bewerken', async () => {
    await page
      .locator('#vakken-table tr[data-vak]')
      .first()
      .getByRole('button', { name: /Meer acties/ })
      .click();
    await page.getByRole('menuitem', { name: 'Bewerken' }).click();
  });
  await dialogOf('secties', 'Sectie toevoegen', () => page.locator('#btn-sectie').click());
  await step(page, 'combinatie kiezen', async () => {
    await settingsItem(page, 'combinaties');
    await page.locator('#combi-sectie').selectOption('wi');
    await page
      .locator('.combi-card[data-soort="vakken"]')
      .getByRole('button', { name: '+ Combinatie' })
      .click();
    await shot(page, 'Combinatie kiezen');
  });
  await step(page, 'groepen zonder vak', async () => {
    const path = '2025-2026/groups/zonder-vak.json';
    const group = { id: 'zonder-vak', name: '4 extra', jaarlaag: '4', subject: 'wi' };
    await seedFiles(page, {
      [path]: { ...group, schoolsoort: ['Vwo'], docenten: [], student_ids: [] },
    });
    await loginAs(page, ADMIN);
    await screen(page, 'groepen');
    await page.locator('#groepen-zonder-vak').waitFor();
    await shot(page, 'Admin: Groepen zonder vak');
    await page.locator('#groepen-zonder-vak').getByRole('button').first().click();
    await dialog(page).waitFor();
    await shot(page, 'Groep bewerken: vak kiezen');
    await closeDialog(page);
  });
});

test('Eindtermen', { tag: '@eindtermen' }, async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 11, 18));
  // Once: a second time it would add to the list it made.
  const files = await eindtermenSeed(page);
  const school = files['school.json'] as Record<string, unknown>;
  await seedFiles(page, files);
  await step(page, 'docent', async () => {
    await loginAs(page);
    await screen(page, 'instellingen');
    await shot(page, 'Eindtermen: docent');
  });
  await step(page, 'voorzitter', async () => {
    await openEindtermen(page);
    await shot(page, 'Eindtermen: voorzitter');
    await page.emulateMedia({ colorScheme: 'dark' });
    await shot(page, 'Eindtermen: donker');
    await page.emulateMedia({ colorScheme: 'light' });
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 1024, height: size.height });
    await shot(page, 'Eindtermen: 1024 px');
    await page.setViewportSize(size);
  });
  for (const { naam, min, open } of VENSTERS)
    await step(page, naam, async () => {
      if (min)
        await seedFiles(page, { ...files, 'school.json': { ...school, minAppVersion: min } });
      await openEindtermen(page);
      await open(page);
      await dialog(page).waitFor();
      await shot(page, `Eindtermen: ${naam}`);
    });
  await step(page, 'onderbouw', async () => {
    await loginAs(page, ADMIN);
    await screen(page, 'instellingen');
    await settingsItem(page, 'eindtermen');
    await page.locator('#et-sectie').selectOption('wi');
    await page.getByRole('button', { name: 'Wiskunde onderbouw' }).click();
    await shot(page, 'Eindtermen: onderbouw');
  });
});

test('Doorlopende leerlijn', { tag: '@leerlijn' }, async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 11, 18));
  await seedFiles(page, await leerlijnSeed(page));
  await step(page, 'docent', async () => {
    await loginAs(page);
    await openSettings(page, 'leerlijn');
    await shot(page, 'Leerlijn: docent');
  });
  await step(page, 'voorzitter', async () => {
    await openLeerlijn(page);
    await shot(page, 'Leerlijn: voorzitter');
    await page.emulateMedia({ colorScheme: 'dark' });
    await shot(page, 'Leerlijn: donker');
    await page.emulateMedia({ colorScheme: 'light' });
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 1024, height: size.height });
    await shot(page, 'Leerlijn: 1024 px');
    await page.setViewportSize(size);
  });
  for (const { naam, open } of LEERLIJN_VENSTERS)
    await step(page, naam, async () => {
      await openLeerlijn(page);
      await open(page);
      await dialog(page).waitFor();
      await shot(page, `Leerlijn: ${naam}`);
    });
});

test('Gast', { tag: '@gast' }, async ({ page }) => {
  await boot(page);
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  await seedFiles(page, { 'school.json': withRoles(school, { nat: { gast: true } }) });
  await step(page, 'login', async () => {
    await page.goto('/');
    await chooseVak(page, 'nat');
    await shot(page, 'Inloggen met Gastaccount zichtbaar');
    await page.locator('.badge-gast[data-gast-id="gast-nat"]').click();
    await expect(page.locator('#topbar')).toBeVisible();
    await realRenders(page);
    await viewSettled(page);
    await shot(page, 'Gast: na inloggen (alleen lezen)');
  });
  for (const s of ['toetsen', 'rubrics', 'observaties', 'opdrachten']) {
    await step(page, s, async () => {
      if (!(await page.locator(`.nav-btn[data-screen="${s}"]`).isVisible())) return;
      await screen(page, s);
      await shot(page, `Gast: ${s}`);
    });
  }
  await step(page, 'kopieer naar', async () => {
    await screen(page, 'opdrachten');
    await cardPick(page.locator('#opdracht-list .icard').first(), 'Kopieer naar…');
    await dialog(page).waitFor();
    await shot(page, 'Gast: Kopieer naar…');
    await closeDialog(page);
  });
});

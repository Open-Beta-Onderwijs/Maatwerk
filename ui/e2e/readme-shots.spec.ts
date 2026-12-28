// SPDX-License-Identifier: AGPL-3.0-or-later

// The README screenshots (M1.1c, decision 23; M5 decision 182), in the order of the README: the
// Toetsen screen with an open verzamelkaart, Scores invoeren halfway, the tabs of the toetsoverzicht,
// a leerlingrapport, the Observaties → Opdrachten flow and the doorlopende leerlijn, on the demo
// build as its docent (the leerlijn as its voorzitter), with real Typst renders (e2e/real-renders.ts
// on the `demo` fixture). Run with `npm run readme:shots`; writes docs/images/readme/*.png.
// Not a test: playwright.config.ts ignores this file.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { examMenuItem, openSettings, viewSettled } from './helpers';
import { bootRenders, realRenders, setRenderFixture, stopRenderer } from './real-renders';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.env.README_SHOTS_OUT ?? join(ROOT, 'docs', 'images', 'readme');

/** The rapport page of the student shown (the demo fixture has a fixed seed). */
const RAPPORT_PAGE = 19;

setRenderFixture('demo');
test.afterAll(stopRenderer);

const dialog = (page: Page) => page.locator('.dlg').filter({ visible: true }).last();

/** Makes the page ready for its picture: everything drawn, no toast and no demo banner. */
async function ready(page: Page): Promise<void> {
  await viewSettled(page).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // The README shows the app: no demo banner and no toasts.
  await expect(page.locator('.toast').filter({ visible: true })).toHaveCount(0, {
    timeout: 15_000,
  });
  await page.evaluate(() => {
    const banner = document.querySelector<HTMLElement>('.demo-banner');
    if (banner) banner.style.display = 'none';
  });
  await page.waitForTimeout(600);
}

/**
 * The window per image, so that it ends where the content does and stays readable in the README
 * (about 850 px wide): no half rows and no empty half.
 */
const SIZE = {
  toetsen: [1440, 672],
  'scores-invoeren': [1440, 956],
  'boxplot-cijfers': [1200, 550],
  vraaganalyse: [1200, 747],
  onderwerpen: [1000, 892],
  'rtti-analyse': [1200, 950],
  leerlingrapport: [1200, 1088],
  observaties: [1200, 872],
  'observaties-opdrachten': [1320, 958],
  leerlijn: [1280, 1104],
} as const;
type Name = keyof typeof SIZE;

async function size(page: Page, name: Name): Promise<void> {
  const [width, height] = SIZE[name];
  await page.setViewportSize({ width, height });
}

async function shot(page: Page, name: Name): Promise<void> {
  await size(page, name);
  await page.mouse.move(1, 1); // nothing hovered
  await ready(page);
  await page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled', caret: 'hide' });
}

async function closeDialog(page: Page): Promise<void> {
  // The close button, not Escape: the focus may be inside the PDF frame.
  await dialog(page).getByRole('button', { name: 'Sluiten' }).first().click();
  await expect(page.locator('.dlg').filter({ visible: true })).toHaveCount(0);
}

const YEAR = '2026-2027';
/** The toetsen of klas 1 havo: scored by both groups, with an inhaal, and still being entered. */
const TOETS = `wi-1-h-t1-${YEAR}`;
const MET_INHAAL = `wi-1-h-t3-${YEAR}`;
const DEELS = `wi-1-h-t4-${YEAR}`;

async function start(page: Page, role: string): Promise<void> {
  await page.goto('/');
  await page.locator(`.demo-role[data-role="${role}"]`).click();
  await expect(page.locator('#topbar')).toBeVisible();
  await realRenders(page);
  await viewSettled(page);
}

/** An open verzamelkaart, with the original and the inhaal under it. */
async function toetsen(page: Page): Promise<void> {
  await size(page, 'toetsen');
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  const toggle = page.locator(`[data-action="exam-attempts"][data-examid="${MET_INHAAL}"]`);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await shot(page, 'toetsen');
  await toggle.click();
}

/**
 * Halfway through the group: the cursor in the half filled row, the pointer on the overwritten
 * grade further up.
 */
async function scoresInvoeren(page: Page): Promise<void> {
  await size(page, 'scores-invoeren');
  await examMenuItem(page, DEELS, 'Scores invoeren');
  await dialog(page).locator('.score-grid-host').first().waitFor();
  await ready(page);
  const grid = dialog(page).locator('.score-grid-table').first();
  const row = grid.locator('tbody tr').filter({ has: page.locator('.sc-row--partial') });
  await expect(row).toHaveCount(1);
  const leeg = await row.locator('td').evaluateAll((tds) => {
    const i = tds.findIndex((td, k) => k > 1 && td.textContent === '');
    return i;
  });
  await row.locator('td').nth(leeg).click();
  await page.keyboard.press('1');
  await grid.locator('td.grade-override').hover();
  await expect(page.locator('.ov-tip').filter({ visible: true })).toBeVisible();
  // The cursor blinks, and is there right after a key.
  await page.keyboard.press('Backspace');
  await page.keyboard.press('2');
  await expect(page.locator('.ov-tip').filter({ visible: true })).toBeVisible();
  await page.screenshot({
    path: join(OUT, 'scores-invoeren.png'),
    animations: 'disabled',
    caret: 'initial',
  });
  await page.keyboard.press('Escape');
  await closeDialog(page);
}

test('README screenshots', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await bootRenders(page);
  await start(page, 'docent');

  await toetsen(page);
  await scoresInvoeren(page);

  await page.locator(`[data-action="exam-overview"][data-examid="${TOETS}"]`).first().click();
  await dialog(page).waitFor();
  for (const [tab, name] of [
    ['Boxplot cijfers', 'boxplot-cijfers'],
    ['Vraaganalyse', 'vraaganalyse'],
    ['Onderwerpen', 'onderwerpen'],
    ['RTTI-analyse', 'rtti-analyse'],
    ['Observaties', 'observaties'],
  ] as const) {
    await dialog(page).getByRole('tab', { name: tab, exact: true }).click();
    await shot(page, name);
  }
  await closeDialog(page);

  await size(page, 'leerlingrapport');
  await examMenuItem(page, TOETS, 'Rapport genereren');
  const pdf = page.frameLocator('.rapport-pdf-frame');
  await expect(pdf.locator('canvas').first()).toBeVisible({ timeout: 120_000 });
  const pageBox = pdf.locator('#page-num');
  await pageBox.fill(String(RAPPORT_PAGE));
  await pageBox.press('Enter');
  await page.waitForTimeout(1500);
  await shot(page, 'leerlingrapport');
  await closeDialog(page);

  await examMenuItem(page, TOETS, 'Opdrachten genereren');
  await dialog(page).waitFor();
  await shot(page, 'observaties-opdrachten');
  await closeDialog(page);

  // The voorzitter makes the leerlijn.
  await start(page, 'voorzitter');
  await openSettings(page, 'leerlijn');
  await expect(page.locator('.ll-raster')).toBeVisible();
  await shot(page, 'leerlijn');
});

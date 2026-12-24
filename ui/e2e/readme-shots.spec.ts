// SPDX-License-Identifier: AGPL-3.0-or-later

// The README screenshots (M1.1c, decision 23): Scores invoeren, the exam overview's RTTI
// analysis, boxplots, vraaganalyse and observaties, the Observaties → Opdrachten flow and a
// leerlingrapport, on the demo build as its docent, with real Typst renders
// (e2e/real-renders.ts on the `demo` fixture). Run with `npm run readme:shots`; writes
// docs/images/readme/*.png.
// Not a test: playwright.config.ts ignores this file.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { examMenuItem, viewSettled } from './helpers';
import { bootRenders, realRenders, setRenderFixture, stopRenderer } from './real-renders';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.env.README_SHOTS_OUT ?? join(ROOT, 'docs', 'images', 'readme');

/** The rapport page of the student shown (the demo fixture has a fixed seed). */
const RAPPORT_PAGE = 19;

setRenderFixture('demo');
test.afterAll(stopRenderer);

const dialog = (page: Page) => page.locator('.dlg').filter({ visible: true }).last();

async function shot(page: Page, name: string): Promise<void> {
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
  await page.screenshot({ path: join(OUT, `${name}.png`), animations: 'disabled', caret: 'hide' });
}

async function closeDialog(page: Page): Promise<void> {
  // The close button, not Escape: the focus may be inside the PDF frame.
  await dialog(page).getByRole('button', { name: 'Sluiten' }).first().click();
  await expect(page.locator('.dlg').filter({ visible: true })).toHaveCount(0);
}

/** The id of the first scored exam on the Toetsen screen (not a verzamelkaart). */
async function firstExam(page: Page): Promise<string> {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  const menu = page.locator('#exam-list [data-action="exam-menu"]:not([data-kind="summary"])');
  await expect(menu.first()).toBeVisible();
  return (await menu.first().getAttribute('data-id'))!;
}

test('README screenshots', async ({ page }) => {
  mkdirSync(OUT, { recursive: true });
  await bootRenders(page);
  await page.goto('/');
  await page.locator('.demo-role[data-role="docent"]').click();
  await expect(page.locator('#topbar')).toBeVisible();
  await realRenders(page);
  await viewSettled(page);

  const exam = await firstExam(page);

  await examMenuItem(page, exam, 'Scores invoeren');
  await page.locator('.dlg.modal-scores').waitFor();
  await shot(page, 'scores-invoeren');
  await closeDialog(page);

  await page.locator(`[data-action="exam-overview"][data-examid="${exam}"]`).first().click();
  await dialog(page).waitFor();
  await dialog(page).getByRole('tab', { name: 'RTTI-analyse' }).click();
  await shot(page, 'rtti-analyse');
  // The other analyses of the same overview (M1.1h).
  for (const [tab, name] of [
    ['Boxplot cijfers', 'boxplot-cijfers'],
    ['Vraaganalyse', 'vraaganalyse'],
    ['Observaties', 'observaties'],
  ] as const) {
    await dialog(page).getByRole('tab', { name: tab, exact: true }).click();
    await shot(page, name);
  }
  await closeDialog(page);

  await examMenuItem(page, exam, 'Opdrachten genereren');
  await dialog(page).waitFor();
  await shot(page, 'observaties-opdrachten');
  await closeDialog(page);

  await examMenuItem(page, exam, 'Rapport genereren');
  await expect(page.frameLocator('.rapport-pdf-frame').locator('canvas').first()).toBeVisible({
    timeout: 120_000,
  });
  // A student with two observaties and room to grow (H1Awi, two pages each): Sofie van den Heuvel.
  const pdf = page.frameLocator('.rapport-pdf-frame');
  const pageBox = pdf.locator('#page-num');
  await pageBox.fill(String(RAPPORT_PAGE));
  await pageBox.press('Enter');
  await page.waitForTimeout(1500);
  await shot(page, 'leerlingrapport');
  await closeDialog(page);
});

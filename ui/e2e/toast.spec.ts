// SPDX-License-Identifier: AGPL-3.0-or-later

// An error toast stays until it is closed, so it must not lie over the button that the teacher needs
// next: Opslaan in the footer of a window or in the save bar of Instellingen (step M6.1).

import { expect, test, type Locator, type Page } from '@playwright/test';
import { examMenuItem, login, openSettings, YEAR } from './helpers';
import { screen } from './views';

test.use({ viewport: { width: 1024, height: 700 } });

/** A save that the core refused, as every window reports it. */
const refuse = (page: Page, reason: string) =>
  page.evaluate((r) => {
    void Promise.reject(Object.assign(new Error(r), { code: 'save_failed', reason: r }));
  }, reason);

const toasts = (page: Page) => page.locator('.toast-persistent');

/** The room between the lowest toast and the button (negative: it lies over it). */
async function room(page: Page, button: Locator): Promise<number> {
  const [t, b] = [await toasts(page).last().boundingBox(), await button.boundingBox()];
  if (!t || !b) return Number.NaN;
  const beside = Math.max(b.x - (t.x + t.width), t.x - (b.x + b.width));
  return Math.max(beside, b.y - (t.y + t.height), t.y - (b.y + b.height));
}

test('an error toast stands above the buttons of a window and stays there', async ({ page }) => {
  await login(page);
  await screen(page, 'toetsen');
  await examMenuItem(page, `nat-toets-h2-${YEAR}`, 'Bewerken');
  const save = page.locator('#f-esave');
  await expect(save).toBeVisible();
  await refuse(page, 'De map is niet bereikbaar.');
  await expect(toasts(page)).toHaveCount(1);
  await expect.poll(() => room(page, save)).toBeGreaterThan(0);
  // A second one, and another size of the window.
  await refuse(page, 'Het bestand is in gebruik. Probeer het over een minuut opnieuw.');
  await expect(toasts(page)).toHaveCount(2);
  await expect.poll(() => room(page, save)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 940, height: 600 });
  await expect.poll(() => room(page, save)).toBeGreaterThan(0);
  await save.click({ trial: true, timeout: 2000 });

  // It stays until it is closed, back in the corner once the window is gone.
  await toasts(page).last().locator('.toast-dismiss').click();
  await expect(toasts(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg')).toHaveCount(0);
  await expect(toasts(page)).toHaveCount(1);
  await expect
    .poll(async () => {
      const box = (await toasts(page).boundingBox())!;
      return Math.round(600 - box.y - box.height);
    })
    .toBe(24);
});

test('an error toast that was there first makes room for a window that opens', async ({ page }) => {
  await login(page);
  await screen(page, 'toetsen');
  await refuse(page, 'De map is niet bereikbaar.');
  await expect(toasts(page)).toHaveCount(1);
  await examMenuItem(page, `nat-toets-h2-${YEAR}`, 'Bewerken');
  await expect.poll(() => room(page, page.locator('#f-esave'))).toBeGreaterThan(0);
});

test('an error toast stands above the save bar of Instellingen', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await openSettings(page, 'school');
  await refuse(page, 'De map is niet bereikbaar.');
  await expect(toasts(page)).toHaveCount(1);
  await page.locator('#school-naam').fill('Andere School');
  const save = page.locator('#settings-save');
  await expect(save).toBeVisible();
  await expect.poll(() => room(page, save)).toBeGreaterThan(0);
  await save.click({ trial: true, timeout: 2000 });
});

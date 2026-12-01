// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 26: the splash (F-06) and the login screen (V-04, design spec 4.1-4.2):
// stages, the avatar flight and its reverse, the inline PIN, keyboard flow and
// the reduced-motion fallback. Every page load starts a fresh MockApi.

import { expect, test, type Page } from '@playwright/test';
import { PIN, TEACHER, enterPin, logout } from './helpers';

const stage = (page: Page) => page.locator('.login');
const tile = (page: Page, vak: string) => page.locator(`.login-tile[data-subject="${vak}"]`);
const badge = (page: Page, id = TEACHER) => page.locator(`.user-badge[data-user-id="${id}"]`);
/** The avatar has landed: "Andere gebruiker" and Escape wait for that (review 26-28 m1). */
const landed = (page: Page) =>
  page.waitForFunction(() => document.querySelector('.login-hero')?.getAnimations().length === 0);

test('the splash shows the version and is gone once the vak tiles are there', async ({
  page,
  request,
}) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('id="splash"');
  expect(html).toMatch(/versie \d+\.\d+\.\d+/);
  expect(html).not.toContain('%MAATWERK_VERSION%');
  await page.goto('/');
  await expect(tile(page, 'nat')).toBeVisible();
  await expect(page.locator('#splash')).toHaveCount(0);
});

test('without WebAssembly the splash says why Maatwerk cannot start (review 19 m8)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    WebAssembly.instantiate = (() =>
      Promise.reject(
        new Error('blocked by the test'),
      )) as unknown as typeof WebAssembly.instantiate;
  });
  await page.goto('/');
  const status = page.locator('#splash-status[role="alert"]');
  await expect(status).toContainText('rekenmodule (WebAssembly)');
  await expect(page.locator('#splash.splash--failed .splash-bar')).toBeHidden();
  await expect(tile(page, 'nat')).toHaveCount(0);
});

test('choosing a vak moves the tiles up and shows its users per group', async ({ page }) => {
  await page.goto('/');
  await expect(stage(page)).toHaveAttribute('data-stage', 'start');
  await expect(page.locator('.login-mark-hint')).toHaveText('Kies je vak');
  await expect(tile(page, 'nat')).toHaveCSS('width', '200px');

  await tile(page, 'nat').click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(tile(page, 'nat')).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'nat')).toHaveCSS('width', '112px');
  await expect(page.locator('.login-group-label')).toContainText(['DOCENTEN', 'BEHEER']);
  await expect(badge(page).locator('.avatar')).toHaveClass(/avatar--round/);
  await expect(badge(page, 'admin').locator('.avatar')).toHaveClass(/avatar--square/);

  // The chosen tile again: back to the start.
  await tile(page, 'nat').click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'start');
  await expect(tile(page, 'nat')).toHaveAttribute('aria-pressed', 'false');
});

test('a chosen user gets the PIN block inline; "Andere gebruiker" goes back', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'nat').click();
  await badge(page).click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'user');
  await expect(page.locator('.login-hero')).toHaveClass(/avatar--152/);
  await expect(page.locator('.login-pin-role')).toHaveText('Docent · Natuurkunde');
  // First login: two fields, focused, in the space reserved for them.
  await expect(page.locator('#pin-new')).toBeFocused();
  await expect(page.locator('#pin-repeat')).toBeVisible();
  await expect(page.locator('#pin-ok')).toHaveText('Pincode opslaan en inloggen');
  const fields = await page.locator('.login-pin-fields').boundingBox();
  expect(fields!.height).toBeGreaterThanOrEqual(168);
  await expect(page.locator('.dlg')).toHaveCount(0);

  await landed(page);
  await page.getByRole('button', { name: 'Andere gebruiker' }).click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(page.locator('.login-pin')).toBeHidden();
  await expect(badge(page)).toBeFocused();
  await expect(badge(page).locator('.avatar')).toBeVisible();
});

// Review 26-28 m1: Escape during the flight used to run the reverse from a half-scaled box.
test('Escape during the flight is ignored; after the landing it goes back', async ({ page }) => {
  // The first flight is paused as it starts, so Escape surely comes mid-flight (review 42: the
  // 600 ms flight could land first on a slow machine).
  type Held = { __flights: Animation[] };
  await page.addInitScript(() => {
    const held: Animation[] = [];
    (window as unknown as Held).__flights = held;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element['animate']>) {
      const a = animate.apply(this, args);
      if (this.classList.contains('login-hero') && held.length === 0) {
        a.pause();
        held.push(a);
      }
      return a;
    };
  });
  await page.goto('/');
  await tile(page, 'nat').click();
  await badge(page).click();
  await expect(page.locator('#pin-new')).toBeFocused();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Held).__flights.length))
    .toBe(1);
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveAttribute('data-stage', 'user');
  await page.evaluate(() => (window as unknown as Held).__flights.forEach((a) => a.play()));
  await landed(page);
  await expect(stage(page)).toHaveAttribute('data-stage', 'user');
  await expect(page.locator('.login-pin')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(badge(page)).toBeFocused();
});

test('keyboard: Enter on a tile and a user, Escape back out, Enter logs in', async ({ page }) => {
  await page.goto('/');
  await tile(page, 'nat').focus();
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(page.locator('.login-user').first()).toBeFocused();

  await badge(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pin-new')).toBeFocused();
  await landed(page);
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(badge(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(stage(page)).toHaveAttribute('data-stage', 'start');
  await expect(tile(page, 'nat')).toBeFocused();

  await page.keyboard.press('Enter');
  await badge(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type(PIN);
  await page.keyboard.press('Tab');
  await page.keyboard.type(PIN);
  await page.keyboard.press('Enter');
  await expect(page.locator('#topbar')).toBeVisible();
});

test('the last vak is highlighted on the start screen; a known PIN is one field', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.login-tile--last')).toHaveCount(0);
  await tile(page, 'nat').click();
  await badge(page).click();
  await enterPin(page);
  await logout(page);
  // Step 35 (user): the start screen, the last vak highlighted and focused, not chosen.
  await expect(stage(page)).toHaveAttribute('data-stage', 'start');
  await expect(tile(page, 'nat')).toHaveClass(/login-tile--last/);
  await expect(tile(page, 'nat')).toHaveAttribute('aria-pressed', 'false');
  await expect(tile(page, 'nat')).toContainText('Laatst gekozen');
  await expect(tile(page, 'bio')).not.toHaveClass(/login-tile--last/);
  await expect(tile(page, 'nat')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(tile(page, 'nat').locator('.login-tile-last')).toBeHidden();
  await badge(page).click();
  await expect(page.locator('#pin-input')).toBeFocused();
  await expect(page.locator('#pin-new')).toHaveCount(0);
  await expect(page.locator('.login-pin-hint')).toContainText('Vraag de beheerder');
  await page.locator('#pin-input').fill(PIN);
  await page.locator('#pin-input').press('Enter');
  await expect(page.locator('#topbar')).toBeVisible();
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the flight becomes a fade and the login still works', async ({ page }) => {
    await page.goto('/');
    await tile(page, 'nat').click();
    await badge(page).click();
    const moving = await page
      .locator('.login-hero')
      .evaluate((el) =>
        el
          .getAnimations()
          .some((a) =>
            ((a.effect as KeyframeEffect | null)?.getKeyframes() ?? []).some(
              (k) => 'transform' in k,
            ),
          ),
      );
    expect(moving).toBe(false);
    await enterPin(page);
    await expect(page.locator('#topbar')).toBeVisible();
  });
});

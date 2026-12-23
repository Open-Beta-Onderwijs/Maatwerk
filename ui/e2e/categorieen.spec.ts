// SPDX-License-Identifier: AGPL-3.0-or-later

// The category headings of Groepen, Toetsen and Leerlingen (step M3.6, M3 decisions 42, 63, 73).

import { expect, test, type Page } from '@playwright/test';
import {
  chooseVak,
  enterPin,
  login,
  logout,
  openStackOf,
  seedFiles,
  TEACHER,
  watchErrors,
  YEAR,
} from './helpers';

const tab = (page: Page, screen: string) =>
  page.locator(`.nav-btn[data-screen="${screen}"]`).click();
const toggles = (page: Page, screen: string) => page.locator(`#screen-${screen} .cat-toggle`);
const foldAll = (page: Page, screen: string) => page.locator(`#screen-${screen} .fold-all`);

/** Out and in again, without the reload of `login` (the mock keeps the session in memory). */
async function loginAgain(page: Page, userId: string): Promise<void> {
  await logout(page);
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${userId}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
}

/** Wiskunde groups of klas 4: B, A and one without a vak. */
async function wiskunde(page: Page): Promise<void> {
  const group = (id: string, name: string, vak: string | null, soort: string) => ({
    [`${YEAR}/groups/${id}.json`]: {
      ...{ id, name, subject: 'wi', jaarlaag: '4', schoolsoort: [soort], docenten: [TEACHER] },
      ...(vak ? { vak } : {}),
      student_ids: [],
      _meta: { rev: 1 },
    },
  });
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  await seedFiles(page, {
    ...group('gb', '4h wisb1', '1025', 'Havo'),
    ...group('ga', '4h wisa1', '1024', 'Havo'),
    ...group('gx', '4h cluster', null, 'Havo'),
    ...group('gv', '4v wisb1', '1025', 'Vwo'),
  });
}

test('Groepen: jaarlaag, schoolsoort, vak; folding is kept per tab and after a login', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await wiskunde(page);
  await login(page, 'nat', 'admin');
  await tab(page, 'groepen');
  await page
    .locator('#screen-groepen')
    .getByRole('radio', { name: 'Wiskunde', exact: true })
    .check();
  const heads = toggles(page, 'groepen');
  await expect(heads).toHaveText([
    /^Havo 4 wiskunde A\s*1 groep · 0 leerlingen$/,
    /^Havo 4 wiskunde B\s*1 groep/,
    /^Havo 4 vak onbekend\s*1 groep/,
    /^Vwo 4 wiskunde B\s*1 groep/,
  ]);

  await heads.nth(1).click();
  await expect(heads.nth(1)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-group-card="gb"]')).toBeHidden();
  await expect(page.locator('[data-group-card="ga"]')).toBeVisible();
  await expect(foldAll(page, 'groepen')).toHaveText('Alles uitklappen');

  // A search shows what it finds, also under a folded heading.
  await page.locator('#group-search').fill('wisb1');
  await expect(page.locator('[data-group-card="gb"]')).toBeVisible();
  await page.locator('#group-search').fill('');
  await expect(page.locator('[data-group-card="gb"]')).toBeHidden();

  await loginAgain(page, 'admin');
  await tab(page, 'groepen');
  await expect(page.locator('[data-group-card="gb"]')).toBeHidden();
  await foldAll(page, 'groepen').click();
  await expect(page.locator('[data-group-card="gb"]')).toBeVisible();
  await expect(foldAll(page, 'groepen')).toHaveText('Alles inklappen');
  await foldAll(page, 'groepen').click();
  await expect(page.locator('#screen-groepen .g-card:visible')).toHaveCount(0);
  // The other tabs keep their own.
  await tab(page, 'leerlingen');
  await expect(foldAll(page, 'leerlingen')).toHaveText('Alles inklappen');
  expect(errors).toEqual([]);
});

test('Toetsen: an open stack is laid out when its section unfolds', async ({ page }) => {
  await login(page);
  await tab(page, 'toetsen');
  const stack = page.locator('.tgrid-cell--stack').first();
  const id = (await stack.getAttribute('data-stack'))!;
  await openStackOf(page, id);
  const tray = page.locator('.ttray--open').first();
  await expect(tray).toBeVisible();
  const height = await tray.evaluate((el) => (el as HTMLElement).style.height);
  await foldAll(page, 'toetsen').click();
  await expect(stack).toBeHidden();
  // Drawn while folded: the open stack has no size until the section opens.
  await loginAgain(page, TEACHER);
  await tab(page, 'toetsen');
  await expect(foldAll(page, 'toetsen')).toHaveText('Alles uitklappen');
  await foldAll(page, 'toetsen').click();
  await expect(page.locator('.ttray--open').first()).toHaveCSS('height', height);
});

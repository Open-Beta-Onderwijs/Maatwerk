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
  withMock,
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

test('Leerlingen: a card per group, and who has no group at the end in orange', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  // Two members of the cluster leave the class; one of them leaves the cluster too.
  type G = { name: string; student_ids: string[] };
  const files = await withMock(
    page,
    async (m, y) => (await m.readAllJson(`${y}/groups`)) as (G & { id: string })[],
    YEAR,
  );
  const cluster = files.find((g) => g.name === '3 nat cluster')!;
  const klas = files.find((g) => g.name === '3a nat')!;
  const [out, both] = cluster.student_ids as [string, string];
  const without = (g: G & { id: string }, id: string) => ({
    [`${YEAR}/groups/${g.id}.json`]: { ...g, student_ids: g.student_ids.filter((x) => x !== id) },
  });
  await seedFiles(page, { ...without(cluster, out), ...without(klas, out) });
  await login(page);
  await tab(page, 'leerlingen');

  await expect(page.locator('#student-list .cat-sub')).toHaveText([
    /^3 nat cluster .*2 leerlingen$/,
    /^3a nat .*7 leerlingen$/,
  ]);
  const cards = page.locator(`.s-card[data-id="${both}"]`);
  await expect(cards.locator('.s-card__also')).toHaveText(['ook 3a nat', 'ook 3 nat cluster']);
  const last = page.locator('#student-list .cat').last();
  await expect(last.locator('.cat-title')).toHaveText(/3 · leerlingen zonder groep$/);
  await expect(last.locator('.cat-count')).toHaveText(
    '1 leerling · niet in een groep van Natuurkunde',
  );
  await expect(last.locator(`.s-card[data-id="${out}"]`)).toContainText(`${out} · 3a`);

  // The profile walks on from the card that was clicked.
  await cards.last().click();
  const d = page.locator('.dlg').last();
  await expect(d.getByRole('button', { name: /^Volgende/ })).toBeVisible();
  await d.getByRole('button', { name: 'Sluiten' }).click();

  await page
    .locator('#screen-leerlingen')
    .getByRole('checkbox', { name: 'Leerlingen zonder groep' })
    .uncheck();
  await expect(page.locator(`.s-card[data-id="${out}"]`)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Leerlingen zonder groep: folded in klas 4, open again once opened, none in klas 5', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const path = `${YEAR}/students-${YEAR}.json`;
  type File = { students: Record<string, unknown>[] };
  const file = (await withMock(page, (m, p) => m.readJson(p), path)) as File;
  const extra = [4, 5].map((j) => ({
    ...{ id: `90010${j}`, voornaam: 'Zonder', achternaam: `Groep${j}` },
    ...{ stamklas: `${j}h`, jaarlaag: String(j), schoolsoort: ['Havo'] },
  }));
  await seedFiles(page, {
    [path]: { ...file, students: [...file.students, ...extra] },
    [`${YEAR}/groups/g4.json`]: {
      ...{ id: 'g4', name: '4h nat', subject: 'nat', vak: 'nat', jaarlaag: '4' },
      ...{ schoolsoort: ['Havo'], docenten: [TEACHER], student_ids: [], _meta: { rev: 1 } },
    },
  });
  await login(page);
  await tab(page, 'leerlingen');
  const head = page.locator('#student-list .cat--zonder .cat-toggle');
  await expect(head).toHaveText(/^Havo 4 · leerlingen zonder groep/);
  await expect(head).toHaveAttribute('aria-expanded', 'false');
  const card = page.locator('.s-card[data-id="900104"]');
  await expect(card).toBeHidden();
  // The first click on the button folds the rest, it does not open this one.
  await expect(foldAll(page, 'leerlingen')).toHaveText('Alles inklappen');
  await page.locator('#student-search').fill('Groep4');
  await expect(card).toBeVisible();
  await page.locator('#student-search').fill('');
  await head.click();
  await expect(card).toBeVisible();
  await loginAgain(page, TEACHER);
  await tab(page, 'leerlingen');
  await expect(card).toBeVisible();
  // M5.1e, here too: 16 px under a folded section, above a new jaarlaag.
  expect(await spaces(page, 'leerlingen')).toEqual([34]);
  await foldAll(page, 'leerlingen').click();
  await expect(foldAll(page, 'leerlingen')).toHaveText('Alles uitklappen');
  expect(await spaces(page, 'leerlingen')).toEqual([16]);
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

/** The space above every section but the first, in px. */
const spaces = (page: Page, screen: string) =>
  page.locator(`#screen-${screen} .cat`).evaluateAll((els) =>
    els.slice(1).map((el) => {
      const above = el.previousElementSibling!.getBoundingClientRect().bottom;
      return Math.round(el.getBoundingClientRect().top - above);
    }),
  );

// M5.1e: under a folded heading the next one stands closer; under cards nothing changed.
test('Groepen: the space under a folded heading is smaller, under an open one it stays', async ({
  page,
}) => {
  await wiskunde(page);
  await login(page, 'nat', 'admin');
  await tab(page, 'groepen');
  await page
    .locator('#screen-groepen')
    .getByRole('radio', { name: 'Wiskunde', exact: true })
    .check();
  await expect(toggles(page, 'groepen')).toHaveCount(4);
  expect(await spaces(page, 'groepen')).toEqual([18, 18, 18]);
  // Only the heading after the folded one moves up; the folded one itself stays put.
  await toggles(page, 'groepen').nth(1).click();
  expect(await spaces(page, 'groepen')).toEqual([18, 6, 18]);
  await foldAll(page, 'groepen').click();
  await foldAll(page, 'groepen').click();
  expect(await spaces(page, 'groepen')).toEqual([6, 6, 6]);
});

test('Toetsen: folded headings stand as close as on the other tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const h2 = await withMock(
    page,
    (m, p) => m.readJson(p),
    `${YEAR}/exams/nat-toets-h2-${YEAR}.json`,
  );
  const exam = (id: string, jaarlaag: string, soort: string) => ({
    [`${YEAR}/exams/${id}.json`]: {
      ...(h2 as Record<string, unknown>),
      ...{ id, title: id, jaarlaag, schoolsoort: [soort], groepen: undefined },
    },
  });
  await seedFiles(page, { ...exam('x4h', '4', 'Havo'), ...exam('x4v', '4', 'Vwo') });
  await login(page);
  await tab(page, 'toetsen');
  await expect(toggles(page, 'toetsen')).toHaveCount(3);
  expect(await spaces(page, 'toetsen')).toEqual([40, 24]);
  await foldAll(page, 'toetsen').click();
  // 16 px above a new jaarlaag, 6 px above the rest.
  expect(await spaces(page, 'toetsen')).toEqual([16, 6]);
});

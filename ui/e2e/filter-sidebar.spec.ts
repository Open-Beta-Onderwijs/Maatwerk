// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50 (F-41, decisions 128, 143-145; spec docs/archive/phase-2/design/step-50-filters.md): the filters
// in a sidebar, the chips, "Wis filters", the drawer below 1200 px, "Compacte weergave".

import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  chooseVak,
  enterPin,
  filterAll,
  filterGroup,
  filterOption,
  login,
  logout,
  readMockJson,
  TEACHER,
  watchErrors,
} from './helpers';

const screenTab = (page: Page, name: string) =>
  page.locator(`.nav-btn[data-screen="${name}"]`).click();
const chips = (page: Page) => page.locator('.screen.active .filter-chip');

test('Toetsen: the groups in order, chips per rule, Wis filters, kept across tabs', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await screenTab(page, 'toetsen');
  const aside = page.getByRole('complementary', { name: 'Filters' });
  await expect(aside).toBeVisible();
  await expect(aside.locator('legend')).toHaveText([
    'Zoek toets',
    'Schooljaar',
    'Soort resultaat',
    'Eigen',
    'Schoolsoort',
    'Jaarlaag',
    'Periode',
  ]);
  await expect(chips(page)).toHaveCount(0);
  await expect(page.locator('#btn-filters')).toBeHidden(); // wide window: no drawer button

  // 1-3 options on: one chip per option; more than 3: one group chip; none: "Geen jaarlaag".
  await filterAll(page, 'jaarlaag', 'Niets').click();
  await expect(chips(page)).toHaveText(['Geen jaarlaag']);
  await expect(page.locator('#exam-list')).toContainText('Geen toetsen bij deze filters.');
  await expect(
    page.locator('#exam-list').getByRole('button', { name: 'Wis filters' }),
  ).toBeVisible();
  await filterOption(page, 'jaarlaag', 'Klas 3').check();
  await filterOption(page, 'jaarlaag', 'Klas 4').check();
  await expect(chips(page)).toHaveText(['Klas 3', 'Klas 4']);
  await filterAll(page, 'jaarlaag', 'Alles').click();
  await filterOption(page, 'jaarlaag', 'Klas 1').uncheck();
  await expect(chips(page)).toHaveText(['Jaarlaag: 5 van 6']);

  // × on a group chip turns the group back on; the focus goes to the next chip or Wis filters.
  await filterOption(page, 'schoolsoort', 'Vwo').check();
  await expect(chips(page)).toHaveText(['Vwo', 'Jaarlaag: 5 van 6']);
  await page.getByRole('button', { name: 'Filter Vwo verwijderen' }).focus();
  await page.keyboard.press('Enter');
  await expect(chips(page)).toHaveText(['Jaarlaag: 5 van 6']);
  await expect(
    page.getByRole('button', { name: 'Filter Jaarlaag: 5 van 6 verwijderen' }),
  ).toBeFocused();
  await expect(filterOption(page, 'schoolsoort', 'Alle')).toBeChecked();

  // Eigen, Schoolsoort and Jaarlaag are kept on another tab, Soort resultaat is of Toetsen (M3
  // decision 113).
  await filterOption(page, 'eigen', 'Eigen toetsen').check();
  await filterOption(page, 'soort', 'Diagnostisch').uncheck();
  await expect(chips(page)).toHaveText([
    'Soort resultaat: 4 van 5',
    'Eigen toetsen',
    'Jaarlaag: 5 van 6',
  ]);
  await screenTab(page, 'leerlingen');
  await expect(chips(page)).toHaveText(['Eigen leerlingen', 'Jaarlaag: 5 van 6']);
  await expect(filterOption(page, 'eigen', 'Eigen leerlingen')).toBeChecked();
  // The count says how many the filters leave, the empty state offers Wis filters (spec 2.4).
  const leerlingenCount = page.locator('#filter-row-leerlingen .filter-count');
  await expect(leerlingenCount).toHaveText(/^\d+ leerlingen?$/);
  await filterAll(page, 'jaarlaag', 'Niets').click();
  await expect(leerlingenCount).toHaveText(/^0 leerlingen van \d+$/);
  await expect(page.locator('#student-list')).toContainText('Geen leerlingen bij deze filters.');

  // Wis filters: every option on, Eigen too; the year stays.
  await page.locator('.screen.active .filter-row .filter-clear').click();
  await expect(chips(page)).toHaveCount(0);
  await expect(filterOption(page, 'jaarlaag', 'Klas 1')).toBeChecked();
  await expect(filterOption(page, 'eigen', 'Alle leerlingen')).toBeChecked();
  // For the other tabs too; what only Toetsen has stays.
  await screenTab(page, 'toetsen');
  await expect(chips(page)).toHaveText(['Soort resultaat: 4 van 5']);
  await expect(filterOption(page, 'eigen', 'Alle toetsen')).toBeChecked();
  expect(errors).toEqual([]);
});

test('Observaties: the toetstype is a group and a chip, reset at logout', async ({ page }) => {
  await login(page);
  await screenTab(page, 'observaties');
  await filterOption(page, 'toetstype', 'Toets').check();
  await expect(chips(page)).toHaveText(['Alleen toetsen']);
  await logout(page);
  await login(page);
  await screenTab(page, 'observaties');
  await expect(filterOption(page, 'toetstype', 'Alle toetstypes')).toBeChecked();
  await expect(chips(page)).toHaveCount(0);
});

test('Opdrachten: the Observatie list has a search box; Zonder observatie stays', async ({
  page,
}) => {
  await login(page);
  await screenTab(page, 'opdrachten');
  const group = filterGroup(page, 'observatie');
  const search = group.getByRole('searchbox', { name: 'Zoek observatie' });
  const total = await group.locator('.fs-list .fs-opt').count();
  expect(total).toBeGreaterThan(1);
  await expect(group.locator('.fs-search-count')).toHaveText(`${total} van ${total} observaties`);
  await search.fill('zzz-geen');
  await expect(group.getByText('Geen observatie gevonden')).toBeVisible();
  await expect(filterOption(page, 'observatie', 'Zonder observatie')).toBeVisible();
  await search.fill('');
  await filterAll(page, 'observatie', 'Niets').click();
  await expect(chips(page)).toHaveText(['Observatie: geen']);
  await filterOption(page, 'observatie', 'Zonder observatie').check();
  await expect(chips(page)).toHaveText(['Zonder observatie']);
});

test('narrow window: Filters (n) opens a drawer; Esc closes it and focus returns', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await login(page);
  await screenTab(page, 'toetsen');
  const btn = page.locator('#btn-filters');
  await expect(page.getByRole('complementary', { name: 'Filters' })).toBeHidden();
  await expect(btn).toHaveText('Filters');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.click();
  const drawer = page.getByRole('dialog', { name: 'Filters' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Filters sluiten' })).toBeFocused();
  // Changes apply at once: the chip and the count on the button follow behind the scrim.
  await filterOption(page, 'schoolsoort', 'Vwo').check();
  await expect(chips(page)).toHaveText(['Vwo']);
  await expect(btn).toHaveText('Filters (1)');
  // Tab stays inside the drawer.
  await drawer.getByRole('button', { name: 'Klaar' }).focus();
  await page.keyboard.press('Tab');
  await expect(drawer.getByRole('button', { name: 'Filters sluiten' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(btn).toBeFocused();
  // Leerlingen: the search sits in the title row.
  await screenTab(page, 'leerlingen');
  await expect(page.locator('#screen-leerlingen .screen-header #student-search')).toBeVisible();
  // Wider again: the sidebar is back, and Toetsen has the same choice.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('complementary', { name: 'Filters' })).toBeVisible();
  await expect(filterGroup(page, 'search').locator('#student-search')).toBeVisible();
  await screenTab(page, 'toetsen');
  await expect(filterOption(page, 'schoolsoort', 'Vwo')).toBeChecked();
});

test('Compacte weergave: a switch in the user menu, saved in the user file', async ({ page }) => {
  await login(page);
  await page.locator('#user-badge-btn').click();
  const sw = page.getByRole('switch', { name: 'Compacte weergave' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveClass(/\bcompact\b/);
  await expect(async () => {
    const u = await readMockJson<{ preferences?: { compact?: boolean } }>(
      page,
      `gebruikers/${TEACHER}.json`,
    );
    expect(u.preferences?.compact).toBe(true);
  }).toPass();
  await page.keyboard.press('Escape');
  const row = filterGroup(page, 'schoolsoort').locator('label.fs-opt').first();
  expect((await row.boundingBox())!.height).toBe(24);
  await logout(page);
  await expect(page.locator('html')).not.toHaveClass(/\bcompact\b/);
});

test('Gebruikers: the admin gets a sidebar with only the Vak group', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  const aside = page.getByRole('complementary', { name: 'Filters' });
  await expect(aside.locator('legend')).toHaveText(['Vak']);
  const cards = page.locator('#user-list .gebruiker-card');
  const all = await cards.count();
  await filterOption(page, 'vak', 'Biologie').check();
  await expect(chips(page)).toHaveText(['Biologie']);
  await expect.poll(() => cards.count()).toBeLessThan(all);
  await page.getByRole('button', { name: 'Filter Biologie verwijderen' }).click();
  await expect(cards).toHaveCount(all);
  await expect(filterOption(page, 'vak', 'Alle vakken')).toBeChecked();
});

// Review 50 M1: at 1280 px the results beside the sidebar are under 1000 px: two columns, and the
// rows and trays of the stacks are built for two.
test('Toetsen at 1280 px: two columns, a stack opens its tray inside the grid', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await screenTab(page, 'toetsen');
  const grid = page.locator('#exam-list .tgrid').first();
  const cols = await grid.evaluate(
    (g) => getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length,
  );
  expect(cols).toBe(2);
  const colsUsed = await page
    .locator('#exam-list .tgrid-cell')
    .evaluateAll((cs) => [...new Set(cs.map((c) => (c as HTMLElement).dataset.col))].sort());
  expect(colsUsed).toEqual(['0', '1']);
  const toggle = page.locator('.tstack-toggle').first();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.ttray .tcard').first()).toBeVisible();
  const box = (await grid.boundingBox())!;
  for (const card of await page.locator('.ttray .tcard').all()) {
    const b = (await card.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
  }
  expect(errors).toEqual([]);
});

test('every card tab has a search at the top of the filters, as Leerlingen (step 53)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  const tabs = [
    ['groepen', 'group-search', 'Zoek groep', '#group-list'],
    ['toetsen', 'exam-search', 'Zoek toets', '#exam-list'],
    ['rubrics', 'rubric-search', 'Zoek rubric', '#rubric-list'],
    ['observaties', 'obs-search', 'Zoek observatie', '#obs-list'],
    ['opdrachten', 'opdracht-search', 'Zoek opdracht', '#opdracht-list'],
  ] as const;
  for (const [tab, id, label, list] of tabs) {
    await screenTab(page, tab);
    const group = filterGroup(page, 'search');
    await expect(group.locator('legend')).toHaveText(label);
    const search = group.locator(`#${id}`);
    await expect(search).toHaveAttribute('aria-label', label);
    // The first group of the sidebar, as on Leerlingen.
    await expect(page.locator('#filter-sidebar .fs-group').first()).toHaveAttribute(
      'data-group',
      'search',
    );
    await search.fill('zzz-niets');
    await expect(page.locator(list)).toContainText('gevonden voor deze zoekopdracht.');
    await search.fill('');
    await expect(page.locator(list)).not.toContainText('gevonden voor deze zoekopdracht.');
  }
  // Opdrachten: a full name leaves the matching cards (the fixture names share their start).
  const first = page.locator('#opdracht-list .icard .icard-title').first();
  const naam = (await first.textContent())!.trim();
  const search = page.locator('#opdracht-search');
  await search.fill(naam);
  await expect(page.locator('#opdracht-list .icard').first()).toContainText(naam);
  // The search narrows: "N opdrachten van M" with N < M (review 53 m8: was either form).
  const count = page.locator('#filter-row-opdrachten .filter-count');
  await expect(count).toHaveText(/^\d+ opdracht(en)? van \d+$/);
  const [shown, total] = (await count.textContent())!.match(/\d+/g)!.map(Number);
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(total!);
  // Kept across tab visits; narrow, in the title row.
  await screenTab(page, 'toetsen');
  await screenTab(page, 'opdrachten');
  await expect(search).toHaveValue(naam);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(page.locator('#screen-opdrachten .screen-header #opdracht-search')).toBeVisible();
  expect(errors).toEqual([]);
});

// M3 decision 45 (board 131 D): one row with the title above the filter column, then the chips, the
// count and the buttons; the list starts right under it.
test('the header is one row, also with chips; narrow it holds the search', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [tab, list, count] of [
    ['leerlingen', '#student-list', /^\d+ leerlingen/],
    ['groepen', '#group-list', /^\d+ groepen/],
    ['toetsen', '#exam-list', /^\d+ toets(en)?/],
  ] as const) {
    await screenTab(page, tab);
    const screen = page.locator(`#screen-${tab}`);
    await filterOption(page, 'jaarlaag', 'Klas 6').uncheck();
    await expect(screen.locator('.filter-count')).toHaveText(count);
    const mid = async (l: Locator) => {
      const b = (await l.boundingBox())!;
      return b.y + b.height / 2;
    };
    const title = await mid(screen.locator('h2').first());
    expect(Math.abs((await mid(screen.locator('.filter-chip').first())) - title)).toBeLessThan(3);
    expect(Math.abs((await mid(screen.locator('.filter-count'))) - title)).toBeLessThan(3);
    // Under 130 px from the top; before it was about 180.
    expect((await page.locator(list).boundingBox())!.y).toBeLessThan(130);
    expect((await screen.locator('.filter-chip').first().boundingBox())!.x).toBeGreaterThan(
      (await page.locator('#filter-sidebar').boundingBox())!.width,
    );
    await filterOption(page, 'jaarlaag', 'Klas 6').check();
  }
  await expect(page.getByRole('button', { name: 'PO toevoegen' })).toHaveText('+ PO');
  await expect(page.getByRole('button', { name: 'Toets toevoegen' })).toHaveText('+ Toets');
  // The smallest window: everything in view, nothing beside the page.
  await page.setViewportSize({ width: 900, height: 600 });
  const bar = page.locator('#screen-toetsen .screen-header');
  for (const l of ['h2', '#btn-filters', '.filter-count', '#btn-add-po', '#exam-search'])
    await expect(bar.locator(l)).toBeInViewport({ ratio: 1 });
});

// M3 decisions 44 and 113: one Schoolsoort, Vak and Eigen for the three tabs, remembered for the next
// login.
test('the radios: by keyboard, kept between the tabs, and back after a login', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await screenTab(page, 'groepen');
  const cards = page.locator('#group-list [data-group-card]');
  const all = await cards.count();
  const soort = page.getByRole('group', { name: 'Schoolsoort' });
  await soort.getByRole('radio', { name: 'Alle' }).focus();
  await page.keyboard.press('ArrowDown');
  // The redraw keeps the focus, so the next arrow goes on from here.
  await expect(soort.getByRole('radio', { name: 'Havo', exact: true })).toBeFocused();
  await expect(chips(page)).toHaveText(['Havo']);
  await expect.poll(() => cards.count()).toBeLessThan(all);
  // Groups with both soorten are a choice of their own.
  await page.keyboard.press('ArrowDown');
  await expect(chips(page)).toHaveText(['Havo / vwo']);
  await page.keyboard.press('ArrowDown');
  await expect(soort.getByRole('radio', { name: 'Vwo', exact: true })).toBeChecked();
  await expect(chips(page)).toHaveText(['Vwo']);
  for (const tab of ['toetsen', 'leerlingen']) {
    await screenTab(page, tab);
    await expect(filterOption(page, 'schoolsoort', 'Vwo')).toBeChecked();
    await expect(chips(page)).toHaveText(['Vwo']);
  }
  await logout(page);
  // Not `login`: a reload empties the mock.
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${TEACHER}"]`).click();
  await enterPin(page);
  await screenTab(page, 'groepen');
  await expect(filterOption(page, 'schoolsoort', 'Vwo')).toBeChecked();
  await page.locator('.screen.active .filter-row .filter-clear').click();
  await expect(filterOption(page, 'schoolsoort', 'Alle')).toBeChecked();
  await expect(cards).toHaveCount(all);
  expect(errors).toEqual([]);
});

test('Leerlingen: "Leerlingen zonder groep" under Alle, disabled with Eigen', async ({ page }) => {
  await login(page);
  await screenTab(page, 'leerlingen');
  const eigen = page.getByRole('group', { name: 'Eigen' });
  const zonder = eigen.getByRole('checkbox', { name: 'Leerlingen zonder groep' });
  await expect(zonder).toBeChecked();
  const count = page.locator('#filter-row-leerlingen .filter-count');
  const before = await count.textContent();
  await zonder.focus();
  await page.keyboard.press('Space');
  await expect(zonder).toBeFocused();
  await expect(chips(page)).toHaveText(['Alleen leerlingen met een groep']);
  await eigen.getByRole('radio', { name: 'Eigen leerlingen' }).check();
  await expect(zonder).toBeDisabled();
  await expect(chips(page)).toHaveText(['Eigen leerlingen']);
  await eigen.getByRole('radio', { name: 'Alle leerlingen' }).check();
  await expect(zonder).toBeEnabled();
  await expect(zonder).not.toBeChecked();
  await zonder.check();
  await expect(count).toHaveText(before!);
});

test('Toetsen: Soort resultaat with the colours of the badges', async ({ page }) => {
  await login(page);
  await screenTab(page, 'toetsen');
  const group = page.getByRole('group', { name: 'Soort resultaat' });
  for (const name of [
    'Toets',
    'Praktische opdracht',
    'SE-toets',
    'SE praktische opdracht',
    'Diagnostisch',
  ])
    await expect(group.getByRole('checkbox', { name, exact: true })).toBeChecked();
  const block = group.locator('.fs-swatch.test-badge--se');
  const colour = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await colour(block)).toBe(await colour(page.locator('.tcard .test-badge--se').first()));
  await filterAll(page, 'soort', 'Niets').click();
  await expect(chips(page)).toHaveText(['Geen soort resultaat']);
  await expect(page.locator('#exam-list')).toContainText('Geen toetsen bij deze filters.');
  await group.getByRole('checkbox', { name: 'SE-toets' }).check();
  await expect(chips(page)).toHaveText(['SE-toets']);
  await expect(page.locator('.tcard-pill--kind').first()).toHaveText('SE-toets');
});

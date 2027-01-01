// SPDX-License-Identifier: AGPL-3.0-or-later

// Shared steps for the Playwright tests on the mock build (tiny fixture).

import { expect, type Locator, type Page } from '@playwright/test';
import type { MockApi } from '../src/bridge/mock/mock-api';

export const TEACHER = 'gebr-1756713600001'; // Docent van Natuur, nat + schk
export const YEAR = '2025-2026';
/** The PIN the tests choose at a user's first login (Step 7b). */
export const PIN = '12345';

/** Collects console errors and page errors of the page and its frames. */
const WEBKIT_SELECT_CSP =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not " +
  'appear in the style-src directive of the Content Security Policy.';

/**
 * Lets the page finish what is already queued: two frames, then one task, so every handler of
 * the last input and the promise chains it started (the mock answers without timers) have run.
 * For "nothing more happens" checks on paths without a timer, instead of a fixed wait.
 */
export async function flushTasks(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))),
      ),
  );
}

/**
 * The opened view is done loading: no visible skeleton placeholder left (cards, overviews, charts
 * fill them in the background; tabs not opened yet keep theirs), then what is queued has run.
 */
export async function viewSettled(page: Page): Promise<void> {
  await expect(page.locator('.skel, .skel-region').filter({ visible: true })).toHaveCount(0);
  await flushTasks(page);
}

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  const webkit = page.context().browser()?.browserType().name() === 'webkit';
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Playwright's WebKit reports a style-src-attr violation for every native <select> (its own
    // inner styles; no source sample). The app's code is checked for inline styles in Chromium.
    if (webkit && m.text() === WEBKIT_SELECT_CSP) return;
    errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/**
 * The page that was opened only to read the fixture has finished loading (its login screen is
 * up and no module is still being fetched) before `login` navigates again: WebKit reports an
 * import cut off by that navigation as "Importing a module script failed" (CI run 48272625778).
 * The mock answers before app.js is there.
 */
export async function settledBeforeLogin(page: Page): Promise<void> {
  await expect(page.locator('.subject-card').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** Replaces fixture files (relPath -> JSON value) before the app starts. */
export async function seedFiles(page: Page, files: Record<string, unknown>): Promise<void> {
  await page.addInitScript((f) => {
    (window as unknown as { __maatwerkMockFiles: unknown }).__maatwerkMockFiles = f;
  }, files);
}

/** Runs fn(mock, arg) in the page on its MockApi (no eval: works under the strict CSP). */
export async function withMock<R, A = undefined>(
  page: Page,
  fn: (mock: MockApi, arg: A) => R | Promise<R>,
  arg?: A,
): Promise<R> {
  // The bridge installs the mock asynchronously after the page loads.
  const handle = await page.waitForFunction(
    () => (window as unknown as { __maatwerkMock?: MockApi }).__maatwerkMock,
  );
  return handle.evaluate(fn as never, arg as never) as Promise<R>;
}

/** Fixture file as JSON, read through the MockApi. */
export function readMockJson<T = unknown>(page: Page, relPath: string): Promise<T> {
  return withMock(page, (m, p) => JSON.parse(m.peek(p) ?? 'null'), relPath) as Promise<T>;
}

/** `school.json` with these combined vakken in the sectie, to seed (the page is at `/`). */
export async function schoolWithVakken(
  page: Page,
  sectie: string,
  sets: string[][],
): Promise<Record<string, unknown>> {
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  const combinaties = { schoolsoorten: [], vakken: sets };
  return {
    'school.json': {
      ...school,
      secties: { ...school.secties, [sectie]: { ...school.secties[sectie], combinaties } },
    },
  };
}

/**
 * The file of an exam that the group takes too, for `seedFiles`: a group added to the fixture is not
 * in the `groepen` of its exams (M3 decision 72).
 */
export async function withGroep(
  page: Page,
  examId: string,
  groupId: string,
): Promise<Record<string, unknown>> {
  const rel = `${YEAR}/exams/${examId}.json`;
  const exam = await readMockJson<{ groepen?: string[] }>(page, rel);
  return { [rel]: { ...exam, groepen: [...(exam.groepen ?? []), groupId] } };
}

/**
 * The PIN step after a badge click: chooses `pin` at the first login (and
 * confirms the admin's recovery codes) or types it at a later one.
 */
export async function enterPin(page: Page, pin = PIN): Promise<void> {
  const first = page.locator('#pin-new');
  const again = page.locator('#pin-input');
  await expect(first.or(again)).toBeVisible();
  if (await first.isVisible()) {
    await first.fill(pin);
    await page.locator('#pin-repeat').fill(pin);
    await page.locator('#pin-ok').click();
    const codes = page.locator('#codes-kept');
    // The badge in the top bar appears once the login is complete.
    await expect(codes.or(page.locator('#user-badge-btn:not(.hidden)'))).toBeVisible();
    if (await codes.isVisible()) {
      await codes.check();
      await page.locator('#codes-done').click();
    }
  } else {
    await again.fill(pin);
    await page.locator('#pin-ok').click();
  }
}

/**
 * Chooses a vak on the login screen. Clicking a chosen tile again goes back
 * (spec 4.2), so a chosen tile is left alone (the last vak is only
 * highlighted at the start since step 35).
 */
export async function chooseVak(page: Page, subject: string): Promise<void> {
  const tile = page.locator(`.subject-card[data-subject="${subject}"]`);
  await expect(tile).toBeVisible();
  if ((await tile.getAttribute('aria-pressed')) !== 'true') await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
}

/** Row `i` of the question table (Toets bewerken, Nieuwe toets step 2). */
export const vraag = (page: Page, i: number): Locator =>
  page.locator(`.questions-table .q-rij[data-qi="${i}"]`);

/** Opens a tab of Toets bewerken. */
export async function toetsTab(
  page: Page,
  tab: 'vragen' | 'gegevens' | 'observaties',
): Promise<void> {
  await page.locator(`.dlg--exam-edit .dlg-tab[data-tab="${tab}"]`).click();
  await expect(page.locator(`#tab-${tab}`)).toBeVisible();
}

/** Types the maximum of a question in Toets bewerken. */
export async function typePunten(page: Page, i: number, punten: number): Promise<void> {
  const field = vraag(page, i).locator('.spin-val');
  await field.fill(String(punten));
  await field.press('Tab');
}

/** Opens the app and logs in (default: the nat teacher). */
export async function login(page: Page, subject = 'nat', userId = TEACHER): Promise<void> {
  await page.goto('/');
  await chooseVak(page, subject);
  await page.locator(`.user-badge[data-user-id="${userId}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
}

/**
 * One mark for a Nieuwe toets in step 1: with a havo/vwo class among its groepen, as in klas 3 of the
 * fixture, it starts with two (M6 decision 68), and the first save of those asks about Maatwerk 1.6.
 */
export const eenCijfer = (page: Page): Promise<void> =>
  page.getByRole('dialog').getByRole('button', { name: 'Eén cijfer', exact: true }).click();

/** "Uitloggen" in the user menu behind the top-bar avatar (opened unless it is open). */
export async function logout(page: Page): Promise<void> {
  if (!(await page.locator('#user-menu').isVisible()))
    await page.locator('#user-badge-btn').click();
  await page.locator('#acc-logout').click();
}

/**
 * Opens the stack (Toetsen, step 33) whose tray holds the attempt card of `examId`, if that card
 * is not the first menu of the exam and the stack is closed. A test without resits: nothing.
 */
export async function openStackOf(page: Page, examId: string): Promise<void> {
  const holder = page.locator('.ttray-card').filter({
    has: page.locator(`[data-action="exam-menu"][data-id="${examId}"]`),
  });
  if (!(await holder.count())) return;
  const stackOf = await holder.first().getAttribute('data-stack-of');
  const toggle = page.locator(`[data-action="exam-attempts"][data-examid="${stackOf}"]`);
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(holder.first()).not.toHaveAttribute('inert', '');
}

/**
 * Opens the ⋮ menu behind `btn` (an exam card's). Scroll first, let two frames pass, then click
 * once (backlog 7c): Playwright's scroll-into-view delivers its `scroll` event a frame after the
 * click. Since step 53 the menu follows its button on a scroll and closes only when the button
 * leaves the view, so this is belt and braces.
 */
export async function openMenuAt(btn: Locator): Promise<void> {
  const page = btn.page();
  await btn.scrollIntoViewIfNeeded();
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  await btn.click();
  await expect(page.locator('.exam-menu')).toBeVisible();
}

/** Opens the ⋮ menu of the first card matching `selector` on Toetsen (default: not a stack). */
export async function openExamMenu(
  page: Page,
  selector = '[data-action="exam-menu"]:not([data-kind="summary"])',
): Promise<void> {
  await openMenuAt(page.locator(selector).first());
}

export async function examMenuItem(page: Page, examId: string, item: string): Promise<void> {
  await expect(page.locator('#exam-list .tcard').first()).toBeVisible();
  if (
    !(await page
      .locator(`.tcard [data-action="exam-menu"][data-id="${examId}"]`)
      .first()
      .isVisible())
  )
    await openStackOf(page, examId);
  await openExamMenu(page, `[data-action="exam-menu"][data-id="${examId}"]`);
  await page.getByRole('menuitem', { name: item }).click();
}

/** Opens a Toetsen card menu by its full button selector and picks an item. */
export async function examMenuPick(page: Page, selector: string, item: string): Promise<void> {
  await openExamMenu(page, selector);
  await page.getByRole('menuitem', { name: item }).click();
}

/** Opens the ⋮ menu of a card (Observaties, Opdrachten) and clicks an item (step 34). */
export async function cardMenu(card: Locator, item: string): Promise<void> {
  const page = card.page();
  await card.getByRole('button', { name: 'Meer acties' }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

/** Opens an opdracht (the first, or `id`) in the editor from its card's ⋮ menu (step 34b). */
export async function openOpdrachtEditor(page: Page, id?: string): Promise<void> {
  const card = id
    ? page.locator(`#opdracht-list [data-opd-card="${id}"]`)
    : page.locator('#opdracht-list .icard').first();
  await cardMenu(card, 'Openen in de editor');
}

/** Opens Instellingen and its item `item` (step 45, the settings menu). */
export async function openSettings(page: Page, item: string): Promise<void> {
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  await settingsItem(page, item);
}

/** Shows the item `item` of the open settings menu. */
export async function settingsItem(page: Page, item: string): Promise<void> {
  await page.locator(`.settings-menu__item[data-item="${item}"]`).click();
  await expect(page.locator(`.settings-menu__pane[data-item="${item}"]`)).toBeVisible();
}

/** A group of the filter sidebar (step 50): `schoolsoort`, `jaarlaag`, `eigen`, `toetstype`, … */
export function filterGroup(page: Page, group: string): Locator {
  return page.locator(`#filter-sidebar .fs-group[data-group="${group}"]`);
}

/** An option (checkbox or radio) of a sidebar group, by its label. */
export function filterOption(page: Page, group: string, label: string): Locator {
  return filterGroup(page, group)
    .locator('label.fs-opt')
    .filter({ has: page.locator('.fs-opt-label', { hasText: new RegExp(`^${label}$`) }) })
    .locator('input');
}

/** "Alles" or "Niets" of a sidebar group. */
export function filterAll(page: Page, group: string, which: 'Alles' | 'Niets'): Locator {
  return filterGroup(page, group).locator('.fs-link', { hasText: which });
}

/** The roles of the secties in `school.json`: `{ nat: { voorzitter, gast, … } }`. */
export type Roles = Record<string, Record<string, unknown>>;
const ROLES = ['voorzitter', 'secretaris', 'gast'];
type School = Record<string, unknown> & { secties?: Roles };

/** `school` with exactly these roles; the secties keep their vakken (1.3). */
export function withRoles(school: Record<string, unknown>, roles: Roles): School {
  const secties = Object.entries((school as School).secties ?? {}).map(([key, s]) => {
    const rest = Object.entries(s).filter(([k]) => !ROLES.includes(k));
    return [key, { ...Object.fromEntries(rest), ...roles[key] }];
  });
  return { ...school, secties: Object.fromEntries(secties) as Roles };
}

/** Only the roles that are set, of the secties that have one. */
export function rolesOf(school: Record<string, unknown>): Roles {
  const secties = Object.entries((school as School).secties ?? {}).map(
    ([key, s]) =>
      [key, Object.fromEntries(Object.entries(s).filter(([k]) => ROLES.includes(k)))] as const,
  );
  return Object.fromEntries(secties.filter(([, r]) => Object.keys(r).length));
}

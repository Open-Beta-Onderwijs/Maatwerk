// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 26: the splash (F-06) and the login screen (V-04, design spec 4.1-4.2):
// stages, the avatar flight and its reverse, the inline PIN, keyboard flow and
// the reduced-motion fallback. Every page load starts a fresh MockApi.

import { expect, test, type Page } from '@playwright/test';
import { PIN, TEACHER, enterPin, logout, readMockJson, seedFiles, withRoles } from './helpers';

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
  await expect(page.locator('.login-mark-hint')).toHaveText('Kies je sectie');
  await expect(tile(page, 'nat')).toHaveCSS('width', '144px');

  await tile(page, 'nat').click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await expect(tile(page, 'nat')).toHaveAttribute('aria-pressed', 'true');
  // The strip (M3 board 113 A): the chosen sectie with its name, the others as an emoji.
  await expect(tile(page, 'nat')).toHaveCSS('height', '44px');
  await expect(tile(page, 'bio')).toHaveCSS('width', '44px');
  await expect(tile(page, 'nat')).toHaveAccessibleName('Natuurkunde');
  await expect(tile(page, 'bio')).toHaveAccessibleName('Biologie');
  await expect(page.locator('.login-group-label')).toContainText(['Docenten', 'Beheer']);
  await expect(badge(page).locator('.avatar')).toHaveClass(/avatar--round/);
  await expect(badge(page, 'admin').locator('.avatar')).toHaveClass(/avatar--square/);

  // The chosen tile again: back to the start.
  await tile(page, 'nat').click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'start');
  await expect(tile(page, 'nat')).toHaveAttribute('aria-pressed', 'false');
});

test('fourteen secties: rows of seven or five, and the users stay below the strip', async ({
  page,
}) => {
  await page.goto('/');
  const school = await readMockJson<{ secties: Record<string, unknown> }>(page, 'school.json');
  const secties = { ...school.secties };
  for (let i = 0; i < 10; i++) secties[`s${i}`] = { naam: `Sectie ${i}`, vakken: [] };
  await seedFiles(page, { 'school.json': { ...school, secties } });
  const row = async () => {
    const boxes = await page
      .locator('.login-tile')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    return boxes.filter((top) => top === boxes[0]).length;
  };
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await expect(page.locator('.login-tile')).toHaveCount(14);
  expect(await row()).toBe(7);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(tile(page, 'nat')).toHaveCSS('width', '132px');
  expect(await row()).toBe(5);
  await tile(page, 'nat').click();
  await expect(tile(page, 'nat')).toHaveCSS('height', '44px');
  const bottom = () =>
    page
      .locator('.login-tile')
      .evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().bottom)));
  const users = (await page.locator('.login-users').boundingBox())!;
  await expect.poll(bottom).toBeLessThan(users.y);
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

// Review 1.0 B1: the form kept the first user's listeners, so B's PIN went to A as well.
test("pick A, back, pick B: the first PIN and the session are B's", async ({ page }) => {
  await seedSectie(page, 2);
  const [a, b] = ['gebr-e2e-00', 'gebr-e2e-01'];
  await tile(page, 'nat').click();
  await badge(page, a).click();
  await landed(page);
  await page.getByRole('button', { name: 'Andere gebruiker' }).click();
  await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
  await badge(page, b).click();
  await enterPin(page);
  await expect(page.locator('#user-badge-btn')).toHaveAttribute('title', /^Jan Jansen/);
  const pinHash = (id: string) =>
    readMockJson<{ pinHash: string | null }>(page, `gebruikers/${id}.json`).then((u) => u.pinHash);
  expect(await pinHash(a)).toBeNull();
  expect(await pinHash(b)).toBeTruthy();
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

// Step 49 (docs/archive/phase-2/design/step-49-login.md): lines, headings, captions, keyboard, band.

/** `n` extra nat teachers, the default teacher as voorzitter and the gast switched on. */
async function seedSectie(page: Page, n: number): Promise<void> {
  await page.goto('/');
  await expect(tile(page, 'nat')).toBeVisible();
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  const files: Record<string, unknown> = {
    'school.json': withRoles(school, { nat: { gast: true, voorzitter: TEACHER } }),
  };
  for (let i = 0; i < n; i++) {
    const id = `gebr-e2e-${String(i).padStart(2, '0')}`;
    files[`gebruikers/${id}.json`] = {
      id,
      voornaam: i === 0 ? 'Jan' : i === 1 ? 'Jan' : `Leraar${String(i).padStart(2, '0')}`,
      tussenvoegsel: i === 0 ? 'de' : undefined,
      achternaam: i === 0 ? 'Vries' : i === 1 ? 'Jansen' : 'Test',
      afkorting: i === 0 ? 'VRI' : i === 1 ? 'JAN' : i === 2 ? null : `T${i}`,
      kleur: '#1B2230',
      actief: true,
      isAdmin: false,
      vakken: ['nat'],
      pinHash: null,
      _meta: { rev: 1 },
    };
  }
  await seedFiles(page, files);
  await page.goto('/');
}

const userTiles = (page: Page, line: string) =>
  page.locator(`.login-users [data-line="${line}"] .login-user`);

test('step 49: every category on its line, a two-role teacher twice, captions', async ({
  page,
}) => {
  await seedSectie(page, 3);
  // The vak tiles are alphabetical.
  await expect(page.locator('.login-tile .subject-label')).toHaveText([
    'Biologie',
    'Natuurkunde',
    'Scheikunde',
    'Wiskunde',
  ]);
  await tile(page, 'nat').click();
  await expect(page.locator('.login-group-title')).toHaveText([
    'Docenten',
    'Sectievoorzitter & -secretaris',
    'Gast',
    'Beheer',
  ]);
  await expect(page.locator('.login-group[data-group="docenten"] .login-group-count')).toHaveText(
    '4',
  );
  // Voornaam, then achternaam without the tussenvoegsel: Jan Jansen before Jan de Vries.
  const names = await userTiles(page, 'docenten').evaluateAll((els) =>
    els.map((e) => e.getAttribute('aria-label')),
  );
  expect(names.slice(0, 3)).toEqual([
    'Docent van Natuur, docent, DVN',
    'Jan Jansen, docent, JAN',
    'Jan de Vries, docent, VRI',
  ]);
  // The caption is the title; the avatar the afkorting, else the initials (user 2026-12-07).
  await expect(badge(page).locator('.badge-caption')).toHaveText('Docent');
  const noAfk = page.locator('.login-user[data-user-id="gebr-e2e-02"]');
  await expect(noAfk.locator('.badge-caption')).toHaveText('Docent');
  await expect(noAfk.locator('.avatar-initials')).toHaveText(/^[A-Z]{1,2}$/);
  // The voorzitter who teaches: round on Docenten, square on the role line.
  await expect(badge(page).locator('.avatar')).toHaveClass(/avatar--round/);
  const vz = page.locator(`.badge-voorzitter[data-voorzitter-id="${TEACHER}"]`);
  await expect(vz.locator('.avatar')).toHaveClass(/avatar--square/);
  await expect(vz.locator('.badge-caption')).toHaveText('Voorzitter');
  await expect(vz).toHaveAttribute('aria-label', /, sectievoorzitter$/);
  // Gast and Beheer share the second row.
  await expect(page.locator('[data-line="ga"] .login-group')).toHaveCount(2);
  await expect(page.locator('[data-line="ga"] .badge-caption')).toHaveText(['Gast', 'Beheerder']);
  await expect(page.locator('.badge-gast')).toHaveAttribute('aria-label', 'Gast, gastaccount');
  // Everything fits: no band, nothing scrolls.
  await expect(page.locator('.login-users')).not.toHaveClass(/login-users--band/);
});

test('step 49: one Tab stop per line, arrows and a letter move within it', async ({
  page,
  browserName,
}) => {
  // WebKit on macOS follows Safari: Tab skips plain buttons ("Over Maatwerk") unless the
  // user turned on full keyboard access; Option+Tab reaches every control.
  const mac = browserName === 'webkit' && process.platform === 'darwin';
  const tab = mac ? 'Alt+Tab' : 'Tab';
  const backTab = mac ? 'Alt+Shift+Tab' : 'Shift+Tab';
  await seedSectie(page, 3);
  await tile(page, 'nat').focus();
  await page.keyboard.press('Enter');
  const docenten = userTiles(page, 'docenten');
  await expect(docenten.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(docenten.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(docenten.last()).toBeFocused();
  // No wrap into the next line.
  await page.keyboard.press('ArrowRight');
  await expect(docenten.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(docenten.first()).toBeFocused();
  // J, J again: the other Jan.
  await page.keyboard.press('j');
  await expect(docenten.nth(1)).toBeFocused();
  await page.keyboard.press('j');
  await expect(docenten.nth(2)).toBeFocused();
  // Tab: the role line, then Gast/Beheer, then "Over Maatwerk".
  await page.keyboard.press(tab);
  await expect(userTiles(page, 'bestuur').first()).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.locator('.badge-gast')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(badge(page, 'admin')).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.locator('.login-about')).toBeFocused();
  // Back into the Docenten line: the tile that had the focus last.
  await page.keyboard.press(backTab);
  await expect(badge(page, 'admin')).toBeFocused();
  await page.keyboard.press(backTab);
  await page.keyboard.press(backTab);
  await expect(docenten.nth(2)).toBeFocused();
});

test('step 49: many teachers scroll above a pinned band', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await seedSectie(page, 33);
  await tile(page, 'nat').click();
  const panel = page.locator('.login-users');
  await expect(panel).toHaveClass(/login-users--band/);
  await expect(page.locator('.login-track')).toBeVisible();
  // The role, Gast and Beheer tiles stay in view; the last teacher is below the fold.
  await expect(page.locator('.badge-gast')).toBeInViewport();
  await expect(badge(page, 'admin')).toBeInViewport();
  const last = userTiles(page, 'docenten').last();
  await expect(last).not.toBeInViewport({ ratio: 1 });
  // The keyboard brings it into view.
  await userTiles(page, 'docenten').first().focus();
  await page.keyboard.press('End');
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.login-scroll')).not.toHaveClass(/is-more/);
});

// Review 49 m4: the window sizes the design names, below the 1100 px layout.
for (const [width, height] of [
  [1024, 700],
  [900, 600],
] as const) {
  test(`step 49 at ${width} x ${height}: ↑ ↓ in a wrapped line; back keeps the Tab stop`, async ({
    page,
    browserName,
  }) => {
    // WebKit on macOS: Option+Tab reaches every control (see the Tab stop test above).
    const mac = browserName === 'webkit' && process.platform === 'darwin';
    await page.setViewportSize({ width, height });
    await seedSectie(page, 33);
    await tile(page, 'nat').click();
    await expect(page.locator('.login-users')).toHaveClass(/login-users--band/);
    const docenten = userTiles(page, 'docenten');
    await expect(badge(page, 'admin')).toBeInViewport();

    // The tiles' entry animation moves them: measure once it is over.
    await expect(page.locator('.login-users')).not.toHaveClass(/login-users--enter/);
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.login-user')].every((t) => t.getAnimations().length === 0),
    );
    // ↓ goes to the row below, to the tile nearest under it; ↑ comes back.
    await docenten.nth(1).focus();
    const from = (await docenten.nth(1).boundingBox())!;
    await page.keyboard.press('ArrowDown');
    const below = page.locator('.login-user:focus');
    const to = (await below.boundingBox())!;
    expect(to.y).toBeGreaterThan(from.y + from.height / 2);
    expect(Math.abs(to.x - from.x)).toBeLessThan(from.width);
    // 0.99: at 900 x 600 the tile ends a third of a pixel below the scroll area (subpixel layout).
    await expect(below).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press('ArrowUp');
    await expect(docenten.nth(1)).toBeFocused();
    // ↑ on the first row stays put.
    await page.keyboard.press('ArrowUp');
    await expect(docenten.nth(1)).toBeFocused();

    // A user further down: Escape and "Andere gebruiker" both make it the line's Tab stop.
    const chosen = docenten.nth(5);
    for (const how of ['Escape', 'Andere gebruiker'] as const) {
      await chosen.focus();
      await page.keyboard.press('Enter');
      await expect(stage(page)).toHaveAttribute('data-stage', 'user');
      await landed(page);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else await page.getByRole('button', { name: 'Andere gebruiker' }).click();
      await expect(stage(page)).toHaveAttribute('data-stage', 'vak');
      await expect(chosen).toBeFocused();
      await expect(chosen).toHaveAttribute('tabindex', '0');
      await expect(docenten.first()).toHaveAttribute('tabindex', '-1');
      // Tab out and back in lands on it again.
      await page.keyboard.press(mac ? 'Alt+Tab' : 'Tab');
      await expect(chosen).not.toBeFocused();
      await page.keyboard.press(mac ? 'Alt+Shift+Tab' : 'Shift+Tab');
      await expect(chosen).toBeFocused();
    }
  });
}

test('step 49: a dark ring colour is lifted on the dark theme', async ({ page }) => {
  await seedSectie(page, 1);
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await tile(page, 'nat').click();
  const avatar = page.locator('.login-user[data-user-id="gebr-e2e-00"] .avatar');
  await expect(avatar).toHaveCSS('border-top-color', 'rgb(201, 206, 216)');
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await expect(avatar).toHaveCSS('border-top-color', 'rgb(27, 34, 48)');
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

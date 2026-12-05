// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten (step 48, F-38): the thread in Scores invoeren (design 3.1). The tests drive the
// mock build; the rights are the core's (mirrored by mock-berichten.ts, Vitest).

import { expect, test, type Page } from '@playwright/test';
import { EXAMS, openGrid } from './grid-driver';
import { examMenuPick, login, seedFiles, TEACHER, watchErrors, withMock, YEAR } from './helpers';
import { PO_ID, poSeed } from './po-seed';

const THREAD = `toets_${YEAR}_${EXAMS.h2}`;

const panel = (page: Page) => page.locator('.sc-ber-side');
const input = (page: Page) => panel(page).locator('.ber-input');

test.describe('Berichten in Scores invoeren', () => {
  test('opens the side panel, posts with a # chip and marks that column', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 }); // room to grow (design: 1920 x 1080)
    await openGrid(page, EXAMS.h2);
    const btn = page.locator('#sc-berichten');
    await expect(btn).toHaveAttribute('aria-label', 'Berichten, geen ongelezen');
    const before = await page.locator('.dlg.modal-scores').boundingBox();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator('.ber-empty')).toContainText('Nog geen berichten');
    // Decision 122: the modal grew (the window has room) instead of covering the grid.
    await expect
      .poll(async () => (await page.locator('.dlg.modal-scores').boundingBox())!.width)
      .toBeGreaterThan(before!.width);
    // The panel sits beside the grids, never over a cell.
    const grid = (await page.locator('#sc-grid-container').boundingBox())!;
    const side = (await panel(page).boundingBox())!;
    expect(grid.x + grid.width).toBeLessThanOrEqual(side.x + 1);

    await input(page).click();
    await page.keyboard.type('Kijk naar #');
    const list = panel(page).locator('.ber-sugg');
    await expect(list).toBeVisible();
    await expect(list.getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(input(page).locator('.ber-chip--vraag')).toHaveCount(1);
    await page.keyboard.type('graag');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('tweede regel');
    await page.keyboard.press('Enter');

    const msg = panel(page).locator('.ber-msg--own');
    await expect(msg).toHaveCount(1);
    await expect(msg.locator('.ber-name')).toContainText('Jij ·');
    await expect(msg.locator('.ber-text')).toContainText('graag\ntweede regel');
    const chip = msg.locator('button.ber-chip--vraag');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.score-grid-table th.sc-ber-mark').first()).toBeVisible();
    await expect(page.locator('.sc-ber-mark-note')).toContainText('Gemarkeerd: vraag');
    await page.locator('.sc-ber-mark-x').click();
    await expect(page.locator('.score-grid-table th.sc-ber-mark')).toHaveCount(0);

    // The message file is in berichten/ with the tag (and the generic read refuses it).
    const stored = await withMock(
      page,
      (m, t) =>
        m.berichtenThread(t).then((v) => v.messages.map((x) => ({ text: x.text, tags: x.tags }))),
      THREAD,
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]!.tags![0]).toMatchObject({ kind: 'vraag' });

    // Escape in the empty composer closes the panel, not the modal.
    await input(page).click();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator('.dlg.modal-scores')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a colleague's message shows as an unread pill until the panel opens", async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    // A colleague writes from another machine; the watcher reports the new file.
    const author = await withMock(
      page,
      async (m, { t, me }) => {
        const users = (await m.readAllJson('gebruikers')) as { id: string; actief?: boolean }[];
        const other = users.find((u) => u.id !== me && u.actief !== false)!.id;
        const id = '20261205T090000000Z-0a0b0c0d';
        m.externalWrite(`berichten/${t}/${id}.json`, {
          id,
          author: other,
          createdAt: '2026-12-05T09:00:00.000Z',
          text: 'Wie heeft vraag 3 al nagekeken?',
          tags: [],
        });
        return other;
      },
      { t: THREAD, me: TEACHER },
    );
    expect(author).toBeTruthy();
    const btn = page.locator('#sc-berichten');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await expect(btn).toHaveAttribute('aria-label', 'Berichten, 1 ongelezen');
    await btn.click();
    await expect(panel(page).locator('.ber-new')).toContainText('Nieuw · 1 bericht');
    await expect(btn.locator('.ber-pill')).toHaveText('');
  });
});

test.describe('Berichten in the PO scores', () => {
  test('# offers categorieën; a categorie chip marks its column', async ({ page }) => {
    const errors = watchErrors(page);
    await seedFiles(page, await poSeed(page, { scores: true }));
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    await examMenuPick(page, `[data-action="exam-menu"][data-id="${PO_ID}"]`, 'Scores invoeren');
    const btn = page.locator('#po-sc-berichten');
    await btn.click();
    const side = page.locator('.po-ber-side');
    await expect(side).toBeVisible();
    await expect(side.locator('.ber-trigger')).toHaveText([
      '@ Collega',
      '# Categorie',
      '& Leerling',
    ]);
    await side.locator('.ber-input').click();
    await page.keyboard.type('#');
    const list = side.locator('.ber-sugg');
    await expect(list.locator('.ber-sugg-section').first()).toHaveText('Categorieën');
    await page.keyboard.press('Enter');
    await page.keyboard.type('klopt niet');
    await page.keyboard.press('Enter');
    const chip = side.locator('.ber-msg--own button.ber-chip--categorie');
    await expect(chip).toHaveCount(1);
    await chip.click();
    // The first categorie is the fourth column (#, Naam, Klas before it).
    await expect(page.locator('.po-sc-table thead th').nth(3)).toHaveClass(/sc-ber-mark/);
    await expect(page.locator('.po-sc-table td.sc-ber-mark').first()).toBeVisible();
    await chip.click();
    await expect(page.locator('.po-sc-table .sc-ber-mark')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Berichten in the opdracht preview', () => {
  test('the drawer slides over the pages; @ and # observatie only; Escape closes it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' }); // the panel's slide would move the pages
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await page.locator('#opdracht-list .icard').first().locator('.icard-desc').click();
    const preview = page.locator('#opd-preview');
    await expect(preview.locator('.opd-page').first()).toBeVisible();
    const pageBox = (await preview.locator('.opd-page').first().boundingBox())!;
    const btn = preview.locator('[data-preview="berichten"]');
    await btn.click();
    const drawer = preview.locator('.opd-ber-drawer');
    await expect(drawer).toBeVisible();
    // Over the pages: they do not move.
    expect((await preview.locator('.opd-page').first().boundingBox())!.x).toBe(pageBox.x);
    await expect(drawer.locator('.ber-trigger')).toHaveText(['@ Collega', '# Observatie']);
    await expect(drawer.locator('.ber-audience')).toContainText('en wie getagd is');
    await drawer.locator('.ber-input').click();
    await page.keyboard.type('Opgave 2 klopt niet');
    await page.keyboard.press('Enter');
    await expect(drawer.locator('.ber-msg--own')).toHaveCount(1);
    // Escape in the empty composer closes the drawer, not the preview.
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(preview).toBeVisible();
    await expect(btn).toBeFocused();
    expect(errors).toEqual([]);
  });
});

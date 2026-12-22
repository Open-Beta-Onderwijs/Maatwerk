// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten (step 48, F-38): the thread in Scores invoeren (design 3.1). The tests drive the
// mock build; the rights are the core's (mirrored by mock-berichten.ts, Vitest).

import { expect, test, type Page } from '@playwright/test';
import { EXAMS, openGrid } from './grid-driver';
import {
  chooseVak,
  examMenuPick,
  login,
  openOpdrachtEditor,
  readMockJson,
  seedFiles,
  TEACHER,
  watchErrors,
  withMock,
  YEAR,
  withRoles,
} from './helpers';
import { PO_ID, poSeed } from './po-seed';

const THREAD = `toets_${YEAR}_${EXAMS.h2}`;

/** A folder for screenshots of the open panels (design check by hand): BERICHTEN_SHOTS=<dir>. */
const SHOTS = process.env.BERICHTEN_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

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
    // 0.47.1: the dialog widens in an animation; measure where it ends.
    await page.waitForFunction(
      () =>
        document.querySelector('.dlg.modal-scores')!.getAnimations({ subtree: true }).length === 0,
    );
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
    await shot(page, '1-scores-panel');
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

  // 0.46.3 (user, 2026-12-10): a score table wider than the minimum modal widened the modal for
  // the panel, but closing the panel left it that wide.
  test('a modal grown for a wide table shrinks back when the panel closes', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openGrid(page, EXAMS.h2);
    // A table wider than the minimum width (1320 px): the modal grows to it.
    // Every section, also the ones built after the first (idle time), so set again while
    // polling; a resize makes the dialog measure again (it watches DOM changes, not styles).
    const widen = () =>
      page.evaluate(() => {
        for (const s of document.querySelectorAll<HTMLElement>('.score-group-section'))
          s.style.minWidth = '1500px';
        window.dispatchEvent(new Event('resize'));
      });
    const dlg = page.locator('.dlg.modal-scores');
    const width = async () => Math.round((await dlg.boundingBox())!.width);
    await expect.poll(async () => (await widen(), await width())).toBeGreaterThan(1500);
    const before = await width();
    const btn = page.locator('#sc-berichten');
    await btn.click();
    await expect(panel(page)).toBeVisible();
    await expect.poll(width).toBeGreaterThan(before + 200);
    await btn.click();
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(width).toBe(before);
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
    await shot(page, '2-po-panel');
    await chip.click();
    await expect(page.locator('.po-sc-table .sc-ber-mark')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('PO beoordelen has the PO thread; a chip marks the card; Volgende keeps it open', async ({
    page,
  }) => {
    // Step 53 (user 2026-12-09): the same thread as the PO scores.
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedFiles(page, await poSeed(page, { grading: true }));
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    await examMenuPick(page, `[data-action="exam-menu"][data-id="${PO_ID}"]`, 'Scores invoeren');
    await page.locator('[data-grade-group="pg-1"]').click();
    const d = page.locator('.dlg--po-grade');
    const btn = d.locator('#po-gr-berichten');
    await expect(btn).toBeVisible();
    await btn.click();
    const side = d.locator('.ber-side');
    await expect(side).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await side.locator('.ber-input').click();
    await page.keyboard.type('#');
    await expect(side.locator('.ber-sugg-section').first()).toHaveText('Categorieën');
    await page.keyboard.press('Enter');
    await page.keyboard.type('zie de meting');
    await page.keyboard.press('Enter');
    const chip = side.locator('.ber-msg--own button.ber-chip--categorie');
    await expect(chip).toHaveCount(1);
    await chip.click();
    await expect(d.locator('.po-gr-cat.sc-ber-mark')).toHaveCount(1);
    await shot(page, '2b-po-grade-panel');
    // Volgende reopens the modal for the next projectgroep: the panel stays open.
    await d.locator('#po-gr-next').click();
    await expect(d.locator('.dlg-title')).toHaveText('Projectgroep 2 beoordelen');
    await expect(d.locator('.ber-side .ber-msg')).toHaveCount(1);
    // Closed, the PO scores' button shows the same thread.
    await d.locator('#po-gr-done').click();
    await expect(d).toHaveCount(0);
    await page.locator('#po-sc-berichten').click();
    await expect(page.locator('.po-ber-side .ber-msg')).toHaveCount(1);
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
    await shot(page, '3-opdracht-drawer');
    // Escape in the empty composer closes the drawer, not the preview.
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(preview).toBeVisible();
    await expect(btn).toBeFocused();
    expect(errors).toEqual([]);
  });
});

test.describe('the @ colleague list (hotfix, user 2026-12-08)', () => {
  test('full names; the first name matches; a colleague not linked is lighter', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await page.locator('#opdracht-list .icard').first().locator('.icard-desc').click();
    const preview = page.locator('#opd-preview');
    await preview.locator('[data-preview="berichten"]').click();
    const drawer = preview.locator('.opd-ber-drawer');
    await drawer.locator('.ber-input').click();
    await page.keyboard.type('@');
    const rows = drawer.locator('.ber-sugg-row');
    // The nat opdracht's thread: the admin is linked, the bio teacher is not.
    await expect(rows.locator('.ber-sugg-name')).toHaveText(['Administrator', 'Docent Leven']);
    await expect(rows.nth(0)).not.toHaveClass(/ber-sugg-row--dim/);
    await expect(rows.nth(1)).toHaveClass(/ber-sugg-row--dim/);
    await expect(rows.nth(1).locator('.ber-sugg-sub')).toHaveText(
      'DLE · niet gekoppeld, leest mee na tag',
    );
    const color = (i: number) =>
      rows
        .nth(i)
        .locator('.ber-sugg-name')
        .evaluate((el) => getComputedStyle(el).color);
    expect(await color(1)).not.toBe(await color(0));
    await shot(page, '6-collega-list');
    // The first name matches; the chip keeps the short label.
    await page.keyboard.type('Docent');
    await expect(rows.locator('.ber-sugg-name')).toHaveText(['Docent Leven']);
    await page.keyboard.press('Enter');
    await expect(drawer.locator('.ber-input .ber-chip--collega')).toContainText('Docent Leven');
    expect(errors).toEqual([]);
  });
});

test.describe('Berichten in the Opdrachten-editor', () => {
  test('BERICHT rail button and the AI-assistent | Berichten tabs share the column', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1600, height: 900 });
    await login(page);
    await withMock(
      page,
      (m, g) => m.ai.saveSettings(g, { enabled: true, timeLimitMinutes: 5, noticeSeen: true }),
      TEACHER,
    );
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await openOpdrachtEditor(page);
    const frame = page.frameLocator('#editor-frame');
    await expect(frame.locator('.cm-content')).toBeVisible();
    const railBtn = frame.locator('#ber-rail .ber-rail-btn');
    await expect(railBtn).toHaveAttribute('aria-label', 'Berichten, geen ongelezen');

    // Open the AI chat first, then Berichten: the chat keeps its state behind the tab.
    await frame.getByRole('button', { name: 'Claude Code', exact: true }).click();
    const aiPanel = frame.locator('#ai-panel');
    await expect(aiPanel).toBeVisible();
    await frame.locator('#ai-panel .ber-tab[data-tab="ber"]').click();
    const berPanel = frame.locator('#ber-panel');
    await expect(berPanel).toBeVisible();
    await expect(aiPanel).toBeHidden();
    await expect(railBtn).toHaveAttribute('aria-pressed', 'true');
    // No own header in the column; @ and # observatie only.
    await expect(berPanel.locator('.ber-head')).toHaveCount(0);
    await expect(berPanel.locator('.ber-trigger')).toHaveText(['@ Collega', '# Observatie']);
    await berPanel.locator('.ber-input').click();
    await page.keyboard.type('Wie kijkt opgave 3 na?');
    await page.keyboard.press('Enter');
    await expect(berPanel.locator('.ber-msg--own .ber-text')).toHaveText('Wie kijkt opgave 3 na?');
    await shot(page, '4-editor-column');

    // The AI tab brings the chat back; the rail button opens Berichten again.
    await berPanel.locator('.ber-tab[data-tab="ai"]').click();
    await expect(aiPanel).toBeVisible();
    await expect(berPanel).toBeHidden();
    await railBtn.click();
    await expect(berPanel).toBeVisible();
    await expect(berPanel.locator('.ber-msg--own')).toHaveCount(1);
    // Escape in the empty composer closes Berichten and shows the chat again.
    await berPanel.locator('.ber-input').click();
    await page.keyboard.press('Escape');
    await expect(berPanel).toBeHidden();
    await expect(aiPanel).toBeVisible();

    const stored = await withMock(page, async (m) => {
      const ids = (await m.readOpdrachten()) as { id: string }[];
      const rows = await m.berichtenThreads();
      return rows.map((r) => r.thread).filter((t) => ids.some((o) => t === `opdracht_${o.id}`));
    });
    expect(stored).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});

/** A colleague's message in `thread`, written from another machine (the watcher reports it). */
async function colleagueWrites(page: Page, thread: string, opts: { tagMe?: boolean } = {}) {
  return withMock(
    page,
    async (m, { t, me, tagMe }) => {
      const users = (await m.readAllJson('gebruikers')) as { id: string; actief?: boolean }[];
      const other = users.find((u) => u.id !== me && u.actief !== false)!.id;
      const mark = String.fromCharCode(0xfffc);
      const id = '20261205T090000000Z-0a0b0c0e';
      m.externalWrite(`berichten/${t}/${id}.json`, {
        id,
        author: other,
        createdAt: '2026-12-05T09:00:00.000Z',
        text: tagMe ? `${mark}, zie ${mark} bij vraag 3` : 'Wie heeft vraag 3 al nagekeken?',
        tags: tagMe
          ? [
              { kind: 'collega', id: me, label: 'Docent' },
              { kind: 'leerling', id: '1', label: 'Anna Synthetisch' },
            ]
          : [],
      });
      return other;
    },
    { t: thread, me: TEACHER, tagMe: !!opts.tagMe },
  );
}

test.describe('The message button and menu (48b)', () => {
  test('the menu lists the thread; a click opens overview, scores and the panel', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);
    const btn = page.locator('#ber-btn');
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-label', 'Berichten, geen ongelezen');
    await colleagueWrites(page, THREAD, { tagMe: true });
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await expect(btn).toHaveAttribute('aria-label', 'Berichten, 1 ongelezen');

    await btn.click();
    const menu = page.locator('#ber-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.ber-menu__count')).toHaveText('1 ongelezen');
    await expect(menu.getByRole('tab')).toHaveText(['Alles', 'Ongelezen', 'Getagd (1)']);
    const row = menu.locator('.ber-menu__row');
    await expect(row).toHaveCount(1);
    await expect(row).toHaveClass(/ber-menu__row--unread/);
    await expect(row.locator('.test-badge')).toBeVisible();
    await expect(row.locator('.ber-menu__tagged')).toHaveText('@ jij');
    // Privacy (design 4): no student name in the preview, the footer says so.
    await expect(row.locator('.ber-menu__line')).toContainText('&leerling');
    await expect(row.locator('.ber-menu__line')).not.toContainText('Anna');
    await expect(menu.locator('.ber-menu__foot')).toContainText(
      'Getagde leerlingen staan hier als &leerling',
    );
    await expect(row).toBeFocused();
    await shot(page, '5-menu');
    await page.keyboard.press('Enter');

    await expect(menu).toHaveCount(0);
    await expect(page.locator('.nav-btn[data-screen="toetsen"]')).toHaveClass(/active/);
    await expect(page.locator('.dlg.modal-scores')).toBeVisible();
    await expect(page.locator('.sc-ber-side')).toBeVisible();
    await expect(page.locator('.sc-ber-side .ber-msg')).toHaveCount(1);
    // Opening the thread read it: the pills go.
    await expect(page.locator('#sc-berichten .ber-pill')).toHaveText('');
    await expect(btn.locator('.ber-pill')).toHaveText('');
    // 0.47.1 (user): the panel opened before the grid was built and knew no observaties.
    await page.locator('.sc-ber-side .ber-input').click();
    await page.keyboard.type('#');
    const sugg = page.locator('.sc-ber-side .ber-sugg');
    await expect(sugg.locator('.ber-sugg-section', { hasText: 'Observaties' })).toBeVisible();
    await page.keyboard.press('Escape'); // the suggestions
    await page.keyboard.press('Backspace');
    // Closing the score modal shows the overview under it.
    await page.keyboard.press('Escape'); // the composer is empty: the panel closes
    await page.keyboard.press('Escape');
    await expect(page.locator('.dlg.modal-scores')).toHaveCount(0);
    await expect(page.locator('.dlg').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('an opdracht thread opens the preview with the drawer; Escape closes the menu', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const id = await page
      .locator('#opdracht-list [data-opd-card]')
      .first()
      .getAttribute('data-opd-card');
    await page.locator('.nav-btn[data-screen="groepen"]').click();
    await colleagueWrites(page, `opdracht_${id}`);
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    const menu = page.locator('#ber-menu');
    await expect(menu.locator('.ber-menu__opd')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(btn).toBeFocused();
    await btn.click();
    await menu.locator('.ber-menu__row').click();
    await expect(page.locator('.nav-btn[data-screen="opdrachten"]')).toHaveClass(/active/);
    const drawer = page.locator('#opd-preview .opd-ber-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.ber-msg')).toHaveCount(1);
    await expect(btn.locator('.ber-pill')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('empty: "Nog geen berichten"; the filters show what they hold', async ({ page }) => {
    await login(page);
    await page.locator('#ber-btn').click();
    const menu = page.locator('#ber-menu');
    await expect(menu.locator('.ber-menu__empty')).toContainText('Nog geen berichten');
    await page.mouse.click(10, 300); // outside
    await expect(menu).toHaveCount(0);
    await colleagueWrites(page, THREAD);
    await expect(page.locator('#ber-btn .ber-pill')).toHaveText('1');
    await page.locator('#ber-btn').click();
    await menu.getByRole('tab', { name: 'Getagd (0)' }).click();
    await expect(menu.locator('.ber-menu__none')).toHaveText('Je bent nergens getagd.');
    await menu.getByRole('tab', { name: 'Ongelezen' }).click();
    await expect(menu.locator('.ber-menu__row')).toHaveCount(1);
  });
});

test.describe('Thread markers on the cards (48b, design 5)', () => {
  test('an unread thread marks its exam card; the marker opens the thread', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    const card = page.locator(`.tcard[data-exam-card="${EXAMS.h2}"]`).first();
    await expect(card).toBeVisible();
    await expect(card.locator('.ber-card-pill')).toHaveCount(0);
    await colleagueWrites(page, THREAD, { tagMe: true });
    const pill = card.locator('.ber-card-pill');
    await expect(pill).toHaveText('@ 1');
    await expect(pill).toHaveAttribute('aria-label', 'Berichten: 1 ongelezen, je bent getagd');
    await shot(page, '6-card-marker');
    await pill.click();
    await expect(page.locator('.dlg.modal-scores')).toBeVisible();
    await expect(page.locator('.sc-ber-side')).toBeVisible();
    // Read now: the marker goes (read cards show nothing).
    await expect(card.locator('.ber-card-pill')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a closed stack sums its attempts; open, the resit card has the marker (M1)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    const { original, resit } = await withMock(
      page,
      async (m, { year, h2 }) => {
        const exams = (await m.readAllJson(`${year}/exams`)) as {
          id: string;
          parent_id?: string;
          jaarlaag?: string;
        }[];
        // A resit in h2's jaarlaag: the teacher's groups are linked to it.
        const jl = exams.find((e) => e.id === h2)!.jaarlaag;
        const r = exams.find((e) => e.parent_id && e.jaarlaag === jl)!;
        return { original: r.parent_id!, resit: r.id };
      },
      { year: YEAR, h2: EXAMS.h2 },
    );
    await colleagueWrites(page, `toets_${YEAR}_${resit}`);
    const cell = page.locator(`.tgrid-cell--stack[data-stack="${original}"]`);
    const family = cell.locator('.ber-card-pill--family');
    await expect(family).toHaveText('1');
    await expect(family).toHaveAttribute('title', /klap de pogingen uit/);
    const resitCard = page.locator(`.ttray-card .tcard[data-exam-card="${resit}"]`);
    const originalCard = page.locator(`.ttray-card .tcard[data-exam-card="${original}"]`);
    await family.click(); // opens the stack
    await expect(family).toBeHidden();
    await expect(resitCard.locator('.ber-card-pill')).toHaveText('1');
    await expect(originalCard.locator('.ber-card-pill')).toHaveCount(0);
    await resitCard.locator('.ber-card-pill').click();
    await expect(page.locator('.sc-ber-side')).toBeVisible();
    await expect(page.locator('.sc-ber-side')).toContainText('Wie heeft vraag 3 al nagekeken?');
  });

  test('a resit row in the menu opens its stack under the modals (decision 126)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const { original, resit } = await withMock(
      page,
      async (m, { year, h2 }) => {
        const exams = (await m.readAllJson(`${year}/exams`)) as {
          id: string;
          parent_id?: string;
          jaarlaag?: string;
        }[];
        const jl = exams.find((e) => e.id === h2)!.jaarlaag;
        const r = exams.find((e) => e.parent_id && e.jaarlaag === jl)!;
        return { original: r.parent_id!, resit: r.id };
      },
      { year: YEAR, h2: EXAMS.h2 },
    );
    await colleagueWrites(page, `toets_${YEAR}_${resit}`);
    await page.locator('#ber-btn').click();
    await page.locator('#ber-menu .ber-menu__row').click();
    await expect(page.locator('.sc-ber-side')).toContainText('Wie heeft vraag 3 al nagekeken?');
    await expect(page.locator('.nav-btn[data-screen="toetsen"]')).toHaveClass(/active/);
    await expect(
      page.locator(`[data-action="exam-attempts"][data-examid="${original}"]`),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  test('an opdracht card shows the count without @; read, it shows nothing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const first = page.locator('#opdracht-list [data-opd-card]').first();
    const id = await first.getAttribute('data-opd-card');
    await colleagueWrites(page, `opdracht_${id}`);
    const pill = first.locator('.ber-card-pill');
    await expect(pill).toHaveText('1');
    await pill.click();
    await expect(page.locator('#opd-preview .opd-ber-drawer')).toBeVisible();
    await expect(first.locator('.ber-card-pill')).toHaveCount(0);
  });
});

test.describe('The message button in the editor header (48b)', () => {
  test('a message while Berichten is closed stays unread (review 48 M3)', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const id = await page
      .locator('#opdracht-list [data-opd-card]')
      .first()
      .getAttribute('data-opd-card');
    await openOpdrachtEditor(page);
    const frame = page.frameLocator('#editor-frame');
    const railBtn = frame.locator('#ber-rail .ber-rail-btn');
    await railBtn.click();
    await expect(frame.locator('#ber-panel')).toBeVisible();
    await railBtn.click();
    await expect(frame.locator('#ber-panel')).toBeHidden();
    await colleagueWrites(page, `opdracht_${id}`);
    await expect(railBtn.locator('.ber-pill')).toHaveText('1');
    await expect(frame.locator('#editor-ber-btn .ber-pill')).toHaveText('1');
    // Opening it reads it.
    await railBtn.click();
    await expect(frame.locator('#ber-panel .ber-msg')).toHaveCount(1);
    await expect(railBtn.locator('.ber-pill')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('shows the count of every thread; a click closes the editor and opens the menu', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await openOpdrachtEditor(page);
    const frame = page.frameLocator('#editor-frame');
    await expect(frame.locator('.cm-content')).toBeVisible();
    const btn = frame.locator('#editor-ber-btn');
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-label', 'Berichten, geen ongelezen');
    // A message in an exam thread (not this opdracht's) counts too.
    await colleagueWrites(page, THREAD);
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    await expect(page.locator('#editor-overlay')).toBeHidden();
    const menu = page.locator('#ber-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.ber-menu__row')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});

const BIO = 'gebr-1756713600002'; // Docent Leven, bio (gast.spec.ts)

/** A message file written from another machine (the watcher reports it). */
async function externalMessage(
  page: Page,
  thread: string,
  msg: { id: string; author: string; text: string; tags?: unknown[]; at?: string },
) {
  await withMock(
    page,
    (m, { t, msg: x }) =>
      m.externalWrite(`berichten/${t}/${x.id}.json`, {
        id: x.id,
        author: x.author,
        createdAt: x.at ?? '2026-12-05T09:00:00.000Z',
        text: x.text,
        tags: x.tags ?? [],
      }),
    { t: thread, msg },
  );
}

test.describe('Rights and edge cases (48b sub-task 5)', () => {
  test('a Gast sees no message button, no markers and no Berichten buttons', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
    await seedFiles(page, { 'school.json': withRoles(school, { nat: { gast: true } }) });
    await page.goto('/');
    await chooseVak(page, 'nat');
    await page.locator('.badge-gast[data-gast-id="gast-nat"]').click();
    await expect(page.locator('#topbar')).toBeVisible();
    await externalMessage(page, THREAD, {
      id: '20261205T090000000Z-1a1a1a1a',
      author: TEACHER,
      text: 'Voor de sectie',
    });
    await expect(page.locator('#ber-btn')).toBeHidden();
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    await expect(page.locator(`.tcard[data-exam-card="${EXAMS.h2}"]`).first()).toBeVisible();
    await expect(page.locator('.ber-card-pill')).toHaveCount(0);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await page.locator('#opdracht-list .icard').first().locator('.icard-desc').click();
    await expect(page.locator('#opd-preview')).toBeVisible();
    await expect(page.locator('#opd-preview [data-preview="berichten"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a tagged colleague of another vak reads and replies in the thread dialog', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page, 'bio', BIO);
    const mark = String.fromCharCode(0xfffc);
    await externalMessage(page, THREAD, {
      id: '20261205T090000000Z-2b2b2b2b',
      author: TEACHER,
      text: `${mark}, kijk jij even mee?`,
      tags: [{ kind: 'collega', id: BIO, label: 'L. Docent' }],
    });
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    const row = page.locator('#ber-menu .ber-menu__row');
    await expect(row.locator('.ber-menu__tagged')).toHaveText('@ jij');
    await row.click();
    // The Toetsen tab lists bio exams only: the thread opens in a dialog of its own.
    const dlg = page.locator('.dlg--ber-thread');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('.ber-msg')).toHaveCount(1);
    await expect(dlg.locator('.ber-chip--me')).toBeVisible();
    await expect(dlg.locator('.ber-trigger')).toHaveText(['@ Collega']);
    await dlg.locator('.ber-input').click();
    await page.keyboard.type('Ziet er goed uit');
    await page.keyboard.press('Enter');
    await expect(dlg.locator('.ber-msg--own')).toHaveCount(1);
    await expect(btn.locator('.ber-pill')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('removed tags strike through; two PCs writing at once both show', async ({ page }) => {
    const errors = watchErrors(page);
    await openGrid(page, EXAMS.h2);
    const mark = String.fromCharCode(0xfffc);
    // A question removed since, and a colleague who no longer exists.
    await externalMessage(page, THREAD, {
      id: '20261205T090000000Z-3c3c3c3c',
      author: TEACHER,
      text: `${mark} en ${mark}`,
      tags: [
        { kind: 'vraag', id: 'q-weg', label: '9', maxPoints: 2 },
        { kind: 'collega', id: 'gebr-weg', label: 'X. Weg' },
      ],
    });
    // Two PCs in the same millisecond: two files.
    for (const suffix of ['4d4d4d4d', '5e5e5e5e'])
      await externalMessage(page, THREAD, {
        id: `20261205T091000000Z-${suffix}`,
        author: TEACHER,
        text: `Van PC ${suffix}`,
        at: '2026-12-05T09:10:00.000Z',
      });
    await page.locator('#sc-berichten').click();
    const side = page.locator('.sc-ber-side');
    await expect(side.locator('.ber-msg')).toHaveCount(3);
    const removed = side.locator('.ber-chip--removed');
    await expect(removed).toHaveCount(2);
    await expect(removed.first()).toHaveAttribute('title', 'Deze vraag bestaat niet meer');
    await expect(side.locator('.ber-text', { hasText: 'Van PC' })).toHaveCount(2);
    expect(errors).toEqual([]);
  });
});

test.describe('Rubric threads (step 51)', () => {
  const firstRubric = async (page: Page) => {
    await page.locator('.nav-btn[data-screen="rubrics"]').click();
    const card = page.locator('#rubric-list [data-rubric-id]').first();
    return { card, id: (await card.getAttribute('data-rubric-id'))! };
  };

  test('the preview drawer: @ and # categorie only; a message raises minAppVersion to 0.44', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    const { card, id } = await firstRubric(page);
    await card.locator('.icard-chips').click();
    const preview = page.locator('#rubric-preview');
    await expect(preview.locator('.opd-page').first()).toBeVisible();
    await shot(page, '5-rubric-preview');
    await preview.locator('[data-preview="berichten"]').click();
    const drawer = preview.locator('.opd-ber-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.ber-trigger')).toHaveText(['@ Collega', '# Categorie']);
    await expect(drawer.locator('.ber-audience')).toHaveText(
      'Docenten natuurkunde en wie getagd is',
    );
    await drawer.locator('.ber-input').click();
    await page.keyboard.type('#');
    await expect(drawer.locator('.ber-sugg-section').first()).toHaveText(
      'Categorieën van deze rubric',
    );
    await page.keyboard.press('Enter');
    await page.keyboard.type('is te streng');
    await page.keyboard.press('Enter');
    await expect(drawer.locator('.ber-msg--own .ber-chip--categorie')).toHaveCount(1);
    await shot(page, '6-rubric-drawer');
    // The message file (the generic read methods refuse berichten/: the store itself).
    const files = await withMock(
      page,
      (m, t) =>
        [...(m as unknown as { files: Map<string, unknown> }).files.keys()].filter((k) =>
          k.includes(`berichten/rubric_${t}/`),
        ),
      id,
    );
    expect(files).toHaveLength(1);
    expect(
      ((await readMockJson(page, 'school.json')) as { minAppVersion: string }).minAppVersion,
    ).toBe('1.3.0');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(preview).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a menu row opens the Rubrics tab, the preview and the drawer', async ({ page }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    const { id } = await firstRubric(page);
    await page.locator('.nav-btn[data-screen="groepen"]').click();
    await colleagueWrites(page, `rubric_${id}`);
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    const row = page.locator('#ber-menu .ber-menu__row');
    await expect(row).toHaveAttribute('aria-label', /^Rubric /);
    await row.click();
    await expect(page.locator('.nav-btn[data-screen="rubrics"]')).toHaveClass(/active/);
    const drawer = page.locator('#rubric-preview .opd-ber-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.ber-msg')).toHaveCount(1);
    await expect(btn.locator('.ber-pill')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('Rubric bewerken has the rubric thread; a new rubric has no button', async ({ page }) => {
    // Step 53 (user 2026-12-09): the same thread as the preview.
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    const { card, id } = await firstRubric(page);
    await colleagueWrites(page, `rubric_${id}`);
    await card.locator('[data-action="rubric-menu"]').click();
    await page.getByRole('menuitem', { name: 'Bewerken' }).click();
    const d = page.locator('.dlg--rubric');
    const btn = d.locator('#rubric-berichten');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    const side = d.locator('.ber-side');
    await expect(side.locator('.ber-msg')).toHaveCount(1);
    await expect(side.locator('.ber-trigger')).toHaveText(['@ Collega', '# Categorie']);
    await shot(page, '6b-rubric-editor-panel');
    await btn.click();
    await expect(side).toHaveCount(0);
    await d.getByRole('button', { name: 'Annuleren' }).click();
    await expect(d).toHaveCount(0);
    // Read in the editor: the card's count is gone.
    await expect(card.locator('.ber-card-pill')).toHaveCount(0);
    await page.locator('#btn-add-rubric').click();
    await expect(page.locator('.dlg--rubric')).toBeVisible();
    await expect(page.locator('#rubric-berichten')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a rubric card shows the unread count next to ⋮; it opens the thread', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    const { card, id } = await firstRubric(page);
    await colleagueWrites(page, `rubric_${id}`);
    const pill = card.locator('.ber-card-pill');
    await expect(pill).toHaveText('1');
    await pill.click();
    await expect(page.locator('#rubric-preview .opd-ber-drawer')).toBeVisible();
    await expect(card.locator('.ber-card-pill')).toHaveCount(0);
  });
});

test('review 51 M1: each preview screen keeps its own Berichten drawer', async ({ page }) => {
  const errors = watchErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#opdracht-list .icard').first().locator('.icard-desc').click();
  const opdBtn = page.locator('#opd-preview [data-preview="berichten"]');
  await opdBtn.click();
  await expect(page.locator('#opd-preview .opd-ber-drawer')).toBeVisible();

  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator('#rubric-list [data-rubric-id]').first().locator('.icard-chips').click();
  const rubBtn = page.locator('#rubric-preview [data-preview="berichten"]');
  await rubBtn.click();
  await expect(page.locator('#rubric-preview .opd-ber-drawer')).toBeVisible();
  // Escape closes this screen's drawer, not the hidden one.
  await page.locator('#rubric-preview .ber-input').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#rubric-preview .opd-ber-drawer')).toHaveCount(0);
  await expect(page.locator('#rubric-preview')).toBeVisible();

  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await expect(page.locator('#opd-preview .opd-ber-drawer')).toBeVisible();
  await expect(opdBtn).toHaveAttribute('aria-expanded', 'true');
  await opdBtn.click();
  await expect(page.locator('#opd-preview .opd-ber-drawer')).toHaveCount(0);
  await expect(opdBtn).toHaveAttribute('aria-expanded', 'false');
  expect(errors).toEqual([]);
});

test.describe('Review 48 m7: sync copies and leaving the sectie', () => {
  test("a sync client's conflict copy is not a second message", async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    const other = await colleagueWrites(page, THREAD);
    // OneDrive's copy of the same message: another file name, the same id inside.
    await withMock(
      page,
      (m, { t, author }) =>
        m.externalWrite(`berichten/${t}/20261205T090000000Z-0a0b0c0e-DESKTOP-PC2.json`, {
          id: '20261205T090000000Z-0a0b0c0e',
          author,
          createdAt: '2026-12-05T09:00:00.000Z',
          text: 'Wie heeft vraag 3 al nagekeken?',
          tags: [],
        }),
      { t: THREAD, author: other },
    );
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    await expect(page.locator('#ber-menu .ber-menu__row')).toHaveCount(1);
    await expect(page.locator('#ber-menu .ber-menu__count')).toHaveText('1 ongelezen');
    expect(errors).toEqual([]);
  });

  test('a teacher taken off the groups stops reading the thread', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await colleagueWrites(page, THREAD);
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    // Another PC takes this teacher off every group of the year (left the sectie).
    await withMock(
      page,
      async (m, { year, me }) => {
        const groups = (await m.readAllJson(`${year}/groups`)) as {
          id: string;
          docenten?: string[];
        }[];
        for (const g of groups)
          if (g.docenten?.includes(me))
            m.externalWrite(`${year}/groups/${g.id}.json`, {
              ...g,
              docenten: g.docenten.filter((d) => d !== me),
            });
      },
      { year: YEAR, me: TEACHER },
    );
    await btn.click();
    await expect(page.locator('#ber-menu .ber-menu__empty')).toContainText('Nog geen berichten');
    expect(errors).toEqual([]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 52b (spec docs/archive/phase-2/design/step-52-versies.md sections 3, 4, 7, 10): ⋮ "Versie
// toevoegen", the group as a stack with its tray, the preview's version switch and the delete
// dialog of a version.

import { expect, test, type Page } from '@playwright/test';
import {
  examMenuPick,
  filterAll,
  filterOption,
  login,
  seedFiles,
  watchErrors,
  withMock,
} from './helpers';

const LIST = '#opdracht-list';
/** MAATWERK_SHOTS=<dir>: screenshots for the user's visual check. */
const SHOTS = process.env.MAATWERK_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/**
 * The page that was opened only to read the fixture has finished loading (its login screen is
 * up and no module is still being fetched) before `login` navigates again: WebKit reports an
 * import cut off by that navigation as "Importing a module script failed" (CI run 48272625778).
 */
async function settledBeforeLogin(page: Page): Promise<void> {
  await expect(page.locator('.subject-card').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function opdrachten(page: Page): Promise<void> {
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await expect(page.locator(`${LIST} .igrid > .icard`).first()).toBeVisible();
}

/** The first lone card (no badge) and its name. */
async function firstLone(page: Page) {
  const card = page.locator(`${LIST} .igrid > .icard:not(.icard--stack)`).first();
  const naam = (await card.locator('.icard-title').textContent())!.trim();
  const id = (await card.getAttribute('data-opd-card'))!;
  return { card, naam, id };
}

async function addVersionByMenu(page: Page, id: string): Promise<void> {
  await page.locator(`${LIST} [data-action="opd-menu"][data-id="${id}"]`).click();
  await page.getByRole('menuitem', { name: /Versie .*toevoegen/ }).click();
}

const face = (page: Page, group: string) =>
  page.locator(`${LIST} .igrid > .icard--stack[data-group="${group}"]`);

test.describe('opdracht versions (step 52b)', () => {
  test('⋮ Versie toevoegen makes a group; the pill opens its tray; Escape closes it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await opdrachten(page);
    const count = page.locator('#filter-row-opdrachten .filter-count');
    const before = (await count.textContent())!;
    const { naam, id } = await firstLone(page);

    await page.locator(`${LIST} [data-action="opd-menu"][data-id="${id}"]`).click();
    const item = page.getByRole('menuitem', { name: /Versie toevoegen/ });
    await expect(item).toContainText('Deze opdracht wordt Versie A; de kopie wordt Versie B.');
    await item.click();
    await expect(page.locator('.toast').last()).toContainText(`${naam} · Versie B toegevoegd.`);

    // One card for the group (counted once), Versie A on top, the pill on its edge.
    const stack = face(page, id);
    await expect(stack).toHaveAttribute('data-opd-card', id);
    await expect(stack.locator('.vbadge')).toHaveText('Versie A');
    const pill = stack.locator('.vstack-pill');
    await expect(pill).toHaveText('2 versies ▾');
    await expect(pill).toHaveAttribute('aria-label', `2 versies van ${naam} tonen`);
    await expect(count).toHaveText(before);

    // Open: the tray with Versie B and the tile for C; the focus goes to B.
    await pill.click();
    await expect(pill).toHaveAttribute('aria-expanded', 'true');
    await expect(pill).toHaveText('Inklappen ▴');
    const tray = page.getByRole('group', { name: `Versies van ${naam}` });
    await expect(tray.locator('.icard .vbadge')).toHaveText('Versie B');
    await expect(tray.locator('.icard .icard-title')).toBeFocused();
    await expect(tray.locator('.vtray-add')).toHaveText('+ Versie C toevoegen');

    // The tile adds C; the tray stays open with B and C.
    await tray.locator('.vtray-add').click();
    await expect(pill).toHaveText('Inklappen ▴');
    await expect(tray.locator('.icard .vbadge')).toHaveText(['Versie B', 'Versie C']);
    await expect(tray.locator('.vtray-add')).toHaveText('+ Versie D toevoegen');

    await tray.locator('.icard .icard-title').first().focus();
    await page.keyboard.press('Escape');
    await expect(pill).toHaveAttribute('aria-expanded', 'false');
    await expect(pill).toHaveText('3 versies ▾');
    await expect(pill).toBeFocused();

    // The core rule in the mock: the first version raised minAppVersion.
    const min = await withMock(
      page,
      (m) => JSON.parse(m.peek('school.json') ?? '{}').minAppVersion,
    );
    expect(min).toBe('0.45.0');
    expect(errors).toEqual([]);
  });

  test('the preview switches versions; the card follows; Escape returns to the card', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await opdrachten(page);
    const { naam, id } = await firstLone(page);
    await addVersionByMenu(page, id);
    const stack = face(page, id);
    await expect(stack.locator('.vstack-pill')).toHaveText('2 versies ▾');

    await stack.locator('.icard-title').click();
    const panel = page.getByRole('region', {
      name: `Voorbeeld van de opdracht: ${naam} · Versie A`,
    });
    await expect(panel).toBeVisible();
    const sw = panel.getByRole('radiogroup', { name: 'Versie' });
    await expect(sw.getByRole('radio')).toHaveText(['A', 'B']);
    await expect(sw.getByRole('radio', { name: 'Versie A' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(panel.locator('[data-preview="add-version"]')).toHaveAttribute(
      'aria-label',
      `Versie toevoegen aan ${naam} · Versie A`,
    );
    // The ⋮ menu's order, then the version part; Berichten on the right next to ✕ (user,
    // 2026-12-08).
    const order = await panel
      .locator('.pv-actions')
      .evaluate((bar) =>
        [...bar.children]
          .filter((c) => !c.matches('.pv-progress'))
          .map((c) =>
            c.matches('.pv-sep')
              ? '|'
              : c.matches('.pv-spacer')
                ? '…'
                : c.matches('.pv-switch')
                  ? 'A B'
                  : (c.getAttribute('title') ?? ''),
          ),
      );
    expect(order).toEqual([
      'Openen in editor',
      'Bewerken',
      'Kopiëren',
      'Afdrukken',
      '|',
      'A B',
      'Versie toevoegen',
      '…',
      'Berichten',
      'Voorbeeld sluiten',
    ]);
    // Bewerken (new in the bar) opens Opdracht bewerken for the shown version.
    await panel.getByRole('button', { name: 'Bewerken' }).click();
    await expect(page.locator('#f-opver')).toHaveValue('A');
    await page.getByRole('button', { name: 'Annuleren' }).click();
    // The pages carry the version in their title (decision 151).
    const titles = await withMock(page, (m) =>
      (m.calls as [string, ...unknown[]][])
        .filter((c) => c[0] === 'renderAssignmentSvg')
        .map((c) => c[2]),
    );
    expect(titles).toContain(`${naam} · Versie A`);

    // Arrow keys switch and load; the card on the left shows the version.
    await sw.getByRole('radio', { name: 'Versie A' }).focus();
    await page.keyboard.press('ArrowRight');
    const panelB = page.getByRole('region', {
      name: `Voorbeeld van de opdracht: ${naam} · Versie B`,
    });
    await expect(panelB).toBeVisible();
    await expect(panelB.getByRole('radio', { name: 'Versie B' })).toBeFocused();
    await expect(stack.locator('.vbadge')).toHaveText('Versie B');
    await expect(stack).toHaveClass(/icard--selected/);
    await expect(panelB.locator('img.opd-page').first()).toBeVisible();

    // Escape: the preview closes, the group's card gets the focus and shows A again.
    await page.keyboard.press('Escape');
    await expect(panelB).toHaveCount(0);
    await expect(stack.locator('.icard-title')).toBeFocused();
    await expect(stack.locator('.vbadge')).toHaveText('Versie A');
    expect(errors).toEqual([]);
  });

  test('"+ Versie" in the preview adds one and shows it; delete names the letters that stay', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await opdrachten(page);
    const { naam, id } = await firstLone(page);
    await page.locator(`${LIST} [data-opd-card="${id}"] .icard-title`).click();
    const add = page.locator('#opd-preview [data-preview="add-version"]');
    // A lone opdracht: no switch, only "+ Versie".
    await expect(page.locator('#opd-preview .pv-switch')).toHaveCount(0);
    await add.click();
    await expect(
      page.getByRole('region', { name: `Voorbeeld van de opdracht: ${naam} · Versie B` }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    const stack = face(page, id);
    await stack.locator('.vstack-pill').click();
    const tray = page.getByRole('group', { name: `Versies van ${naam}` });
    const bId = (await tray.locator('.icard').getAttribute('data-opd-card'))!;
    await tray.locator('.vtray-add').click(); // C
    await expect(tray.locator('.icard')).toHaveCount(2);
    await tray.locator(`[data-action="opd-menu"][data-id="${bId}"]`).click();
    await page.getByRole('menuitem', { name: 'Verwijderen' }).click();
    const dlg = page.getByRole('alertdialog');
    await expect(dlg.locator('.dlg-confirm-title')).toHaveText('Versie B verwijderen?');
    await expect(dlg.locator('.dlg-confirm-msg')).toHaveText(
      `${naam} · Versie B wordt verwijderd, met het bijbehorende Typst-bestand.`,
    );
    await expect(dlg.locator('.vdelete-left')).toHaveText('→ A en C blijven');
    await expect(dlg.locator('.vdelete-explain')).toContainText(
      'Een nieuwe versie wordt Versie D.',
    );
    await dlg.getByRole('button', { name: 'Verwijderen' }).click();
    // The tray stays open with C; A and C keep their letters, the next one is D.
    await expect(tray.locator('.icard .vbadge')).toHaveText(['Versie C']);
    await expect(tray.locator('.vtray-add')).toHaveText('+ Versie D toevoegen');
    await stack.locator('.vstack-pill').click();
    await expect(stack.locator('.vstack-pill')).toHaveText('2 versies ▾');
    expect(errors).toEqual([]);
  });

  test('closing the preview on a later version restores the face and its tray (review 52 M1)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await opdrachten(page);
    const { naam, id } = await firstLone(page);
    await page.locator(`${LIST} [data-opd-card="${id}"] .icard-title`).click();
    const add = page.locator('#opd-preview [data-preview="add-version"]');
    await add.click(); // B, shown: the list is drawn again with B as the face
    await expect(
      page.getByRole('region', { name: `Voorbeeld van de opdracht: ${naam} · Versie B` }),
    ).toBeVisible();
    await add.click(); // C
    await expect(
      page.getByRole('region', { name: `Voorbeeld van de opdracht: ${naam} · Versie C` }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    const stack = face(page, id);
    await expect(stack.locator('.vbadge')).toHaveText('Versie A');
    await stack.locator('.vstack-pill').click();
    const tray = page.getByRole('group', { name: `Versies van ${naam}` });
    await expect(tray.locator('.icard .vbadge')).toHaveText(['Versie B', 'Versie C']);
    expect(errors).toEqual([]);
  });

  test('Opdracht bewerken: the Versie field refuses a taken letter and keeps the group', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await login(page);
    await opdrachten(page);
    const { id } = await firstLone(page);

    // Lone: optional, with the help text.
    await page.locator(`${LIST} [data-action="opd-menu"][data-id="${id}"]`).click();
    await page.getByRole('menuitem', { name: 'Bewerken' }).click();
    const field = page.locator('#f-opver');
    await expect(field).toHaveValue('');
    await expect(page.locator('label[for="f-opver"]')).toContainText('· optioneel');
    await expect(page.locator('#f-opver-help')).toContainText(
      'Leeg laten voor een losse opdracht.',
    );
    await page.getByRole('button', { name: 'Annuleren' }).click();

    await addVersionByMenu(page, id);
    const stack = face(page, id);
    await stack.locator('.vstack-pill').click();
    const bId = (await page.locator(`${LIST} .vtray .icard`).getAttribute('data-opd-card'))!;
    await page.locator(`${LIST} [data-action="opd-menu"][data-id="${bId}"]`).click();
    await page.getByRole('menuitem', { name: 'Bewerken' }).click();
    await expect(field).toHaveValue('B');
    await expect(page.locator('#f-opver-help')).toContainText('In deze groep:A');

    // A taken letter: refused on blur, with a suggestion; typed lower case becomes upper case.
    await field.fill('a');
    await expect(field).toHaveValue('A');
    await page.locator('#f-opnam').focus();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    // Its own letter is free for it, so B is the suggestion.
    await expect(page.locator('#f-opver-err')).toHaveText(
      'Versie A bestaat al in deze groep. Kies een andere letter, bijvoorbeeld B.',
    );
    await page.locator('#f-opsave').click();
    await expect(field).toBeFocused();

    // A free letter saves; the group stays (the old modal dropped both fields).
    await field.fill('D');
    await page.locator('#f-opsave').click();
    await expect(page.locator('.toast').last()).toContainText('Opdracht bijgewerkt.');
    const saved = await withMock(
      page,
      (m, path) => JSON.parse(m.peek(path) ?? '{}'),
      `opdrachten/${bId}/opdracht.json`,
    );
    expect(saved).toMatchObject({ versie: 'D', versieGroep: id });
    await expect(page.locator(`${LIST} .vtray .icard .vbadge`)).toHaveText('Versie D');
    expect(errors).toEqual([]);
  });

  test('a version is named "<naam> · Versie B" in Afdrukken, the editor, Opdrachten genereren and Berichten', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    // Every fixture opdracht becomes a lone Versie B (decision 153 allows a letter without a group).
    await page.goto('/');
    const all = (await withMock(page, (m) => m.readOpdrachten())) as {
      id: string;
      naam: string;
    }[];
    await settledBeforeLogin(page);
    await seedFiles(
      page,
      Object.fromEntries(
        all.map((o) => [
          `opdrachten/${o.id}/opdracht.json`,
          { ...o, _meta: undefined, versie: 'B' },
        ]),
      ),
    );
    await login(page);
    await opdrachten(page);
    const { naam, id } = await firstLone(page);
    const name = `${naam} · Versie B`;

    // Afdrukken.
    await page.locator(`${LIST} [data-action="opd-menu"][data-id="${id}"]`).click();
    await page.getByRole('menuitem', { name: 'Afdrukken', exact: true }).click();
    await expect(page.locator('.dlg-title').last()).toHaveText(`Opdracht afdrukken: ${name}`);
    await page.keyboard.press('Escape');

    // The editor's title.
    await page.locator(`${LIST} [data-action="opd-menu"][data-id="${id}"]`).click();
    await page.getByRole('menuitem', { name: 'Openen in de editor', exact: true }).click();
    const frame = page.frameLocator('#editor-frame');
    await expect(frame.locator('#editor-title-naam')).toHaveText(name);
    await frame.locator('#btn-app-title').click();
    await expect(page.locator('#editor-overlay')).toBeHidden();

    // The Berichten menu names the thread.
    const MSG = '20261205T090000000Z-0a0b0c0f';
    await withMock(
      page,
      async (m, { t, msg }) => {
        const users = (await m.readAllJson('gebruikers')) as { id: string; actief?: boolean }[];
        const other = users.find((u) => u.id !== 'gebr-1756713600001' && u.actief !== false)!.id;
        m.externalWrite(`berichten/${t}/${msg}.json`, {
          id: msg,
          author: other,
          createdAt: '2026-12-05T09:00:00.000Z',
          text: 'Over versie B',
          tags: [],
        });
      },
      { t: `opdracht_${id}`, msg: MSG },
    );
    const btn = page.locator('#ber-btn');
    await expect(btn.locator('.ber-pill')).toHaveText('1');
    await btn.click();
    await expect(page.locator('#ber-menu .ber-menu__name')).toHaveText(name);
    await page.keyboard.press('Escape');

    // Opdrachten genereren: every picker row names the version.
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    await examMenuPick(
      page,
      '[data-action="exam-menu"]:not([data-kind="summary"])',
      'Opdrachten genereren',
    );
    const names = page.locator('.og-op-name');
    await expect(names.first()).toBeVisible();
    for (const t of await names.allTextContents()) expect(t).toMatch(/ · Versie B$/);
    expect(errors).toEqual([]);
  });

  test('filters: a group counts once; open, the matching version is marked (spec 8)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const [first] = (await withMock(page, (m) => m.readOpdrachten())) as Record<string, unknown>[];
    await settledBeforeLogin(page);
    const A = first!.id as string;
    const B = `${A}9`;
    const base = { ...first, _meta: undefined, versieGroep: A };
    await seedFiles(page, {
      [`opdrachten/${A}/opdracht.json`]: { ...base, versie: 'A', jaarlagen: ['3'] },
      [`opdrachten/${B}/opdracht.json`]: { ...base, id: B, versie: 'B', jaarlagen: ['5'] },
    });
    await login(page);
    await opdrachten(page);
    await filterAll(page, 'jaarlaag', 'Niets').click();
    await filterOption(page, 'jaarlaag', 'Klas 5').check();

    // Closed: the lowest letter on top, the pill counts the matching versions.
    const stack = face(page, A);
    await expect(stack).toHaveAttribute('data-opd-card', A);
    const pill = stack.locator('.vstack-pill');
    await expect(pill).toHaveText('1 van 2 versies voldoet aan filters ▾');
    await expect(stack.locator('.vfit-chip')).toBeHidden();

    // Open: A dimmed with "Past niet bij de filters", B with "✓ Past bij de filters".
    await pill.click();
    await expect(stack.locator('.vfit-chip')).toHaveText('Past niet bij de filters');
    await expect(stack.locator('.vfit-chip')).toBeVisible();
    const naam = (await stack.locator('.icard-title').textContent())!.trim();
    const tray = page.getByRole('group', {
      name: `Versies van ${naam} · 1 van 2 versies voldoet aan filters`,
    });
    await expect(tray.locator('.icard .vfit-chip')).toHaveText('✓ Past bij de filters');
    await expect(tray.locator('.icard')).toHaveClass(/vfit--yes/);
    await expect(tray.locator('.ttray-title')).toHaveText(
      `Versies van ${naam} · 1 van 2 versies voldoet aan filters`,
    );
    await shot(page, 'filters-open');
    // The pill keeps full contrast on a dimmed face.
    expect(await pill.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    expect(errors).toEqual([]);
  });
});

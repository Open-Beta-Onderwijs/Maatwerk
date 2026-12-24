// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 30: Observatie bewerken with the icon picker (F-15, spec 4.12, board 15) and Opdracht
// bewerken with observatie chips and "Inhoud bewerken in de editor". Step 41: what a linked test
// keeps in an observatie, and the delete block for linked opdrachten (edit-locks.md 12, 13).

import { expect, test } from '@playwright/test';
import { login, seedFiles, watchErrors, withMock, YEAR } from './helpers';

test('the icon picker: 200+ icons, search, categories; the chosen icon is saved', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await page.locator('#btn-add-obs').click();
  const picker = page.getByRole('complementary', { name: 'Icoon kiezen' });
  const foot = picker.locator('.obs-picker-foot');
  // The icons follow one frame after the form (070).
  await expect(foot).toHaveText(/^\d+ iconen$/);
  const count = Number((await foot.textContent())!.match(/^(\d+) iconen$/)![1]);
  expect(count).toBeGreaterThanOrEqual(200);
  // The icons use the UI font, so the embedded emoji font draws them as in the rapport (quirk
  // T2), without the system font fallback that made the first open slow (070, step 53b).
  expect(
    await picker
      .locator('.obs-icon-btn')
      .first()
      .evaluate((b) => getComputedStyle(b).fontFamily),
  ).toMatch(/^"?Maatwerk Emoji/);

  await picker.getByLabel('Zoek icoon').fill('molecuul');
  await expect(picker.locator('.obs-icon-btn')).toHaveText(['⚛️']);
  await expect(foot).toHaveText(`1 van ${count} iconen`);
  await picker.getByLabel('Zoek icoon').fill('');
  await picker.getByRole('button', { name: 'Biologie', exact: true }).click();
  await expect(picker.locator('.obs-picker-group-label')).toHaveText(['Biologie']);
  await picker.locator('.obs-icon-btn[data-icon="🧬"]').click();
  await expect(page.locator('#obs-icon-preview')).toHaveText('🧬');
  await expect(picker.locator('.obs-icon-btn[data-icon="🧬"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.locator('#f-onam').fill('Erfelijkheid door elkaar');
  await page.locator('#obs-ss-group [data-ss="Havo"]').click();
  await page.locator('#obs-jl-group [data-jl="4"]').click();
  await page.locator('#f-osave').click();
  await expect(page.locator('.dlg.modal-obs-edit')).toHaveCount(0);
  const saved = (await withMock(page, (m) => m.readAllJson('observaties'))) as {
    naam: string;
    icon: string;
  }[];
  expect(saved.find((o) => o.naam === 'Erfelijkheid door elkaar')?.icon).toBe('🧬');
  expect(errors).toEqual([]);
});

test('searching or switching categories alone does not count as an unsaved change', async ({
  page,
}) => {
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await page.locator('[data-action="edit-obs"]').first().click();
  await page.getByLabel('Zoek icoon').fill('lamp');
  await page.getByRole('button', { name: 'Wiskunde', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg.modal-obs-edit')).toHaveCount(0);
});

test('Opdracht bewerken: observaties as emoji chips, filtered by the chosen fields', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#btn-add-opdracht').click();
  const chips = page.locator('#op-obs-group .opd-obs-chip');
  const all = await chips.count();
  expect(all).toBeGreaterThan(0);
  // Every chip has its emoji and its name.
  await expect(chips.first().locator('.opd-obs-chip-icon')).not.toBeEmpty();
  // The own sectie has one vak: it is on and stays on (M3 board 116 A); another one may join.
  const eigen = page.locator('#op-vak-group [data-vak="1023"]');
  await expect(eigen).toHaveAttribute('aria-pressed', 'true');
  await expect(eigen).toBeDisabled();
  await expect(eigen).toHaveAttribute('title', 'Je eigen sectie blijft altijd gekozen.');
  await expect(page.locator('#op-vak-group .vak-sectie__naam').first()).toContainText(
    'Natuurkunde · eigen sectie',
  );
  const bio = page.locator('#op-vak-group [data-vak="1018"]');
  await bio.click();
  await expect(bio).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => chips.count()).toBeGreaterThanOrEqual(all);
  await bio.click();
  await page.locator('#op-ss-group [data-ss="Havo"]').click();
  await page.locator('#op-jl-group [data-jl="3"]').click();
  const first = chips.first();
  const obsId = (await first.getAttribute('data-obsid'))!;
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#f-opnam').fill('Nieuwe opdracht');
  await page.locator('#f-opsave').click();
  await expect(page.locator('.dlg.modal-opd-edit')).toHaveCount(0);
  const saved = (await withMock(page, (m) => m.readOpdrachten())) as {
    naam: string;
    observaties: string[];
    jaarlagen: number[];
  }[];
  const op = saved.find((o) => o.naam === 'Nieuwe opdracht');
  expect(op?.observaties).toEqual([obsId]);
  expect(op?.jaarlagen).toEqual([3]);
  expect(errors).toEqual([]);
});

test('Opdracht bewerken: the vak chips wrap, so every name can be read (M3.2)', async ({
  page,
}) => {
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#btn-add-opdracht').click();
  const chips = page.locator('#op-vak-group .chip-btn');
  expect(await chips.count()).toBeGreaterThan(1);
  const cut = await chips.evaluateAll((els) =>
    els.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent),
  );
  expect(cut).toEqual([]);
});

test('a double click on Toevoegen adds one opdracht (review 1.0 M9)', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#btn-add-opdracht').click();
  await page.locator('#f-opnam').fill('Dubbel geklikt');
  await page.locator('#op-ss-group [data-ss="Havo"]').click();
  await page.locator('#op-jl-group [data-jl="4"]').click();
  // A slow folder, as on a network share: the second click comes while the first saves.
  await page.evaluate(() => {
    const api = window.maatwerk;
    const create = api.createOpdrachtFolder.bind(api);
    api.createOpdrachtFolder = async (id: string) => {
      await new Promise((r) => setTimeout(r, 300));
      return create(id);
    };
  });
  await page.locator('#f-opsave').evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.locator('.dlg.modal-opd-edit')).toHaveCount(0);
  const saved = (await withMock(page, (m) => m.readOpdrachten())) as { naam: string }[];
  expect(saved.filter((o) => o.naam === 'Dubbel geklikt')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('"Inhoud bewerken in de editor" saves the opdracht and opens the editor', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#btn-add-opdracht').click();
  // A missing field keeps the modal open.
  await page.getByRole('button', { name: 'Inhoud bewerken in de editor' }).click();
  await expect(page.locator('.dlg.modal-opd-edit')).toBeVisible();
  await page.locator('#f-opnam').fill('Direct naar de editor');
  await page.locator('#op-ss-group [data-ss="Havo"]').click();
  await page.locator('#op-jl-group [data-jl="4"]').click();
  await page.getByRole('button', { name: 'Inhoud bewerken in de editor' }).click();
  await expect(page.locator('.dlg.modal-opd-edit')).toHaveCount(0);
  await expect(page.frameLocator('#editor-frame').locator('.cm-content')).toBeVisible();
  const src = await page.locator('#editor-frame').getAttribute('src');
  expect(new URLSearchParams(src!.split('?')[1]).get('naam')).toBe('Direct naar de editor');
  expect(errors.filter((e) => !e.includes('Vul') && !e.includes('Selecteer'))).toEqual([]);
});

test('a linked test keeps its jaarlaag, schoolsoort and vak in the observatie (decision 12)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const obs = {
    id: 'obs-lock',
    naam: 'Gekoppeld',
    icon: '🧪',
    schoolsoort: ['Havo', 'Vwo'],
    subjects: ['1023', 'x-wisob', '1024'],
    jaarlagen: ['3', '4'],
    toetstypes: ['toets'],
    _meta: { rev: 1 },
  };
  const exam = (id: string, subject: string, vak: string) => ({
    id,
    title: `Toets ${id}`,
    subject,
    vakken: [vak],
    jaarlaag: '3',
    schoolsoort: ['Havo'],
    obs_ids: ['obs-lock'],
    questions: [],
    _meta: { rev: 1 },
  });
  await seedFiles(page, {
    'observaties/obs-lock.json': obs,
    [`${YEAR}/exams/e-lock-nat.json`]: exam('e-lock-nat', 'nat', '1023'),
    [`${YEAR}/exams/e-lock-wi.json`]: exam('e-lock-wi', 'wi', 'x-wisob'),
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await page
    .locator('#obs-list .icard', { hasText: 'Gekoppeld' })
    .locator('[data-action="edit-obs"]')
    .click();
  const chip = (group: string, attr: string, v: string) =>
    page.locator(`#${group} [data-${attr}="${v}"]`);
  await expect(chip('obs-jl-group', 'jl', '3')).toBeDisabled();
  await expect(chip('obs-jl-group', 'jl', '3')).toHaveAttribute('title', /gekoppelde toets/);
  await expect(chip('obs-jl-group', 'jl', '4')).toBeEnabled();
  await expect(chip('obs-ss-group', 'ss', 'Havo')).toBeDisabled();
  await expect(chip('obs-ss-group', 'ss', 'Vwo')).toBeEnabled();
  await expect(chip('obs-subj-group', 'vak', '1023')).toBeDisabled();
  // Wiskunde (decision 188): the onderbouw test needs wiskunde onderbouw; wiskunde A may go.
  await expect(chip('obs-subj-group', 'vak', 'x-wisob')).toBeDisabled();
  await expect(chip('obs-subj-group', 'vak', '1024')).toBeEnabled();

  await chip('obs-jl-group', 'jl', '4').click();
  await chip('obs-ss-group', 'ss', 'Vwo').click();
  await chip('obs-subj-group', 'vak', '1024').click();
  await page.locator('#f-osave').click();
  await expect(page.locator('.dlg.modal-obs-edit')).toHaveCount(0);
  const saved = (await withMock(page, (m) => m.readAllJson('observaties'))) as (typeof obs)[];
  const o = saved.find((x) => x.id === 'obs-lock')!;
  expect([o.jaarlagen, o.schoolsoort, o.subjects]).toEqual([['3'], ['Havo'], ['1023', 'x-wisob']]);
  expect(errors).toEqual([]);
});

test('an observatie that opdrachten link cannot be deleted; the menu names them (decision 13)', async ({
  page,
}) => {
  await seedFiles(page, {
    'observaties/obs-opd-link.json': {
      id: 'obs-opd-link',
      naam: 'Alleen in een opdracht',
      icon: '🧪',
      schoolsoort: ['Havo'],
      subjects: ['1023'],
      jaarlagen: ['3'],
      toetstypes: ['toets'],
      _meta: { rev: 1 },
    },
    'opdrachten/op-link/opdracht.json': {
      id: 'op-link',
      naam: 'Breuken oefenen',
      observaties: ['obs-opd-link'],
      subjects: ['1023'],
      schoolsoort: ['Havo'],
      jaarlagen: [3],
      _meta: { rev: 1 },
    },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  const card = page.locator('#obs-list .icard', { hasText: 'Alleen in een opdracht' });
  await card.getByRole('button', { name: 'Meer acties' }).click();
  const del = page.getByRole('menuitem', { name: 'Verwijderen' });
  await expect(del).toHaveAttribute('aria-disabled', 'true');
  await expect(del).toHaveAttribute('title', /opdracht .*: Breuken oefenen\.$/);
});

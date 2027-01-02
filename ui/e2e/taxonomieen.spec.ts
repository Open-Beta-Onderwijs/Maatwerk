// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Taxonomieën (M6.5 a, board 166): "Staat voorop" per vak and the texts per taxonomie.
// The texts of RTTI, the unreadable file and the rights: beheer, quirks and rights.spec.ts.

import { expect, test, type Page } from '@playwright/test';
import {
  chooseVak,
  enterPin,
  openSettings,
  readMockJson,
  seedFiles,
  TEACHER,
  withMock,
  withRoles,
} from './helpers';

const groep = (page: Page, naam: string) => page.getByRole('group', { name: naam, exact: true });
const knop = (page: Page, naam: string, tekst: string) =>
  groep(page, naam).getByRole('button', { name: tekst, exact: true });
const bewaar = async (page: Page) => {
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
};
const secties = async (page: Page) =>
  (
    await readMockJson<{ secties: Record<string, { taxonomie?: Record<string, string> }> }>(
      page,
      'school.json',
    )
  ).secties;

/** The secretaris of natuurkunde on the page; `voorop`: what the sectie chose before. */
async function secretaris(page: Page, files: Record<string, unknown> = {}, voorop?: string) {
  await page.goto('/');
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  const secties = {
    ...school.secties,
    nat: { ...school.secties['nat'], ...(voorop && { taxonomie: { '1023': voorop } }) },
  };
  await seedFiles(page, {
    'school.json': withRoles({ ...school, secties }, { nat: { secretaris: TEACHER } }),
    ...files,
  });
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-secretaris[data-secretaris-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, 'taxonomieen');
}

test('"Staat voorop" is saved with the save bar, and is the first choice of a new toets (M6 decision 54)', async ({
  page,
}) => {
  await secretaris(page);
  await expect(knop(page, 'Staat voorop', 'RTTI')).toHaveAttribute('aria-pressed', 'true');
  // With the keyboard: WebKit gives a clicked button no focus, so there is none to keep.
  await knop(page, 'Staat voorop', 'OBIT').focus();
  await page.keyboard.press('Enter');
  await expect(knop(page, 'Staat voorop', 'OBIT')).toHaveAttribute('aria-pressed', 'true');
  await expect(knop(page, 'Staat voorop', 'OBIT')).toBeFocused();
  expect((await secties(page))['nat']!.taxonomie).toBeUndefined();
  await bewaar(page);
  expect((await secties(page))['nat']!.taxonomie).toEqual({ '1023': 'obit' });
  // Only that: no file with texts, and the folder stays open for 1.5 (M6 decision 87).
  const files = await withMock(page, (m) =>
    ['rtti', 'obit'].map((t) => m.peek(`templates/${t}/1023_1.json`) ?? null),
  );
  expect(files).toEqual([null, null]);
  expect(
    (await readMockJson<{ minAppVersion?: string }>(page, 'school.json')).minAppVersion,
  ).not.toBe('1.6.0');

  // Back to RTTI: that is no choice in the file.
  await knop(page, 'Staat voorop', 'RTTI').click();
  await bewaar(page);
  expect((await secties(page))['nat']!.taxonomie).toBeUndefined();
});

test('the page opens on the texts of the taxonomie that staat voorop', async ({ page }) => {
  await secretaris(page, {}, 'bloom');
  await expect(knop(page, 'Staat voorop', 'Bloom')).toHaveAttribute('aria-pressed', 'true');
  await expect(knop(page, 'Teksten voor', 'Bloom')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('textarea[data-uitleg]')).toHaveCount(6);
  // Five levels have a leeradvies and limits, the highest has none (M6 decision 55).
  await expect(page.locator('textarea[data-adv]')).toHaveCount(15);
  await expect(page.locator('[data-slider]')).toHaveCount(10);
});

test('OBIT and Bloom start with the default texts; what is typed in each stays until Opslaan', async ({
  page,
}) => {
  await secretaris(page);
  await knop(page, 'Teksten voor', 'OBIT').click();
  const uitleg = (l: string) => page.locator(`textarea[data-uitleg="${l}"]`);
  await expect(uitleg('T')).toHaveValue(
    'Vragen in een nieuwe situatie die je nog niet hebt geoefend.',
  );
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await page.getByLabel('Leeradvies Integreren, lage score').fill('Maak een schema.');
  await knop(page, 'Teksten voor', 'Bloom').click();
  await expect(uitleg('C')).toHaveValue('Vragen waarbij je zelf iets ontwerpt of bedenkt.');
  await knop(page, 'Jaarlaag', '2').click();
  await uitleg('C').fill('Zelf iets maken.');
  await knop(page, 'Jaarlaag', '1').click();
  await expect(uitleg('C')).toHaveValue('Vragen waarbij je zelf iets ontwerpt of bedenkt.');
  await knop(page, 'Teksten voor', 'OBIT').click();
  await expect(page.getByLabel('Leeradvies Integreren, lage score')).toHaveValue(
    'Maak een schema.',
  );
  await bewaar(page);

  const obit = await readMockJson<Record<string, Record<string, unknown>>>(
    page,
    'templates/obit/1023_1.json',
  );
  expect(obit['leeradvies']!['I']).toMatchObject({ laag: 'Maak een schema.' });
  expect(Object.keys(obit['leeradvies']!)).toEqual(['O', 'B', 'I']);
  expect(
    await withMock(page, (m) => JSON.parse(m.peek('templates/bloom/1023_2.json')!).uitleg.C),
  ).toBe('Zelf iets maken.');
  // Nothing changed there.
  expect(await withMock(page, (m) => m.peek('templates/bloom/1023_1.json') ?? null)).toBeNull();
});

test('Kopiëren naar… takes the block to another jaarlaag of the same taxonomie', async ({
  page,
}) => {
  await secretaris(page, {}, 'obit');
  await page.locator('textarea[data-uitleg="O"]').fill('Overal hetzelfde.');
  await page.locator('[data-copy-open="uitleg"]').click();
  const venster = groep(page, 'Kopiëren naar jaarlaag');
  await venster.getByRole('button', { name: '2', exact: true }).click();
  await venster.getByRole('button', { name: 'Kopiëren', exact: true }).click();
  await expect(page.locator('.toast').last()).toHaveText('Uitleg gekopieerd naar 1 jaarlaag.');
  await expect(venster).toBeHidden();
  await knop(page, 'Jaarlaag', '2').click();
  await expect(page.locator('textarea[data-uitleg="O"]')).toHaveValue('Overal hetzelfde.');
});

test('a colleague who chose another taxonomie meanwhile is not overwritten', async ({ page }) => {
  await secretaris(page);
  await knop(page, 'Staat voorop', 'Bloom').click();
  await page.locator('textarea[data-uitleg="R"]').fill('Mijn uitleg');
  await withMock(page, (m) => {
    const school = JSON.parse(m.peek('school.json')!);
    school.secties.nat.taxonomie = { '1023': 'obit' };
    m.externalWrite('school.json', school);
  });
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('Staat voorop is niet opgeslagen.');
  expect((await secties(page))['nat']!.taxonomie).toEqual({ '1023': 'obit' });
  // The text was saved; the bar stays for the choice, and Annuleren shows the colleague's.
  expect(
    await withMock(page, (m) => JSON.parse(m.peek('templates/rtti/1023_1.json')!).uitleg.R),
  ).toBe('Mijn uitleg');
  await page.locator('.settings-savebar').getByRole('button', { name: 'Annuleren' }).click();
  await expect(knop(page, 'Staat voorop', 'OBIT')).toHaveAttribute('aria-pressed', 'true');
});

test('a colleague who changed the same texts meanwhile is not overwritten', async ({ page }) => {
  await secretaris(page, {}, 'bloom');
  const file = 'templates/bloom/1023_1.json';
  await page.locator('textarea[data-uitleg="O"]').fill('Van mij');
  await withMock(page, (m, f) => m.externalWrite(f, { uitleg: { O: 'Van een collega' } }), file);
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('Niet opgeslagen: Bloom klas 1.');
  expect((await readMockJson<{ uitleg: object }>(page, file)).uitleg).toEqual({
    O: 'Van een collega',
  });
  await expect(page.locator('textarea[data-uitleg="O"]')).toHaveValue('Van mij');
});

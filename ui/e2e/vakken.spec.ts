// SPDX-License-Identifier: AGPL-3.0-or-later

// Step M3.3: the admin's Vakken, Secties and Combinatievakken / -groepen, on the tiny fixture.

import { expect, test, type Page } from '@playwright/test';
import { login, openSettings, readMockJson, settingsItem, watchErrors } from './helpers';

interface SchoolFile {
  vakken: Record<string, Record<string, unknown>>;
  secties: Record<string, Record<string, unknown> & { vakken: string[] }>;
}
const school = (page: Page) => readMockJson<SchoolFile>(page, 'school.json');

async function adminPage(page: Page, item: string) {
  await login(page, 'nat', 'admin');
  await openSettings(page, item);
}
const vakRow = (page: Page, key: string) => page.locator(`#vakken-table tr[data-vak="${key}"]`);
const vakMenu = async (page: Page, key: string, item: string) => {
  await vakRow(page, key)
    .getByRole('button', { name: /Meer acties/ })
    .click();
  return page.getByRole('menuitem', { name: item });
};

test('Vakken: from the vakcodetabel, into a sectie, and out again', async ({ page }) => {
  const errors = watchErrors(page);
  await adminPage(page, 'vakken');
  await expect(vakRow(page, '1023')).toContainText('Havo/vwo 1023');
  await expect(vakRow(page, 'x-wisob')).toContainText('Eigen x-wisob');

  await page.locator('#btn-vakcodetabel').click();
  const dlg = page.locator('#vakcodetabel');
  // What the school has is ticked and fixed.
  await expect(dlg.locator('[data-code="1023"]')).toBeChecked();
  await expect(dlg.locator('[data-code="1023"]')).toBeDisabled();
  await expect(dlg.locator('[data-action="add"]')).toBeDisabled();
  await dlg.locator('#vc-zoek').fill('informatica');
  await dlg.locator('[data-code="0161"]').check();
  await dlg.locator('#vc-zoek').fill('');
  await expect(dlg.locator('[data-code="0161"]')).toBeChecked();
  await dlg.getByRole('button', { name: 'Toevoegen (1)' }).click();
  await expect(dlg).toHaveCount(0);
  const row = vakRow(page, '0161');
  await expect(row).toContainText('nog niet gebruikt');

  // "Nog geen sectie" opens Bewerken: the name and code of a catalogue vak are fixed.
  await row.getByRole('button', { name: 'Nog geen sectie' }).click();
  const edit = page.locator('#vak-modal');
  await expect(edit.locator('#vak-naam')).toBeDisabled();
  await expect(edit.locator('#vak-code')).toBeDisabled();
  await edit.locator('#vak-sectie').selectOption('bio');
  await edit.locator('[data-action="save"]').click();
  // Two vakken without a badge letter in the same jaarlagen cannot be told apart.
  await expect(edit.locator('#vak-problem')).toContainText('badgeletter');
  await edit.locator('#vak-letter').fill('i');
  await expect(edit.locator('.vak-voorbeeld')).toContainText('4I01');
  await edit.locator('[data-action="save"]').click();
  await expect(edit).toHaveCount(0);
  await expect(row).toContainText('Biologie');
  expect((await school(page)).vakken['0161']).toMatchObject({ letter: 'I' });
  expect((await school(page)).secties.bio!.vakken).toContain('0161');

  await (await vakMenu(page, '0161', 'Verwijderen')).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(row).toHaveCount(0);
  expect((await school(page)).secties.bio!.vakken).not.toContain('0161');
  expect(errors).toEqual([]);
});

test('Vakken: an own vak; a vak in use stays', async ({ page }) => {
  await adminPage(page, 'vakken');
  await page.locator('#btn-eigen-vak').click();
  const dlg = page.locator('#vak-modal');
  await dlg.locator('#vak-naam').fill('Science');
  await expect(dlg.locator('#vak-code')).toHaveValue('science');
  await dlg.locator('#vak-code').fill('wisob');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg.locator('#vak-problem')).toContainText('x-wisob is al van Wiskunde onderbouw');
  await dlg.locator('#vak-code').fill('sci');
  await dlg.getByRole('button', { name: 'Havo', exact: true }).click();
  // Havo has no klas 6.
  await expect(dlg.locator('#vak-jaarlagen [data-value="6"]')).toBeDisabled();
  await dlg.locator('#vak-jaarlagen [data-value="1"]').click();
  await dlg.locator('#vak-csv input').fill('SCI');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg).toHaveCount(0);
  expect((await school(page)).vakken['x-sci']).toEqual({
    naam: 'Science',
    jaarlagen: ['1'],
    schoolsoorten: ['Havo'],
    csv: ['sci'],
  });

  await expect(await vakMenu(page, '1023', 'Verwijderen')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await (await vakMenu(page, '1023', 'Bewerken')).click();
  await expect(dlg.locator('#vak-sectie')).toBeDisabled();
});

const card = (page: Page, sectie: string) => page.locator(`.sectie-card[data-sectie="${sectie}"]`);

test('Secties: a new sectie gets a vak, and goes only when it is empty', async ({ page }) => {
  await adminPage(page, 'secties');
  await page.locator('#btn-sectie').click();
  const dlg = page.locator('#sectie-modal');
  await dlg.locator('#sectie-naam').fill('wiskunde');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg.getByRole('alert')).toHaveText('Er is al een sectie wiskunde.');
  await dlg.locator('#sectie-naam').fill('Informatica & zo');
  await dlg.getByRole('button', { name: 'Emoji 💻' }).click();
  await dlg.locator('[data-action="save"]').click();
  const nieuw = card(page, 'informatica-zo');
  await expect(nieuw).toContainText('Nog geen vakken.');
  expect((await school(page)).secties['informatica-zo']).toMatchObject({
    naam: 'Informatica & zo',
    emoji: '💻',
    vakken: [],
  });

  // Without a loose vak there is nothing to add.
  await nieuw.getByRole('button', { name: '+ Vak toevoegen' }).click();
  await expect(page.getByRole('menuitem')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await settingsItem(page, 'vakken');
  await page.locator('#btn-vakcodetabel').click();
  await page.locator('#vakcodetabel [data-code="0161"]').check();
  await page.getByRole('button', { name: 'Toevoegen (1)' }).click();
  // Secties was built before: it shows the new vak when it is opened again.
  await settingsItem(page, 'secties');
  await expect(page.locator('.inst-notice')).toContainText('Informatica hoort nog bij geen sectie');
  await nieuw.getByRole('button', { name: '+ Vak toevoegen' }).click();
  await page.getByRole('menuitem', { name: 'Informatica' }).click();
  await expect(nieuw.locator('.sectie-vakken li')).toHaveCount(1);
  await expect(page.locator('.inst-notice')).toHaveCount(0);

  const remove = async () => {
    await nieuw.getByRole('button', { name: /Meer acties/ }).click();
    return page.getByRole('menuitem', { name: 'Verwijderen' });
  };
  await expect(await remove()).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await settingsItem(page, 'vakken');
  await (await vakMenu(page, '0161', 'Verwijderen')).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(vakRow(page, '0161')).toHaveCount(0);
  await settingsItem(page, 'secties');
  await (await remove()).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(nieuw).toHaveCount(0);
  expect((await school(page)).secties['informatica-zo']).toBeUndefined();
});

test('Secties: the order waits for Opslaan, also over a dialog that saves at once', async ({
  page,
}) => {
  await adminPage(page, 'secties');
  const wi = card(page, 'wi');
  const names = () => wi.locator('.sectie-vakken__naam').allTextContents();
  const before = (await school(page)).secties.wi!.vakken;
  await wi.locator('[data-vak="1024"] button').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect((await names()).slice(0, 4)).toEqual([
    'Wiskunde onderbouw',
    'Wiskunde B',
    'Wiskunde C',
    'Wiskunde A',
  ]);
  await expect(page.locator('.settings-savebar')).toBeVisible();
  // Another name for the sectie meanwhile.
  await wi.getByRole('button', { name: 'Naam en emoji van Wiskunde wijzigen' }).click();
  await page.locator('#sectie-naam').fill('Rekenen');
  await page.locator('#sectie-modal [data-action="save"]').click();
  await expect(wi).toContainText('Rekenen');
  expect((await names())[3]).toBe('Wiskunde A');
  expect((await school(page)).secties.wi!.vakken).toEqual(before);

  await wi.locator('[data-vak="1024"]').dragTo(wi.locator('[data-vak="1025"]'));
  expect((await names())[1]).toBe('Wiskunde A');
  await wi.locator('[data-vak="1027"] button').focus();
  await page.keyboard.press('ArrowUp');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  const saved = (await school(page)).secties.wi!;
  expect(saved.vakken).toEqual(['x-wisob', '1024', '1025', '1027', '1026']);
  expect(saved.naam).toBe('Rekenen');
});

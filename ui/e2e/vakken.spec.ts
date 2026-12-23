// SPDX-License-Identifier: AGPL-3.0-or-later

// Step M3.3: the admin's Vakken, Secties and Combinatievakken / -groepen, on the tiny fixture.

import { expect, test, type Page } from '@playwright/test';
import { login, openSettings, readMockJson, watchErrors } from './helpers';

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

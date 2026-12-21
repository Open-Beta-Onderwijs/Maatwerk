// SPDX-License-Identifier: AGPL-3.0-or-later

// M2.1 on the mock build: several admins. An admin adds one with a temporary PIN, the new admin
// chooses an own PIN at the first login and gets recovery codes; the login shows a tile per
// active admin; one admin with an own PIN always remains (M2 decisions 29-34).

import { expect, test, type Page } from '@playwright/test';
import { chooseVak, enterPin, logout, readMockJson, watchErrors } from './helpers';

async function pickUser(page: Page, userId: string) {
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${userId}"]`).click();
}

async function addAdmin(page: Page): Promise<string> {
  await page.locator('#btn-add-admin').click();
  await expect(page.getByRole('dialog', { name: 'Beheerder toevoegen' })).toBeVisible();
  await expect(page.locator('.vak-toggle, .ss-toggle, .user-form-photo')).toHaveCount(0);
  await page.locator('#f-uvoornaam').fill('Bea');
  await page.locator('#f-uachter').fill('Beheer');
  await page.locator('#f-uafkorting').fill('bb');
  await page.locator('#f-upin').fill('24680');
  await page.locator('#f-upin-repeat').fill('24680');
  await page.locator('#f-u-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Bea toegevoegd als beheerder.');
  const card = page.locator('.gebruiker-card', { hasText: 'Bea Beheer' });
  await expect(card).toContainText('Tijdelijke pincode');
  const id = await card.locator('[data-action="edit-user"]').getAttribute('data-id');
  return id!;
}

test('an admin adds a second admin, who chooses an own PIN at the first login', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await pickUser(page, 'admin');
  await enterPin(page);
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  await expect(page.getByRole('heading', { name: 'Beheerders' })).toBeVisible();
  // The only admin with an own PIN is not offered "deactiveren".
  await expect(page.locator('[data-action="toggle-user"][data-id="admin"]')).toHaveCount(0);
  const id = await addAdmin(page);
  const stored = await readMockJson<Record<string, unknown>>(page, `gebruikers/${id}.json`);
  expect(stored).toMatchObject({ isAdmin: true, actief: true, afkorting: 'BB' });
  expect(stored.pinTemporary).toBe(stored.pinHash);

  await logout(page);
  await chooseVak(page, 'nat');
  // A tile per active admin, by name.
  await expect(page.locator('.login-user[data-role="beheer"]')).toHaveCount(2);
  await page.locator(`.user-badge[data-user-id="${id}"]`).click();
  await page.locator('#pin-input').fill('24680');
  await page.locator('#pin-ok').click();
  await expect(page.locator('.login-pin-intro')).toHaveText(
    'Dit was een tijdelijke pincode. Kies een eigen pincode van 5 tot 8 cijfers.',
  );
  await page.locator('#pin-new').fill('24680');
  await page.locator('#pin-repeat').fill('24680');
  await page.locator('#pin-ok').click();
  await expect(page.locator('.pin-error')).toHaveText(
    'Kies een nieuwe pincode, niet de tijdelijke.',
  );
  await page.locator('#pin-new').fill('13579');
  await page.locator('#pin-repeat').fill('13579');
  await page.locator('#pin-ok').click();
  await expect(page.locator('.recovery-codes code')).toHaveCount(10);
  await page.locator('#codes-kept').check();
  await page.locator('#codes-done').click();
  await expect(page.locator('#user-badge-btn')).toBeVisible();

  // Now two admins count: each may be deactivated, and the first admin is.
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  await expect(page.locator('.gebruiker-card', { hasText: 'Bea Beheer' })).not.toContainText(
    'Tijdelijke pincode',
  );
  await page.locator('[data-action="toggle-user"][data-id="admin"]').click();
  await expect(page.locator('.toast').last()).toContainText('gedeactiveerd');
  const greyed = page.locator('.gebruiker-card--inactive');
  await expect(greyed).toHaveCount(1);
  await expect(greyed.locator('[data-action="toggle-user"]')).toHaveAttribute(
    'aria-label',
    'Beheerder activeren',
  );
  expect(errors).toEqual([]);
});

test('an admin gives another admin a temporary PIN', async ({ page }) => {
  await page.goto('/');
  await pickUser(page, 'admin');
  await enterPin(page);
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  const id = await addAdmin(page);
  await page.locator(`[data-action="reset-pin"][data-id="${id}"]`).click();
  await page.locator('#pin-new').fill('11223');
  await page.locator('#pin-repeat').fill('11223');
  await page.locator('#pin-ok').click();
  await expect(page.locator('.toast').last()).toHaveText('Bea heeft een tijdelijke pincode.');
  const stored = await readMockJson<Record<string, unknown>>(page, `gebruikers/${id}.json`);
  expect(stored.pinHash).toBe('mock$11223');
  expect(stored.pinTemporary).toBe('mock$11223');
});

test('an admin who deactivates themselves confirms first and is logged out (review M2.1 m3)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await pickUser(page, 'admin');
  await enterPin(page);
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  const id = await addAdmin(page);
  // Bea's own PIN makes the seeded admin free to go.
  await logout(page);
  await pickUser(page, id);
  await page.locator('#pin-input').fill('24680');
  await page.locator('#pin-ok').click();
  await page.locator('#pin-new').fill('13579');
  await page.locator('#pin-repeat').fill('13579');
  await page.locator('#pin-ok').click();
  await page.locator('#codes-kept').check();
  await page.locator('#codes-done').click();
  await logout(page);
  await pickUser(page, 'admin');
  await enterPin(page);
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();

  const toggle = page.locator('[data-action="toggle-user"][data-id="admin"]');
  const ask = page.getByRole('alertdialog', { name: 'Jezelf deactiveren' });
  await toggle.click();
  await expect(ask).toContainText('wordt daarna uitgelogd');
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(ask).toHaveCount(0);
  expect(await readMockJson<{ actief: boolean }>(page, 'gebruikers/admin.json')).toMatchObject({
    actief: true,
  });
  await expect(page.locator('#user-badge-btn')).toBeVisible();

  await toggle.click();
  await ask.getByRole('button', { name: 'Deactiveren' }).click();
  // Logged out: the login's vak choice, the account menu hidden.
  await expect(page.locator('.subject-card[data-subject="nat"]')).toBeVisible();
  await expect(page.locator('#user-badge-btn')).toBeHidden();
  expect(await readMockJson<{ actief: boolean }>(page, 'gebruikers/admin.json')).toMatchObject({
    actief: false,
  });
  // Back on the login: only Bea's tile is left in Beheer.
  await chooseVak(page, 'nat');
  await expect(page.locator('.login-user[data-role="beheer"]')).toHaveCount(1);
  await expect(page.locator(`.user-badge[data-user-id="${id}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

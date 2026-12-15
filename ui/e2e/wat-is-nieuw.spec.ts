// SPDX-License-Identifier: AGPL-3.0-or-later

// "Nieuw in deze versie" (decision 190; named "Wat is nieuw" until 0.46.5): after a login on a newer
// version, once per version; again from the user menu. The mock build shows it only when a test sets `__maatwerkWatIsNieuw`.

import { expect, test } from '@playwright/test';
import {
  TEACHER,
  chooseVak,
  enterPin,
  flushTasks,
  login,
  logout,
  readMockJson,
  watchErrors,
} from './helpers';

test('after a login the changes show once, stored in the own file; the user menu opens them again', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    (window as unknown as { __maatwerkWatIsNieuw: boolean }).__maatwerkWatIsNieuw = true;
  });
  await login(page);
  const dialog = page.locator('.dlg--wat-is-nieuw');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.dlg-title')).toHaveText('Nieuw in deze versie');
  await expect(dialog.locator('h3').first()).toContainText(/^Versie \d+\.\d+\.\d+/);
  // First time: only this version.
  await expect(dialog.locator('h3')).toHaveCount(1);
  await dialog.locator('[data-action="wat-is-nieuw-ok"]').click();
  await expect(dialog).toBeHidden();
  await expect(async () => {
    const user = await readMockJson<{ preferences?: { lastSeenVersion?: string } }>(
      page,
      `gebruikers/${TEACHER}.json`,
    );
    expect(user.preferences?.lastSeenVersion).toMatch(/^\d+\.\d+\.\d+$/);
  }).toPass();

  // From the user menu (the versions of the last three months).
  await page.locator('#user-badge-btn').click();
  await expect(page.locator('#acc-wat-is-nieuw')).toHaveText('Nieuw in deze versie');
  await page.locator('#acc-wat-is-nieuw').click();
  await expect(dialog).toBeVisible();
  await dialog.locator('[data-action="wat-is-nieuw-ok"]').click();

  // The next login: not again.
  // Without a reload: the mock's files live in the page.
  await logout(page);
  await expect(page.locator('#ber-btn')).toBeHidden();
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${TEACHER}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
  // The check runs right after the login, in the same task that shows the Berichten button
  // (showUserBadge): once the button shows, the check has run (review 1.0 m61: no fixed wait).
  await expect(page.locator('#ber-btn')).toBeVisible();
  await flushTasks(page);
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
});

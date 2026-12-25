// SPDX-License-Identifier: AGPL-3.0-or-later

// "Over Maatwerk": the AGPL notice, source location and licence texts, reachable
// before login (startup screen) and after it (title in the top bar).

import { expect, test } from '@playwright/test';
import { login, watchErrors, withMock } from './helpers';

test('Over Maatwerk from the startup screen shows the notice and licence texts', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Over Maatwerk' }).click();
  const modal = page.locator('.about-modal');
  await expect(modal).toContainText('Copyright © 2026 Open Beta Onderwijs - Matthias Kortleven');
  await expect(modal).toContainText('GNU Affero General Public License, versie 3');
  await expect(modal).toContainText('https://github.com/Open-Beta-Onderwijs/Maatwerk');
  // The credit CC BY 4.0 asks for, word for word as approved (M5 decision 79).
  await expect(modal).toContainText(
    "De domeinen, subdomeinen en eindtermen komen uit de dataset Examenprogramma's van SLO (Stichting Leerplan Ontwikkeling), github.com/slonl/curriculum-examenprogramma, gebruikt onder de licentie Creative Commons Naamsvermelding 4.0 (creativecommons.org/licenses/by/4.0/deed.nl). Maatwerk heeft de gegevens geselecteerd, omgezet en waar nodig gecorrigeerd. SLO is niet betrokken bij Maatwerk en is niet verantwoordelijk voor deze bewerking.",
  );
  await expect(modal.locator('.about-version')).toContainText(
    /versie \d+\.\d+\.\d+(-[\w.]+)? \(build .+\)/,
  );

  const text = modal.locator('.about-text');
  await modal.getByRole('button', { name: 'Licentietekst (AGPL-3.0)' }).click();
  await expect(text).toContainText('GNU AFFERO GENERAL PUBLIC LICENSE');
  await modal.getByRole('button', { name: 'Licenties van derden' }).click();
  await expect(text).toContainText('1. RUST CRATES');
  await expect(text).toContainText('@codemirror/view');
  await expect(text).toContainText('5. DATA');
  expect(errors).toEqual([]);
});

test('Over Maatwerk opens from the title in the top bar', async ({ page }) => {
  await login(page);
  await page.locator('#btn-about').click();
  await expect(page.locator('.dlg-title')).toHaveText('Over Maatwerk');
});

test('Probleem melden shows the log folder and opens it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Over Maatwerk' }).click();
  const modal = page.locator('.about-modal');
  await expect(modal.locator('.about-logdir')).toHaveText(
    'C:\\Users\\docent\\AppData\\Local\\nl.openbetaonderwijs.maatwerk\\logs',
  );
  await modal.getByRole('button', { name: 'Map met logbestanden openen' }).click();
  await expect
    .poll(() => withMock(page, (m) => m.calls.map((c) => c[0])))
    .toContain('openLogFolder');
});

test('an unexpected error is logged and points to Probleem melden', async ({ page }) => {
  await login(page);
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('e2e-unexpected');
    });
    void Promise.reject(new Error('e2e-rejected'));
  });
  await expect(page.locator('.toast-persistent')).toHaveCount(1);
  await expect(page.locator('.toast-persistent')).toContainText('Probleem melden');
  await expect
    .poll(() => withMock(page, (m) => m.uiErrors.join('\n')))
    .toMatch(
      /error: .*e2e-unexpected[\s\S]*rejection: .*e2e-rejected|rejection: .*e2e-rejected[\s\S]*error: .*e2e-unexpected/,
    );
});

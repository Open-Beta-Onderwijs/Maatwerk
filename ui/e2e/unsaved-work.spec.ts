// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 1.0 M8, m9: the window close and the logout consult one registry of unsaved work
// (services/quit-guard.ts): Instellingen, dialogs with unsaved input and the editor.

import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { login, openOpdrachtEditor, openSettings, withMock } from './helpers';

const closed = (page: Page) => withMock(page, (m) => m.closed);
const requestClose = (page: Page) => withMock(page, (m) => void m.requestClose());

async function openEditor(page: Page): Promise<{ frame: FrameLocator; id: string }> {
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  const src = await page.locator('#editor-frame').getAttribute('src');
  const id = new URLSearchParams(src!.split('?')[1]).get('id')!;
  return { frame, id };
}

const peek = (page: Page, path: string) =>
  withMock(page, (m, p) => m.peek(p), path) as Promise<string | null>;

test('a dirty form asks before the window closes; ✕ asks too (09 m3)', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="leerlingen"]').click();
  await page.locator('#btn-add-student').click();
  const form = page.getByRole('dialog', { name: 'Leerling toevoegen' });
  await expect(form).toBeVisible();
  // Nothing typed: the window closes without a question.
  await withMock(page, (m) => m.requestClose());
  expect(await closed(page)).toBe(true);
  await withMock(page, (m) => void (m.closed = false));

  await page.locator('#f-sachter').fill('Nieuw');
  await requestClose(page);
  const ask = page.locator('.dlg--confirm');
  await expect(ask).toContainText('Niet alles is opgeslagen');
  await ask.locator('[data-action="cancel"]').click();
  await expect(ask).toHaveCount(0);
  expect(await closed(page)).toBe(false);
  await expect(page.locator('#f-sachter')).toHaveValue('Nieuw');

  // ✕ asks the form's own question.
  await form.locator('.dlg-close').click();
  await expect(ask).toContainText('onopgeslagen wijzigingen');
  await ask.locator('[data-action="cancel"]').click();
  await expect(form).toBeVisible();
});

test('unsaved Instellingen ask before the window closes', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await openSettings(page, 'school');
  await page.locator('#school-naam').fill('Andere School');
  await requestClose(page);
  const ask = page.getByRole('alertdialog', { name: 'Wijzigingen opslaan?' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(ask).toHaveCount(0);
  expect(await closed(page)).toBe(false);
  await expect(page.locator('#school-naam')).toHaveValue('Andere School');
  // Asked again (the guard stays); Niet opslaan lets the window close.
  await requestClose(page);
  await ask.getByRole('button', { name: 'Niet opslaan' }).click();
  await expect.poll(() => closed(page)).toBe(true);
});

test('the window close saves the editor text typed within the autosave delay (10 M3)', async ({
  page,
}) => {
  await login(page);
  const { frame, id } = await openEditor(page);
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nLaatste regel');
  await withMock(page, (m) => m.requestClose());
  expect(await closed(page)).toBe(true);
  expect(await peek(page, `opdrachten/${id}/opdracht.typ`)).toContain('Laatste regel');
});

test('a failed editor save asks before the window closes and before a logout', async ({ page }) => {
  await login(page);
  const { frame } = await openEditor(page);
  await withMock(page, (m) => m.fail('writeTextFile', 'opdrachten/'));
  await frame.locator('.cm-content').click();
  await page.keyboard.type('x');
  await expect(frame.getByRole('status')).toHaveText('Fout bij opslaan');

  const ask = page.locator('.dlg--confirm');
  await requestClose(page);
  await expect(ask).toContainText('Sluit je de app nu');
  await ask.locator('[data-action="cancel"]').click();
  expect(await closed(page)).toBe(false);
  await expect(page.locator('#editor-overlay')).toBeVisible();

  // Uitloggen over the editor (086): the same registry, with the logout's question.
  await frame.locator('#editor-badge-btn').click();
  await page.locator('#acc-logout').click();
  await expect(ask).toContainText('Log je nu uit');
  await ask.locator('[data-action="cancel"]').click();
  await expect(page.locator('#editor-overlay')).toBeVisible();
  await expect(page.locator('#topbar')).toBeVisible();
  if (!(await page.locator('#user-menu').isVisible()))
    await frame.locator('#editor-badge-btn').click();
  await page.locator('#acc-logout').click();
  await ask.locator('[data-action="ok"]').click();
  await expect(page.locator('#editor-overlay')).toBeHidden();
  await expect(page.locator('#topbar')).toBeHidden();
});

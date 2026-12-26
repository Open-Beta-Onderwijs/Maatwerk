// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50.0 (PLAN-2 decisions 136-137, quirk T35): a teacher's Opdrachten show their own vak;
// "Alle vakken" shows the others read-only with "Kopiëren naar mijn vak"; it resets at login;
// the backend refuses changing another vak's opdracht.

import { expect, test } from '@playwright/test';
import {
  filterGroup,
  filterOption,
  login,
  logout,
  seedFiles,
  watchErrors,
  withMock,
} from './helpers';

// The fixture's wiskunde teacher is deactivated: the tests switch them on.
const WI_TEACHER = 'gebr-1756713600003';
const WI_USER = {
  id: WI_TEACHER,
  voornaam: 'Docent',
  tussenvoegsel: 'de',
  achternaam: 'Som',
  afkorting: 'DDS',
  schoolsoort: ['Vwo'],
  vakken: ['wi'],
  kleur: '#8e44ad',
  foto: null,
  isAdmin: false,
  actief: true,
};
const SEED = {
  [`gebruikers/${WI_TEACHER}.json`]: WI_USER,
};
const BIO_ID = 'opdracht_1756713609999';
const BIO = {
  id: BIO_ID,
  naam: 'Fotosynthese oefenen',
  beschrijving: 'Een biologie-opdracht.',
  schoolsoort: ['Havo', 'Vwo'],
  vakken: ['1018'],
  jaarlagen: [],
  observaties: [],
  onderwerpen: ['ow-foto', 'ow-weg'],
};
const BIO_LIJST = {
  id: '1018_havo',
  vak: '1018',
  schoolsoorten: ['Havo'],
  domeinen: [{ id: 'dom-p', naam: 'Planten' }],
  onderwerpen: [{ id: 'ow-foto', onder: 'dom-p', naam: 'Fotosynthese' }],
};

test('a wi teacher sees no bio opdracht; "Alle vakken" shows it read-only and copies it', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedFiles(page, {
    ...SEED,
    'eindtermen/1018_havo.json': BIO_LIJST,
    [`opdrachten/${BIO_ID}/opdracht.json`]: BIO,
  });
  await login(page, 'wi', WI_TEACHER);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const bio = page.locator(`#opdracht-list [data-opd-card="${BIO_ID}"]`);
  await expect(filterOption(page, 'vakscope', 'Mijn vak')).toBeChecked();
  await expect(page.locator('#opdracht-list .opd-cards')).toBeVisible();
  await expect(bio).toHaveCount(0);

  await filterOption(page, 'vakscope', 'Alle vakken').check();
  await expect(page.locator('.filter-chip')).toHaveText('Alle vakken');
  await expect(bio).toBeVisible();
  // "Wis filters" goes back to "Mijn vak" (spec 2.4).
  await page.getByRole('button', { name: 'Wis filters' }).click();
  await expect(filterOption(page, 'vakscope', 'Mijn vak')).toBeChecked();
  await expect(bio).toHaveCount(0);
  await filterOption(page, 'vakscope', 'Alle vakken').check();
  // Read-only: no Bewerken, Openen in de editor or Verwijderen in its menu. (Step 53: an older
  // render no longer draws over the new list, which used to close this menu; flaky 6 of 30.)
  await bio.getByRole('button', { name: 'Meer acties' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Kopiëren naar mijn vak', 'Afdrukken']);
  await page.keyboard.press('Escape');

  // The backend refuses a change too (decision 136).
  const refused = await withMock(
    page,
    async (m, o) => {
      try {
        await m.writeJson(`opdrachten/${o.id}/opdracht.json`, { ...o, naam: 'x' }, { cas: true });
        return 'saved';
      } catch (e) {
        return (e as { code?: string }).code ?? String(e);
      }
    },
    BIO,
  );
  expect(refused).toBe('forbidden');

  // Wiskunde names the vakken (step 50.0b): Kopiëren waits for one; Annuleren copies nothing.
  const copyItem = page.getByRole('menuitem', { name: 'Kopiëren naar mijn vak', exact: true });
  await bio.getByRole('button', { name: 'Meer acties' }).click();
  await copyItem.click();
  const dlg = page.locator('.dlg--copy-vakken');
  const ok = dlg.locator('[data-action="ok"]');
  await expect(ok).toBeDisabled();
  await dlg.getByRole('button', { name: 'Annuleren' }).click();
  await expect(dlg).toHaveCount(0);
  await bio.getByRole('button', { name: 'Meer acties' }).click();
  await copyItem.click();
  await dlg.getByRole('button', { name: 'Wiskunde C', exact: true }).click();
  await dlg.getByRole('button', { name: 'Wiskunde onderbouw', exact: true }).click();
  await expect(ok).toBeEnabled();
  await ok.click();
  await expect(
    page.getByText('Opdracht gekopieerd als "Fotosynthese oefenen (kopie)".'),
  ).toBeVisible();
  const copy = await withMock(page, async (m) =>
    ((await m.readOpdrachten()) as { naam?: string; vakken?: string[] }[]).find(
      (o) => o.naam === 'Fotosynthese oefenen (kopie)',
    ),
  );
  expect(copy?.vakken).toEqual(['x-wisob', '1026']);
  // The onderwerp of biologie stays behind (M5.8).
  await expect(page.locator('.toast').last()).toContainText(
    'Niet meegegaan: de onderwerpen Fotosynthese, Onbekend onderwerp.',
  );
  expect(copy).not.toHaveProperty('onderwerpen');

  // Back to the own vak: the copy is there, the original is not.
  await filterOption(page, 'vakscope', 'Mijn vak').check();
  await expect(bio).toHaveCount(0);
  await expect(
    page.locator('#opdracht-list .icard', { hasText: 'Fotosynthese oefenen (kopie)' }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('"Alle vakken" goes back to "Mijn vak" at the next login', async ({ page }) => {
  await seedFiles(page, { ...SEED, [`opdrachten/${BIO_ID}/opdracht.json`]: BIO });
  await login(page, 'wi', WI_TEACHER);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await filterOption(page, 'vakscope', 'Alle vakken').check();
  await logout(page);
  await login(page, 'wi', WI_TEACHER);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await expect(filterOption(page, 'vakscope', 'Mijn vak')).toBeChecked();
  await expect(page.locator(`#opdracht-list [data-opd-card="${BIO_ID}"]`)).toHaveCount(0);
});

test('the admin has no vak scope group and sees every vak', async ({ page }) => {
  await seedFiles(page, { ...SEED, [`opdrachten/${BIO_ID}/opdracht.json`]: BIO });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await expect(page.locator(`#opdracht-list [data-opd-card="${BIO_ID}"]`)).toBeVisible();
  await expect(filterGroup(page, 'vakscope')).toHaveCount(0);
  await expect(filterGroup(page, 'vak')).toBeVisible();
});

test('Kopiëren naar mijn vak of a version: pick the versions; one keeps its letter (step 52)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const B_ID = 'opdracht_1756713609998';
  await seedFiles(page, {
    ...SEED,
    [`opdrachten/${BIO_ID}/opdracht.json`]: { ...BIO, versie: 'A', versieGroep: BIO_ID },
    [`opdrachten/${B_ID}/opdracht.json`]: { ...BIO, id: B_ID, versie: 'B', versieGroep: BIO_ID },
  });
  await login(page, 'wi', WI_TEACHER);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await filterOption(page, 'vakscope', 'Alle vakken').check();
  const stack = page.locator(`#opdracht-list .icard--stack[data-group="${BIO_ID}"]`);
  await expect(stack).toBeVisible();
  const copyItem = page.getByRole('menuitem', { name: 'Kopiëren naar mijn vak', exact: true });
  // The list may be drawn again after the filter change, closing or replacing the menu: retry
  // opening and clicking together.
  await expect(async () => {
    if (!(await copyItem.count())) await stack.getByRole('button', { name: 'Meer acties' }).click();
    await copyItem.click({ timeout: 1000 });
  }).toPass();
  const dlg = page.locator('.dlg--copy-vakken');
  await expect(dlg).toContainText('Fotosynthese oefenen · Versie A');
  const rows = dlg.locator('.vpick-row');
  await expect(rows.locator('.vbadge')).toHaveText(['A', 'B']);
  await expect(rows.nth(0).locator('input')).toBeChecked();
  // Only B, wiskunde B: a lone opdracht that keeps its letter.
  await rows.nth(0).locator('input').uncheck();
  const ok = dlg.locator('[data-action="ok"]');
  await expect(ok).toBeDisabled();
  await rows.nth(1).locator('input').check();
  await expect(ok).toBeDisabled();
  await dlg.getByRole('button', { name: 'Wiskunde B', exact: true }).click();
  await expect(ok).toBeEnabled();
  if (process.env.MAATWERK_SHOTS)
    await page.screenshot({ path: `${process.env.MAATWERK_SHOTS}/mijn-vak-versies.png` });
  await ok.click();
  await expect(
    page.getByText('Opdracht gekopieerd als "Fotosynthese oefenen (kopie)".'),
  ).toBeVisible();
  const copy = await withMock(page, async (m) =>
    (
      (await m.readOpdrachten()) as {
        naam?: string;
        vakken?: string[];
        versie?: string;
        versieGroep?: string;
      }[]
    ).find((o) => o.naam === 'Fotosynthese oefenen (kopie)'),
  );
  expect(copy?.vakken).toEqual(['1025']);
  expect(copy?.versie).toBe('B');
  expect(copy?.versieGroep).toBeUndefined();
  expect(errors).toEqual([]);
});

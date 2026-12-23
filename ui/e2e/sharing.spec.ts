// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50c (PLAN-2 decisions 139-140): the gast copies a rubric to another sectie and lets
// another vak use an observatie, each after the PIN of a teacher there; that teacher then sees
// the copy or the observatie, and both vakken edit the one shared observatie.

import { expect, test, type Page } from '@playwright/test';
import {
  chooseVak,
  enterPin,
  logout,
  readMockJson,
  seedFiles,
  watchErrors,
  withRoles,
} from './helpers';

const NAT = 'gebr-1756713600001'; // Docent van Natuur, nat + schk; PIN 12345
const BIO = 'gebr-1756713600002'; // Docent Leven, bio
const BIO_PIN = '24680';
const OBS = 'obs-e2e-gedeeld';
const RUBRIC = 'rubric-e2e-verslag';

async function seed(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  const bio = await readMockJson<Record<string, unknown>>(page, `gebruikers/${BIO}.json`);
  await seedFiles(page, {
    'school.json': withRoles(school, { nat: { gast: true } }),
    [`gebruikers/${BIO}.json`]: { ...bio, actief: true, pinHash: `mock$${BIO_PIN}` },
    [`observaties/${OBS}.json`]: {
      id: OBS,
      naam: 'Bronnen vermeld',
      icon: '📚',
      uitleg: 'Gedeeld',
      subjects: ['1023'],
      toetstypes: ['po'],
      schoolsoort: ['Havo', 'Vwo'],
      jaarlagen: ['3'],
    },
    [`rubrics/${RUBRIC}.json`]: {
      id: RUBRIC,
      naam: 'Verslag e2e',
      beschrijving: '',
      subject: 'nat',
      schoolsoort: ['Havo'],
      jaarlagen: ['3'],
      obs_ids: [OBS],
      categories: [
        {
          id: 'c1',
          naam: 'Inhoud',
          max: 4,
          soort: 'normaal',
          obs_ids: [],
          niveaus: [
            { min: 0, max: 2, titel: 'Matig', uitleg: 'a' },
            { min: 3, max: 4, titel: 'Goed', uitleg: 'b' },
          ],
        },
      ],
    },
  });
}

async function loginGast(page: Page): Promise<void> {
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator('.badge-gast[data-gast-id="gast-nat"]').click();
  await expect(page.locator('#topbar')).toBeVisible();
}

async function loginAs(page: Page, vak: string, id: string, pin: string): Promise<void> {
  await chooseVak(page, vak);
  await page.locator(`.user-badge[data-user-id="${id}"]`).click();
  await enterPin(page, pin);
  await expect(page.locator('#topbar')).toBeVisible();
}

/** Sectie, teacher and PIN in the "Kopieer naar…" dialog, then the OK button. */
async function fill(page: Page, pin: string): Promise<void> {
  const d = page.locator('.dlg').last();
  await d.locator('#kn-vak').selectOption('bio');
  await d.locator('#kn-docent').selectOption(BIO);
  await d.locator('#kn-pin').fill(pin);
  await d.locator('#kn-ok').click();
}

test('Kopieer naar… a rubric: a wrong PIN copies nothing; the right one shares its observaties', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page);
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator(`[data-action="rubric-menu"][data-id="${RUBRIC}"]`).click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.dlg-title')).toHaveText('Kopieer naar…');
  await fill(page, '11111');
  await expect(d.locator('.pin-error')).not.toBeEmpty();
  expect(
    (await readMockJson<{ subjects: string[] }>(page, `observaties/${OBS}.json`)).subjects,
  ).toEqual(['1023']);
  // The choice names the target vak; sharing is the default.
  await expect(d.getByRole('radio', { name: 'Observaties delen met Biologie' })).toBeChecked();
  await d.locator('#kn-pin').fill(BIO_PIN);
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('Rubric gekopieerd naar Biologie');
  const obs = await readMockJson<{ subjects: string[] }>(page, `observaties/${OBS}.json`);
  expect(obs.subjects).toEqual(['1023', '1018']);

  // The bio teacher sees the copy (their vak) and the shared observatie.
  await logout(page);
  await loginAs(page, 'bio', BIO, BIO_PIN);
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await expect(page.locator('.rubric-card', { hasText: 'Verslag e2e' })).toHaveCount(1);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  const card = page.locator(`[data-obs-card="${OBS}"]`);
  await expect(card).toBeVisible();

  // Edited from bio, the change is the nat teacher's too (one file).
  await card.locator('[data-action="edit-obs"]').click();
  await page.locator('#f-onam').fill('Bronnen netjes vermeld');
  await page.locator('#f-osave').click();
  await expect(page.locator(`[data-obs-card="${OBS}"]`)).toContainText('Bronnen netjes vermeld');
  await logout(page);
  await loginAs(page, 'nat', NAT, '12345');
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await expect(page.locator(`[data-obs-card="${OBS}"]`)).toContainText('Bronnen netjes vermeld');
  expect(errors).toEqual([]);
});

test('Kopieer naar… a rubric with "Koppelingen weglaten" leaves the observaties alone', async ({
  page,
}) => {
  await seed(page);
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator(`[data-action="rubric-menu"][data-id="${RUBRIC}"]`).click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  await d.locator('#kn-vak').selectOption('bio');
  await d.getByRole('radio', { name: 'Koppelingen weglaten' }).check();
  await d.locator('#kn-docent').selectOption(BIO);
  await d.locator('#kn-pin').fill(BIO_PIN);
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('Rubric gekopieerd naar Biologie');
  const obs = await readMockJson<{ subjects: string[] }>(page, `observaties/${OBS}.json`);
  expect(obs.subjects).toEqual(['1023']);
});

test('Kopieer naar…: a right PIN that copies nothing says so (review 1.0 n50)', async ({
  page,
}) => {
  await seed(page);
  await loginGast(page);
  // The backend accepted the PIN but made no copy.
  await page.evaluate(() => {
    window.maatwerk.copyRubricToSectie = (async () => ({
      outcome: 'ok',
      retryAfterMs: 0,
      rubric: null,
      sharedObservaties: 0,
    })) as never;
  });
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator(`[data-action="rubric-menu"][data-id="${RUBRIC}"]`).click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  await fill(page, BIO_PIN);
  await expect(d.locator('.pin-error')).toHaveText('Er is niets gekopieerd.');
  // The PIN was right: it stays, and so does the dialog.
  await expect(d.locator('#kn-pin')).toHaveValue(BIO_PIN);
});

test('Ook gebruiken in mijn vak…: the right PIN shares the observatie with that vak', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page);
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await page.locator(`[data-action="obs-menu"][data-id="${OBS}"]`).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Ook gebruiken in mijn vak…']);
  await page.getByRole('menuitem', { name: 'Ook gebruiken in mijn vak…' }).click();
  const d = page.locator('.dlg').last();
  await fill(page, '11111');
  await expect(d.locator('.pin-error')).not.toBeEmpty();
  expect(
    (await readMockJson<{ subjects: string[] }>(page, `observaties/${OBS}.json`)).subjects,
  ).toEqual(['1023']);
  await d.locator('#kn-pin').fill(BIO_PIN);
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('Gedeeld met Biologie');
  const obs = await readMockJson<{ subjects: string[]; _meta?: { updatedBy?: string } }>(
    page,
    `observaties/${OBS}.json`,
  );
  expect(obs.subjects).toEqual(['1023', '1018']);

  await logout(page);
  await loginAs(page, 'bio', BIO, BIO_PIN);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await expect(page.locator(`[data-obs-card="${OBS}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('a Gast on Rubrics (step 51): ⋮ and the preview offer Kopieer naar… and Afdrukken only', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator(`[data-action="rubric-menu"][data-id="${RUBRIC}"]`).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Kopieer naar…', 'Afdrukken']);
  await page.keyboard.press('Escape');
  await page.locator(`[data-rubric-id="${RUBRIC}"] .icard-title`).click();
  const bar = page.locator('#rubric-preview .pv-actions button');
  await expect(bar).toHaveCount(3);
  await expect(bar.nth(0)).toHaveAttribute('title', 'Kopieer naar…');
  await expect(bar.nth(1)).toHaveAttribute('title', 'Afdrukken');
  await expect(bar.nth(2)).toHaveAttribute('title', 'Voorbeeld sluiten');
  await expect(page.locator('#rubric-preview [data-preview="berichten"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

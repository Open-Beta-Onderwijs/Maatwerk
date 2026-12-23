// SPDX-License-Identifier: AGPL-3.0-or-later

// M3 decision 109: no student is in groups of both vakken of a combination (step M3.6).

import { expect, test, type Page } from '@playwright/test';
import {
  cardMenu,
  login,
  readMockJson,
  schoolWithVakken,
  seedFiles,
  watchErrors,
  YEAR,
} from './helpers';

const rel = (id: string) => `${YEAR}/groups/${id}.json`;
const members = async (page: Page, id: string) =>
  (await readMockJson<{ student_ids: string[] }>(page, rel(id))).student_ids;

/** Wiskunde A and C combined, a group of each in klas 5; returns three students. */
async function setup(page: Page): Promise<[string, string, string]> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const { students } = await readMockJson<{ students: { id: string }[] }>(
    page,
    `${YEAR}/students-${YEAR}.json`,
  );
  const [s1, s2, s3] = students.slice(0, 3).map((s) => s.id) as [string, string, string];
  const group = (id: string, name: string, vak: string, ids: string[]) => ({
    [rel(id)]: {
      ...{ id, name, subject: 'wi', vak, jaarlaag: '5', schoolsoort: ['Vwo'], docenten: [] },
      student_ids: ids,
      _meta: { rev: 1 },
    },
  });
  await seedFiles(page, {
    ...(await schoolWithVakken(page, 'wi', [['1024', '1026']])),
    ...group('ga', '5v wisa1', '1024', [s1]),
    ...group('gc', '5v wisc1', '1026', [s2]),
  });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  return [s1, s2, s3];
}

test('Groep bewerken: not in both vakken, and from one to the other', async ({ page }) => {
  const errors = watchErrors(page);
  const [s1] = await setup(page);
  await cardMenu(page.locator('[data-group-card="gc"]'), 'Bewerken');
  const edit = page.getByRole('dialog', { name: 'Groep bewerken' });
  const box = (group: string) =>
    edit.locator(`input[data-student-id="${s1}"][data-group-id="${group}"]`);
  await edit.locator('#f-g-jl-filter').click(); // These students are of klas 3.
  await box('gc').check();
  await edit.getByRole('button', { name: 'Opslaan' }).click();
  const notice = page.getByRole('alertdialog', { name: 'Leerling in twee gecombineerde vakken' });
  await expect(notice).toContainText('Wiskunde A en Wiskunde C zijn gecombineerd');
  await expect(notice).toContainText(`(${s1})`);
  await notice.getByRole('button').last().click();
  // The dialog stays, with the ticks.
  await expect(box('gc')).toBeChecked();
  expect(await members(page, 'gc')).not.toContain(s1);

  await box('ga').uncheck();
  await edit.getByRole('button', { name: 'Opslaan' }).click();
  // The student has scores: asked as for every student who leaves a group.
  await page.getByRole('alertdialog').getByRole('button', { name: 'Doorgaan' }).click();
  await expect(edit).toHaveCount(0);
  expect(await members(page, 'ga')).toEqual([]);
  expect(await members(page, 'gc')).toContain(s1);
  expect(errors).toEqual([]);
});

test('Groepsindeling importeren: skips who would be in both and imports the rest', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const [s1, , s3] = await setup(page);
  await page.locator('#btn-import-group-assignment').click();
  await page.locator('#f-year-ok').click();
  const csv = ['Naam;Leerlingnummer', `5v wisc1;${s1}`, `5v wisc1;${s3}`].join('\r\n');
  await page
    .locator('#f-csv-assignment')
    .setInputFiles({ name: 'indeling.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const preview = page.locator('#csv-assignment-preview');
  await expect(preview).toContainText('1 koppeling klaar om te importeren');
  await expect(preview.getByTestId('csv-refused').locator('li')).toHaveText(
    new RegExp(`\\(${s1}\\) in 5v wisc1: zit dan in Wiskunde A en Wiskunde C$`),
  );
  await page.locator('#f-csv-assignment-import').click();
  await expect(page.locator('.toast').last()).toContainText('1 koppeling overgeslagen.');
  expect(await members(page, 'gc')).toContain(s3);
  expect(await members(page, 'gc')).not.toContain(s1);
  expect(errors).toEqual([]);
});

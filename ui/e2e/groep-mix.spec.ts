// SPDX-License-Identifier: AGPL-3.0-or-later

// M6 decisions 52 and 92: which levels can be together in one groep (step M6.3).

import { expect, test, type Page } from '@playwright/test';
import { cardMenu, login, readMockJson, seedFiles, watchErrors, YEAR } from './helpers';

const rel = (id: string) => `${YEAR}/groups/${id}.json`;

async function setup(page: Page, student = false): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const { students } = await readMockJson<{ students: { id: string }[] }>(
    page,
    `${YEAR}/students-${YEAR}.json`,
  );
  const base = { subject: 'nat', vak: '1023', docenten: [], _meta: { rev: 1 } };
  const student_ids = student ? [students[0]!.id] : [];
  await seedFiles(page, {
    [rel('hv4')]: {
      ...{ ...base, id: 'hv4', name: '4hv nat1', jaarlaag: '4', schoolsoort: ['Havo', 'Vwo'] },
      student_ids,
    },
    [rel('h4')]: {
      ...{ ...base, id: 'h4', name: '4h nat9', jaarlaag: '4', schoolsoort: ['Havo'] },
      student_ids: [],
    },
  });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="groepen"]').click();
}

const bewerken = async (page: Page, id: string) => {
  await cardMenu(page.locator(`[data-group-card="${id}"]`), 'Bewerken');
  return page.getByRole('dialog', { name: 'Groep bewerken' });
};

test('a new mix of havo and vwo in klas 4 is refused, in klas 3 it is not', async ({ page }) => {
  const errors = watchErrors(page);
  await setup(page);
  await page.getByRole('button', { name: 'Groep toevoegen' }).click();
  const dlg = page.getByRole('dialog', { name: 'Groep toevoegen' });
  await dlg.locator('#f-gname').fill('4hv nat7');
  await dlg.locator('.ss-toggle[data-ss="Havo"]').click();
  await dlg.locator('.ss-toggle[data-ss="Vwo"]').click();
  await dlg.locator('#f-g-sectie').selectOption('nat');
  await dlg.locator('.jl-toggle[data-jl="4"]').click();
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  const melding = page.getByRole('alertdialog');
  await expect(melding).toContainText('Havo en Vwo kunnen in leerjaar 4 niet samen in één groep');
  await expect(melding).toContainText('havo en vwo tot en met leerjaar 3');
  await melding.getByRole('button').last().click();
  // The window is still open, with what was filled in.
  await expect(dlg.locator('#f-gname')).toHaveValue('4hv nat7');
  await dlg.locator('.jl-toggle[data-jl="3"]').click();
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  await expect(dlg).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Groep bewerken: an existing groep cannot get the mix', async ({ page }) => {
  await setup(page);
  const dlg = await bewerken(page, 'h4');
  await dlg.locator('.ss-toggle[data-ss="Vwo"]').click();
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('niet samen in één groep');
  expect((await readMockJson<{ schoolsoort: string[] }>(page, rel('h4'))).schoolsoort).toEqual([
    'Havo',
  ]);
});

for (const student of [false, true])
  test(`Groep bewerken: a groep that has the mix is saved ${student ? 'with' : 'without'} leerlingen (decision 92)`, async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await setup(page, student);
    const dlg = await bewerken(page, 'hv4');
    await dlg.locator('.docent-toggle').first().click();
    await dlg.getByRole('button', { name: 'Opslaan' }).click();
    await expect(dlg).toHaveCount(0);
    const saved = await readMockJson<{ schoolsoort: string[]; docenten: string[] }>(
      page,
      rel('hv4'),
    );
    expect(saved.schoolsoort).toEqual(['Havo', 'Vwo']);
    expect(saved.docenten).toHaveLength(1);
    expect(errors).toEqual([]);
  });

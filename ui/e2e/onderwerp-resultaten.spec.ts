// SPDX-License-Identifier: AGPL-3.0-or-later

// The tab Onderwerpen of the Toetsoverzicht (step M5.9): what counts for whom and the numbers are
// tested in Vitest; here the tab with its lists, a colleague's change, and a wide exam.

import { expect, test, type Page } from '@playwright/test';
import {
  HAVO_LIJST,
  openResultaten,
  RESULTATEN,
  resultatenSeed,
  bestand,
} from './onderwerpen-seed';
import { seedFiles, withMock } from './helpers';

const LIJST = 'eindtermen/1023_havo.json';
const pane = (page: Page) => page.locator('#tab-onderwerpen');
const rij = (page: Page, naam: string) =>
  pane(page)
    .locator('.xo-ow')
    .filter({ has: page.getByText(naam, { exact: true }) });

test('bars per onderwerp and a table per group; havo and vwo each with their own list', async ({
  page,
}) => {
  await seedFiles(page, await resultatenSeed(page));
  await openResultaten(page);
  const p = pane(page);
  await expect(p.locator('.ov-meanline')).toHaveText('Verdeelde punten · 7 leerlingen');
  await expect(p.locator('.xo-ow--plek .xo-ow__naam')).toHaveText([
    'C1 Kracht en beweging',
    'C2 Energieomzettingen',
    'C3 Gravitatie',
    'X1 Practicum',
  ]);
  await expect(rij(page, 'Eenparige beweging')).toContainText('3 vragen');
  // Only a bonus question has it: no line.
  await expect(p).not.toContainText('Remweg');
  await expect(p.locator('.xo-ow__rest')).toHaveText(
    '2 vragen (6 punten) hebben geen onderwerp en tellen hier niet mee.',
  );

  const klas = p.locator('.xo-ow-table tbody').filter({ hasText: 'Groep 3a nat' });
  const van = (id: string) => klas.locator('tr', { has: page.locator(`[data-id="${id}"]`) });
  const kolom = 6; // Cirkelbaan van een satelliet, only in the vwo list
  await expect(van('900001').locator('td').nth(kolom)).toHaveText('—');
  await expect(van('900004').locator('td').nth(kolom)).toHaveText(/^\d+%$/);
  await expect(van('900004').locator('.xo-ow-cel').first()).toHaveAttribute(
    'title',
    /^[\d,]+ van [\d,]+ punten$/,
  );
  await expect(klas.locator('.ov-foot')).toContainText('GROEP');

  await van('900001').getByRole('button').click();
  await expect(page.locator('.modal-profile')).toBeVisible();
});

test('Volle punten of the sectie; a new name by a colleague comes in', async ({ page }) => {
  await seedFiles(page, await resultatenSeed(page, 'vol'));
  await openResultaten(page);
  await expect(pane(page).locator('.ov-meanline')).toHaveText('Volle punten · 7 leerlingen');
  await expect(rij(page, 'Arbeid en energie')).toBeVisible();
  const onderwerpen = HAVO_LIJST.onderwerpen.map((o) =>
    o.id === 'ow-h3' ? { ...o, naam: 'Arbeid' } : o,
  );
  await withMock(page, (m, [rel, d]) => m.externalWrite(rel as string, d as never), [
    LIJST,
    { ...HAVO_LIJST, onderwerpen },
  ] as const);
  await expect(rij(page, 'Arbeid')).toBeVisible();
});

test('a wide exam scrolls sideways, the names stay', async ({ page }) => {
  const files = await resultatenSeed(page);
  const onderwerpen = Array.from({ length: 14 }, (_, i) => ({
    id: `ow-x${i}`,
    onder: 'dom-p',
    naam: `Practische vaardigheid ${i + 1}`,
  }));
  const toets = files[bestand(RESULTATEN)] as { questions: object[] };
  await seedFiles(page, {
    ...files,
    [LIJST]: { ...HAVO_LIJST, onderwerpen },
    [bestand(RESULTATEN)]: {
      ...toets,
      questions: toets.questions.map((q, i) => ({ ...q, onderwerpen: [`ow-x${i % 14}`] })),
    },
  });
  await openResultaten(page);
  const vak = pane(page).locator('.xo-ow-scroll');
  const naam = vak.locator('.ov-name-td').first();
  await naam.scrollIntoViewIfNeeded();
  const voor = (await naam.boundingBox())!.x;
  await vak.evaluate((el) => (el.scrollLeft = 400));
  expect(await vak.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  expect(Math.abs((await naam.boundingBox())!.x - voor)).toBeLessThan(1);
});

test('without onderwerpen the tab says where to choose them', async ({ page }) => {
  await seedFiles(page, await resultatenSeed(page, undefined, {}));
  await openResultaten(page);
  await expect(pane(page)).toContainText('hebben nog geen onderwerpen');
});

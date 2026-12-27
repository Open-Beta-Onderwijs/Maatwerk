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
import { readMockJson, seedFiles, withMock, YEAR } from './helpers';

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

  // The choice of the sectie too (review M5.9 m2).
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  school.secties.nat = { ...school.secties.nat, onderwerpTelling: 'verdeeld' };
  await withMock(page, (m, s) => m.externalWrite('school.json', s as never), school);
  await expect(pane(page).locator('.ov-meanline')).toHaveText('Verdeelde punten · 7 leerlingen');
});

// Review M5.9 m3.
test('new scores of a colleague: the table stays where it was scrolled to', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await seedFiles(page, await resultatenSeed(page));
  await openResultaten(page);
  const body = page.locator('.modal-exam-overview .dlg-body');
  const vak = pane(page).locator('.xo-ow-scroll');
  await vak.waitFor();
  await body.evaluate((el) => (el.scrollTop = 300));
  await vak.evaluate((el) => (el.scrollLeft = 40));
  await vak.evaluate((el) => (el.dataset.oud = 'ja'));
  const stand = async () => [
    await body.evaluate((el) => el.scrollTop),
    await vak.evaluate((el) => el.scrollLeft),
  ];
  expect(await stand()).toEqual([300, 40]);
  // The placeholders of a tab are never on screen during the refresh.
  await page.evaluate(() => {
    const w = window as unknown as { __leeg: boolean };
    w.__leeg = false;
    new MutationObserver(() => {
      if (document.querySelector('#tab-onderwerpen:not(.hidden) .skel-region')) w.__leeg = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const rel = `${YEAR}/scores/nat/900001.json`;
  const rec = await readMockJson<{ scores: Record<string, Record<string, number>> }>(page, rel);
  rec.scores[RESULTATEN]!.q1 = 0;
  await withMock(page, (m, [r, d]) => m.externalWrite(r as string, d as never), [
    rel,
    rec,
  ] as const);
  await expect(pane(page).locator('.xo-ow-scroll:not([data-oud])')).toBeVisible();
  expect(await stand()).toEqual([300, 40]);
  expect(await page.evaluate(() => (window as unknown as { __leeg: boolean }).__leeg)).toBe(false);
});

test('many long onderwerpen: slanted headings in equal columns, and the names stay', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  const files = await resultatenSeed(page);
  const onderwerpen = Array.from({ length: 15 }, (_, i) => ({
    id: `ow-x${i}`,
    onder: 'dom-p',
    naam:
      i % 2 ? `Vaardigheid ${i + 1}` : `Een heel lange practische vaardigheid met nummer ${i + 1}`,
  }));
  const toets = files[bestand(RESULTATEN)] as { questions: object[] };
  await seedFiles(page, {
    ...files,
    [LIJST]: { ...HAVO_LIJST, onderwerpen },
    [bestand(RESULTATEN)]: {
      ...toets,
      questions: toets.questions.map((q, i) => ({ ...q, onderwerpen: [`ow-x${i % 15}`] })),
    },
  });
  await openResultaten(page);
  const vak = pane(page).locator('.xo-ow-scroll');
  const koppen = vak.locator('th.xo-ow-kop');
  await expect(koppen).not.toHaveCount(0);
  const breedtes = await koppen.evaluateAll((l) => l.map((k) => k.getBoundingClientRect().width));
  expect(breedtes.length).toBeGreaterThan(10);
  expect(Math.max(...breedtes) - Math.min(...breedtes)).toBeLessThan(1);
  // The code is whole, a long name is cut off and stands in the tooltip.
  const lang = koppen.filter({ hasText: 'Een heel lange' }).first();
  await expect(lang).toHaveAttribute('title', /^X1 Een heel lange .* nummer \d+$/);
  const past = (sel: string) =>
    lang.locator(sel).evaluate((e) => e.scrollWidth <= e.clientWidth || !e.clientWidth);
  expect(await past('.slant__name')).toBe(false);
  await expect(lang.locator('.slant > span > span').first()).toHaveText('X1');
  // No label runs out of the head, and the last one can be scrolled into view.
  const kop = (await vak.locator('thead').boundingBox())!;
  for (const label of await vak.locator('.slant > span').all())
    expect((await label.boundingBox())!.y).toBeGreaterThanOrEqual(kop.y - 1);
  await vak.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  const rand = (await vak.boundingBox())!;
  const laatste = (await koppen.last().locator('.slant > span').boundingBox())!;
  expect(laatste.x + laatste.width).toBeLessThanOrEqual(rand.x + rand.width + 1);
  await vak.evaluate((el) => (el.scrollLeft = 0));
  const naam = vak.locator('.ov-name-td').first();
  await naam.scrollIntoViewIfNeeded();
  const voor = (await naam.boundingBox())!.x;
  await vak.evaluate((el) => (el.scrollLeft = 150));
  expect(await vak.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  expect(Math.abs((await naam.boundingBox())!.x - voor)).toBeLessThan(1);
});

test('without onderwerpen the tab says where to choose them', async ({ page }) => {
  await seedFiles(page, await resultatenSeed(page, undefined, {}));
  await openResultaten(page);
  await expect(pane(page)).toContainText('hebben nog geen onderwerpen');
});

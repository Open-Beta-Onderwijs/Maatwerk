// SPDX-License-Identifier: AGPL-3.0-or-later

// The tab Onderwerpen of the leerlingprofiel (step M5.10): what counts and the numbers are tested in
// Vitest; here the tab with its lists over two school years, and a colleague's changes.

import { expect, test, type Page } from '@playwright/test';
import { bouwSeed, MILAN, NOOR, vmboSeed } from './bouw-seed';
import { HAVO_LIJST, openProfiel, profielSeed, SEM } from './onderwerpen-seed';
import { readMockJson, seedFiles, withMock, YEAR } from './helpers';

const LIJST = 'eindtermen/1023_havo.json';
const host = (page: Page) => page.locator('.pf-ow-host');
const knop = (page: Page, name: string) =>
  host(page).locator('xpath=..').getByRole('button', { name });
const onderbouw = (page: Page) => knop(page, 'Onderbouw');
const rij = (page: Page, naam: string) =>
  host(page)
    .getByRole('listitem')
    .filter({ has: page.getByText(naam, { exact: true }) });
const extern = (page: Page, rel: string, data: unknown) =>
  withMock(page, (m, [r, d]) => m.externalWrite(r as string, d as never), [rel, data] as const);
const lezingen = (page: Page) =>
  withMock(page, (m) => m.calls.filter(([naam]) => naam === 'eindtermenLijst').length);

test('this year and the onderbouw: only the best attempts, each with its own lists', async ({
  page,
}) => {
  await seedFiles(page, await profielSeed(page));
  await openProfiel(page, 'cijferverloop');
  await page.locator('.pf-bars').waitFor();
  // Not when the profile opens; once for both choices.
  expect(await lezingen(page)).toBe(0);
  await page.locator('.dlg [data-tab="onderwerpen"]').click();
  await expect(host(page).locator('.xo-ow__uitleg')).toHaveText(
    'Verdeelde punten · 2 toetsen · beste poging, zonder diagnostische toetsen',
  );
  const gelezen = await lezingen(page);
  await expect(host(page).getByRole('heading')).toHaveText([
    'C1 Kracht en beweging',
    'C3 Gravitatie',
  ]);
  await expect(rij(page, 'Eenparige beweging')).toHaveText('Eenparige beweging56%5 / 9 p4 vragen');
  await expect(host(page).locator('.xo-ow__rest')).toHaveText(
    /^1 toets heeft geen onderwerpen en telt hier niet mee: HV301-H Toets H1 .*HERKANSING\.$/,
  );

  // With the keyboard; the focus stays on the switch.
  await page.getByRole('button', { name: YEAR }).last().focus();
  await page.keyboard.press('Tab');
  await expect(onderbouw(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(onderbouw(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(onderbouw(page)).toBeFocused();
  await expect(host(page).locator('.xo-ow__uitleg')).toHaveText(
    'Verdeelde punten · 4 toetsen uit 2 schooljaren · beste poging, zonder diagnostische toetsen',
  );
  await expect(rij(page, 'Eenparige beweging')).toHaveText(
    'Eenparige beweging59%6,5 / 11 p5 vragen',
  );
  // The archived one and the new one with its name (M5 decision 158).
  await expect(rij(page, 'Luchtwrijving')).toHaveText('Luchtwrijving50%2,5 / 5 p2 vragen');
  expect(await lezingen(page)).toBe(gelezen);
});

test('Onderbouw, Bovenbouw and SE of a student with toetsen in all three', async ({ page }) => {
  await seedFiles(page, await bouwSeed(page));
  await openProfiel(page, 'onderwerpen', [NOOR, '5v nat']);
  const uitleg = host(page).locator('.xo-ow__uitleg');
  await expect(uitleg).toContainText('2 toetsen · beste poging');
  await onderbouw(page).click();
  await expect(uitleg).toContainText('2 toetsen uit 1 schooljaar · beste poging');
  // The name of the vwo list, which no toets of the onderbouw uses (M5 decision 164).
  await expect(rij(page, 'Newton 1, 2 en 3')).toHaveText('Newton 1, 2 en 348%3,8 / 8 p3 vragen');
  await expect(rij(page, 'Meetverslag schrijven')).toBeVisible();
  await knop(page, 'Bovenbouw').click();
  await expect(uitleg).toContainText('5 toetsen uit 3 schooljaren · beste poging');
  await expect(rij(page, 'Newton 1, 2 en 3')).toHaveText('Newton 1, 2 en 362%9 / 14,5 p4 vragen');
  await expect(rij(page, 'Meetverslag schrijven')).toHaveCount(0);
  // By code, although C2 is only in the havo list (M5 decision 172).
  await expect(host(page).getByRole('heading')).toHaveText([/^C1 /, /^C2 /, /^C3 /]);
  await knop(page, 'SE').click();
  await expect(uitleg).toContainText('3 SE-toetsen uit 3 schooljaren · beste poging');
  await expect(rij(page, 'Newton 1, 2 en 3')).toHaveText('Newton 1, 2 en 367%3 / 4,5 p2 vragen');
});

test('vmbo: klas 3 is bovenbouw, in both tabs (M5 decision 173)', async ({ page }) => {
  await seedFiles(page, await vmboSeed(page));
  await openProfiel(page, 'cijferverloop', [MILAN, '4t nat']);
  const kaart = page.locator('.pf-card').filter({ has: page.locator('.pf-bars-host') });
  const jaren = kaart.locator('.pf-bars__year');
  await expect(kaart.getByRole('button', { name: 'Bovenbouw' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(jaren).toHaveText(['2024-2025 · jaarlaag 3', `${YEAR} · jaarlaag 4`]);
  await kaart.getByRole('button', { name: 'Onderbouw' }).click();
  await expect(jaren).toHaveText(['2023-2024 · jaarlaag 2']);

  await page.locator('.dlg [data-tab="onderwerpen"]').click();
  const uitleg = host(page).locator('.xo-ow__uitleg');
  await onderbouw(page).click();
  await expect(uitleg).toContainText('1 toets uit 1 schooljaar');
  await expect(rij(page, 'Serie en parallel')).toHaveText('Serie en parallel57%4 / 7 p2 vragen');
  await knop(page, 'Bovenbouw').click();
  await expect(uitleg).toContainText('3 toetsen uit 2 schooljaren');
  await expect(host(page).getByRole('heading')).toHaveText([/^K5 /, /^K9 /, /^K10 /]);
  await expect(rij(page, 'Serie en parallel')).toHaveText('Serie en parallel81%6,5 / 8 p2 vragen');
});

test('Ten opzichte van het toetsgemiddelde: SE has those of all years, with their year', async ({
  page,
}) => {
  await seedFiles(page, await bouwSeed(page));
  await openProfiel(page, 'cijferverloop', [NOOR, '5v nat']);
  const kaart = page.locator('.pf-card', { hasText: 'Ten opzichte van het toetsgemiddelde' });
  const rijen = kaart.locator('.pf-tests-host .pf-dumb__row:not(.pf-dumb__axis-row)');
  const delen = async (deel: string) => rijen.locator(deel).allTextContents();
  const knoppen = kaart.getByRole('button');
  await expect(knoppen).toHaveText(['2022-2023', '2023-2024', '2024-2025', YEAR, 'SE']);
  // The rows of each year, to compare: the same grade, average and difference.
  const perJaar: Record<string, string> = {};
  for (const jaar of ['2023-2024', '2024-2025', YEAR]) {
    await kaart.getByRole('button', { name: jaar }).click();
    await expect(kaart.locator('.pf-tests-host')).toContainText(
      { '2023-2024': 'Mechanica', '2024-2025': 'Valproef' }[jaar] ?? 'Gravitatie',
    );
    const teksten = await delen('.pf-dumb__text');
    (await delen('.test-badge')).forEach((code, i) => (perJaar[`${jaar} ${code}`] = teksten[i]!));
    await expect(rijen.locator('.pf-dumb__year')).toHaveCount(0);
  }
  await kaart.getByRole('button', { name: 'SE' }).click();
  await expect(rijen.locator('.pf-dumb__title')).toHaveText([
    'SE Mechanica',
    'SE Energie',
    'SE Energie — HERKANSING',
    'PO Valproef',
    'SE Gravitatie',
  ]);
  await expect(rijen.locator('.pf-dumb__year')).toHaveText([
    '2023-2024 · jaarlaag 4',
    '2024-2025 · jaarlaag 5',
    '2024-2025 · jaarlaag 5',
    '2024-2025 · jaarlaag 5',
    `${YEAR} · jaarlaag 5`,
  ]);
  const jaren = (await delen('.pf-dumb__year')).map((j) => j.slice(0, 9));
  const codes = await delen('.test-badge');
  const teksten = await delen('.pf-dumb__text');
  expect(teksten).toEqual(codes.map((code, i) => perJaar[`${jaren[i]} ${code}`]));
  expect(teksten.every((t) => /^\d,\d vs \d,\d/.test(t))).toBe(true);
});

test('changes of a colleague come in: a name, the choice of the sectie', async ({ page }) => {
  await seedFiles(page, await profielSeed(page));
  await openProfiel(page);
  await onderbouw(page).click();
  await expect(rij(page, 'Arbeid en energie')).toBeVisible();
  const onderwerpen = HAVO_LIJST.onderwerpen.map((o) =>
    o.id === 'ow-h3' ? { ...o, naam: 'Arbeid' } : o,
  );
  await extern(page, LIJST, { ...HAVO_LIJST, onderwerpen });
  await expect(rij(page, 'Arbeid')).toBeVisible();
  await expect(rij(page, 'Arbeid')).toContainText('1,3 / 1,7 p');
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  school.secties.nat = { ...school.secties.nat, onderwerpTelling: 'vol' };
  await extern(page, 'school.json', school);
  await expect(rij(page, 'Arbeid')).toContainText('4 / 5 p');
  await expect(host(page).locator('.xo-ow__uitleg')).toHaveText(/^Volle punten · 4 toetsen/);
  await expect(onderbouw(page)).toHaveAttribute('aria-pressed', 'true');
});

test('new scores: the choice and the place stay, without placeholders', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 560 });
  await seedFiles(page, await profielSeed(page));
  await openProfiel(page);
  await onderbouw(page).click();
  await expect(rij(page, 'Meetverslag schrijven')).toBeVisible();
  const body = page.locator('.modal-profile .dlg-body');
  await body.evaluate((el) => (el.scrollTop = 150));
  expect(await body.evaluate((el) => el.scrollTop)).toBe(150);
  await page.evaluate(() => {
    const w = window as unknown as { __leeg: boolean };
    w.__leeg = false;
    document.querySelector<HTMLElement>('.pf-ow-host')!.dataset.oud = 'ja';
    new MutationObserver(() => {
      const pane = document.querySelector('#tab-onderwerpen:not(.hidden)');
      if (pane && !pane.querySelector('.xo-ow')) w.__leeg = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const rel = `${YEAR}/scores/nat/${SEM}.json`;
  const rec = await readMockJson<{ scores: Record<string, Record<string, number>> }>(page, rel);
  rec.scores[`nat-toets-h2-${YEAR}`]!.q1 = 0;
  await extern(page, rel, rec);
  await expect(page.locator('.pf-ow-host:not([data-oud])')).toBeVisible();
  await expect(rij(page, 'Eenparige beweging')).toContainText('2,5 / 11 p');
  await expect(onderbouw(page)).toHaveAttribute('aria-pressed', 'true');
  expect(await body.evaluate((el) => el.scrollTop)).toBe(150);
  expect(await page.evaluate(() => (window as unknown as { __leeg: boolean }).__leeg)).toBe(false);
});

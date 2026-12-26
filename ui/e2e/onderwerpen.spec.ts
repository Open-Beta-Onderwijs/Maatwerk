// SPDX-License-Identifier: AGPL-3.0-or-later

// Onderwerpen on the questions of a toets (step M5.8; M5 decisions 38, 45, 46, 70, 107, 117, 139):
// the column, the picker for one and for several questions, and what a save writes of it.

import { expect, test, type Page } from '@playwright/test';
import type { Exam } from '../src/domain/types';
import { itemVan } from './eindtermen-seed';
import { EXAMS } from './grid-driver';
import {
  examMenuItem,
  examMenuPick,
  login,
  openStackOf,
  readMockJson,
  toetsTab,
  typePunten,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';
import {
  bestand,
  HAVO_LIJST,
  openVragen,
  seedOnderwerpen,
  seedWiskunde,
  TOETS,
  WI,
} from './onderwerpen-seed';

const kiezer = (page: Page) => page.getByRole('dialog', { name: /^Onderwerp kiezen/ });
const groep = (page: Page, name: string) => kiezer(page).getByRole('group', { name, exact: true });
const plus = (page: Page, vraag: string) =>
  page.getByRole('button', { name: `+ Onderwerp bij vraag ${vraag}`, exact: true });
const chips = (page: Page, vraag: string) =>
  page.getByRole('list', { name: `Onderwerpen van vraag ${vraag}`, exact: true });
const vak = (page: Page, name: string | RegExp) =>
  kiezer(page).getByRole('checkbox', { name }).first();
const bytes = (page: Page, id = TOETS) => withMock(page, (m, f) => m.peek(f), bestand(id));
const vragen = async (page: Page, id = TOETS) =>
  Object.fromEntries(
    (await readMockJson<Exam>(page, bestand(id))).questions.map((q) => [q.id, q.onderwerpen]),
  );
async function save(page: Page): Promise<void> {
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
}
async function weer(page: Page, id = TOETS): Promise<void> {
  await examMenuItem(page, id, 'Toets bewerken');
  await toetsTab(page, 'vragen');
}

test('by keyboard: the leerlijn first, search, a tick links both lists, Escape goes back', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedOnderwerpen(page);
  await openVragen(page);
  await plus(page, 'I1').press('Enter');
  const zoek = kiezer(page).getByRole('textbox', { name: 'Zoek onderwerp' });
  await expect(zoek).toBeFocused();
  await expect(kiezer(page)).toHaveAccessibleName('Onderwerp kiezen voor vraag I1');
  const eerst = kiezer(page).getByRole('group').first();
  await expect(eerst).toHaveAccessibleName('In de leerlijn: klas 3 · periode 2');
  await expect(eerst.locator('label')).toHaveText([
    'C1 Eenparige beweginghavo en vwo',
    'C1 Wetten van Newtonhavo en vwo',
    'C3 Cirkelbaan van een satellietvwo',
  ]);
  // Not what is in the archive.
  await expect(kiezer(page).getByText('Luchtwrijving')).toHaveCount(0);

  await zoek.pressSequentially('energie arb');
  await expect(kiezer(page).getByRole('checkbox')).toHaveCount(1);
  await expect(kiezer(page).getByRole('status')).toHaveText('1 gevonden');
  await zoek.fill('xyz');
  await expect(kiezer(page).getByRole('status')).toHaveText('Niets gevonden voor "xyz".');
  await zoek.fill('');
  await zoek.press('ArrowDown');
  await page.keyboard.press('Space');
  // The same one under its subdomein follows.
  await expect(groep(page, 'C1 Kracht en beweging').getByLabel(/^Eenparige/)).toBeChecked();
  await expect(chips(page, 'I1').getByRole('listitem')).toHaveText(['C1 Eenparige beweging✕']);
  // Tab stays in the picker; Escape closes only the picker.
  await page.keyboard.press('Shift+Tab');
  await expect(zoek).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await kiezer(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(kiezer(page)).toBeHidden();
  await expect(plus(page, 'I1')).toBeFocused();
  await expect(page.locator('#f-esave')).toBeVisible();

  await save(page);
  expect(await vragen(page)).toEqual({ q1: ['ow-h1', 'ow-v1'], q2: undefined, q3: undefined });
  expect(errors).toEqual([]);
});

test('✕ takes away both of a pair; the last one takes the field with it, and nothing else', async ({
  page,
}) => {
  const zonder = await seedOnderwerpen(page);
  await seedOnderwerpen(page, { onderwerpen: { q1: ['ow-h2', 'ow-v2', 'dom-p'] } });
  await openVragen(page);
  await expect(chips(page, 'I1').getByRole('listitem')).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Wetten van Newton loskoppelen van vraag I1', exact: true })
    .click();
  // The focus goes to the one that is left, then to the button.
  const rest = page.getByRole('button', {
    name: 'Practicum loskoppelen van vraag I1',
    exact: true,
  });
  await expect(rest).toBeFocused();
  await rest.press('Enter');
  await expect(plus(page, 'I1')).toBeFocused();
  await expect(plus(page, 'I1')).toHaveText('+ Onderwerp');
  await save(page);
  const nu = await readMockJson<Exam>(page, bestand());
  expect(nu.questions).toEqual(zonder.questions);
  expect(nu.questions.some((q) => 'onderwerpen' in q)).toBe(false);
});

test('several questions at once: in between ticks for all, and off for all', async ({ page }) => {
  await seedOnderwerpen(page, { onderwerpen: { q1: ['ow-weg', 'ow-h3'] } });
  await openVragen(page);
  await page.getByRole('checkbox', { name: 'Alle vragen kiezen' }).check();
  await page.getByRole('button', { name: 'Onderwerp…' }).click();
  await expect(kiezer(page)).toHaveAccessibleName('Onderwerp kiezen voor 3 vragen');
  const arbeid = vak(page, /^Arbeid en energie/);
  await expect(arbeid).toBeChecked({ indeterminate: true });
  await arbeid.click();
  await expect(arbeid).toBeChecked({ indeterminate: false });
  for (const v of ['I1', 'II2', 'III3']) await expect(chips(page, v)).toContainText('Arbeid');
  await vak(page, /^Heel subdomein C1/).check();
  await arbeid.uncheck();
  // The bar stays for a next change.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Onderwerp…' })).toBeFocused();
  await save(page);
  const c1 = [itemVan('C1'), itemVan('C1', 'natuurkunde-vwo')];
  expect(await vragen(page)).toEqual({ q1: ['ow-weg', ...c1], q2: c1, q3: c1 });
});

test('what is unknown or archived stays, also with another change; without one nothing is written', async ({
  page,
}) => {
  const stored = { q1: ['ow-weg', 'ow-h6', 'ow-v1'], q2: [] as string[] };
  await seedOnderwerpen(page, { onderwerpen: stored });
  await openVragen(page);
  await expect(chips(page, 'I1').getByRole('listitem')).toHaveText([
    'Onbekend onderwerp✕',
    'C1 Luchtwrijving (verwijderd uit de lijst)✕',
    'C1 Eenparige beweging✕',
  ]);
  const before = await bytes(page);
  await plus(page, 'I1').click();
  await expect(vak(page, /Eenparige/)).toBeChecked();
  await page.keyboard.press('Escape');
  await save(page);
  expect(await bytes(page)).toBe(before);

  await weer(page);
  await typePunten(page, 1, 3);
  await save(page);
  expect(await vragen(page)).toEqual({ ...stored, q3: undefined });
});

test('the first link of the school asks about Maatwerk 1.5; Annuleren writes nothing', async ({
  page,
}) => {
  await seedOnderwerpen(page, { files: {}, versie: '1.3.0' });
  await openVragen(page);
  await plus(page, 'I1').click();
  await vak(page, /^C1 Kracht en beweging/).check();
  await page.keyboard.press('Escape');
  const before = await bytes(page);
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(ask).toContainText('Deze toets heeft onderwerpen.');
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  expect(await bytes(page)).toBe(before);
  await page.locator('#f-esave').click();
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  expect((await vragen(page)).q1).toHaveLength(2);
});

test('a colleague renames an onderwerp, and links one in the same toets', async ({ page }) => {
  await seedOnderwerpen(page, { onderwerpen: { q1: ['ow-h3'] } });
  await openVragen(page);
  await expect(chips(page, 'I1')).toContainText('Arbeid en energie');
  const write = (file: string, data: unknown) =>
    withMock(page, (m, [f, d]) => m.externalWrite(f as string, d as never), [file, data] as const);
  await write('eindtermen/1023_havo.json', {
    ...HAVO_LIJST,
    onderwerpen: HAVO_LIJST.onderwerpen.map((o) =>
      o.id === 'ow-h3' ? { ...o, naam: 'Arbeid' } : o,
    ),
  });
  await expect(chips(page, 'I1').getByRole('listitem')).toHaveText(['C2 Arbeid✕']);

  const exam = await readMockJson<Exam>(page, bestand());
  exam.questions[1]!.onderwerpen = ['ow-h4', 'ow-nieuw'];
  await write(bestand(), exam);
  const notice = page.locator('.dlg', { hasText: 'Het venster wordt opnieuw geladen.' }).last();
  await notice.getByRole('button', { name: 'OK' }).click();
  await toetsTab(page, 'vragen');
  await expect(chips(page, 'II2')).toContainText('Remweg');
  await typePunten(page, 2, 1);
  await save(page);
  expect(await vragen(page)).toEqual({ q1: ['ow-h3'], q2: ['ow-h4', 'ow-nieuw'], q3: undefined });
});

test('periode: another one, none, and one where nothing is planned', async ({ page }) => {
  await seedOnderwerpen(page, { toets: { schoolsoort: ['Havo'] } });
  await openVragen(page);
  const kies = async (periode: string) => {
    await toetsTab(page, 'gegevens');
    await page.locator(`.per-btn[data-per="${periode}"]`).click();
    await toetsTab(page, 'vragen');
    await plus(page, 'I1').click();
    return kiezer(page).getByRole('group').first();
  };
  const vier = await kies('4');
  await expect(vier).toHaveAccessibleName('In de leerlijn: klas 3 · periode 4');
  // A whole subdomein with all that is in it; one list has no "havo".
  await expect(vier.locator('label')).toHaveText([
    'Heel subdomein C2 Energieomzettingen',
    'C2 Arbeid en energie',
    'C2 Remweg en stopafstand',
  ]);
  await page.keyboard.press('Escape');
  // A second click takes the periode away.
  const geen = await kies('4');
  await expect(geen).toHaveAccessibleName('In de leerlijn: klas 3');
  await expect(geen.locator('label')).toHaveCount(7);
});

test('without lists: whole subdomeinen, and who can make a list', async ({ page }) => {
  await seedOnderwerpen(page, { files: {} });
  await openVragen(page);
  await plus(page, 'I1').click();
  await expect(kiezer(page)).toContainText(
    'Er zijn nog geen onderwerpen voor Natuurkunde havo en vwo. Je kunt nu alleen een heel subdomein kiezen. ' +
      'De voorzitter of secretaris van de sectie, of de beheerder, vult ze in bij Instellingen › Eindtermen.',
  );
  await expect(kiezer(page).getByRole('group')).toHaveCount(1);
});

test('a combined toets: per vak, with what each one misses', async ({ page }) => {
  await seedWiskunde(page);
  await openVragen(page, WI.id, WI.login);
  await plus(page, 'I1').click();
  await expect(kiezer(page).locator('.ow-kiezer__vak')).toHaveText(['Wiskunde A', 'Wiskunde C']);
  await expect(kiezer(page)).toContainText('Er is nog geen leerlijn voor Wiskunde A vwo.');
  await expect(kiezer(page)).toContainText('Er zijn nog geen onderwerpen voor Wiskunde C vwo.');
  await vak(page, 'Boomdiagram').check();
  await kiezer(page).getByRole('textbox').fill('boom');
  await expect(kiezer(page).locator('.ow-kiezer__vak:visible')).toHaveText(['Wiskunde A']);
  await page.keyboard.press('Escape');
  await save(page);
  expect(await vragen(page, WI.id)).toEqual({ q1: ['ow-a1'] });
});

test('a list that does not open costs its choices, not the links', async ({ page }) => {
  await seedOnderwerpen(page, { onderwerpen: { q1: ['ow-h1', 'ow-v3'] } });
  await page.addInitScript(() => {
    const wacht = setInterval(() => {
      const m = (window as unknown as { __maatwerkMock?: { eindtermenLijst: unknown } })
        .__maatwerkMock;
      if (!m) return;
      clearInterval(wacht);
      const real = (m.eindtermenLijst as (v: unknown) => Promise<unknown>).bind(m);
      m.eindtermenLijst = (v: { schoolsoort: string }) =>
        v.schoolsoort === 'Vwo'
          ? Promise.reject(Object.assign(new Error('x'), { code: 'corrupt_json' }))
          : real(v);
    }, 1);
  });
  await openVragen(page);
  // Not called unknown: it may well be in that list.
  await expect(chips(page, 'I1')).toContainText('Onderwerp (lijst niet geopend)');
  await plus(page, 'I1').click();
  await expect(kiezer(page)).toContainText('De lijst van Natuurkunde vwo kan niet worden geopend.');
  await vak(page, /Wetten van Newton/).check();
  await page.keyboard.press('Escape');
  await save(page);
  expect((await vragen(page)).q1).toEqual(['ow-h1', 'ow-v3', 'ow-h2']);
});

test('960 px: the table does not scroll sideways and the picker fits', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 });
  await seedOnderwerpen(page, { onderwerpen: { q1: ['ow-h1', 'ow-v1', itemVan('C2'), 'ow-weg'] } });
  await openVragen(page);
  await expect(chips(page, 'I1').getByRole('listitem')).toHaveCount(3);
  const breed = await page
    .locator('.questions-scroll')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(breed).toBe(0);
  await plus(page, 'III3').click();
  await expect(kiezer(page).getByRole('group').first()).toBeVisible();
  const box = (await kiezer(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(960);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
  // Closing the window takes the picker along: the keyboard works again behind it.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
});

test('after scores: only onderwerpen never asks, and changes nothing else', async ({ page }) => {
  const id = EXAMS.h2;
  const was = await seedOnderwerpen(page, { id });
  await openVragen(page, id);
  await page.locator('.q-ow__plus').first().click();
  await vak(page, /Eenparige/).check();
  await page.keyboard.press('Escape');
  await save(page);
  const nu = await readMockJson<Exam>(page, bestand(id));
  expect(nu.questions[0]!.onderwerpen).toEqual(['ow-h1', 'ow-v1']);
  delete nu.questions[0]!.onderwerpen;
  expect({ ...nu, _meta: null }).toEqual({ ...was, _meta: null });
});

test('a new poging with the questions of the original has their onderwerpen; its own changes stay its own', async ({
  page,
}) => {
  const stored = { q1: ['ow-h1', 'ow-v1'], q2: ['ow-weg'] };
  await seedOnderwerpen(page, { onderwerpen: stored });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, TOETS, 'Inhaal / herkansing toevoegen');
  await page.getByRole('checkbox', { name: 'Vragen van het origineel overnemen' }).check();
  await page.locator('#f-resit-next').click();
  await expect(chips(page, 'I1')).toContainText('Eenparige beweging');
  // The poging can have others; the original keeps its own.
  await plus(page, 'III3').click();
  await vak(page, /Wetten van Newton/).check();
  await page.keyboard.press('Escape');
  const before = await bytes(page);
  await save(page);
  const all = await withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
  const poging = all.find((e) => e.parent_id === TOETS)!;
  expect(poging.questions.map((q) => q.onderwerpen)).toEqual([
    stored.q1,
    stored.q2,
    ['ow-h2', 'ow-v2'],
  ]);
  expect(await bytes(page)).toBe(before);
});

test('a family: a link on the original after scores leaves its pogingen as they are', async ({
  page,
}) => {
  const id = `nat-toets-h1-krachten-nergie-${YEAR}`;
  await seedOnderwerpen(page, { id });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await openStackOf(page, id);
  await examMenuPick(
    page,
    `[data-action="exam-menu"][data-id="${id}"][data-kind="attempt"]`,
    'Toets bewerken',
  );
  await toetsTab(page, 'vragen');
  const lees = async () =>
    (
      await withMock(
        page,
        async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
        YEAR,
      )
    ).filter((e) => e.parent_id === id);
  const pogingen = await lees();
  expect(pogingen.length).toBeGreaterThan(0);
  await plus(page, 'I1').click();
  await vak(page, /Wetten van Newton/).check();
  await page.keyboard.press('Escape');
  await save(page);
  expect((await vragen(page, id)).q1).toEqual(['ow-h2', 'ow-v2']);
  expect((await lees()).map((e) => e.questions)).toEqual(pogingen.map((e) => e.questions));
});

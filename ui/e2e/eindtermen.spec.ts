// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Eindtermen (step M5.5): what each role sees, editing, own domeinen, loading and
// copying, the badges, removing, and the question before the save that raises `minAppVersion` (M5
// decision 107). The catalogue is the shipped one: natuurkunde and wiskunde B.

import { expect, test, type Locator, type Page } from '@playwright/test';
import type { EindtermenLijst } from '../src/domain/eindtermen';
import { gebruikSeed, openEindtermen, openGebruik } from './eindtermen-seed';
import {
  PIN,
  TEACHER,
  chooseVak,
  enterPin,
  login,
  openSettings,
  readMockJson,
  seedFiles,
  settingsItem,
  watchErrors,
  withMock,
  withRoles,
  YEAR,
} from './helpers';

const HAVO = 'eindtermen/1023_havo.json';
/** Natuurkunde havo: C1 Kracht en beweging, C2; vwo: C1 of the same name. */
const C1 = '23cfbac2-8669-469c-a0b1-143d82e0f022';
const C2 = '53735109-a806-469a-899b-1d001412ae11';
const VWO_C2 = 'c7aad3df-dc48-45ea-bdb5-99538400663c';
/** A suggestion for C1 and one for C2. */
const BEWEGING = 'natuurkunde-havo-023';

type Json = Record<string, unknown>;
const lijst = (more: Partial<EindtermenLijst> = {}): EindtermenLijst => ({
  id: '1023_havo',
  vak: '1023',
  schoolsoorten: ['Havo'],
  domeinen: [],
  onderwerpen: [],
  _meta: { rev: 1, updatedAt: '2026-10-01T08:00:00.000Z', updatedBy: TEACHER } as never,
  ...more,
});
const GEVULD = lijst({
  onderwerpen: [
    { id: 'ow-1', onder: C1, naam: 'Vrije val' },
    { id: 'ow-2', onder: C1, naam: 'Krachten tekenen' },
    { id: 'ow-3', onder: C2, naam: 'Remweg' },
  ],
  domeinen: [
    { id: 'dom-1', naam: 'Practicum' },
    { id: 'dom-2', naam: 'Rekenen', subdomeinen: [{ id: 'sub-1', naam: 'Machten' }] },
  ],
});

/** `versie`: the lowest version that opens the folder; with 1.5 nothing is asked before a save. */
async function seed(page: Page, files: Json = {}, versie = '1.5.0'): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<Json>(page, 'school.json');
  await seedFiles(page, {
    ...files,
    // Last: after a school.json that is read-only the mock takes no more files.
    'school.json': {
      ...withRoles(school, { nat: { voorzitter: TEACHER, gast: true } }),
      minAppVersion: versie,
    },
  });
}

/** Logs in as the voorzitter of natuurkunde and opens the page. */
async function voorzitter(page: Page): Promise<Locator> {
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-voorzitter[data-voorzitter-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, 'eindtermen');
  return paneel(page);
}
const paneel = (page: Page): Locator =>
  page.locator('.settings-menu__pane[data-item="eindtermen"]');
const domein = (page: Page, code: string): Locator =>
  paneel(page).getByRole('region', { name: `Domein ${code}`, exact: true });
const plek = (page: Page, id: string): Locator => paneel(page).locator(`[data-plek="${id}"]`);
const chip = (page: Page, naam: string): Locator =>
  paneel(page)
    .locator('.et-chip')
    .filter({ has: page.getByRole('button', { name: naam, exact: true }) });
const namen = (at: Locator) => at.locator('.et-chip button.et-chip__naam').allTextContents();
const stored = (page: Page, rel = HAVO) => readMockJson<EindtermenLijst>(page, rel);
const menu = async (page: Page, naam: string, item: string) => {
  await paneel(page)
    .getByRole('button', { name: `Menu van ${naam}`, exact: true })
    .click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
};
const toast = (page: Page) => page.locator('.toast').last();
const writes = (page: Page) =>
  withMock(
    page,
    (m) =>
      m.calls.filter(
        (c) =>
          c[0] === 'eindtermenWijzig' ||
          (c[0] === 'writeJson' && String(c[1]).startsWith('eindtermen/')),
      ).length,
  );

// ── Who sees what ─────────────────────────────────────────────────────────────────────────────

test('a docent has Instellingen with Eindtermen and the leerlijn only, to read', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page, { [HAVO]: GEVULD });
  await login(page);
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  await expect(page.locator('.settings-menu__item')).toHaveText([
    'Eindtermen',
    'Doorlopende leerlijn', // step M5.6
  ]);
  const p = paneel(page);
  await expect(p.getByText('Alleen lezen')).toBeVisible();
  await expect(p.getByText('Huidig programma · 9 domeinen, 2 eigen domeinen')).toBeVisible();
  await expect(chip(page, 'Vrije val')).toBeVisible();
  for (const name of [
    /Menu van/,
    /Onderwerp toevoegen/,
    /Eigen/,
    /laden/,
    /Kopieer/,
    /Wijzigingen/,
  ])
    await expect(p.getByRole('button', { name })).toHaveCount(name.source === 'Eigen' ? 2 : 0);
  // The use is there to read, without its buttons.
  await chip(page, 'Vrije val').getByRole('button').click();
  const gebruik = p.getByRole('region', { name: 'Gebruik van Vrije val' });
  await expect(gebruik).toContainText('Nog geen toetsvragen');
  await expect(gebruik.getByRole('button')).toHaveText(['✕']);
  expect(errors).toEqual([]);
});

test('the secretaris of a sectie with several vakken changes each of them', async ({ page }) => {
  await page.goto('/');
  const school = await readMockJson<Json>(page, 'school.json');
  const user = await readMockJson<Json>(page, `gebruikers/${TEACHER}.json`);
  await seedFiles(page, {
    [`gebruikers/${TEACHER}.json`]: { ...user, vakken: ['nat', 'wi'] },
    'school.json': {
      ...withRoles(school, { wi: { secretaris: TEACHER } }),
      minAppVersion: '1.5.0',
    },
  });
  await page.goto('/');
  await chooseVak(page, 'wi');
  await page.locator(`.badge-secretaris[data-secretaris-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, 'eindtermen');
  const p = paneel(page);
  await expect(p.getByLabel('Sectie')).toHaveCount(0);
  // Wiskunde A and C are two vakken with a list each.
  const vak = p.getByRole('group', { name: 'Vak' });
  await expect(vak.getByRole('button', { name: 'Wiskunde A', exact: true })).toBeVisible();
  await vak.getByRole('button', { name: 'Wiskunde B', exact: true }).click();
  await p.getByRole('button', { name: '+ Eigen domein' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Naam').first().fill('Vaardigheden');
  await d
    .getByRole('button', { name: /toevoegen|Opslaan|maken/i })
    .last()
    .click();
  await expect(d).toHaveCount(0);
  await expect(domein(page, 'X1')).toContainText('Vaardigheden');
});

test('a gast has no Instellingen', async ({ page }) => {
  await seed(page);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator('.badge-gast[data-gast-id="gast-nat"]').click();
  await expect(page.locator('#topbar')).toBeVisible();
  await expect(page.locator('.nav-btn[data-screen="instellingen"]')).toBeHidden();
});

test('the admin picks a sectie, a vak and a schoolsoort', async ({ page }) => {
  await seed(page);
  await login(page, 'nat', 'admin');
  await openSettings(page, 'eindtermen');
  const p = paneel(page);
  await p.getByLabel('Sectie').selectOption({ label: 'Wiskunde' });
  await expect(p.getByLabel('Sectie')).toBeFocused();
  await p.getByRole('button', { name: 'Wiskunde B' }).click();
  await expect(p.getByRole('button', { name: 'Wiskunde B' })).toBeFocused();
  await expect(p.getByRole('button', { name: 'Wiskunde B' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await expect(domein(page, 'D')).toContainText('Goniometrische functies');
  // A domein without subdomeinen holds the onderwerpen itself.
  await domein(page, 'D').getByRole('button').first().click();
  await expect(domein(page, 'D')).toContainText('Hele domein (geen subdomeinen)');
  // The onderbouw has no programme.
  await p.getByRole('button', { name: 'Wiskunde onderbouw' }).click();
  await expect(p).toContainText('Geen examenprogramma · 0 eigen domeinen, 0 onderwerpen');
  await expect(p.getByRole('button', { name: 'Voorgestelde onderwerpen laden…' })).toHaveCount(0);
});

test('a read-only app shows the lists without the edit buttons', async ({ page }) => {
  await page.goto('/');
  const rel = `gebruikers/${TEACHER}.json`;
  // With a PIN: the first login would write one.
  const user = await readMockJson<Json>(page, rel);

  await seed(page, { [HAVO]: GEVULD, [rel]: { ...user, pinHash: `mock$${PIN}` } }, '99.0.0');
  const p = await voorzitter(page);
  await expect(p.getByText('Alleen lezen')).toBeVisible();
  await expect(chip(page, 'Vrije val')).toBeVisible();
  await expect(p.getByRole('button', { name: '+ Eigen domein' })).toHaveCount(0);
});

test('a list that cannot be read says so, and the other lists still open', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await page.addInitScript(() => {
    const id = setInterval(() => {
      const m = (window as unknown as { __maatwerkMock?: { eindtermenLijst: unknown } })
        .__maatwerkMock;
      if (!m) return;
      clearInterval(id);
      const real = (m.eindtermenLijst as (v: { schoolsoort: string }) => Promise<unknown>).bind(m);
      m.eindtermenLijst = (v: { schoolsoort: string }) =>
        v.schoolsoort === 'Havo'
          ? Promise.reject(Object.assign(new Error('x'), { code: 'corrupt_json' }))
          : real(v);
    }, 1);
  });
  const p = await voorzitter(page);
  await expect(p.getByRole('alert')).toContainText(
    'De eindtermen van Natuurkunde (havo) kunnen niet worden geopend.',
  );
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await expect(domein(page, 'C')).toBeVisible();
});

// ── Onderwerpen ───────────────────────────────────────────────────────────────────────────────

test('onderwerpen: add several, rename, move and put in order', async ({ page }) => {
  const errors = watchErrors(page);
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await plek(page, C1).getByRole('button', { name: 'Onderwerp toevoegen bij C1' }).click();
  const veld = plek(page, C1).getByLabel(/Nieuw onderwerp bij C1/);
  await expect(veld).toBeFocused();
  await veld.fill('Vallen met wrijving');
  await veld.press('Enter');
  await expect(veld).toHaveValue('');
  await expect(veld).toBeFocused();
  await veld.fill('vrije VAL');
  await veld.press('Enter');
  await expect(toast(page)).toContainText('staat hier al');
  await expect(veld).toHaveValue('vrije VAL');
  await veld.press('Escape');
  await expect(plek(page, C1).getByRole('button', { name: /Onderwerp toevoegen/ })).toBeFocused();
  expect(await namen(plek(page, C1))).toEqual([
    'Vrije val',
    'Krachten tekenen',
    'Vallen met wrijving',
  ]);

  await menu(page, 'Vallen met wrijving', 'Naar voren');
  await expect(
    paneel(page).getByRole('button', { name: 'Menu van Vallen met wrijving' }),
  ).toBeFocused();
  expect((await namen(plek(page, C1)))[1]).toBe('Vallen met wrijving');

  await menu(page, 'Krachten tekenen', 'Hernoemen');
  const d = page.getByRole('dialog', { name: 'Onderwerp wijzigen' });
  await expect(d.getByLabel('Naam')).toBeFocused();
  await d.getByLabel('Naam').fill('Krachten samenstellen');
  await d.getByLabel('Naam').press('Enter');
  await expect(d).toHaveCount(0);
  await menu(page, 'Krachten samenstellen', 'Verplaatsen');
  await expect(d.getByLabel('Staat onder')).toBeFocused();
  await expect(d.getByLabel('Bereidt voor op')).toBeHidden();
  await d.getByLabel('Staat onder').selectOption(C2);
  await d.getByRole('button', { name: 'Opslaan' }).click();
  await expect(d).toHaveCount(0);
  expect(await namen(plek(page, C2))).toEqual(['Remweg', 'Krachten samenstellen']);
  expect((await stored(page)).onderwerpen.find((o) => o.id === 'ow-2')).toMatchObject({
    onder: C2,
    naam: 'Krachten samenstellen',
  });
  expect(errors).toEqual([]);
});

test('"Bereidt voor op" is for an onderwerp of an own domein, and shows with its use', async ({
  page,
}) => {
  const own = lijst({
    domeinen: [{ id: 'dom-1', naam: 'Practicum' }],
    onderwerpen: [{ id: 'ow-1', onder: 'dom-1', naam: 'Meten', bereidtVoorOp: [C2, 'later'] }],
  });
  await seed(page, { [HAVO]: own });
  const p = await voorzitter(page);
  await menu(page, 'Meten', 'Bereidt voor op…');
  const d = page.getByRole('dialog', { name: 'Onderwerp wijzigen' });
  await expect(d.getByLabel('Bereidt voor op')).toBeFocused();
  await expect(d.getByLabel('Bereidt voor op')).toHaveValue(C2);
  await d.getByLabel('Bereidt voor op').selectOption(C1);
  await d.getByRole('button', { name: 'Opslaan' }).click();
  await expect(d).toHaveCount(0);
  expect((await stored(page)).onderwerpen[0]!.bereidtVoorOp).toEqual([C1, 'later']);
  await chip(page, 'Meten').getByRole('button', { name: 'Meten', exact: true }).click();
  await expect(p.getByRole('region', { name: 'Gebruik van Meten' })).toContainText(
    'Bereidt voor op: Natuurkunde, C1',
  );
});

// ── Own domeinen ──────────────────────────────────────────────────────────────────────────────

test('own domeinen: made with subdomeinen, numbered by Maatwerk, renamed and moved', async ({
  page,
}) => {
  await seed(page);
  const p = await voorzitter(page);
  await p.getByRole('button', { name: '+ Eigen domein' }).click();
  const d = page.getByRole('dialog', { name: 'Eigen domein' });
  await expect(d.getByLabel('Naam', { exact: true })).toBeFocused();
  await d.getByRole('button', { name: 'Domein toevoegen' }).click();
  await expect(d.getByRole('alert')).toHaveText('Vul een naam in.');
  await d.getByLabel('Naam', { exact: true }).fill('Statistiek');
  await d.getByRole('button', { name: '+ Eigen subdomein' }).click();
  await page.keyboard.type('Diagrammen');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Weg');
  await page.keyboard.press('Enter');
  await d.getByLabel('Naam subdomein X1.3').fill('Centrummaten');
  await d.getByRole('button', { name: 'Subdomein X1.2 verwijderen' }).click();
  await expect(d.getByLabel('Naam subdomein X1.2')).toHaveValue('Centrummaten');
  await d.getByRole('button', { name: 'Domein toevoegen' }).click();
  await expect(d).toHaveCount(0);
  await expect(p.getByRole('button', { name: '+ Eigen domein' })).toBeFocused();
  await expect(domein(page, 'X1')).toContainText('Eigen');

  await menu(page, 'Centrummaten', 'Naar boven');
  await expect(domein(page, 'X1').locator('.et-sub__naam')).toHaveText([
    'Centrummaten',
    'Diagrammen',
  ]);
  await menu(page, 'Statistiek', 'Hernoemen');
  const naam = page.getByRole('dialog', { name: 'Domein hernoemen' });
  await naam.getByLabel('Naam').fill('Data');
  await naam.getByRole('button', { name: 'Opslaan' }).click();
  await expect(domein(page, 'X1')).toContainText('Data');
  expect((await stored(page)).domeinen[0]!.subdomeinen!.map((s) => s.naam)).toEqual([
    'Centrummaten',
    'Diagrammen',
  ]);
});

test('the first subdomein takes over the onderwerpen, and the window says so', async ({ page }) => {
  await seed(page, {
    [HAVO]: lijst({
      domeinen: [{ id: 'dom-1', naam: 'Practicum' }],
      onderwerpen: [{ id: 'ow-1', onder: 'dom-1', naam: 'Meten' }],
    }),
  });
  await voorzitter(page);
  await domein(page, 'X1').getByRole('button', { name: 'Eigen subdomein bij X1' }).click();
  const d = page.getByRole('dialog', { name: 'Eigen subdomein' });
  await expect(d).toContainText('het onderwerp van het domein komt eronder te staan');
  await d.getByLabel('Naam').fill('Apparatuur');
  await d.getByRole('button', { name: 'Subdomein toevoegen' }).click();
  await expect(domein(page, 'X1').locator('.et-sub__naam')).toHaveText(['Apparatuur']);
  await expect(chip(page, 'Meten')).toBeVisible();
});

// ── Loading and copying ───────────────────────────────────────────────────────────────────────

test('loading: what is there is ticked and locked, the rest is chosen or remembered', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page, {
    [HAVO]: lijst({
      onderwerpen: [{ id: 'ow-1', onder: C1, naam: 'Beweging bij ons', bron: BEWEGING }],
    }),
  });
  const p = await voorzitter(page);
  await p.getByRole('button', { name: 'Voorgestelde onderwerpen laden…' }).click();
  const d = page.getByRole('dialog', { name: 'Voorgestelde onderwerpen laden' });
  // Our own words with the source line (M5 decision 90).
  await expect(d).toContainText('Het CvTE is niet betrokken bij Maatwerk.');
  const vast = d.getByRole('checkbox', { name: /staat er al/ });
  await expect(vast).toHaveCount(1);
  await expect(vast).toBeChecked();
  await expect(vast).toBeDisabled();
  await expect(d.getByRole('status')).toHaveText(/^\d+ nieuwe onderwerpen gekozen$/);
  await d.getByRole('button', { name: 'Niets kiezen' }).click();
  await expect(d.getByRole('button', { name: 'Onderwerpen laden' })).toBeDisabled();
  const c1 = d.getByRole('group', { name: /^C1 / });
  await c1.getByRole('checkbox').nth(1).check();
  const naam = (await c1.locator('.et-keuze__naam').nth(1).textContent())!;
  await d.getByRole('button', { name: 'Onderwerpen laden' }).click();
  await expect(d).toHaveCount(0);
  await expect(toast(page)).toHaveText('1 onderwerp geladen.');
  expect(await namen(plek(page, C1))).toEqual(['Beweging bij ons', naam]);
  // The others count as handled: no badges.
  await expect(p.getByRole('button', { name: 'Wijzigingen bekijken' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('copying: the place is filled in where code and name agree, the rest is asked', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const own = { id: 'dom-9', naam: 'Practicum' };
  await seed(page, {
    [HAVO]: lijst({
      domeinen: [own],
      onderwerpen: [
        { id: 'ow-1', onder: C1, naam: 'Vrije val' },
        { id: 'ow-2', onder: C1, naam: 'Al hier' },
        { id: 'ow-3', onder: C2, naam: 'Remweg' },
        { id: 'ow-4', onder: C2, naam: 'Niet mee' },
        { id: 'ow-5', onder: 'dom-9', naam: 'Meten' },
      ],
    }),
    'eindtermen/1023_vwo.json': lijst({
      id: '1023_vwo',
      schoolsoorten: ['Vwo', 'Gymnasium'],
      onderwerpen: [{ id: 'ow-8', onder: VWO_C2, naam: 'Anders genoemd', herkomst: 'ow-2' }],
    }),
  });
  const p = await voorzitter(page);
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await p.getByRole('button', { name: 'Kopieer onderwerpen van…' }).click();
  const d = page.getByRole('dialog', { name: 'Onderwerpen kopiëren' });
  await expect(d.getByLabel('Kopieer van')).toHaveValue('0');
  await expect(d.getByLabel('Kopieer van').locator('option')).toHaveText(['Natuurkunde · havo']);

  const c1 = d.getByRole('group', { name: /^C1 / });
  await expect(c1.getByLabel('Komt onder').locator('option:checked')).toHaveText(
    'C1 Kracht en beweging',
  );
  await expect(c1.getByRole('checkbox', { name: 'Al hier (staat er al)' })).toBeDisabled();
  const c2 = d.getByRole('group', { name: /^C2 / });
  await expect(c2.getByLabel('Komt onder')).toHaveValue('');
  await expect(d.getByRole('status')).toHaveText(
    '1 onderwerp en 1 eigen domein gekozen · 2 zonder plek gaan niet mee',
  );
  await c2.getByLabel('Komt onder').selectOption(VWO_C2);
  await c2.getByRole('checkbox', { name: 'Niet mee' }).uncheck();
  await expect(d.getByRole('status')).toHaveText('2 onderwerpen en 1 eigen domein gekozen');
  await d.getByRole('button', { name: 'Kopiëren' }).click();
  await expect(d).toHaveCount(0);
  const vwo = await stored(page, 'eindtermen/1023_vwo.json');
  expect(vwo.onderwerpen.map((o) => [o.naam, o.herkomst])).toEqual([
    ['Anders genoemd', 'ow-2'],
    ['Meten', 'ow-5'],
    ['Vrije val', 'ow-1'],
    ['Remweg', 'ow-3'],
  ]);
  expect(vwo.onderwerpen.find((o) => o.naam === 'Remweg')!.onder).toBe(VWO_C2);
  await expect(domein(page, 'X1')).toContainText('Practicum');

  // Again: everything is there.
  await p.getByRole('button', { name: 'Kopieer onderwerpen van…' }).click();
  await expect(d.getByRole('checkbox', { name: 'Practicum (staat er al)' })).toBeDisabled();
  await expect(d.getByRole('checkbox', { name: 'Niet mee' })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('copying: what the user unticked stays so, a name that is taken and a part that is there say so', async ({
  page,
}) => {
  const vaardig = { id: 'dom-1', naam: 'Practicum' };
  const rekenen = { id: 'dom-2', naam: 'Rekenen' };
  await seed(page, {
    [HAVO]: lijst({
      domeinen: [vaardig, rekenen],
      onderwerpen: [
        { id: 'ow-1', onder: C2, naam: 'Een' },
        { id: 'ow-2', onder: C2, naam: 'Twee' },
        { id: 'ow-3', onder: 'dom-2', naam: 'Machten' },
        { id: 'ow-4', onder: 'dom-2', naam: 'Breuken' },
      ],
    }),
    'eindtermen/1023_vwo.json': lijst({
      id: '1023_vwo',
      schoolsoorten: ['Vwo', 'Gymnasium'],
      domeinen: [
        { id: 'dom-8', naam: 'Practicum' },
        { id: 'dom-9', naam: 'Rekenen', herkomst: 'dom-2' },
      ],
      onderwerpen: [{ id: 'ow-9', onder: 'dom-9', naam: 'Machten', herkomst: 'ow-3' }],
    }),
  });
  const p = await voorzitter(page);
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await p.getByRole('button', { name: 'Kopieer onderwerpen van…' }).click();
  const d = page.getByRole('dialog', { name: 'Onderwerpen kopiëren' });
  const c2 = d.getByRole('group', { name: /^C2 / });
  await c2.getByRole('checkbox', { name: 'Twee' }).uncheck();
  await c2.getByLabel('Komt onder').selectOption(VWO_C2);
  await expect(c2.getByRole('checkbox', { name: 'Een' })).toBeChecked();
  await expect(c2.getByRole('checkbox', { name: 'Twee' })).not.toBeChecked();

  await expect(
    d.getByRole('checkbox', { name: 'Practicum (deze naam staat er al)' }),
  ).not.toBeChecked();
  const deels = d.getByRole('checkbox', { name: 'Rekenen (staat er deels al) nog 1 onderwerp' });
  await expect(deels).toBeChecked();
  await expect(d).toContainText('ook wat je hier eerder hebt verwijderd');
  await d.getByRole('button', { name: 'Kopiëren' }).click();
  await expect(d).toHaveCount(0);
  const vwo = await stored(page, 'eindtermen/1023_vwo.json');
  expect(vwo.domeinen.map((x) => x.id)).toEqual(['dom-8', 'dom-9']);
  expect(vwo.onderwerpen.map((o) => o.naam).sort()).toEqual(['Breuken', 'Een', 'Machten']);
});

test('copying with no other list says so', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  const p = await voorzitter(page);
  await p.getByRole('button', { name: 'Kopieer onderwerpen van…' }).click();
  const d = page.getByRole('dialog', { name: 'Onderwerpen kopiëren' });
  await expect(d).toContainText('nog geen andere lijst met onderwerpen');
  await expect(d.getByRole('button', { name: 'Kopiëren' })).toBeDisabled();
});

// ── Badges ────────────────────────────────────────────────────────────────────────────────────

test('a new suggestion: added on the page, or refused in "Wijzigingen bekijken"', async ({
  page,
}) => {
  // Everything handled but two: as after an update of the suggestions.
  await seed(page);
  const p = await voorzitter(page);
  const c = await withMock(page, (m) =>
    m.eindtermenCatalogus({ vak: '1023', schoolsoort: 'Havo', schooljaar: '2026-2027' }),
  );
  const all = c.programmas[0]!.suggesties;
  const [een, twee] = all.filter((s) => s.onder === C1) as [(typeof all)[0], (typeof all)[0]];
  const rest = all.filter((s) => s !== een && s !== twee);
  await withMock(page, (m, [rel, data]) => m.externalWrite(rel as string, data as never), [
    HAVO,
    lijst({ afgehandeld: Object.fromEntries(rest.map((s) => [s.id, { nieuw: true }])) }),
  ] as const);
  await p.getByRole('button', { name: 'Opnieuw laden' }).click();
  await expect(p.getByText('2 nieuwe voorstellen bij natuurkunde.')).toBeVisible();
  const open = domein(page, 'C').getByRole('button').first();
  await expect(open).toContainText('2 nieuw');
  if ((await open.getAttribute('aria-expanded')) !== 'true') await open.click();
  await p.getByRole('button', { name: `${een.naam} toevoegen` }).click();
  await expect(chip(page, een.naam)).toBeVisible();
  await p.getByRole('button', { name: 'Wijzigingen bekijken' }).click();
  const d = page.getByRole('dialog', { name: 'Wijzigingen bekijken' });
  await d.getByRole('button', { name: `Niet toevoegen: ${twee.naam}` }).click();
  await expect(d).toContainText('Alles is afgehandeld.');
  await d.getByText('Sluiten', { exact: true }).click();
  await expect(p.getByRole('button', { name: 'Wijzigingen bekijken' })).toHaveCount(0);
  const now = await stored(page);
  expect(now.onderwerpen).toMatchObject([{ bron: een.id, onder: C1 }]);
  expect(now.afgehandeld![twee.id]).toEqual({ nieuw: true });
});

test('a programme that ends is one row, and handling it can be the first save of 1.5', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<{ vakken: Json; secties: Record<string, Json> }>(
    page,
    'school.json',
  );
  const vmbo = {
    naam: 'Wiskunde vmbo',
    codes: { vmbo: '0153' },
    jaarlagen: ['3', '4'],
    schoolsoorten: ['Vmbo-gl', 'Vmbo-tl'],
    csv: [],
  };
  await seedFiles(page, {
    'school.json': {
      ...school,
      minAppVersion: '1.3.0',
      vakken: { ...school.vakken, '0153': vmbo },
      secties: { ...school.secties, wi: { ...school.secties.wi, vakken: ['0153'] } },
    },
  });
  await login(page, 'nat', 'admin');
  await openSettings(page, 'eindtermen');
  const p = paneel(page);
  await p.getByLabel('Sectie').selectOption({ label: 'Wiskunde' });
  // Gl and tl share one list (M5 decision 74).
  await expect(p.getByRole('button', { name: 'Vmbo-gl & vmbo-tl' })).toBeVisible();
  await expect(
    p.getByText(/Het examenprogramma Wiskunde vmbo vervalt na examenjaar 2029\./),
  ).toBeVisible();
  await p.getByRole('button', { name: 'Wijzigingen bekijken' }).click();
  const d = page.getByRole('dialog', { name: 'Wijzigingen bekijken' });
  await expect(d.getByRole('listitem')).toHaveCount(1);
  await d.getByRole('button', { name: 'Gezien: Wiskunde vmbo' }).click();
  const vraag = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(vraag.getByRole('button', { name: 'Annuleren' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(d.getByRole('listitem')).toHaveCount(1);
  expect(await writes(page)).toBe(0);
  await d.getByRole('button', { name: 'Gezien: Wiskunde vmbo' }).click();
  await vraag.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(d).toContainText('Alles is afgehandeld.');
  const list = await stored(page, 'eindtermen/0153_vmbo-gl.json');
  expect(new Set(Object.values(list.afgehandeld!).map((a) => a!.tm))).toEqual(new Set([2029]));
});

// ── The question before the first save of 1.5 ─────────────────────────────────────────────────

test('the first save asks; Annuleren writes nothing, and it is asked once', async ({ page }) => {
  await seed(page, {}, '1.3.0');
  const p = await voorzitter(page);
  const before = await withMock(page, (m) => m.peek('school.json'));
  const vraag = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(vraag).toHaveCount(0);

  // In a window: the choices are still there after Annuleren.
  await p.getByRole('button', { name: 'Voorgestelde onderwerpen laden…' }).click();
  const d = page.getByRole('dialog', { name: 'Voorgestelde onderwerpen laden' });
  await d.getByRole('checkbox').first().uncheck();
  await d.getByRole('button', { name: 'Onderwerpen laden' }).click();
  await expect(vraag).toContainText('Dat geldt voor de hele school');
  await expect(vraag).toContainText('Je kunt dit niet terugdraaien.');
  await expect(vraag.getByRole('button', { name: 'Annuleren' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(vraag).toHaveCount(0);
  await expect(d.getByRole('checkbox').first()).not.toBeChecked();
  await d.getByRole('button', { name: 'Annuleren' }).click();

  // On the page: the name that was typed too.
  const open = domein(page, 'A').getByRole('button').first();
  if ((await open.getAttribute('aria-expanded')) !== 'true') await open.click();
  await domein(page, 'A')
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .first()
    .click();
  const veld = p.getByLabel(/^Nieuw onderwerp bij/);
  await veld.fill('Eigen naam');
  await veld.press('Enter');
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  await expect(veld).toHaveValue('Eigen naam');
  expect(await writes(page)).toBe(0);
  expect(await withMock(page, (m) => m.peek('school.json'))).toBe(before);
  expect(await stored(page)).toBeNull();

  await veld.press('Enter');
  await vraag.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(chip(page, 'Eigen naam')).toBeVisible();
  expect((await readMockJson<Json>(page, 'school.json')).minAppVersion).toBe('1.5.0');
  await veld.fill('Tweede');
  await veld.press('Enter');
  await expect(chip(page, 'Tweede')).toBeVisible();
  await expect(vraag).toHaveCount(0);
});

// ── The use of an onderwerp ───────────────────────────────────────────────────────────────────

test('the use names the toetsen with their questions and the opdrachten', async ({ page }) => {
  const errors = watchErrors(page);
  await seedFiles(page, await gebruikSeed(page));
  await openEindtermen(page);
  const gebruik = await openGebruik(page);
  await expect(gebruik.getByRole('listitem')).toHaveText([
    'Remweg meten · Versie A',
    'Remweg meten · Versie B',
    `Remmen en botsen 1${YEAR} · vragen I1, II2`,
    `Remmen en botsen 1 · Herkansing${YEAR} · vraag II2`,
    'Klas 4 · periode 1-2 · H2 Beweging',
  ]);
  await expect(gebruik).toContainText('Opdrachten (2)');
  await expect(gebruik).toContainText('Toetsvragen (3)');
  expect(errors).toEqual([]);
});

test('more than five names fold away; what the login may not open is a number', async ({
  page,
}) => {
  const files = await gebruikSeed(page, 7, 7);
  const dicht = `${YEAR}/exams/gebruik-7.json`;
  files[dicht] = {
    ...(files[dicht] as Json),
    title: 'Geheime toets',
    subject: 'bio',
    vakken: ['1018'],
    groepen: undefined,
  };
  await seedFiles(page, files);
  await openEindtermen(page);
  const gebruik = await openGebruik(page);
  await expect(gebruik.locator('summary')).toHaveText(['Nog 2', 'Nog 2']);
  await expect(gebruik.getByText('Remweg meten · Versie B')).toBeHidden();
  await gebruik.locator('summary').first().click();
  await expect(gebruik.getByText('Remweg meten · Versie B')).toBeVisible();
  await expect(gebruik).toContainText('1 toets die je niet kunt openen');
  await expect(gebruik).not.toContainText('Geheime toets');
});

// ── Removing ──────────────────────────────────────────────────────────────────────────────────

test('removing: in use to the archive, else deleted, after a question that says which', async ({
  page,
}) => {
  await seed(page, {
    [HAVO]: GEVULD,
    'leerlijn/1023_havo_natuurkunde-havo.json': {
      id: '1023_havo_natuurkunde-havo',
      vak: '1023',
      schoolsoorten: ['Havo'],
      programma: 'natuurkunde-havo',
      hoofdstukken: [
        { id: 'hs-1', naam: 'H6 Vallen', jaarlaag: '4', periodes: [2, 3], items: ['ow-1'] },
      ],
      _meta: { rev: 1 },
    },
  });
  const p = await voorzitter(page);
  await chip(page, 'Vrije val').getByRole('button', { name: 'Vrije val', exact: true }).click();
  const gebruik = p.getByRole('region', { name: 'Gebruik van Vrije val' });
  await expect(gebruik).toContainText('Klas 4 · periode 2-3 · H6 Vallen');
  await gebruik.getByRole('button', { name: 'Verwijderen' }).click();
  const vraag = page.getByRole('alertdialog');
  await expect(vraag).toContainText('Dit onderwerp is in gebruik: 1 plek in de leerlijn.');
  await expect(vraag).toContainText('Het gaat naar het archief.');
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  expect(await writes(page)).toBe(0);
  await expect(gebruik.getByRole('button', { name: 'Verwijderen' })).toBeFocused();
  await gebruik.getByRole('button', { name: 'Verwijderen' }).click();
  await vraag.getByRole('button', { name: 'Verwijderen' }).click();
  await expect(toast(page)).toHaveText('"Vrije val" staat nu in het archief.');
  await expect(chip(page, 'Vrije val')).toHaveCount(0);
  expect((await stored(page)).onderwerpen.find((o) => o.id === 'ow-1')!.archief).toBe(true);

  await menu(page, 'Krachten tekenen', 'Verwijderen');
  await expect(vraag).toContainText('nergens gebruikt en wordt helemaal verwijderd');
  await vraag.getByRole('button', { name: 'Verwijderen' }).click();
  await expect(toast(page)).toHaveText('"Krachten tekenen" is verwijderd.');
  await menu(page, 'Rekenen', 'Verwijderen');
  await expect(vraag).toContainText('Dit domein verdwijnt met 1 subdomein.');
  await vraag.getByRole('button', { name: 'Verwijderen' }).click();
  await expect(domein(page, 'X2')).toHaveCount(0);
  expect((await stored(page)).domeinen.map((x) => x.id)).toEqual(['dom-1']);
});

// ── A colleague ───────────────────────────────────────────────────────────────────────────────

test('a colleague changes the list: a notice, and a save keeps both changes', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  const p = await voorzitter(page);
  await expect(chip(page, 'Vrije val')).toBeVisible();
  const theirs = lijst({
    ...GEVULD,
    onderwerpen: [
      ...GEVULD.onderwerpen.slice(1),
      { id: 'ow-9', onder: C2, naam: 'Van de collega' },
    ],
    _meta: { rev: 2, updatedAt: '2026-10-02T08:00:00.000Z', updatedBy: 'admin' } as never,
  });
  await withMock(page, (m, [rel, d]) => m.externalWrite(rel as string, d as never), [
    HAVO,
    theirs,
  ] as const);
  await expect(p.locator('#et-collega')).toContainText('heeft deze lijst intussen gewijzigd.');
  // The page still shows the old list; adding saves on the new one.
  await expect(chip(page, 'Vrije val')).toBeVisible();
  await plek(page, C2)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  await page.keyboard.type('Van mij');
  await page.keyboard.press('Enter');
  await expect(chip(page, 'Van mij')).toBeVisible();
  await expect(chip(page, 'Van de collega')).toBeVisible();
  await expect(chip(page, 'Vrije val')).toHaveCount(0);
  await expect(p.locator('#et-collega')).toHaveCount(0);
});

test('an onderwerp that a colleague removed meanwhile is not brought back', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await menu(page, 'Vrije val', 'Hernoemen');
  const d = page.getByRole('dialog', { name: 'Onderwerp wijzigen' });
  await withMock(page, (m, [rel, x]) => m.externalWrite(rel as string, x as never), [
    HAVO,
    lijst({ onderwerpen: GEVULD.onderwerpen.slice(1) }),
  ] as const);
  await d.getByLabel('Naam').fill('Vallen');
  await d.getByRole('button', { name: 'Opslaan' }).click();
  await expect(toast(page)).toContainText('een collega was je voor');
  await expect(d).toBeVisible();
  expect((await stored(page)).onderwerpen.map((o) => o.id)).toEqual(['ow-2', 'ow-3']);
});

test('a name that a colleague gave stays when the window only moves the onderwerp', async ({
  page,
}) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await menu(page, 'Vrije val', 'Verplaatsen');
  const d = page.getByRole('dialog', { name: 'Onderwerp wijzigen' });
  const [eerste, ...rest] = GEVULD.onderwerpen;
  await withMock(page, (m, [rel, x]) => m.externalWrite(rel as string, x as never), [
    HAVO,
    lijst({ onderwerpen: [{ ...eerste!, naam: 'Van de collega' }, ...rest] }),
  ] as const);
  await d.getByLabel('Staat onder').selectOption({ index: 0 });
  await d.getByRole('button', { name: 'Opslaan' }).click();
  await expect(d).toHaveCount(0);
  const o = (await stored(page)).onderwerpen.find((x) => x.id === eerste!.id)!;
  expect(o.naam).toBe('Van de collega');
  expect(o.onder).not.toBe(eerste!.onder);
});

test('a refused save says why and leaves the list as it is', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await withMock(page, (m) => m.fail('writeJson', 'eindtermen/'));
  await plek(page, C1)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  await page.keyboard.type('Komt er niet');
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Niet opgeslagen');
  await expect(plek(page, C1).getByLabel(/^Nieuw onderwerp/)).toHaveValue('Komt er niet');
  await expect(chip(page, 'Komt er niet')).toHaveCount(0);
});

// ── Toetsvragen met meer onderwerpen (step M5.9) ──────────────────────────────────────────────

test('how a question with several onderwerpen counts is saved for the sectie', async ({ page }) => {
  // Also in a folder that Maatwerk 1.3 opens: that keeps the field, so nothing is asked.
  await seed(page, { [HAVO]: GEVULD }, '1.3.0');
  const p = await voorzitter(page);
  const sectie = async () =>
    (
      await readMockJson<{ minAppVersion: string; secties: Record<string, Json> }>(
        page,
        'school.json',
      )
    ).secties.nat!;
  const verdeeld = p.getByRole('radio', { name: /^Verdeelde punten/ });
  const vol = p.getByRole('radio', { name: /^Volle punten/ });
  await expect(verdeeld).toBeChecked();
  await expect(p.locator('.et-telling')).toContainText([
    'Kettingregel 75%, Raaklijnen 50%',
    'Kettingregel 67%, Raaklijnen 50%',
  ]);
  const was = await sectie();

  // Refused: the choice goes back to what is saved.
  await withMock(page, (m) => m.fail('writeJson', 'school.json'));
  await vol.click();
  await expect(toast(page)).toContainText('Niet opgeslagen');
  await expect(verdeeld).toBeChecked();
  expect(await sectie()).toEqual(was);
  await withMock(page, (m) => m.clearFaults());

  await vol.click();
  await expect(toast(page)).toHaveText(/Volle punten opgeslagen/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await sectie()).toEqual({ ...was, onderwerpTelling: 'vol' });
  // The same choice for the other list of the sectie.
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await expect(vol).toBeChecked();

  // A colleague changes it (review M5.9 m2).
  const school = await readMockJson<{ secties: Record<string, Json> }>(page, 'school.json');
  school.secties.nat = { ...school.secties.nat, onderwerpTelling: 'verdeeld' };
  await withMock(page, (m, s) => m.externalWrite('school.json', s as never), school);
  await expect(verdeeld).toBeChecked();
});

test('a docent sees the choice and cannot change it', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await login(page);
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  const radios = paneel(page).getByRole('radio');
  await expect(radios).toHaveCount(2);
  for (const r of await radios.all()) await expect(r).toBeDisabled();
});

// ── A slow or failing save, and a page that is left (review M5.5) ────────────────────────────

/** Holds the saves of a list until `los()`. */
async function houdVast(page: Page): Promise<{ los: () => Promise<void> }> {
  await withMock(page, (m) => {
    const w = window as unknown as { __los: () => void };
    const wacht = new Promise<void>((r) => (w.__los = r));
    const real = m.writeJson.bind(m);
    m.writeJson = async (...a) => {
      if (String(a[0]).startsWith('eindtermen/')) await wacht;
      return real(...a);
    };
  });
  return { los: () => page.evaluate(() => (window as unknown as { __los: () => void }).__los()) };
}

/** Opens the page with every suggestion handled but the first two of C1; C1 is open. */
async function metTweeNieuw(page: Page): Promise<[een: string, twee: string]> {
  const p = await voorzitter(page);
  const all = await withMock(page, async (m) => {
    const c = await m.eindtermenCatalogus({
      vak: '1023',
      schoolsoort: 'Havo',
      schooljaar: '2026-2027',
    });
    return c.programmas[0]!.suggesties.map(({ id, onder, naam }) => ({ id, onder, naam }));
  });
  const [een, twee] = all.filter((s) => s.onder === C1);
  const rest = all.filter((s) => s !== een && s !== twee);
  await withMock(page, (m, [rel, d]) => m.externalWrite(rel as string, d as never), [
    HAVO,
    lijst({ afgehandeld: Object.fromEntries(rest.map((s) => [s.id, { nieuw: true }])) }),
  ] as const);
  await p.getByRole('button', { name: 'Opnieuw laden' }).click();
  await expect(p.getByText('2 nieuwe voorstellen')).toBeVisible();
  const open = domein(page, 'C').getByRole('button').first();
  if ((await open.getAttribute('aria-expanded')) !== 'true') await open.click();
  return [een!.naam, twee!.naam];
}

test('a save that ends after another schoolsoort was chosen leaves that one on screen', async ({
  page,
}) => {
  await seed(page);
  const [een] = await metTweeNieuw(page);
  const p = paneel(page);
  const { los } = await houdVast(page);
  await p.getByRole('button', { name: `${een} toevoegen` }).click();
  const vwo = p.getByRole('button', { name: /^Vwo/ });
  await vwo.click();
  await expect(vwo).toHaveAttribute('aria-pressed', 'true');
  await los();
  // The message comes after the redraw.
  await expect(toast(page)).toHaveText(`"${een}" toegevoegd.`);
  await expect(vwo).toHaveAttribute('aria-pressed', 'true');
  expect((await stored(page)).onderwerpen.map((o) => o.naam)).toEqual([een]);
});

test('two quick choices of a vak: the last one stays, also when the first loads later', async ({
  page,
}) => {
  await seed(page);
  await login(page, 'nat', 'admin');
  await openSettings(page, 'eindtermen');
  const p = paneel(page);
  await p.getByLabel('Sectie').selectOption({ label: 'Wiskunde' });
  const vak = (naam: string) => p.getByRole('button', { name: naam, exact: true });
  await vak('Wiskunde B').click();
  await expect(vak('Wiskunde B')).toHaveAttribute('aria-pressed', 'true');
  // Wiskunde A stays away until `__los`.
  await withMock(page, (m) => {
    const w = window as unknown as { __los: () => void; __klaar?: boolean };
    const wacht = new Promise<void>((r) => (w.__los = r));
    const real = m.eindtermenCatalogus.bind(m);
    m.eindtermenCatalogus = async (v) => {
      m.eindtermenCatalogus = real;
      await wacht;
      const c = await real(v);
      setTimeout(() => (w.__klaar = true), 50);
      return c;
    };
  });
  await vak('Wiskunde A').click();
  await page.waitForFunction(() => {
    const m = (window as unknown as { __maatwerkMock: object }).__maatwerkMock;
    return (
      m && !String((m as { eindtermenCatalogus: unknown }).eindtermenCatalogus).includes('wacht')
    );
  });
  // Meanwhile the page is still that of wiskunde B, and works.
  await p.getByRole('button', { name: 'Alles openklappen' }).click();
  await expect(p.getByRole('button', { name: 'Alles dichtklappen' })).toBeVisible();
  await vak('Wiskunde onderbouw').click();
  await expect(p).toContainText('Geen examenprogramma');
  await page.evaluate(() => (window as unknown as { __los: () => void }).__los());
  await page.waitForFunction(() => (window as unknown as { __klaar?: boolean }).__klaar);
  await expect(vak('Wiskunde onderbouw')).toHaveAttribute('aria-pressed', 'true');
  await expect(p).toContainText('Geen examenprogramma');
});

test('who types on while a save runs keeps the text and the cursor', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await plek(page, C1)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  const { los } = await houdVast(page);
  await page.keyboard.type('Eerste');
  await page.keyboard.press('Enter');
  const veld = plek(page, C1).getByLabel(/^Nieuw onderwerp/);
  await expect(veld).toHaveValue('');
  await page.keyboard.type('Twe');
  await los();
  await expect(chip(page, 'Eerste')).toBeVisible();
  await page.keyboard.type('ede');
  await expect(veld).toHaveValue('Tweede');
  await page.keyboard.press('Enter');
  await expect(chip(page, 'Tweede')).toBeVisible();
});

test('a refused save does not write over what was typed since', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await plek(page, C1)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  const { los } = await houdVast(page);
  await withMock(page, (m) => m.fail('writeJson', 'eindtermen/'));
  await page.keyboard.type('Eerste');
  await page.keyboard.press('Enter');
  const veld = plek(page, C1).getByLabel(/^Nieuw onderwerp/);
  await expect(veld).toHaveValue('');
  await page.keyboard.type('Tweede');
  await los();
  await expect(toast(page)).toHaveText('"Eerste" is niet toegevoegd.');
  await expect(veld).toHaveValue('Tweede');
});

test('after "Toevoegen" the focus goes to the next suggestion, then to "+ Onderwerp"', async ({
  page,
}) => {
  await seed(page);
  const [een, twee] = await metTweeNieuw(page);
  const p = paneel(page);
  await p.getByRole('button', { name: `${een} toevoegen` }).press('Enter');
  await expect(p.getByRole('button', { name: `${twee} toevoegen` })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(plek(page, C1).getByRole('button', { name: /^Onderwerp toevoegen/ })).toBeFocused();
});

test('"Opnieuw laden" keeps what is typed, and the focus', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  const p = await voorzitter(page);
  await plek(page, C1)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  await page.keyboard.type('Half getypt');
  await withMock(page, (m, [rel, d]) => m.externalWrite(rel as string, d as never), [
    HAVO,
    lijst({ onderwerpen: GEVULD.onderwerpen.slice(1) }),
  ] as const);
  await p.getByRole('button', { name: 'Opnieuw laden' }).click();
  await expect(chip(page, 'Vrije val')).toHaveCount(0);
  const veld = plek(page, C1).getByLabel(/^Nieuw onderwerp/);
  await expect(veld).toHaveValue('Half getypt');
  await expect(veld).toBeFocused();
});

test('a save that succeeded is not called refused when the list cannot be read again', async ({
  page,
}) => {
  await seed(page, { [HAVO]: GEVULD });
  await voorzitter(page);
  await plek(page, C1)
    .getByRole('button', { name: /^Onderwerp toevoegen/ })
    .click();
  await withMock(page, (m) => {
    m.eindtermenLijst = () => Promise.reject(new Error('EBUSY: resource busy or locked'));
  });
  await page.keyboard.type('Wel opgeslagen');
  await page.keyboard.press('Enter');
  await expect(toast(page)).toContainText('Opgeslagen, maar');
  await expect(chip(page, 'Wel opgeslagen')).toBeVisible();
  await expect(plek(page, C1).getByLabel(/^Nieuw onderwerp/)).toHaveValue('');
  expect((await stored(page)).onderwerpen.map((o) => o.naam)).toContain('Wel opgeslagen');
});

test('what a colleague saves while the page loads is on it', async ({ page }) => {
  await seed(page, { [HAVO]: GEVULD });
  const p = await voorzitter(page);
  await p.getByRole('button', { name: /^Vwo/ }).click();
  await expect(p.getByRole('button', { name: /^Vwo/ })).toHaveAttribute('aria-pressed', 'true');
  // The catalogue is asked for after the lists were read: the change comes in between.
  await withMock(
    page,
    (m, [rel, d]) => {
      const w = window as unknown as { __los: () => void };
      const wacht = new Promise<void>((r) => (w.__los = r));
      const real = m.eindtermenCatalogus.bind(m);
      m.eindtermenCatalogus = async (v) => {
        m.eindtermenCatalogus = real;
        m.externalWrite(rel as string, d as never);
        await wacht;
        return real(v);
      };
    },
    [HAVO, lijst({ onderwerpen: [{ id: 'ow-9', onder: C2, naam: 'Van de collega' }] })] as const,
  );
  const gezien = page.waitForEvent('console', (m) => m.text().startsWith('[sync]'));
  await p.getByRole('button', { name: 'Havo', exact: true }).click();
  await gezien;
  await page.evaluate(() => (window as unknown as { __los: () => void }).__los());
  await expect(chip(page, 'Van de collega')).toBeVisible();
  await expect(p.locator('#et-collega')).toHaveCount(0);
});

// ── Size and keyboard ─────────────────────────────────────────────────────────────────────────

test('90 onderwerpen with long names fit in a narrow window, without scrolling sideways', async ({
  page,
}) => {
  const lang =
    'Een onderwerp met een heel lange naam die de sectie zelf heeft bedacht en nooit inkort';
  await page.setViewportSize({ width: 800, height: 700 });
  await seed(page, {
    [HAVO]: lijst({
      onderwerpen: Array.from({ length: 90 }, (_, i) => ({
        id: `ow-${i}`,
        onder: i % 2 ? C1 : C2,
        naam: `${i % 7 ? 'Onderwerp' : lang} ${i}`,
      })),
      domeinen: [{ id: 'dom-1', naam: 'Aaneengeschrevenwoordzonderspaties'.repeat(4) }],
    }),
  });
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-voorzitter[data-voorzitter-id="${TEACHER}"]`).click();
  await enterPin(page);
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  await page.locator('.settings-menu__picker .csel-trigger').click();
  await page.locator('.settings-menu__picker .csel-option[data-value="eindtermen"]').click();
  await expect(paneel(page).locator('.et-chip')).toHaveCount(90);
  const breed = await paneel(page).evaluate((el) => {
    const max = el.getBoundingClientRect().right + 1;
    return [...el.querySelectorAll('*')]
      .filter((x) => x.getBoundingClientRect().right > max)
      .map((x) => x.className);
  });
  expect(breed).toEqual([]);
});

test('the keyboard opens a domein, its menu and the use of an onderwerp', async ({
  page,
  browserName,
}) => {
  // WebKit on macOS follows Safari: Tab skips buttons, Option+Tab does not (see login.spec.ts).
  const mac = browserName === 'webkit' && process.platform === 'darwin';
  await seed(page, { [HAVO]: GEVULD });
  const p = await voorzitter(page);
  await settingsItem(page, 'eindtermen');
  const b = domein(page, 'B').getByRole('button').first();
  await b.focus();
  await page.keyboard.press('Enter');
  await expect(b).toHaveAttribute('aria-expanded', 'true');
  await expect(b).toBeFocused();
  const remweg = chip(page, 'Remweg').getByRole('button').first();
  await remweg.focus();
  await page.keyboard.press('Enter');
  await expect(p.getByRole('region', { name: 'Gebruik van Remweg' })).toBeVisible();
  // The page was drawn again: the focus is still there, and the menu is the next stop.
  await expect(remweg).toBeFocused();
  await page.keyboard.press(mac ? 'Alt+Tab' : 'Tab');
  await expect(p.getByRole('button', { name: 'Menu van Remweg' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Hernoemen' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(p.getByRole('button', { name: 'Menu van Remweg' })).toBeFocused();
});

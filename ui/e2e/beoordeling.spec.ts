// SPDX-License-Identifier: AGPL-3.0-or-later

// The taxonomie, the cijferbepaling and two marks in the toets windows (M6.3 b to d; boards 155 B and
// 157 A): greyed in a build as the users have it, and open as a development build has them (M6
// decision 66).

import { expect, test, type Page } from '@playwright/test';
import type { Exam, ScoreRecord } from '../src/domain/types';
import {
  examMenuItem,
  examMenuPick,
  login,
  openStackOf,
  readMockJson,
  seedFiles,
  toetsTab,
  vraag,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';
import { EXAMS } from './grid-driver';

const ID = EXAMS.empty;
const file = (id: string) => `${YEAR}/exams/${id}.json`;
const HERKANSING = `${ID}-2`;
const NAAM = 'Vergelijking';

const openKeuzes = (page: Page) =>
  page.addInitScript(() => {
    (window as unknown as { __beoordelingOpen: boolean }).__beoordelingOpen = true;
  });
const groep = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('group', { name, exact: true });
const kies = (page: Page, groepNaam: string, naam: string) =>
  groep(page, groepNaam).getByRole('button', { name: naam, exact: true }).click();
const gekozen = (page: Page, naam: string) =>
  groep(page, naam).getByRole('button', { pressed: true });
const norm = (page: Page) => groep(page, 'Norm');
const voet = (page: Page) => page.locator('#f-norm-regel');

const MIX = { schoolsoort: ['Havo', 'Vwo'], jaarlaag: '3', type: 'regular', n_term: 1.3 };

/** The exam without scores as `change` makes it, and what else is seeded, in the list of toetsen. */
async function start(
  page: Page,
  change: Record<string, unknown> = {},
  poging?: Record<string, unknown>,
  meer: Record<string, unknown> = {},
): Promise<Exam> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const exam = { ...(await readMockJson<Exam>(page, file(ID))), ...MIX, ...change } as Exam;
  const herkansing = {
    ...exam,
    id: HERKANSING,
    title: `${exam.title} — HERKANSING`,
    description: 'HERKANSING',
    attempt: 2,
    parent_id: ID,
    obs_from_parent: true,
    ...poging,
  };
  await seedFiles(page, {
    [file(ID)]: exam,
    ...(poging ? { [file(HERKANSING)]: herkansing } : {}),
    ...meer,
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  return exam;
}
const bewerk = (page: Page) => examMenuItem(page, ID, 'Toets bewerken');
async function bewerkIn(page: Page, id: string): Promise<void> {
  await openStackOf(page, id);
  const menu = `[data-action="exam-menu"][data-id="${id}"][data-kind="attempt"]`;
  await examMenuPick(page, menu, 'Toets bewerken');
}

async function opslaan(page: Page): Promise<void> {
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
}
const peek = (page: Page, id = ID) => withMock(page, (m, p) => m.peek(p), file(id));
const lees = (page: Page, id = ID) => readMockJson<Exam>(page, file(id));

const CESUUR = { percentage: 60, cijfer: 5.5 };
const NIEUW = {
  taxonomie: 'obit',
  norm: { methode: 'cesuur', apart: { havo: { percentage: 50, cijfer: 5.5 }, vwo: CESUUR } },
  questions: [
    { id: 'q1', section: 'I', number: 1, max_points: 20, rtti: '', niveau: 'O' },
    { id: 'q2', section: 'I', number: 2, max_points: 17, rtti: '', niveau: 'T' },
  ],
};
const RTTI_VRAGEN = [
  { id: 'q1', section: 'I', number: 1, max_points: 20, rtti: 'R' },
  { id: 'q2', section: 'I', number: 2, max_points: 17, rtti: 'I' },
];

async function openNieuw(page: Page): Promise<void> {
  await page.locator('#btn-add-exam').click();
  await page.locator('#f-etitle').fill(NAAM);
  await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await page.locator('.jl-btn[data-jl="3"]').click();
}
async function nieuwBestand(page: Page): Promise<Exam> {
  await opslaan(page);
  const all = await withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
  return all.find((e) => e.title === NAAM)!;
}

test.describe('as the users have it: greyed', () => {
  test('nothing new can be chosen, with the pointer or the keyboard, in any of the windows', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await start(page);
    const dicht = async () => {
      const nieuw: [string, string[]][] = [
        ['Taxonomie', ['OBIT', 'Bloom', 'Geen']],
        ['Cijferbepaling', ['Cesuur', 'Goed per punt', 'Fout per punt']],
        ['Cijfers', ['Havo en vwo apart']],
      ];
      for (const [naam, keuzes] of nieuw)
        for (const keuze of keuzes) {
          const knop = groep(page, naam).getByRole('button', { name: keuze, exact: true });
          await expect(knop).toBeDisabled();
          await expect(knop).toHaveAttribute('title', /\S/);
          await knop.dispatchEvent('click');
          await knop.evaluate((b) => b.focus());
          await expect(knop).not.toBeFocused();
        }
      await expect(gekozen(page, 'Taxonomie')).toHaveText('RTTI');
      await expect(gekozen(page, 'Cijferbepaling')).toHaveText('N-term');
      await expect(gekozen(page, 'Cijfers')).toHaveText('Eén cijfer');
      await expect(norm(page).getByRole('textbox')).toHaveCount(1);
    };
    await bewerk(page);
    await dicht();
    await page.keyboard.press('Escape');
    await examMenuItem(page, ID, 'Inhaal / herkansing toevoegen');
    await dicht();
    await page.keyboard.press('Escape');
    await openNieuw(page);
    await dicht();
    await page.locator('#f-e-next').click();
    const exam = await nieuwBestand(page);
    expect(Object.keys(exam)).not.toContain('norm');
    expect(Object.keys(exam)).not.toContain('taxonomie');
    expect(errors).toEqual([]);
  });

  test('"Staat voorop" of the sectie does not choose one', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    const school = await readMockJson<{ secties: { nat: object } }>(page, 'school.json');
    const nat = { ...school.secties.nat, taxonomie: { 1023: 'obit' } };
    await start(page, {}, undefined, {
      'school.json': { ...school, secties: { ...school.secties, nat } },
    });
    await openNieuw(page);
    await expect(gekozen(page, 'Taxonomie')).toHaveText('RTTI');
  });

  for (const [naam, change] of [
    ['two marks and OBIT', NIEUW],
    ['Goed per punt', { norm: { methode: 'goed', punten: 4 } }],
    ['a damaged norm and an unknown taxonomie', { norm: { methode: 'loten' }, taxonomie: 'solo' }],
  ] as const)
    test(`a toets with ${naam} in the file shows it, and a save damages nothing`, async ({
      page,
    }) => {
      const exam = await start(page, change);
      await bewerk(page);
      for (const g of ['Taxonomie', 'Cijferbepaling'])
        for (const knop of await groep(page, g).getByRole('button', { pressed: false }).all())
          await expect(knop).toBeDisabled();
      for (const veld of await norm(page).getByRole('textbox').all())
        await expect(veld).toBeDisabled();
      const voor = await peek(page);
      await opslaan(page);
      expect(await peek(page)).toBe(voor);

      await bewerk(page);
      await page.locator('#f-etitle2').fill('Andere naam');
      await opslaan(page);
      const na = await lees(page);
      expect({ ...na, _meta: null }).toEqual({ ...exam, title: 'Andere naam', _meta: null });
    });

  test('the questions of such a toets keep the letters of its own taxonomie', async ({ page }) => {
    const errors = watchErrors(page);
    await start(page, NIEUW);
    await bewerk(page);
    await toetsTab(page, 'vragen');
    await expect(page.locator('#q-niveau-kop')).toHaveText('OBIT');
    await vraag(page, 0).getByRole('button', { name: 'I (integreren)' }).click();
    await opslaan(page);
    expect((await lees(page)).questions[0]).toEqual({ ...NIEUW.questions[0], niveau: 'I' });
    expect(errors).toEqual([]);
  });
});

test.describe('open, as in a development build', () => {
  test.beforeEach(({ page }) => openKeuzes(page));

  test('an ordinary toets that is opened and saved writes the same file', async ({ page }) => {
    await start(page);
    await bewerk(page);
    const voor = await peek(page);
    // Looking at another one and back is no change either.
    await kies(page, 'Cijferbepaling', 'Cesuur');
    await kies(page, 'Cijferbepaling', 'N-term');
    await opslaan(page);
    expect(await peek(page)).toBe(voor);
  });

  test('Toets bewerken: a cesuur, for havo and vwo apart, with what it comes to', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const exam = await start(page, { questions: RTTI_VRAGEN });
    await bewerk(page);
    await expect(norm(page)).toContainText('Voldoende vanaf');
    await kies(page, 'Cijferbepaling', 'Cesuur');
    await expect(norm(page)).toContainText('22,2 van 37 punten · voldoende vanaf 22 punten');
    await kies(page, 'Cijfers', 'Havo en vwo apart');
    await expect(gekozen(page, 'Cijfers')).toBeFocused();
    const havo = page.getByRole('textbox', { name: 'Havo Percentage' });
    await page.locator('#f-norm-havo-percentage .spin-minus').click();
    await expect(havo).toHaveValue('55%');
    // The buttons go by 5, any whole percentage can be typed (decision 71).
    await havo.fill('52');
    await havo.press('Tab');
    await expect(havo).toHaveValue('52%');
    await expect(voet(page)).toHaveText(
      /^Havo: Cesuur 52% geeft 5,5 · voldoende vanaf .+\nVwo: Cesuur 60% geeft 5,5 · voldoende vanaf 22 van 37 punten$/,
      { useInnerText: true },
    );
    await opslaan(page);
    const na = await lees(page);
    expect(na.norm).toEqual({
      methode: 'cesuur',
      apart: { havo: { percentage: 52, cijfer: 5.5 }, vwo: CESUUR },
    });
    // `n_term` stays beside it.
    expect(na.n_term).toBe(1.3);
    expect({ ...na, norm: undefined, _meta: null }).toEqual({ ...exam, _meta: null });

    // Back to the N-term with one mark: the file of before.
    await bewerk(page);
    await kies(page, 'Cijferbepaling', 'N-term');
    await kies(page, 'Cijfers', 'Eén cijfer');
    await opslaan(page);
    const terug = await lees(page);
    expect(Object.keys(terug)).not.toContain('norm');
    expect({ ...terug, _meta: null }).toEqual({ ...exam, _meta: null });
    expect(errors).toEqual([]);
  });

  test('every field of the norm says what it is (user, 2026-12-31)', async ({ page }) => {
    await start(page, { questions: RTTI_VRAGEN });
    await bewerk(page);
    const lijn = (n: number) => norm(page).locator('.norm-blok__lijn').nth(n);
    for (const naam of ['N-term', 'Goed per punt', 'Fout per punt']) {
      await kies(page, 'Cijferbepaling', naam);
      await expect(lijn(0).getByText(naam, { exact: true })).toBeVisible();
    }
    await kies(page, 'Cijferbepaling', 'N-term');
    await kies(page, 'Cijfers', 'Havo en vwo apart');
    for (const [n, niveau] of ['Havo', 'Vwo'].entries()) {
      await expect(lijn(n).getByText(niveau, { exact: true })).toBeVisible();
      await expect(lijn(n).getByText('N-term', { exact: true })).toBeVisible();
    }
  });

  test('two marks only where the mix is allowed', async ({ page }) => {
    await start(page, { jaarlaag: '4' });
    await bewerk(page);
    await expect(groep(page, 'Cijferbepaling')).toBeVisible();
    await expect(groep(page, 'Cijfers')).toHaveCount(0);
  });

  test('back to one mark warns for the overwritten cijfers, and keeps them (decision 79)', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    const dir = `${YEAR}/scores/nat`;
    const files = await withMock(page, (m, d) => m.readJsonDir(d), dir);
    const seed = Object.fromEntries(
      files.slice(0, 2).map((f) => {
        const rec = f.data as unknown as ScoreRecord;
        const apart = { havo: { cijfer: 7, berekend: 5 } };
        return [`${dir}/${f.name}`, { ...rec, overrides: { ...rec.overrides, [ID]: { apart } } }];
      }),
    );
    await start(page, NIEUW, undefined, seed);
    await bewerk(page);
    const voor = await peek(page);
    await kies(page, 'Cijfers', 'Eén cijfer');
    await page.locator('#f-esave').click();
    const vraagje = page.getByRole('alertdialog').filter({ hasText: 'per niveau overschreven' });
    await expect(vraagje).toContainText('Bij 2 leerlingen');
    await vraagje.getByRole('button', { name: 'Annuleren' }).click();
    expect(await peek(page)).toBe(voor);
    await page.locator('#f-esave').click();
    await vraagje.getByRole('button', { name: 'Doorgaan' }).click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
    expect((await lees(page)).norm).toMatchObject({ methode: 'cesuur', percentage: 50 });
    const [rel, rec] = Object.entries(seed)[0]!;
    expect((await readMockJson<ScoreRecord>(page, rel)).overrides).toEqual(rec.overrides);
  });

  test('another taxonomie asks, and clears the levels of every poging (decision 69)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await start(page, { questions: RTTI_VRAGEN }, {});
    await bewerkIn(page, HERKANSING);
    for (const knop of await groep(page, 'Taxonomie').getByRole('button').all())
      await expect(knop).toBeDisabled();
    await page.keyboard.press('Escape');

    await bewerkIn(page, ID);
    await kies(page, 'Taxonomie', 'Bloom');
    const vraagje = page.getByRole('alertdialog').filter({ hasText: 'vervallen die niveaus' });
    await expect(vraagje).toContainText('in alle pogingen');
    await vraagje.getByRole('button', { name: 'Annuleren' }).click();
    await expect(gekozen(page, 'Taxonomie')).toHaveText('RTTI');
    await kies(page, 'Taxonomie', 'Bloom');
    await vraagje.getByRole('button', { name: 'Doorgaan' }).click();
    await expect(page.locator('#f-exam-summary')).toContainText('2 vragen zonder niveau');
    await toetsTab(page, 'vragen');
    await expect(page.locator('#q-niveau-kop')).toHaveText('Bloom');
    const letters = groep(page, 'Bloom van vraag I1').getByRole('button');
    await expect(letters).toHaveText(['O', 'B', 'T', 'A', 'E', 'C']);
    await letters.nth(3).click();
    // Several at once, by the name of the taxonomie.
    await page.locator('#q-alles').check();
    await expect(page.locator('[data-bulk="niveau"]')).toHaveText('Bloom…');
    await opslaan(page);

    const zonder = RTTI_VRAGEN.map((q) => ({ ...q, rtti: '' }));
    const [origineel, poging] = [await lees(page), await lees(page, HERKANSING)];
    expect(origineel.taxonomie).toBe('bloom');
    expect(origineel.questions).toEqual([{ ...zonder[0], niveau: 'A' }, zonder[1]]);
    expect(poging.taxonomie).toBe('bloom');
    expect(poging.questions).toEqual(zonder);
    expect(errors).toEqual([]);
  });

  test('Geen has no column and no levels', async ({ page }) => {
    await start(page, { questions: RTTI_VRAGEN.map((q) => ({ ...q, rtti: '' })) });
    await bewerk(page);
    await kies(page, 'Taxonomie', 'Geen');
    await toetsTab(page, 'vragen');
    await expect(page.locator('#q-niveau-kop')).toBeHidden();
    await expect(page.locator('.q-niveau')).toHaveCount(0);
    await page.locator('#q-alles').check();
    await expect(page.locator('[data-bulk="niveau"]')).toBeHidden();
    await expect(page.locator('#f-exam-summary')).toHaveText('2 vragen · 37 punten');
  });

  test('Nieuwe toets: the default of the sectie and two marks, until the user chooses', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    const school = await readMockJson<{ secties: { nat: object } }>(page, 'school.json');
    const nat = { ...school.secties.nat, taxonomie: { 1023: 'obit' } };
    await start(page, {}, undefined, {
      'school.json': { ...school, secties: { ...school.secties, nat } },
    });
    await openNieuw(page);
    await expect(gekozen(page, 'Taxonomie')).toHaveText('OBIT');
    // A mixed class is among the groepen (decision 68).
    await expect(gekozen(page, 'Cijfers')).toHaveText('Havo en vwo apart');
    await kies(page, 'Cijferbepaling', 'Goed per punt');
    await expect(norm(page)).toContainText('volgen uit de vragen (stap 2)');
    await kies(page, 'Cijfers', 'Eén cijfer');
    await page.locator('#f-e-next').click();
    await expect(page.locator('#q-niveau-kop')).toHaveText('OBIT');
    await expect(voet(page)).toContainText('Goed per punt 2,0');
    await page.locator('.dlg-tab[data-tab="gegevens"]').click();
    await expect(gekozen(page, 'Cijferbepaling')).toHaveText('Goed per punt');
    await expect(gekozen(page, 'Cijfers')).toHaveText('Eén cijfer');
    await page.locator('#f-e-next').click();
    const exam = await nieuwBestand(page);
    expect(exam.norm).toEqual({ methode: 'goed', punten: 2 });
    expect(exam).toMatchObject({ taxonomie: 'obit', n_term: 1 });
    expect(exam.questions[0]).toMatchObject({ rtti: '', niveau: 'B' });
    expect(errors).toEqual([]);
  });

  test('Alleen totaal has no taxonomie, and its points count at once', async ({ page }) => {
    await start(page);
    await openNieuw(page);
    await page.getByRole('button', { name: 'Alleen totaal' }).click();
    await expect(groep(page, 'Taxonomie').getByRole('button', { name: 'Bloom' })).toBeDisabled();
    await kies(page, 'Cijferbepaling', 'Fout per punt');
    await kies(page, 'Cijfers', 'Eén cijfer');
    await expect(norm(page)).toContainText('van 30 punten');
    await page.locator('#f-etotal .spin-plus').click();
    await expect(norm(page)).toContainText('van 31 punten');
  });

  test('Nieuwe poging starts with the choice of the original and can have another (decision 77)', async ({
    page,
  }) => {
    await start(page, NIEUW);
    await examMenuItem(page, ID, 'Inhaal / herkansing toevoegen');
    await expect(gekozen(page, 'Cijferbepaling')).toHaveText('Cesuur');
    await expect(gekozen(page, 'Cijfers')).toHaveText('Havo en vwo apart');
    await kies(page, 'Cijfers', 'Eén cijfer');
    await page.locator('#f-resit-next').click();
    await expect(page.locator('#q-niveau-kop')).toHaveText('OBIT');
    await opslaan(page);
    const all = await withMock(
      page,
      async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
      YEAR,
    );
    const poging = all.find((e) => e.parent_id === ID)!;
    expect(poging.norm).toEqual({ methode: 'cesuur', percentage: 50, cijfer: 5.5 });
    expect(poging.taxonomie).toBe('obit');
    expect((await lees(page)).norm).toEqual(NIEUW.norm);
  });

  test('a damaged norm says so, and can be chosen again', async ({ page }) => {
    await start(page, { norm: { methode: 'goed', punten: 0 } });
    await bewerk(page);
    await expect(norm(page)).toContainText('beschadigd');
    await kies(page, 'Cijferbepaling', 'Cesuur');
    await opslaan(page);
    expect((await lees(page)).norm).toEqual({ methode: 'cesuur', ...CESUUR });
  });

  test('every option has a tooltip, on hover and on keyboard focus (decision 58)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await start(page);
    await bewerk(page);
    const tip = page.getByRole('tooltip');
    await groep(page, 'Taxonomie').getByRole('button', { name: 'OBIT' }).hover();
    await expect(tip).toContainText('Integreren: kennis verbinden in meerdere denkstappen');
    await page.locator('#f-etitle2').hover();
    await expect(tip).toBeHidden();
    await groep(page, 'Taxonomie').getByRole('button', { name: 'Geen' }).focus();
    await page.keyboard.press('Tab');
    const nterm = groep(page, 'Cijferbepaling').getByRole('button', { name: 'N-term' });
    await expect(nterm).toBeFocused();
    await expect(tip.locator('polyline')).toHaveCount(3);
    await expect(tip.locator('tbody tr').first()).toHaveText(/N = 0,5\s*2,8\s*5,0\s*7,3\s*10,0/);
    await expect(nterm).toHaveAccessibleDescription(/de helft van de punten een 5,5/);
    for (const naam of ['Cesuur', 'Goed per punt', 'Fout per punt']) {
      await page.keyboard.press('Tab');
      await expect(tip.locator('b').first()).toHaveText(naam);
      const box = (await tip.boundingBox())!;
      const { width, height } = page.viewportSize()!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
  });
});

test('a meerkeuzevraag without its opties is put right with Open vraag (intake M5.7 n4)', async ({
  page,
}) => {
  await start(page, { questions: [{ ...RTTI_VRAGEN[0], type: 'mc' }, RTTI_VRAGEN[1]] });
  await bewerk(page);
  await toetsTab(page, 'vragen');
  const type = vraag(page, 0).getByRole('combobox');
  await expect(type.locator('option:checked')).toHaveText('MC, opties onbekend');
  await type.selectOption({ label: 'Open vraag' });
  await opslaan(page);
  expect((await lees(page)).questions[0]).toEqual(RTTI_VRAGEN[0]);
});

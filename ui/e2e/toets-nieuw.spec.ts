// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe toets (step M5.7, board 152 B, M5 decisions 60, 61 and 67): the three steps, what holds its
// place until a later version, and the file it writes, which is that of the window before M5.7.

import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Exam } from '../src/domain/types';
import {
  login,
  readMockJson,
  schoolWithVakken,
  seedFiles,
  toetsTab,
  typePunten,
  vraag,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';

const NAAM = 'Vergelijking';
const WISKUNDE = 'gebr-1756713600003';

const knop = (page: Page, name: string): Locator =>
  page.getByRole('dialog').getByRole('button', { name, exact: true });
const verder = (page: Page) => page.locator('#f-e-next').click();
const tab = (page: Page, id: string) => page.locator(`.dlg-tab[data-tab="${id}"]`);

async function plus(page: Page, id: string, times: number): Promise<void> {
  for (let i = 0; i < times; i++) await page.locator(`${id} .spin-plus`).click();
}

async function openNieuw(page: Page): Promise<void> {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await page.locator('#btn-add-exam').click();
  await expect(page.locator('.dlg-title')).toHaveText('Nieuwe toets');
}

/** A new nat test for jaarlaag 3, still in step 1. */
async function nieuw(page: Page): Promise<void> {
  await login(page);
  await openNieuw(page);
  await page.locator('#f-etitle').fill(NAAM);
  await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await page.locator('.jl-btn[data-jl="3"]').click();
}

/** The new test in the file, without what differs at every save. */
async function saved(page: Page): Promise<Partial<Exam>> {
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const all = await withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
  const { id, _meta, ...rest } = all.find((e) => e.title === NAAM)!;
  expect(id).toMatch(/^toets-/);
  expect(_meta).toBeTruthy();
  return rest;
}

test('step 1 has no Aantal vragen; step 2 starts with one opgave and one vraag', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await nieuw(page);
  await expect(page.getByRole('dialog').getByText('Aantal vragen')).toHaveCount(0);
  await expect(page.locator('#f-etotal')).toBeHidden();
  await expect(page.locator('.per-btn.selected')).toHaveCount(0);
  await expect(tab(page, 'gegevens')).toHaveText('1 · Gegevens');
  for (const id of ['vragen', 'observaties']) await expect(tab(page, id)).toBeDisabled();
  await verder(page);
  await expect(page.locator('.dlg-tab--active')).toHaveText('2 · Vragen');
  await expect(page.locator('.dlg-title')).toHaveText(NAAM);
  expect(await page.locator('.q-kop__naam').allInnerTexts()).toEqual(['Opgave I']);
  expect(await page.locator('.questions-table .q-nr').allInnerTexts()).toEqual(['I1']);
  await expect(page.locator('#f-exam-summary')).toContainText('1 vraag · 2 punten');
  expect(errors).toEqual([]);
});

// What the window at 91b7b849 (before M5.7) wrote for the same input.
const BASIS = {
  title: NAAM,
  jaarlaag: '3',
  schoolsoort: ['Havo', 'Vwo'],
  vakken: ['1023'],
  groepen: ['3-nat-cluster-2025-2026', '3a-nat-2025-2026'],
  n_term: 1,
  weging_se: 1,
  periode: null,
  diagnostic: false,
  type: 'regular',
  weging: 1,
  structureMode: 'roman',
  obs_ids: [],
  subject: 'nat',
  kind: 'toets',
  volgnummer: 307,
};
const v = (n: number, section: string, number: string | number) => ({
  id: `q${n}`,
  section,
  number,
  max_points: 2,
  rtti: 'T1',
});

test.describe('the file is that of the window before M5.7', () => {
  const nummeringen = [
    ['I1 I2 II3', 'roman', [v(1, 'I', 1), v(2, 'I', 2), v(3, 'I', 3)]],
    ['1a 1b 2a', 'alpha', [v(1, '1', 'a'), v(2, '1', 'b'), v(3, '1', 'c')]],
    ['A1 A2 B3', 'alpha2', [v(1, 'A', 1)]],
    ['1 2 3', 'seq', [v(1, '', 1)]],
  ] as const;
  for (const [naam, structureMode, questions] of nummeringen) {
    test(`Nummering ${naam}`, async ({ page }) => {
      await nieuw(page);
      await knop(page, naam).click();
      await verder(page);
      for (let n = 1; n < questions.length; n++) await page.locator('#f-addq').click();
      expect(await saved(page)).toEqual({ ...BASIS, structureMode, questions });
    });
  }

  /** The fields that the PTA and the diagnostic test have in common. */
  async function velden(page: Page): Promise<void> {
    await plus(page, '#f-eweging', 2);
    await plus(page, '#f-enterm', 3);
    await page.locator('.per-btn[data-per="2"]').click();
  }

  test('PTA, with the wegingen, N-term, Periode and an observatie', async ({ page }) => {
    await nieuw(page);
    await velden(page);
    await knop(page, 'PTA').click();
    await plus(page, '#f-eweging-se', 3);
    await verder(page);
    await toetsTab(page, 'observaties');
    await page.locator('.obs-sel-btn').first().click();
    await expect(tab(page, 'observaties')).toHaveText('3 · Observaties (1)');
    expect(await saved(page)).toEqual({
      ...BASIS,
      n_term: 1.3,
      weging: 2,
      weging_se: 2.5,
      periode: '2',
      type: 'pta',
      questions: [v(1, 'I', 1)],
      obs_ids: ['obs-1756713600102'],
    });
  });

  test('Diagnostisch', async ({ page }) => {
    await nieuw(page);
    await velden(page);
    await knop(page, 'Diagnostisch').click();
    await verder(page);
    await toetsTab(page, 'observaties');
    await page.locator('.obs-sel-btn').first().click();
    expect(await saved(page)).toEqual({
      ...BASIS,
      n_term: 1.3,
      weging: 0,
      periode: '2',
      diagnostic: true,
      questions: [v(1, 'I', 1)],
      obs_ids: ['obs-1756713600102'],
    });
  });

  test('Alleen totaal', async ({ page }) => {
    await nieuw(page);
    await knop(page, 'Alleen totaal').click();
    await page.locator('#f-etotal .spin-val').fill('28');
    await page.locator('#f-etotal .spin-val').press('Tab');
    await verder(page);
    await expect(tab(page, 'vragen')).toHaveText('2 · Punten');
    await plus(page, '#f-etot-B', 4);
    const punten = (id: string, max_points: number, kind: string) => ({
      id,
      max_points,
      rtti: '',
      kind,
    });
    expect(await saved(page)).toEqual({
      ...BASIS,
      structureMode: 'total',
      questions: [punten('P', 28, 'normal'), punten('B', 4, 'bonus'), punten('D', 0, 'diag')],
    });
  });

  test('two vakken together', async ({ page }) => {
    await page.goto('/');
    const user = await readMockJson<object>(page, `gebruikers/${WISKUNDE}.json`);
    const groep = (id: string, vak: string, student_ids: string[]) => ({
      [`${YEAR}/groups/${id}.json`]: {
        id,
        name: id,
        subject: 'wi',
        vak,
        jaarlaag: '5',
        schoolsoort: ['Vwo'],
        docenten: [WISKUNDE],
        student_ids,
      },
    });
    await seedFiles(page, {
      ...(await schoolWithVakken(page, 'wi', [['1024', '1026']])),
      [`gebruikers/${WISKUNDE}.json`]: { ...user, actief: true },
      ...groep('wi-a', '1024', ['900101', '900102']),
      ...groep('wi-c', '1026', ['900103']),
    });
    await login(page, 'wi', WISKUNDE);
    await openNieuw(page);
    await page.locator('#f-etitle').fill(NAAM);
    await page.locator('.jl-btn[data-jl="5"]').click();
    await page.locator('.ss-btn[data-ss="Vwo"]').click();
    // The missing field: the message, and the focus on the first vak that can be chosen.
    await verder(page);
    await expect(page.locator('.toast').last()).toContainText('vak');
    await expect(page.locator('.vak-btn:enabled').first()).toBeFocused();
    await page.locator('.vak-btn[data-vak="1024"]').click();
    await page.locator('.vak-btn[data-vak="1026"]').click();
    await expect(page.locator('.vak-field')).toContainText(
      'één vak; wiskunde A & wiskunde C kunnen samen',
    );
    await velden(page);
    await verder(page);
    expect(await saved(page)).toEqual({
      ...BASIS,
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      vakken: ['1024', '1026'],
      groepen: ['wi-a', 'wi-c'],
      n_term: 1.3,
      weging: 2,
      periode: '2',
      questions: [v(1, 'I', 1)],
      subject: 'wi',
      volgnummer: 501,
    });
  });
});

test('Taxonomie and Cesuur hold their place: off, with the reason', async ({ page }) => {
  await login(page);
  await openNieuw(page);
  const dialog = page.getByRole('dialog');
  const later = 'Komt in een volgende versie';
  const taxonomie = dialog.getByRole('group', { name: 'Taxonomie' });
  await expect(taxonomie.getByRole('button', { pressed: true })).toHaveText('RTTI');
  const cijfer = dialog.getByRole('group', { name: 'Cijferbepaling' });
  await expect(cijfer.getByRole('button', { pressed: true })).toHaveText('N-term');
  for (const uit of [
    ...(await taxonomie.getByRole('button').all()).slice(1),
    cijfer.getByRole('button', { name: 'Cesuur' }),
  ]) {
    await expect(uit).toBeDisabled();
    await expect(uit).toHaveAttribute('title', later);
  }
  await expect(taxonomie.getByRole('button')).toHaveText(['RTTI', 'OBIT', 'Bloom', 'Geen']);
  for (const id of ['#f-ecesuur-1', '#f-ecesuur-2']) {
    await expect(page.locator(`${id} .spin-val`)).toBeDisabled();
    await expect(page.locator(`${id} .spin-plus`)).toBeDisabled();
  }
  await expect(dialog.getByTitle(later).filter({ has: page.locator('#f-ecesuur-1') })).toHaveCount(
    1,
  );
});

test('back to step 1 keeps the questions, points and observaties; another numbering counts again', async ({
  page,
}) => {
  await nieuw(page);
  await verder(page);
  await page.locator('#f-addq').click();
  await page.locator('#f-addo').click();
  await typePunten(page, 1, 5);
  await toetsTab(page, 'observaties');
  await page.locator('.obs-sel-btn').first().click();

  await tab(page, 'gegevens').click();
  await expect(page.locator('.dlg-title')).toHaveText('Nieuwe toets');
  await expect(page.locator('#f-etitle')).toHaveValue(NAAM);
  await expect(page.locator('.jl-btn.selected')).toHaveText('3');
  await expect(page.locator('#groepen-voet')).toContainText('2 groepen');
  // By way of "Alleen totaal", which has its own points.
  await knop(page, 'Alleen totaal').click();
  await verder(page);
  await plus(page, '#f-etot-D', 2);
  await tab(page, 'gegevens').click();
  await knop(page, '1a 1b 2a').click();
  await verder(page);
  expect(await page.locator('.questions-table .q-nr').allInnerTexts()).toEqual(['1a', '1b', '2']);
  await expect(tab(page, 'observaties')).toHaveText('3 · Observaties (1)');
  await tab(page, 'gegevens').click();
  await knop(page, 'Alleen totaal').click();
  await verder(page);
  await expect(page.locator('#f-etot-D .spin-val')).toHaveValue('2');
  await tab(page, 'gegevens').click();
  await knop(page, '1a 1b 2a').click();
  await verder(page);
  expect(await saved(page)).toEqual({
    ...BASIS,
    structureMode: 'alpha',
    questions: [v(1, '1', 'a'), { ...v(2, '1', 'b'), max_points: 5 }, v(3, '2', 'a')],
    obs_ids: [expect.any(String)],
  });
});

test('by way of "1 2 3" the opgaven come back, also with a question added there', async ({
  page,
}) => {
  await nieuw(page);
  await verder(page);
  await page.locator('#f-addo').click();
  await page.locator('#f-addo').click();
  await tab(page, 'gegevens').click();
  await knop(page, '1 2 3').click();
  await verder(page);
  const nummers = page.locator('.questions-table .q-nr');
  await expect(nummers).toHaveText(['1', '2', '3']);
  await page.locator('#f-addq').click();
  await tab(page, 'gegevens').click();
  await knop(page, 'I1 I2 II3').click();
  await verder(page);
  await expect(nummers).toHaveText(['I1', 'II2', 'III3', 'III4']);
});

test('Weging comes back after Diagnostisch, also by way of step 2', async ({ page }) => {
  await nieuw(page);
  await plus(page, '#f-eweging', 4);
  await knop(page, 'Diagnostisch').click();
  await verder(page);
  await tab(page, 'gegevens').click();
  await expect(page.locator('#f-eweging .spin-val')).toHaveValue('0');
  await knop(page, 'Toets').click();
  await expect(page.locator('#f-eweging .spin-val')).toHaveValue('3');
});

test('a missing field at Verder: the message, and the focus on the field', async ({ page }) => {
  await login(page);
  await openNieuw(page);
  const mist = async (text: string, field: string) => {
    await verder(page);
    await expect(page.locator('.toast').last()).toHaveText(text);
    await expect(page.locator(field).first()).toBeFocused();
  };
  await mist('Vul alle velden in.', '#f-etitle');
  await page.locator('#f-etitle').fill(NAAM);
  await mist('Selecteer een schoolsoort.', '.ss-btn:enabled');
  await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await mist('Selecteer een jaarlaag.', '.jl-btn:enabled');
  await page.locator('.jl-btn[data-jl="3"]').click();
  // Without a group Verder is off, as before.
  await page.getByRole('dialog').getByRole('button', { name: 'Niets' }).click();
  await expect(page.locator('#f-e-next')).toBeDisabled();
});

test('Schoolsoort: a combination without groups in the jaarlaag is off, with the reason', async ({
  page,
}) => {
  await login(page);
  await openNieuw(page);
  const samen = page.locator('.ss-btn[data-ss="Havo+Vwo"]');
  await expect(samen).toHaveText('Havo / vwo');
  await page.locator('.jl-btn[data-jl="6"]').click();
  await expect(samen).toBeDisabled();
  await expect(samen).toHaveAttribute('title', 'Geen havo / vwo-groepen in jaarlaag 6');
  await page.locator('.jl-btn[data-jl="3"]').click();
  await samen.click();
  await expect(samen).toHaveAttribute('aria-pressed', 'true');
  // One choice: another schoolsoort takes its place.
  await page.locator('.ss-btn[data-ss="Vwo"]').click();
  await expect(samen).toHaveAttribute('aria-pressed', 'false');
});

test('closing asks: in step 1 once something is filled in, from step 2 always', async ({
  page,
}) => {
  await login(page);
  await openNieuw(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg-backdrop')).toBeHidden();

  const vraagt = async () => {
    await page.keyboard.press('Escape');
    const ask = page.locator('.dlg--confirm');
    await expect(ask).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask).toBeHidden();
  };
  await openNieuw(page);
  await page.locator('#f-etitle').fill(NAAM);
  await vraagt();
  await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await page.locator('.jl-btn[data-jl="3"]').click();
  await verder(page);
  await vraagt();
  await tab(page, 'gegevens').click();
  await vraagt();
});

test('a multiple-choice question in a new test asks about Maatwerk 1.5 first', async ({ page }) => {
  await nieuw(page);
  await verder(page);
  await vraag(page, 0).getByRole('combobox').selectOption('MC 4 opties');
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(vraag(page, 0)).toBeVisible();
  await page.locator('#f-esave').click();
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe poging and Verzamelkaart bewerken (step M5.7f, M5 decisions 60, 67 and 70): blank questions
// as before, or those of the original in full, and Soort as one choice.

import { expect, test, type Page } from '@playwright/test';
import type { Exam } from '../src/domain/types';
import {
  examMenuItem,
  examMenuPick,
  login,
  openStackOf,
  readMockJson,
  seedFiles,
  toetsTab,
  typePunten,
  vraag,
  withMock,
  YEAR,
} from './helpers';
import { EXAMS } from './grid-driver';
import { PO_ID, poSeed } from './po-seed';

const H2 = EXAMS.h2;
/** Without scores: its questions can be replaced. */
const LEEG = EXAMS.empty;
const file = (id: string) => `${YEAR}/exams/${id}.json`;
const read = (page: Page, id = H2) => readMockJson<Exam>(page, file(id));
const overnemen = (page: Page) =>
  page.getByRole('checkbox', { name: 'Vragen van het origineel overnemen', exact: true });

/** What an exam of 1.5 can hold: MC, onderwerpen, bonus, and an opgave that is skipped. */
const VRAGEN = [
  { id: 'q1', section: 'I', number: 1, max_points: 4, rtti: 'R', onderwerpen: ['o-a', 's-b'] },
  { id: 'q3', section: 'I', number: 2, max_points: 1, rtti: 'T2', type: 'mc', opties: 4 },
  { id: 'q4', section: 'III', number: 3, max_points: 5, rtti: 'I', kind: 'bonus' },
  { id: 'q9', section: 'III', number: 4, max_points: 2, rtti: 'T1', kind: 'diag' },
];

/** Nieuwe poging of `id`, or of the exam without scores with `questions`. */
async function open(page: Page, questions?: object[]): Promise<Exam> {
  const id = questions ? LEEG : H2;
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const stored = await read(page, id);
  const original = questions ? { ...stored, questions } : stored;
  await seedFiles(page, { [file(id)]: original });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, id, 'Inhaal / herkansing toevoegen');
  await expect(page.locator('#f-resit-next')).toBeVisible();
  return original as Exam;
}

async function saved(page: Page, van = H2): Promise<Partial<Exam>> {
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const all = await withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
  const { id, _meta, ...rest } = all.find((e) => e.parent_id === van)!;
  expect(id).toMatch(/^toets-/);
  expect(_meta).toMatchObject({ rev: 1 });
  return rest;
}

test('without overnemen: blank questions, and the file is that of the window before M5.7', async ({
  page,
}) => {
  await open(page);
  await expect(overnemen(page)).not.toBeChecked();
  await expect(page.locator('#f-resit-num .spin-val')).toHaveValue('10');
  await expect(page.locator('.attempt-from-original')).toHaveText(
    /Jaarlaag 3\s*Periode 2\s*Weging 2\s*Weging SE 2\s*van het origineel/,
  );
  await page.locator('#f-resit-next').click();
  // The order of Toets bewerken, but it opens on the questions.
  await expect(page.locator('.dlg-tab')).toHaveText([
    'Gegevens en groepen',
    'Vragen',
    /^Observaties/,
  ]);
  await expect(page.locator('.dlg-tab--active')).toHaveText('Vragen');
  // The fields of the family are locked, the observaties are those of the original.
  await toetsTab(page, 'gegevens');
  const form = page.locator('.exam-gegevens');
  await expect(form.locator('.exam-vast__uitleg').first()).toContainText('via de verzamelkaart');
  await expect(form.locator('.soort-btn:enabled, .per-btn:enabled')).toHaveCount(0);
  await expect(form.locator('#f-enterm2 .spin-val')).toBeEnabled();
  await toetsTab(page, 'observaties');
  await expect(page.locator('#f-obs-locked .exam-obs-chip--locked')).toHaveCount(3);
  // What the window at 91b7b849 wrote for the same input.
  expect(await saved(page)).toEqual({
    title: 'Toets H2 — INHAAL',
    jaarlaag: '3',
    schoolsoort: ['Havo', 'Vwo'],
    n_term: 0,
    weging: 2,
    periode: '2',
    type: 'pta',
    structureMode: 'roman',
    questions: Array.from({ length: 10 }, (_, i) => ({
      id: `q${i + 1}`,
      section: 'I',
      number: i + 1,
      max_points: 2,
      rtti: 'T1',
    })),
    obs_ids: ['obs-1756713600100', 'obs-1756713600101', 'obs-1756713600102'],
    subject: 'nat',
    vakken: ['1023'],
    kind: 'toets',
    diagnostic: false,
    groepen: [`3a-nat-${YEAR}`, `3-nat-cluster-${YEAR}`],
    volgnummer: 302,
    description: 'INHAAL',
    attempt: 2,
    parent_id: H2,
    obs_from_parent: true,
  });
});

test('overnemen: every question comes along in full, and the original stays as it is', async ({
  page,
}) => {
  await open(page, VRAGEN);
  const before = await withMock(page, (m, f) => m.peek(f), file(LEEG));
  // The choice of before the tick comes back when it is taken off.
  const seq = page.getByRole('button', { name: '1 2 3', exact: true });
  await seq.click();
  await overnemen(page).check();
  await expect(page.locator('.num-btn.selected')).toHaveText('I1 I2 II3');
  await expect(seq).toBeDisabled();
  await expect(page.getByTitle('De nummering komt mee met de vragen')).toBeVisible();
  await expect(page.locator('#f-resit-num')).toBeHidden();
  await overnemen(page).uncheck();
  await expect(page.locator('.num-btn.selected')).toHaveText('1 2 3');
  await expect(page.locator('#f-resit-num')).toBeVisible();
  await overnemen(page).check();
  await page.locator('#f-resit-next').click();

  expect(await page.locator('.questions-table .q-nr').allInnerTexts()).toEqual([
    'I1',
    'I2',
    'III3',
    'III4',
  ]);
  await expect(page.locator('.dlg-title')).toHaveText('Nieuwe poging');
  const attempt = await saved(page, LEEG);
  expect(attempt.questions).toEqual(VRAGEN);
  expect(attempt.structureMode).toBe('roman');
  expect(await withMock(page, (m, f) => m.peek(f), file(LEEG))).toBe(before);
});

test('overnemen: a copied question can change without touching the original', async ({ page }) => {
  const { questions } = await open(page);
  await overnemen(page).check();
  await page.locator('#f-resit-next').click();
  await typePunten(page, 0, 9);
  const attempt = await saved(page);
  expect(attempt.questions).toEqual([{ ...questions[0], max_points: 9 }, ...questions.slice(1)]);
  expect((await read(page)).questions).toEqual(questions);
});

test('the first multiple-choice question in a new poging asks about Maatwerk 1.5', async ({
  page,
}) => {
  await open(page);
  await page.locator('#f-resit-next').click();
  await vraag(page, 0).getByRole('combobox').selectOption('MC 4 opties');
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(ask).toContainText('Deze toets heeft een meerkeuzevraag.');
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('#f-esave')).toBeEnabled();
  const pogingen = () =>
    withMock(
      page,
      async (m, [year, van]) =>
        ((await m.readAllJson(`${year}/exams`)) as unknown as Exam[]).filter(
          (e) => e.parent_id === van,
        ).length,
      [YEAR, H2] as const,
    );
  expect(await pogingen()).toBe(0);
  await page.locator('#f-esave').click();
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  expect(await pogingen()).toBe(1);
});

test('the onderwerpen of a question stay with it in Toets bewerken; a new question has none', async ({
  page,
}) => {
  await open(page, VRAGEN);
  await page.keyboard.press('Escape');
  await examMenuItem(page, LEEG, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  await vraag(page, 0).getByRole('combobox').selectOption('MC 3 opties');
  await vraag(page, 0).getByRole('button', { name: 'Bonus' }).click();
  await page.locator('#f-addq').click();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const { questions } = await read(page, LEEG);
  expect(questions[0]).toEqual({ ...VRAGEN[0], kind: 'bonus', type: 'mc', opties: 3 });
  expect(questions).toHaveLength(5);
  expect(questions[4]).not.toHaveProperty('onderwerpen');
});

test('Verzamelkaart of a PO: the first soort is called PO', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const files = await poSeed(page, { po: true });
  const po = files[file(PO_ID)] as Exam;
  await seedFiles(page, {
    ...files,
    [file('po-herkansing')]: {
      ...po,
      id: 'po-herkansing',
      title: `${po.title} — HERKANSING`,
      description: 'HERKANSING',
      attempt: 2,
      parent_id: PO_ID,
    },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await openStackOf(page, PO_ID);
  await examMenuPick(
    page,
    `[data-action="exam-menu"][data-id="${PO_ID}"][data-kind="summary"]`,
    'Verzamelkaart bewerken',
  );
  await expect(
    page.getByRole('dialog').getByRole('group', { name: 'Soort' }).getByRole('button'),
  ).toHaveText(['PO', 'PTA', 'Diagnostisch']);
});

test('Verzamelkaart: a family with something of 1.5 asks about Maatwerk 1.5 first', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const stored = await read(page, LEEG);
  // Only the attempt has it, and the older `school.json` was put back after it.
  const school = await readMockJson(page, 'school.json');
  await seedFiles(page, {
    [file('leeg-herkansing')]: {
      ...stored,
      id: 'leeg-herkansing',
      title: `${stored.title} — HERKANSING`,
      description: 'HERKANSING',
      attempt: 2,
      parent_id: LEEG,
      questions: VRAGEN,
    },
    'school.json': school,
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await openStackOf(page, LEEG);
  await examMenuPick(
    page,
    `[data-action="exam-menu"][data-id="${LEEG}"][data-kind="summary"]`,
    'Verzamelkaart bewerken',
  );
  await page.locator('#f-sum-naam').fill('Andere naam');
  await page.locator('#f-sum-save').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('#f-sum-save')).toBeEnabled();
  expect((await read(page, LEEG)).title).toBe(stored.title);
  await page.locator('#f-sum-save').click();
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  expect((await read(page, LEEG)).title).toBe('Andere naam');
});

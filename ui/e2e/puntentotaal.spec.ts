// SPDX-License-Identifier: AGPL-3.0-or-later

// "Alleen puntentotaal" exams (step 47, F-37, decision 99): Nieuwe toets, Toets bewerken and
// Nieuwe poging.

import { expect, test, type Page } from '@playwright/test';
import {
  cell,
  gridTable,
  headerTexts,
  pasteText,
  select,
  storedScores,
  studentIdOf,
  typeInto,
} from './grid-driver';
import {
  examMenuItem,
  examMenuPick,
  login,
  seedFiles,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';

interface Question {
  id: string;
  max_points: number;
  rtti: string;
  kind?: string;
}

interface Exam {
  id: string;
  title: string;
  parent_id?: string;
  subject?: string;
  structureMode?: string;
  questions: Question[];
  obs_ids?: string[];
  [key: string]: unknown;
}

const PT = 'nat-puntentoets';

/** A folder for screenshots of the modals (design check by hand). */
const SHOTS = process.env.PUNTENTOTAAL_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS)
    await page
      .locator('.dlg')
      .last()
      .screenshot({ path: `${SHOTS}/${name}.png` });
};

const pbd = (p: number, b: number, d: number): Question[] => [
  { id: 'P', max_points: p, rtti: '', kind: 'normal' },
  { id: 'B', max_points: b, rtti: '', kind: 'bonus' },
  { id: 'D', max_points: d, rtti: '', kind: 'diag' },
];

async function toetsen(page: Page) {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await expect(page.locator('#screen-toetsen')).toBeVisible();
}

async function readExams(page: Page): Promise<Exam[]> {
  return withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
}

/** A total exam (P 28, B 4, D 0) made from a fixture nat test, optionally with a score. */
async function seedTotalExam(
  page: Page,
  score?: Record<string, number>,
  keepObs = false,
): Promise<Exam> {
  // Wait for the start screen: WebKit logs "Importing a module script failed." when the login's
  // navigation aborts a page still importing app.js (as po-seed.ts poSeed).
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const base = (await readExams(page)).find(
    (e) => !e.parent_id && e.subject === 'nat' && (!keepObs || e.obs_ids?.length),
  )!;
  const exam: Exam = {
    ...base,
    id: PT,
    title: 'Puntentoets H3',
    structureMode: 'total',
    questions: pbd(28, 4, 0),
    obs_ids: keepObs ? (base.obs_ids ?? []) : [],
    opdrachtenVraag: [],
  };
  delete exam._meta;
  const files: Record<string, unknown> = { [`${YEAR}/exams/${PT}.json`]: exam };
  if (score) {
    // A student of the year: the editor reads the highest score over the year's students.
    const student = await withMock(
      page,
      async (m, year) => {
        const list = (await m.readJson(`${year}/students-${year}.json`)) as {
          students: { id: string }[];
        };
        const id = list.students[0]!.id;
        const rel = `${year}/scores/nat/${id}.json`;
        return { rel, record: ((await m.readJson(rel)) ?? {}) as { scores?: object } };
      },
      YEAR,
    );
    files[student.rel] = {
      ...student.record,
      scores: { ...student.record.scores, [PT]: score },
    };
  }
  await seedFiles(page, files);
  return exam;
}

async function pickStructure(page: Page, host: string, value: string) {
  await page.locator(`${host} .csel-trigger`).click();
  await page.locator(`${host} .csel-option[data-value="${value}"]`).click();
}

const field = (page: Page, id: string) => page.locator(`#${id}`).locator('xpath=..');

test.describe('Alleen puntentotaal (F-37)', () => {
  test('Nieuwe toets: Puntentotaal instead of Aantal vragen, then P, B, D in one row', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);
    await toetsen(page);
    await page.locator('#btn-add-exam').click();
    await expect(field(page, 'f-enum')).toBeVisible();
    await expect(field(page, 'f-etotal')).toBeHidden();

    await pickStructure(page, '#f-struct-host', 'total');
    await expect(page.locator('#f-struct-host .csel-label')).toHaveText(
      'Alleen puntentotaal (geen losse opgaven en vragen)',
    );
    await expect(field(page, 'f-enum')).toBeHidden();
    await expect(field(page, 'f-etotal')).toBeVisible();
    await page.locator('#f-etotal .spin-val').fill('28');
    await page.locator('#f-etotal .spin-val').press('Tab');

    await shot(page, '1-nieuwe-toets');
    await page.locator('#f-etitle').fill('Puntentoets H4');
    await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
    await page.locator('.jl-btn[data-jl="3"]').click();
    await page.locator('#f-e-next').click();

    // Step 2: three steppers instead of the question table; top row and summary stay.
    await expect(page.locator('.dlg-tab--active')).toHaveText('2 · Vragen');
    await expect(page.locator('.questions-table')).toHaveCount(0);
    await expect(page.locator('#f-addq')).toHaveCount(0);
    const row = page.locator('#f-total-points');
    await expect(row.locator('label')).toHaveText(['Puntentotaal', 'Bonuspunten', 'Diag. punten']);
    await expect(page.locator('#f-etot-P .spin-val')).toHaveValue('28');
    await expect(page.locator('#f-etitle2')).toHaveValue('Puntentoets H4');
    await expect(page.locator('#f-exam-summary')).toHaveText('28 punten');
    for (let i = 0; i < 4; i++) await page.locator('#f-etot-B .spin-plus').click();
    await expect(page.locator('#f-exam-summary')).toHaveText('28 punten (+4 bonus)');
    await shot(page, '2-vragen');
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();

    const saved = (await readExams(page)).find((e) => e.title === 'Puntentoets H4')!;
    expect(saved.structureMode).toBe('total');
    expect(saved.questions).toEqual(pbd(28, 4, 0));
    const school = await withMock(page, (m) => m.readJson('school.json'));
    expect((school as { minAppVersion?: string }).minAppVersion).toBe('1.3.0');
    expect(errors).toEqual([]);
  });

  test('Toets bewerken: a maximum stops at a score entered and a change asks first', async ({
    page,
  }) => {
    await seedTotalExam(page, { P: 20, B: 3 });
    await login(page);
    await toetsen(page);
    await examMenuPick(
      page,
      `[data-action="exam-menu"][data-id="${PT}"][data-kind="solo"]`,
      'Toets bewerken',
    );
    await expect(page.locator('#f-etot-P .spin-val')).toHaveValue('28');
    // Below the highest score entered (20): the stepper stops there and says why.
    await page.locator('#f-etot-P .spin-val').fill('10');
    await page.locator('#f-etot-P .spin-val').press('Tab');
    await expect(page.locator('#f-etot-P .spin-val')).toHaveValue('20');
    await expect(page.locator('#f-etot-P').locator('xpath=../..')).toHaveAttribute(
      'title',
      /score van 20/,
    );
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg--confirm')).toContainText('veranderen de cijfers');
    await page.locator('.dlg--confirm .btn--primary').click();
    await expect(page.locator('#f-esave')).toBeHidden();
    const saved = (await readExams(page)).find((e) => e.id === PT)!;
    expect(saved.questions).toEqual(pbd(20, 4, 0));
  });

  test("Nieuwe poging of a total exam starts total with the original's points", async ({
    page,
  }) => {
    await seedTotalExam(page);
    await login(page);
    await toetsen(page);
    await examMenuPick(
      page,
      `[data-action="exam-menu"][data-id="${PT}"][data-kind="solo"]`,
      'Inhaal / herkansing toevoegen',
    );
    await expect(page.locator('#f-resit-struct-host .csel-label')).toHaveText(
      'Alleen puntentotaal (geen losse opgaven en vragen)',
    );
    await expect(field(page, 'f-resit-num')).toBeHidden();
    await expect(page.locator('#f-resit-total .spin-val')).toHaveValue('28');
    await shot(page, '3-nieuwe-poging');
    await page.locator('#f-resit-next').click();
    await expect(page.locator('#f-etot-B .spin-val')).toHaveValue('4');
    await page.locator('#f-esave').click();
    await expect(page.locator('#f-esave')).toBeHidden();
    const resit = (await readExams(page)).find((e) => e.parent_id === PT)!;
    expect(resit.structureMode).toBe('total');
    expect(resit.questions).toEqual(pbd(28, 4, 0));
  });

  test('a resit of a total exam may pick a numbering instead', async ({ page }) => {
    await seedTotalExam(page);
    await login(page);
    await toetsen(page);
    await examMenuPick(
      page,
      `[data-action="exam-menu"][data-id="${PT}"][data-kind="solo"]`,
      'Inhaal / herkansing toevoegen',
    );
    await pickStructure(page, '#f-resit-struct-host', 'seq');
    await expect(field(page, 'f-resit-num')).toBeVisible();
    await expect(field(page, 'f-resit-total')).toBeHidden();
    await page.locator('#f-resit-next').click();
    await expect(page.locator('.questions-table')).toBeVisible();
    await page.locator('#f-esave').click();
    await expect(page.locator('#f-esave')).toBeHidden();
    const resit = (await readExams(page)).find((e) => e.parent_id === PT)!;
    expect(resit.structureMode).toBe('seq');
    expect(resit.questions.every((q) => q.rtti === 'T1')).toBe(true);
  });
});

test.describe('score modal of a total exam (F-37)', () => {
  // #, Naam, P, B, D, spacer, Totaal, Cijfer: no RTTI columns.
  const COL = { P: 2, B: 3, D: 4, totaal: 6, cijfer: 7 };

  test('columns P, B, D with their points; no RTTI header or columns', async ({ page }) => {
    const errors = watchErrors(page);
    await seedTotalExam(page);
    await login(page);
    await toetsen(page);
    await examMenuItem(page, PT, 'Scores invoeren');
    await expect(gridTable(page)).toBeVisible();
    const h = await headerTexts(page);
    expect(h.slice(2, 5)).toEqual(['28pP', '4pB', '0pD']);
    expect(h.slice(COL.totaal)).toEqual(['Totaal', 'Cijfer']);
    await expect(gridTable(page).locator('.hdr-rtti')).toHaveCount(0);
    await expect(gridTable(page).locator('.sc-pct-key')).toHaveCount(0);
    await shot(page, '4-scores');
    expect(errors).toEqual([]);
  });

  test('typing, keyboard and paste save P, B, D; a row is complete with P', async ({ page }) => {
    await seedTotalExam(page);
    await login(page);
    await toetsen(page);
    await examMenuItem(page, PT, 'Scores invoeren');
    await expect(gridTable(page)).toBeVisible();
    const info = page.locator('.dlg .sc-group-info').first();

    await typeInto(page, 0, COL.P, '20');
    await expect(cell(page, 0, COL.totaal)).toHaveText('20 / 28');
    // Only P entered: complete (bonus and diag. points may stay empty).
    await expect(cell(page, 0, 1)).not.toHaveClass(/sc-name--/);
    await typeInto(page, 0, COL.B, '3');
    await expect(cell(page, 0, COL.totaal)).toHaveText('23 / 28');
    // Arrow keys move from B to D (max 0 here); D counts in nothing.
    await select(page, 0, COL.B);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('0');
    await page.keyboard.press('Enter');
    await expect(cell(page, 0, COL.totaal)).toHaveText('23 / 28');
    const first = await studentIdOf(page, 0);
    await expect.poll(() => storedScores(page, first, PT)).toEqual({ P: 20, B: 3, D: 0 });

    // Paste a row: P and B.
    await select(page, 1, COL.P);
    await pasteText(page, '14	2');
    const second = await studentIdOf(page, 1);
    await expect.poll(() => storedScores(page, second, PT)).toEqual({ P: 14, B: 2 });
    await expect(cell(page, 1, COL.cijfer)).not.toHaveText('');

    // Only B: P missing, so not complete.
    await typeInto(page, 2, COL.B, '1');
    await expect(info).toContainText('nog niet compleet');
  });
});

test.describe('exam overview of a total exam (F-37, step 47b)', () => {
  test('Vraaganalyse and RTTI-analyse are greyed with a reason; Resultaten has no RTTI', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await seedTotalExam(page, { P: 20, B: 2 });
    await login(page);
    await toetsen(page);
    await examMenuItem(page, PT, 'Overzicht openen');
    const d = page.locator('.dlg').last();
    await expect(d.locator('.xo-table')).toBeVisible();
    for (const tab of ['vraaganalyse', 'rtti-analyse']) {
      const btn = d.locator(`.dlg-tab[data-tab="${tab}"]`);
      await expect(btn).toBeDisabled();
      await expect(btn).toHaveAttribute('title', /alleen een puntentotaal/);
    }
    await expect(d.locator('.xo-col-rtti')).toHaveCount(0);
    await expect(d.locator('.xo-table .ov-row', { hasText: '22 / 28' }).first()).toBeVisible();
    // The other tabs work.
    for (const tab of ['cijferverdeling', 'boxplots', 'observaties']) {
      await d.locator(`.dlg-tab[data-tab="${tab}"]`).click();
      await expect(d.locator(`#tab-${tab} .skel-region`)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});

test('Opdrachten genereren of a total exam has no question cards (decision 99)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  // With the fixture test's observaties: without any the menu item is off.
  const ex = await seedTotalExam(page, { P: 20 }, true);
  expect(ex.obs_ids?.length).toBeGreaterThan(0);
  await login(page);
  await toetsen(page);
  await examMenuItem(page, PT, 'Opdrachten genereren');
  const d = page.locator('.dlg').last();
  await expect(d.locator('[data-action="og-cijfer-add"]')).toBeVisible();
  await expect(d.locator('[data-action="og-vraag-add"]')).toHaveCount(0);
  await expect(d.locator('.og-vraag-list > *')).toHaveCount(0);
  expect(errors).toEqual([]);
});

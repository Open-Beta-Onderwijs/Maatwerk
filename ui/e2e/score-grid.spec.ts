// SPDX-License-Identifier: AGPL-3.0-or-later

// The score grid against its behaviour spec (docs/specs/score-grid.md, ids
// G..). Written against Handsontable first; the own grid (Step 3b) passes the
// same tests (only e2e/grid-driver.ts changed). The new grid fixes U2, U4 and
// U19, which were pinned here as known failures on Handsontable.

import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  EXAMS,
  cell,
  copySelection,
  cutSelection,
  gridTable,
  header,
  headerTexts,
  isMarkedUnsaved,
  openGrid,
  pasteText,
  rows,
  select,
  selected,
  storedScores,
  studentIdOf,
  typeInto,
} from './grid-driver';
import {
  TEACHER,
  YEAR,
  chooseVak,
  enterPin,
  examMenuItem,
  login,
  logout,
  openExamMenu,
  openStackOf,
  readMockJson,
  seedFiles,
  withMock,
} from './helpers';
import { screen } from './views';

// Column indices. Lege toets: 3 questions, no observaties.
const E = { q1: 2, q2: 3, q3: 4, totaal: 6, cijfer: 7, columns: 13 };
// Toets H2: 10 questions, 3 observaties.
const H2 = { q1: 2, q10: 11, obs1: 13, obs3: 15, totaal: 17, cijfer: 18, columns: 24 };

const bg = (page: Page, row: number, col: number) =>
  cell(page, row, col).evaluate((td) => getComputedStyle(td).backgroundColor);

async function storedObservations(page: Page, studentId: string, examId: string) {
  const rec = await readMockJson<{ observations?: Record<string, string[]> } | null>(
    page,
    `${YEAR}/scores/nat/${studentId}.json`,
  );
  return rec?.observations?.[examId] ?? [];
}

test.describe('layout', () => {
  // M5.1c: at the smallest window (900 px) the badge was partly behind the "?" button.
  for (const width of [900, 1000]) {
    test(`the badge and the header buttons do not overlap at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      const path = `${YEAR}/exams/${EXAMS.h2}.json`;
      await page.goto('/');
      const exam = await readMockJson<Record<string, unknown>>(page, path);
      await seedFiles(page, { [path]: { ...exam, volgnummer: 101 } });
      await openGrid(page, EXAMS.h2);
      const dlg = page.locator('.dlg.modal-scores');
      const badge = dlg.locator('.dlg-head-text .test-badge');
      await expect(badge).toHaveText('HV101');
      const box = async (l: Locator) => (await l.boundingBox())!;
      const [b, help, close, modal] = [
        await box(badge),
        await box(dlg.locator('#sc-help')),
        await box(dlg.getByRole('button', { name: 'Sluiten' })),
        await box(dlg),
      ];
      const apart =
        b.x + b.width <= help.x || b.y + b.height <= help.y || b.y >= help.y + help.height;
      expect(apart, `badge ${JSON.stringify(b)}, help ${JSON.stringify(help)}`).toBe(true);
      expect(close.x + close.width).toBeLessThanOrEqual(modal.x + modal.width);
      // The name keeps room for a few words.
      expect((await box(dlg.locator('.sc-exam-name'))).width).toBeGreaterThan(60);
    });
  }

  test('G01 columns', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const h = await headerTexts(page);
    expect(h).toHaveLength(E.columns);
    expect(h.slice(0, 2)).toEqual(['#', 'Naam']);
    expect(h[E.totaal]).toBe('Totaal');
    expect(h[E.cijfer]).toBe('Cijfer');
    expect(h.slice(-4)).toEqual(['R%', 'T1%', 'T2%', 'I%']);
  });

  test('G01 observatie columns and G03 headers', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const h = await headerTexts(page);
    expect(h).toHaveLength(H2.columns);
    expect(h[H2.q1]).toMatch(/^\w+\s*\d+p/); // RTTI tag + points
    await expect(header(page).locator('[title$="(F1)"]')).toHaveCount(1);
    await expect(header(page).locator('[title$="(F3)"]')).toHaveCount(1);
  });

  test('G04 summary rows', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const n = await rows(page).count();
    await expect(cell(page, n - 2, 1)).toHaveText('Gemiddelde');
    await expect(cell(page, n - 1, 1)).toHaveText('Standaarddeviatie');
    // Decision 29: the average row counts the ticked observaties (user, step 25 visual check).
    const ticked = await rows(page)
      .locator(`td:nth-child(${H2.obs1 + 1}) input:checked`)
      .count();
    await expect(cell(page, n - 2, H2.obs1)).toHaveText(String(ticked));
  });

  test('decision 29: the GEMIDDELDE row of the tiny fixture example (review 25 m6)', async ({
    page,
  }) => {
    // The example written in the decision: Toets H1, 3a nat (8 students).
    // "Toets H1 Krachten & Énergie" (the fixture's slug drops the É) has resits: its own card
    // sits in the stack, behind the Verzamelkaart that shares its id.
    const id = `nat-toets-h1-krachten-nergie-${YEAR}`;
    await login(page);
    await screen(page, 'toetsen');
    await openStackOf(page, id);
    await openExamMenu(
      page,
      `[data-action="exam-menu"][data-id="${id}"]:not([data-kind="summary"])`,
    );
    await page.getByRole('menuitem', { name: 'Scores invoeren' }).click();
    await expect(gridTable(page)).toBeVisible();
    // Further groups are built in idle time: wait for this one and its summary rows.
    await expect(
      page.locator('.dlg .score-group-section', {
        has: page.locator('.group-heading', { hasText: /^3a nat$/ }),
      }),
    ).toContainText('Gemiddelde');
    const sections = page.locator('.dlg .score-group-section');
    const g = await sections.evaluateAll((els) =>
      els.findIndex((el) => el.querySelector('.group-heading')?.textContent?.trim() === '3a nat'),
    );
    expect(g).toBeGreaterThanOrEqual(0);
    const n = await rows(page, g).count();
    expect(n - 2).toBe(8);
    const avg = (
      await rows(page, g)
        .nth(n - 2)
        .locator('td')
        .allTextContents()
    ).map((t) => t.trim());
    expect(avg[1]).toBe('Gemiddelde');
    expect(avg.slice(2, 9)).toEqual(['1,2', '0,9', '2,1', '0,7', '1,3', '0,6', '0,9']);
    // The decision lists the observaties in `obs_ids` order (Eenheden vergeten, Rekenfout,
    // Formule niet genoteerd: 4 / 1 / 2); the grid shows their columns by name.
    const obsNames = await header(page, g)
      .locator('tr')
      .last()
      .locator('th')
      .evaluateAll((ths) =>
        ths.map((th) => th.querySelector('[role="img"]')?.getAttribute('aria-label') ?? ''),
      );
    const ticked = Object.fromEntries(
      obsNames.flatMap((name, i) => (name ? [[name, avg[i]]] : [])),
    );
    expect(ticked).toEqual({
      'Eenheden vergeten': '4',
      Rekenfout: '1',
      'Formule niet genoteerd': '2',
    });
    expect(avg).toContain('7,1 / 16');
    // The decision's text said 5,0: that left out the override 8,8 of student 900004 (computed
    // 5,5). An override replaces the grade in every statistic, and the grid always averaged the
    // shown grade: (43,4 - 8,8 + 5,5) / 8 = 5,0 without it, 43,4 / 8 = 5,4 with it.
    expect(avg).toContain('5,4');
    expect(avg.slice(-4)).toEqual(['40%', '48%', '52%', '23%']);
  });

  test('the group heading covers the whole width when the grid scrolls sideways (step 37)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await openGrid(page, EXAMS.h2);
    const c = page.locator('#sc-grid-container');
    await c.evaluate((el) => {
      el.scrollTop = 140;
      el.scrollLeft = 300;
    });
    const box = (await c.boundingBox())!;
    // Just under the top of the container, from the left to the right edge: the stuck heading
    // (the white bar), never a table cell scrolling by.
    for (const x of [box.x + 20, box.x + box.width / 2, box.x + box.width - 30]) {
      const at = await page.evaluate(
        ([px, py]) => {
          const el = document.elementFromPoint(px!, py!);
          return { head: !!el?.closest('.sc-group-head'), table: !!el?.closest('table') };
        },
        [x, box.y + 6],
      );
      expect(at).toEqual({ head: true, table: false });
    }
  });
});

test.describe('entering scores', () => {
  test('G10 numbers with comma or point, shown with a comma', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '2,5');
    await typeInto(page, 0, E.q2, '3.5');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 2.5, q2: 3.5 });
    await expect(cell(page, 0, E.q1)).toHaveText('2,5');
    await expect(cell(page, 0, E.q2)).toHaveText('3,5');
  });

  test('G11 empty removes the score; 0 is a score', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '0');
    await typeInto(page, 0, E.q2, '4');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 0, q2: 4 });
    await typeInto(page, 0, E.q2, '');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 0 });
  });

  test('G12 N means niet gemaakt', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, 'n');
    // Stored as "N" since format v2 (C9; the reference stored null).
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 'N' });
    await expect(cell(page, 0, E.q1)).toHaveText('N');
  });

  test('G13 numpad dot writes N, also while typing', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await page.keyboard.press('NumpadDecimal');
    await select(page, 0, E.q2);
    await page.keyboard.type('4');
    await page.keyboard.press('NumpadDecimal');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 'N', q2: 'N' });
  });

  test('G14 invalid input is kept, red, and reported', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, 'abc');
    await typeInto(page, 0, E.q2, '9'); // max 5
    // Decision 192: a number over the max is stored as a number (the reference kept "9").
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 'abc', q2: 9 });
    await expect(page.locator('.toast-persistent').first()).toContainText('Ongeldige score');
    await expect(cell(page, 0, E.q1)).toHaveText('abc');
  });

  // Decision 181 (step 53b): the red toast stays until that cell is valid, then closes at once.
  test('G14b the invalid-score toast closes when the cell is corrected or cleared', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const toasts = page.locator('.toast-persistent');
    await typeInto(page, 0, E.q1, 'abc');
    await typeInto(page, 0, E.q2, '9'); // max 5
    await expect(toasts).toHaveCount(2);
    // Another cell's valid score leaves both.
    await typeInto(page, 1, E.q1, '3');
    await expect(toasts).toHaveCount(2);
    // Corrected: that cell's toast goes, the other stays.
    await typeInto(page, 0, E.q1, '4');
    await expect(toasts).toHaveCount(1);
    await expect(toasts.first()).toContainText('"9"');
    // Cleared: gone too.
    await select(page, 0, E.q2);
    await page.keyboard.press('Delete');
    await expect(toasts).toHaveCount(0);
  });

  // User, 2026-12-11 (decision 192): a stored "2,0" (pasted over an earlier, lower max) counted
  // 2 in the grid but 0 for the crate, and the card warned. The crate reads the comma now, so
  // grid, card and numbers agree; a number over the max is stored as a number, still red, and
  // the card names the vraag.
  test('G14d a stored "2,0" counts everywhere; over the max the card names the vraag', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    const file = `${YEAR}/scores/nat/${id}.json`;
    const rec = (await readMockJson<Record<string, unknown> | null>(page, file)) ?? {};
    const scores = (rec.scores ?? {}) as Record<string, unknown>;
    await seedFiles(page, {
      [file]: { ...rec, scores: { ...scores, [EXAMS.empty]: { q1: '2,0', q2: 3, q3: 4 } } },
    });
    await login(page);
    await screen(page, 'toetsen');
    const warning = page.locator(`.exam-warning[data-examid="${EXAMS.empty}"]`);
    // The fill removes the warning when there is nothing to say.
    await expect(warning).toHaveCount(0);
    // The card's mean is the crate's grade of the stored record (the only student with scores):
    // it counts the 2,0 as 2, as the grid does (before decision 192 the crate gave it 0).
    const mean = page.locator(`.tcard[data-exam-card="${EXAMS.empty}"] .tcard-mean`).first();
    await expect(mean).toHaveText(/^\d,\d ± 0,0$/);
    const cardMean = (await mean.textContent())!.split(' ')[0]!;
    await examMenuItem(page, EXAMS.empty, 'Scores invoeren');
    await expect(cell(page, 0, E.q1)).toHaveText('2,0');
    await expect(cell(page, 0, E.totaal)).toHaveText('9 / 14');
    await expect(cell(page, 0, E.cijfer)).toHaveText(cardMean);

    await select(page, 0, E.q3);
    await pasteText(page, '4,5'); // max 4; its label is III3, as in the grid's toast
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toMatchObject({ q3: 4.5 });
    await expect(cell(page, 0, E.q3)).toHaveText('4,5');
    await expect(page.locator('.toast-persistent').first()).toContainText('"4,5"');
    await page.keyboard.press('Escape');
    await expect(gridTable(page)).toBeHidden();
    await expect(warning).toHaveAttribute('title', / — ongeldige score \(vraag III3\)$/);
  });

  // Decision 122 (step 53b, 12b): Scores invoeren grows with its grid, up to the window minus
  // 32 px a side, instead of a fixed 1320 px with a sideways scroll bar in a wide window.
  test('G14c the modal grows with a wide grid instead of scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ width: 2400, height: 1000 });
    await page.goto('/');
    const file = `${YEAR}/exams/${EXAMS.h2}.json`;
    const exam = await readMockJson<{ questions: { id: string }[] }>(page, file);
    const extra = Array.from({ length: 30 }, (_, i) => ({
      ...exam.questions[0]!,
      id: `extra-${i}`,
      label: `${i + 11}`,
    }));
    await seedFiles(page, { [file]: { ...exam, questions: [...exam.questions, ...extra] } });
    await openGrid(page, EXAMS.h2);
    const dlg = page.locator('.dlg.modal-scores');
    const box = page.locator('#sc-grid-container');
    await expect
      .poll(() => box.evaluate((el) => el.scrollWidth - el.clientWidth), { timeout: 5000 })
      .toBeLessThanOrEqual(1);
    expect((await dlg.boundingBox())!.width).toBeGreaterThan(1320);
    expect((await dlg.boundingBox())!.width).toBeLessThanOrEqual(2400 - 64);
  });

  test('G15 totals and grade are recomputed', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.q1, '5');
    await typeInto(page, 0, E.q2, '5');
    await typeInto(page, 0, E.q3, '4');
    await expect(cell(page, 0, E.totaal)).toHaveText('14 / 14');
    await expect(cell(page, 0, E.cijfer)).toHaveText('10,0');
    const n = await rows(page).count();
    await expect(cell(page, n - 2, E.cijfer)).toHaveText('10,0'); // Gemiddelde of one student
  });

  test('spec 4.10 score cells are tinted by score (board 13)', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.q1, '5'); // full
    await typeInto(page, 0, E.q2, '2'); // partial
    await typeInto(page, 0, E.q3, '0'); // zero
    await typeInto(page, 1, E.q1, 'N');
    await expect.poll(() => bg(page, 0, E.q1)).toBe('rgb(223, 241, 229)');
    await expect.poll(() => bg(page, 0, E.q2)).toBe('rgb(252, 241, 207)');
    await expect.poll(() => bg(page, 0, E.q3)).toBe('rgb(251, 225, 222)');
    await expect.poll(() => bg(page, 1, E.q1)).toBe('rgb(238, 240, 243)');
  });

  test('spec 4.10 the group heading, column headings and # / Naam stay in view', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 560 });
    await openGrid(page, EXAMS.h2);
    const box = page.locator('#sc-grid-container');
    await box.evaluate((el) => el.scrollTo(240, 60));
    const rect = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
    await expect
      .poll(async () => {
        const area = await rect('#sc-grid-container');
        const head = await rect('.dlg .sc-group-head');
        const th = await rect('.dlg .score-grid-table thead th:nth-child(3)');
        const nr = await rect('.dlg .score-grid-table tbody td.sc-stick0');
        return [
          Math.round(head.top - area.top),
          Math.round(th.top - head.bottom),
          Math.round(nr.left - area.left),
        ];
      })
      .toEqual([0, 0, 0]);
  });

  test('spec 4.10 a cell reached with the keyboard is not hidden under a sticky part (review 25 M1)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 560 });
    await openGrid(page, EXAMS.h2);
    await select(page, 1, H2.q1);
    await page.locator('#sc-grid-container').evaluate((el) => el.scrollTo(240, 80));
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    const rect = (loc: ReturnType<typeof cell>) =>
      loc.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
    await expect
      .poll(async () => {
        const td = await rect(cell(page, 0, H2.q1));
        const th = await rect(page.locator('.dlg .score-grid-table thead th').nth(H2.q1));
        const name = await rect(cell(page, 0, 1));
        return [td.top >= th.bottom - 1, td.left >= name.right - 1];
      })
      .toEqual([true, true]);
  });

  test('G16 row status marks the # and Naam cells; the group heading counts it', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const mark = (row: number, col: number) =>
      cell(page, row, col).evaluate((td) => getComputedStyle(td).boxShadow);
    const info = page.locator('.dlg .sc-group-info').first();
    await typeInto(page, 0, E.q1, '3');
    await expect.poll(() => mark(0, 0)).toContain('rgb(242, 201, 76)'); // partly entered
    await expect(info).toContainText('nog niet compleet');
    await typeInto(page, 0, E.q2, 'x');
    await expect.poll(() => mark(0, 0)).toContain('rgb(229, 115, 107)'); // invalid
    await expect(cell(page, 0, 1)).toHaveClass(/sc-name--invalid/);
    await expect(info).toContainText('1 met een ongeldige score');
    await expect(info).toHaveAttribute('data-level', 'bad');
  });
});

test.describe('grade override', () => {
  test('G20 a typed grade overrides, G21 empty restores', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    const overrides = async () =>
      (
        await readMockJson<{ overrides?: Record<string, unknown> } | null>(
          page,
          `${YEAR}/scores/nat/${id}.json`,
        )
      )?.overrides?.[EXAMS.empty];
    await typeInto(page, 0, E.cijfer, '7,34');
    await expect.poll(overrides).toEqual({ cijfer: 7.3, berekend: null });
    await expect(cell(page, 0, E.cijfer)).toHaveText('7,3');
    await typeInto(page, 0, E.cijfer, '');
    await expect.poll(overrides).toBeUndefined();
  });

  test('G21 an invalid grade is refused', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.cijfer, '11');
    await expect(page.locator('.toast').last()).toBeVisible();
    await expect(cell(page, 0, E.cijfer)).not.toHaveText('11');
  });

  test('G22 context menu on an overridden grade', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.cijfer, '6');
    await cell(page, 0, E.cijfer).click({ button: 'right' });
    await expect(page.getByText('Berekend cijfer herstellen')).toBeVisible();
  });

  // M5 decision 182: the README image shows this tooltip, which a native one cannot.
  test('G22a an overridden grade has a tooltip, also while another row has the focus', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.cijfer, '6');
    await select(page, 1, 2);
    const tip = page.locator('.ov-tip').filter({ visible: true });
    await expect(tip).toHaveCount(0);
    await cell(page, 0, E.cijfer).hover();
    await expect(tip).toContainText('Met de hand overschreven cijfer');
    await expect(tip).toContainText('Berekend cijfer: ');
    expect(await selected(page)).toEqual([1, 2]);
    // Not under the menu, and gone with the overwritten grade.
    await cell(page, 0, E.cijfer).click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Berekend cijfer herstellen' })).toBeVisible();
    await expect(tip).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Berekend cijfer herstellen' }).click();
    await cell(page, 1, E.cijfer).hover();
    await cell(page, 0, E.cijfer).hover();
    await expect(tip).toHaveCount(0);
    // Restored while the pointer stays on the cell (review M5.12 m2).
    await typeInto(page, 0, E.cijfer, '6');
    await cell(page, 1, E.cijfer).hover();
    await cell(page, 0, E.cijfer).hover();
    await expect(tip).toHaveCount(1);
    await expect(cell(page, 0, E.cijfer)).toHaveAttribute('aria-description', /Berekend cijfer: /);
    await select(page, 0, E.cijfer);
    await page.keyboard.press('Delete');
    await expect(cell(page, 0, E.cijfer)).not.toHaveClass(/grade-override/);
    await expect(tip).toHaveCount(0);
    await typeInto(page, 0, E.cijfer, '6');
    await cell(page, 1, E.cijfer).hover();
    await cell(page, 0, E.cijfer).hover();
    await expect(tip).toHaveCount(1);
    await page.keyboard.press('Control+z');
    await expect(cell(page, 0, E.cijfer)).not.toHaveClass(/grade-override/);
    await expect(tip).toHaveCount(0);
  });

  // Review M5.12 m1, step M6.1: the pointer rests somewhere else all the time.
  test('G22c the tooltip follows the cell selected with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 560 });
    await openGrid(page, EXAMS.h2);
    await typeInto(page, 0, H2.cijfer, ''); // overwritten in the fixture
    await typeInto(page, 1, H2.cijfer, '6');
    await typeInto(page, 2, H2.cijfer, '7');
    await select(page, 0, H2.q1);
    const tip = page.locator('.ov-tip').filter({ visible: true });
    // The grid scrolls sideways on the way to Cijfer.
    for (let i = H2.q1; i < H2.cijfer; i++) await page.keyboard.press('ArrowRight');
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    expect(await selected(page)).toEqual([1, H2.cijfer]);
    await expect(tip).toContainText('Met de hand overschreven cijfer');
    // Under or above its cell, also after the scrolling.
    const near = async (row: number) => {
      const [t, c] = [await tip.boundingBox(), await cell(page, row, H2.cijfer).boundingBox()];
      return Math.min(Math.abs(t!.y - (c!.y + c!.height)), Math.abs(t!.y + t!.height - c!.y));
    };
    await expect.poll(() => near(1)).toBeLessThan(8);
    await page.keyboard.press('ArrowDown');
    await expect(tip).toHaveCount(1);
    await expect.poll(() => near(2)).toBeLessThan(8);
    // Not over the menu, and gone with the overwritten grade.
    await page.keyboard.press('Shift+F10');
    await expect(page.getByRole('menuitem', { name: 'Berekend cijfer herstellen' })).toBeFocused();
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Delete');
    await expect(cell(page, 2, H2.cijfer)).not.toHaveClass(/grade-override/);
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(tip).toHaveCount(1);
    // Not while a grade is typed (review M6.1 m2).
    await page.keyboard.type('75');
    await expect(page.locator('.score-grid-editor')).toBeFocused();
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await expect(tip).toHaveCount(1);
    // Another cell, and the pointer takes over.
    await page.keyboard.press('ArrowLeft');
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(tip).toHaveCount(1);
    await cell(page, 1, H2.totaal).hover();
    await cell(page, 2, H2.totaal).hover();
    await expect(tip).toHaveCount(0);
  });

  test('G22b the menu opens by keyboard and its items are reachable (review 1.0 n45)', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 0, E.cijfer, '6');
    await cell(page, 0, E.cijfer).click();
    await page.keyboard.press('Shift+F10');
    const herstel = page.getByRole('menuitem', { name: 'Berekend cijfer herstellen' });
    await expect(herstel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(herstel).toBeHidden();
    await expect(page.getByRole('dialog')).toBeVisible(); // the score modal stays open
  });
});

test.describe('observaties', () => {
  test('G30 one click toggles and saves', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const id = await studentIdOf(page, 0);
    const before = await storedObservations(page, id, EXAMS.h2);
    await cell(page, 0, H2.obs1).locator('input[type="checkbox"]').click();
    await expect
      .poll(async () => (await storedObservations(page, id, EXAMS.h2)).length)
      .not.toBe(before.length);
  });

  test('G31 0 unchecks, 1 checks', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const box = cell(page, 0, H2.obs3).locator('input[type="checkbox"]');
    await select(page, 0, H2.obs3);
    await page.keyboard.press('0');
    await expect(box).not.toBeChecked();
    await page.keyboard.press('1');
    await expect(box).toBeChecked();
  });

  test('G31 other printable keys do nothing (U19)', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const box = cell(page, 0, H2.obs3).locator('input[type="checkbox"]');
    await select(page, 0, H2.obs3);
    await page.keyboard.press('0');
    await page.keyboard.press('a'); // Handsontable opened its text editor here
    await page.keyboard.press('1');
    await expect(box).toBeChecked({ timeout: 2000 });
  });

  test('G32 F-keys toggle the n-th observatie without moving', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const box = cell(page, 1, H2.obs1).locator('input[type="checkbox"]');
    const was = await box.isChecked();
    await select(page, 1, H2.q1);
    await page.keyboard.press('F1');
    await expect(box).toBeChecked({ checked: !was });
    expect(await selected(page)).toEqual([1, H2.q1]);
  });

  test('G32 F-keys also work while typing a score, keeping the edit', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const box = cell(page, 1, H2.obs1).locator('input[type="checkbox"]');
    const was = await box.isChecked();
    await select(page, 1, H2.q1);
    await page.keyboard.type('1');
    await page.keyboard.press('F1');
    await expect(box).toBeChecked({ checked: !was });
    await page.keyboard.press('Enter');
    await expect(cell(page, 1, H2.q1)).toHaveText('1');
  });

  test('G33 pasting into observatie cells saves them (U4)', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    const id = await studentIdOf(page, 0);
    const before = await storedObservations(page, id, EXAMS.h2);
    await select(page, 0, H2.obs1);
    await pasteText(page, before.length ? '0' : '1');
    await expect
      .poll(async () => (await storedObservations(page, id, EXAMS.h2)).length, { timeout: 2000 })
      .not.toBe(before.length);
  });
});

test.describe('keyboard', () => {
  test('G40 arrows move; Escape cancels an edit', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await page.keyboard.press('ArrowRight');
    expect(await selected(page)).toEqual([0, E.q2]);
    await page.keyboard.press('ArrowDown');
    expect(await selected(page)).toEqual([1, E.q2]);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.type('3');
    await page.keyboard.press('Escape');
    await expect(cell(page, 0, E.q2)).toHaveText('');
    expect(await storedScores(page, id, EXAMS.empty)).toBeUndefined();
  });

  test('G62 clicking outside the grid commits an edit', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await page.keyboard.type('3');
    await page.locator('.dlg .group-heading').first().click();
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 3 });
  });

  test('G41 Enter: next editable cell, then the next student', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await select(page, 0, E.q1);
    for (const key of ['Enter', 'NumpadEnter']) {
      await page.keyboard.type('1');
      await page.keyboard.press(key);
    }
    expect(await selected(page)).toEqual([0, E.q3]);
    await page.keyboard.type('1');
    await page.keyboard.press('NumpadMultiply');
    expect(await selected(page)).toEqual([1, E.q1]); // next student's first empty question
  });

  test('G42 Enter in Cijfer goes to the next student', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await select(page, 0, E.cijfer);
    await page.keyboard.press('Enter');
    expect(await selected(page)).toEqual([1, E.cijfer]);
  });

  test('G43 numpad / - +', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await typeInto(page, 1, E.q1, '2'); // row 1: first empty question is q2
    await select(page, 0, E.q3);
    await page.keyboard.press('NumpadDivide');
    expect(await selected(page)).toEqual([0, E.q2]);
    await page.keyboard.press('NumpadAdd');
    expect(await selected(page)).toEqual([1, E.q2]);
    await page.keyboard.press('NumpadSubtract');
    expect(await selected(page)).toEqual([0, E.q1]);
  });

  test('G44 Home and End', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    await select(page, 0, H2.q1 + 3);
    await page.keyboard.press('End');
    expect(await selected(page)).toEqual([0, H2.q10]);
    await page.keyboard.press('End');
    expect(await selected(page)).toEqual([0, H2.obs3]);
    await page.keyboard.press('Home');
    expect(await selected(page)).toEqual([0, H2.obs1]);
    await page.keyboard.press('Home');
    expect(await selected(page)).toEqual([0, H2.q1]);
  });

  test('G45 Tab order', async ({ page }) => {
    await openGrid(page, EXAMS.h2);
    await select(page, 0, H2.q10);
    await page.keyboard.press('Tab');
    expect(await selected(page)).toEqual([0, H2.obs1]);
    await select(page, 0, H2.obs3);
    await page.keyboard.press('Tab');
    expect(await selected(page)).toEqual([1, H2.q1]);
    // Review 16 M3: on a column the score screen leaves to the grid (Totaal), the grid moves
    // on Tab; the dialog's focus trap must leave that Tab alone, so the keyboard stays in the
    // grid and the next arrow key still moves.
    await select(page, 0, H2.totaal);
    await page.keyboard.press('Tab');
    expect(await selected(page)).toEqual([0, H2.cijfer]);
    expect(await page.evaluate(() => document.activeElement?.className)).toBe('score-grid');
    await page.keyboard.press('ArrowDown');
    expect(await selected(page)).toEqual([1, H2.cijfer]);
  });

  test('G46 Ctrl+Z / Ctrl+Y use the app history (U1)', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '4');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
    await page.keyboard.press('Control+Z');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({});
    // The app's history has a redo step (Handsontable's own undo saves a new change instead).
    await expect(page.locator('#sc-redo')).toBeEnabled({ timeout: 2000 });
    await page.keyboard.press('Control+Y');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
    await page.keyboard.press('Control+Z');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({});
    await page.keyboard.press('Control+Shift+Z');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
  });

  test('G46 Cmd+Z / Cmd+Shift+Z undo and redo on macOS (step 16a)', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '4');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
    await page.keyboard.press('Meta+Z');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({});
    await expect(page.locator('#sc-redo')).toBeEnabled({ timeout: 2000 });
    await page.keyboard.press('Meta+Shift+Z');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
  });
});

test.describe('undo, saving, colleagues', () => {
  test('G50 undo and redo buttons', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '4');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
    await page.locator('#sc-undo').click();
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({});
    await page.locator('#sc-redo').click();
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 4 });
  });

  test('G51 a save keeps what a colleague saved meanwhile', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    const file = `${YEAR}/scores/nat/${id}.json`;
    // A colleague's save of another exam reaches the file without a sync event.
    await withMock(
      page,
      (m, f) => {
        const rec = JSON.parse(m.peek(f) ?? '{"scores":{}}');
        rec.scores['nat-iets-anders'] = { q1: 1 };
        return m.writeJson(f, rec);
      },
      file,
    );
    await typeInto(page, 0, E.q1, '2');
    await expect
      .poll(
        async () => (await readMockJson<{ scores: Record<string, unknown> }>(page, file)).scores,
      )
      .toMatchObject({ 'nat-iets-anders': { q1: 1 }, [EXAMS.empty]: { q1: 2 } });
  });

  test('G52 fast entry is never dropped (U2)', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(page, (m) => m.slowWrites(300));
    await select(page, 0, E.q1);
    // Three scores within one save round trip.
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    await page.keyboard.type('2');
    await page.keyboard.press('Enter');
    await page.keyboard.type('3');
    await page.keyboard.press('Enter');
    // Three serial 300 ms writes; WebKit under a parallel run needs more than 2 s (step 16a:
    // all three always arrived, none was dropped).
    await expect
      .poll(() => storedScores(page, id, EXAMS.empty), { timeout: 5000 })
      .toEqual({ q1: 1, q2: 2, q3: 3 });
  });

  test('G59 Delete clears the selected scores', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await typeInto(page, 0, E.q1, '1');
    await typeInto(page, 0, E.q2, '2');
    await typeInto(page, 0, E.q3, '3');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 1, q2: 2, q3: 3 });
    await select(page, 0, E.q1);
    await cell(page, 0, E.q2).click({ modifiers: ['Shift'] });
    await page.keyboard.press('Delete');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q3: 3 });
    await expect(cell(page, 0, E.q1)).toHaveText('');
  });

  test('G52 queued saves stay in the subject they were typed in (review 3b M1)', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(page, (m) => m.slowWrites(500));
    await select(page, 0, E.q1);
    for (const v of ['1', '2', '3']) {
      await page.keyboard.type(v);
      await page.keyboard.press('Enter');
    }
    // Log in to another subject while the saves are still queued.
    await page.locator('.dlg-close').click();
    await logout(page);
    await chooseVak(page, 'schk');
    await page.locator(`.user-badge[data-user-id="${TEACHER}"]`).click();
    await enterPin(page);
    await expect
      .poll(() => storedScores(page, id, EXAMS.empty), { timeout: 5000 })
      .toEqual({ q1: 1, q2: 2, q3: 3 });
    const schk = await readMockJson<{ scores?: Record<string, unknown> } | null>(
      page,
      `${YEAR}/scores/schk/${id}.json`,
    );
    expect(schk?.scores?.[EXAMS.empty]).toBeUndefined();
  });

  test('G54 one value pasted into a range fills it; one undo step', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await cell(page, 0, E.q3).click({ modifiers: ['Shift'] });
    await pasteText(page, '2');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 2, q2: 2, q3: 2 });
    await page.locator('#sc-undo').click();
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({});
  });

  test('G63 the undo buttons are disabled while their history is empty', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await expect(page.locator('#sc-undo')).toBeDisabled();
    await expect(page.locator('#sc-redo')).toBeDisabled();
    await typeInto(page, 0, E.q1, '1');
    await expect(page.locator('#sc-undo')).toBeEnabled();
    await expect(page.locator('#sc-redo')).toBeDisabled();
  });

  test('G53 a failed save marks the cell; typing the same value retries it', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(page, (m) => m.fail('writeJson', '/scores/'));
    await typeInto(page, 0, E.q1, '2');
    await expect(page.locator('.toast-persistent').first()).toContainText('niet opgeslagen');
    await expect.poll(() => isMarkedUnsaved(page, 0, E.q1)).toBe(true);
    await withMock(page, (m) => m.clearFaults());
    await typeInto(page, 0, E.q1, '2');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 2 });
    await expect.poll(() => isMarkedUnsaved(page, 0, E.q1)).toBe(false);
  });

  test('review 25 m3: the footer tells a failed save; a retry clears it', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const status = page.locator('#sc-saved');
    await expect(status).toHaveText('● Alles opgeslagen');
    // A failed save: the count, then a retry brings it back.
    await withMock(page, (m) => m.fail('writeJson', '/scores/'));
    await typeInto(page, 0, E.q1, '2');
    await expect(status).toHaveText('● 1 score niet opgeslagen');
    await withMock(page, (m) => m.clearFaults());
    await typeInto(page, 0, E.q1, '2');
    await expect(status).toHaveText('● Alles opgeslagen');
  });

  test('G65 the ? help: hover, keyboard focus, click; click again, Escape, elsewhere close it', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const btn = page.locator('#sc-help');
    const pop = page.locator('#sc-help-pop');
    const away = async () => page.mouse.move(1, 1);
    await expect(pop).toBeHidden();
    await expect(pop).toContainText('Ctrl+Z, Ctrl+Y');
    // Hover.
    await btn.hover();
    await expect(pop).toBeVisible();
    await away();
    await expect(pop).toBeHidden();
    // Keyboard focus (focus-visible after a key press); a blur hides it. WebKit does not take
    // the Shift press as keyboard use for a scripted focus() and its Tab skips buttons on
    // macOS: `focusVisible` asks every engine for the keyboard focus ring.
    await page.keyboard.press('Shift');
    await btn.evaluate((b) => b.focus({ focusVisible: true } as FocusOptions));
    await expect(pop).toBeVisible();
    await btn.blur();
    await expect(pop).toBeHidden();
    // A click opens it; the mouse may leave. A second click closes it.
    await btn.click();
    await away();
    await expect(pop).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await btn.click();
    await away();
    await btn.blur();
    await expect(pop).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    // Escape closes it and leaves the modal open.
    await btn.click();
    await away();
    await page.keyboard.press('Escape');
    await btn.blur();
    await expect(pop).toBeHidden();
    await expect(gridTable(page)).toBeVisible();
    // A click elsewhere closes it.
    await btn.click();
    await page.locator('#sc-saved').click(); // the open popover covers the first rows
    await expect(pop).toBeHidden();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  // Found in step 53.10 (review 53 M1): the colleague's file without this cell used to replace
  // the unsaved input with "" and clear its mark, so the footer said "Alles opgeslagen".
  test('review 25 m3: a conflict that five re-reads cannot settle is reported', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(
      page,
      (m, [rel, sid]) => {
        for (let i = 0; i < 5; i++)
          m.beforeWrite(rel, () =>
            m.externalWrite(rel, { student_id: sid, scores: { x: { q1: i } } }),
          );
      },
      [`${YEAR}/scores/nat/${id}.json`, id] as const,
    );
    await typeInto(page, 0, E.q2, '1');
    await expect(page.locator('.toast-persistent').first()).toContainText('niet opgeslagen');
    await expect(page.locator('#sc-saved')).toHaveText('● 1 score niet opgeslagen');
    await expect.poll(() => isMarkedUnsaved(page, 0, E.q2)).toBe(true);
    await expect(cell(page, 0, E.q2)).toHaveText('1'); // the input stays
    // Typing it again retries (G53), keeping the colleague's other scores.
    await typeInto(page, 0, E.q2, '1');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q2: 1 });
    await expect(page.locator('#sc-saved')).toHaveText('● Alles opgeslagen');
  });

  test('G54 copy and paste a range', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id1 = await studentIdOf(page, 1);
    await select(page, 1, E.q1);
    await pasteText(page, '1\t2\t3');
    await expect.poll(() => storedScores(page, id1, EXAMS.empty)).toEqual({ q1: 1, q2: 2, q3: 3 });
    await select(page, 1, E.q1);
    await cell(page, 1, E.q2).click({ modifiers: ['Shift'] });
    expect(await copySelection(page)).toBe('1\t2');
  });

  test('F-03 Ctrl+X copies a range and empties it; one undo step', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await pasteText(page, '1\t2\t3');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 1, q2: 2, q3: 3 });
    await select(page, 0, E.q1);
    await cell(page, 0, E.q2).click({ modifiers: ['Shift'] });
    expect(await cutSelection(page)).toBe('1\t2');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q3: 3 });
    await expect(cell(page, 0, E.q1)).toHaveText('');
    await page.locator('#sc-undo').click();
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 1, q2: 2, q3: 3 });
  });

  test('F-03 Ctrl+X over Totaal and the RTTI cells leaves them computed (review 25 m6)', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await select(page, 0, E.q1);
    await pasteText(page, '1\t2\t3');
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 1, q2: 2, q3: 3 });
    await expect(cell(page, 0, E.totaal)).toHaveText('6 / 14');
    // From q3 to the last RTTI cell: only q3 is a score; the rest is read-only.
    await select(page, 0, E.q3);
    await cell(page, 0, E.columns - 1).click({ modifiers: ['Shift'] });
    await cutSelection(page);
    await expect.poll(() => storedScores(page, id, EXAMS.empty)).toEqual({ q1: 1, q2: 2 });
    await expect(cell(page, 0, E.q3)).toHaveText('');
    await expect(cell(page, 0, E.totaal)).toHaveText('3 / 14');
    await expect(cell(page, 0, E.cijfer)).not.toHaveText('');
  });

  // Review 25 m6: over an observatie and over Cijfer, Ctrl+X acts as Delete after copying.
  test('F-03 Ctrl+X over an observatie unticks it, over Cijfer restores the grade', async ({
    page,
  }) => {
    await openGrid(page, EXAMS.h2);
    const id = await studentIdOf(page, 0);
    const box = cell(page, 0, H2.obs1).locator('input[type="checkbox"]');
    await select(page, 0, H2.obs1);
    await page.keyboard.press('1');
    await expect.poll(() => storedObservations(page, id, EXAMS.h2)).toHaveLength(1);
    await select(page, 0, H2.obs1);
    await cutSelection(page);
    await expect(box).not.toBeChecked();
    await expect.poll(() => storedObservations(page, id, EXAMS.h2)).toEqual([]);

    const override = async () =>
      (
        await readMockJson<{ overrides?: Record<string, unknown> } | null>(
          page,
          `${YEAR}/scores/nat/${id}.json`,
        )
      )?.overrides?.[EXAMS.h2];
    await typeInto(page, 0, H2.cijfer, '7');
    await expect.poll(override).toMatchObject({ cijfer: 7 });
    await select(page, 0, H2.cijfer);
    expect(await cutSelection(page)).toBe('7,0');
    await expect.poll(override).toBeUndefined();
  });

  test('G55 a colleague change updates the row and flashes it', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(
      page,
      (m, { f, exam }) =>
        m.externalWrite(f, {
          student_id: Number(f.match(/(\d+)\.json$/)![1]),
          scores: { [exam]: { q1: 3 } },
        }),
      { f: `${YEAR}/scores/nat/${id}.json`, exam: EXAMS.empty },
    );
    await expect(cell(page, 0, E.q1)).toHaveText('3');
  });

  test('3b n4 a colleague value replacing an unsaved cell clears its mark', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    const id = await studentIdOf(page, 0);
    await withMock(page, (m) => m.fail('writeJson', '/scores/'));
    await typeInto(page, 0, E.q1, '2');
    await expect.poll(() => isMarkedUnsaved(page, 0, E.q1)).toBe(true);
    await withMock(page, (m) => m.clearFaults());
    await withMock(
      page,
      (m, { f, exam }) =>
        m.externalWrite(f, {
          student_id: Number(f.match(/(\d+)\.json$/)![1]),
          scores: { [exam]: { q1: 3 } },
        }),
      { f: `${YEAR}/scores/nat/${id}.json`, exam: EXAMS.empty },
    );
    await expect(cell(page, 0, E.q1)).toHaveText('3');
    await expect.poll(() => isMarkedUnsaved(page, 0, E.q1)).toBe(false);
  });

  test('G57 a colleague N-term change is applied in place', async ({ page }) => {
    await openGrid(page, EXAMS.empty);
    await withMock(
      page,
      (m, rel) => {
        const exam = JSON.parse(m.peek(rel)!);
        m.externalWrite(rel, {
          ...exam,
          n_term: 2,
          _meta: { ...exam._meta, rev: (exam._meta?.rev ?? 0) + 1 },
        });
      },
      `${YEAR}/exams/${EXAMS.empty}.json`,
    );
    await expect(page.locator('#sc-nterm .spin-val')).toHaveValue('2');
  });
});

// User, 2026-12-10: opgaven with and without several vragen line up in the header; a lone vraag
// keeps an empty fourth line, so RTTI, points and opgave sit on the same rows in every column.
test('the header lines up opgaven with and without several vragen', async ({ page }) => {
  await page.goto('/');
  const rel = `${YEAR}/exams/${EXAMS.empty}.json`;
  const exam = await readMockJson<Record<string, unknown>>(page, rel);
  await seedFiles(page, {
    [rel]: {
      ...exam,
      structureMode: 'alpha',
      questions: [
        { id: 'q1', section: '1', number: 'a', max_points: 5, rtti: 'R' },
        { id: 'q2', section: '2', number: 'a', max_points: 5, rtti: 'T1' },
        { id: 'q3', section: '2', number: 'b', max_points: 4, rtti: 'I' },
      ],
    },
  });
  await openGrid(page, EXAMS.empty);
  const tops = (cls: string) =>
    page.locator(`.score-grid-table th .${cls}`).evaluateAll((els) =>
      // The first copy of the header (the grid draws it twice).
      els.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)),
    );
  for (const cls of ['hdr-rtti', 'hdr-pts', 'hdr-opgave']) {
    const y = await tops(cls);
    expect(y, cls).toHaveLength(3);
    expect(new Set(y).size, `${cls} ${y.join(',')}`).toBe(1);
  }
  const vraag = page.locator('.score-grid-table th .hdr-vraag');
  expect((await vraag.allTextContents()).slice(0, 3)).toEqual([' ', 'a', 'b']);
});

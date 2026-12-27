// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 17: Typst warnings in the rapport and opdrachten dialogs (F-04).

import { expect, test, type Page } from '@playwright/test';
import {
  YEAR,
  cardMenu,
  examMenuItem,
  examMenuPick,
  login,
  readMockJson,
  seedFiles,
  watchErrors,
  withMock,
} from './helpers';
import { RESULTATEN, resultatenSeed } from './onderwerpen-seed';

const WARNING = 'warning: unknown font family: Comic\n  ┌─ opdracht.typ:3:12';

async function examMenu(page: Page, item: string) {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuPick(page, '[data-action="exam-menu"]:not([data-kind="summary"])', item);
}

test('the rapport shows no warning panel when Typst has none', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await examMenu(page, 'Rapport genereren');
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  await expect(page.locator('.render-warnings')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('step 53b: "Cijferhistogram weergeven" re-renders without the histogram, checked anew', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await examMenu(page, 'Rapport genereren');
  const box = page.getByRole('checkbox', { name: 'Cijferhistogram weergeven' });
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  await expect(box).toBeChecked();
  const flags = () =>
    withMock(page, (m) =>
      m.calls
        .filter(([name]) => name === 'renderRapportPdf')
        .map(([, , , info]) => (info as { show_histogram?: boolean }).show_histogram),
    );
  expect(await flags()).toEqual([true]);
  await box.uncheck();
  await expect.poll(flags).toEqual([true, false]);
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  await expect(page.locator('.dlg[data-loading]')).toHaveCount(0);
  // A new rapport starts checked again (not remembered).
  await page.keyboard.press('Escape');
  await examMenu(page, 'Rapport genereren');
  await expect(box).toBeChecked();
  expect(errors).toEqual([]);
});

test("the rapport shows Typst's warnings, folded, above the PDF", async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await withMock(page, (m, w) => m.useRenderWarnings(w), [WARNING, 'warning: second']);
  await examMenu(page, 'Rapport genereren');
  const panel = page.locator('.render-warnings');
  await expect(panel).toBeVisible();
  await expect(panel.locator('summary')).toHaveText(
    '2 waarschuwingen bij het maken van de PDF: controleer de PDF.',
  );
  await expect(panel.locator('pre').first()).toBeHidden();
  await panel.locator('summary').click();
  await expect(panel.locator('pre').first()).toHaveText(WARNING);
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  expect(errors).toEqual([]);
});

// M5.10: the numbers and the lines are tested in Vitest and Rust; here the lists of the folder.
test('the rapport has the block Onderwerpen, and says so when a list cannot be read', async ({
  page,
}) => {
  await seedFiles(page, await resultatenSeed(page));
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, RESULTATEN, 'Rapport genereren');
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  await expect(page.locator('.rapport-skipped')).toHaveCount(0);
  const namen = () =>
    withMock(page, (m) => {
      type Leerling = { student_nr: string; onderwerpen?: { rijen: { naam: string }[] } };
      const call = m.calls.filter(([name]) => name === 'renderRapportPdf').at(-1)!;
      const van = (id: string) =>
        (call[2] as Leerling[])
          .find((s) => s.student_nr === id)!
          .onderwerpen?.rijen.map((r) => r.naam);
      return [van('900001'), van('900002')];
    });
  const [havo, vwo] = await namen();
  expect(havo).toContain('Wetten van Newton');
  expect(havo).not.toContain('Cirkelbaan van een satelliet');
  // The copy in the vwo list has another name.
  expect(vwo).toEqual(expect.arrayContaining(['Newton 1, 2 en 3', 'Cirkelbaan van een satelliet']));

  await page.evaluate(() => {
    const m = (window as unknown as { __maatwerkMock: { eindtermenLijst: unknown } })
      .__maatwerkMock;
    m.eindtermenLijst = () => Promise.reject(new Error('EBUSY: resource busy or locked'));
  });
  await page.getByRole('checkbox', { name: 'Cijferhistogram weergeven' }).uncheck();
  await expect(page.locator('.rapport-skipped')).toHaveText(/^Het blok Onderwerpen staat niet/);
  await expect(page.locator('.rapport-pdf-frame')).toBeVisible();
  expect(await namen()).toEqual([undefined, undefined]);
});

// F-14 (step 30): a score on one question below X points (or N) gets the linked opdrachten.
test('Opdrachten genereren: a question card links opdrachten to a low score on one question', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await examMenu(page, 'Opdrachten genereren');
  await page.locator('[data-action="og-negeer-jaarlaag"]').check();
  await page.getByRole('button', { name: '+ Vraag onder … punten toevoegen' }).click();
  const card = page.locator('[data-vraag-card]');
  await expect(card).toHaveCount(1);
  // Every score on the question is below 100 points: every student with a score or N.
  const onder = card.getByLabel('Puntengrens');
  await onder.fill('100');
  await onder.press('Tab');
  await card.locator('[data-action="og-couple-vraag"]').first().check();
  await expect(card.locator('.og-obs-head > .muted')).toHaveText(/^\d+ leerling(en)?$/);
  await expect(
    page.locator('.og-student .og-chip').filter({ hasText: '🔢' }).first(),
  ).toBeVisible();
  await page.locator('[data-action="og-generate"]').click();
  await expect(page.locator('.og-result .rapport-pdf-frame')).toBeVisible();
  // A call is [method, ...args]: the jobs are the first argument.
  const jobs = await withMock(
    page,
    (m) =>
      m.calls.filter((c) => c[0] === 'renderAssignmentBatch').at(-1)?.[1] as {
        header?: { observaties?: { name: string }[] };
      }[],
  );
  const reasons = jobs.flatMap((j) => j.header?.observaties?.map((o) => o.name) ?? []);
  expect(reasons.some((r) => /^Vraag \S+ onder 100 punten$/.test(r))).toBe(true);

  // Saved on the exam: the card is back after reopening.
  await page.keyboard.press('Escape');
  await expect(page.locator('.og-root')).toHaveCount(0);
  await examMenu(page, 'Opdrachten genereren');
  await expect(page.locator('[data-vraag-card]').getByLabel('Puntengrens')).toHaveValue('100');
  expect(errors).toEqual([]);
});

// F-36 (step 46, decision 98): two switches, off by default, saved with the exam's selection.
test('step 53b: Opdrachten genereren B: classes, search, the shared footer', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await examMenu(page, 'Opdrachten genereren');
  await page.locator('[data-action="og-negeer-jaarlaag"]').check();
  await page.locator('[data-action="og-couple"]').first().check();
  const count = page.locator('.og-lln-count');
  await expect(count).toHaveText(/^(\d+) van \1 aan$/);
  const all = Number((await count.textContent())!.split(' ')[0]);
  // A class checkbox switches its students; "n van m" follows.
  const cls = page.locator('[data-action="og-class"]').first();
  await cls.uncheck();
  await expect(page.locator('.og-class-count').first()).toHaveText(/^0 van \d+$/);
  await page.locator('[data-action="og-all-on"]').click();
  await expect(count).toHaveText(`${all} van ${all} aan`);
  // Collapse and the search (a search opens the classes with a match).
  const toggle = page.locator('[data-action="og-class-toggle"]').first();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.og-student')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Zoek leerling' }).fill('zzz-niemand');
  await expect(page.locator('.og-student-list')).toHaveText('Geen leerling gevonden.');
  await page.getByRole('searchbox', { name: 'Zoek leerling' }).fill('');
  // Footer (board 107): Antwoorden left, Genereren last; the result view has Terug and Sluiten.
  const footer = page.locator('.dlg-footer');
  await expect(footer.locator('> *').first()).toContainText('Antwoorden meegeven');
  await expect(footer.locator('> button').last()).toHaveText('Genereren');
  await footer.getByRole('button', { name: 'Genereren' }).click();
  await expect(page.locator('.og-result .rapport-pdf-frame')).toBeVisible();
  await expect(footer.locator('.og-status')).toHaveText(/^\d+ opdrachten? · \d+ pagina('s)?$/);
  await expect(page.locator('.dlg[data-progress]')).toHaveCount(0);
  await footer.getByRole('button', { name: '← Terug naar koppelingen' }).click();
  await expect(page.locator('.og-kop')).toBeVisible();
  await footer.getByRole('button', { name: 'Genereren' }).click();
  await footer.getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.locator('.og-root')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Opdrachten genereren: "Negeer observatie" and "Negeer jaarlaag & schoolsoort" are remembered per exam', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await examMenu(page, 'Opdrachten genereren');
  const examId = (await page
    .locator('[data-action="exam-menu"]:not([data-kind="summary"])')
    .first()
    .getAttribute('data-id'))!;
  const jaarlaag = page.locator('[data-action="og-negeer-jaarlaag"]');
  const observatie = page.locator('[data-action="og-negeer-observatie"]');
  await expect(jaarlaag).not.toBeChecked();
  await expect(observatie).not.toBeChecked();
  // Off: under an observatie only opdrachten linked to it.
  const obsItems = page.locator('.og-obs-list .og-op-item');
  const note = 'niet gekoppeld aan deze observatie';
  await expect(obsItems.first()).toBeVisible();
  await expect(obsItems.filter({ hasText: note })).toHaveCount(0);
  const before = await obsItems.count();
  await observatie.check();
  await expect(obsItems.filter({ hasText: note }).first()).toBeVisible();
  expect(await obsItems.count()).toBeGreaterThan(before);
  await jaarlaag.check();

  // Saved on the exam when the modal closes, and back on reopening.
  await page.keyboard.press('Escape');
  await expect(page.locator('.og-root')).toHaveCount(0);
  const file = `${YEAR}/exams/${examId}.json`;
  await expect
    .poll(
      async () => (await readMockJson<{ opdrachtenFilter?: unknown }>(page, file)).opdrachtenFilter,
    )
    .toEqual({ negeerJaarlaag: true, negeerObservatie: true });
  await examMenu(page, 'Opdrachten genereren');
  await expect(jaarlaag).toBeChecked();
  await expect(observatie).toBeChecked();
  await expect(obsItems.filter({ hasText: note }).first()).toBeVisible();

  // Both off again: the key goes (older exams have none).
  await jaarlaag.uncheck();
  await observatie.uncheck();
  await expect(obsItems.filter({ hasText: note })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => 'opdrachtenFilter' in (await readMockJson<object>(page, file)))
    .toBe(false);
  expect(errors).toEqual([]);
});

// 0.23.1 hotfix: one opdracht printed from the Opdrachten tab, without the student block.
test('Opdrachten tab: the print button shows one plain copy of the opdracht', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const card = page.locator('#opdracht-list .icard').first();
  const naam = (await card.locator('.icard-title').textContent())!.trim();
  await cardMenu(card, 'Afdrukken');
  await expect(page.locator('.dlg.modal-pdf .rapport-pdf-frame')).toBeVisible();
  type Call = [string, ...unknown[]];
  const lastBatch = () =>
    withMock(page, (m) => {
      const c = (m.calls as Call[]).filter((x) => x[0] === 'renderAssignmentBatch').at(-1)!;
      return { jobs: c[1], opts: c[2] } as {
        jobs: { mode: string; header: Record<string, unknown> }[];
        opts: { includeAnswers: boolean; duplex: boolean };
      };
    });
  const first = await lastBatch();
  expect(first.jobs).toHaveLength(1);
  expect(first.jobs[0]!.mode).toBe('plain');
  expect(first.jobs[0]!.header).toEqual({ title: naam });
  expect(first.opts).toMatchObject({ includeAnswers: false, duplex: false });

  await page.getByLabel('Met antwoorden').check();
  await expect.poll(async () => (await lastBatch()).opts.includeAnswers).toBe(true);
  expect((await lastBatch()).jobs[0]!.mode).toBe('plain');

  // The viewer's button opens the rendered PDF itself; nothing is saved in rapporten/.
  await expect(page.locator('.dlg.modal-pdf .rapport-pdf-frame')).toBeVisible();
  await page.evaluate(() => window.postMessage({ type: 'print-pdf' }, '*'));
  await expect
    .poll(() =>
      withMock(page, (m) => (m.calls as Call[]).filter((c) => c[0] === 'openPath').length),
    )
    .toBe(1);
  expect(
    await withMock(page, (m) => (m.calls as Call[]).filter((c) => c[0] === 'printPdf').length),
  ).toBe(0);
  expect(errors).toEqual([]);
});

test('the answer key in Opdrachten genereren shows the warnings too', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await withMock(page, (m, w) => m.useRenderWarnings(w), [`Opdracht "Remweg":\n${WARNING}`]);
  await examMenu(page, 'Opdrachten genereren');
  await page.locator('[data-action="og-key"]').click();
  const panel = page.locator('.render-warnings');
  await expect(panel.locator('summary')).toHaveText(
    '1 waarschuwing bij het maken van de PDF: controleer de PDF.',
  );
  await expect(page.locator('.og-result .rapport-pdf-frame')).toBeVisible();
  expect(errors).toEqual([]);
});

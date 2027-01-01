// SPDX-License-Identifier: AGPL-3.0-or-later

// The Groepen row of a test (M3.4, board 136; M3 decisions 47, 62, 72).

import { expect, test, type Page } from '@playwright/test';
import {
  eenCijfer,
  examMenuPick,
  login,
  readMockJson,
  seedFiles,
  toetsTab,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';
import { EXAMS } from './grid-driver';
import { CLASS_3B, poSeed } from './po-seed';

const CLUSTER = '3 nat cluster';
const dlg = (page: Page) => page.locator('.dlg').last();
const box = (page: Page, name: string) => dlg(page).getByRole('checkbox', { name });

interface ExamFile {
  id: string;
  title: string;
  groepen?: string[];
}

async function toetsen(page: Page) {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await expect(page.locator('#screen-toetsen')).toBeVisible();
}

test('Toets toevoegen: every matching group is ticked; only the ticked ones are saved', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedFiles(page, await poSeed(page));
  await login(page);
  await toetsen(page);
  await page.locator('#btn-add-exam').click();
  const d = dlg(page);
  await expect(d.locator('.groepen-note')).toHaveText(
    'Kies eerst de schoolsoort, de jaarlaag en het vak.',
  );
  await d.locator('#f-etitle').fill('Golven');
  await d.locator('.jl-btn[data-jl="3"]').click();
  await d.locator('.ss-btn[data-ss="Havo"]').click();
  await expect(d.getByRole('status')).toContainText('Geen groepen voor Havo 3 natuurkunde.');
  await expect(d.locator('#f-e-next')).toBeDisabled();
  await d.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
  await expect(d.locator('#groepen-count')).toHaveText('3 van 3 groepen · 10 leerlingen');
  await box(page, '3b nat').uncheck();
  await expect(d.locator('#groepen-count')).toContainText('2 van 3 groepen');
  await eenCijfer(page);
  await d.locator('#f-e-next').click();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const card = page.locator('[data-exam-card]').filter({ hasText: 'Golven' });
  const id = (await card.getAttribute('data-exam-card'))!;
  const saved = await readMockJson<ExamFile>(page, `${YEAR}/exams/${id}.json`);
  expect(saved.groepen).toHaveLength(2);
  expect(saved.groepen).not.toContain(CLASS_3B);
  expect(errors).toEqual([]);
});

test('Toets bewerken: a group with scores is locked, a later group is not ticked', async ({
  page,
}) => {
  await seedFiles(page, await poSeed(page));
  await login(page);
  await toetsen(page);
  // A test without herkansingen that has scores.
  const btn = page.locator('.tgrid-cell:not(.tgrid-cell--stack) [data-action="exam-menu"]');
  const id = (await btn.first().getAttribute('data-id'))!;
  const before = await readMockJson<ExamFile>(page, `${YEAR}/exams/${id}.json`);
  await examMenuPick(page, `[data-action="exam-menu"][data-id="${id}"]`, 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await expect(box(page, CLUSTER)).toBeChecked();
  await expect(box(page, CLUSTER)).toBeDisabled();
  await expect(dlg(page).locator('.groep-pick--locked').first()).toHaveAttribute(
    'title',
    'Deze groep heeft al scores voor deze toets en kan er niet uit.',
  );
  // 3b was made after the exam (M3 decision 72).
  await expect(box(page, '3b nat')).not.toBeChecked();
  await expect(dlg(page).locator('#groepen-uitleg')).toContainText('3b nat doet niet mee');
  await box(page, '3b nat').check();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const after = await readMockJson<ExamFile>(page, `${YEAR}/exams/${id}.json`);
  expect(after.groepen).toEqual([...before.groepen!, CLASS_3B]);
});

test('Only the groups of the test are in Scores invoeren, on its card and in its overview (M3 decision 47)', async ({
  page,
}) => {
  const files = await poSeed(page);
  const examId = EXAMS.h2;
  const read = (rel: string) =>
    withMock(page, (m, p) => JSON.parse(m.peek(p) ?? 'null') as Record<string, unknown>, rel);
  const exam = await read(`${YEAR}/exams/${examId}.json`);
  // A student who has a score of the test and is now in 3b, a group that does not take it.
  const rel = `${YEAR}/scores/nat/900101.json`;
  await seedFiles(page, {
    ...files,
    [rel]: { student_id: '900101', overrides: { [examId]: { cijfer: 10 } } },
  });
  await login(page);
  await toetsen(page);
  const card = page.locator(`[data-exam-card="${examId}"]`);
  const grades = await withMock(
    page,
    (m, [y, id]) => m.vakNumbers(y!, 'nat').then((n) => n.exams[id!]!.grades),
    [YEAR, examId],
  );
  expect(grades.length).toBeGreaterThan(0);
  expect(grades).not.toContain(10);
  await expect(card).toContainText(`${grades.length} leerlingen`);

  await examMenuPick(page, `[data-action="exam-menu"][data-id="${examId}"]`, 'Scores invoeren');
  const scores = page.locator('.modal-scores, .dlg').last();
  await expect(scores).toContainText(CLUSTER);
  await expect(scores).not.toContainText('3b nat');
  await page.keyboard.press('Escape');
  await examMenuPick(page, `[data-action="exam-menu"][data-id="${examId}"]`, 'Overzicht openen');
  const overview = page.locator('.dlg').last();
  await expect(overview.locator('.xo-summary')).toContainText(`${grades.length} leerlingen`);
  await expect(overview).not.toContainText('3b nat');
  expect(exam.groepen).not.toContain(CLASS_3B);
});

// Review M3.4 m6 and n1.
test('A test whose groups are gone or empty: it can still be saved, and its overview lists who counts', async ({
  page,
}) => {
  const examId = EXAMS.h2;
  const rel = `${YEAR}/exams/${examId}.json`;
  await login(page);
  const exam = await readMockJson<ExamFile>(page, rel);
  // As if its group was deleted. Klas 6 has no groups in this fixture, so the form offers none.
  await withMock(page, (m, [path, e]) => m.externalWrite(path as string, e as never), [
    rel,
    { ...exam, jaarlaag: '6', groepen: ['weg'] },
  ]);
  await toetsen(page);
  await examMenuPick(page, `[data-action="exam-menu"][data-id="${examId}"]`, 'Overzicht openen');
  const overview = page.locator('.dlg').last();
  const summary = await overview.locator('.xo-summary').innerText();
  const count = Number(/^(\d+) leerlingen/.exec(summary)![1]);
  await expect(overview.locator('.xo-table')).toContainText(
    `Niet in een groep van deze toets · ${count} leerlingen`,
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await examMenuPick(page, `[data-action="exam-menu"][data-id="${examId}"]`, 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await dlg(page).locator('#f-etitle2').fill('Andere titel');
  await expect(page.locator('#f-esave')).toBeEnabled();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  const after = await readMockJson<ExamFile>(page, rel);
  expect(after).toMatchObject({ title: 'Andere titel', groepen: ['weg'] });
});

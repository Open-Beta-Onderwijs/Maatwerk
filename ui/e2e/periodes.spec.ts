// SPDX-License-Identifier: AGPL-3.0-or-later

// The number of periodes of the school (step M5.6, M5 decisions 49 and 134): the setting under
// Instellingen › School, and the Periode fields and filter that follow it.

import { expect, test, type Page } from '@playwright/test';
import {
  examMenuPick,
  filterGroup,
  filterOption,
  login,
  openSettings,
  readMockJson,
  seedFiles,
  settledBeforeLogin,
  TEACHER,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';
import { leerlijnSeed } from './leerlijn-seed';
import { PO_ID, poExam } from './po-seed';
import { screen } from './views';

const TOETS = 'nat-toets-h1-krachten-nergie-2025-2026';
const REL = `${YEAR}/exams/${TOETS}.json`;

interface ExamFile {
  id: string;
  parent_id?: string;
}

/**
 * `periodes` in the school, the toets (with its attempts) in periode `toets`, every other exam of
 * the fixture in none, and what `more` has.
 */
async function start(
  page: Page,
  {
    periodes,
    toets,
    eerder = false,
    more = {},
  }: { periodes?: number; toets?: number; eerder?: boolean; more?: object },
): Promise<void> {
  // The fixture's year is the current one, or the one before it.
  await page.clock.setFixedTime(new Date(2026, eerder ? 8 : 1, 11, 10, 0));
  await page.goto('/');
  await settledBeforeLogin(page);
  const school = await readMockJson<object>(page, 'school.json');
  const files: Record<string, unknown> = {};
  const exams = await withMock(page, (m, dir) => m.readAllJson(dir), `${YEAR}/exams`);
  for (const exam of exams as unknown as ExamFile[]) {
    const periode = toets && [exam.id, exam.parent_id].includes(TOETS) ? `${toets}` : null;
    files[`${YEAR}/exams/${exam.id}.json`] = { ...exam, periode };
  }
  // The school last: the lock on fewer periodes looks at the exams, the fixture's have periodes.
  files['school.json'] = { ...school, ...(periodes ? { periodes } : {}) };
  await seedFiles(page, { ...files, ...more });
}

async function openSchool(page: Page): Promise<void> {
  await login(page, 'nat', 'admin');
  await openSettings(page, 'school');
}

const knop = (page: Page, n: number) =>
  page
    .getByRole('group', { name: 'Aantal periodes' })
    .getByRole('button', { name: `${n}`, exact: true });
const opslaan = (page: Page) => page.getByRole('button', { name: 'Opslaan', exact: true });
const opgeslagen = async (page: Page) =>
  (await readMockJson<{ periodes?: number }>(page, 'school.json')).periodes;
const keuzes = (page: Page) => page.locator('.dlg .per-btn');

test('a toets in periode 3: from 5 to 3, not to 2; and back up', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page, { toets: 3 });
  await openSchool(page);
  await expect(knop(page, 5)).toHaveAttribute('aria-pressed', 'true');
  for (const n of [1, 2]) {
    await expect(knop(page, n)).toBeDisabled();
    await expect(knop(page, n)).toHaveAttribute('title', new RegExp(`kan niet naar ${n}: `));
  }
  await expect(
    page.getByText(
      'Minder dan 3 kan niet: in periode 3 staan 3 toetsen van dit schooljaar of later.',
    ),
  ).toBeVisible();
  await knop(page, 3).click();
  await opslaan(page).click();
  await expect(page.getByText('Instellingen opgeslagen.')).toBeVisible();
  expect(await opgeslagen(page)).toBe(3);
  await expect(knop(page, 2)).toBeDisabled();
  await knop(page, 4).click();
  await opslaan(page).click();
  await expect.poll(() => opgeslagen(page)).toBe(4);
  expect(errors).toEqual([]);
});

test('a PO holds its periode; an earlier year and a hoofdstuk stay and are told of', async ({
  page,
}) => {
  await page.goto('/');
  const leerlijn = await leerlijnSeed(page);
  const plan = Object.fromEntries(
    Object.entries(leerlijn).filter(([rel]) => /^(leerlijn|eindtermen)\//.test(rel)),
  );
  await start(page, {
    more: {
      ...plan,
      [`${YEAR}/exams/${PO_ID}.json`]: poExam(),
      '2024-2025/exams/oud.json': poExam({ id: 'oud', kind: undefined, periode: 5 }),
    },
  });
  await openSchool(page);
  await expect(page.getByText(/^Minder dan 2 kan niet: in periode 2 staat 1 PO/)).toBeVisible();
  await expect(knop(page, 1)).toBeDisabled();
  await expect(page.locator('#school-periodes-blijft')).toBeHidden();
  await knop(page, 3).click();
  await expect(page.locator('#school-periodes-blijft')).toHaveText(
    'Boven periode 3 staan 2 hoofdstukken en 1 toets of PO van eerdere schooljaren. ' +
      'Die blijven daar staan en blijven zichtbaar.',
  );
  await opslaan(page).click();
  await expect.poll(() => opgeslagen(page)).toBe(3);
});

test('a toets that a colleague adds meanwhile refuses the save', async ({ page }) => {
  await start(page, { toets: 1 });
  await openSchool(page);
  await knop(page, 2).click();
  await withMock(
    page,
    (m, rel) => {
      const exam = JSON.parse(m.peek(rel)!) as Record<string, unknown>;
      m.externalWrite(rel, { ...exam, periode: 4 });
    },
    REL,
  );
  await opslaan(page).click();
  await expect(page.locator('.toast')).toContainText(
    "Het aantal periodes kan niet naar 2: er staan toetsen of PO's van dit schooljaar of later " +
      'in een periode die dan vervalt (periode 4: 1 toets).',
  );
  expect(await opgeslagen(page)).toBeUndefined();
  await expect(knop(page, 5)).toHaveAttribute('aria-pressed', 'true');
  await expect(knop(page, 3)).toBeDisabled();
});

test('when the use cannot be read, the choice stays open and core decides at the save', async ({
  page,
}) => {
  await start(page, { toets: 3 });
  await login(page, 'nat', 'admin');
  await withMock(page, (m) => m.fail('schoolUsage'));
  await openSettings(page, 'school');
  await expect(page.locator('#school-periodes-uitleg')).toHaveText(
    'Maatwerk kan nu niet laten zien in welke periodes toetsen staan. Bij het opslaan wordt ' +
      'gecontroleerd of een lager aantal kan.',
  );
  await knop(page, 2).click();
  await opslaan(page).click();
  await expect(page.locator('.toast')).toContainText('Het aantal periodes kan niet naar 2: ');
  expect(await opgeslagen(page)).toBeUndefined();
  await knop(page, 3).click();
  await opslaan(page).click();
  await expect.poll(() => opgeslagen(page)).toBe(3);
});

for (const periodes of [1, 2, 4])
  test(`with ${periodes} periode(s) the forms and the filter show that many`, async ({ page }) => {
    const van = Array.from({ length: periodes }, (_, i) => `${i + 1}`);
    await start(page, { periodes, toets: 1 });
    await login(page);
    await screen(page, 'toetsen');
    await expect(filterGroup(page, 'periode').locator('.fs-opt-label')).toHaveText([
      ...van.map((n) => `Periode ${n}`),
      'Zonder periode',
    ]);
    await page.locator('#btn-add-exam').click();
    await expect(keuzes(page)).toHaveText(van);
    // Nothing is chosen for the docent, also not with one periode (user, 2026-12-26).
    await expect(page.locator('.per-btn.selected')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dlg')).toHaveCount(0);
    await page.locator('#btn-add-po').click();
    await expect(keuzes(page)).toHaveText(van);
  });

test('a toets of an earlier year in a higher periode keeps it, shows it, and can be filtered on', async ({
  page,
}) => {
  await start(page, { periodes: 2, toets: 5, eerder: true });
  await login(page, 'nat', TEACHER);
  await screen(page, 'toetsen');
  await expect(filterGroup(page, 'periode').locator('.fs-opt-label')).toHaveText([
    'Periode 1',
    'Periode 2',
    'Periode 5',
    'Zonder periode',
  ]);
  await filterOption(page, 'periode', 'Periode 5').uncheck();
  await expect(page.locator(`#exam-list [data-id="${TOETS}"]`)).toHaveCount(0);
  await filterOption(page, 'periode', 'Periode 5').check();
  await examMenuPick(
    page,
    '[data-action="exam-menu"][data-kind="summary"]',
    'Verzamelkaart bewerken',
  );
  await expect(keuzes(page)).toHaveText(['1', '2', '5']);
  await expect(page.locator('.dlg .per-btn.selected')).toHaveText('5');
  await expect(page.locator('.dlg .per-btn.selected')).toHaveAttribute(
    'title',
    'De school heeft nu 2 periodes',
  );
  await page.locator('#f-sum-naam').fill('Toets 1b');
  await page.locator('.dlg').getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.dlg')).toHaveCount(0);
  expect(await readMockJson(page, REL)).toMatchObject({ title: 'Toets 1b', periode: '5' });
});

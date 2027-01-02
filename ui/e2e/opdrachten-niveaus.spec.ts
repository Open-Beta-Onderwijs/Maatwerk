// SPDX-License-Identifier: AGPL-3.0-or-later

// Opdrachten genereren for a toets with two marks: every "Cijfer onder …" names one (M6.5 c).

import { expect, test, type Page } from '@playwright/test';
import type { Exam, ScoreRecord } from '../src/domain/types';
import { CESUUR, EXAM, HV, ID, startToetsen } from './beoordeling-seed';
import { readMockJson, watchErrors } from './helpers';

/** In the havo/vwo class 20 punten (havo 5,5, vwo 4,8), 16 and 36; in the vwo class 20 and 36. */
const scores = (ids: string[]): Record<string, Partial<ScoreRecord>> =>
  Object.fromEntries(
    [20, 16, 36, 20, 36].map((n, i) => [
      ids[i]!,
      { scores: { [ID]: { q1: Math.min(20, n), q2: Math.max(0, n - 20) } } },
    ]),
  );
const KLASSEN = [
  { soort: HV, wie: [0, 1, 2] },
  { soort: ['Vwo'], wie: [3, 4] },
];
/** A rule of before 1.6, without a level. */
const OUD = [{ id: 'cijfer-oud', onder: 5.5, opdrachten: [] }];

async function open(page: Page, change: object) {
  await startToetsen(
    page,
    { obs_ids: ['obs-1'], opdrachtenCijfer: OUD, ...change },
    KLASSEN,
    scores,
  );
  const card = page.locator(`.tcard[data-exam-card="${ID}"]`);
  await card.getByRole('button', { name: 'Meer acties' }).click();
  await page.getByRole('menuitem', { name: 'Opdrachten genereren' }).click();
  return page.locator('.modal-og');
}

test('an old rule is one for havo and one for vwo; only a change saves it', async ({ page }) => {
  const errors = watchErrors(page);
  const dialog = await open(page, { norm: CESUUR });
  const rows = dialog.locator('.og-cijfer-list .og-obs');
  const welk = rows.getByRole('combobox', { name: 'Welk cijfer' });
  await expect(rows).toHaveCount(2);
  await expect(welk.nth(0)).toHaveValue('havo');
  await expect(welk.nth(1)).toHaveValue('vwo');
  // Havo: who has 16. Vwo: 20 and 16, and 20 in the vwo class.
  await expect(rows.nth(0).locator('.og-count')).toHaveText('1 · krijgen niets');
  await expect(rows.nth(1).locator('.og-count')).toHaveText('3 · krijgen niets');
  await dialog.getByRole('button', { name: 'Sluiten' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await readMockJson<Exam>(page, EXAM)).opdrachtenCijfer).toEqual(OUD);

  // The other level: the count follows, the focus stays on the field, and it is saved.
  await page
    .locator(`.tcard[data-exam-card="${ID}"]`)
    .getByRole('button', { name: 'Meer acties' })
    .click();
  await page.getByRole('menuitem', { name: 'Opdrachten genereren' }).click();
  await welk.nth(0).focus();
  await welk.nth(0).selectOption('vwo');
  await expect(rows.nth(0).locator('.og-count')).toHaveText('3 · krijgen niets');
  await expect(welk.nth(0)).toBeFocused();
  // A new rule is for the level that has none.
  await dialog.getByRole('button', { name: '+ Cijfer onder … toevoegen' }).click();
  await expect(welk).toHaveCount(3);
  await expect(welk.nth(2)).toHaveValue('havo');
  await dialog.getByRole('button', { name: 'Sluiten' }).click();
  await expect
    .poll(async () => (await readMockJson<Exam>(page, EXAM)).opdrachtenCijfer?.map((c) => c.voor))
    .toEqual(['vwo', 'vwo', 'havo']);
  expect(errors).toEqual([]);
});

test('a toets with one mark has the rule as before, without a choice', async ({ page }) => {
  const dialog = await open(page, {});
  await expect(dialog.locator('.og-cijfer-list .og-obs')).toHaveCount(1);
  await expect(dialog.getByRole('combobox', { name: 'Welk cijfer' })).toHaveCount(0);
  await expect(dialog.getByRole('textbox', { name: 'Cijfergrens' })).toHaveValue('5,5');
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// ARIA snapshots of the views of M6.4 with two marks or another taxonomie, as aria.spec.ts has of
// the ordinary ones: the overviews, the leerlingprofiel and the cards.

import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ScoreRecord } from '../src/domain/types';
import { CESUUR, HV, ID, startToetsen, VRAGEN } from './beoordeling-seed';
import { viewSettled } from './helpers';
import { screen } from './views';

const BLOOM = {
  taxonomie: 'bloom',
  questions: VRAGEN.map((q, i) => ({ ...q, rtti: '', niveau: ['O', 'C'][i] })),
};

const start = (page: Page, change: Record<string, unknown>) =>
  startToetsen(
    page,
    change,
    [
      { soort: HV, wie: [0, 1, 2] },
      { soort: HV, wie: [3, 4] },
    ],
    (ids): Record<string, Partial<ScoreRecord>> =>
      Object.fromEntries(
        [20, 28, 36, 24, 32].map((n, i) => [
          ids[i]!,
          { scores: { [ID]: { q1: Math.min(20, n), q2: Math.max(0, n - 20) } } },
        ]),
      ),
  );

async function foto(page: Page, target: Locator, name: string) {
  await viewSettled(page);
  await expect(target).toMatchAriaSnapshot({ name: `${name}.aria.yml` });
}

/** Every tab of a window in turn. */
async function tabs(page: Page, d: Locator, name: string, keys: string[]) {
  for (const key of keys) {
    await d.locator(`[data-tab="${key}"]`).click();
    await foto(page, d, `${name}-${key}`);
  }
}

test('ARIA snapshots: the overviews with two marks', async ({ page }) => {
  await start(page, { norm: CESUUR });
  await page.locator(`[data-action="exam-overview"][data-examid="${ID}"]`).click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.xo-table')).toBeVisible();
  await tabs(page, d, 'toets-twee', ['resultaten', 'cijferverdeling', 'boxplots', 'rtti-analyse']);
  await page.keyboard.press('Escape');

  await screen(page, 'groepen');
  await page.getByRole('button', { name: 'Klas 1', exact: true }).click();
  await expect(d.locator('.gl-table')).toBeVisible();
  await tabs(page, d, 'groep-twee', ['resultaten', 'cijferverdeling', 'boxplot']);
  await page.keyboard.press('Escape');
  await page.locator('[data-action="open-cohort"]').first().click();
  await expect(d.locator('.gl-table')).toBeVisible();
  await foto(page, d, 'jaarlaag-twee-resultaten');
});

test('ARIA snapshots: the leerlingprofiel with two marks', async ({ page }) => {
  await start(page, { norm: CESUUR });
  await screen(page, 'leerlingen');
  await page
    .locator('.s-card', { has: page.locator('.s-swap') })
    .first()
    .click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.pf-bars__een').first()).toBeVisible();
  // The light bar is havo, the full one vwo.
  await expect(d.locator('.pf-bars__een')).toHaveCount(2);
  await expect(d.locator('.dlg-subtitle')).toContainText(/gemiddeld havo \d+,\d · vwo \d+,\d/);
  await foto(page, d, 'profiel-twee-cijferverloop');
  await d.locator('[data-tab="analyse"]').click();
  await foto(page, d, 'profiel-twee-analyse');
});

test('ARIA snapshots: the cards with two marks', async ({ page }) => {
  await start(page, { norm: CESUUR });
  await expect(page.locator('.tcard .g-swap').first()).toBeAttached();
  await foto(page, page.locator(`.tcard[data-exam-card="${ID}"]`), 'kaart-toets-twee');
  await screen(page, 'groepen');
  await foto(page, page.locator('[data-group-card="k1"]'), 'kaart-groep-twee');
  await foto(page, page.locator('[data-cohort-card]').first(), 'kaart-jaarlaag-twee');
  await screen(page, 'leerlingen');
  await foto(
    page,
    page.locator('.s-card', { has: page.locator('.s-swap') }).first(),
    'kaart-leerling-twee',
  );
});

test('ARIA snapshots: another taxonomie', async ({ page }) => {
  await start(page, BLOOM);
  await foto(page, page.locator(`.tcard[data-exam-card="${ID}"]`), 'kaart-toets-bloom');
  await page.locator(`[data-action="exam-overview"][data-examid="${ID}"]`).click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.xo-table')).toBeVisible();
  await tabs(page, d, 'toets-bloom', ['resultaten', 'rtti-analyse']);
  await page.keyboard.press('Escape');
  await screen(page, 'groepen');
  await page.getByRole('button', { name: 'Klas 1', exact: true }).click();
  await expect(d.locator('.gl-table')).toBeVisible();
  await tabs(page, d, 'groep-bloom', ['rtti']);
});

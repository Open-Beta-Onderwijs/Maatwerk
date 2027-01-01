// SPDX-License-Identifier: AGPL-3.0-or-later

// The cards of Leerlingen, Groepen and Toetsen with a toets with two marks (M6.4 e, board 165).

import { expect, test, type Page } from '@playwright/test';
import type { ScoreRecord } from '../src/domain/types';
import { CESUUR, HV, ID, startToetsen } from './beoordeling-seed';
import { watchErrors } from './helpers';
import { screen } from './views';

/** 20, 28 and 36 punten in the havo/vwo class, 24 and 32 in the havo class. */
const scores = (ids: string[]): Record<string, Partial<ScoreRecord>> =>
  Object.fromEntries(
    [20, 28, 36, 24, 32].map((n, i) => [
      ids[i]!,
      { scores: { [ID]: { q1: Math.min(20, n), q2: Math.max(0, n - 20) } } },
    ]),
  );
const start = (page: Page) =>
  startToetsen(
    page,
    { norm: CESUUR },
    [
      { soort: HV, wie: [0, 1, 2] },
      { soort: ['Havo'], wie: [3, 4] },
    ],
    scores,
  );
/** Shows havo (a) or vwo (b) on every card, whatever the clock says. */
const toon = (page: Page, laag: 'a' | 'b') =>
  page.evaluate((v) => {
    document.documentElement.dataset.cardSwap = v;
    document.documentElement.dataset.groupSwap = v;
  }, laag);
const toetsCard = (page: Page) => page.locator(`.tcard[data-exam-card="${ID}"]`);

test('the cards fade between havo and vwo; those of an ordinary class stand still', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await start(page);
  const toets = toetsCard(page);
  const zicht = (laag: string) => toets.locator(`[data-avg] .g-swap-${laag}`);
  await expect(zicht('a')).toHaveText(/havo · 0 onvoldoendes \(0%\)$/);
  await expect(zicht('b')).toHaveText(/vwo · 1 onvoldoende \(33%\)$/);
  await expect(toets.locator('[data-count] .g-swap-still')).toHaveText('havo 5 · vwo 3');
  for (const [laag, ander] of [
    ['a', 'b'],
    ['b', 'a'],
  ] as const) {
    await toon(page, laag);
    await expect(zicht(laag)).toHaveCSS('opacity', '1');
    await expect(zicht(ander)).toHaveCSS('opacity', '0');
  }

  await screen(page, 'groepen');
  const mix = page.locator('[data-group-card="k1"]');
  await expect(mix.locator('[data-grade-stats] .g-swap-a')).toContainText('havo · ');
  await expect(mix.locator('[data-grade-stats] .g-swap-b')).toContainText('vwo · ');
  const gewoon = page.locator('[data-group-card="k2"]');
  await expect(gewoon.locator('.g-card__fails')).toHaveText(/onvoldoende/);
  await expect(gewoon.locator('.g-swap')).toHaveCount(0);

  await screen(page, 'leerlingen');
  await expect(page.locator('.s-swap')).toHaveCount(3);
  const card = page.locator('.s-card', { has: page.locator('.s-swap') }).first();
  await expect(card.locator('.s-swap-a .s-card__small')).toHaveText(/^havo · laatste \d/);
  await expect(card.locator('.s-swap-b .s-card__small')).toHaveText(/^vwo · laatste \d/);
  expect(errors).toEqual([]);
});

test('reduced motion: both stand there, still, within the card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1024, height: 768 });
  await start(page);
  const stil = toetsCard(page).locator('[data-avg] .g-swap-still');
  await expect(stil.locator('.kaart-regel')).toHaveCount(2);
  await expect(toetsCard(page).locator('[data-avg] .g-swap-a')).toBeHidden();
  await expect(stil).toBeVisible();
  await expect(stil).toContainText('havo ');
  await expect(stil).toContainText('vwo ');
  await screen(page, 'groepen');
  await expect(page.locator('[data-group-card="k1"] .g-swap-still .kaart-regel')).toHaveCount(2);
  await screen(page, 'leerlingen');
  const card = page.locator('.s-card', { has: page.locator('.s-swap') }).first();
  await expect(card.locator('.s-swap-a')).toBeHidden();
  await expect(card.locator('.s-swap__regel')).toHaveCount(2);
  expect((await card.boundingBox())!.height).toBe(66);
  expect(await card.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
});

test('the line on a card is as long as the card allows, the same for both marks (M6 decision 98)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await start(page);
  const card = toetsCard(page);
  const regels = card.locator('.g-swap > [aria-hidden] [data-krap]');
  await expect(regels).toHaveCount(2);
  const stappen = () =>
    regels.evaluateAll((els) =>
      els.map((e) => ({
        stap: (e as HTMLElement).dataset.krap!,
        past: e.scrollWidth <= e.clientWidth + 1,
      })),
    );
  const reeks = async (breedtes: number[]) => {
    const gezien: string[] = [];
    for (const width of breedtes) {
      await page.setViewportSize({ width, height: 900 });
      // The line is fitted in the frame after the change.
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
      const [havo, vwo] = await stappen();
      expect(havo!.stap).toBe(vwo!.stap);
      if (havo!.stap !== '2') expect([havo!.past, vwo!.past]).toEqual([true, true]);
      if (gezien.at(-1) !== havo!.stap) gezien.push(havo!.stap);
    }
    return gezien;
  };
  const smal = Array.from({ length: 21 }, (_, i) => 1000 - i * 20);
  expect(await reeks(smal)).toEqual(['0', '1', '2']);
  // And back: a short line is no wider than its text, so the card decides.
  expect(await reeks(smal.reverse())).toEqual(['2', '1', '0']);
});

test('Rapport genereren says that the rapport comes later; an ordinary toets has it', async ({
  page,
}) => {
  await start(page);
  await toetsCard(page).getByRole('button', { name: 'Meer acties' }).click();
  const item = page.getByRole('menuitem', { name: 'Rapport genereren' });
  await expect(item).toHaveAttribute('aria-disabled', 'true');
  await expect(item).toHaveAttribute(
    'title',
    'Het rapport voor een toets met twee cijfers komt in een volgende versie.',
  );
  await item.click({ force: true });
  await expect(page.locator('.modal-pdf')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const gewoon = page.locator(`.tcard[data-kind="solo"]:not([data-exam-card="${ID}"])`).first();
  await gewoon.getByRole('button', { name: 'Meer acties' }).click();
  await expect(item).not.toHaveAttribute('aria-disabled', 'true');
});

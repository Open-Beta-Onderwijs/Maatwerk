// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsoverzicht of a toets with two marks or another taxonomie (M6.4 b, board 162 A).

import { expect, test, type Page } from '@playwright/test';
import type { Exam, ScoreRecord } from '../src/domain/types';
import { CESUUR, EXAM, HV, ID, scoreFile, startToetsen, VRAGEN } from './beoordeling-seed';
import { readMockJson, watchErrors, withMock } from './helpers';
import { screen } from './views';

const KLASSEN = [
  { soort: HV, wie: [0, 1, 2] },
  { soort: ['Havo'], wie: [3, 4] },
];
/** 20, 28 and 36 punten in the havo/vwo class, 24 and 32 in the havo class. */
const scores = (ids: string[]): Record<string, Partial<ScoreRecord>> =>
  Object.fromEntries(
    [20, 28, 36, 24, 32].map((n, i) => [
      ids[i]!,
      { scores: { [ID]: { q1: Math.min(20, n), q2: Math.max(0, n - 20) } } },
    ]),
  );

async function openOverzicht(page: Page, change: Record<string, unknown>) {
  const ids = await startToetsen(page, change, KLASSEN, scores);
  await page.locator(`[data-action="exam-overview"][data-examid="${ID}"]`).click();
  const d = page.locator('.modal-exam-overview');
  await expect(d.locator('.xo-table')).toBeVisible();
  return { d, ids };
}

test('two marks: a column, a histogram and a boxplot row for each', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const { d } = await openOverzicht(page, { norm: CESUUR });
  await expect(d.locator('.xo-summary')).toHaveText(
    /^5 leerlingen · havo .+ · 0 onvoldoendes \(0%\) · vwo .+ · 1 onvoldoende \(33%\)$/,
  );
  await expect(d.locator('th.xo-col-grade')).toHaveText(['Cijfer Havo', 'Cijfer Vwo']);
  await expect(d.locator('.xo-grade--geen')).toHaveCount(2);
  const body = d.locator('.dlg-body');
  const past = () => body.evaluate((e) => e.scrollWidth <= e.clientWidth);
  expect(await past()).toBe(true);

  await d.locator('[data-tab="cijferverdeling"]').click();
  await expect(d.locator('.xo-hist-all .ov-hist')).toHaveCount(2);
  await expect(d.locator('.xo-hist-all .ov-hist__n')).toHaveCount(36);
  await d.getByRole('button', { name: '1 punt' }).click();
  await expect(d.locator('.xo-hist-all .ov-hist__n')).toHaveCount(20);
  await expect(d.locator('.ov-grid--vul > .ov-card')).toHaveCount(2);
  expect(await past()).toBe(true);

  await d.locator('[data-tab="boxplots"]').click();
  await expect(d.locator('.ov-box__row')).toHaveCount(5);
  expect(await past()).toBe(true);
  expect(errors).toEqual([]);
});

test('the cijfergroepen go by the mark of the switch, also after a colleague saved', async ({
  page,
}) => {
  const { d, ids } = await openOverzicht(page, { norm: CESUUR });
  await d.locator('[data-tab="rtti-analyse"]').click();
  const wissel = d.getByRole('group', { name: 'Cijfer voor de indeling' });
  const [havo, vwo] = [
    wissel.getByRole('button', { name: 'Havo' }),
    wissel.getByRole('button', { name: 'Vwo' }),
  ];
  await expect(havo).toHaveAttribute('aria-pressed', 'true');
  const sizes = d.locator('.xo-gg__head .ov-legend');
  await expect(sizes).toContainText('4–5 (0)');
  await vwo.focus();
  await page.keyboard.press('Enter');
  await expect(vwo).toHaveAttribute('aria-pressed', 'true');
  await expect(vwo).toBeFocused();
  // Vwo: 4,8 for 20 punten; the two of the havo class do not count.
  await expect(sizes).toContainText('4–5 (1)');

  const rel = scoreFile(ids[1]!);
  const now = await readMockJson<ScoreRecord & { _meta?: { rev?: number } }>(page, rel);
  await withMock(page, (m, a) => m.externalWrite(a.rel, a.json), {
    rel,
    json: {
      ...now,
      scores: { [ID]: { q1: 0, q2: 0 } },
      _meta: { ...now._meta, rev: (now._meta?.rev ?? 0) + 1 },
    },
  });
  await expect(sizes).toContainText('<4 (1)');
  await expect(vwo).toHaveAttribute('aria-pressed', 'true');
});

test('Bloom has its own tab and six levels, Geen has none', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const levels = (niveaus: string[]) =>
    VRAGEN.map((q, i) => ({ ...q, rtti: '', ...(niveaus[i] && { niveau: niveaus[i] }) }));
  const { d } = await openOverzicht(page, { taxonomie: 'bloom', questions: levels(['O', 'C']) });
  await expect(d.locator('th.xo-col-rtti')).toHaveText(['O', 'B', 'T', 'A', 'E', 'C']);
  await d.getByRole('tab', { name: 'Bloom-analyse' }).click();
  await expect(d.locator('.ov-rcard').first().locator('.ov-rcard__col')).toHaveCount(6);
  await expect(d.locator('.ov-rline svg')).toBeVisible();
  await expect(d.locator('.xo-gg')).toHaveCount(6);
  // One mark: nothing to choose.
  await expect(d.locator('[data-wissel]')).toHaveCount(0);

  // A colleague takes the taxonomie away: the tab is gone, the window goes to Resultaten.
  const now = await readMockJson<{ _meta?: { rev?: number } }>(page, EXAM);
  await withMock(page, (m, a) => m.externalWrite(a.rel, a.json), {
    rel: EXAM,
    json: {
      ...now,
      taxonomie: 'geen',
      questions: levels([]),
      _meta: { ...now._meta, rev: (now._meta?.rev ?? 0) + 1 },
    },
  });
  await expect(d.getByRole('tab', { name: /-analyse/ })).toHaveCount(0);
  await expect(d.getByRole('tab', { name: 'Resultaten' })).toHaveAttribute('aria-selected', 'true');
  await expect(d.locator('.xo-table')).toBeVisible();
  await expect(d.locator('th.xo-col-rtti')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Verzameloverzicht has the attempt that counts per mark', async ({ page }) => {
  const H = `${ID}-h`;
  // For havo easier than the original, for vwo harder.
  const norm = {
    methode: 'cesuur',
    apart: { havo: { percentage: 30, cijfer: 5.5 }, vwo: { percentage: 90, cijfer: 5.5 } },
  };
  const ids = await startToetsen(
    page,
    { norm: CESUUR },
    KLASSEN,
    (all) => {
      const recs = scores(all);
      recs[all[0]!]!.scores![H] = { q1: 19, q2: 0 };
      return recs;
    },
    { id: H, norm } as Partial<Exam> & { id: string },
  );
  await page.locator(`[data-action="exam-overview-best"][data-examid="${ID}"]`).click();
  const d = page.locator('.modal-exam-overview');
  const rij = d.locator('.ov-row', { has: page.locator(`[data-id="${ids[0]}"]`) });
  // Naam, Totaal (of the attempt for vwo), Havo and its dot column, Vwo and its dot column.
  await expect(rij.locator('td').nth(1)).toHaveText('20 / 40');
  await expect(rij.locator('td').nth(2).locator('.ov-dot')).toHaveAttribute(
    'title',
    'Herkansing (poging 2)',
  );
  await expect(rij.locator('td').nth(4)).toHaveText('4,8');
  await expect(d.locator('.xo-table .ov-dot')).toHaveCount(1);
});

test('the groepsoverzicht: the switch changes the cijfers, both averages stay', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const ids = await startToetsen(page, { norm: CESUUR }, KLASSEN, scores);
  await screen(page, 'groepen');
  await page.getByRole('button', { name: 'Klas 1', exact: true }).click();
  const d = page.locator('.modal-group-overview');
  const rij = d.locator('.ov-row', { has: page.locator(`[data-id="${ids[0]}"]`) });
  // 20 punten: 5,5 and 4,8, with this one toets also the averages.
  await expect(rij.locator('.gl-cell')).toHaveText('5,5');
  await expect(rij.locator('.ov-col-jaar').first()).toHaveText('5,5');
  await expect(rij.locator('.ov-col-jaar').nth(1)).toHaveText('4,8');
  const vwo = d.getByRole('group', { name: 'Welk cijfer' }).getByRole('button', { name: 'Vwo' });
  await vwo.focus();
  await page.keyboard.press('Enter');
  await expect(vwo).toBeFocused();
  await expect(rij.locator('.gl-cell')).toHaveText('4,8');
  await expect(rij.locator('.ov-col-jaar').first()).toHaveText('5,5');
  const past = () => d.locator('.dlg-body').evaluate((e) => e.scrollWidth <= e.clientWidth);
  expect(await past()).toBe(true);
  // The choice holds on the next tab, and where it does nothing it is not there.
  await d.locator('[data-tab="cijferverdeling"]').click();
  await expect(d.locator('#gl-tab-cijferverdeling')).toContainText('· vwo');
  await d.locator('[data-tab="rtti"]').click();
  await expect(vwo).toHaveCount(0);
  await d.locator('[data-tab="resultaten"]').click();

  // After a save of a colleague it is still vwo.
  const rel = scoreFile(ids[0]!);
  const now = await readMockJson<ScoreRecord & { _meta?: { rev?: number } }>(page, rel);
  await withMock(page, (m, a) => m.externalWrite(a.rel, a.json), {
    rel,
    json: {
      ...now,
      scores: { [ID]: { q1: 20, q2: 20 } },
      _meta: { ...now._meta, rev: (now._meta?.rev ?? 0) + 1 },
    },
  });
  await expect(rij.locator('.gl-cell')).toHaveText('10,0');
  await expect(vwo).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('the line with the onvoldoendes is as long as its card allows (M6 decisions 97 and 98)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  const { d } = await openOverzicht(page, { norm: CESUUR });
  await d.locator('[data-tab="cijferverdeling"]').click();
  const koppen = d.locator('.xo-hist-all .ov-duo__deel > .ov-card__head');
  const stand = () =>
    koppen.evaluateAll((els) =>
      els.map((e) => ({ stap: (e as HTMLElement).dataset.krap, hoog: e.clientHeight })),
    );
  const [een] = await stand();
  expect(een!.stap).toBe('0');
  await expect(koppen.first().locator('[title="onvoldoendes"]')).toHaveCount(0);

  // Narrower and narrower: each step once, and no second row before the last one.
  const gezien: string[] = [];
  for (let width = 1020; width >= 660; width -= 15) {
    await page.setViewportSize({ width, height: 900 });
    // The line is fitted in the frame after the change.
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    const [havo, vwo] = await stand();
    // The two of one card have the same form.
    expect(havo!.stap).toBe(vwo!.stap);
    if (havo!.stap !== '2') expect(Math.max(havo!.hoog, vwo!.hoog)).toBe(een!.hoog);
    if (gezien.at(-1) !== havo!.stap) gezien.push(havo!.stap!);
  }
  expect(gezien).toEqual(['0', '1', '2']);

  // The full words stay, as the text and as the tooltip.
  await expect(koppen.first()).toContainText('onvoldoendes');
  await expect(koppen.first().locator('[title="onvoldoendes"]')).toHaveCount(1);
  await expect(koppen.first().locator('[title="Havo"]')).toHaveAttribute('data-kort', 'H');

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(async () => (await stand()).map((s) => s.stap)).toEqual(['0', '0']);
  expect(errors).toEqual([]);
});

test('the jaarlaag overview: the line of a class never breaks within havo or vwo', async ({
  page,
}) => {
  await startToetsen(page, { norm: CESUUR }, KLASSEN, scores);
  await screen(page, 'groepen');
  await page.locator('[data-action="open-cohort"]').first().click();
  const kop = page.locator('.modal-group-overview .gl-class__head', { hasText: 'Klas 1' });
  await expect(kop).toContainText('vwo: 1 onvoldoende (33%)');
  let gebroken = 0;
  const controleer = async (waar: string) => {
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    // The row of each "havo" or "vwo" and of the "onvoldoende" that belongs to it.
    const rijen = await kop.evaluate((el) =>
      [...el.querySelectorAll('.kort')].map((k) => Math.round(k.getBoundingClientRect().bottom)),
    );
    expect(rijen).toHaveLength(4);
    expect([waar, rijen[0], rijen[2]]).toEqual([waar, rijen[1], rijen[3]]);
    if (rijen[0] !== rijen[2]) gebroken++;
  };
  for (let width = 1280; width >= 620; width -= 20) {
    await page.setViewportSize({ width, height: 800 });
    await controleer(`window ${width}`);
  }
  // Whether the two parts ever stand on two rows there depends on the font: they can also fit
  // together, or go to the next row together. So the first part also gets a growing margin, until
  // the second no longer fits beside it in any font.
  gebroken = 0;
  const deel = kop.locator('.gl-class__deel').first();
  const ruimte = await kop.evaluate((el) => el.clientWidth);
  const breedte = await deel.evaluate((el) => el.getBoundingClientRect().width);
  for (let marge = 0; marge + breedte < ruimte; marge += 20) {
    await deel.evaluate((el, px) => (el.style.marginLeft = `${px}px`), marge);
    await controleer(`margin ${marge}`);
  }
  // The line did need a second row somewhere.
  expect(gebroken).toBeGreaterThan(0);
});

test('the line under a name shortens the onvoldoendes, not the name of a class', async ({
  page,
}) => {
  const klassen = KLASSEN.map((k, i) => ({ ...k, naam: `3 havo ${'ab'[i]}` }));
  await startToetsen(page, { norm: CESUUR }, klassen, scores);
  await screen(page, 'groepen');
  await page.locator('[data-action="open-cohort"]').first().click();
  const regel = page.locator('.modal-group-overview .dlg-subtitle');
  await expect(regel).toHaveText(
    /^Klassen .*3 havo a.* leerlingen · R havo: .+ · R vwo: .+ · SE: /,
  );
  await expect(regel).toContainText('3 havo b');
  // The words of the three averages, and none of a name.
  const woorden = ['havo', 'onvoldoende', 'vwo', 'onvoldoende', 'onvoldoende'];
  await expect(regel.locator('.kort')).toHaveText(woorden);
});

test('the leerlingprofiel: the bars stand above the badge of their toets', async ({ page }) => {
  const LATER = `${ID}-later`;
  await startToetsen(
    page,
    { norm: CESUUR },
    KLASSEN,
    (ids) => {
      const recs = scores(ids);
      recs[ids[0]!]!.scores![LATER] = { q1: 19, q2: 8 };
      return recs;
    },
    // An ordinary toets beside the one with two marks.
    {
      id: LATER,
      parent_id: undefined,
      attempt: 1,
      volgnummer: 309,
      norm: undefined,
    } as Partial<Exam> & {
      id: string;
    },
  );
  await screen(page, 'leerlingen');
  await page
    .locator('.s-card', { has: page.locator('.s-swap') })
    .first()
    .click();
  const d = page.locator('.modal-profile');
  await expect(d.locator('.pf-bars__slot')).toHaveCount(2);
  await expect(d.locator('.pf-bars__een')).toHaveCount(2);
  const midden = (sel: string) =>
    d.locator(sel).evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return r.left + r.width / 2;
      }),
    );
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [boven, onder] of [
      ['.pf-bars__slot', '.pf-bars__badge'],
      ['.pf-bars__een', '.pf-bars__naam > span'],
    ] as const) {
      const [a, b] = [await midden(boven), await midden(onder)];
      a.forEach((x, i) => expect(Math.abs(x - b[i]!)).toBeLessThan(1));
    }
  }
});

// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsen screen and its modals (step 20; design spec 4.7, 4.11; V-11, F-12, B-05).

import { expect, test, type Page } from '@playwright/test';
import {
  eenCijfer,
  filterGroup,
  examMenuItem,
  examMenuPick,
  login,
  openStackOf,
  readMockJson,
  schoolWithVakken,
  seedFiles,
  toetsTab,
  typePunten,
  vraag,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';

interface Exam {
  id: string;
  title: string;
  parent_id?: string;
  description?: string;
  obs_ids?: string[];
  obs_from_parent?: boolean;
  type?: string;
  weging?: number;
  weging_se?: number;
  diagnostic?: boolean;
  volgnummer?: number;
  subject?: string;
  [key: string]: unknown;
}

interface Observatie {
  id: string;
  naam: string;
}

/** A folder for screenshots of the cards and stacks (visual check by hand). */
const SHOTS = process.env.TOETSEN_SHOTS;

const examFile = (id: string) => `${YEAR}/exams/${id}.json`;

async function toetsen(page: Page) {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await expect(page.locator('#screen-toetsen')).toBeVisible();
}

async function menu(page: Page, examId: string, kind: string, item: string) {
  if (kind === 'attempt') await openStackOf(page, examId);
  await examMenuPick(
    page,
    `[data-action="exam-menu"][data-id="${examId}"][data-kind="${kind}"]`,
    item,
  );
}

/** The fixture's exams, read before the app logs in. */
async function fixtureExams(page: Page): Promise<Exam[]> {
  await page.goto('/');
  return withMock(
    page,
    async (m, year) => (await m.readAllJson(`${year}/exams`)) as unknown as Exam[],
    YEAR,
  );
}

/** A nat test with a resit from the fixture. */
async function testWithResit(page: Page): Promise<{ original: Exam; resit: Exam }> {
  const exams = await fixtureExams(page);
  const resit = exams.find((e) => e.parent_id && e.subject === 'nat')!;
  return { original: exams.find((e) => e.id === resit.parent_id)!, resit };
}

const readExam = (page: Page, id: string) => readMockJson<Exam>(page, examFile(id));

test.describe('exam list (spec 4.7)', () => {
  test('Soort resultaat names the five test types; cards have a kind pill', async ({ page }) => {
    await login(page);
    await toetsen(page);
    await expect(filterGroup(page, 'soort').locator('.fs-opt')).toHaveText([
      'Toets',
      'Praktische opdracht',
      'SE-toets',
      'SE praktische opdracht',
      'Diagnostisch',
    ]);
    await expect(page.locator('.tcard .tcard-pill--kind').first()).toHaveText(/^(Toets|SE-toets)$/);
  });

  test('cards: three per row per category, periode labels, the two lines and the numbers', async ({
    page,
  }) => {
    // Three columns need 1000 px of results beside the filter sidebar (step 50, spec 2.1).
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    await toetsen(page);
    const grid = page.locator('.tgrid').first();
    await expect(page.locator('#exam-list .cat-title').first()).toHaveText(/^Havo \/ vwo 3$/);
    expect(
      await grid.evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length),
    ).toBe(3);
    await expect(grid.locator('.tgrid-per').first()).toHaveText(/^Periode \d+$/);
    // Line 1 and the RTTI line with all four categories (spec 4.7).
    const card = page.locator('.tcard[data-kind="solo"]').first();
    await expect(card.locator('.tcard-line').first()).toHaveText(
      /^\d+(,\d+)? punten( \+ \d+ bonus)? · weging rapport \d+/,
    );
    await expect(card.locator('.tcard-rtti b')).toHaveText(['R', 'T1', 'T2', 'I']);
    // The numbers fill in: count, mean ± SD, "N onvoldoendes (P%)", ten bins in the mini histogram.
    await expect(card.locator('[data-count]')).toHaveText(/^\d+ leerlingen?$/);
    await expect(card.locator('.tcard-fail')).toHaveText(
      /(\d+ onvoldoendes? \(\d+%\)|nog geen cijfers)$/,
    );
    await expect(card.locator('.tcard-bin')).toHaveCount(10);
    const box = await card.boundingBox();
    expect(Math.round(box!.height)).toBe(214);
  });

  test('a periode that starts mid-row gets a divider to its left', async ({ page }) => {
    await login(page);
    await toetsen(page);
    const cells = page.locator('.tgrid-cell');
    await expect(cells.first()).toBeVisible();
    const n = await cells.count();
    for (let i = 0; i < n; i++) {
      const cell = cells.nth(i);
      const label = (await cell.locator('.tgrid-per').textContent()) ?? '';
      const col = await cell.getAttribute('data-col');
      const divider = await cell.locator('.tgrid-divider').count();
      expect(divider, `cell ${i}`).toBe(label && col !== '0' ? 1 : 0);
    }
  });

  test('a diagnostic test: grey badge, pill, "telt niet mee"', async ({ page }) => {
    const exams = await fixtureExams(page);
    const exam = exams.find((e) => e.title && !e.parent_id && e.subject === 'nat')!;
    await seedFiles(page, {
      [examFile(exam.id)]: { ...exam, diagnostic: true, weging: 0, type: 'regular' },
    });
    await login(page);
    await toetsen(page);
    const card = page.locator('.tcard--diagnostic').first();
    await expect(card.locator('.test-badge--diagnostic')).toBeVisible();
    await expect(card.locator('.tcard-pill--kind')).toHaveText('Diagnostisch');
    await expect(card.locator('.tcard-line').first()).toHaveText(/ · telt niet mee$/);
    await expect(card.locator('.tcard-line').first()).not.toContainText('weging');
  });

  test('a click on a card opens its overview; "Overzicht openen" is in the menu', async ({
    page,
  }) => {
    await login(page);
    await toetsen(page);
    const card = page.locator('.tcard[data-kind="solo"]:not(.tcard--po)').first();
    const id = await card.getAttribute('data-exam-card');
    // Somewhere on the card that is not a button: the mini histogram.
    await card.locator('.tcard-hist').click();
    await expect(page.locator('.dlg [data-tab="resultaten"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.dlg [data-tab="resultaten"]')).toBeHidden();
    await menu(page, id!, 'solo', 'Overzicht openen');
    await expect(page.locator('.dlg [data-tab="resultaten"]')).toBeVisible();
  });

  test('a stack: closed by default, opens into a tray, closes again; remembered', async ({
    page,
  }) => {
    // Three attempts side by side need three columns; with two the third is on the next row.
    await page.setViewportSize({ width: 1400, height: 900 });
    const { original, resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    const toggle = page.locator(`[data-action="exam-attempts"][data-examid="${original.id}"]`);
    const attempt = page.locator('.ttray-card').filter({
      has: page.locator(`[data-action="exam-menu"][data-id="${resit.id}"]`),
    });
    const tray = page.locator('.ttray').filter({ has: attempt });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveText(/^\d+ pogingen ▾$/);
    await expect(attempt).toHaveAttribute('inert', '');
    expect((await tray.boundingBox())!.height).toBe(0);
    // The Verzamelkaart: numbers over the best attempt per student.
    const summary = page.locator(`.tcard[data-exam-card="${original.id}"][data-kind="summary"]`);
    await expect(summary.locator('[data-count]')).toHaveText(/^beste poging · \d+ leerlingen?$/);
    // The closed stack still shows its attempts' score warnings, named per attempt (review 33 M1).
    await expect(summary.locator('.exam-warning')).toBeVisible();
    await expect(summary.locator('.exam-warning')).toHaveAttribute(
      'title',
      /^(Origineel|Herkansing|Inhaal): .+ — (ongeldige score|onvolledige scores)/,
    );
    await expect(summary.locator('.presence-badges')).toHaveCount(3);
    await expect(toggle).toHaveAttribute('aria-controls', /^ttray-/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/stack-closed.png`, fullPage: true });

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveText('Inklappen ▴');
    await expect(attempt).not.toHaveAttribute('inert', '');
    await expect(tray.locator('.ttray-title')).toHaveText(
      `Pogingen van HV${original.volgnummer} · de beste poging per leerling telt`,
    );
    await expect(tray.locator('.ttray-outline path')).toHaveAttribute('d', /^M .* Z$/);
    // Spread: the attempt cards end side by side under the stack's row.
    await expect(async () => {
      // Not halfway the animation, where any two cards are apart.
      expect(await tray.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      const boxes = await tray
        .locator('.ttray-card')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
      const s = (await summary.boundingBox())!;
      for (const b of boxes) expect(b.top).toBeGreaterThan(s.y + s.height);
      expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(boxes.length);
    }).toPass();
    if (SHOTS) {
      // The spread animation has ended (review 1.0 m61: no fixed wait).
      await tray.evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
      await page.screenshot({ path: `${SHOTS}/stack-open.png`, fullPage: true });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({ path: `${SHOTS}/stack-open-dark.png`, fullPage: true });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    }
    // The attempt's card: label, lock pill, its own menu.
    const card = attempt.locator('.tcard');
    await expect(card.locator('.tcard-pill--attempt')).toHaveText('Herkansing');
    await expect(card.locator('.test-badge').first()).toHaveText(`HV${original.volgnummer}-H`);
    await expect(card.locator('.tcard-pill--lock')).toHaveText(
      `Observaties van HV${original.volgnummer}`,
    );
    const first = page.locator(`.ttray-card[data-stack-of="${original.id}"][data-k="0"]`);
    await expect(first.locator('.tcard-pill--attempt')).toHaveText('Origineel');
    await expect(first.locator('.tcard-pill--lock')).toHaveCount(0);

    // Stays open when the list is drawn again (session), and closes.
    await page.locator('.nav-btn[data-screen="groepen"]').click();
    await toetsen(page);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(attempt).not.toHaveAttribute('inert', '');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(attempt).toHaveAttribute('inert', '');
    await expect.poll(async () => (await tray.boundingBox())!.height).toBe(0);
  });

  test('Tab goes from an open stack toggle through its attempts, then on in the row (review 33 m3)', async ({
    page,
  }) => {
    const { original } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    const toggle = page.locator(`[data-action="exam-attempts"][data-examid="${original.id}"]`);
    await toggle.click();
    await expect(page.locator(`.ttray-card[data-stack-of="${original.id}"]`).first()).toHaveClass(
      /ttray-card--usable/,
    );
    // What Tab reaches after the toggle without the tray: the next focusable outside any tray.
    const afterToggle = await page.evaluate((id) => {
      const sel =
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
      const outer = [...document.querySelectorAll<HTMLElement>(`#exam-list :is(${sel})`)].filter(
        (el) => !el.closest('.ttray, [inert]'),
      );
      const t = document.querySelector(`[data-action="exam-attempts"][data-examid="${id}"]`);
      const next = outer[outer.indexOf(t as HTMLElement) + 1];
      next?.setAttribute('data-test-next', '1');
      return !!next;
    }, original.id);
    const where = () =>
      page.evaluate(() => {
        const a = document.activeElement as HTMLElement;
        return (
          a.closest<HTMLElement>('.ttray-card')?.dataset.stackOf ??
          (a.dataset.testNext ? 'next' : a.className)
        );
      });

    await toggle.focus();
    await page.keyboard.press('Tab');
    expect(await where()).toBe(original.id);
    await page.keyboard.press('Shift+Tab');
    await expect(toggle).toBeFocused();

    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      const w = await where();
      seen.push(w);
      if (w !== original.id) break;
    }
    expect(seen.length).toBeGreaterThan(1);
    expect(seen.slice(0, -1).every((w) => w === original.id)).toBe(true);
    if (afterToggle) expect(seen.at(-1)).toBe('next');
    // And back: Shift+Tab from there returns into the last attempt.
    await page.keyboard.press('Shift+Tab');
    expect(await where()).toBe(original.id);
  });

  test('Tab on the last element of the list moves on (review 43 M2)', async ({ page }) => {
    await login(page);
    await toetsen(page);
    const last = page.locator('#exam-list .tcard [data-action="exam-menu"]').last();
    await last.focus();
    await page.keyboard.press('Tab');
    await expect(last).not.toBeFocused();
  });

  test('an open ⋮ menu stays open while the numbers fill in (backlog 22)', async ({ page }) => {
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    // Open a menu as soon as the cards are there, while the numbers may still be skeletons.
    const btn = page.locator('.tcard [data-action="exam-menu"]').first();
    await btn.click();
    const menuEl = page.locator('.exam-menu');
    await expect(menuEl).toBeVisible();
    await expect(page.locator('.tcard [data-count] .skel')).toHaveCount(0);
    await expect(page.locator('.tcard [data-count]').first()).toHaveText(/leerling/);
    await expect(menuEl).toBeVisible();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
  });

  test('cards below a stack move down while it is open; cards beside it do not', async ({
    page,
  }) => {
    // Three columns need 1000 px of results beside the filter sidebar (step 50, spec 2.1).
    await page.setViewportSize({ width: 1920, height: 1080 });
    const { original } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    const cell = page.locator(`.tgrid-cell--stack[data-stack="${original.id}"]`);
    const grid = page.locator('.tgrid').filter({ has: cell });
    const others = grid.locator('.tgrid-cell:not(.tgrid-cell--stack)');
    const before = await others.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    const stackTop = (await cell.boundingBox())!.y;
    // Both kinds are there, else the loop below checks nothing (step 42).
    expect(before.some((t) => t <= stackTop + 1)).toBe(true);
    expect(before.some((t) => t > stackTop + 1)).toBe(true);
    await cell.locator('[data-action="exam-attempts"]').click();
    await expect(async () => {
      const after = await others.evaluateAll((els) =>
        els.map((e) => e.getBoundingClientRect().top),
      );
      after.forEach((top, i) => {
        if (before[i]! <= stackTop + 1) expect(Math.abs(top - before[i]!)).toBeLessThan(1);
        else expect(top).toBeGreaterThan(before[i]! + 200);
      });
    }).toPass();
  });

  // Review 33 m4: one open stack per row; more attempts than columns wrap to a second tray row.
  test('one open stack per row; five attempts take two tray rows', async ({ page }) => {
    // Three columns need 1000 px of results beside the filter sidebar (step 50, spec 2.1).
    await page.setViewportSize({ width: 1920, height: 1080 });
    const { original } = await testWithResit(page);
    const make = (id: string, volgnummer: number, parent?: string): Exam => ({
      ...original,
      id,
      title: parent ? `${id} — HERKANSING` : id,
      groepen: undefined, // Jaarlaag 6 has none.
      jaarlaag: '6',
      periode: 1,
      volgnummer,
      ...(parent ? { parent_id: parent, description: 'HERKANSING' } : { parent_id: undefined }),
    });
    const exams = [
      make('j6-a', 601),
      make('j6-b', 602),
      make('j6-c', 603),
      ...[1, 2, 3, 4].map((k) => make(`j6-a-h${k}`, 601, 'j6-a')),
      make('j6-b-h1', 602, 'j6-b'),
    ];
    await seedFiles(page, Object.fromEntries(exams.map((e) => [examFile(e.id), e])));
    await login(page);
    await toetsen(page);
    const toggle = (id: string) =>
      page.locator(`[data-action="exam-attempts"][data-examid="${id}"]`);
    // Both stacks share the row's tray, named after its first stack.
    await expect(page.locator('.ttray[data-stacks="j6-a j6-b"]')).toHaveCount(1);
    await toggle('j6-a').click();
    await expect(toggle('j6-a')).toHaveAttribute('aria-expanded', 'true');
    const cards = page.locator('.ttray-card[data-stack-of="j6-a"]');
    await expect(cards).toHaveCount(5);
    await expect(async () => {
      const tops = await cards.evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().top)),
      );
      // Three in the first tray row, two in the second.
      expect(new Set(tops).size).toBe(2);
      expect(tops.filter((t) => t === Math.min(...tops))).toHaveLength(3);
    }).toPass();
    // Opening the other stack of the row closes the first at once.
    await toggle('j6-b').click();
    await expect(toggle('j6-b')).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle('j6-a')).toHaveAttribute('aria-expanded', 'false');
    await expect(cards.first()).toHaveAttribute('inert', '');
  });

  // M5 decision 196: the outline ran through "Periode 2" above an open stack.
  test('the outline of an open stack stays clear of the periode above it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { original } = await testWithResit(page);
    const make = (id: string, volgnummer: number, periode: number, parent?: string): Exam => ({
      ...original,
      id,
      title: parent ? `${id} — HERKANSING` : id,
      groepen: undefined, // Jaarlaag 6 has none.
      jaarlaag: '6',
      periode,
      volgnummer,
      ...(parent ? { parent_id: parent, description: 'HERKANSING' } : { parent_id: undefined }),
    });
    // The first row starts periode 1, 2 and 3; the second row starts periode 4.
    const ids = [1, 2, 3, 4].map((periode) => ({ id: `per-${periode}`, periode }));
    const exams = ids.flatMap(({ id, periode }) => [
      make(id, 600 + periode, periode),
      make(`${id}-h`, 600 + periode, periode, id),
    ]);
    await seedFiles(page, Object.fromEntries(exams.map((e) => [examFile(e.id), e])));
    await login(page);
    await toetsen(page);
    for (const width of [1920, 1280, 900])
      for (const { id, periode } of ids) {
        await page.setViewportSize({ width, height: 1080 });
        const toggle = page.locator(`[data-action="exam-attempts"][data-examid="${id}"]`);
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        const cell = page.locator(`.tgrid-cell--stack[data-stack="${id}"]`);
        await expect(cell.locator('.tgrid-per')).toHaveText(`Periode ${periode}`);
        const outline = page.locator(`.ttray:has([data-stack-of="${id}"]) .ttray-outline`);
        await expect
          .poll(async () => {
            const text = await cell.locator('.tgrid-per').evaluate((el) => {
              const range = document.createRange();
              range.selectNodeContents(el);
              return range.getBoundingClientRect().bottom;
            });
            // The stroke lies along the top of the SVG box.
            return (await outline.boundingBox())!.y - text;
          }, `${id} at ${width} px`)
          .toBeGreaterThanOrEqual(0);
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      }
  });

  test('reduced motion: the stack switches without transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { original } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await page.locator(`[data-action="exam-attempts"][data-examid="${original.id}"]`).click();
    const card = page.locator(`.ttray-card[data-stack-of="${original.id}"]`).first();
    expect(await card.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
    await expect(card).not.toHaveAttribute('inert', '');
  });
});

test.describe('Nieuwe toets (spec 4.11)', () => {
  // Review 20 m6: wiskunde's jaarlaag and vak exclude each other's invalid pairs.
  test('wiskunde: a jaarlaag locks the vakken not taught there, a vak the other jaarlagen', async ({
    page,
  }) => {
    const WI_TEACHER = 'gebr-1756713600003';
    await page.goto('/');
    const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${WI_TEACHER}.json`);
    await seedFiles(page, {
      ...(await schoolWithVakken(page, 'wi', [['1024', '1026']])),
      [`gebruikers/${WI_TEACHER}.json`]: { ...user, actief: true },
    });
    await login(page, 'wi', WI_TEACHER);
    await toetsen(page);
    await page.locator('#btn-add-exam').click();
    const jl = (n: number) => page.locator(`.jl-btn[data-jl="${n}"]`);
    const vak = (s: string) => page.locator(`.vak-btn[data-vak="${s}"]`);

    await jl(2).click();
    for (const s of ['1024', '1025', '1026', '1027']) await expect(vak(s)).toBeDisabled();
    // The only vak of jaarlaag 2 is picked, and gone again in jaarlaag 5.
    await expect(vak('x-wisob')).toHaveAttribute('aria-pressed', 'true');
    await jl(5).click();
    await expect(vak('1025')).toBeEnabled();
    await expect(vak('x-wisob')).toBeDisabled();
    await expect(vak('x-wisob')).toHaveAttribute('aria-pressed', 'false');
    await vak('1025').click();
    await expect(vak('1025')).toHaveClass(/selected/);
    // Review 20 m5: the state is exposed as aria-pressed, the group named by its label.
    await expect(vak('1025')).toHaveAttribute('aria-pressed', 'true');
    await expect(vak('1024')).toHaveAttribute('aria-pressed', 'false');
    await expect(
      page.getByRole('dialog').getByRole('group', { name: 'Vak', exact: true }),
    ).toBeVisible();
    for (const n of [1, 2, 3]) await expect(jl(n)).toBeDisabled();
    await expect(jl(5)).toHaveClass(/selected/);
    // M3 decision 62: one category, so D takes the place of B; A and C are combined.
    await vak('1027').click();
    await expect(vak('1025')).toHaveAttribute('aria-pressed', 'false');
    await expect(vak('1027')).toHaveAttribute('aria-pressed', 'true');
    await vak('1024').click();
    await expect(vak('1027')).toHaveAttribute('aria-pressed', 'false');
    await vak('1026').click();
    await expect(vak('1024')).toHaveAttribute('aria-pressed', 'true');
    await expect(vak('1026')).toHaveAttribute('aria-pressed', 'true');
    // Jaarlaag 1-3 stay locked until the last vak is clicked off.
    await vak('1024').click();
    await expect(vak('1024')).not.toHaveClass(/selected/);
    await expect(vak('1024')).toHaveAttribute('aria-pressed', 'false');
    for (const n of [1, 2, 3]) await expect(jl(n)).toBeDisabled();
    await vak('1026').click();
    for (const n of [1, 2, 3]) await expect(jl(n)).toBeEnabled();
  });

  test('Soort is one choice; Diagnostisch sets Weging to 0, another soort brings it back', async ({
    page,
  }) => {
    await login(page);
    await toetsen(page);
    await page.locator('#btn-add-exam').click();
    const soort = page.getByRole('dialog').getByRole('group', { name: 'Soort', exact: true });
    const pta = soort.getByRole('button', { name: 'PTA' });
    const diag = soort.getByRole('button', { name: 'Diagnostisch' });
    const weging = page.locator('#f-eweging .spin-val');
    const wegingSe = page.locator('#f-eweging-se .spin-val');
    const note = page.locator('#f-diag-note');

    await expect(wegingSe).toHaveValue('—');
    await expect(wegingSe).toBeDisabled();
    await expect(note).toBeHidden();

    await page.locator('#f-eweging .spin-plus').click();
    await expect(weging).toHaveValue('1,5');

    await pta.click();
    await expect(wegingSe).toBeEnabled();
    await expect(wegingSe).toHaveValue('1');

    await diag.click();
    await expect(soort.getByRole('button', { pressed: true })).toHaveText('Diagnostisch');
    await expect(weging).toHaveValue('0');
    await expect(weging).toBeDisabled();
    await expect(wegingSe).toHaveValue('—');
    await expect(note).toBeVisible();

    await pta.click();
    await expect(soort.getByRole('button', { pressed: true })).toHaveText('PTA');
    await expect(weging).toHaveValue('1,5');
    await expect(weging).toBeEnabled();
    await expect(note).toBeHidden();
  });

  test('a diagnostic test is saved with weging 0, never PTA', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await toetsen(page);
    await page.locator('#btn-add-exam').click();
    await page.locator('#f-etitle').fill('Diagnose H2');
    await page.locator('.ss-btn[data-ss="Havo+Vwo"]').click();
    await page.locator('.jl-btn[data-jl="3"]').click();
    await page.getByRole('button', { name: 'Diagnostisch', exact: true }).click();
    await eenCijfer(page);
    await page.locator('#f-e-next').click();
    await expect(page.locator('.dlg-tab--active')).toHaveText('2 · Vragen');
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();

    const saved = await withMock(
      page,
      async (m, year) =>
        ((await m.readAllJson(`${year}/exams`)) as unknown as Exam[]).find(
          (e) => e.title === 'Diagnose H2',
        )!,
      YEAR,
    );
    expect(saved).toMatchObject({ diagnostic: true, weging: 0, type: 'regular', kind: 'toets' });
    // Kept: it applies only with PTA, and unticking D brings it back (review 20 M1).
    expect(saved.weging_se).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe('Toets bewerken (spec 4.11)', () => {
  const EMPTY = `nat-lege-toets-${YEAR}`;

  test('totals in the footer that follow the table', async ({ page }) => {
    await login(page);
    await toetsen(page);
    await menu(page, EMPTY, 'solo', 'Toets bewerken');
    await toetsTab(page, 'vragen');

    const summary = page.locator('#f-exam-summary');
    await expect(summary).toContainText('3 vragen');
    await typePunten(page, 0, 10);
    const row = vraag(page, 0);
    await row.getByRole('button', { name: 'I (inzicht)' }).click();
    await expect(summary).toContainText(/I: 10 \(\d+%\)/);
    // Review 20 m5: the row buttons expose their state.
    await expect(row.getByRole('button', { name: 'I (inzicht)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await row.getByRole('button', { name: 'Bonus' }).click();
    await expect(summary).toContainText('(+10 bonus)');
    await expect(summary).toContainText('I: 0 (0%)');
  });

  test('the question heading stays in view while the table scrolls', async ({ page }) => {
    await login(page);
    await toetsen(page);
    await menu(page, EMPTY, 'solo', 'Toets bewerken');
    await toetsTab(page, 'vragen');
    for (let i = 0; i < 25; i++) await page.locator('#f-addq').click();
    const head = page.locator('.questions-table th').first();
    const before = (await head.boundingBox())!.y;
    await page.locator('.questions-scroll').evaluate((s) => {
      s.scrollTop = 400;
    });
    await expect
      .poll(() => page.locator('.questions-scroll').evaluate((s) => s.scrollTop))
      .toBeGreaterThan(0);
    expect((await head.boundingBox())!.y).toBeCloseTo(before, 0);
  });

  test('D on an existing test: weging 0 on saving', async ({ page }) => {
    await login(page);
    await toetsen(page);
    await menu(page, EMPTY, 'solo', 'Toets bewerken');
    await toetsTab(page, 'gegevens');
    await page.getByRole('button', { name: 'Diagnostisch', exact: true }).click();
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
    await expect.poll(async () => (await readExam(page, EMPTY)).diagnostic).toBe(true);
    expect((await readExam(page, EMPTY)).weging).toBe(0);
  });

  test('an observatie the form does not offer stays on the exam (T33)', async ({ page }) => {
    const exams = await fixtureExams(page);
    const exam = exams.find((e) => e.id === EMPTY)!;
    await seedFiles(page, {
      [examFile(EMPTY)]: { ...exam, obs_ids: [...(exam.obs_ids ?? []), 'obs-elders'] },
    });
    await login(page);
    await toetsen(page);
    await menu(page, EMPTY, 'solo', 'Toets bewerken');
    await toetsTab(page, 'gegevens');
    await page.locator('#f-etitle2').fill('Andere naam');
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
    await expect.poll(async () => (await readExam(page, EMPTY)).title).toBe('Andere naam');
    expect((await readExam(page, EMPTY)).obs_ids).toContain('obs-elders');
  });
});

test.describe('Nieuwe poging (spec 4.11, F-12)', () => {
  /** A nat test without resits but with observaties. */
  async function soloTest(page: Page): Promise<Exam> {
    const exams = await fixtureExams(page);
    return exams.find(
      (e) =>
        !e.parent_id &&
        e.subject === 'nat' &&
        (e.obs_ids ?? []).length > 0 &&
        !exams.some((x) => x.parent_id === e.id),
    )!;
  }

  test('Soort poging fills and locks Beschrijving; Anders makes it editable', async ({ page }) => {
    const solo = await soloTest(page);
    await login(page);
    await toetsen(page);
    await menu(page, solo.id, 'solo', 'Inhaal / herkansing toevoegen');
    await expect(page.locator('.dlg-title')).toHaveText('Nieuwe poging');
    const desc = page.locator('#f-resit-desc');
    await expect(desc).toHaveValue('INHAAL');
    await expect(desc).toBeDisabled();

    await page.locator('.attempt-kind[data-kind="herkansing"]').click();
    await expect(desc).toHaveValue('HERKANSING');
    await expect(desc).toBeDisabled();
    await expect(page.locator('.attempt-kind[data-kind="herkansing"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await page.locator('.attempt-kind[data-kind="anders"]').click();
    await expect(desc).toHaveValue('');
    await expect(desc).toBeEnabled();
    await page.locator('#f-resit-next').click(); // no description yet
    await expect(page.locator('.toast').last()).toContainText('beschrijving');
    await expect(page.locator('#f-resit-next')).toBeVisible();

    // The arrow keys move through the cards.
    await page.locator('.attempt-kind[data-kind="anders"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(desc).toHaveValue('INHAAL');
    // Review 20 m6: the focus stays on the cards (Anders focuses its field, the arrow takes it
    // back), and only the chosen card is in the tab order (roving tabindex).
    const kind = (k: string) => page.locator(`.attempt-kind[data-kind="${k}"]`);
    await expect(kind('inhaal')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(kind('anders')).toBeFocused();
    await expect(desc).toBeEnabled();
    await expect(page.locator('.attempt-kind[tabindex="0"]')).toHaveCount(1);
    await expect(kind('anders')).toHaveAttribute('tabindex', '0');
    await page.keyboard.press('ArrowLeft');
    await expect(kind('anders')).toHaveAttribute('tabindex', '-1');
    await expect(page.locator('.attempt-kind[tabindex="0"]')).toBeFocused();
  });

  test('a new attempt copies the observaties and shows them locked', async ({ page }) => {
    const solo = await soloTest(page);
    await login(page);
    await toetsen(page);
    await menu(page, solo.id, 'solo', 'Inhaal / herkansing toevoegen');
    const chips = page.locator('#f-obs-locked .exam-obs-chip--locked');
    await expect(chips).toHaveCount(solo.obs_ids!.length);
    await expect(page.locator('.exam-lock-title')).toHaveText(
      'Observaties worden overgenomen van het origineel.',
    );
    await page.locator('#f-resit-next').click();

    // Step 2: no observatie buttons, the same lock block.
    await expect(page.locator('.dlg-title')).toHaveText('Nieuwe poging');
    await expect(page.locator('.obs-sel-btn')).toHaveCount(0);
    await expect(chips).toHaveCount(solo.obs_ids!.length);
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();

    const resit = await withMock(
      page,
      async (m, [year, parent]) =>
        ((await m.readAllJson(`${year}/exams`)) as unknown as Exam[]).find(
          (e) => e.parent_id === parent,
        )!,
      [YEAR, solo.id] as const,
    );
    expect(resit).toMatchObject({
      description: 'INHAAL',
      obs_ids: solo.obs_ids,
      obs_from_parent: true,
    });
  });

  test('editing an attempt keeps its observaties locked', async ({ page }) => {
    const { resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await menu(page, resit.id, 'attempt', 'Toets bewerken');
    await expect(page.locator('.obs-sel-btn')).toHaveCount(0);
    await toetsTab(page, 'observaties');
    await expect(page.locator('#f-obs-locked')).toBeVisible();
    await toetsTab(page, 'gegevens');
    await page.locator('#f-etitle2').fill('Nieuwe naam');
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
    await expect.poll(async () => (await readExam(page, resit.id)).title).toBe('Nieuwe naam');
    expect((await readExam(page, resit.id)).obs_ids).toEqual(resit.obs_ids);
  });

  test("the original's observaties reach its attempts", async ({ page }) => {
    const { original, resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await menu(page, original.id, 'attempt', 'Toets bewerken');
    await toetsTab(page, 'observaties');
    const chip = page.locator('.obs-sel-btn.selected').first();
    const first = (await chip.getAttribute('data-obs-id'))!;
    await chip.click();
    // The fixture has scores: it asks first, and names the attempts.
    await expect(page.locator('.dlg--confirm')).toContainText('al zijn pogingen');
    await page.locator('.dlg--confirm .btn--danger').click();
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toHaveCount(0);
    await expect
      .poll(async () => (await readExam(page, resit.id)).obs_ids)
      .toEqual(original.obs_ids!.filter((id) => id !== first));
  });

  test('Verzamelkaart: Diagnostisch goes to every attempt', async ({ page }) => {
    const { original, resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await menu(page, original.id, 'summary', 'Verzamelkaart bewerken');
    const soort = page.getByRole('dialog').getByRole('group', { name: 'Soort', exact: true });
    await expect(soort.getByRole('button')).toHaveText(['Toets', 'PTA', 'Diagnostisch']);
    await soort.getByRole('button', { name: 'PTA' }).click();
    await expect(page.locator('#f-sum-weging-se .spin-val')).toBeEnabled();
    await soort.getByRole('button', { name: 'Diagnostisch' }).click();
    await expect(page.locator('#f-sum-weging-se .spin-val')).toBeDisabled();
    await expect(page.locator('#f-sum-weging .spin-val')).toBeDisabled();
    await page.locator('#f-sum-save').click();
    await expect(page.locator('.dlg-backdrop')).toHaveCount(0);
    for (const id of [original.id, resit.id]) {
      await expect.poll(async () => (await readExam(page, id)).diagnostic).toBe(true);
      expect(await readExam(page, id)).toMatchObject({ weging: 0, type: 'regular' });
    }
  });

  // Review 20 m6: the new name reaches every attempt's title; descriptions and observaties stay.
  test('Verzamelkaart: a new name gives each resit its title, keeping description and obs_ids', async ({
    page,
  }) => {
    const { original, resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await menu(page, original.id, 'summary', 'Verzamelkaart bewerken');
    await page.locator('#f-sum-naam').fill('Nieuwe naam');
    await page.locator('#f-sum-save').click();
    await expect(page.locator('.dlg-backdrop')).toHaveCount(0);
    await expect.poll(async () => (await readExam(page, original.id)).title).toBe('Nieuwe naam');
    const [o, r] = [await readExam(page, original.id), await readExam(page, resit.id)];
    expect(r.title).toBe(`Nieuwe naam — ${resit.description}`);
    expect(r.description).toBe(resit.description);
    expect(o.description).toBe(original.description);
    expect(o.obs_ids).toEqual(original.obs_ids);
    expect(r.obs_ids).toEqual(resit.obs_ids);
  });
});

test.describe('removing an observatie from the original (F-12)', () => {
  interface ScoreFile {
    scores?: Record<string, unknown>;
    observations?: Record<string, string[]>;
  }

  /** A student with scores on the resit; the app starts with no observaties on that file. */
  async function seed(page: Page) {
    const { original, resit } = await testWithResit(page);
    const records = await withMock(
      page,
      async (m, year) =>
        (await m.readJsonDir(`${year}/scores/nat`)) as unknown as {
          name: string;
          data: ScoreFile;
        }[],
      YEAR,
    );
    const one = records.find((r) => Object.keys(r.data.scores?.[resit.id] ?? {}).length > 0)!;
    const score = `${YEAR}/scores/nat/${one.name}`;
    await seedFiles(page, { [score]: { ...one.data, observations: {} } });
    return { original, resit, data: one.data, score };
  }

  /** What another PC would do: the file changes on disk while the app runs. */
  const write = (page: Page, file: string, data: unknown) =>
    withMock(page, (m, [f, d]) => m.externalWrite(f as string, d as never), [file, data] as const);

  /** Logs in, opens the original's editor; returns an observatie ticked there. */
  async function openOriginal(page: Page, originalId: string) {
    await login(page);
    await toetsen(page);
    await menu(page, originalId, 'attempt', 'Toets bewerken');
    await toetsTab(page, 'observaties');
    return (await page.locator('.obs-sel-btn.selected').first().getAttribute('data-obs-id'))!;
  }

  test('its indications go from the original and every attempt', async ({ page }) => {
    const { original, resit, data, score } = await seed(page);
    const obsId = await openOriginal(page, original.id);
    await write(page, score, {
      ...data,
      observations: { [original.id]: [obsId], [resit.id]: [obsId] },
    });
    await page.locator(`.obs-sel-btn[data-obs-id="${obsId}"]`).click();
    await page.locator('.dlg--confirm .btn--danger').click();
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toHaveCount(0);
    await expect
      .poll(async () => (await readMockJson<ScoreFile>(page, score)).observations)
      .toEqual({ [original.id]: [], [resit.id]: [] });
  });

  test('a refused save leaves the indications alone (review 20 M2)', async ({ page }) => {
    const { original, resit, data, score } = await seed(page);
    const obsId = await openOriginal(page, original.id);
    const observations = { [original.id]: [obsId], [resit.id]: [obsId] };
    await write(page, score, { ...data, observations });
    await page.locator(`.obs-sel-btn[data-obs-id="${obsId}"]`).click();
    await page.locator('.dlg--confirm .btn--danger').click();
    await withMock(page, (m, id) => m.fail('writeJson', `/exams/${id}`), original.id);
    await page.locator('#f-esave').click();
    await expect(page.locator('.toast-persistent')).toBeVisible();
    expect((await readMockJson<ScoreFile>(page, score)).observations).toEqual(observations);
  });

  test("ticking one on and off again leaves an attempt's own alone (review 20 m1)", async ({
    page,
  }) => {
    const { original, resit, data, score } = await seed(page);
    await openOriginal(page, original.id);
    // Offered on the original, not ticked there: from now on only the resit has it.
    const chip = page.locator('.obs-sel-btn:not(.selected)').first();
    const own = (await chip.getAttribute('data-obs-id'))!;
    const observations = { [resit.id]: [own] };
    await write(page, score, { ...data, observations });
    const before = await readExam(page, resit.id);
    await write(page, examFile(resit.id), {
      ...before,
      obs_ids: [...(before.obs_ids ?? []), own],
    });
    await expect(async () => {
      expect((await readExam(page, resit.id)).obs_ids).toContain(own);
    }).toPass();

    const button = page.locator(`.obs-sel-btn[data-obs-id="${own}"]`);
    await button.click();
    await page.locator('.dlg--confirm .btn--primary').click();
    await button.click();
    await page.locator('.dlg--confirm .btn--danger').click();
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toHaveCount(0);
    await expect(page.locator('.toast').last()).toContainText('opgeslagen');
    expect((await readMockJson<ScoreFile>(page, score)).observations).toEqual(observations);
  });
});

test.describe('B-05: the summary overview shows observaties of attempts', () => {
  /** One student, only in the resit, with one observatie there; nobody else has any. */
  async function seed(page: Page, noGrade = false) {
    const { original, resit } = await testWithResit(page);
    const obsId = original.obs_ids![0]!;
    const obs = await withMock(
      page,
      async (m, id) => {
        const all = (await m.readAllJson('observaties')) as unknown as Observatie[];
        return all.find((o) => o.id === id)!.naam;
      },
      obsId,
    );
    const records = await withMock(
      page,
      async (m, year) =>
        (await m.readJsonDir(`${year}/scores/nat`)) as unknown as {
          name: string;
          data: { scores?: Record<string, unknown>; observations?: unknown };
        }[],
      YEAR,
    );
    const files: Record<string, unknown> = {};
    for (const { name, data } of records) {
      files[`${YEAR}/scores/nat/${name}`] = { ...data, observations: {} };
    }
    const one = records.find((r) => Object.keys(r.data.scores?.[resit.id] ?? {}).length > 0)!;
    const scores = { ...one.data.scores };
    delete scores[original.id];
    files[`${YEAR}/scores/nat/${one.name}`] = {
      ...one.data,
      // No grade on any attempt: no attempt counts.
      ...(noGrade ? { overrides: {} } : {}),
      scores: noGrade ? {} : scores,
      observations: { [resit.id]: [obsId] },
    };
    await seedFiles(page, files);
    return { original, obs };
  }

  test('also for a student without any grade (review 20 m3)', async ({ page }) => {
    const { original, obs } = await seed(page, true);
    await login(page);
    await toetsen(page);
    await page
      .locator(`[data-action="exam-overview-best"][data-examid="${original.id}"]`)
      .first()
      .click();
    await expect(page.locator(`#tab-resultaten td[title="${obs}"]`).first()).toBeAttached();
  });

  test('the Resultaten tab marks the observatie made on the resit', async ({ page }) => {
    const { original, obs } = await seed(page);
    await login(page);
    await toetsen(page);
    await page
      .locator(`[data-action="exam-overview-best"][data-examid="${original.id}"]`)
      .first()
      .click();
    await expect(page.locator('.dlg [data-tab="resultaten"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // The student's row is in its group's table and in the list of all students.
    await expect(page.locator(`#tab-resultaten td[title="${obs}"]`).first()).toBeAttached();
  });
});

test('after scores a max or soort change asks once; a max below an entered score is refused (decision 11)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const examId = `nat-lege-toets-${YEAR}`; // q1..q3 without scores
  type Q = { id: string; max_points: number; kind?: string };
  await page.goto('/');
  const before = await readMockJson<{ questions: Q[] }>(page, `${YEAR}/exams/${examId}.json`);
  const [m0, m1, m2] = before.questions.map((q) => q.max_points) as [number, number, number];
  expect(m0).toBeGreaterThan(0);
  expect(m1).toBeGreaterThan(0);
  const file = await withMock(
    page,
    async (m, y) => (await m.readJsonDir(`${y}/scores/nat`))[0]!,
    YEAR,
  );
  const rec = file.data as { scores?: Record<string, unknown> };
  // The mock is up before app.js has loaded: navigating away mid-import makes WebKit report
  // "Importing a module script failed", which watchErrors would catch.
  await expect(page.locator('.subject-card').first()).toBeVisible();
  await seedFiles(page, {
    [`${YEAR}/scores/nat/${file.name}`]: {
      ...rec,
      scores: { ...rec.scores, [examId]: { q1: 1, q2: m1 } },
    },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, examId, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  const punten = (i: number) => vraag(page, i).locator('.spin-val');
  const lager = (i: number) => vraag(page, i).locator('.spin-minus');
  await expect(lager(1)).toBeDisabled();
  await expect(vraag(page, 1).locator('.q-punten')).toHaveAttribute(
    'title',
    new RegExp(`score van ${m1} ingevoerd`),
  );
  // Typing below it: refused with the reason.
  await typePunten(page, 1, m1 - 1);
  await expect(punten(1)).toHaveValue(String(m1));
  await expect(page.locator('.toast').last()).toContainText(`score van ${m1} ingevoerd`);
  await expect(lager(0)).toBeEnabled();

  const next = m0 === 10 ? 9 : m0 + 1;
  await typePunten(page, 0, next);
  const ask = page.locator('.dlg', { hasText: 'veranderen de cijfers' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(ask).toHaveCount(0);
  await expect(punten(0)).toHaveValue(String(m0));
  await typePunten(page, 0, next);
  await ask.getByRole('button', { name: 'Doorgaan' }).click();
  await expect(punten(0)).toHaveValue(String(next));
  // Asked once per editor: the soort change goes straight through.
  await vraag(page, 2).getByRole('button', { name: 'Bonus' }).click();
  await expect(ask).toHaveCount(0);
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect(async () => {
    const exam = await readMockJson<{ questions: Q[] }>(page, `${YEAR}/exams/${examId}.json`);
    expect(exam.questions.map((q) => [q.max_points, q.kind ?? 'normal'])).toEqual([
      [next, before.questions[0]!.kind ?? 'normal'],
      [m1, before.questions[1]!.kind ?? 'normal'],
      [m2, 'bonus'],
    ]);
  }).toPass();
  expect(errors).toEqual([]);
});

test('review 41 M1: a family save keeps the locked top fields as the exams have them', async ({
  page,
}) => {
  await page.goto('/');
  const { original, resit } = await testWithResit(page);
  // An older exam without weging_se: the editor used to write the default, which the core's
  // family rule refuses (the attempts lack it).
  const strip = (e: Exam) => {
    const rest: Exam & { weging_se?: number } = { ...e };
    delete rest.weging_se;
    return rest;
  };
  await seedFiles(page, {
    [examFile(original.id)]: strip(original),
    [examFile(resit.id)]: strip(resit),
  });
  await login(page);
  await toetsen(page);
  await menu(page, original.id, 'attempt', 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await page.locator('#f-etitle2').fill(`${original.title} (bewerkt)`);
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect(async () => {
    const saved = (await readExam(page, original.id)) as Exam & { weging_se?: number };
    expect(saved.title).toBe(`${original.title} (bewerkt)`);
    expect(saved.weging_se).toBeUndefined();
    expect(saved.type).toBe(original.type);
  }).toPass();
});

// Review 20 m6: the confirm when only an attempt has scores; an attempt's locked top fields.
test.describe('editing a family (review 20 m6)', () => {
  test('only the attempt has scores: removing an observatie still asks, naming the attempts', async ({
    page,
  }) => {
    const { original } = await testWithResit(page);
    // Every score of the original out; the resit keeps its own.
    const files = await withMock(
      page,
      async (m, [year, id]) => {
        const out: Record<string, unknown> = {};
        for (const { name, data } of await m.readJsonDir(`${year}/scores/nat`)) {
          const rec = structuredClone(data) as Record<string, Record<string, unknown> | undefined>;
          for (const k of ['scores', 'overrides', 'observations']) delete rec[k]?.[id];
          out[`${year}/scores/nat/${name}`] = rec;
        }
        return out;
      },
      [YEAR, original.id] as const,
    );
    await seedFiles(page, files);
    await login(page);
    await toetsen(page);
    await menu(page, original.id, 'attempt', 'Toets bewerken');
    await toetsTab(page, 'vragen');
    // The original itself has no scores: adding a question does not ask.
    const questions = page.locator('.questions-table .q-rij');
    const n = await questions.count();
    await page.locator('#f-addq').click();
    await expect(questions).toHaveCount(n + 1);
    await expect(page.locator('.dlg--confirm')).toHaveCount(0);
    await toetsTab(page, 'observaties');
    await page.locator('.obs-sel-btn.selected').first().click();
    await expect(page.locator('.dlg--confirm')).toContainText('deze toets en al zijn pogingen');
  });

  test('saving an attempt keeps type, periode, weging and weging_se', async ({ page }) => {
    const { resit } = await testWithResit(page);
    await login(page);
    await toetsen(page);
    await menu(page, resit.id, 'attempt', 'Toets bewerken');
    await toetsTab(page, 'gegevens');
    await page.locator('#f-etitle2').fill(`${resit.title} (bewerkt)`);
    await page.locator('#f-esave').click();
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
    await expect
      .poll(async () => (await readExam(page, resit.id)).title)
      .toBe(`${resit.title} (bewerkt)`);
    const saved = await readExam(page, resit.id);
    for (const k of ['type', 'periode', 'weging', 'weging_se'] as const)
      expect(saved[k], k).toEqual(resit[k]);
  });
});

test('review 41 M2: after a family save that failed halfway, saving again works', async ({
  page,
}) => {
  await page.goto('/');
  const { original } = await testWithResit(page);
  await login(page);
  await toetsen(page);
  await menu(page, original.id, 'attempt', 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await page.locator('#f-etitle2').fill(`${original.title} (bewerkt)`);
  // The attempts are written first; the original then fails.
  await withMock(page, (m, id) => m.fail('writeJson', `/exams/${id}.json`), original.id);
  await page.locator('#f-esave').click();
  await expect(page.locator('.toast-persistent')).toBeVisible();
  await withMock(page, (m) => m.clearFaults());
  // The message stays until dismissed and lies over the footer.
  await page.locator('.toast-persistent .toast-dismiss').click();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg--exam-edit')).toHaveCount(0);
  await expect(async () => {
    expect((await readExam(page, original.id)).title).toBe(`${original.title} (bewerkt)`);
  }).toPass();
});

// Decision 188: a wiskunde test for several vakken.
test('wiskunde: adding C to an A test renumbers it and links the observatie to C', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const WI_TEACHER = 'gebr-1756713600003';
  await page.goto('/');
  // Wait for the start screen: the mock is up before app.js has loaded, and login's navigation
  // would abort that import (WebKit: "Importing a module script failed.", CI 53e).
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${WI_TEACHER}.json`);
  const id = 'wi-e2e-ac';
  await seedFiles(page, {
    [`gebruikers/${WI_TEACHER}.json`]: { ...user, actief: true },
    ...(await schoolWithVakken(page, 'wi', [['1024', '1026']])),
    'observaties/obs-e2e-wa.json': {
      id: 'obs-e2e-wa',
      naam: 'Alleen A',
      icon: '🔢',
      subjects: ['1024'],
      jaarlagen: ['5'],
      schoolsoort: [],
    },
    [examFile(id)]: {
      id,
      title: 'Kansrekening',
      subject: 'wi',
      kind: 'toets',
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      vakken: ['1024'],
      volgnummer: 501,
      type: 'regular',
      diagnostic: false,
      weging: 1,
      weging_se: 1,
      n_term: 1,
      structureMode: 'roman',
      obs_ids: ['obs-e2e-wa'],
      questions: [{ id: 'q1', section: 'I', number: 1, max_points: 2, rtti: 'R' }],
    },
  });
  await login(page, 'wi', WI_TEACHER);
  await toetsen(page);
  await menu(page, id, 'solo', 'Toets bewerken');
  const field = page.locator('.vak-field');
  await expect(field.locator('.vak-btn[data-vak="1024"]')).toHaveAttribute('aria-pressed', 'true');
  await toetsTab(page, 'gegevens');
  await field.locator('.vak-btn[data-vak="1026"]').click();
  const note = field.locator('.vak-note');
  await expect(note).toContainText(/van V5A01 in V5AC\d\d\./);
  const after = (/in (V5AC\d\d)\./.exec((await note.textContent()) ?? '') ?? [])[1]!;
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Observaties koppelen' });
  await expect(ask).toContainText('niet gekoppeld aan alle vakken van deze toets');
  await expect(ask).toContainText('Alleen A: + Wiskunde C');
  await ask.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect(async () => {
    const saved = await readExam(page, id);
    expect(saved.vakken).toEqual(['1024', '1026']);
    const obs = await readMockJson<{ subjects: string[] }>(page, 'observaties/obs-e2e-wa.json');
    expect(obs.subjects).toEqual(['1024', '1026']);
  }).toPass();
  await expect(page.locator(`[data-exam-card="${id}"]`)).toContainText(after);
  expect(errors).toEqual([]);
});

test('wiskunde: Annuleren in the observatie question saves nothing', async ({ page }) => {
  const WI_TEACHER = 'gebr-1756713600003';
  await page.goto('/');
  const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${WI_TEACHER}.json`);
  const id = 'wi-e2e-cancel';
  const exam = {
    id,
    title: 'Vectoren',
    subject: 'wi',
    kind: 'toets',
    jaarlaag: '5',
    schoolsoort: ['Vwo'],
    vakken: ['1024'],
    volgnummer: 502,
    type: 'regular',
    diagnostic: false,
    weging: 1,
    weging_se: 1,
    n_term: 1,
    structureMode: 'roman',
    obs_ids: ['obs-e2e-wa2'],
    questions: [{ id: 'q1', section: 'I', number: 1, max_points: 2, rtti: 'R' }],
  };
  await seedFiles(page, {
    [`gebruikers/${WI_TEACHER}.json`]: { ...user, actief: true },
    'observaties/obs-e2e-wa2.json': {
      id: 'obs-e2e-wa2',
      naam: 'Ook alleen A',
      icon: '🔢',
      subjects: ['1024'],
      jaarlagen: ['5'],
      schoolsoort: [],
    },
    [examFile(id)]: exam,
  });
  await login(page, 'wi', WI_TEACHER);
  await toetsen(page);
  await menu(page, id, 'solo', 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await page.locator('.vak-field .vak-btn[data-vak="1025"]').click();
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Observaties koppelen' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(ask).toBeHidden();
  // The editor stays open; nothing was written.
  await expect(page.locator('#f-esave')).toBeVisible();
  expect((await readExam(page, id)).vakken).toEqual(['1024']);
  const obs = await readMockJson<{ subjects: string[] }>(page, 'observaties/obs-e2e-wa2.json');
  expect(obs.subjects).toEqual(['1024']);
});

// Review 1.0 m10 (09 m1): the observaties are widened after the exam save, so a refused exam save
// leaves them as they were.
test('wiskunde: a refused exam save does not widen the observaties', async ({ page }) => {
  const WI_TEACHER = 'gebr-1756713600003';
  await page.goto('/');
  const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${WI_TEACHER}.json`);
  const id = 'wi-e2e-refused';
  await seedFiles(page, {
    [`gebruikers/${WI_TEACHER}.json`]: { ...user, actief: true },
    'observaties/obs-e2e-wa3.json': {
      id: 'obs-e2e-wa3',
      naam: 'Nog eens alleen A',
      icon: '🔢',
      subjects: ['1024'],
      jaarlagen: ['5'],
      schoolsoort: [],
    },
    [examFile(id)]: {
      id,
      title: 'Matrices',
      subject: 'wi',
      kind: 'toets',
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      vakken: ['1024'],
      volgnummer: 503,
      type: 'regular',
      diagnostic: false,
      weging: 1,
      weging_se: 1,
      n_term: 1,
      structureMode: 'roman',
      obs_ids: ['obs-e2e-wa3'],
      questions: [{ id: 'q1', section: 'I', number: 1, max_points: 2, rtti: 'R' }],
    },
  });
  await login(page, 'wi', WI_TEACHER);
  await toetsen(page);
  await menu(page, id, 'solo', 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  await page.locator('.vak-field .vak-btn[data-vak="1025"]').click();
  await withMock(page, (m, p) => m.fail('writeJson', p), examFile(id));
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Observaties koppelen' });
  await ask.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.toast').last()).toBeVisible();
  await expect(page.locator('#f-esave')).toBeVisible();
  expect((await readExam(page, id)).vakken).toEqual(['1024']);
  const obs = await readMockJson<{ subjects: string[] }>(page, 'observaties/obs-e2e-wa3.json');
  expect(obs.subjects).toEqual(['1024']);
});

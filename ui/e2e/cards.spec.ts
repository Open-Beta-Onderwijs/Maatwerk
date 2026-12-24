// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 27: student cards (F-07, F-08) and group cards (F-09); the admin keeps
// the plain student list (spec 4.3, 4.4, 4.9). Numbers from the fixture, the
// same as the group overview's Jaar column (docs/archive/phase-2/step-27-card-numbers.md).

import { expect, test } from '@playwright/test';
import { YEAR, cardMenu, login, readMockJson, seedFiles, withMock } from './helpers';
import { screen } from './views';

test('a student card shows bars, the year average with the trend and the last grade', async ({
  page,
}) => {
  await login(page);
  await screen(page, 'leerlingen');
  // In two groups of the sectie (3 nat cluster, 3a nat): a card in each (M3 decision 46).
  const card = page.locator('.s-card', { hasText: 'Sem van den Dekker' }).last();
  await expect(card.locator('.s-card__avg-value')).toHaveText('7,7');
  await expect(card.locator('.trend-arrow')).toHaveAttribute('aria-label', 'Trend: sterk omlaag');
  await expect(card.locator('.s-card__small')).toHaveText('laatste 5,4');
  await expect(card.locator('.s-card__bar')).toHaveCount(4);
  await expect(card.locator('.s-card__nr')).toHaveText('900004');
  // Cards in a grid: the second card sits next to the first.
  const boxes = await page
    .locator('.s-card')
    .evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect().top));
  expect(boxes[0]).toBe(boxes[1]);
  // The whole card opens the profile.
  await card.click();
  await expect(page.locator('.dlg')).toContainText('Sem van den Dekker');
});

// Review 26-28 m8: the tiny fixture has no years 4-6, so the upper-school fill is seeded.
test('an upper-school card alternates "laatste" with the SE average', async ({ page }) => {
  await page.goto('/');
  const studentsFile = `${YEAR}/students-${YEAR}.json`;
  const file = await readMockJson<{ students: Record<string, unknown>[] }>(page, studentsFile);
  const exams = await withMock(
    page,
    async (m, y) => (await m.readAllJson(`${y}/exams`)) as Record<string, unknown>[],
    YEAR,
  );
  // Sem van den Dekker (900004) in 5 vwo; every nat test of the year counts for the SE.
  const files: Record<string, unknown> = {
    [studentsFile]: {
      ...file,
      students: file.students.map((s) =>
        String(s.id) === '900004' ? { ...s, jaarlaag: '5', stamklas: '5v1' } : s,
      ),
    },
  };
  for (const e of exams)
    if (e.subject === 'nat' && e.kind !== 'po' && !e.diagnostic)
      files[`${YEAR}/exams/${String(e.id)}.json`] = { ...e, type: 'pta', weging_se: 1 };
  await seedFiles(page, files);
  await login(page);
  await screen(page, 'leerlingen');
  // In two groups of the sectie (3 nat cluster, 3a nat): a card in each (M3 decision 46).
  const card = page.locator('.s-card', { hasText: 'Sem van den Dekker' }).last();
  await expect(card.locator('.s-card__swap-a')).toHaveText('laatste 5,4');
  await expect(card.locator('.s-card__swap-b')).toHaveText(/^SE \d+,\d$/);
  await expect(card.locator('.s-card__swap')).toHaveAttribute('title', /^Laatste 5,4 · SE \d+,\d/);
  // A lower-school card keeps the single line.
  const lower = page.locator('.s-card').filter({ hasNotText: 'Sem van den Dekker' }).first();
  await expect(lower.locator('.s-card__swap')).toHaveCount(0);
});

test('a search keeps the numbers on the cards (computed once per data change)', async ({
  page,
}) => {
  await login(page);
  await screen(page, 'leerlingen');
  await expect(page.locator('.s-card__avg-value').first()).toBeVisible();
  const before = await page.evaluate(
    () =>
      (window as unknown as { __maatwerkMock: { calls: unknown[][] } }).__maatwerkMock.calls.length,
  );
  await page.locator('#student-search').fill('Sem');
  // At once from the cache: no blank card, no new reads.
  await expect(page.locator('.s-card')).toHaveCount(2); // in both groups
  await expect(page.locator('.s-card__avg-value')).toHaveText(['7,7', '7,7']);
  const reads = await page.evaluate(
    (n) =>
      (window as unknown as { __maatwerkMock: { calls: unknown[][] } }).__maatwerkMock.calls
        .slice(n)
        .filter((c) => ['ensureYear', 'readAllJson', 'vakNumbers'].includes(String(c[0]))).length,
    before,
  );
  expect(reads).toBe(0);
});

test('a group card shows mean ± SD and % onvoldoende; it opens the group overview', async ({
  page,
}) => {
  await login(page);
  await screen(page, 'groepen');
  const card = page.locator('[data-group-card]', { hasText: '3a nat' });
  await expect(card.locator('.g-card__line')).toHaveText('4,9 ± 1,1');
  await expect(card.locator('.g-card__fails')).toHaveText('7 onvoldoende (88%)');
  await expect(card.locator('.g-card__fails')).toHaveClass(/g-card__fails--alarm/);
  await expect(card.locator('.g-card__meta')).toHaveText('Docent van Natuur · 8 leerlingen');
  await expect(card.locator('.g-card__names')).toContainText('Bram, D');
  // F-35: the exam card's distribution, top right; mean and % onvoldoende bottom right.
  const dist = card.getByRole('img', { name: 'Verdeling van de rapportcijfers' });
  await expect(dist.locator('.tcard-bin')).toHaveCount(10);
  const rect = async (l: typeof card) => (await l.boundingBox())!;
  const [c, d, m, g] = [
    await rect(card),
    await rect(dist),
    await rect(card.locator('.g-card__meta')),
    await rect(card.locator('.g-card__grades')),
  ];
  expect(c.x + c.width - (d.x + d.width)).toBeLessThan(24);
  expect(d.y + d.height).toBeLessThanOrEqual(g.y + 1);
  expect(g.x).toBeGreaterThan(m.x + m.width);
  // A click on the distribution or the numbers opens the group too (review 46 M1).
  // (By position: the card's 1 px hover lift keeps Playwright's stability wait busy.)
  for (const area of [dist, card.locator('.g-card__mean')]) {
    const r = await rect(area);
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await expect(page.locator('.dlg .gl-th').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.dlg')).toHaveCount(0);
  }
  // Anywhere on the card (the name's button covers it).
  const box = (await card.boundingBox())!;
  await page.mouse.click(box.x + box.width - 30, box.y + box.height - 12);
  await expect(page.locator('.dlg .gl-th').first()).toBeVisible();
  // The onvoldoendes after the count, as on the card (user, 2026-12-11).
  await expect(page.locator('.dlg .dlg-subtitle')).toHaveText(
    // 3a has a PTA test, so the overview has an SE column: R and SE, labelled.
    'Docent van Natuur · 8 leerlingen · R: 7 onvoldoende (88%) · SE: 7 onvoldoende (88%)',
  );
  // U18 (user 2026-11-30, replaces board 45's 8px gap): a 1px line before every periode but the
  // first and before JAAR.
  await expect(page.locator('.dlg .gl-th', { hasText: 'JAAR' })).toHaveCSS(
    'border-left-width',
    '1px',
  );
  await expect(page.locator('.dlg .gl-th').first()).toHaveCSS('border-left-width', '0px');
});

/**
 * "5x nat": an upper-school group with the students of 3a nat (a group with students keeps its
 * jaarlaag, so a new one), every nat test counting for the SE (decision 97).
 */
async function seedUpperGroup(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  const group = await readMockJson<Record<string, unknown>>(
    page,
    `${YEAR}/groups/3a-nat-${YEAR}.json`,
  );
  const exams = await withMock(
    page,
    async (m, y) => (await m.readAllJson(`${y}/exams`)) as Record<string, unknown>[],
    YEAR,
  );
  const id = `5x-nat-${YEAR}`;
  const files: Record<string, unknown> = {
    [`${YEAR}/groups/${id}.json`]: {
      ...group,
      _meta: undefined,
      id,
      name: '5x nat',
      jaarlaag: '5',
    },
  };
  for (const e of exams)
    if (e.subject === 'nat' && e.kind !== 'po' && !e.diagnostic)
      files[`${YEAR}/exams/${String(e.id)}.json`] = { ...e, type: 'pta', weging_se: 1 };
  await seedFiles(page, files);
}

test('an upper-school group card fades Rapport and SE at 1,5x the student interval', async ({
  page,
}) => {
  await seedUpperGroup(page);
  await page.clock.install();
  await login(page);
  await screen(page, 'groepen');
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const card = page.locator('[data-group-card]', { hasText: '5x nat' });
  const grades = card.locator('.g-card__grades');
  await expect(grades.locator('.g-swap-a')).toHaveText(/^R \d,\d ± \d,\d\d+ onvoldoende \(\d+%\)$/);
  await expect(grades.locator('.g-swap-b')).toHaveText(
    /^SE \d,\d ± \d,\d\d+ onvoldoende \(\d+%\)$/,
  );
  const distA = card.locator('.g-card__dist .g-swap-a');
  await expect(distA.getByRole('img', { includeHidden: true })).toHaveAttribute(
    'aria-label',
    'Verdeling van de rapportcijfers',
  );
  // The screen reader reads the still layer only: both values, never one about to change.
  await expect(grades.locator('.g-swap-still')).toHaveText(
    /^SE .* · R \d,\d ± \d,\d\d+ onvoldoende \(\d+%\)$/,
  );
  const html = page.locator('html');
  const shows = async (side: 'a' | 'b') => {
    await expect(html).toHaveAttribute('data-group-swap', side);
    await expect(grades.locator('.g-swap-a')).toHaveCSS('opacity', side === 'a' ? '1' : '0');
    await expect(grades.locator('.g-swap-b')).toHaveCSS('opacity', side === 'a' ? '0' : '1');
    await expect(distA).toHaveCSS('opacity', side === 'a' ? '1' : '0');
    // Only the shown layer takes the mouse: its own bar tooltips (review 46 m1).
    await expect(distA).toHaveCSS('pointer-events', side === 'a' ? 'auto' : 'none');
  };
  const now = (await html.getAttribute('data-group-swap')) as 'a' | 'b';
  await shows(now);
  // The clock ticks every 2,25 s; the group side flips every third tick (6,75 s).
  const ticksToFlip = async () => {
    for (let k = 1; k <= 3; k++) {
      await page.clock.runFor(2250);
      if ((await html.getAttribute('data-group-swap')) !== now) return k;
    }
    return 0;
  };
  expect(await ticksToFlip()).toBeGreaterThan(0);
  await shows(now === 'a' ? 'b' : 'a');
  await page.clock.runFor(4500);
  await shows(now === 'a' ? 'b' : 'a');
  await page.clock.runFor(2250);
  await shows(now);
});

test('the admin keeps the plain student list, without grades', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await screen(page, 'leerlingen');
  await expect(page.locator('#student-list .s-row').first()).toBeVisible();
  await expect(page.locator('#student-list .s-card')).toHaveCount(0);
  await expect(page.locator('#student-list .trend-arrow')).toHaveCount(0);
  await expect(page.locator('[data-action="edit-student"]').first()).toBeVisible();
  // Group cards for the admin too, with Bewerken and Verwijderen in the ⋮ menu.
  await screen(page, 'groepen');
  const card = page.locator(`[data-group-card="3a-nat-${YEAR}"]`);
  await card.getByRole('button', { name: 'Meer acties' }).click();
  // A group with students cannot be deleted: the item says why.
  await expect(page.getByRole('menuitem', { name: 'Verwijderen' })).toHaveAttribute(
    'title',
    'Deze groep heeft leerlingen en kan dus niet worden verwijderd.',
  );
  await page.getByRole('menuitem', { name: 'Bewerken', exact: true }).click();
  await expect(page.locator('#f-gname')).toBeVisible();
});

test('the "laatste / SE" swap follows the one clock on <html> (spec 4.3)', async ({ page }) => {
  // A fake clock: the real 4,5 s interval cannot flip in the middle of a check (review 33b m4).
  await page.clock.install();
  await login(page);
  await screen(page, 'leerlingen');
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  // The tiny fixture has no years 4-6: one swap in the markup of card-html.ts.
  await page.evaluate(() => {
    const slot = document.querySelector('#student-list .s-card')!;
    slot.insertAdjacentHTML(
      'beforeend',
      '<span class="s-card__swap" id="swap-probe"><span class="s-card__swap-a">laatste</span><span class="s-card__swap-b">SE</span><span class="s-card__swap-both">both</span></span>',
    );
  });
  const html = page.locator('html');
  const a = page.locator('#swap-probe .s-card__swap-a');
  const b = page.locator('#swap-probe .s-card__swap-b');
  const shows = async (side: 'a' | 'b') => {
    await expect(html).toHaveAttribute('data-card-swap', side);
    await expect(a).toHaveCSS('opacity', side === 'a' ? '1' : '0');
    await expect(b).toHaveCSS('opacity', side === 'a' ? '0' : '1');
  };
  const now = (await html.getAttribute('data-card-swap')) as 'a' | 'b';
  const other = now === 'a' ? 'b' : 'a';
  await shows(now);
  // Half a cycle later the other value shows (the cross-fade runs on real time).
  await page.clock.runFor(4500);
  await shows(other);
  await page.clock.runFor(4500);
  await shows(now);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('cards do not move on hover', async ({ page }) => {
    await login(page);
    await screen(page, 'leerlingen');
    const card = page.locator('.s-card').first();
    await card.hover();
    await expect(card).toHaveCSS('transform', 'none');
  });

  test('an upper-school group card stands still: SE and R on one line, the R distribution', async ({
    page,
  }) => {
    await seedUpperGroup(page);
    await login(page);
    await screen(page, 'groepen');
    const card = page.locator('[data-group-card]', { hasText: '5x nat' });
    await expect(card.locator('.g-card__grades .g-swap-a')).toBeHidden();
    await expect(card.locator('.g-card__grades .g-swap-b')).toBeHidden();
    await expect(card.locator('.g-card__grades .g-swap-still')).toBeVisible();
    await expect(card.locator('.g-card__grades .g-swap-still .g-card__line')).toHaveText(
      /^SE \d,\d ± \d,\d · R \d,\d ± \d,\d$/,
    );
    await expect(card.getByRole('img', { name: 'Verdeling van de rapportcijfers' })).toBeVisible();
  });
});

test('removing a student with scores from a group asks first; the scores stay (edit-locks 2.2)', async ({
  page,
}) => {
  const group = `3a-nat-${YEAR}`;
  await login(page, 'nat', 'admin'); // the group's composition: admin (edit-locks 2.2)
  await screen(page, 'groepen');
  await cardMenu(page.locator(`[data-group-card="${group}"]`), 'Bewerken');
  const withData = new Set(await withMock(page, (m, y) => m.studentsWithData(y), YEAR));
  const boxes = page.locator(`input[type="checkbox"][data-group-id="${group}"]:checked`);
  const ids = await boxes.evaluateAll((els) =>
    els.map((e) => (e as HTMLInputElement).dataset.studentId!),
  );
  const sid = ids.find((id) => withData.has(id))!;
  expect(sid).toBeTruthy();
  await page
    .locator(`input[type="checkbox"][data-group-id="${group}"][data-student-id="${sid}"]`)
    .uncheck();
  const save = page.getByRole('button', { name: 'Opslaan', exact: true });
  await save.click();
  const ask = page.locator('.dlg', { hasText: 'De scores blijven bewaard' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('#f-gname')).toBeVisible();
  const kept = await readMockJson<{ student_ids: string[] }>(page, `${YEAR}/groups/${group}.json`);
  expect(kept.student_ids.map(String)).toContain(sid);

  await save.click();
  await ask.getByRole('button', { name: 'Doorgaan' }).click();
  await expect(page.locator('#f-gname')).toHaveCount(0);
  await expect(async () => {
    const g = await readMockJson<{ student_ids: string[] }>(page, `${YEAR}/groups/${group}.json`);
    expect(g.student_ids.map(String)).not.toContain(sid);
  }).toPass();
});

// Review 1.0 M5, decision 225: Groep bewerken writes only what the teacher changed; a
// colleague's change to another group of the jaarlaag while the dialog is open stays.
test('Groep bewerken keeps a colleague’s change to another group of the jaarlaag (decision 225)', async ({
  page,
}) => {
  const group = `3a-nat-${YEAR}`;
  await login(page, 'nat', 'admin');
  await screen(page, 'groepen');
  await cardMenu(page.locator(`[data-group-card="${group}"]`), 'Bewerken');
  const sibling = await page
    .locator('input[type="checkbox"][data-group-id]:checked')
    .evaluateAll(
      (els, g) => els.map((e) => (e as HTMLInputElement).dataset.groupId!).find((id) => id !== g),
      group,
    );
  expect(sibling).toBeTruthy();
  const rel = `${YEAR}/groups/${sibling}.json`;
  const before = await readMockJson<{ student_ids: string[]; _meta: { rev: number } }>(page, rel);
  const gone = String(before.student_ids[0]);
  // Another PC takes a student out of the sibling group.
  await withMock(page, (m, [path, g]) => m.externalWriteText(path, JSON.stringify(g)), [
    rel,
    {
      ...before,
      student_ids: before.student_ids.slice(1),
      _meta: { ...before._meta, rev: before._meta.rev + 1 },
    },
  ] as const);
  // This teacher changes only the docenten of the edited group.
  await page.locator('.docent-toggle').first().click();
  await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await expect(page.locator('.toast').last()).toHaveText('Groep opgeslagen.');
  const after = await readMockJson<{ student_ids: string[] }>(page, rel);
  expect(after.student_ids.map(String)).not.toContain(gone);
});

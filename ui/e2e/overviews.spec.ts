// SPDX-License-Identifier: AGPL-3.0-or-later

// The overview modals of step 29 (design spec 3.10, 4.5, 4.6; boards 45, 46): tabs, the grade
// tooltip, the resit dot and the Stapgrootte toggle.

import { expect, test, type Locator, type Page } from '@playwright/test';
import { login, readMockJson, seedFiles, withMock, YEAR } from './helpers';
import { havoToHavoVwo, PO_ID, poExam, poSeed, RUBRIC_ID } from './po-seed';
import { screen } from './views';

async function openGroupOverview(page: Page, withPo = false) {
  await page.goto('/');
  if (withPo) await seedFiles(page, await poSeed(page, { grading: true }));
  await login(page);
  await screen(page, 'groepen');
  await page.getByRole('button', { name: '3a nat', exact: true }).click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.gl-table')).toBeVisible();
  return d;
}

test.describe('group overview (board 45)', () => {
  test('has five tabs, each rendered when opened', async ({ page }) => {
    const d = await openGroupOverview(page);
    await expect(d.locator('[role="tab"]')).toHaveText([
      'Resultaten',
      'Cijferverdeling',
      'Boxplot',
      'Niveau-analyse',
      'Observaties',
    ]);
    const columns = await d.locator('.gl-table thead th.gl-col:not(.gl-col--jaar)').count();
    expect(columns).toBeGreaterThan(0);
    await expect(d.locator('.ov-foot__label')).toHaveText(['GEMIDDELDE', 'STANDAARDDEVIATIE']);

    await d.locator('[data-tab="cijferverdeling"]').click();
    await expect(d.locator('#gl-tab-cijferverdeling .ov-hist')).toHaveCount(columns);
    // Step 1: ten bins with a count above every bar, the 5,5 line in every card.
    const first = d.locator('#gl-tab-cijferverdeling .ov-hist').first();
    await expect(first.locator('.ov-hist__n')).toHaveCount(10);
    await expect(first.locator('.ov-hist__labels span').first()).toHaveText('<1,5');
    await expect(first.locator('.ov-hist__pass')).toBeAttached();

    await d.locator('[data-tab="boxplot"]').click();
    await expect(d.locator('#gl-tab-boxplot .ov-box__row')).toHaveCount(columns);
    await expect(d.locator('#gl-tab-boxplot .ov-box__dot').first()).toBeVisible();

    await d.locator('[data-tab="rtti"]').click();
    await expect(d.locator('#gl-tab-rtti .ov-rline svg')).toBeVisible();
    await expect(d.locator('#gl-tab-rtti .ov-rtti-legend')).toContainText('T1 training');
    await expect(d.locator('#gl-tab-rtti .ov-rtti-legend')).toContainText('T2 transfer');
    await expect(d.locator('#gl-tab-rtti .ov-rcard').first()).toBeVisible();

    await d.locator('[data-tab="observaties"]').click();
    await expect(d.locator('#gl-tab-observaties .ov-heat')).toBeVisible();
    await expect(d.locator('#gl-tab-observaties .ov-heat__tot').first()).toHaveText(/^\d+×$/);
  });

  test('a grade tooltip lists the observaties of that cell', async ({ page }) => {
    const d = await openGroupOverview(page);
    const cell = d.locator('td.gl-cell:has(.ov-grade__pill--obs)').first();
    await cell.hover();
    const tip = page.locator('.ov-tip');
    await expect(tip).toBeVisible();
    await expect(tip.locator('.ov-tip__head')).toHaveText(/^HV\d+ .+: \d+,\d$/);
    await expect(tip.locator('.ov-tip__obs').first()).toBeVisible();
    // Leaving the table hides it.
    await d.locator('.dlg-title, h2').first().hover();
    await expect(tip).toBeHidden();
  });

  test('the resit dot sits right of the pill without moving it', async ({ page }) => {
    const d = await openGroupOverview(page);
    const dot = d.locator('.gl-cell .ov-dot').first();
    await expect(dot).toBeVisible();
    await expect(dot).toHaveAttribute('title', /^(Herkansing|Inhaal) \(poging \d\)$/);
    // Pills in the column stay aligned: the one with a dot has the same x as the others.
    const cell = d.locator('td.gl-cell:has(.ov-dot)').first();
    const col = await cell.evaluate((td) => (td as HTMLTableCellElement).cellIndex);
    const xs = await d
      .locator(`.gl-table tbody tr td:nth-child(${col + 1}) .ov-pill`)
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(xs).size).toBe(1);
    await cell.hover();
    await expect(page.locator('.ov-tip')).toContainText(/(Herkansing|Inhaal) \(poging \d\)/);
  });

  test('a PO column shows the PO grade with its projectgroep in the tooltip', async ({ page }) => {
    const d = await openGroupOverview(page, true);
    const head = d.locator('.gl-table thead th.gl-col', {
      has: page.locator('.test-badge--se-po, .test-badge--po'),
    });
    await expect(head).toHaveCount(1);
    const col = await head.evaluate((th) => (th as HTMLTableCellElement).cellIndex);
    // 900001 is in projectgroep Valtoren of the seed and has a grade.
    const cell = d
      .locator('.gl-table tbody tr', { has: page.locator('[data-id="900001"]') })
      .locator(`td:nth-child(${col + 1})`);
    await expect(cell).toHaveText(/\d,\d/);
    const grade = (await cell.locator('.ov-pill').innerText()).trim();
    await cell.hover();
    const tip = page.locator('.ov-tip');
    await expect(tip.locator('.ov-tip__head')).toHaveText(new RegExp(`: ${grade}$`));
    await expect(tip).toContainText('Praktische opdracht · projectgroep Valtoren');
  });
});

async function openExamOverview(page: Page, summary = false) {
  await page.goto('/');
  await login(page);
  await screen(page, 'toetsen');
  await page
    .locator(`[data-action="${summary ? 'exam-overview-best' : 'exam-overview'}"]`)
    .first()
    .click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.xo-table')).toBeVisible();
  return d;
}

test.describe('jaarlaag overview (step 53b, boards 102, 103)', () => {
  test('the verzamelkaart comes first and opens the overview per class', async ({ page }) => {
    await login(page);
    await screen(page, 'groepen');
    const cards = page.locator('#group-list .card');
    await expect(cards.first()).toHaveClass(/g-card--cohort/);
    const card = cards.first();
    await expect(card.locator('.g-card__open')).toHaveText('Havo / vwo 3');
    await expect(card).toContainText('alle klassen');
    await expect(card).toContainText('8 leerlingen · 2 klassen');
    // The numbers of all students together (crate), not "nog geen cijfers".
    const fails = card.locator('[data-grade-stats] .g-card__fails');
    await expect(fails).toHaveText(/^\d+ onvoldoende \(\d+%\)$/);
    const cardFails = await fails.textContent();

    await card.click();
    const d = page.locator('.dlg').last();
    await expect(d.locator('.dlg-title')).toHaveText('Havo / vwo 3');
    // All classes together after the count, as on the card; each class in its row (user,
    // 2026-12-11).
    await expect(d.locator('.dlg-subtitle')).toHaveText(/ · 8 leerlingen · (.+)$/);
    await expect(d.locator('.dlg-subtitle')).toContainText(` · R: ${cardFails}`);
    // Resultaten: a row per class, the students under it, one footer.
    await expect(d.locator('tr.gl-class')).toHaveCount(2);
    await expect(d.locator('tr.gl-class').first()).toContainText(
      /3 leerlingen · R: \d+ onvoldoende \(\d+%\) · SE: \d+ onvoldoende \(\d+%\)/,
    );
    await expect(d.locator('tr.ov-row')).toHaveCount(8);
    await expect(d.locator('.ov-foot--mean')).toHaveCount(1);

    // Boxplot: every block collapsed; one opens, then all.
    await d.getByRole('tab', { name: 'Boxplot' }).click();
    const blocks = d.locator('[data-box-block]');
    await expect(blocks.first().locator('.gl-boxblock__classes')).toBeHidden();
    await blocks.first().locator('[data-action="box-toggle"]').click();
    await expect(blocks.first().locator('.gl-boxblock__class')).toHaveCount(2);
    await d.getByRole('button', { name: 'Alles uitklappen' }).click();
    await expect(d.locator('.gl-boxblock__classes:visible')).toHaveCount(await blocks.count());
    await expect(d.getByRole('button', { name: 'Alles inklappen' })).toBeVisible();

    // Observaties per groep, switched to one exam.
    await d.getByRole('tab', { name: 'Observaties' }).click();
    const per = d.locator('.gl-obs-classes');
    await expect(per).toContainText('Observaties per groep');
    await per.locator('[data-obs-col="0"]').click();
    await expect(d.locator('.gl-obs-classes [data-obs-col="0"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test.describe('exam overview (board 46)', () => {
  test('one table with a heading, GEMIDDELDE and STANDAARDDEVIATIE per group', async ({ page }) => {
    const d = await openExamOverview(page);
    const sections = d.locator('.xo-table tbody.xo-section');
    const n = await sections.count();
    expect(n).toBeGreaterThan(1);
    // Decision 195: the class's fails after its count, plural (exam results).
    await expect(sections.first().locator('.ov-section__head')).toHaveText(
      /^Groep .+ · \d+ leerlingen? · \d+ onvoldoendes? \(\d+%\)$/,
    );
    await expect(d.locator('.xo-table .ov-foot--mean')).toHaveCount(n);
    await expect(d.locator('.xo-table .ov-foot--sd')).toHaveCount(n);
    await expect(d.locator('.xo-table thead th.xo-col-rtti')).toHaveText(['R', 'T1', 'T2', 'I']);
    const summary = /\d+ leerlingen · .* · \d+ onvoldoendes? \(\d+%\)$/;
    await expect(d.locator('.xo-summary')).toContainText(summary);
    // The summary line stays above every tab; the Cijferverdeling cards say the same.
    await d.locator('[data-tab="cijferverdeling"]').click();
    await expect(d.locator('.xo-summary')).toBeVisible();
    await expect(d.locator('.xo-summary')).toContainText(summary);
    await expect(d.locator('.ov-meanline').first()).toHaveText(
      /^gem\. \d,\d ± \d,\d · \d+ onvoldoendes? \(\d+%\)$/,
    );
  });

  test('Vorige/Volgende in the profile follow the table order (review 29 n7)', async ({ page }) => {
    const d = await openExamOverview(page);
    const names = d.locator('.xo-table [data-action="open-student-from-exam"]');
    const order = (await names.allTextContents()).map((t) => t.trim());
    expect(order.length).toBeGreaterThan(2);
    await names.nth(1).click();
    const profile = page.locator('.modal-profile');
    await expect(profile.locator('#prof-prev')).toContainText(order[0]!);
    await expect(profile.locator('#prof-next')).toContainText(order[2]!);
  });

  test('the name column is 360px wide, narrower in a narrow window so the table fits', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const d = await openExamOverview(page);
    await expectNameColumn(d, '.xo-table', 900);
  });

  test('the Stapgrootte toggle switches Alle leerlingen between 18 and 10 bins', async ({
    page,
  }) => {
    const d = await openExamOverview(page);
    await d.locator('[data-tab="cijferverdeling"]').click();
    const all = d.locator('.xo-hist-all');
    await expect(all.locator('.ov-hist__n')).toHaveCount(18);
    await expect(all.locator('.hist-bin-btn[data-bin="0.5"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await all.locator('.hist-bin-btn[data-bin="1"]').click();
    await expect(all.locator('.ov-hist__n')).toHaveCount(10);
    await expect(all.locator('.hist-bin-btn[data-bin="1"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Group cards keep step 1.
    const cards = d.locator('#tab-cijferverdeling .ov-grid .ov-hist');
    await expect(cards.first().locator('.ov-hist__n')).toHaveCount(10);
  });

  test('every tab renders: boxplot, vraaganalyse, RTTI with the verloop, observaties', async ({
    page,
  }) => {
    const d = await openExamOverview(page);
    await d.locator('[data-tab="boxplots"]').click();
    await expect(d.locator('#tab-boxplots .ov-box__row').first()).toContainText('Alle leerlingen');
    await d.locator('[data-tab="vraaganalyse"]').click();
    await expect(d.locator('#tab-vraaganalyse .xo-q').first()).toBeVisible();
    await d.locator('[data-tab="rtti-analyse"]').click();
    await expect(d.locator('#tab-rtti-analyse .ov-rcard').first()).toContainText('Alle leerlingen');
    await expect(d.locator('#tab-rtti-analyse .ov-rline__hl')).toBeAttached();
    // RTTI per cijfergroep: a card per category, a bar per grade group (user 2026-11-15).
    await expect(d.locator('#tab-rtti-analyse .ov-card__h3').last()).toHaveText(
      'RTTI per cijfergroep',
    );
    await expect(d.locator('#tab-rtti-analyse .ov-grid--4 .xo-gg')).toHaveCount(4);
    await expect(
      d.locator('#tab-rtti-analyse .ov-grid--4 .xo-gg').first().locator('.ov-hist__col'),
    ).toHaveCount(6);
    await d.locator('[data-tab="observaties"]').click();
    await expect(d.locator('#tab-observaties .ov-card__h3')).toContainText([
      'Observaties, alle leerlingen',
      'Observaties per groep',
      'Observaties per cijfergroep',
    ]);
  });

  // Step M6.1: the tooltip of Scores invoeren, not the browser's.
  test('an overwritten grade has the tooltip of the app: pointer, keyboard, a change meanwhile', async ({
    page,
  }) => {
    const h2 = `nat-toets-h2-${YEAR}`;
    const rel = `${YEAR}/scores/nat/900002.json`;
    await page.goto('/');
    const rec = await readMockJson<Record<string, object>>(page, rel);
    const met = (berekend: number) => ({
      ...rec,
      overrides: { ...rec.overrides, [h2]: { cijfer: 9.1, berekend } },
    });
    await seedFiles(page, { [rel]: met(1.2) });
    await login(page);
    await screen(page, 'toetsen');
    await page.locator(`[data-action="exam-overview"][data-examid="${h2}"]`).first().click();
    const row = page.locator('.xo-table tr', { has: page.locator('[data-id="900002"]') }).first();
    const cell = row.locator('.xo-grade--override');
    const tip = page.locator('.ov-tip').filter({ visible: true });
    await expect(cell).not.toHaveAttribute('title');
    await cell.hover();
    await expect(tip).toContainText('Met de hand overschreven cijfer');
    await expect(tip).toContainText(/Berekend cijfer: \d+,\d/);
    await expect(tip).toContainText('(was 1,2)');
    // How to change it is for Scores invoeren only.
    await expect(tip).not.toContainText('rechtermuisklik');
    await page.locator('.xo-summary').hover();
    await expect(tip).toHaveCount(0);

    // Tab reaches it from the name before it.
    await row.locator('.ov-name__link').focus();
    await page.keyboard.press('Tab');
    await expect(cell).toBeFocused();
    await expect(tip).toContainText('(was 1,2)');
    await expect(cell).toHaveAttribute('aria-description', /Berekend cijfer: .*\(was 1,2\)\.$/);

    // A colleague changes it while the tooltip shows: the window is drawn again, no tooltip is left.
    await withMock(page, (m, [f, data]) => m.externalWrite(f, data as never), [
      rel,
      met(3.4),
    ] as const);
    await expect(cell).toHaveAttribute('aria-description', /\(was 3,4\)/);
    await expect(page.locator('.ov-tip')).toHaveCount(1);
    await page.locator('.xo-summary').hover();
    await cell.hover();
    await expect(tip).toContainText('(was 3,4)');
  });

  test('the verzameloverzicht shows the resit dot, disables Vraaganalyse and RTTI-analyse', async ({
    page,
  }) => {
    const d = await openExamOverview(page, true);
    await expect(d.locator('.xo-table thead th.xo-col-dot')).toHaveCount(1);
    // Decision 195: the verzameloverzicht has the fails too, in the summary and per class.
    await expect(d.locator('.xo-summary')).toContainText(/ · \d+ onvoldoendes? \(\d+%\)$/);
    await expect(d.locator('.xo-table .ov-section__head').first()).toHaveText(
      / · \d+ onvoldoendes? \(\d+%\)$/,
    );
    const dot = d.locator('.xo-table .ov-dot').first();
    await expect(dot).toBeVisible();
    await expect(dot).toHaveAttribute('title', /^(Herkansing|Inhaal) \(poging \d\)$/);
    for (const tab of ['vraaganalyse', 'rtti-analyse'])
      await expect(d.locator(`[data-tab="${tab}"]`)).toBeDisabled();
    // Every attempt shares the observaties (user 2026-11-22): the tab is open, over the best attempt.
    await d.locator('[data-tab="observaties"]').click();
    await expect(d.locator('#tab-observaties .ov-card__h3').first()).toHaveText(
      'Observaties, alle leerlingen',
    );
    await expect(d.locator('[data-tab="vraaganalyse"]')).toHaveAttribute(
      'title',
      /alleen beschikbaar voor individuele toetsen/,
    );
  });
});

/**
 * The name column of `table` (user 2026-11-15): 360px in a 1280px window; in a narrow one it takes the
 * room left, so the table fills the pane without scrolling; back to 360px when wide again.
 * `narrow` leaves margin for wider fonts (Linux WebKit): the exam table needs more room.
 */
async function expectNameColumn(d: Locator, table: string, narrow: number) {
  const page = d.page();
  const th = d.locator(`${table} thead th.ov-name-th`);
  const width = async () => Math.round((await th.boundingBox())!.width);
  const fill = () =>
    d.locator(table).evaluate((t: HTMLElement) => {
      const pane = t.closest<HTMLElement>('.tab-pane')!;
      return { over: pane.scrollWidth - pane.clientWidth, gap: pane.clientWidth - t.offsetWidth };
    });
  expect(await width()).toBe(360);
  await page.setViewportSize({ width: narrow, height: 800 });
  await expect.poll(width).toBeLessThan(360);
  const f = await fill();
  expect(f.over).toBe(0);
  expect(f.gap).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(width).toBe(360);
}

async function openPoOverview(page: Page) {
  await page.goto('/');
  await seedFiles(page, await poSeed(page, { grading: true }));
  await login(page);
  await screen(page, 'toetsen');
  await page.locator(`[data-exam-card="${PO_ID}"] .tcard-title`).click();
  const d = page.locator('.modal-po-overview');
  await expect(d.locator('.po-ov-table')).toBeVisible();
  return d;
}

test('the RTTI-verloop has only the toetsen that the groepen of the open toets take (M5 decision 142)', async ({
  page,
}) => {
  const h2 = `nat-toets-h2-${YEAR}`;
  await page.goto('/');
  const base = await readMockJson<object>(page, `${YEAR}/exams/${h2}.json`);
  // Two more toetsen, each of one klas and made by one student of it.
  const files: Record<string, unknown> = {};
  for (const [id, volgnummer, groep, student] of [
    ['cluster', 307, `3-nat-cluster-${YEAR}`, '900001'],
    ['klas', 308, `3a-nat-${YEAR}`, '900002'],
  ] as const) {
    files[`${YEAR}/exams/${id}.json`] = { ...base, id, title: id, volgnummer, groepen: [groep] };
    const rel = `${YEAR}/scores/nat/${student}.json`;
    const rec = await readMockJson<{ scores: Record<string, object> }>(page, rel);
    files[rel] = { ...rec, scores: { ...rec.scores, [id]: rec.scores[h2] } };
  }
  await seedFiles(page, files);
  await login(page);
  await screen(page, 'toetsen');
  const badges = async (id: string) => {
    await page.locator(`[data-action="exam-overview"][data-examid="${id}"]`).first().click();
    const d = page.locator('.dlg').last();
    await d.locator('[data-tab="rtti-analyse"]').click();
    await expect(d.locator('.ov-rline__hl')).toBeAttached();
    const text = (await d.locator('.xo-verloop__chart').textContent()) ?? '';
    await d.getByRole('button', { name: 'Sluiten' }).click();
    return ['HV302', 'HV307', 'HV308'].filter((badge) => text.includes(badge));
  };
  expect(await badges('cluster')).toEqual(['HV302', 'HV307']);
  // H2 is of both klassen.
  expect(await badges(h2)).toEqual(['HV302', 'HV307', 'HV308']);
});

// M5 decisions 146, 148 and 150: the graphs are of the groep, the tables and the profile have everything.
test('a student from another class: a toets of the parallel class is in the graphs, a havo toets and PO are not', async ({
  page,
}) => {
  const h2 = `nat-toets-h2-${YEAR}`;
  const havo = `3h-nat-${YEAR}`;
  const parallel = `3p-nat-${YEAR}`;
  await page.goto('/');
  const klas = await readMockJson<object>(page, `${YEAR}/groups/3a-nat-${YEAR}.json`);
  const base = await readMockJson<object>(page, `${YEAR}/exams/${h2}.json`);
  const of = { groepen: [havo], schoolsoort: ['Havo'] };
  // The student is still in the havo class too: a PO is refused while a member has no class in it.
  const rel = `${YEAR}/scores/nat/900002.json`;
  const rec = await readMockJson<{ scores: Record<string, object>; overrides?: object }>(page, rel);
  await seedFiles(page, {
    [`${YEAR}/groups/${havo}.json`]: {
      ...{ ...klas, id: havo, name: '3h nat', schoolsoort: ['Havo'], student_ids: ['900002'] },
    },
    [`${YEAR}/exams/havo.json`]: {
      ...base,
      ...of,
      id: 'havo',
      title: 'Havo-toets',
      volgnummer: 307,
    },
    // A havo/vwo toets that only the parallel class takes.
    [`${YEAR}/groups/${parallel}.json`]: {
      ...{ ...klas, id: parallel, name: '3p nat', student_ids: ['900002'] },
    },
    [`${YEAR}/exams/parallel.json`]: {
      ...base,
      id: 'parallel',
      title: 'Parallel-toets',
      groepen: [parallel],
      volgnummer: 309,
    },
    [`${YEAR}/exams/havo-po.json`]: poExam({
      ...of,
      id: 'havo-po',
      title: 'Havo-PO',
      volgnummer: 308,
      projectgroepen: [{ id: 'pg', naam: 'Zuilen', student_ids: ['900002'] }],
    }),
    [rel]: {
      ...rec,
      scores: { ...rec.scores, havo: rec.scores[h2], parallel: rec.scores[h2] },
      overrides: { ...rec.overrides, 'havo-po': { cijfer: 7, berekend: null } },
    },
  });
  await login(page);
  await screen(page, 'groepen');
  await page.getByRole('button', { name: '3a nat', exact: true }).click();
  const d = page.locator('.dlg').last();
  // The table keeps both columns: they count in the year average.
  await expect(d.locator('.gl-table thead')).toContainText('H307');
  await expect(d.locator('.gl-table thead')).toContainText('H308');
  for (const tab of ['cijferverdeling', 'boxplot', 'rtti']) {
    await d.locator(`[data-tab="${tab}"]`).click();
    const pane = d.locator(`#gl-tab-${tab}`);
    await expect(pane).toContainText('HV302');
    await expect(pane).toContainText('HV309');
    await expect(pane).not.toContainText(/H30[78]|Havo-/);
  }
  await d.locator('[data-tab="observaties"]').click();
  await expect(d.locator('#gl-tab-observaties .ov-heat thead')).toContainText('H307');

  // The profile has the whole history, the PO too.
  await d.locator('[data-tab="resultaten"]').click();
  await d.locator('[data-action="open-student-from-group"][data-id="900002"]').click();
  const profile = page.locator('.modal-profile');
  await expect(profile.locator('.pf-bars-host .pf-bar')).not.toHaveCount(0);
  for (const badge of ['HV302', 'H307', 'H308'])
    await expect(profile.locator('.pf-tests-host')).toContainText(badge);
  await profile.locator('[data-tab="analyse"]').click();
  await expect(profile.locator('.pf-rtti-host')).toContainText('Havo-toets');
  await expect(profile.locator('.pf-rtti-host .ov-note')).toContainText('Havo-PO');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await screen(page, 'toetsen');
  await page.locator(`[data-action="exam-overview"][data-examid="${h2}"]`).first().click();
  const x = page.locator('.dlg').last();
  await x.locator('[data-tab="rtti-analyse"]').click();
  await expect(x.locator('.xo-verloop__chart')).toContainText('HV302');
  await expect(x.locator('.xo-verloop__chart')).toContainText('HV309');
  await expect(x.locator('.xo-verloop__chart')).not.toContainText('H307');
});

test.describe('PO verzameloverzicht (F-32)', () => {
  test('the Verzamelkaart opens the overview over the attempt that counts, with the H dot', async ({
    page,
  }) => {
    const resitId = `${PO_ID}-h`;
    const files = await poSeed(page, { grading: true });
    // 900003 (Bezig in the original, Theorie 4) does the herkansing in its own Valtoren: 17 of 17.
    files[`${YEAR}/exams/${resitId}.json`] = poExam({
      id: resitId,
      parent_id: PO_ID,
      title: 'PO Onderzoek valbeweging — HERKANSING',
      description: 'HERKANSING',
      attempt: 2,
      volgnummer: undefined,
      projectgroepen: [{ id: 'pg-1', naam: 'Valtoren', student_ids: ['900003'] }],
    });
    const rel = `${YEAR}/scores/nat/900003.json`;
    const rec = files[rel] as { scores: Record<string, unknown> };
    files[rel] = {
      ...rec,
      scores: { ...rec.scores, [resitId]: { 'cat-theorie': 8, 'cat-uitvoering': 9 } },
      po: { [resitId]: { projectgroep: 'pg-1', groupLines: [], ownLines: [] } },
    };
    await seedFiles(page, files);
    await login(page);
    await screen(page, 'toetsen');
    await page.locator(`[data-action="po-overview-best"][data-examid="${PO_ID}"]`).click();
    const d = page.locator('.modal-po-overview');
    await expect(d.locator('.po-ov-table')).toBeVisible();
    // Every tab stays on: the attempts share the rubric and the observaties.
    await expect(d.locator('[role="tab"]:disabled')).toHaveCount(0);
    await expect(d.locator('.po-ov-table thead th.po-ov-col-dot')).toHaveCount(1);
    const row = d.locator('.ov-row', { has: page.locator('[data-id="900003"]') });
    await expect(row.locator('.ov-dot')).toHaveText('H');
    await expect(row.locator('.ov-dot')).toHaveAttribute('title', 'Herkansing (poging 2)');
    await expect(row.locator('.ov-pill')).toHaveText('10,0');
    await expect(d.locator('.ov-dot')).toHaveCount(1);
    await d.getByRole('button', { name: 'Per projectgroep' }).click();
    await expect(d.locator('.ov-section__head')).toContainText([
      'Valtoren · projectgroepcijfer 8,8',
      'Projectgroep 2',
      'Valtoren · Herkansing (poging 2) · projectgroepcijfer 10,0',
    ]);
    await expect(d.locator('.ov-dot')).toHaveCount(1);
    await d.locator('[data-tab="categorieen"]').click();
    await expect(d.locator('#tab-categorieen .po-ov-cat__name').first()).toHaveText('Theorie');
  });
});

test.describe('PO overview (board 43)', () => {
  test('Resultaten per klas and per projectgroep, with the grade build-up', async ({ page }) => {
    const d = await openPoOverview(page);
    await expect(d.locator('.dlg-badge')).toHaveText('SE · praktische opdracht');
    await expect(d.locator('.dlg-subtitle')).toContainText(
      'rubric Onderzoeksverslag · 4 categorieën · 17 punten · bonus 4 · 2 projectgroepen · 4 leerlingen',
    );
    // Decision 195: the fails of the graded students, in the subtitle and per klas.
    await expect(d.locator('.dlg-subtitle')).toHaveText(
      / · 4 leerlingen · \d+ onvoldoendes? \(\d+%\)$/,
    );
    await expect(d.locator('.ov-section__head').first()).toHaveText(
      /^Klas .+ · \d+ leerlingen?( · \d+ onvoldoendes? \(\d+%\))?$/,
    );
    await expect(d.locator('[role="tab"]')).toHaveText([
      'Resultaten',
      'Cijferverdeling',
      'Boxplot',
      'Categorieën',
      'Observaties',
    ]);
    // Per klas: unplaced students have a dashed chip and no grade.
    await expect(d.locator('.po-ov-chip--none').first()).toHaveText('niet ingedeeld');
    await expect(d.locator('.po-ov-view.selected')).toHaveText('Per klas');

    await d.getByRole('button', { name: 'Per projectgroep' }).click();
    const heads = d.locator('.ov-section__head');
    await expect(heads.first()).toContainText(
      'Valtoren · projectgroepcijfer 8,8 · Te laat ingeleverd −0,5 · 2 leerlingen',
    );
    await expect(heads.last()).toContainText('Niet ingedeeld · geen cijfer, geen rapport');

    // Noor Bakker (900101): 8,8 − 0,5 + 0,3 = 8,6.
    const row = d.locator('.ov-row', { hasText: 'Noor Bakker' });
    await row.locator('[data-tip$="|cijfer"]').hover();
    const tip = page.locator('.ov-tip');
    await expect(tip).toBeVisible();
    await expect(tip.locator('.ov-tip__head')).toHaveText('Noor Bakker: 8,6');
    await expect(tip).toContainText('Projectgroep Valtoren 8,8 · groep −0,5 · persoonlijk +0,3');
    await expect(tip).toContainText('Theorie: ');
    // No column per category: the scores are in the tooltip, under the observaties.
    await expect(d.locator('.po-ov-table thead th')).toHaveText([
      'Naam',
      'Klas',
      'Punten/ 17',
      'Bonus / malus',
      'Cijfer',
    ]);
    await expect(tip.locator('.ov-tip__rows')).toContainText('Theorie6 / 8');
    await expect(tip.locator('.ov-tip__rows')).toContainText('Samenwerken (diagnostisch)3 / 3');
  });

  test('a tall grade tooltip stays on screen in a low window (step 37)', async ({ page }) => {
    // A rubric with 24 categories: the tooltip fits neither under nor above the cell.
    await page.goto('/');
    const files = await poSeed(page, { grading: true });
    // A new rubric (the mock refuses to change one a PO uses), written before the PO.
    const rubric = await readMockJson<{ categories: Record<string, unknown>[] }>(
      page,
      `rubrics/${RUBRIC_ID}.json`,
    );
    const extra = Array.from({ length: 20 }, (_, i) => ({
      ...rubric.categories[0],
      id: `cat-extra-${i}`,
      naam: `Extra categorie ${i + 1}`,
      obs_ids: [],
    }));
    const big = { ...rubric, id: 'rubric-groot', categories: [...rubric.categories, ...extra] };
    const examRel = `${YEAR}/exams/${PO_ID}.json`;
    await seedFiles(page, {
      'rubrics/rubric-groot.json': big,
      ...files,
      [examRel]: { ...(files[examRel] as object), rubric_id: 'rubric-groot' },
    });
    await login(page);
    await screen(page, 'toetsen');
    await page.locator(`[data-exam-card="${PO_ID}"] .tcard-title`).click();
    const d = page.locator('.modal-po-overview');
    await expect(d.locator('.po-ov-table')).toBeVisible();
    for (const height of [560, 420]) {
      await page.setViewportSize({ width: 1280, height });
      const row = d.locator('.ov-row', { hasText: 'Noor Bakker' });
      const cell = row.locator('[data-tip$="|cijfer"]');
      await cell.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await cell.hover();
      const tip = page.locator('.ov-tip');
      await expect(tip).toBeVisible();
      const box = (await tip.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.x + box.width).toBeLessThanOrEqual(1280);
    }
  });

  test('the name column is 360px wide, narrower in a narrow window so the table fits', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const d = await openPoOverview(page);
    await expectNameColumn(d, '.po-ov-table', 800);
  });

  test('every tab renders: verdeling, boxplot, categorieën, observaties', async ({ page }) => {
    const d = await openPoOverview(page);
    await d.locator('[data-tab="cijferverdeling"]').click();
    await expect(d.locator('#tab-cijferverdeling .ov-hist').first()).toBeVisible();
    await d.locator('#tab-cijferverdeling .hist-bin-btn[data-bin="1"]').click();
    await expect(d.locator('#tab-cijferverdeling .po-ov-hist-all .ov-hist__n')).toHaveCount(10);
    await d.locator('[data-tab="boxplot"]').click();
    await expect(d.locator('#tab-boxplot .ov-box__row').first()).toContainText('Alle leerlingen');
    await d.locator('[data-tab="categorieen"]').click();
    await expect(d.locator('#tab-categorieen .ov-intro')).toContainText('4 ingedeelde leerlingen');
    await expect(d.locator('#tab-categorieen .po-ov-cat__name')).toHaveText([
      'Theorie',
      'Uitvoering',
      'Extra onderzoek',
      'Samenwerken',
    ]);
    await expect(d.locator('#tab-categorieen tfoot')).toContainText('TOTAAL PUNTEN');
    await d.locator('[data-tab="observaties"]').click();
    await expect(d.locator('#tab-observaties .po-ov-obs__title').last()).toHaveText(
      'Algemene observaties',
    );
    await expect(d.locator('#tab-observaties .po-ov-obs__groups').first()).toHaveText(
      /^\d van 2 groepen$/,
    );
  });
});

test.describe('student profile (board 44)', () => {
  async function openProfile(page: Page) {
    await page.goto('/');
    await seedFiles(page, await poSeed(page, { grading: true }));
    await login(page);
    await screen(page, 'leerlingen');
    await page.locator('[data-action="profile"]').first().click();
    const d = page.locator('.modal-profile');
    await expect(d.locator('.pf-bars__slot').first()).toBeVisible();
    return d;
  }

  test('Cijferverloop: bars per test, a PO tooltip with its build-up, the comparisons', async ({
    page,
  }) => {
    const d = await openProfile(page);
    await expect(d.locator('.dlg-title')).toHaveText("D'Angelo O'Neill");
    await expect(d.locator('.dlg-badge')).toHaveText('3a');
    await expect(d.locator('.pf-bars__year')).toContainText(['2025-2026 · jaarlaag 3']);
    // No toetsgemiddelde in the bar chart: one bar per test.
    const slots = d.locator('.pf-bars__slot');
    await expect(d.locator('.pf-bar')).toHaveCount(await slots.count());
    // The PO (309): Valtoren 8,8 with the group line −0,5.
    const po = d.locator('.pf-bars__badges .test-badge--se-po');
    const i = await d
      .locator('.pf-bars__badge')
      .evaluateAll(
        (els, el) => els.findIndex((e) => e.contains(el as Node)),
        await po.elementHandle(),
      );
    await slots.nth(i).hover();
    const tip = page.locator('.ov-tip');
    await expect(tip.locator('.ov-tip__head')).toHaveText('HV309 PO Onderzoek valbeweging');
    await expect(tip).toContainText('Cijfer 8,3 · projectgroep Valtoren 8,8 · groep −0,5');
    await expect(tip.locator('.ov-tip__rows')).toContainText('Theorie6 / 8');
    await expect(tip.locator('.ov-tip__rows')).toContainText('Samenwerken (diagnostisch)3 / 3');
    // Bovenbouw has no tests for a jaarlaag-3 student.
    await d.locator('.pf-tog[data-bouw="bovenbouw"]').click();
    await expect(d.locator('.pf-bars-host')).toContainText('Geen cijfers in deze bouw.');
    // Per test: the student against the test average ± SD; per year against the jaarlaag.
    await expect(d.locator('.pf-tests-host .pf-dumb__sd').first()).toBeAttached();
    await expect(d.locator('.pf-years-host .pf-dumb__title')).toContainText([
      '2025-2026 · jaarlaag 3',
    ]);
  });

  // M5 decisions 151 and 160: by periode, then toetsnummer, as the columns of the groepsoverzicht;
  // H305 has no periode and stands last.
  test('a student who went from havo to havo/vwo: the toetsen of the year by periode', async ({
    page,
  }) => {
    await page.goto('/');
    const { files, id } = await havoToHavoVwo(page);
    await seedFiles(page, files);
    await login(page);
    await screen(page, 'groepen');
    await page.getByRole('button', { name: '3a nat', exact: true }).click();
    const group = page.locator('.dlg').last();
    const columns = await group.locator('.gl-table thead .test-badge').allTextContents();
    await group.locator(`[data-action="open-student-from-group"][data-id="${id}"]`).click();
    const d = page.locator('.modal-profile');
    const order = ['H301', 'HV301', 'H302', 'H303', 'HV302', 'H304', 'HV305', 'HV306', 'H305'];
    await expect(d.locator('.pf-bars__badge')).toHaveText(order);
    await expect(d.locator('.pf-tests-host .test-badge')).toHaveText(order);
    expect(columns.filter((c) => order.includes(c))).toEqual(order);
    await d.locator('[data-tab="analyse"]').click();
    // Without the PO and the puntentoets.
    await expect(d.locator('.pf-rtti-host .pf-rgrid .test-badge')).toHaveText(
      order.filter((c) => c !== 'H303' && c !== 'HV306'),
    );
  });

  test('Analyse: an RTTI card per test without the PO, Gemiddeld, observaties', async ({
    page,
  }) => {
    const d = await openProfile(page);
    await d.locator('[data-tab="analyse"]').click();
    await expect(d.locator('.pf-rcard--avg .ov-card__title')).toHaveText(
      'Gemiddeld 2025-2026 · jaarlaag 3',
    );
    await expect(d.locator('#tab-analyse .ov-note')).toContainText(
      '309 PO Onderzoek valbeweging is een praktische opdracht',
    );
    await expect(d.locator('#tab-analyse .test-badge--se-po')).toHaveCount(0);
    await d.locator('.pf-tog[data-rtti="se"]').click();
    await expect(d.locator('.pf-rcard--avg .ov-card__title')).toHaveText('Gemiddeld examendossier');
    await expect(d.locator('#tab-analyse .ov-heat')).toBeVisible();
    // The PO's rubric observatie (general) and category observatie count too (step 37, 29c).
    const heat = d.locator('#tab-analyse .ov-heat tbody tr');
    for (const naam of ['Netjes gewerkt', 'Bronnen ontbreken'])
      await expect(heat.filter({ hasText: naam }).locator('.ov-heat__tot')).toHaveText('1');
  });
});

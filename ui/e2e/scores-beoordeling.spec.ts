// SPDX-License-Identifier: AGPL-3.0-or-later

// Scores invoeren of a toets with another cijferbepaling, taxonomie or two marks (M6.3 f, board
// 159 A), and of a student in two groepen of one toets (M6.3 g, M6 decision 90).

import { expect, test, type Page } from '@playwright/test';
import type { Exam, Group, Observatie, ScoreRecord } from '../src/domain/types';
import {
  EXAMS,
  cell,
  gridTable,
  headerTexts,
  isMarkedUnsaved,
  pasteText,
  select,
  selected,
  studentIdOf,
  typeInto,
} from './grid-driver';
import {
  TEACHER,
  examMenuItem,
  login,
  readMockJson,
  seedFiles,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';
import { screen } from './views';

const ID = EXAMS.empty;
const EXAM = `${YEAR}/exams/${ID}.json`;
const scoreFile = (id: string) => `${YEAR}/scores/nat/${id}.json`;

// Toets K of M6.2-rules.md: 40 punten; 20 punten are a 5,5 for havo and a 4,8 for vwo.
const VRAGEN = [
  { id: 'q1', section: 'I', number: 1, max_points: 20, rtti: 'R' },
  { id: 'q2', section: 'I', number: 2, max_points: 20, rtti: 'I' },
];
const CESUUR = {
  methode: 'cesuur',
  apart: { havo: { percentage: 50, cijfer: 5.5 }, vwo: { percentage: 60, cijfer: 5.5 } },
};
// #, Naam, two questions, a gap, Totaal, then the cijfers.
const C = { q1: 2, q2: 3, totaal: 5, een: 6, havo: 6, vwo: 7 };

const HV = ['Havo', 'Vwo'];
interface Klas {
  soort: string[];
  /** Indexes in the list of students. */
  wie: number[];
}

/** Opens Scores invoeren of the toets as `change` makes it, taken by these classes. */
async function start(
  page: Page,
  change: Record<string, unknown>,
  klassen: Klas[] = [{ soort: HV, wie: [0, 1, 2] }],
  scores: (ids: string[]) => Record<string, Partial<ScoreRecord>> = () => ({}),
): Promise<string[]> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const groups = await withMock(
    page,
    async (m, y) => (await m.readAllJson(`${y}/groups`)) as unknown as Group[],
    YEAR,
  );
  const ids = [...new Set(groups.flatMap((g) => g.student_ids))].map(String).sort().slice(0, 6);
  const nat = groups.find((g) => g.subject === 'nat')!;
  const exam = await readMockJson<Exam>(page, EXAM);
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  // One toets for a mixed class and a vwo class: the sectie combines the two (M3 decision 62).
  const combinaties = { schoolsoorten: [HV], vakken: [] };
  const klas = ({ soort, wie }: Klas, i: number) => ({
    ...nat,
    id: `k${i + 1}`,
    name: `Klas ${i + 1}`,
    jaarlaag: '3',
    schoolsoort: soort,
    docenten: [TEACHER],
    student_ids: wie.map((n) => ids[n]),
  });
  await seedFiles(page, {
    'school.json': {
      ...school,
      secties: { ...school.secties, nat: { ...school.secties['nat'], combinaties } },
    },
    // The students are in no other class: the class decides the marks (M6 decision 82).
    ...Object.fromEntries(
      groups.map((g) => [
        `${YEAR}/groups/${g.id}.json`,
        { ...g, student_ids: g.student_ids.filter((s) => !ids.includes(String(s))) },
      ]),
    ),
    ...Object.fromEntries(klassen.map((k, i) => [`${YEAR}/groups/k${i + 1}.json`, klas(k, i)])),
    // After its groepen: the mock refuses one that is not there.
    [EXAM]: {
      ...exam,
      jaarlaag: '3',
      schoolsoort: HV,
      type: 'regular',
      n_term: 1,
      questions: VRAGEN,
      groepen: klassen.map((_, i) => `k${i + 1}`),
      ...change,
    },
    ...Object.fromEntries(ids.map((id) => [scoreFile(id), { student_id: id, scores: {} }])),
    ...Object.fromEntries(
      Object.entries(scores(ids)).map(([id, rec]) => [
        scoreFile(id),
        { student_id: id, scores: {}, ...rec },
      ]),
    ),
  });
  await login(page);
  await screen(page, 'toetsen');
  await open(page);
  await expect(gridTable(page, klassen.length - 1)).toBeVisible();
  return ids;
}
const open = (page: Page) => examMenuItem(page, ID, 'Scores invoeren');

const record = (page: Page, id: string) => readMockJson<ScoreRecord>(page, scoreFile(id));
const exam = (page: Page) => readMockJson<Exam>(page, EXAM);
const overschreven = async (page: Page, id: string) => (await record(page, id)).overrides?.[ID];
const saved = (page: Page) => expect(page.locator('#sc-saved')).toHaveText('● Alles opgeslagen');
const openKeuzes = (page: Page) =>
  page.addInitScript(() => {
    (window as unknown as { __beoordelingOpen: boolean }).__beoordelingOpen = true;
  });
/** A colleague saves `change` of this file. */
const collega = (page: Page, rel: string, change: Record<string, unknown>) =>
  withMock(
    page,
    (m, a) => {
      const now = JSON.parse(m.peek(a.rel)!);
      const _meta = { ...now._meta, rev: (now._meta?.rev ?? 0) + 1 };
      m.externalWrite(a.rel, { ...now, ...a.change, _meta });
    },
    { rel, change },
  );
/** The row of a student in the g-th grid. */
async function rij(page: Page, id: string, g: number): Promise<number> {
  for (let r = 0; r < 6; r++) if ((await studentIdOf(page, r, g)) === id) return r;
  throw new Error(`${id} not in grid ${g}`);
}

test.describe('an ordinary toets is as before', () => {
  test('the header, the columns and the files', async ({ page }) => {
    const [a] = await start(page, {});
    expect((await headerTexts(page)).slice(4)).toEqual([
      '',
      'Totaal',
      'Cijfer',
      '',
      'R%',
      'T1%',
      'T2%',
      'I%',
    ]);
    await expect(page.locator('#sc-nterm .spin-val')).toHaveValue('1');
    await expect(page.locator('#sc-norm-knop, #sc-norm-balk')).toHaveCount(0);
    const row = await rij(page, a!, 0);
    await typeInto(page, row, C.q1, '12');
    await typeInto(page, row, C.een, '6,5');
    await saved(page);
    expect(await record(page, a!)).toEqual({
      student_id: a,
      scores: { [ID]: { q1: 12 } },
      overrides: { [ID]: { cijfer: 6.5, berekend: 3.7 } },
    });
    const voor = await exam(page);
    await page.locator('#sc-nterm .spin-plus').click();
    await expect.poll(async () => (await exam(page)).n_term).toBe(1.1);
    expect({ ...(await exam(page)), n_term: 1, _meta: null }).toEqual({ ...voor, _meta: null });
  });

  test('the arrow keys in the N-term save it, and the heading counts again', async ({ page }) => {
    await start(page, {}, undefined, ([a]) => ({ [a!]: { scores: { [ID]: { q1: 19, q2: 0 } } } }));
    const kop = page.locator('.sc-group-info');
    await expect(kop).toContainText('1 onvoldoende (100%)'); // 5,3
    await page.locator('#sc-nterm .spin-val').focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await expect.poll(async () => (await exam(page)).n_term).toBe(1.3);
    await expect(kop).toContainText('0 onvoldoendes (0%)');
  });
});

test.describe('two marks', () => {
  test.beforeEach(({ page }) => openKeuzes(page));

  test('a column per mark; a class of one level has its own mark only', async ({ page }) => {
    const errors = watchErrors(page);
    const [a, , , d] = await start(page, { norm: CESUUR }, [
      { soort: HV, wie: [0, 1, 2] },
      { soort: ['Vwo'], wie: [3, 4] },
    ]);
    expect((await headerTexts(page)).slice(5, 9)).toEqual([
      'Totaal',
      'Cijfer Havo',
      'Cijfer Vwo',
      '',
    ]);
    expect((await headerTexts(page, 1)).slice(5, 8)).toEqual(['Totaal', 'Cijfer Vwo', '']);
    const r = await rij(page, a!, 0);
    await typeInto(page, r, C.q1, '20');
    await expect(cell(page, r, C.havo)).toHaveText('5,5');
    await expect(cell(page, r, C.vwo)).toHaveText('4,8');
    await expect(page.locator('.sc-group-info').first()).toContainText(
      'havo: 0 onvoldoendes (0%) · vwo: 1 onvoldoende (100%)',
    );
    // The Gemiddelde and the Standaarddeviatie, per mark.
    await expect(cell(page, 3, C.havo)).toHaveText('5,5');
    await expect(cell(page, 3, C.vwo)).toHaveText('4,8');
    const rv = await rij(page, d!, 1);
    await typeInto(page, rv, C.q1, '20', 1);
    await expect(cell(page, rv, C.een, 1)).toHaveText('4,8');
    expect(errors).toEqual([]);
  });

  test('overwriting one mark leaves the other; tooltip, undo and redo', async ({ page }) => {
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    const r = await rij(page, a!, 0);
    await typeInto(page, r, C.vwo, '6');
    await expect(cell(page, r, C.havo)).toHaveText('5,5');
    await expect(cell(page, r, C.vwo)).toHaveText('6,0');
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({ apart: { vwo: { cijfer: 6, berekend: 4.8 } } });
    await expect(cell(page, r, C.vwo)).toHaveAttribute('aria-description', /Berekend cijfer: 4,8/);
    await expect(cell(page, r, C.havo)).not.toHaveAttribute('aria-description');
    await cell(page, r, C.totaal).hover();
    await cell(page, r, C.vwo).hover();
    await expect(page.locator('.ov-tip')).toContainText('Berekend cijfer: 4,8');

    await typeInto(page, r, C.havo, '7');
    await page.locator('#sc-undo').click();
    await expect(cell(page, r, C.havo)).toHaveText('5,5');
    await expect(cell(page, r, C.vwo)).toHaveText('6,0');
    await page.locator('#sc-undo').click();
    await expect(cell(page, r, C.vwo)).toHaveText('4,8');
    await saved(page);
    expect(Object.keys(await record(page, a!))).not.toContain('overrides');
    await page.locator('#sc-redo').click();
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({ apart: { vwo: { cijfer: 6, berekend: 4.8 } } });
    // The menu restores this mark.
    await cell(page, r, C.vwo).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Berekend cijfer herstellen' }).click();
    await expect(cell(page, r, C.vwo)).toHaveText('4,8');
  });

  test('a grade of when there was one mark counts for both; undo brings it back', async ({
    page,
  }) => {
    const oud = { cijfer: 6, berekend: 5.5 };
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } }, overrides: { [ID]: oud } },
    }));
    const r = await rij(page, a!, 0);
    await expect(cell(page, r, C.havo)).toHaveText('6,0');
    await expect(cell(page, r, C.vwo)).toHaveText('6,0');
    await expect(cell(page, r, C.vwo)).toHaveClass(/grade-override-stale/);
    await typeInto(page, r, C.havo, '7');
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({
      apart: { havo: { cijfer: 7, berekend: 5.5 }, vwo: oud },
    });
    await page.locator('#sc-undo').click();
    await saved(page);
    expect(await overschreven(page, a!)).toEqual(oud);
  });

  test('a colleague overwrites the other mark meanwhile: both stay', async ({ page }) => {
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    const r = await rij(page, a!, 0);
    await typeInto(page, r, C.havo, '7');
    await saved(page);
    const havo = { cijfer: 7, berekend: 5.5 };
    const vwo = { cijfer: 6, berekend: 4.8 };
    await collega(page, scoreFile(a!), { overrides: { [ID]: { apart: { havo, vwo } } } });
    await expect(cell(page, r, C.vwo)).toHaveText('6,0');
    await page.locator('#sc-undo').click();
    await expect(cell(page, r, C.havo)).toHaveText('5,5');
    await expect(cell(page, r, C.vwo)).toHaveText('6,0');
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({ apart: { vwo } });
  });

  test('the bar: a value saves and every cijfer follows; the keyboard goes through it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    const r = await rij(page, a!, 0);
    const knop = page.locator('#sc-norm-knop');
    const balk = page.getByRole('region', { name: 'Norm' });
    await expect(knop).toContainText('Cesuur: havo 50% · vwo 60%');
    await expect(balk).toBeHidden();
    await knop.focus();
    await page.keyboard.press('Enter');
    await expect(knop).toHaveAttribute('aria-expanded', 'true');
    await expect(balk).toContainText('24 van 40 punten · voldoende vanaf 24 punten');
    await expect(balk).toMatchAriaSnapshot({ name: 'norm-twee-cijfers.aria.yml' });
    await balk.getByRole('button', { name: 'Vwo Percentage lager' }).click();
    await balk.getByRole('button', { name: 'Vwo Percentage lager' }).click();
    await expect(cell(page, r, C.vwo)).toHaveText('5,5');
    await expect(knop).toContainText('vwo 50%');
    await expect(balk).toContainText('20 van 40 punten');
    const havo = balk.getByRole('textbox', { name: 'Havo Percentage' });
    await havo.fill('40');
    await havo.press('Tab');
    await expect(cell(page, r, C.havo)).toHaveText('6,3');
    await expect(cell(page, 3, C.havo)).toHaveText('6,3');
    expect((await exam(page)).norm).toEqual({
      methode: 'cesuur',
      apart: { havo: { percentage: 40, cijfer: 5.5 }, vwo: { percentage: 50, cijfer: 5.5 } },
    });
    expect((await exam(page)).n_term).toBe(1);
    expect(errors).toEqual([]);
  });

  test('a refused norm: the field, the grades and the exam keep the saved one', async ({
    page,
  }) => {
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    await page.locator('#sc-norm-knop').click();
    await withMock(page, (m) => m.fail('writeJson', '/exams/'));
    await page.getByRole('button', { name: 'Vwo Percentage lager' }).click();
    await expect(page.locator('.toast').first()).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Vwo Percentage' })).toHaveValue('60%');
    await expect(cell(page, await rij(page, a!, 0), C.vwo)).toHaveText('4,8');
    await expect(page.locator('#sc-norm-knop')).toContainText('vwo 60%');
    await withMock(page, (m) => m.clearFaults());
    expect((await exam(page)).norm).toEqual(CESUUR);
  });

  test('there and back while the first save still runs: the field, the exam and the grades agree', async ({
    page,
  }) => {
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    await page.locator('#sc-norm-knop').click();
    await withMock(page, (m) => m.slowWrites(400));
    await page.getByRole('button', { name: 'Vwo Percentage hoger' }).click();
    await page.getByRole('button', { name: 'Vwo Percentage lager' }).click();
    await page.waitForTimeout(1500);
    await expect(page.getByRole('textbox', { name: 'Vwo Percentage' })).toHaveValue('60%');
    expect((await exam(page)).norm).toEqual(CESUUR);
    await expect(page.locator('#sc-norm-knop')).toContainText('vwo 60%');
    await expect(cell(page, await rij(page, a!, 0), C.vwo)).toHaveText('4,8');
  });

  test('a colleague changes a value: in place; another cijferbepaling: again', async ({ page }) => {
    const [a] = await start(page, { norm: CESUUR }, undefined, ([x]) => ({
      [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
    }));
    const r = await rij(page, a!, 0);
    const vwo = { percentage: 50, cijfer: 5.5 };
    await collega(page, EXAM, { norm: { ...CESUUR, apart: { ...CESUUR.apart, vwo } } });
    await expect(cell(page, r, C.vwo)).toHaveText('5,5');
    await expect(page.locator('#sc-norm-knop')).toContainText('vwo 50%');
    await collega(page, EXAM, { norm: { methode: 'goed', punten: 4 } });
    await expect(page.getByText('Het scorescherm wordt opnieuw geladen')).toBeVisible();
  });

  test('the CSV has a column per mark', async ({ page }) => {
    await start(
      page,
      { norm: CESUUR },
      [
        { soort: HV, wie: [0] },
        { soort: ['Vwo'], wie: [3] },
      ],
      (ids) => ({
        [ids[0]!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
        [ids[3]!]: { scores: { [ID]: { q1: 20, q2: 4 } } },
      }),
    );
    await page.keyboard.press('Escape');
    await examMenuItem(page, ID, 'Scores exporteren naar CSV');
    await expect
      .poll(() => withMock(page, (m) => m.calls.some((c) => c[0] === 'saveTextAs')))
      .toBe(true);
    const call = await withMock(page, (m) => m.calls.find((c) => c[0] === 'saveTextAs'));
    const lines = String(call![2]).split('\r\n');
    expect(lines[3]).toBe('Groep;#;Naam;1;2;;Totaal;Cijfer havo;Cijfer vwo;;R%;T1%;T2%;I%');
    expect(lines[4]).toMatch(/^Klas 1;\d+;[^;]+;20;0;;20;5,5;4,8;;100;NVT;NVT;0$/);
    expect(lines[5]).toMatch(/^Klas 2;\d+;[^;]+;20;4;;24;;5,5;;100;NVT;NVT;20$/);
  });
});

test.describe('the other cijferbepalingen and taxonomieën', () => {
  test.beforeEach(({ page }) => openKeuzes(page));

  for (const [methode, naam, cijfer, na] of [
    ['goed', 'Goed per punt', '5,0', '4,9'],
    ['fout', 'Fout per punt', '5,0', '5,1'],
  ] as const)
    test(`${naam} stands in the header, as the N-term`, async ({ page }) => {
      const [a] = await start(page, { norm: { methode, punten: 4 } }, undefined, ([x]) => ({
        [x!]: { scores: { [ID]: { q1: 20, q2: 0 } } },
      }));
      const r = await rij(page, a!, 0);
      await expect(cell(page, r, C.een)).toHaveText(cijfer);
      const veld = page.getByRole('textbox', { name: naam });
      await expect(veld).toHaveValue('4,0');
      await expect(page.locator('#sc-norm-knop')).toHaveCount(0);
      await page.getByRole('button', { name: `${naam} hoger` }).click();
      await expect(cell(page, r, C.een)).toHaveText(na);
      expect((await exam(page)).norm).toEqual({ methode, punten: 4.1 });
    });

  test('Cesuur with one mark has the bar, two N-terms too', async ({ page }) => {
    await start(page, { norm: { methode: 'cesuur', percentage: 60, cijfer: 5.5 } });
    await expect(page.locator('#sc-norm-knop')).toContainText('Cesuur: 60% geeft 5,5');
    await collega(page, EXAM, {
      norm: { methode: 'nterm', apart: { havo: { n_term: 1.2 }, vwo: { n_term: 0.8 } } },
    });
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('#sc-norm-knop')).toContainText('N-term: havo 1,2 · vwo 0,8');
  });

  test('a damaged norm gives no cijfer and says so', async ({ page }) => {
    const [a] = await start(page, { norm: { methode: 'cesuur' } });
    await expect(page.locator('.sc-nterm')).toHaveText('Cijferbepaling beschadigd');
    const r = await rij(page, a!, 0);
    await typeInto(page, r, C.q1, '20');
    await expect(cell(page, r, C.totaal)).toHaveText('20 / 40');
    await expect(cell(page, r, C.een)).toHaveText('');
  });

  for (const [taxonomie, letters, vraag] of [
    ['obit', ['O%', 'B%', 'I%', 'T%'], 'I'],
    ['bloom', ['O%', 'B%', 'T%', 'A%', 'E%', 'C%'], 'A'],
    ['geen', [], ''],
  ] as const)
    test(`the levels of ${taxonomie}`, async ({ page }) => {
      const errors = watchErrors(page);
      const [a] = await start(page, {
        taxonomie,
        questions: VRAGEN.map((q, i) => ({
          ...q,
          rtti: '',
          ...(vraag && i === 0 ? { niveau: vraag } : {}),
        })),
      });
      const kop = await headerTexts(page);
      expect(kop[C.q1]).toBe(`${vraag}20pI1`);
      expect(kop.slice(C.een + 1)).toEqual(letters.length ? ['', ...letters] : []);
      const r = await rij(page, a!, 0);
      await typeInto(page, r, C.q1, '15');
      await expect(cell(page, r, C.een)).toHaveText('4,4');
      const k = letters.findIndex((l) => l[0] === vraag);
      if (k >= 0) await expect(cell(page, r, C.een + 2 + k)).toHaveText('75%');
      expect(errors).toEqual([]);
    });

  test('at 1024 px the bar and the cijfers fit', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await start(page, { norm: CESUUR });
    await page.locator('#sc-norm-knop').click();
    const dlg = (await page.locator('.dlg.modal-scores').boundingBox())!;
    for (const deel of ['#sc-norm-balk', '#sc-norm-knop']) {
      const b = (await page.locator(deel).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(dlg.x);
      expect(b.x + b.width).toBeLessThanOrEqual(dlg.x + dlg.width);
    }
    await expect(cell(page, 0, C.vwo)).toBeInViewport();
  });
});

test('greyed, as the users have it: such a toets shows its norm and does not change it', async ({
  page,
}) => {
  await start(page, { norm: CESUUR });
  await page.locator('#sc-norm-knop').click();
  const balk = page.getByRole('region', { name: 'Norm' });
  for (const veld of await balk.locator('button, input').all()) await expect(veld).toBeDisabled();
  expect((await exam(page)).norm).toEqual(CESUUR);
});

// M6 decision 90. Student 0 is in both classes, students 1 and 2 are each in one.
test.describe('a student in two groepen of one toets', () => {
  const TWEE: Klas[] = [
    { soort: HV, wie: [0, 1] },
    { soort: HV, wie: [0, 2] },
  ];
  const begin = ([a]: string[]) => ({ [a!]: { scores: { [ID]: { q1: 4, q2: 16 } } } });

  test('one row follows the other, and what is typed there is saved', async ({ page }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await typeInto(page, een, C.q1, '1');
    await expect(cell(page, twee, C.q1, 1)).toHaveText('1');
    await expect(cell(page, twee, C.totaal, 1)).toHaveText('17 / 40');
    // The value of before, in the other row.
    await typeInto(page, twee, C.q1, '4', 1);
    await expect(cell(page, een, C.q1)).toHaveText('4');
    await saved(page);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 4, q2: 16 });
    // The summary rows and the heading of the other class too.
    await expect(cell(page, 2, C.totaal, 0)).toHaveText('20,0 / 40');
    await expect(cell(page, 2, C.totaal, 1)).toHaveText('20,0 / 40');
  });

  test('`berekend` of an overwritten grade is the current one', async ({ page }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await typeInto(page, een, C.q1, '20'); // 36 of 40: 9,1
    await typeInto(page, twee, C.een, '8', 1);
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({ cijfer: 8, berekend: 9.1 });
    await expect(cell(page, een, C.een)).toHaveText('8,0');
    await expect(cell(page, een, C.een)).toHaveClass(/grade-override/);
  });

  test('an observatie is ticked in both rows', async ({ page }) => {
    await page.goto('/');
    const [obs] = await withMock(
      page,
      async (m) => (await m.readAllJson('observaties')) as unknown as Observatie[],
    );
    const [a] = await start(page, { obs_ids: [obs!.id] }, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    const col = C.q2 + 2;
    await select(page, een, C.q1);
    await page.keyboard.press('F1');
    await expect(cell(page, twee, col, 1).locator('input')).toBeChecked();
    await expect(cell(page, 2, col, 1)).toHaveText('1');
    await cell(page, twee, col, 1).locator('input').click();
    await expect(cell(page, een, col).locator('input')).not.toBeChecked();
    await saved(page);
    expect((await record(page, a!)).observations?.[ID] ?? []).toEqual([]);
  });

  test('undo and redo, from either row', async ({ page }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await typeInto(page, een, C.q1, '1');
    await typeInto(page, twee, C.q1, '2', 1);
    for (const [knop, waarde] of [
      ['#sc-undo', '1'],
      ['#sc-undo', '4'],
      ['#sc-redo', '1'],
      ['#sc-redo', '2'],
    ] as const) {
      await page.locator(knop).click();
      await expect(cell(page, een, C.q1)).toHaveText(waarde);
      await expect(cell(page, twee, C.q1, 1)).toHaveText(waarde);
    }
    await saved(page);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 2, q2: 16 });
  });

  test('pasting over the row, as one step', async ({ page }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await select(page, een, C.q1);
    await pasteText(page, '7\t8');
    await expect(cell(page, twee, C.totaal, 1)).toHaveText('15 / 40');
    await expect(cell(page, 2, C.totaal, 1)).toHaveText('15,0 / 40');
    await page.locator('#sc-undo').click();
    await expect(cell(page, twee, C.totaal, 1)).toHaveText('20 / 40');
    await saved(page);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 4, q2: 16 });
  });

  test('a colleague changes one score while another is typed', async ({ page }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await select(page, twee, C.q2, 1);
    await page.keyboard.type('9');
    await collega(page, scoreFile(a!), { scores: { [ID]: { q1: 11, q2: 16 } } });
    await expect(cell(page, een, C.q1)).toHaveText('11');
    await expect(cell(page, twee, C.q1, 1)).toHaveText('11');
    await page.keyboard.press('Enter');
    for (const [r, g] of [
      [een, 0],
      [twee, 1],
    ] as const)
      await expect(cell(page, r, C.totaal, g)).toHaveText('20 / 40');
    await saved(page);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 11, q2: 9 });
    // The first undo is of the own score; the colleague's stays.
    await page.locator('#sc-undo').click();
    await saved(page);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 11, q2: 16 });
  });

  for (const toets of ['Escape', 'Enter'])
    test(`a colleague changes the cell that is open; ${toets} without a change`, async ({
      page,
    }) => {
      const [a] = await start(page, {}, TWEE, begin);
      const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
      await select(page, een, C.q1);
      await page.keyboard.press('F2');
      await collega(page, scoreFile(a!), { scores: { [ID]: { q1: 11, q2: 16 } } });
      await expect(cell(page, twee, C.q1, 1)).toHaveText('11');
      await page.keyboard.press(toets);
      await expect(cell(page, een, C.q1)).toHaveText('11');
      await expect(cell(page, een, C.totaal)).toHaveText('27 / 40');
      expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 11, q2: 16 });
    });

  test('a save that failed is marked in both rows, and retried from the other', async ({
    page,
  }) => {
    const [a] = await start(page, {}, TWEE, begin);
    const [een, twee] = [await rij(page, a!, 0), await rij(page, a!, 1)];
    await withMock(page, (m) => m.fail('writeJson', '/scores/'));
    await typeInto(page, een, C.q1, '2');
    await expect.poll(() => isMarkedUnsaved(page, twee, C.q1, 1)).toBe(true);
    await withMock(page, (m) => m.clearFaults());
    await typeInto(page, twee, C.q1, '2', 1);
    await expect.poll(() => isMarkedUnsaved(page, een, C.q1)).toBe(false);
    expect((await record(page, a!)).scores?.[ID]).toEqual({ q1: 2, q2: 16 });
  });

  test('with two marks: each mark in both rows, in classes with other columns', async ({
    page,
  }) => {
    await openKeuzes(page);
    // Student 0 is in a mixed class and in a vwo class: both marks (M6 decision 82).
    const [a, , c] = await start(
      page,
      { norm: CESUUR },
      [
        { soort: HV, wie: [0, 1] },
        { soort: ['Vwo'], wie: [0, 2] },
      ],
      begin,
    );
    const [een, twee, ander] = [
      await rij(page, a!, 0),
      await rij(page, a!, 1),
      await rij(page, c!, 1),
    ];
    await typeInto(page, twee, C.havo, '7', 1);
    await typeInto(page, een, C.vwo, '6');
    for (const [r, g] of [
      [een, 0],
      [twee, 1],
    ] as const) {
      await expect(cell(page, r, C.havo, g)).toHaveText('7,0');
      await expect(cell(page, r, C.vwo, g)).toHaveText('6,0');
    }
    await saved(page);
    expect(await overschreven(page, a!)).toEqual({
      apart: { havo: { cijfer: 7, berekend: 5.5 }, vwo: { cijfer: 6, berekend: 4.8 } },
    });
    await page.locator('#sc-undo').click();
    await page.locator('#sc-undo').click();
    await expect(cell(page, een, C.havo)).toHaveText('5,5');
    await expect(cell(page, twee, C.vwo, 1)).toHaveText('4,8');
    await saved(page);
    expect(Object.keys(await record(page, a!))).not.toContain('overrides');

    // The other student of the vwo class has no havo mark: that cell takes nothing.
    await select(page, ander, C.havo, 1);
    expect(await selected(page, 1)).toEqual([ander, C.havo]);
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(cell(page, ander, C.havo, 1)).toHaveText('');
    await select(page, ander, C.havo, 1);
    await pasteText(page, '7\t8');
    await expect(cell(page, ander, C.vwo, 1)).toHaveText('8,0');
    await saved(page);
    expect(await overschreven(page, c!)).toEqual({ apart: { vwo: { cijfer: 8, berekend: null } } });
  });
});

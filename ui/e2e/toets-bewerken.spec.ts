// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken (step M5.7, board 151 B): the opgaven that count up, the columns of the question
// table, several questions at once, and what an existing exam keeps.

import { expect, test, type Page } from '@playwright/test';
import type { Question } from '../src/domain/types';
import {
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
import { EXAMS } from './grid-driver';

type Vraag = Question & { section: string; number: string | number };
interface Toets {
  id: string;
  title: string;
  questions: Vraag[];
  [key: string]: unknown;
}

const EMPTY = EXAMS.empty;
const file = (id: string) => `${YEAR}/exams/${id}.json`;
const read = (page: Page, id = EMPTY) => readMockJson<Toets>(page, file(id));

const q = (n: number, section: string, more: Partial<Vraag> = {}): Vraag => ({
  id: `q${n}`,
  section,
  number: n,
  max_points: 2,
  rtti: 'T1',
  ...more,
});

/** The exam without scores, with `change` over it, open in the window. */
async function open(page: Page, change: Partial<Toets> = {}): Promise<Toets> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const exam = { ...(await read(page)), ...change };
  await seedFiles(page, { [file(EMPTY)]: exam });
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, EMPTY, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  return exam;
}

const nummers = (page: Page) => page.locator('.questions-table .q-nr').allInnerTexts();
const koppen = (page: Page) => page.locator('.q-kop__naam').allInnerTexts();
const sommen = (page: Page) => page.locator('.q-kop__som').allInnerTexts();

async function save(page: Page): Promise<void> {
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
}

const FIVE = [q(1, 'I'), q(2, 'I'), q(3, 'I'), q(4, 'II'), q(5, 'II')];

test('split, merge, add and remove number everything through; ids stay with their question', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await open(page, { questions: FIVE, structureMode: 'roman' });
  expect(await koppen(page)).toEqual(['Opgave I', 'Opgave II']);
  expect(await sommen(page)).toEqual(['3 vragen · 6 punten', '2 vragen · 4 punten']);

  await vraag(page, 1).getByRole('button', { name: 'Nieuwe opgave vanaf vraag I2' }).click();
  expect(await nummers(page)).toEqual(['I1', 'II2', 'II3', 'III4', 'III5']);
  // The focus is on what undoes it.
  await expect(
    page.getByRole('button', { name: 'Samenvoegen met vorige: opgave II bij opgave I' }),
  ).toBeFocused();

  await page.getByRole('button', { name: '+ Vraag toevoegen aan opgave II', exact: true }).click();
  expect(await nummers(page)).toEqual(['I1', 'II2', 'II3', 'II4', 'III5', 'III6']);
  await page.getByRole('button', { name: /opgave III bij opgave II$/ }).click();
  expect(await nummers(page)).toEqual(['I1', 'II2', 'II3', 'II4', 'II5', 'II6']);
  // The only question of an opgave: the opgave goes with it.
  await vraag(page, 0).getByRole('button', { name: 'Vraag I1 verwijderen' }).click();
  expect(await nummers(page)).toEqual(['I1', 'I2', 'I3', 'I4', 'I5']);
  await page.getByRole('button', { name: '+ Opgave', exact: true }).click();
  expect(await koppen(page)).toEqual(['Opgave I', 'Opgave II']);

  await save(page);
  await expect(async () => {
    const { questions } = await read(page);
    expect(questions.map((x) => [x.id, x.section, x.number])).toEqual([
      ['q2', 'I', 1],
      ['q3', 'I', 2],
      ['q6', 'I', 3],
      ['q4', 'I', 4],
      ['q5', 'I', 5],
      ['q7', 'II', 6],
    ]);
  }).toPass();
  expect(errors).toEqual([]);
});

test('an exam that skips an opgave shows as stored, until one of the actions', async ({ page }) => {
  const questions = [q(1, 'I'), q(2, 'III'), q(3, 'III'), q(4, 'I')];
  await open(page, { questions, structureMode: 'roman' });
  expect(await koppen(page)).toEqual(['Opgave I', 'Opgave III', 'Opgave I']);
  // Another value is no reason to number again.
  await typePunten(page, 1, 5);
  await save(page);
  await expect(async () => {
    expect((await read(page)).questions).toEqual([
      questions[0],
      { ...questions[1], max_points: 5 },
      questions[2],
      questions[3],
    ]);
  }).toPass();
  await examMenuItem(page, EMPTY, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  await page.locator('#f-addq').click();
  expect(await nummers(page)).toEqual(['I1', 'II2', 'II3', 'III4', 'III5']);
});

test('the numberings: 1a with a lone 2, A1, and 1 2 3 without opgaven', async ({ page }) => {
  const alpha = [
    q(1, '1', { number: 'a' }),
    q(2, '1', { number: 'b' }),
    q(3, '2', { number: 'a' }),
  ];
  await open(page, { questions: alpha, structureMode: 'alpha' });
  expect(await koppen(page)).toEqual(['Opgave 1', 'Opgave 2']);
  expect(await nummers(page)).toEqual(['1a', '1b', '2']);

  await open(page, { questions: [q(1, 'A'), q(2, 'B')], structureMode: 'alpha2' });
  expect(await nummers(page)).toEqual(['A1', 'B2']);

  await open(page, { questions: [q(1, ''), q(2, '')], structureMode: 'seq' });
  await expect(page.locator('.q-kop, .q-split')).toHaveCount(0);
  await expect(page.locator('#f-addo')).toBeHidden();
  await page.locator('#f-addq').click();
  expect(await nummers(page)).toEqual(['1', '2', '3']);
});

test('at most 20 opgaven: the buttons that add one are off, with the reason', async ({ page }) => {
  await open(page, { questions: FIVE, structureMode: 'roman' });
  const erbij = page.locator('#f-addo');
  for (let n = 3; n <= 20; n++) await erbij.click();
  expect((await koppen(page)).at(-1)).toBe('Opgave XX');
  await expect(erbij).toBeDisabled();
  await expect(page.locator('#q-vol')).toHaveText('Een toets heeft hoogstens 20 opgaven.');
  await expect(page.locator('#q-vol')).toBeInViewport();
  const split = vraag(page, 1).locator('.q-split');
  await expect(split).toBeDisabled();
  await expect(split).toHaveAttribute('title', 'Een toets heeft hoogstens 20 opgaven.');
  await page.locator('.q-samen').first().click();
  await expect(erbij).toBeEnabled();
  await expect(page.locator('#q-vol')).toBeHidden();
});

test('the last question stays; a new one takes the points and type of the one before', async ({
  page,
}) => {
  await open(page, {
    questions: [q(1, 'I', { max_points: 4, rtti: 'I', kind: 'bonus' })],
    structureMode: 'roman',
  });
  const weg = vraag(page, 0).locator('.qi-del');
  await expect(weg).toBeDisabled();
  await expect(weg).toHaveAttribute('title', 'Een toets heeft minstens één vraag.');
  await vraag(page, 0).getByRole('combobox').selectOption('MC 3 opties');
  await page.locator('#f-addq').click();
  const nieuw = vraag(page, 1);
  await expect(nieuw.locator('.spin-val')).toHaveValue('4');
  await expect(nieuw.getByRole('combobox')).toHaveValue('3');
  await expect(nieuw.getByRole('button', { name: 'T1 (training)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(nieuw.getByRole('button', { name: 'Normaal' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(weg).toBeEnabled();
});

test('a new question after one of more than 10 points gets 10', async ({ page }) => {
  await open(page, { questions: [q(1, 'I', { max_points: 14 })], structureMode: 'roman' });
  await page.locator('#f-addq').click();
  await expect(vraag(page, 1).locator('.spin-val')).toHaveValue('10');
});

test('the focus stays in the window when the button that was used goes off', async ({ page }) => {
  await open(page, { questions: [q(1, 'I'), q(2, 'I')], structureMode: 'roman' });
  await vraag(page, 1).locator('.qi-del').press('Enter');
  await expect(vraag(page, 0).locator('.qi-del')).toBeDisabled();
  await expect(page.locator('#f-addq')).toBeFocused();
  for (let n = 2; n <= 20; n++) await page.locator('#f-addo').press('Enter');
  await expect(page.locator('#f-addo')).toBeDisabled();
  await expect(page.locator('#f-addq')).toBeFocused();
});

test('Punten: buttons, arrow keys and typing, 0 to 10; a higher one that is stored stays', async ({
  page,
}) => {
  await open(page, {
    questions: [q(1, 'I'), q(2, 'I', { max_points: 14 })],
    structureMode: 'roman',
  });
  const veld = vraag(page, 0).locator('.spin-val');
  await vraag(page, 0).getByRole('button', { name: 'Punten van vraag I1 hoger' }).click();
  await expect(veld).toHaveValue('3');
  await veld.press('ArrowDown');
  await veld.press('ArrowDown');
  await expect(veld).toHaveValue('1');
  await typePunten(page, 0, 25);
  await expect(veld).toHaveValue('10');
  await expect(vraag(page, 0).locator('.spin-plus')).toBeDisabled();
  await veld.fill('x');
  await veld.press('Tab');
  await expect(veld).toHaveValue('10');

  const hoog = vraag(page, 1).locator('.spin-val');
  await expect(hoog).toHaveValue('14');
  await vraag(page, 1).locator('.spin-minus').click();
  await vraag(page, 1).locator('.spin-plus').click();
  await expect(hoog).toHaveValue('14');
  await save(page);
  await expect(async () =>
    expect((await read(page)).questions.map((x) => x.max_points)).toEqual([10, 14]),
  ).toPass();
});

const minimum = (page: Page) =>
  readMockJson<{ minAppVersion?: string }>(page, 'school.json').then((s) => s.minAppVersion);

test('MC: type and opties in the file; before the first one the question about Maatwerk 1.5', async ({
  page,
}) => {
  const before = await open(page, { questions: FIVE, structureMode: 'roman' });
  const min = await minimum(page);
  await vraag(page, 1).getByRole('combobox').selectOption('MC 4 opties');
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(ask).toContainText('Deze toets heeft een meerkeuzevraag. Zodra je dit opslaat');
  await expect(ask.getByRole('button', { name: 'Annuleren' })).toBeFocused();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(ask).toBeHidden();
  await expect(page.locator('#f-esave')).toBeEnabled();
  expect((await read(page)).questions).toEqual(before.questions);
  expect(await minimum(page)).toBe(min);

  await page.locator('#f-esave').click();
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect(async () =>
    expect((await read(page)).questions[1]).toEqual({ ...FIVE[1], type: 'mc', opties: 4 }),
  ).toPass();
  expect(await minimum(page)).toBe('1.5.0');

  // From then on without a question; an Open vraag has neither field.
  await examMenuItem(page, EMPTY, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  await vraag(page, 1).getByRole('combobox').selectOption('Open vraag');
  await vraag(page, 0).getByRole('combobox').selectOption('MC 2 opties');
  await save(page);
  await expect(async () =>
    expect((await read(page)).questions.slice(0, 2)).toEqual([
      { ...FIVE[0], type: 'mc', opties: 2 },
      FIVE[1],
    ]),
  ).toPass();
});

test('an eleventh opgave asks about Maatwerk 1.5 too; a tenth does not', async ({ page }) => {
  await open(page, { questions: FIVE, structureMode: 'roman' });
  for (let n = 3; n <= 10; n++) await page.locator('#f-addo').click();
  const min = await minimum(page);
  await save(page);
  expect(await minimum(page)).toBe(min);
  await examMenuItem(page, EMPTY, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  await page.locator('#f-addo').click();
  await page.locator('#f-esave').click();
  const ask = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(ask).toContainText('Deze toets heeft meer dan 10 opgaven.');
  await ask.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect.poll(() => minimum(page)).toBe('1.5.0');
});

test.describe('several questions at once', () => {
  const kies = (page: Page, naam: string) =>
    page.getByRole('checkbox', { name: `Vraag ${naam} kiezen` });
  const doe = async (page: Page, knop: string, keuze: string) => {
    await page.locator('#q-balk').getByRole('button', { name: knop }).click();
    await page.getByRole('menuitem', { name: keuze, exact: true }).click();
  };

  test('Punten, Type, RTTI and Bonus / diag of the chosen ones; choosing alone is no change', async ({
    page,
  }) => {
    await open(page, { questions: FIVE, structureMode: 'roman' });
    const balk = page.getByRole('region', { name: 'Gekozen vragen' });
    await expect(balk).toBeHidden();
    await kies(page, 'I2').check();
    await expect(balk).toContainText('1 vraag gekozen: I2');
    await kies(page, 'II4').check();
    await expect(balk).toContainText('2 vragen gekozen: I2, II4');
    await doe(page, 'Punten', '5 punten');
    await doe(page, 'RTTI', 'I (inzicht)');
    await doe(page, 'Bonus / diag', 'Bonus');
    await doe(page, 'Type', 'MC 5 opties');
    expect(await sommen(page)).toEqual([
      '3 vragen · 4 punten (+5 bonus)',
      '2 vragen · 2 punten (+5 bonus)',
    ]);
    await doe(page, 'Type', 'Open vraag');
    await page.getByRole('button', { name: 'Keuze wissen' }).click();
    await expect(balk).toBeHidden();
    await save(page);
    const anders = { max_points: 5, rtti: 'I', kind: 'bonus' };
    await expect(async () =>
      expect((await read(page)).questions).toEqual(
        FIVE.map((x) => (x.id === 'q2' || x.id === 'q4' ? { ...x, ...anders } : x)),
      ),
    ).toPass();

    await examMenuItem(page, EMPTY, 'Toets bewerken');
    await toetsTab(page, 'vragen');
    const alles = page.getByRole('checkbox', { name: 'Alle vragen kiezen' });
    await alles.check();
    await expect(balk).toContainText('5 vragen gekozen');
    // The menu closes with Escape, the window stays; a choice is nothing to save.
    await balk.getByRole('button', { name: 'RTTI' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(balk).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.dlg-backdrop')).toBeHidden();
  });

  test('after scores: asks once, and a maximum below a score stays with the reason', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    const rec = await withMock(
      page,
      async (m, y) => (await m.readJsonDir(`${y}/scores/nat`))[0]!,
      YEAR,
    );
    const data = rec.data as { scores?: Record<string, unknown> };
    await seedFiles(page, {
      [file(EMPTY)]: {
        ...(await read(page)),
        questions: FIVE.map((x) => ({ ...x, max_points: 6 })),
      },
      [`${YEAR}/scores/nat/${rec.name}`]: {
        ...data,
        scores: { ...data.scores, [EMPTY]: { q1: 5, q2: 1 } },
      },
    });
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    await examMenuItem(page, EMPTY, 'Toets bewerken');
    await toetsTab(page, 'vragen');
    await page.getByRole('checkbox', { name: 'Alle vragen kiezen' }).check();
    const ask = page.locator('.dlg', { hasText: 'veranderen de cijfers' });
    await doe(page, 'Punten', '3 punten');
    await ask.getByRole('button', { name: 'Annuleren' }).click();
    await expect(vraag(page, 1).locator('.spin-val')).toHaveValue('6');
    await doe(page, 'Punten', '3 punten');
    await ask.getByRole('button', { name: 'Doorgaan' }).click();
    await expect(page.locator('.toast').last()).toContainText('Het maximum van I1 blijft');
    await expect(vraag(page, 0).locator('.spin-val')).toHaveValue('6');
    await expect(vraag(page, 1).locator('.spin-val')).toHaveValue('3');
    await doe(page, 'Bonus / diag', 'Diagnostisch');
    await expect(ask).toHaveCount(0);

    // Splitting and merging only change the labels: no question, and the scores stay.
    await expect(vraag(page, 0).locator('.qi-del')).toBeDisabled();
    await vraag(page, 1).locator('.q-split').click();
    await expect(ask).toHaveCount(0);
    await page.locator('#f-addq').click();
    const add = page.locator('.dlg', { hasText: 'Een toegevoegde vraag kan achteraf niet meer' });
    await add.getByRole('button', { name: 'Doorgaan' }).click();
    expect(await nummers(page)).toEqual(['I1', 'II2', 'II3', 'III4', 'III5', 'III6']);
    await save(page);
    await expect(async () =>
      expect((await read(page)).questions.map((x) => x.id)).toEqual([
        'q1',
        'q2',
        'q3',
        'q4',
        'q5',
        'q6',
      ]),
    ).toPass();
    const after = await readMockJson<typeof data>(page, `${YEAR}/scores/nat/${rec.name}`);
    expect(after.scores![EMPTY]).toEqual({ q1: 5, q2: 1 });
  });
});

// ── The tabs (M5.7d) ─────────────────────────────────────────────────────────

const tab = (page: Page, naam: string | RegExp) => page.getByRole('tab', { name: naam });
/** The text of a file: byte for byte. */
const bytes = (page: Page, rel: string) => withMock(page, (m, f) => m.peek(f), rel);
const soort = (page: Page, naam: string) => page.getByRole('button', { name: naam, exact: true });

test('three tabs; Gegevens en groepen has the fields, with what cannot change as text', async ({
  page,
}) => {
  await open(page, { questions: FIVE, structureMode: 'roman', type: 'regular', weging: 2 });
  await expect(page.locator('.dlg-tab')).toHaveText([
    'Gegevens en groepen',
    'Vragen',
    /^Observaties/,
  ]);
  // Opened again: it starts on the first tab, and the arrow keys follow the order.
  await page.locator('.dlg').getByRole('button', { name: 'Annuleren' }).click();
  await examMenuItem(page, EMPTY, 'Toets bewerken');
  await expect(tab(page, 'Gegevens en groepen')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#f-etitle2')).toBeVisible();
  await tab(page, 'Gegevens en groepen').press('ArrowRight');
  await expect(tab(page, 'Vragen')).toBeFocused();
  await expect(page.locator('.questions-table')).toBeVisible();
  await toetsTab(page, 'gegevens');
  await expect(page.locator('.questions-table')).toBeHidden();
  const vast = page.locator('.exam-vast');
  await expect(vast.locator('dt')).toHaveText(['Schoolsoort', 'Jaarlaag', 'Nummering']);
  await expect(vast.locator('dd').first()).toHaveText('Havo');
  await expect(vast).toContainText('kunnen na het maken van de toets niet meer veranderen');

  // Soort as one choice: Diagnostisch sets Weging to 0, PTA opens Weging SE.
  const weging = page.locator('#f-eweging2 .spin-val');
  const wegingSe = page.locator('#f-eweging-se2 .spin-val');
  await expect(wegingSe).toHaveValue('—');
  await expect(soort(page, 'Toets')).toHaveAttribute('aria-pressed', 'true');
  await soort(page, 'Diagnostisch').click();
  await expect(soort(page, 'Toets')).toHaveAttribute('aria-pressed', 'false');
  await expect(weging).toHaveValue('0');
  await expect(weging).toBeDisabled();
  await expect(page.locator('#f-diag-note')).toContainText('telt niet mee voor rapport of SE');
  await soort(page, 'PTA').click();
  await expect(weging).toHaveValue('2');
  await expect(wegingSe).toBeEnabled();
  await expect(page.locator('#f-diag-note')).toBeHidden();
  // The footer is there on every tab.
  await expect(page.locator('#f-exam-summary')).toContainText('5 vragen · 10 punten');
  await save(page);
  await expect(async () =>
    expect(await read(page)).toMatchObject({ type: 'pta', diagnostic: false, weging: 2 }),
  ).toPass();
});

test('the tab Observaties counts the ticks', async ({ page }) => {
  const exam = await open(page);
  const n = ((exam.obs_ids as string[] | undefined) ?? []).length;
  await toetsTab(page, 'observaties');
  await page.locator('.obs-sel-btn:not(.selected)').first().click();
  await expect(tab(page, `Observaties (${n + 1})`)).toHaveAttribute('aria-selected', 'true');
  // A change on this tab counts as unsaved work.
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg--confirm')).toBeVisible();
});

test('something missing: the save opens the tab with the field', async ({ page }) => {
  await open(page);
  await toetsTab(page, 'gegevens');
  await page.locator('#f-etitle2').fill('  ');
  await toetsTab(page, 'vragen');
  await page.locator('#f-esave').click();
  await expect(page.locator('.toast').last()).toContainText('Vul alle velden in');
  await expect(page.locator('#f-etitle2')).toBeFocused();
  await page.locator('#f-etitle2').fill('Weer een naam');
  await page.getByRole('button', { name: 'Niets', exact: true }).click();
  await toetsTab(page, 'vragen');
  await page.locator('#f-esave').click();
  await expect(page.locator('.toast').last()).toContainText('Kies minstens één groep.');
  await expect(page.locator('#groepen-list')).toBeVisible();
  await expect(page.locator('.dlg--exam-edit')).toBeVisible();
});

/** Exams that differ from what the window would write itself. */
const oud: [string, (e: Toets) => Record<string, unknown>][] = [
  [
    'an exam that skips an opgave',
    (e) => ({ ...e, questions: [q(1, 'I'), q(2, 'III'), q(3, 'I')], structureMode: 'roman' }),
  ],
  [
    'an old exam without the later fields, with spaces and an unknown field',
    (e) => {
      const old: Record<string, unknown> = { ...e, title: ' Oude toets ', periode: 2, extra: [1] };
      for (const k of ['weging', 'weging_se', 'kind', 'structureMode', 'obs_ids', 'diagnostic'])
        delete old[k];
      return { ...old, questions: FIVE };
    },
  ],
  [
    'questions without a number',
    (e) => ({ ...e, questions: [{ id: 'q1', max_points: 12, rtti: 'R', kind: 'normal' }] }),
  ],
];
for (const [naam, maak] of oud) {
  test(`saving without a change leaves the file as it was: ${naam}`, async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.subject-card').first()).toBeVisible();
    await seedFiles(page, { [file(EMPTY)]: maak(await read(page)) });
    await login(page);
    await page.locator('.nav-btn[data-screen="toetsen"]').click();
    const before = await bytes(page, file(EMPTY));
    const stored = await read(page);
    await examMenuItem(page, EMPTY, 'Toets bewerken');
    await toetsTab(page, 'gegevens');
    await save(page);
    await expect(page.locator('.toast').last()).toContainText('Toets opgeslagen.');
    expect(await bytes(page, file(EMPTY))).toBe(before);

    // One change writes that field and leaves the others.
    await examMenuItem(page, EMPTY, 'Toets bewerken');
    await toetsTab(page, 'gegevens');
    await page.locator('#f-enterm2 .spin-plus').click();
    await save(page);
    const after = await read(page);
    expect(after.n_term).not.toEqual(stored.n_term);
    const bare = (e: Toets) => ({ ...e, n_term: 0, _meta: 0 });
    // The store fills in the soort of an older exam, as it always did.
    expect(bare(after)).toEqual({ kind: 'toets', diagnostic: false, ...bare(stored) });
  });
}

test('an old PTA without weging_se: another Weging leaves the Weging SE that the window shows', async ({
  page,
}) => {
  const exam = { ...(await open(page, { type: 'pta', weging: 2, weging_se: undefined })) };
  expect(exam.weging_se).toBeUndefined();
  await toetsTab(page, 'gegevens');
  await page.locator('#f-eweging2 .spin-plus').click();
  await page.locator('#f-eweging2 .spin-plus').click();
  await expect(page.locator('#f-eweging2 .spin-val')).toHaveValue('3,0');
  await expect(page.locator('#f-eweging-se2 .spin-val')).toHaveValue('2');
  await save(page);
  expect(await read(page)).toMatchObject({ weging: 3, weging_se: 2 });
});

test('a family: the shared fields and groepen are locked, Naam and N-term are not', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const resit = await withMock(
    page,
    async (m, y) =>
      ((await m.readAllJson(`${y}/exams`)) as unknown as Toets[]).find(
        (e) => e.parent_id && e.subject === 'nat',
      )!,
    YEAR,
  );
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  const before = await bytes(page, file(resit.id));
  await openStackOf(page, resit.id);
  await examMenuPick(
    page,
    `[data-action="exam-menu"][data-id="${resit.id}"][data-kind="attempt"]`,
    'Toets bewerken',
  );
  await toetsTab(page, 'gegevens');
  const form = page.locator('.exam-gegevens');
  await expect(form).toContainText('wijzig je via de verzamelkaart, voor alle pogingen tegelijk');
  for (const knop of [
    '.soort-btn',
    '.per-btn',
    '#f-eweging2 .spin-btn',
    '#f-eweging-se2 .spin-btn',
  ])
    await expect(form.locator(`${knop}:enabled`)).toHaveCount(0);
  await expect(form.locator('.groepen-list input:enabled')).toHaveCount(0);
  await expect(form.locator('.groepen-all')).toBeHidden();
  await expect(form.locator('#f-etitle2')).toBeEnabled();
  await expect(form.locator('#f-enterm2 .spin-val')).toBeEnabled();
  await toetsTab(page, 'observaties');
  await expect(page.locator('#f-obs-locked')).toContainText('overgenomen van het origineel');
  await save(page);
  expect(await bytes(page, file(resit.id))).toBe(before);
});

test('a colleague changes the exam: the notice names it and loads the window again', async ({
  page,
}) => {
  await open(page, { questions: FIVE, structureMode: 'roman' });
  const exam = await read(page);
  await withMock(page, (m, [f, e]) => m.externalWrite(f as string, e as never), [
    file(EMPTY),
    { ...exam, title: 'Van een collega' },
  ] as const);
  const notice = page.locator('.dlg', { hasText: 'Het venster wordt opnieuw geladen.' }).last();
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.dlg--exam-edit .dlg-title')).toHaveText('Van een collega');
  // Deleted by a colleague: the window closes.
  await withMock(page, (m, f) => m.externalDelete(f), file(EMPTY));
  await expect(page.locator('.dlg').last()).toContainText('verwijderd door een collega');
  await page.locator('.dlg').last().getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
});

test('a save over a newer version is refused: the file of the colleague and the window stay', async ({
  page,
}) => {
  await open(page, { questions: FIVE, structureMode: 'roman' });
  await typePunten(page, 0, 7);
  const exam = await read(page);
  const rev = (exam._meta as { rev: number }).rev;
  // It lands between the check of the revision and the write.
  await withMock(
    page,
    (m, [f, e]) => m.beforeWrite(f as string, () => m.externalWrite(f as string, e as never)),
    [
      file(EMPTY),
      { ...exam, title: 'Van een collega', _meta: { ...(exam._meta as object), rev: rev + 1 } },
    ] as const,
  );
  await page.locator('#f-esave').click();
  const notice = page.getByRole('alertdialog').filter({ hasText: 'Gewijzigd door een collega' });
  await expect(notice).toBeVisible();
  await expect(page.locator('#f-esave')).toBeVisible();
  await expect(vraag(page, 0).getByRole('textbox')).toHaveValue('7');
  const now = await read(page);
  expect(now.title).toBe('Van een collega');
  expect(now.questions).toEqual(FIVE);
  // OK shows the version of the colleague.
  await notice.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.dlg--exam-edit .dlg-title')).toHaveText('Van een collega');
  await toetsTab(page, 'vragen');
  await expect(vraag(page, 0).getByRole('textbox')).toHaveValue('2');
});

test('Vak: one with scores stays, one that is not combined with it is off, both with the reason', async ({
  page,
}) => {
  const teacher = 'gebr-1756713600003';
  const id = 'wi-vak-met-scores';
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const user = await readMockJson<object>(page, `gebruikers/${teacher}.json`);
  await seedFiles(page, {
    ...(await schoolWithVakken(page, 'wi', [['1024', '1026']])),
    [`gebruikers/${teacher}.json`]: { ...user, actief: true },
    [`${YEAR}/groups/wi-a.json`]: {
      id: 'wi-a',
      name: '5 wisA',
      subject: 'wi',
      vak: '1024',
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      docenten: [teacher],
      student_ids: ['900101'],
    },
    [file(id)]: {
      id,
      title: 'Kansrekening',
      subject: 'wi',
      kind: 'toets',
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      vakken: ['1024'],
      groepen: ['wi-a'],
      volgnummer: 501,
      type: 'regular',
      diagnostic: false,
      weging: 1,
      weging_se: 1,
      n_term: 1,
      structureMode: 'roman',
      obs_ids: [],
      questions: [q(1, 'I')],
    },
    [`${YEAR}/scores/wi/900101.json`]: { student_id: '900101', scores: { [id]: { q1: 1 } } },
  });
  await login(page, 'wi', teacher);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, id, 'Toets bewerken');
  await toetsTab(page, 'gegevens');
  const vak = (key: string) => page.locator(`.vak-btn[data-vak="${key}"]`);
  await expect(vak('1024')).toBeDisabled();
  await expect(vak('1024')).toHaveAttribute('aria-pressed', 'true');
  await expect(vak('1024')).toHaveAttribute('title', /scores/);
  await expect(vak('1025')).toBeDisabled();
  await expect(vak('1025')).toHaveAttribute(
    'title',
    'Wiskunde B is niet gecombineerd met Wiskunde A, waar al scores van zijn.',
  );
  // The combined one can still be added.
  await vak('1026').click();
  await save(page);
  await expect.poll(async () => (await read(page, id)).vakken).toEqual(['1024', '1026']);
});

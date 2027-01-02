// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 35 (PLAN-2 decisions 78-80): the score lock, the sectiesecretaris and the role at login.
// Teacher A (the fixture teacher) has 3a and the cluster, teacher B (`gebr-b`, also the
// voorzitter) has 3b (po-seed's two students), S (`gebr-s`) is the secretaris without groups.

import { expect, test, type Page } from '@playwright/test';
import {
  EXAMS,
  cell,
  cutSelection,
  gridTable,
  pasteText,
  select,
  storedScores,
  typeInto,
} from './grid-driver';
import {
  TEACHER,
  YEAR,
  chooseVak,
  enterPin,
  examMenuItem,
  flushTasks,
  login,
  logout,
  readMockJson,
  seedFiles,
  watchErrors,
  withMock,
  openSettings,
  settingsItem,
  withGroep,
  withRoles,
  rolesOf,
} from './helpers';
import { CLASS_3B, NEW_STUDENTS, PO_ID, poExam, poSeed } from './po-seed';

const B = 'gebr-b';
const S = 'gebr-s';
const Q1 = 2; // first question column of Toets H2
const OBS1 = 13; // its first observatie column
/** Sections in name order: "3 nat cluster", "3a nat", "3b nat". */
const G3B = 2;

const user = (id: string, voornaam: string, achternaam: string) => ({
  id,
  voornaam,
  tussenvoegsel: '',
  achternaam,
  afkorting: voornaam.slice(0, 3).toUpperCase(),
  vakken: ['nat'],
  schoolsoort: ['Havo', 'Vwo'],
  kleur: '#2e86de',
  foto: null,
  isAdmin: false,
  actief: true,
  _meta: { rev: 1 },
});

async function seed(page: Page, po = false): Promise<void> {
  const files = await poSeed(page, { po });
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  // Toets H2 is taken by 3b too.
  Object.assign(files, await withGroep(page, EXAMS.h2, CLASS_3B));
  files['school.json'] = withRoles(school, { nat: { voorzitter: B, secretaris: S } });
  files[`gebruikers/${B}.json`] = user(B, 'Bea', 'Bos');
  files[`gebruikers/${S}.json`] = user(S, 'Sam', 'Smit');
  const group = files[`${YEAR}/groups/${CLASS_3B}.json`] as Record<string, unknown>;
  files[`${YEAR}/groups/${CLASS_3B}.json`] = { ...group, docenten: [B] };
  if (po) {
    files[`${YEAR}/exams/${PO_ID}.json`] = poExam({
      projectgroepen: [
        { id: 'pg-1', naam: 'Valtoren', student_ids: ['900001', NEW_STUDENTS[0]] },
        { id: 'pg-3', naam: 'Alleen 3b', student_ids: [NEW_STUDENTS[1]] },
      ],
    });
  }
  await seedFiles(page, files);
}

async function openH2(page: Page): Promise<void> {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, EXAMS.h2, 'Scores invoeren');
  await expect(gridTable(page, G3B)).toBeVisible();
}

test('a teacher changes only the scores of own students; other groups are locked', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page);
  await login(page);
  await openH2(page);
  const section = page.locator('.score-group-section').nth(G3B);
  await expect(section).toHaveClass(/score-group-section--locked/);
  await expect(section.locator('.sc-group-lock')).toHaveAttribute(
    'title',
    'Alleen-lezen: Bea Bos of Sam Smit (als Sectiesecretaris) kan deze scores wijzigen.',
  );
  await expect(page.locator('.sc-group-lock')).toHaveCount(1);
  await expect(cell(page, 0, Q1, G3B)).toHaveClass(/sc-locked/);
  await expect(cell(page, 0, Q1, 1)).not.toHaveClass(/sc-locked/);
  // A locked row keeps its observatie boxes, disabled (manual check 35-36); a click does nothing.
  const lockedBox = cell(page, 0, OBS1, G3B).locator('input[type="checkbox"]');
  await expect(lockedBox).toBeDisabled();
  await expect(cell(page, 0, OBS1, 1).locator('input[type="checkbox"]')).toBeEnabled();
  await lockedBox.click({ force: true });
  await expect(lockedBox).not.toBeChecked();

  // A colleague's score in the locked group, so Delete and a cut have something to remove.
  const h2 = await readMockJson<{ questions: { id: string }[] }>(
    page,
    `${YEAR}/exams/${EXAMS.h2}.json`,
  );
  const theirs = { [h2.questions[0]!.id]: 4 };
  await withMock(page, (m, [f, d]) => m.externalWrite(f as string, d as never), [
    `${YEAR}/scores/nat/${NEW_STUDENTS[1]}.json`,
    { student_id: Number(NEW_STUDENTS[1]), scores: { [EXAMS.h2]: theirs } },
  ]);
  await expect(cell(page, 1, Q1, G3B)).toHaveText('4');

  // Typing, Delete, a paste and a cut do nothing on a locked row (review 35-36 n1).
  await typeInto(page, 0, Q1, '3', G3B);
  await select(page, 1, Q1, G3B);
  await page.keyboard.press('Delete');
  await select(page, 0, Q1, G3B);
  await pasteText(page, '5\t6');
  await select(page, 1, Q1, G3B);
  await cutSelection(page);
  await flushTasks(page);
  expect(await storedScores(page, NEW_STUDENTS[0]!, EXAMS.h2)).toBeUndefined();
  expect(await storedScores(page, NEW_STUDENTS[1]!, EXAMS.h2)).toEqual(theirs);
  await expect(cell(page, 1, Q1, G3B)).toHaveText('4');
  // An own row still saves.
  await typeInto(page, 0, Q1, '2', 1);
  await expect
    .poll(async () => Object.values((await storedScores(page, '900001', EXAMS.h2)) ?? {}))
    .toContain(2);

  // The backend refuses the write too (the core's rule, mirrored by the mock).
  const refused = await withMock(
    page,
    (m, rel) =>
      m.writeJson(rel, { student_id: '900101', scores: { x: { q: 1 } } }).then(
        () => null,
        (e: { code: string; message: string }) => ({ code: e.code, message: e.message }),
      ),
    `${YEAR}/scores/nat/${NEW_STUDENTS[0]}.json`,
  );
  expect(refused?.code).toBe('forbidden');
  expect(refused?.message).toContain('niet in een van je groepen');
  expect(errors).toEqual([]);
});

test('the secretaris logs in through the SECTIESECRETARIS badge and changes every score', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await expect(page.locator('.login-group-label .login-group-title')).toHaveText([
    'Docenten',
    'Sectievoorzitter & -secretaris',
    'Beheer',
  ]);
  await page.locator(`.badge-secretaris[data-secretaris-id="${S}"]`).click();
  await expect(page.locator('.login-pin-role')).toHaveText('Secretaris · Natuurkunde');
  await enterPin(page);
  await expect(page.locator('#user-badge-btn')).toHaveAttribute('title', /Sectiesecretaris/);
  await openH2(page);
  await expect(page.locator('.sc-group-lock')).toHaveCount(0);
  await expect(page.locator('td.sc-locked')).toHaveCount(0);
  await typeInto(page, 0, Q1, '3', G3B);
  await expect
    .poll(async () => Object.values((await storedScores(page, NEW_STUDENTS[0]!, EXAMS.h2)) ?? {}))
    .toContain(3);

  // As a plain teacher S has no groups: everything is locked.
  await page.keyboard.press('Escape');
  await logout(page);
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${S}"]`).click();
  await enterPin(page);
  await openH2(page);
  await expect(page.locator('.sc-group-lock')).toHaveCount(3);
});

test('a removed secretaris loses the role at the next write', async ({ page }) => {
  await seed(page);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-secretaris[data-secretaris-id="${S}"]`).click();
  await enterPin(page);
  // The admin (on another PC) removes S as secretaris.
  await withMock(page, (m) => {
    const school = JSON.parse(m.peek('school.json')!);
    school.secties = { nat: { voorzitter: 'gebr-b' } };
    m.externalWrite('school.json', school);
  });
  // The grid follows at once: S has no groups of their own, so every group is locked and a
  // score typed into 3B is not stored (step 42: through the grid; the core's rule is
  // rights/tests.rs a_removed_secretaris_loses_the_right_at_once).
  await openH2(page);
  await expect(page.locator('.sc-group-lock')).toHaveCount(3);
  await typeInto(page, 0, Q1, '3', G3B);
  await flushTasks(page);
  expect(await storedScores(page, NEW_STUDENTS[0]!, EXAMS.h2)).toBeUndefined();
});

test('the admin assigns a sectiesecretaris next to the voorzitter', async ({ page }) => {
  await seed(page);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator('.user-badge[data-user-id="admin"]').click();
  await enterPin(page);
  await openSettings(page, 'secties');
  await expect(page.locator('#sec-nat')).toHaveValue(S);
  // The voorzitter is not offered as secretaris, and the other way round.
  await expect(page.locator(`#sec-nat option[value="${B}"]`)).toHaveCount(0);
  await expect(page.locator(`#vz-nat option[value="${S}"]`)).toHaveCount(0);
  await page.locator('#sec-nat').selectOption(TEACHER);
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
  const school = await readMockJson<{ secties: Record<string, unknown> }>(page, 'school.json');
  expect(rolesOf(school)).toEqual({ nat: { voorzitter: B, secretaris: TEACHER } });
  // Clearing the voorzitter keeps the secretaris.
  await page.locator('#vz-nat').selectOption('');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  expect(rolesOf(await readMockJson(page, 'school.json'))).toEqual({
    nat: { secretaris: TEACHER },
  });
});

test('PO: a mixed projectgroep may be graded, not another teacher’s own lines or group', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seed(page, true);
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, PO_ID, 'Scores invoeren');
  await expect(page.locator('.dlg--po-scores')).toBeVisible();

  await page.locator('[data-grade-group="pg-1"]').click();
  const d = page.locator('.dlg--po-grade');
  await expect(d.locator('.po-gr-lock')).toHaveCount(0);
  await expect(d.locator('input[type=range]').first()).toBeEnabled();
  const bLines = d.locator(`.po-gr-member-lines[data-member="${NEW_STUDENTS[0]}"]`);
  await expect(bLines).toHaveClass(/po-gr-member-lines--locked/);
  await expect(bLines.locator('[data-add-line="own"]')).toBeDisabled();
  await expect(
    d.locator('.po-gr-member-lines[data-member="900001"] [data-add-line="own"]'),
  ).toBeEnabled();
  await d.locator('#po-gr-overall').fill('Samen goed gedaan.');
  await d.locator('#po-gr-done').click();
  await expect(d).toHaveCount(0);
  await expect
    .poll(async () => {
      const rec = await readMockJson<{ po?: Record<string, { comment?: string }> }>(
        page,
        `${YEAR}/scores/nat/${NEW_STUDENTS[0]}.json`,
      );
      return rec?.po?.[PO_ID]?.comment;
    })
    .toBe('Samen goed gedaan.');

  // A projectgroep with only B's student: read-only.
  await page.locator('[data-grade-group="pg-3"]').click();
  await expect(d.locator('.po-gr-lock')).toContainText('Alleen-lezen');
  await expect(d.locator('input[type=range]').first()).toBeDisabled();
  await expect(d.locator('#po-gr-overall')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('step 45: the sectiebestuur has Instellingen with RTTI uitleg and Sectie; a teacher only Eindtermen', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-secretaris[data-secretaris-id="${S}"]`).click();
  await enterPin(page);
  const tab = page.locator('.nav-btn[data-screen="instellingen"]');
  await tab.click();
  const nav = page.getByRole('navigation', { name: 'Instellingen' });
  await expect(nav.locator('.settings-menu__item')).toHaveText([
    'Taxonomieën',
    'Combinatievakken / -groepen',
    'Eindtermen', // step M5.5
    'Doorlopende leerlijn', // step M5.6
    'Sectie',
  ]);
  await expect(nav.locator('.settings-menu__group')).toHaveText('Sectie natuurkunde');
  // Their own vak: no vak choice.
  await expect(page.getByRole('group', { name: 'Vak' })).toHaveCount(0);
  await page.locator('textarea[data-uitleg="R"]').fill('Uitleg van de sectie');
  // The same save bar as the admin's (decision 179).
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
  const saved = await readMockJson<{ uitleg: Record<string, string> }>(
    page,
    'templates/rtti/1023_1.json',
  );
  expect(saved.uitleg.R).toBe('Uitleg van de sectie');

  await settingsItem(page, 'sectie');
  const list = page.locator('.sectie-overview__list');
  await expect(list.locator('dt')).toHaveText([
    'Vak',
    'Sectievoorzitter',
    'Sectiesecretaris',
    'Gastaccount',
    /^Docenten \(\d+\)$/,
  ]);
  await expect(list.locator('dd').first()).toHaveText('Natuurkunde');
  await expect(list.locator('dd').nth(3)).toHaveText('Uit');

  // Leaving with unsaved text asks first: another tab, another page.
  await settingsItem(page, 'taxonomieen');
  await page.locator('textarea[data-uitleg="T1"]').fill('Nog niet opgeslagen');
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  const ask = page.getByRole('alertdialog', { name: 'Wijzigingen opslaan?' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('#screen-instellingen')).toHaveClass(/\bactive\b/);
  await nav.locator('[data-item="sectie"]').click();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.settings-menu__pane[data-item="taxonomieen"]')).toBeVisible();

  // Review 45 M1: a click on the active tab rebuilds the screen, so it asks too.
  await tab.click();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('textarea[data-uitleg="T1"]')).toHaveValue('Nog niet opgeslagen');

  // Review 45 M2: logging out asks as well; after it, the next login is not asked anything.
  await logout(page);
  await ask.getByRole('button', { name: 'Niet opslaan' }).click();
  await chooseVak(page, 'nat');
  await page.locator(`.user-badge[data-user-id="${S}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
  // The same person logged in as a teacher: only Eindtermen and the leerlijn, to read (M5 decision 50), and the
  // write is refused.
  await tab.click();
  await expect(nav.locator('.settings-menu__item')).toHaveText([
    'Eindtermen',
    'Doorlopende leerlijn',
  ]);
  await expect(page.locator('.settings-menu__pane:visible')).toHaveCount(1);
  await expect(page.locator('.settings-menu__pane[data-item="eindtermen"]')).toContainText(
    'Alleen lezen',
  );
  await expect(page.locator('textarea[data-uitleg]')).toHaveCount(0);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await expect(page.locator('#screen-toetsen')).toHaveClass(/\bactive\b/);
  await expect(ask).toHaveCount(0);
  const refused = await withMock(page, (m) =>
    m.writeJson('templates/rtti/1023_1.json', { uitleg: { R: 'x' } }).then(
      () => '',
      (e: unknown) => String((e as Error).message),
    ),
  );
  expect(refused).toContain('Alleen de sectievoorzitter, de sectiesecretaris of de beheerder');
});

test('Taxonomieën: the bestuur of a sectie with several vakken picks one of them (M3 decision 69)', async ({
  page,
}) => {
  await page.goto('/');
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${TEACHER}.json`);
  await seedFiles(page, {
    'school.json': withRoles(school, { wi: { secretaris: TEACHER } }),
    [`gebruikers/${TEACHER}.json`]: { ...user, vakken: ['nat', 'wi'] },
  });
  await page.goto('/');
  await chooseVak(page, 'wi');
  await page.locator(`.badge-secretaris[data-secretaris-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, 'taxonomieen');
  const vak = page.getByRole('group', { name: 'Vak' }).getByRole('button');
  await expect(vak).toHaveText([
    'Wiskunde onderbouw',
    'Wiskunde A',
    'Wiskunde B',
    'Wiskunde C',
    'Wiskunde D',
  ]);
  await vak.filter({ hasText: 'Wiskunde B' }).click();
  await expect(page.getByRole('group', { name: 'Jaarlaag' }).getByRole('button')).toHaveText([
    '4',
    '5',
    '6',
  ]);
  await page.locator('textarea[data-uitleg="R"]').fill('Uitleg voor B');
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
  const saved = await readMockJson<{ uitleg: Record<string, string> }>(
    page,
    'templates/rtti/1025_4.json',
  );
  expect(saved.uitleg.R).toBe('Uitleg voor B');
});

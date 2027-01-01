// SPDX-License-Identifier: AGPL-3.0-or-later

// Step M3.3: the admin's Vakken, Secties and Combinatievakken / -groepen, on the tiny fixture.

import { expect, test, type Page } from '@playwright/test';
import {
  enterPin,
  login,
  logout,
  openSettings,
  readMockJson,
  seedFiles,
  settingsItem,
  TEACHER,
  watchErrors,
  withMock,
  YEAR,
} from './helpers';

interface SchoolFile {
  vakken: Record<string, Record<string, unknown>>;
  secties: Record<string, Record<string, unknown> & { vakken: string[] }>;
}
/**
 * The first load, to read the fixture for `seedFiles`. Waits for the login screen: `login` loads the
 * page again, and WebKit reports a module that is still loading then as a page error.
 */
async function firstLoad(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
}
const school = (page: Page) => readMockJson<SchoolFile>(page, 'school.json');

async function adminPage(page: Page, item: string) {
  await login(page, 'nat', 'admin');
  await openSettings(page, item);
}
const vakRow = (page: Page, key: string) => page.locator(`#vakken-table tr[data-vak="${key}"]`);
const vakMenu = async (page: Page, key: string, item: string) => {
  await vakRow(page, key)
    .getByRole('button', { name: /Meer acties/ })
    .click();
  return page.getByRole('menuitem', { name: item });
};

test('Vakken: from the vakcodetabel, into a sectie, and out again', async ({ page }) => {
  const errors = watchErrors(page);
  await adminPage(page, 'vakken');
  await expect(vakRow(page, '1023')).toContainText('Havo/vwo 1023');
  await expect(vakRow(page, 'x-wisob')).toContainText('Eigen x-wisob');

  await page.locator('#btn-vakcodetabel').click();
  const dlg = page.locator('#vakcodetabel');
  // What the school has is ticked and fixed.
  await expect(dlg.locator('[data-code="1023"]')).toBeChecked();
  await expect(dlg.locator('[data-code="1023"]')).toBeDisabled();
  await expect(dlg.locator('[data-action="add"]')).toBeDisabled();
  await dlg.locator('#vc-zoek').fill('informatica');
  await dlg.locator('[data-code="0161"]').check();
  await dlg.locator('#vc-zoek').fill('');
  await expect(dlg.locator('[data-code="0161"]')).toBeChecked();
  await dlg.getByRole('button', { name: 'Toevoegen (1)' }).click();
  await expect(dlg).toHaveCount(0);
  const row = vakRow(page, '0161');
  await expect(row).toContainText('nog niet gebruikt');

  // "Nog geen sectie" opens Bewerken: the name and code of a catalogue vak are fixed.
  await row.getByRole('button', { name: 'Nog geen sectie' }).click();
  const edit = page.locator('#vak-modal');
  await expect(edit.locator('#vak-naam')).toBeDisabled();
  await expect(edit.locator('#vak-code')).toBeDisabled();
  await edit.locator('#vak-sectie').selectOption('bio');
  await edit.locator('[data-action="save"]').click();
  // Two vakken without a badge letter in the same jaarlagen cannot be told apart.
  await expect(edit.locator('#vak-problem')).toContainText('badgeletter');
  await edit.locator('#vak-letter').fill('i');
  await expect(edit.locator('.vak-voorbeeld')).toContainText('4I01');
  await edit.locator('[data-action="save"]').click();
  await expect(edit).toHaveCount(0);
  await expect(row).toContainText('Biologie');
  expect((await school(page)).vakken['0161']).toMatchObject({ letter: 'I' });
  expect((await school(page)).secties.bio!.vakken).toContain('0161');

  await (await vakMenu(page, '0161', 'Verwijderen')).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(row).toHaveCount(0);
  expect((await school(page)).secties.bio!.vakken).not.toContain('0161');
  expect(errors).toEqual([]);
});

test('Vakken: an own vak; a vak in use stays', async ({ page }) => {
  await adminPage(page, 'vakken');
  await page.locator('#btn-eigen-vak').click();
  const dlg = page.locator('#vak-modal');
  await dlg.locator('#vak-naam').fill('Science');
  await expect(dlg.locator('#vak-code')).toHaveValue('science');
  await dlg.locator('#vak-code').fill('wisob');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg.locator('#vak-problem')).toContainText('x-wisob is al van Wiskunde onderbouw');
  await dlg.locator('#vak-code').fill('sci');
  await dlg.getByRole('button', { name: 'Havo', exact: true }).click();
  // Havo has no klas 6.
  await expect(dlg.locator('#vak-jaarlagen [data-value="6"]')).toBeDisabled();
  await dlg.locator('#vak-jaarlagen [data-value="1"]').click();
  await dlg.locator('#vak-csv input').fill('SCI');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg).toHaveCount(0);
  expect((await school(page)).vakken['x-sci']).toEqual({
    naam: 'Science',
    jaarlagen: ['1'],
    schoolsoorten: ['Havo'],
    csv: ['sci'],
  });

  await expect(await vakMenu(page, '1023', 'Verwijderen')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await (await vakMenu(page, '1023', 'Bewerken')).click();
  await expect(dlg.locator('#vak-sectie')).toBeDisabled();
});

test('Vakken: an own vak with an uitleg keeps its code until the texts are emptied (M3 decision 96)', async ({
  page,
}) => {
  await adminPage(page, 'vakken');
  const dlg = page.locator('#vak-modal');
  await page.locator('#btn-eigen-vak').click();
  await dlg.locator('#vak-naam').fill('Science');
  await dlg.locator('#vak-sectie').selectOption('bio');
  await dlg.locator('#vak-letter').fill('S');
  await dlg.getByRole('button', { name: 'Havo', exact: true }).click();
  await dlg.locator('#vak-jaarlagen [data-value="1"]').click();
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg).toHaveCount(0);

  const uitleg = async (text: string) => {
    await settingsItem(page, 'taxonomieen');
    await page.locator('#taxonomie-vak .csel-trigger').click();
    await page.locator('.csel-option[data-value="x-science"]').click();
    await page.locator('textarea[data-uitleg="R"]').fill(text);
    await page.locator('#settings-save').click();
    await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
    await settingsItem(page, 'vakken');
  };
  await uitleg('Leren');
  const remove = await vakMenu(page, 'x-science', 'Verwijderen');
  await expect(remove).toHaveAttribute('aria-disabled', 'true');
  await expect(remove).toHaveAttribute('title', /uitleg of leeradvies \(klas 1\)/);
  await page.keyboard.press('Escape');
  await (await vakMenu(page, 'x-science', 'Bewerken')).click();
  await expect(dlg.locator('#vak-code')).toBeDisabled();
  await expect(dlg).toContainText('Maak eerst die teksten leeg bij Instellingen › Taxonomieën.');
  // The other fields stay free.
  await expect(dlg.locator('#vak-sectie')).toBeEnabled();
  await dlg.locator('#vak-naam').fill('Science en techniek');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg).toHaveCount(0);

  await uitleg('');
  await (await vakMenu(page, 'x-science', 'Bewerken')).click();
  await expect(dlg.locator('#vak-code')).toBeEnabled();
  await dlg.locator('#vak-code').fill('techniek');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg).toHaveCount(0);
  await (await vakMenu(page, 'x-techniek', 'Verwijderen')).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(vakRow(page, 'x-techniek')).toHaveCount(0);
});

const card = (page: Page, sectie: string) => page.locator(`.sectie-card[data-sectie="${sectie}"]`);

test('Secties: a new sectie gets a vak, and goes only when it is empty', async ({ page }) => {
  await adminPage(page, 'secties');
  await page.locator('#btn-sectie').click();
  const dlg = page.locator('#sectie-modal');
  await dlg.locator('#sectie-naam').fill('wiskunde');
  await dlg.locator('[data-action="save"]').click();
  await expect(dlg.getByRole('alert')).toHaveText('Er is al een sectie wiskunde.');
  await dlg.locator('#sectie-naam').fill('Informatica & zo');
  await dlg.getByRole('button', { name: 'Emoji 💻' }).click();
  await dlg.locator('[data-action="save"]').click();
  const nieuw = card(page, 'informatica-zo');
  await expect(nieuw).toContainText('Nog geen vakken.');
  expect((await school(page)).secties['informatica-zo']).toMatchObject({
    naam: 'Informatica & zo',
    emoji: '💻',
    vakken: [],
  });

  // Without a loose vak there is nothing to add.
  await nieuw.getByRole('button', { name: '+ Vak toevoegen' }).click();
  await expect(page.getByRole('menuitem')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await settingsItem(page, 'vakken');
  await page.locator('#btn-vakcodetabel').click();
  await page.locator('#vakcodetabel [data-code="0161"]').check();
  await page.getByRole('button', { name: 'Toevoegen (1)' }).click();
  // Secties was built before: it shows the new vak when it is opened again.
  await settingsItem(page, 'secties');
  await expect(page.locator('.inst-notice:visible')).toContainText(
    'Informatica hoort nog bij geen sectie',
  );
  await nieuw.getByRole('button', { name: '+ Vak toevoegen' }).click();
  await page.getByRole('menuitem', { name: 'Informatica' }).click();
  await expect(nieuw.locator('.sectie-vakken li')).toHaveCount(1);
  await expect(page.locator('.inst-notice:visible')).toHaveCount(0);

  const remove = async () => {
    await nieuw.getByRole('button', { name: /Meer acties/ }).click();
    return page.getByRole('menuitem', { name: 'Verwijderen' });
  };
  await expect(await remove()).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await settingsItem(page, 'vakken');
  await (await vakMenu(page, '0161', 'Verwijderen')).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(vakRow(page, '0161')).toHaveCount(0);
  await settingsItem(page, 'secties');
  await (await remove()).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Verwijderen' }).click();
  await expect(nieuw).toHaveCount(0);
  expect((await school(page)).secties['informatica-zo']).toBeUndefined();
});

test('Secties: the order waits for Opslaan, also over a dialog that saves at once', async ({
  page,
}) => {
  await adminPage(page, 'secties');
  const wi = card(page, 'wi');
  const names = () => wi.locator('.sectie-vakken__naam').allTextContents();
  const before = (await school(page)).secties.wi!.vakken;
  await wi.locator('[data-vak="1024"] button').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  expect((await names()).slice(0, 4)).toEqual([
    'Wiskunde onderbouw',
    'Wiskunde B',
    'Wiskunde C',
    'Wiskunde A',
  ]);
  await expect(page.locator('.settings-savebar')).toBeVisible();
  // Another name for the sectie meanwhile.
  await wi.getByRole('button', { name: 'Naam en emoji van Wiskunde wijzigen' }).click();
  await page.locator('#sectie-naam').fill('Rekenen');
  await page.locator('#sectie-modal [data-action="save"]').click();
  await expect(wi).toContainText('Rekenen');
  expect((await names())[3]).toBe('Wiskunde A');
  expect((await school(page)).secties.wi!.vakken).toEqual(before);

  await wi.locator('[data-vak="1024"]').dragTo(wi.locator('[data-vak="1025"]'));
  expect((await names())[1]).toBe('Wiskunde A');
  await wi.locator('[data-vak="1027"] button').focus();
  await page.keyboard.press('ArrowUp');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  const saved = (await school(page)).secties.wi!;
  expect(saved.vakken).toEqual(['x-wisob', '1024', '1025', '1027', '1026']);
  expect(saved.naam).toBe('Rekenen');
});

const EXAM = '2025-2026/exams/nat-toets-h2-2025-2026.json';
/** A klas 4 of nat in vwo and one in gymnasium, each with its own toets 401 (V401 and G401). */
async function seedVwoGymnasium(page: Page, combined = false): Promise<void> {
  await page.clock.setFixedTime(new Date(2026, 0, 14, 11, 0));
  await firstLoad(page);
  const file = await readMockJson<Record<string, unknown> & SchoolFile>(page, 'school.json');
  const exam = await readMockJson<Record<string, unknown>>(page, EXAM);
  const files: Record<string, unknown> = {};
  const add = (year: string, id: string, soort: string, title: string) => {
    const rest = { jaarlaag: '4', schoolsoort: [soort], _meta: { rev: 1 } };
    const groep = `4${id}-nat-${year}`;
    files[`${year}/groups/${groep}.json`] = {
      ...rest,
      id: groep,
      name: `4${id}`,
      subject: 'nat',
      vak: '1023',
      student_ids: [],
      teacher_ids: [],
    };
    const toets = `nat-${title.toLowerCase().replaceAll(' ', '-')}-${year}`;
    files[`${year}/exams/${toets}.json`] = {
      ...exam,
      ...rest,
      id: toets,
      title,
      groepen: [groep],
      volgnummer: 401,
    };
  };
  // First: a combination cannot be written over exams that it gives other numbers.
  const nat = {
    ...file.secties.nat!,
    voorzitter: TEACHER,
    combinaties: { schoolsoorten: combined ? [['Vwo', 'Gymnasium']] : [], vakken: [] },
    combinatiesBevestigd: !combined,
  };
  files['school.json'] = {
    ...file,
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    secties: { ...file.secties, nat },
  };
  add('2025-2026', 'v', 'Vwo', 'Licht vwo');
  add('2025-2026', 'g', 'Gymnasium', 'Licht gymnasium');
  add('2024-2025', 'v', 'Vwo', 'Oud vwo');
  add('2024-2025', 'g', 'Gymnasium', 'Oud gymnasium');
  await seedFiles(page, files);
}
const nummer = async (page: Page, toets: string) =>
  (await readMockJson<{ volgnummer: number }>(page, `${toets.slice(-9)}/exams/nat-${toets}.json`))
    .volgnummer;
const nummers = async (page: Page) => [
  await nummer(page, 'licht-vwo-2025-2026'),
  await nummer(page, 'licht-gymnasium-2025-2026'),
];
const combi = (page: Page, soort: string) => page.locator(`.combi-card[data-soort="${soort}"]`);
async function kiesVwoGymnasium(page: Page): Promise<void> {
  const kaart = combi(page, 'schoolsoorten');
  await kaart.getByRole('button', { name: '+ Combinatie' }).click();
  await expect(kaart.getByRole('button', { name: 'Combineren' })).toBeDisabled();
  await kaart.getByRole('button', { name: 'Vwo', exact: true }).click();
  await kaart.getByRole('button', { name: 'Gymnasium', exact: true }).click();
  await kaart.getByRole('button', { name: 'Combineren' }).click();
}

test('Combinatievakken: V401 and G401 become VG401 and VG402 after a confirmation', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedVwoGymnasium(page);
  await adminPage(page, 'combinaties');
  await page.locator('#combi-sectie').selectOption('nat');
  await kiesVwoGymnasium(page);
  const lijst = page.locator('#toetsnummers');
  await expect(lijst.locator('tbody tr:has(td)')).toHaveCount(2);
  await expect(lijst.locator('tbody')).toContainText('V401');
  await expect(lijst.locator('tbody')).toContainText('G401');
  await expect(lijst.locator('tbody')).toContainText('VG401');
  await expect(lijst.locator('tbody')).toContainText('VG402');
  await expect(lijst.locator('tbody')).not.toContainText('Oud');

  // Cancel: nothing is written.
  await lijst.getByRole('button', { name: 'Annuleren' }).click();
  await expect(lijst).toHaveCount(0);
  expect(await nummers(page)).toEqual([401, 401]);
  expect((await school(page)).secties.nat!.combinaties).toEqual({ schoolsoorten: [], vakken: [] });

  await combi(page, 'schoolsoorten').getByRole('button', { name: 'Combineren' }).click();
  await lijst.getByRole('button', { name: 'Opslaan en nummeren' }).click();
  await expect(combi(page, 'schoolsoorten').locator('.combi-row')).toContainText('Vwo&Gymnasium');
  expect([...(await nummers(page))].sort()).toEqual([401, 402]);
  expect((await school(page)).secties.nat!.combinaties).toEqual({
    schoolsoorten: [['Vwo', 'Gymnasium']],
    vakken: [],
  });
  // Another school year keeps its numbers.
  expect(await nummer(page, 'oud-vwo-2024-2025')).toBe(401);
  expect(await nummer(page, 'oud-gymnasium-2024-2025')).toBe(401);

  // Taken apart again: each category starts at 401.
  await page.getByRole('button', { name: 'Combinatie Vwo & gymnasium opheffen' }).click();
  await lijst.getByRole('button', { name: 'Opslaan en nummeren' }).click();
  await expect(combi(page, 'schoolsoorten')).toContainText('Nog niets gecombineerd.');
  expect(await nummers(page)).toEqual([401, 401]);
  expect(errors).toEqual([]);
});

test('Combinatievakken: data that changes before the confirmation gives a new list', async ({
  page,
}) => {
  await seedVwoGymnasium(page);
  await adminPage(page, 'combinaties');
  await page.locator('#combi-sectie').selectOption('nat');
  await kiesVwoGymnasium(page);
  const lijst = page.locator('#toetsnummers');
  await expect(lijst.locator('tbody')).toContainText('G401');
  await withMock(page, (m) => {
    const path = '2025-2026/exams/nat-licht-gymnasium-2025-2026.json';
    const exam = JSON.parse(m.peek(path)!) as object;
    m.externalWrite(path, { ...exam, volgnummer: 407, _meta: { rev: 9 } });
  });
  await lijst.getByRole('button', { name: 'Opslaan en nummeren' }).click();
  await expect(lijst).toContainText('De gegevens zijn intussen gewijzigd');
  await expect(lijst.locator('tbody')).toContainText('G407');
  expect(await nummers(page)).toEqual([401, 407]);
  await lijst.getByRole('button', { name: 'Opslaan en nummeren' }).click();
  await expect(combi(page, 'schoolsoorten').locator('.combi-row')).toHaveCount(1);
  expect([...(await nummers(page))].sort()).toEqual([401, 402]);
});

test('Combinatievakken: the voorzitter accepts, and finishes an interrupted change', async ({
  page,
}) => {
  await seedVwoGymnasium(page, true);
  await page.goto('/');
  await page.locator('.subject-card[data-subject="nat"]').click();
  await page.locator(`.badge-voorzitter[data-voorzitter-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, 'combinaties');
  await expect(page.locator('#combi-sectie')).toHaveCount(0);
  await page.locator('#combi-afgeleid').getByRole('button', { name: 'Accepteren' }).click();
  await expect(page.locator('#combi-afgeleid')).toHaveCount(0);
  expect((await school(page)).secties.nat!.combinatiesBevestigd).toBe(true);

  // The combination was saved, the numbers were not: both are 401 now.
  await page.locator('#combi-dubbel').getByRole('button', { name: 'Nummers herstellen' }).click();
  await page.locator('#toetsnummers').getByRole('button', { name: 'Herstellen' }).click();
  await expect(page.locator('#combi-dubbel')).toHaveCount(0);
  expect([...(await nummers(page))].sort()).toEqual([401, 402]);

  // A docent has no such page.
  await logout(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  await expect(page.locator('.settings-menu__item')).toHaveText([
    'Eindtermen',
    'Doorlopende leerlijn',
  ]);
});

test('Combinatievakken: the picker says why vakken cannot be combined', async ({ page }) => {
  await adminPage(page, 'combinaties');
  await page.locator('#combi-sectie').selectOption('wi');
  const kaart = combi(page, 'vakken');
  await kaart.getByRole('button', { name: '+ Combinatie' }).click();
  await kaart.getByRole('button', { name: 'Wiskunde B', exact: true }).click();
  await expect(kaart.getByRole('button', { name: 'Wiskunde D', exact: true })).toBeDisabled();
  await expect(kaart).toContainText('Wiskunde D: kan niet met Wiskunde B');
  await expect(kaart).toContainText('Wiskunde onderbouw: andere jaarlagen dan Wiskunde B');
  await kaart.getByRole('button', { name: 'Annuleren' }).click();
  await kaart.getByRole('button', { name: '+ Combinatie' }).click();
  await kaart.getByRole('button', { name: 'Wiskunde A', exact: true }).click();
  await kaart.getByRole('button', { name: 'Wiskunde C', exact: true }).click();
  await kaart.getByRole('button', { name: 'Combineren' }).click();
  // No toets has these vakken: saved without a list.
  await expect(kaart.locator('.combi-row')).toContainText('wiskunde A & wiskunde C');
  await expect(page.locator('#toetsnummers')).toHaveCount(0);
  expect((await school(page)).secties.wi!.combinaties).toEqual({
    schoolsoorten: [],
    vakken: [['1024', '1026']],
  });
});

/** Two groups of wiskunde without a vak: 4awi with a student, 4bwi empty. */
async function seedZonderVak(page: Page): Promise<void> {
  await firstLoad(page);
  const students = (
    await readMockJson<{ student_ids: string[] }>(page, `${YEAR}/groups/3a-nat-${YEAR}.json`)
  ).student_ids;
  const files: Record<string, unknown> = {};
  for (const [id, student_ids] of [
    ['4awi', [students[0]!]],
    ['4bwi', []],
  ] as const)
    files[`${YEAR}/groups/${id}.json`] = {
      id,
      name: id,
      subject: 'wi',
      jaarlaag: '4',
      schoolsoort: ['Vwo'],
      student_ids,
      docenten: [],
      _meta: { rev: 1 },
    };
  await seedFiles(page, files);
}
const vakVan = async (page: Page, id: string) =>
  (await readMockJson<{ vak?: string }>(page, `${YEAR}/groups/${id}.json`)).vak;

for (const year of ['2025-2026', '2024-2025'])
  test(`Combinatievakken: wiskunde A and C with only a toets of A in ${year} (review M3.3 M1)`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(2026, 0, 14, 11, 0));
    await firstLoad(page);
    const exam = await readMockJson<Record<string, unknown>>(page, EXAM);
    const path = `${year}/exams/wi-a.json`;
    await seedFiles(page, {
      [path]: {
        ...exam,
        id: 'wi-a',
        title: 'Kansen',
        subject: 'wi',
        jaarlaag: '4',
        schoolsoort: ['Vwo'],
        vakken: ['1024'],
        groepen: undefined, // There is no group yet.
        volgnummer: 401,
        _meta: { rev: 1 },
      },
    });
    await adminPage(page, 'combinaties');
    await page.locator('#combi-sectie').selectOption('wi');
    const kaart = combi(page, 'vakken');
    await kaart.getByRole('button', { name: '+ Combinatie' }).click();
    await kaart.getByRole('button', { name: 'Wiskunde A', exact: true }).click();
    await kaart.getByRole('button', { name: 'Wiskunde C', exact: true }).click();
    await kaart.getByRole('button', { name: 'Combineren' }).click();
    await expect(kaart.locator('.combi-row')).toHaveCount(1);
    await expect(page.locator('#toetsnummers')).toHaveCount(0);
    expect((await school(page)).secties.wi!.combinaties).toMatchObject({
      vakken: [['1024', '1026']],
    });
    await kaart.getByRole('button', { name: /opheffen/ }).click();
    await expect(kaart.locator('.combi-row')).toHaveCount(0);
    expect((await readMockJson<{ volgnummer: number }>(page, path)).volgnummer).toBe(401);
  });

test('Instellingen: an unreadable file elsewhere closes no page (review M3.3 M2)', async ({
  page,
}) => {
  await login(page, 'nat', 'admin');
  await withMock(page, (m) => m.fail('schoolUsage'));
  await openSettings(page, 'vakken');
  await expect(page.locator('#vakken-onbekend')).toBeVisible();
  await expect(vakRow(page, '1023')).toContainText('onbekend');
  await expect(await vakMenu(page, '1023', 'Verwijderen')).toBeDisabled();
  await page.keyboard.press('Escape');

  await settingsItem(page, 'secties');
  await expect(page.locator('#secties-onbekend')).toBeVisible();
  const gast = page.locator('[data-gast-vak="nat"]');
  const was = await gast.getAttribute('aria-checked');
  await gast.click();
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  expect((await school(page)).secties.nat!.gast).toBe(was !== 'true');

  await withMock(page, (m) => m.fail('renumberPlan'));
  await settingsItem(page, 'combinaties');
  await expect(page.locator('#nummers-onbekend')).toBeVisible();
  await expect(combi(page, 'schoolsoorten')).toBeVisible();
});

test('Groepen: a group without a vak gets one from the bar (M3 decisions 63, 93)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedZonderVak(page);
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  const bar = page.locator('#groepen-zonder-vak');
  await expect(bar).toContainText('Van 2 groepen is het vak onbekend.');

  // With students: only the vak can be chosen, once.
  await bar.getByRole('button', { name: '4awi' }).click();
  const dlg = page.getByRole('dialog', { name: 'Groep bewerken' });
  await expect(dlg.locator('#f-g-sectie')).toBeDisabled();
  await expect(dlg.locator('#f-gname')).toBeDisabled();
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.toast').last()).toHaveText('Selecteer een vak.');
  // Taught in klas 4: not the onderbouw.
  await expect(dlg.locator('.vak-g-btn')).toHaveText([
    'Wiskunde A',
    'Wiskunde B',
    'Wiskunde C',
    'Wiskunde D',
  ]);
  await dlg.getByRole('button', { name: 'Wiskunde B' }).click();
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  const vraag = page.getByRole('alertdialog');
  await expect(vraag).toContainText('4awi krijgt het vak Wiskunde B');
  await vraag.getByRole('button', { name: 'Doorgaan' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(bar).toContainText('Van 1 groep is het vak onbekend.');
  expect(await vakVan(page, '4awi')).toBe('1025');

  // Without students everything can change; the vak follows the name until one is clicked.
  await bar.getByRole('button', { name: '4bwi' }).click();
  await dlg.locator('#f-gname').fill('4 wisc');
  await expect(dlg.locator('.vak-g-btn.selected')).toHaveText('Wiskunde C');
  await dlg.getByRole('button', { name: 'Wiskunde A' }).click();
  await dlg.locator('#f-gname').fill('4 wisc 1');
  await expect(dlg.locator('.vak-g-btn.selected')).toHaveText('Wiskunde A');
  await dlg.locator('#f-g-sectie').selectOption('bio');
  await expect(dlg.locator('.vak-g-btn.selected')).toHaveText('Biologie');
  await dlg.getByRole('button', { name: 'Opslaan' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(bar).toBeHidden();
  expect(await vakVan(page, '4bwi')).toBe('1018');
  expect(errors).toEqual([]);
});

test('Groepen: a docent does not see the bar', async ({ page }) => {
  await seedZonderVak(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  await expect(page.locator('[data-group-card]').first()).toBeVisible();
  await expect(page.locator('#groepen-zonder-vak')).toBeHidden();
});

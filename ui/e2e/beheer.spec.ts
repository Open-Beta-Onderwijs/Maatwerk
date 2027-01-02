// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 28: the Beheer screens (design spec 4.9, board 12): Gebruikers,
// School, Gegevenscontrole (findings as cards), Instellingen (units, the
// snapshots there are), the CSV example (F-02). Step 45: Instellingen is a settings menu.
// Every page load starts a fresh MockApi.

import { expect, test, type Page } from '@playwright/test';
import {
  TEACHER,
  YEAR,
  chooseVak,
  enterPin,
  login,
  logout,
  openSettings,
  readMockJson,
  seedFiles,
  settingsItem,
  withMock,
  withRoles,
  rolesOf,
} from './helpers';

async function admin(page: Page, tab: string) {
  await login(page, 'nat', 'admin');
  await page.locator(`.nav-btn[data-screen="${tab}"]`).click();
}

/** The admin's Instellingen, item `item` (step 45). */
async function adminSettings(page: Page, item: string) {
  await login(page, 'nat', 'admin');
  await openSettings(page, item);
}

test('Gebruikers: 52 px avatars, the amber pill and the action order', async ({ page }) => {
  await admin(page, 'gebruikers');
  const card = page.locator('.gebruiker-card', { has: page.locator(`[data-id="${TEACHER}"]`) });
  await expect(card.locator('.avatar')).toHaveClass(/avatar--52/);
  await expect(card.locator('.pill--amber')).toHaveText('Nog geen pincode');
  const actions = await card
    .locator('.card-actions button')
    .evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.action));
  expect(actions).toEqual(['edit-user', 'toggle-user']); // no PIN yet: no "Pincode resetten"
  // The sectie roles moved to Instellingen › Secties (step 45, decision 114).
  await expect(page.locator('#voorzitter-list')).toHaveCount(0);
  await openSettings(page, 'secties');
  await expect(page.locator('#voorzitter-list .sectie-card')).toHaveCount(4);
  await expect(page.locator('#voorzitter-list .sectie-card').first()).toContainText('Biologie');
});

test('Instellingen: the admin menu, grouped, one page at a time, remembered (step 53b)', async ({
  page,
}) => {
  await login(page, 'nat', 'admin');
  // School and Gegevenscontrole are menu items now, not tabs.
  await expect(page.locator('.nav-btn[data-screen="school"]')).toHaveCount(0);
  await expect(page.locator('.nav-btn[data-screen="gegevens"]')).toHaveCount(0);
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  const nav = page.getByRole('navigation', { name: 'Instellingen' });
  await expect(nav.locator('.settings-menu__group')).toHaveText([
    'School',
    'Gegevens',
    'Programma',
  ]);
  await expect(nav.locator('.settings-menu__item')).toHaveText([
    'School',
    'Vakken',
    'Secties',
    'Combinatievakken / -groepen',
    'Eindtermen', // step M5.5
    'Doorlopende leerlijn',
    'Cijfergemiddelden',
    'Taxonomieën',
    'Snapshots',
    'Onderhoud',
    'Editor en AI',
  ]);
  await expect(nav.locator('[aria-current="page"]')).toHaveText('School');
  await expect(page.locator('.settings-menu__pane:visible')).toHaveCount(1);
  // Wide: the list on the left, the pane right of it at the same height, no select.
  await expect(page.locator('.settings-menu__picker')).toBeHidden();
  const navBox = (await nav.boundingBox())!;
  const paneBox = (await page.locator('.settings-menu__pane:visible').boundingBox())!;
  expect(paneBox.x).toBeGreaterThanOrEqual(navBox.x + navBox.width);
  expect(Math.abs(paneBox.y - navBox.y)).toBeLessThan(40);
  // Every page: a title and its grey line; no Opslaan until something changes (decision 171).
  await expect(page.locator('.settings-menu__pane:visible .settings-menu__intro')).toContainText(
    'Naam, schoolsoorten, periodes, logo en watermerk',
  );
  await expect(page.locator('#settings-save')).toBeHidden();
  await nav.locator('[aria-current="page"]').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Cijfergemiddelden');
  await page.keyboard.press('End');
  await expect(page.locator('.settings-menu__pane[data-item="programma"]')).toBeVisible();
  // Another tab and back: the same item.
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  await page.locator('.nav-btn[data-screen="instellingen"]').click();
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Editor en AI');
  // A narrow window: the list becomes a select above the pane.
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(nav).toBeHidden();
  const picker = page.locator('.settings-menu__picker');
  await expect(picker.locator('.csel-label')).toHaveText('Programma › Editor en AI');
  await picker.locator('.csel-trigger').click();
  await picker.locator('.csel-option[data-value="secties"]').click();
  await expect(page.locator('.settings-menu__pane[data-item="secties"]')).toBeVisible();
});

test('School: logo and watermark with their buttons', async ({ page }) => {
  await adminSettings(page, 'school');
  await expect(page.getByRole('button', { name: 'Logo wijzigen…' })).toBeVisible();
  const pane = page.locator('.settings-menu__pane[data-item="school"]');
  await expect(pane).toContainText(
    'Alleen hier te zien, niet op de rapporten. PNG, JPG, GIF, SVG of WebP.',
  );
  await expect(page.getByRole('button', { name: 'Watermerk wijzigen…' })).toBeVisible();
  await expect(pane).toContainText(
    'Rechtsonder in de app, op de rapporten en op een afgedrukte rubric',
  );
});

test('Instellingen save bar: a change shows it and the dot; Annuleren drops it; leaving asks (decision 171)', async ({
  page,
}) => {
  await adminSettings(page, 'school');
  const bar = page.locator('.settings-savebar');
  const item = page.locator('.settings-menu__item[data-item="school"]');
  await expect(bar).toBeHidden();
  await page.locator('#school-naam').fill('Andere School');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Je hebt niet-opgeslagen wijzigingen op School');
  await expect(item).toHaveClass(/is-dirty/);
  // Annuleren: the saved name again, no bar.
  await bar.getByRole('button', { name: 'Annuleren' }).click();
  await expect(bar).toBeHidden();
  await expect(page.locator('#school-naam')).not.toHaveValue('Andere School');
  // A schoolsoort toggle is an edit too; another page asks first.
  await page.locator('.school-ss-btn[data-ss="Gymnasium"]').click();
  await expect(bar).toBeVisible();
  await page.locator('.settings-menu__item[data-item="secties"]').click();
  const ask = page.getByRole('alertdialog', { name: 'Wijzigingen opslaan?' });
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.settings-menu__pane[data-item="school"]')).toBeVisible();
  // Another tab: Opslaan saves and goes.
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  await page
    .getByRole('alertdialog', { name: 'Wijzigingen opslaan?' })
    .getByRole('button', { name: 'Opslaan', exact: true })
    .click();
  await expect(page.locator('#screen-gebruikers')).toBeVisible();
  const school = await readMockJson<{ schoolsoort: string[] }>(page, 'school.json');
  expect(school.schoolsoort).toContain('Gymnasium');
});

test('Gegevenscontrole: a clean check is a green card; findings are cards with actions', async ({
  page,
}) => {
  await adminSettings(page, 'onderhoud');
  await expect(page.locator('.gegevens-clean')).toContainText('Geen fouten of waarschuwingen');
  await expect(page.locator('.gegevens-clean')).toContainText(
    /bestanden gecontroleerd · vandaag om \d\d:\d\d/,
  );

  await withMock(page, (m) => {
    m.dataCheck = {
      filesChecked: 238,
      issues: [
        {
          severity: 'warning',
          kind: 'reference',
          path: '2025-2026/exams/x.json',
          message: 'Verwijst naar iets dat niet bestaat.',
        },
        {
          severity: 'error',
          kind: 'corrupt',
          path: '2025-2026/scores/nat/106052.json',
          message: 'De JSON is afgebroken.',
        },
      ],
    };
  });
  await page.getByRole('button', { name: 'Opnieuw controleren' }).click();
  const cards = page.locator('.gegevens-card');
  await expect(cards).toHaveCount(2);
  // Errors first, with a FOUT pill, the message and the path.
  await expect(cards.first().locator('.pill')).toHaveText('FOUT');
  await expect(cards.first()).toContainText('Onleesbaar: De JSON is afgebroken.');
  await expect(cards.first().locator('.gegevens-path')).toHaveText(
    '2025-2026/scores/nat/106052.json',
  );
  await expect(cards.nth(1).locator('.pill')).toHaveText('WAARSCHUWING');
  await expect(page.locator('.gegevens-summary .pill')).toHaveText(['1 fout', '1 waarschuwing']);
  await cards.first().getByRole('button', { name: 'Map openen' }).click();
  const opened = await withMock(page, (m) =>
    m.calls.filter((c) => c[0] === 'openDataFolder').map((c) => c[1]),
  );
  expect(opened).toEqual(['2025-2026/scores/nat']);
});

test('Gegevenscontrole: an afgeschermd file that does not open can only be restored (step 41b)', async ({
  page,
}) => {
  await adminSettings(page, 'onderhoud');
  await withMock(page, (m) => {
    m.dataCheck = {
      filesChecked: 12,
      issues: [
        {
          severity: 'error',
          kind: 'tampered',
          path: 'gebruikers/gebr-2.json',
          message: 'Het afgeschermde bestand opent niet.',
        },
      ],
    };
  });
  await page.getByRole('button', { name: 'Opnieuw controleren' }).click();
  const card = page.locator('.gegevens-card');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.pill')).toHaveText('FOUT');
  await expect(card).toContainText(
    'Gewijzigd buiten Maatwerk: Het afgeschermde bestand opent niet.',
  );
  await expect(card.getByRole('button', { name: 'Herstellen uit snapshot' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Accepteren' })).toHaveCount(0);
});

test('Gebruikers: an inactive teacher with a PIN keeps Pincode resetten (review M2.1 n2)', async ({
  page,
}) => {
  await page.goto('/');
  const path = `gebruikers/${TEACHER}.json`;
  const teacher = await readMockJson<Record<string, unknown>>(page, path);
  await seedFiles(page, { [path]: { ...teacher, pinHash: 'mock$12345', actief: false } });
  // Nat has no active teacher now: the admin logs in through another vak.
  await login(page, 'bio', 'admin');
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  const card = page.locator('.gebruiker-card', { has: page.locator(`[data-id="${TEACHER}"]`) });
  await expect(card.locator('[data-action="toggle-user"]')).toHaveAttribute(
    'title',
    'Gebruiker activeren',
  );
  await expect(card.locator('[data-action="reset-pin"]')).toHaveText('Pincode resetten');
});

test('Gebruikers: a failed (de)activation leaves the user as they were (review 7a n6)', async ({
  page,
}) => {
  await admin(page, 'gebruikers');
  const toggle = page.locator(`[data-action="toggle-user"][data-id="${TEACHER}"]`);
  await expect(toggle).toHaveAttribute('title', 'Gebruiker deactiveren');
  await withMock(page, (m, id) => m.fail('writeJson', `gebruikers/${id}`), TEACHER);
  await toggle.click();
  await expect(page.locator('.toast').last()).toContainText('Opslaan mislukt');
  await expect(toggle).toHaveAttribute('title', 'Gebruiker deactiveren');
  const saved = await withMock(
    page,
    (m, id) => JSON.parse(m.peek(`gebruikers/${id}.json`) ?? 'null'),
    TEACHER,
  );
  expect(saved.actief).toBe(true);
});

test('Instellingen: fields with units, the snapshots with their kind', async ({ page }) => {
  await page.goto('/');
  await withMock(page, (m) => {
    m.snapshots = [
      { name: '2026-11-04 1118.zip', files: {} },
      { name: '2026-10-28 0905.zip', files: {} },
    ];
  });
  // Not login(): it reloads the page, which starts a fresh MockApi.
  await chooseVak(page, 'nat');
  await page.locator('.user-badge[data-user-id="admin"]').click();
  await enterPin(page);
  await openSettings(page, 'snapshots');
  await expect(page.locator('.settings-menu__pane:visible .unit-input__unit')).toHaveText([
    'uur',
    'dagen',
    'weken',
    'maanden',
  ]);
  await expect(page.locator('.snapshot-list tbody tr')).toHaveText([
    /04-11-2026 11:18\s*dagelijks/,
    /28-10-2026 09:05\s*dagelijks/,
  ]);
  await page.getByRole('button', { name: 'Map openen' }).click();
  const opened = await withMock(page, (m) =>
    m.calls.filter((c) => c[0] === 'openDataFolder').map((c) => c[1]),
  );
  expect(opened).toEqual(['snapshots']);
  await settingsItem(page, 'programma');
  await expect(page.locator('.settings-menu__pane:visible .unit-input__unit')).toHaveText([
    'seconden',
  ]);
});

// M3 decision 87: the notices are on the done screen, and later in the list of the numbers.
test('The migration: many notices scroll in their box, and the admin finds them later', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const meldingen = Array.from(
    { length: 45 },
    (_, i) =>
      `2025-2026: toets "Toets ${i + 1}" (oud nummer H4${i + 10}) past bij geen enkele groep.`,
  );
  await page.addInitScript((list) => {
    (window as unknown as { __maatwerkMockMigration: unknown }).__maatwerkMockMigration = {
      state: 'klaar',
      report: {
        backup: 'voor-1.3 2026-12-22 0815.zip',
        groepen: 12,
        toetsen: 45,
        observaties: 3,
        opdrachten: 4,
        nummers: [
          { year: '2025-2026', heading: 'Havo 4', title: 'Golven', before: 'H407', after: 'H401' },
        ],
        meldingen: list,
      },
    };
  }, meldingen);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: '45 meldingen om na te kijken', level: 2 }),
  ).toBeVisible();
  const box = page.getByRole('region', { name: 'Meldingen', exact: true });
  await expect(box.getByRole('listitem')).toHaveCount(45);
  const size = await box.evaluate((e) => ({
    height: e.clientHeight,
    content: e.scrollHeight,
    overflowX: e.scrollWidth - e.clientWidth,
  }));
  expect(size.height).toBeLessThanOrEqual(260);
  expect(size.content).toBeGreaterThan(size.height);
  expect(size.overflowX).toBe(0);
  await page.getByRole('button', { name: 'Verder naar inloggen' }).click();

  await page.setViewportSize({ width: 1280, height: 800 });
  await chooseVak(page, 'nat');
  await page.locator('.user-badge[data-user-id="admin"]').click();
  await enterPin(page);
  await openSettings(page, 'snapshots');
  await page.getByText('Lijst met oude en nieuwe toetsnummers').click();
  await expect(page.locator('.inst-migratie tbody tr')).toHaveText([/Golven\s*H407\s*H401/]);
  await expect(page.locator('.inst-migratie li')).toHaveCount(45);
});

test('Instellingen: printed copies per school year, Opruimen after a confirm (step 41)', async ({
  page,
}) => {
  await page.goto('/');
  await withMock(page, (m) => {
    m.seedPrintedCopy('rapporten/2023-2024/a.pdf', 1024);
    m.seedPrintedCopy('rapporten/2024-2025/b.pdf', 2048);
    m.seedPrintedCopy('rapporten/2024-2025/c.pdf', 2048);
    m.seedPrintedCopy('rapporten/2025-2026/d.pdf', 3 * 1024 * 1024);
  });
  await chooseVak(page, 'nat');
  await page.locator('.user-badge[data-user-id="admin"]').click();
  await enterPin(page);
  await openSettings(page, 'onderhoud');
  const card = page.locator('#inst-rapporten');
  await expect(card.locator('#inst-rapporten-total')).toHaveText('In totaal 4 bestanden, 3 MB.');
  await expect(card.locator('li')).toHaveText([
    /2025-2026\s*1 bestand · 3 MB/,
    /2024-2025\s*2 bestanden · 4 kB/,
    /2023-2024\s*1 bestand · 1 kB/,
  ]);
  // The least is preselected: only 2023-2024 goes.
  await expect(card.locator('#inst-rapporten-before .csel-label')).toHaveText('2024-2025');
  await card.locator('#inst-rapporten-before .csel-trigger').click();
  await card.locator('#inst-rapporten-before .csel-option[data-value="2025-2026"]').click();
  await card.locator('#inst-rapporten-clean').click();
  const dialog = page.getByRole('alertdialog', { name: 'Rapporten opruimen' });
  await expect(dialog).toContainText('3 bestanden (5 kB) van vóór schooljaar 2025-2026');
  await dialog.getByRole('button', { name: 'Annuleren' }).click();
  expect(await withMock(page, (m) => m.hasFile('rapporten/2023-2024/a.pdf'))).toBe(true);
  await card.locator('#inst-rapporten-clean').click();
  await page
    .getByRole('alertdialog', { name: 'Rapporten opruimen' })
    .getByRole('button', { name: 'Verwijderen' })
    .click();
  await expect(page.locator('.toast').last()).toContainText('3 bestanden verwijderd (5 kB).');
  await expect(card.locator('li')).toHaveText([/2025-2026\s*1 bestand/]);
  await expect(card.locator('#inst-rapporten-clean')).toBeDisabled();
  const left = await withMock(page, (m) => [
    m.hasFile('rapporten/2024-2025/b.pdf'),
    m.hasFile('rapporten/2025-2026/d.pdf'),
  ]);
  expect(left).toEqual([false, true]);
});

test('Instellingen: the school AI switch is saved in instellingen.json (step 32c)', async ({
  page,
}) => {
  await adminSettings(page, 'programma');
  const sw = page.getByRole('switch', { name: 'Docenten mogen AI gebruiken' });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('Instellingen opgeslagen');
  const saved = await withMock(page, (m) => JSON.parse(m.peek('instellingen.json') ?? 'null'));
  expect(saved).toMatchObject({ ai: { enabled: false }, editor: { compileTimeoutSeconds: 30 } });
  await expect(page.getByRole('switch', { name: 'Docenten mogen AI gebruiken' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(page.locator('.settings-savebar')).toBeHidden();
});

test('Instellingen: Cijfergemiddelden per average, live examples, saved (step 38)', async ({
  page,
}) => {
  await adminSettings(page, 'gemiddelden');
  const r = page.getByRole('group', { name: 'Methode Jaargemiddelde (r)' });
  const rDec = page.getByRole('group', { name: 'Decimalen Jaargemiddelde (r)' });
  const examples = page.locator('.inst-gem__list').first();
  await expect(r.getByRole('button', { name: 'Afronden' })).toHaveAttribute('aria-pressed', 'true');
  await expect(examples.locator('b')).toHaveText(['5,5', '5,5', '5,9', '6,7', '7,0']);
  // 2 decimals: 6,666... tells afronden from afkappen (step 39).
  await rDec.getByRole('button', { name: '2' }).click();
  await expect(examples.locator('b').nth(3)).toHaveText('6,67');
  await r.getByRole('button', { name: 'Afkappen' }).click();
  await expect(examples.locator('b').nth(3)).toHaveText('6,66');
  await rDec.getByRole('button', { name: '0' }).click();
  await expect(examples.locator('b')).toHaveText(['5', '5', '5', '6', '6']);
  // The SE column keeps its own format.
  await expect(page.locator('.inst-gem__list').nth(1).locator('b')).toHaveText([
    '5,5',
    '5,5',
    '5,9',
    '6,7',
    '7,0',
  ]);
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('Instellingen opgeslagen');
  const saved = await withMock(page, (m) => JSON.parse(m.peek('instellingen.json') ?? 'null'));
  expect(saved.gemiddelden).toEqual({
    r: { methode: 'afkappen', decimalen: 0 },
    se: { methode: 'afronden', decimalen: 1 },
  });
  await expect(
    page.getByRole('group', { name: 'Methode Jaargemiddelde (r)' }).getByRole('button', {
      name: 'Afkappen',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('F-02: the CSV import shows an example that can be saved', async ({ page }) => {
  await admin(page, 'leerlingen');
  await page.locator('#btn-import-students').click();
  // First the school year, then the import dialog.
  await page.locator('#f-year-ok').click();
  await expect(page.locator('.csv-example__text')).toContainText('Leerlingnummer;Voornaam');
  await page.getByRole('button', { name: 'Voorbeeld opslaan…' }).click();
  const saved = await withMock(page, (m) => m.calls.find((c) => c[0] === 'saveTextAs'));
  expect(saved?.[1]).toBe('Voorbeeld leerlingen.csv');
  expect(String(saved?.[2])).toContain('100001;Anna;de;Vries');
});

test('44c: a start-of-year Gebruikers import, deactivation and a new gebruiker’s first login (decisions 111-113)', async ({
  page,
}) => {
  await admin(page, 'gebruikers');
  await page
    .getByRole('button', { name: 'Gebruikers importeren, heractiveren en deactiveren' })
    .click();
  await expect(page.getByRole('table', { name: 'Voorbeeld als tabel' })).toContainText('Afkorting');
  // DVN: new achternaam; DDS: inactive, comes back; NC: new; DLE (bio): not in the file.
  const csv = [
    'Voornaam;Tussenvoegsel;Achternaam;Afkorting;Schoolsoort;Vakken',
    'Docent;van;Natuurkunde;dvn;Havo, Vwo;nat, schk',
    'Docent;de;Som;DDS;Vwo;wiskunde',
    'Nieuwe;;Collega;NC;Havo;bio',
    'Fout;;Vak;FV;Havo;Engels',
  ].join('\r\n');
  await page.locator('#f-csv-users').setInputFiles({
    name: 'gebruikers.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf-8'),
  });
  await expect(page.getByTestId('csv-users-new')).toHaveText('Nieuw (1)');
  await expect(page.getByTestId('csv-users-updated')).toHaveText('Bijgewerkt (1)');
  await expect(page.getByTestId('csv-users-reactivated')).toHaveText('Heractiveerd (1)');
  await expect(page.getByTestId('csv-users-missing')).toHaveText('Niet opnieuw geïmporteerd (1)');
  await expect(page.getByTestId('csv-users-skipped')).toHaveText('Overgeslagen (1)');
  const preview = page.locator('#csv-users-preview');
  await expect(preview).toContainText('Natuur → Natuurkunde');
  await expect(preview).toContainText('Docent Leven (DLE)');
  await expect(preview).toContainText('Onbekend vak "Engels"');
  const deactivate = page.getByLabel('Niet opnieuw geïmporteerde gebruikers deactiveren');
  await expect(deactivate).not.toBeChecked();
  await deactivate.check();
  await page.locator('#f-csv-users-import').click();
  await expect(page.locator('.toast').last()).toContainText(
    '3 gebruikers opgeslagen, 1 gedeactiveerd',
  );

  // The tab: DLE deactivated, DDS active again, the new gebruiker without a PIN.
  const card = (name: string) => page.locator('.gebruiker-card', { hasText: name });
  await expect(card('Docent Leven').locator('[data-action="toggle-user"]')).toHaveAttribute(
    'title',
    'Gebruiker activeren',
  );
  await expect(card('Docent de Som').locator('[data-action="toggle-user"]')).toHaveAttribute(
    'title',
    'Gebruiker deactiveren',
  );
  await expect(card('Nieuwe Collega').locator('.pill--amber')).toHaveText('Nog geen pincode');
  const added = await withMock(page, async (m) => {
    const all = (await m.readAllJson('gebruikers')) as { id: string; afkorting?: string }[];
    return all.find((u) => u.afkorting === 'NC')!;
  });

  // The new gebruiker chooses a PIN at the first login (same app session, after logging out).
  await logout(page);
  await chooseVak(page, 'bio');
  await page.locator(`.user-badge[data-user-id="${added.id}"]`).click();
  await enterPin(page);
  await expect(page.locator('#topbar')).toBeVisible();
  await expect(page.locator('#user-badge-btn')).toContainText('NC');
});

test('44c review M1: a gebruikers file without all columns is refused, nobody to deactivate', async ({
  page,
}) => {
  await admin(page, 'gebruikers');
  await page.locator('#btn-import-users').click();
  const upload = (text: string) =>
    page.locator('#f-csv-users').setInputFiles({
      name: 'g.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(text, 'utf-8'),
    });
  await upload('VOORNAAM;ACHTERNAAM;AFKORTING\r\nDocent;Natuur;DVN\r\n');
  await expect(page.getByTestId('csv-users-columns')).toContainText(
    'mist de kolommen Tussenvoegsel, Schoolsoort, Vakken',
  );
  await expect(page.locator('#f-csv-users-import')).toBeDisabled();
  // All columns, but no row matches an existing gebruiker: no deactivation offered.
  await upload(
    'VOORNAAM;TUSSENVOEGSEL;ACHTERNAAM;AFKORTING;SCHOOLSOORT;VAKKEN\r\nNieuw;;Iemand;NI;Havo;nat\r\n',
  );
  await expect(page.getByTestId('csv-users-no-match')).toBeVisible();
  await expect(page.locator('#f-csv-users-deactivate')).toHaveCount(0);
});

test('44c: the group import shows what Vak and Docent matched (decisions 109-110)', async ({
  page,
}) => {
  await admin(page, 'groepen');
  await page.locator('#btn-import-groups').click();
  await page.locator('#f-year-ok').click();
  // DVN teaches nat; DLE teaches bio (amber); DDS is inactive and Xy unknown (red).
  await page.locator('#f-csv-groups').setInputFiles({
    name: 'groepen.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Naam;Schoolsoort;Vak;Leerjaar;Docent\r\n4x na;havo;na;4;"dvn, DLE, DDS, Xy"\r\n4y wb;Vwo;Wiskunde;4;\r\n',
    ),
  });
  const rows = page.locator('#csv-grp-preview tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('td').nth(2)).toHaveText('na → Natuurkunde');
  await expect(rows.nth(1).locator('td').nth(2)).toHaveText('Wiskunde → Wiskunde B');
  const docent = rows.nth(0).locator('td').nth(4);
  await expect(docent.locator('[data-docent-status="ok"]')).toHaveText('dvn → Docent van Natuur');
  await expect(docent.locator('[data-docent-status="other-vak"]')).toContainText(
    'DLE → Docent Leven (geen Natuurkunde)',
  );
  await expect(docent.locator('[data-docent-status="unknown"]')).toHaveText([
    'DDS (onbekend)',
    'Xy (onbekend)',
  ]);
  await expect(page.locator('#csv-grp-preview .csv-note--invalid')).toContainText(
    '2 docenten niet gevonden',
  );

  await page.locator('#f-csv-grp-import').click();
  await expect(page.locator('.toast').last()).toContainText('2 groepen geïmporteerd');
  const groups = await withMock(
    page,
    async (m, dir) => (await m.readAllJson(dir)) as { name: string; docenten?: string[] }[],
    `${YEAR}/groups`,
  );
  expect(groups.find((g) => g.name === '4x na')?.docenten).toEqual([TEACHER, 'gebr-1756713600002']);
});

test('44c: the student import normalises and previews, the strip is live (decisions 105-108)', async ({
  page,
}) => {
  await admin(page, 'leerlingen');
  await page.locator('#btn-import-students').click();
  await page.locator('#f-year-ok').click();
  // The example as a table first, then as text.
  const example = page.getByRole('table', { name: 'Voorbeeld als tabel' });
  await expect(example.locator('th').first()).toHaveText('Leerlingnummer');
  await expect(example.locator('tbody tr')).toHaveCount(3);

  const csv = [
    'Leerlingnummer;Voornaam;Tussenvoegsel;Achternaam;Geslacht;Stamklas;Jaarlaag;Schoolsoort',
    '990001;Anna;van der;"Berg; van der";Vrouw;3a;3;Havo',
    '990002;Bram;;Jansen;onbekend;3a;3;Havo',
  ].join('\r\n');
  await page.locator('#f-csv-students').setInputFiles({
    name: 'leerlingen.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf-8'),
  });
  const preview = page.locator('#csv-preview');
  await expect(preview.locator('tbody tr')).toHaveCount(2);
  await expect(preview.locator('tbody tr').first()).toContainText('3A');
  await expect(preview.locator('.csv-cell--invalid')).toHaveText('onbekend');
  await expect(page.getByTestId('csv-geslacht-invalid')).toContainText('1 onbekend Geslacht');
  await expect(preview.locator('.csv-cell--changed')).toHaveCount(0);

  await page.getByLabel('Tussenvoegsel uit Achternaam halen').check();
  await expect(preview.locator('.csv-cell--changed')).toHaveText('Berg');
  await expect(page.getByTestId('csv-stripped')).toContainText('1 achternaam aangepast');

  await page.locator('#f-csv-import').click();
  await expect(page.locator('.toast').last()).toContainText('2 leerlingen geïmporteerd');
  const { students } = await withMock(
    page,
    (m, rel) =>
      JSON.parse(m.peek(rel) ?? '{"students":[]}') as { students: Record<string, unknown>[] },
    `${YEAR}/students-${YEAR}.json`,
  );
  const imported = students.filter((s) => String(s['id']).startsWith('99000'));
  expect(imported.map((s) => [s['achternaam'], s['geslacht'], s['stamklas']])).toEqual([
    ['Berg', 'V', '3A'],
    ['Jansen', '', '3A'],
  ]);
});

test('Instellingen › Taxonomieën: the admin picks the vak in the pane (step 45)', async ({
  page,
}) => {
  await adminSettings(page, 'taxonomieen');
  const vak = page.locator('#taxonomie-vak');
  // The vakken of every sectie, by name of the sectie.
  await expect(vak.locator('.csel-label')).toHaveText('Biologie');
  const tabs = page.getByRole('group', { name: 'Jaarlaag' }).getByRole('button');
  await expect(tabs).toHaveText(['1', '2', '3', '4', '5', '6']);
  // A change asks first when there is unsaved text.
  await page.locator('textarea[data-uitleg="R"]').fill('Biologie-uitleg');
  await vak.locator('.csel-trigger').click();
  // A sectie with several vakken is named with each (M3 decision 69).
  await expect(vak.locator('.csel-option[data-value="1024"]')).toHaveText('Wiskunde · Wiskunde A');
  await expect(vak.locator('.csel-option[data-value="1028"]')).toHaveText('Scheikunde');
  await vak.locator('.csel-option[data-value="x-wisob"]').click();
  const ask = page.getByRole('alertdialog', { name: 'Wijzigingen opslaan?' });
  await ask.getByRole('button', { name: 'Niet opslaan' }).click();
  await expect(tabs).toHaveText(['1', '2', '3']);
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await page.locator('textarea[data-uitleg="R"]').fill('Wiskunde-uitleg');
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
  const saved = await withMock(page, (m) =>
    JSON.parse(m.peek('templates/rtti/x-wisob_1.json') ?? '{}'),
  );
  expect(saved.uitleg.R).toBe('Wiskunde-uitleg');
});

test('Taxonomieën: Standaardtekst invullen fills the empty fields, Standaardwaarden herstellen the sliders (decision 172)', async ({
  page,
}) => {
  await adminSettings(page, 'taxonomieen');
  const t1 = page.locator('textarea[data-uitleg="T1"]');
  await page.locator('textarea[data-uitleg="R"]').fill('Eigen tekst');
  await page.locator('[data-fill="uitleg"]').click();
  // Only the empty fields, without "Bijvoorbeeld: " (the texts of board 166).
  await expect(page.locator('textarea[data-uitleg="R"]')).toHaveValue('Eigen tekst');
  await expect(t1).toHaveValue(/^Vragen die erg lijken op de huiswerkopgaven/);
  await page.locator('[data-fill="leeradvies"]').click();
  await expect(page.locator('textarea[data-adv="R-laag"]')).toHaveValue(/^Je hebt veel punten/);
  await page.locator('[data-slider="R-low"]').fill('20');
  await page.locator('[data-grens-reset]').click();
  await expect(page.locator('[data-slider="R-low"]')).toHaveValue('40');
  await expect(page.locator('[data-slider-labels="R"]')).toHaveText('40% · 70%');
  // Nothing saved until Opslaan.
  expect(await withMock(page, (m) => m.peek('templates/rtti/1018_1.json'))).toBeFalsy();
  await page.locator('#settings-save').click();
  const saved = await withMock(page, (m) =>
    JSON.parse(m.peek('templates/rtti/1018_1.json') ?? '{}'),
  );
  expect(saved.uitleg.T1).toMatch(/^Vragen die erg lijken/);
  expect(saved.grenswaarden.R).toEqual({ laag_midden: 40, midden_hoog: 70 });
});

// Review 44 m4: two decisions of step 44b without a test.
test('Leerling toevoegen refuses an existing leerlingnummer; the file stays', async ({ page }) => {
  await admin(page, 'leerlingen');
  const before = await readMockJson<{ students: { id: string }[] }>(
    page,
    `${YEAR}/students-${YEAR}.json`,
  );
  const taken = before.students[0]!;
  await page.locator('#btn-add-student').click();
  await page.locator('#f-sid').fill(String(taken.id));
  await page.locator('#f-sachter').fill('Dubbel');
  await page.locator('#f-s-save').click();
  await expect(page.locator('.toast').last()).toContainText(
    `Leerlingnummer ${taken.id} bestaat al`,
  );
  expect(await readMockJson(page, `${YEAR}/students-${YEAR}.json`)).toEqual(before);
});

test('School: Opslaan saves the name once, without a conflict', async ({ page }) => {
  await adminSettings(page, 'school');
  await page.locator('#school-naam').fill('Testschool Twee');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await expect(page.locator('.toast', { hasText: /collega|mislukt|gewijzigd/ })).toHaveCount(0);
  expect((await readMockJson<{ naam: string }>(page, 'school.json')).naam).toBe('Testschool Twee');
  // A second save over the new version is no conflict either.
  await page.locator('#school-motto').fill('Nieuw motto');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await expect(page.locator('.toast', { hasText: /gewijzigd|mislukt/ })).toHaveCount(0);
});

test('Instellingen: a wrong number is not saved, and its field has the focus', async ({ page }) => {
  await adminSettings(page, 'programma');
  const field = page.locator('#inst-compileTimeoutSeconds');
  await field.fill('0');
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('Tijdslimiet compileren');
  await expect(field).toBeFocused();
  await page.keyboard.type('5');
  await expect(field).toHaveValue(/5/);
});

// Review 53b M1, M3: a page saves only its own fields over the newest file.
test('Instellingen: two pages of one file save one after the other; another PC keeps its change', async ({
  page,
}) => {
  await adminSettings(page, 'gemiddelden');
  // Both instellingen.json pages built before the first save.
  await settingsItem(page, 'programma');
  await page.getByRole('switch', { name: 'Docenten mogen AI gebruiken' }).click();
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await page.locator('.settings-menu__item[data-item="gemiddelden"]').click();
  await page
    .getByRole('group', { name: 'Methode Jaargemiddelde (r)' })
    .getByRole('button', { name: 'Afkappen' })
    .click();
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  const inst = await readMockJson<{ ai: { enabled: boolean }; gemiddelden: { r: unknown } }>(
    page,
    'instellingen.json',
  );
  expect(inst.ai.enabled).toBe(false);
  expect(inst.gemiddelden.r).toEqual({ methode: 'afkappen', decimalen: 1 });

  // school.json: Secties, then School, both built first; meanwhile another PC sets the
  // voorzitter of Biologie.
  await settingsItem(page, 'secties');
  await settingsItem(page, 'school');
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  await withMock(
    page,
    (m, s) => m.externalWriteText('school.json', JSON.stringify(s)),
    withRoles(school, { bio: { voorzitter: TEACHER } }),
  );
  await settingsItem(page, 'secties');
  await page.locator('#vz-nat').selectOption(TEACHER);
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  await settingsItem(page, 'school');
  await page.locator('#school-motto').fill('Samen verder');
  await page.locator('#settings-save').click();
  await expect(page.locator('.settings-savebar')).toBeHidden();
  const saved = await readMockJson<{ motto: string; secties: unknown }>(page, 'school.json');
  expect(saved.motto).toBe('Samen verder');
  expect(rolesOf(saved)).toEqual({ bio: { voorzitter: TEACHER }, nat: { voorzitter: TEACHER } });

  // The same role changed on both sides while the page is open: a conflict, nothing written.
  await settingsItem(page, 'secties');
  await withMock(
    page,
    (m, s) => m.externalWriteText('school.json', JSON.stringify(s)),
    withRoles(saved, { bio: { voorzitter: TEACHER } }),
  );
  await page.locator('#vz-nat').selectOption('');
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toContainText('intussen door iemand anders');
  await expect(page.locator('.settings-savebar')).toBeVisible();
});

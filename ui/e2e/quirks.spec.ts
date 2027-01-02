// SPDX-License-Identifier: AGPL-3.0-or-later

// UI quirks the port fixes (ADR-0002 section 10; docs/archive/phase-2/reference/quirks.md).
// Each test failed on the imported reference code before its fix.
// Every page load starts a fresh MockApi, so tests do not share data.

import { expect, test, type Page } from '@playwright/test';
import {
  cardMenu,
  chooseVak,
  enterPin,
  examMenuItem,
  filterAll,
  flushTasks,
  login,
  logout,
  openOpdrachtEditor,
  openSettings,
  readMockJson,
  seedFiles,
  TEACHER,
  toetsTab,
  withMock,
  YEAR,
} from './helpers';

const NASTY = `<b>x</b> & "y" a &lt; b </textarea>`;

async function openScoreGrid(page: Page) {
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  // A summary card (exam with resits) has "Scores invoeren" disabled.
  await page.locator('[data-action="exam-menu"]:not([data-kind="summary"])').first().click();
  await page.getByRole('menuitem', { name: 'Scores invoeren' }).click();
  await expect(page.locator('.score-grid-table td').first()).toBeVisible();
}

async function openFirstOpdrachtInEditor(page: Page) {
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  return frame;
}

test('U7: the login screen shows teacher names as text', async ({ page }) => {
  await page.goto('/');
  const file = `gebruikers/${TEACHER}.json`; // one file per user (C16)
  const user = await readMockJson<Record<string, unknown>>(page, file);
  await seedFiles(page, { [file]: { ...user, voornaam: NASTY, afkorting: '<i>', foto: null } });
  await page.goto('/');
  await chooseVak(page, 'nat');
  const badge = page.locator(`.user-badge[data-user-id="${TEACHER}"]`);
  await expect(badge.locator('.badge-name')).toHaveText(NASTY);
  // The avatar shows the afkorting, the caption the title (user 2026-12-07).
  await expect(badge.locator('.badge-caption')).toHaveText('Docent');
  await expect(badge.locator('.avatar-initials')).toHaveText('<I>');
  await expect(badge.locator('b, i')).toHaveCount(0);
});

test('U6: the RTTI uitleg keeps teacher text as typed', async ({ page }) => {
  const file = 'templates/rtti/1023_3.json'; // C11
  await page.goto('/');
  const template = await readMockJson<{ uitleg: Record<string, string> }>(page, file);
  await seedFiles(page, { [file]: { ...template, uitleg: { ...template.uitleg, R: NASTY } } });
  await login(page, 'nat', 'admin');
  await openSettings(page, 'taxonomieen');
  await page.locator('#taxonomie-vak .csel-trigger').click();
  await page.locator('#taxonomie-vak .csel-option[data-value="1023"]').click();
  await page.getByRole('group', { name: 'Jaarlaag' }).getByRole('button', { name: '3' }).click();
  await expect(page.locator('textarea[data-uitleg="R"]')).toHaveValue(NASTY);
});

test('4a m4: an unreadable RTTI template is replaced only after asking', async ({ page }) => {
  const file = 'templates/rtti/1023_3.json';
  await login(page, 'nat', 'admin');
  await withMock(page, (m, f) => m.externalWriteText(f, '{ "uitleg": '), file);
  await openSettings(page, 'taxonomieen');
  await page.locator('#taxonomie-vak .csel-trigger').click();
  await page.locator('#taxonomie-vak .csel-option[data-value="1023"]').click();
  await page.getByRole('group', { name: 'Jaarlaag' }).getByRole('button', { name: '3' }).click();
  await page.locator('textarea[data-uitleg="R"]').fill('Nieuwe uitleg');
  await page.locator('#settings-save').click();
  const ask = page.getByRole('alertdialog', { name: 'Onleesbaar bestand' });
  await expect(ask).toContainText('RTTI klas 3');
  // "No" keeps the typed text and the save bar, and says what was not saved (review M6.5 m1).
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.toast').last()).toContainText('Niet opgeslagen: RTTI klas 3.');
  await expect(page.locator('#settings-save')).toBeVisible();
  await expect(page.locator('textarea[data-uitleg="R"]')).toHaveValue('Nieuwe uitleg');
  await page.locator('#settings-save').click();
  await ask.getByRole('button', { name: 'Overschrijven' }).click();
  await expect(page.locator('.toast').last()).toContainText('opgeslagen');
  const saved = await readMockJson<{ uitleg: Record<string, string> }>(page, file);
  expect(saved.uitleg.R).toBe('Nieuwe uitleg');
});

test('U3: a failed score save is reported', async ({ page }) => {
  await login(page);
  await openScoreGrid(page);
  await withMock(page, (m) => m.fail('writeJson', '/scores/'));
  const cell = page.locator('.score-grid-table tbody tr').first().locator('td').nth(2);
  await cell.click();
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast-persistent')).toContainText('niet opgeslagen');
});

test('U9: closing the editor right after typing keeps the edit', async ({ page }) => {
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  const src = await page.locator('#editor-frame').getAttribute('src');
  const id = new URLSearchParams(src!.split('?')[1]).get('id');
  const file = `opdrachten/${id}/opdracht.typ`; // C14
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// laatste regel');
  await frame.locator('#btn-app-title').click(); // within the 600 ms autosave delay
  await expect(page.locator('#editor-overlay')).toBeHidden();
  await expect.poll(() => withMock(page, (m, f) => m.peek(f), file)).toContain('// laatste regel');
});

test('D25: the editor reports a failed load instead of waiting forever', async ({ page }) => {
  await login(page);
  await withMock(page, (m) => m.fail('readTextFileVersioned', 'opdrachten/'));
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const status = page.frameLocator('#editor-frame').locator('#editor-status');
  await expect(status).toContainText('Fout bij laden');
});

test('U9: after a failed save the editor can still be closed, after confirming', async ({
  page,
}) => {
  // As in Tauri: tauri-plugin-dialog makes window.confirm async, so it never stops
  // anything; the editor must ask in the app's own dialog (manual test 10, M-OPD-9).
  await page.addInitScript(() => {
    window.confirm = (async () => true) as unknown as typeof window.confirm;
  });
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  await withMock(page, (m) => m.fail('writeTextFile', 'opdrachten/'));
  await frame.locator('.cm-content').click();
  await page.keyboard.type('x');
  const dialog = page.locator('.dlg--confirm');
  await frame.locator('#btn-app-title').click(); // save fails -> asks; cancelled: stays open
  await expect(dialog).toContainText('niet opgeslagen');
  await dialog.getByRole('button', { name: 'Annuleren' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#editor-overlay')).toBeVisible();
  await frame.locator('#btn-app-title').click(); // retries, fails, asks again; accepted: closes
  await dialog.getByRole('button', { name: 'Toch sluiten' }).click();
  await expect(page.locator('#editor-overlay')).toBeHidden();
});

test('U7: the user dialog keeps the colour attribute intact', async ({ page }) => {
  await page.goto('/');
  const file = `gebruikers/${TEACHER}.json`;
  const user = await readMockJson<Record<string, unknown>>(page, file);
  const kleur = '#123456" data-x="1';
  await seedFiles(page, { [file]: { ...user, kleur } });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="gebruikers"]').click();
  await page.locator(`[data-action="edit-user"][data-id="${TEACHER}"]`).click();
  // Since step 28 the colour is a swatch's data-ring (first: "Huidige kleur"); an unescaped
  // quote would put data-x on that button (step 42: the old check looked at the radiogroup).
  const own = page.locator('#f-ukleur .ring-swatch').first();
  await expect(own).toHaveAttribute('data-ring', kleur);
  await expect(page.locator('#f-ukleur [data-x]')).toHaveCount(0);
});

test('D25: a failed image call in the editor is reported, not swallowed', async ({ page }) => {
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  await withMock(page, (m) => m.fail('listOpdrachtImages', ''));
  await frame.locator('[data-action="figure"]').click();
  await expect(frame.locator('#editor-status')).toContainText('Fout bij afbeelding');
});

test('D34: a group CSV import asks before overwriting an existing group', async ({ page }) => {
  await login(page, 'nat', 'admin');
  const file = `${YEAR}/groups/3a-nat-${YEAR}.json`;
  // New groups get an opaque id (C10): look the new one up by name.
  const added = () =>
    withMock(
      page,
      async (m, dir) => {
        const all = (await m.readAllJson(dir)) as { name?: string }[];
        return all.find((g) => g.name === 'nieuwe groep') ?? null;
      },
      `${YEAR}/groups`,
    );
  const before = await readMockJson<{ student_ids: string[] }>(page, file);
  expect(before.student_ids.length).toBeGreaterThan(0);
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  await page.locator('#btn-import-groups').click();
  await page.locator('#f-year-ok').click();
  await page.locator('#f-csv-groups').setInputFiles({
    name: 'groepen.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'Naam;Schoolsoort;Vak;Leerjaar;Docent\n3a nat;Havo;nat;3;\nnieuwe groep;Havo;nat;3;\n',
    ),
  });
  await page.locator('#f-csv-grp-import').click();

  // Old vs new per overwritten group: its students are removed (red rows).
  const dialog = page.locator('.dlg--confirm');
  await expect(dialog).toContainText('3a nat');
  await expect(dialog.locator('tr.diff-removed')).toHaveCount(before.student_ids.length);
  await expect(dialog).not.toContainText('nieuwe groep');
  await dialog.getByRole('button', { name: 'Annuleren' }).click();
  expect((await readMockJson<{ student_ids: string[] }>(page, file)).student_ids).toEqual(
    before.student_ids,
  );
  expect(await added()).toBeNull();

  await page.locator('#f-csv-grp-import').click();
  await dialog.getByRole('button', { name: 'Overschrijven' }).click();
  await expect
    .poll(async () => (await readMockJson<{ student_ids: string[] }>(page, file)).student_ids)
    .toEqual([]);
  expect(await added()).not.toBeNull();
});

test('4b m5: an unusable data folder shows the startup error screen', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __maatwerkMockFolderStatus: unknown }).__maatwerkMockFolderStatus = {
      dataDir: 'D:/OneDrive/Maatwerk/data',
      error: { code: 'unsupported_schema', message: 'unsupported', details: { found: '4' } },
    };
  });
  await page.goto('/');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Maatwerk kan de gegevensmap niet openen');
  await expect(alert).toContainText('nieuwere versie van Maatwerk (schemaversie 4)');
  await expect(alert).toContainText('D:/OneDrive/Maatwerk/data');
  await expect(page.locator('.subject-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Opnieuw proberen' }).click();
  const calls = await withMock(page, (m) => m.calls.map((c) => c[0]));
  expect(calls).toContain('restartApp');
  expect(calls).not.toContain('listYears');
});

test('step 41b: a lost key file offers "Sleutel herstellen" from a copy, then restarts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__maatwerkMockFolderStatus = {
      dataDir: 'D:/OneDrive/Maatwerk/data',
      error: { code: 'key_file', message: 'key file: sleutels.json is missing', details: {} },
    };
    w.__maatwerkMockKeyCopy = 'de reservekopie in snapshots';
  });
  await page.goto('/');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('sleutels.json');
  await expect(alert).toContainText('Er is een kopie van de sleutel gevonden: de reservekopie in');
  await page.getByRole('button', { name: 'Sleutel herstellen' }).click();
  await expect
    .poll(async () => withMock(page, (m) => m.calls.map((c) => c[0])))
    .toEqual(expect.arrayContaining(['restoreKeyFile', 'restartApp']));
});

test('step 41b: without a fitting copy there is no "Sleutel herstellen"', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as Record<string, unknown>).__maatwerkMockFolderStatus = {
      dataDir: 'D:/OneDrive/Maatwerk/data',
      error: { code: 'key_file', message: 'key file: sleutels.json is missing', details: {} },
    };
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('sleutels.json');
  await expect
    .poll(async () => withMock(page, (m) => m.calls.map((c) => c[0])))
    .toContain('keyFileCopy');
  await expect(page.getByRole('button', { name: 'Sleutel herstellen' })).toHaveCount(0);
});

test('C1, step 54b: a folder from before 0.47 is refused with the 0.47 advice', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __maatwerkMockFolderStatus: unknown }).__maatwerkMockFolderStatus = {
      dataDir: 'D:/OneDrive/Maatwerk/data',
      error: { code: 'unsupported_folder', message: 'older folder', details: {} },
    };
  });
  await page.goto('/');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('van een oudere Maatwerk-versie');
  await expect(alert).toContainText('Open hem eerst met Maatwerk 0.47');
  await expect(page.getByRole('button', { name: 'Omzetten' })).toHaveCount(0);
  const calls = await withMock(page, (m) => m.calls.map((c) => c[0]));
  expect(calls).not.toContain('listYears');
});

test('C17: a colleague saved the opdracht meanwhile: keep my text, choose what happens', async ({
  page,
}) => {
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  const src = await page.locator('#editor-frame').getAttribute('src');
  const id = new URLSearchParams(src!.split('?')[1]).get('id');
  const file = `opdrachten/${id}/opdracht.typ`;
  await withMock(page, (m, f) => m.externalWriteText(f, '// versie van de collega\n'), file);
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// mijn regel');
  const bar = frame.locator('#conflict-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('Intussen gewijzigd door een collega');
  // Nothing of mine overwrote theirs, and my text is still in the editor.
  expect(await withMock(page, (m, f) => m.peek(f), file)).toBe('// versie van de collega\n');
  await expect(frame.locator('.cm-content')).toContainText('// mijn regel');

  await frame.getByRole('button', { name: 'Mijn versie bewaren als kopie' }).click();
  await expect(bar).toBeHidden();
  await expect(frame.locator('.cm-content')).toContainText('versie van de collega');
  await expect(frame.locator('#editor-status')).toContainText('(kopie)');
  const copies = await withMock(page, async (m) => {
    const all = (await m.readOpdrachten()) as { id: string; naam: string }[];
    return all.filter((o) => o.naam.endsWith('(kopie)')).map((o) => o.id);
  });
  expect(copies).toHaveLength(1);
  expect(
    await withMock(page, (m, f) => m.peek(f), `opdrachten/${copies[0]}/opdracht.typ`),
  ).toContain('// mijn regel');
});

// Review 1.0 M6, M7: the conflict on opdracht.typ is raised while main.typ is shown. main.typ
// still saves, and the copy holds opdracht.typ's text, not the text of the tab shown.
test('C17: the copy holds opdracht.typ also when the conflict shows over main.typ', async ({
  page,
}) => {
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  const src = await page.locator('#editor-frame').getAttribute('src');
  const id = new URLSearchParams(src!.split('?')[1]).get('id');
  const file = `opdrachten/${id}/opdracht.typ`;
  await withMock(page, (m, f) => m.externalWriteText(f, '// versie van de collega\n'), file);
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// mijn regel');
  const mainTab = frame.locator('.file-tab[data-file="main.typ"]');
  await mainTab.click();
  const bar = frame.locator('#conflict-bar');
  await expect(bar).toBeVisible();
  await expect(mainTab).toHaveClass(/active/);

  // Only opdracht.typ waits for the choice: an edit of main.typ is saved.
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n// opmaak');
  await expect
    .poll(() => withMock(page, (m, f) => m.peek(f), `opdrachten/${id}/main.typ`))
    .toContain('// opmaak');

  await frame.getByRole('button', { name: 'Mijn versie bewaren als kopie' }).click();
  await expect(bar).toBeHidden();
  await expect(frame.locator('.file-tab[data-file="opdracht.typ"]')).toHaveClass(/active/);
  await expect(frame.locator('.cm-content')).toContainText('versie van de collega');
  const copies = await withMock(page, async (m) => {
    const all = (await m.readOpdrachten()) as { id: string; naam: string }[];
    return all.filter((o) => o.naam.endsWith('(kopie)')).map((o) => o.id);
  });
  expect(copies).toHaveLength(1);
  const copied = await withMock(page, (m, f) => m.peek(f), `opdrachten/${copies[0]}/opdracht.typ`);
  expect(copied).toContain('// mijn regel');
  expect(copied).not.toContain('// opmaak');
});

test('6a M1: an unsupported logo type is refused with a message', async ({ page }) => {
  await login(page, 'nat', 'admin');
  await openSettings(page, 'school');
  const input = page.locator('#input-logo');
  await expect(input).toHaveAttribute('accept', '.png,.jpg,.jpeg,.gif,.svg,.webp');
  await input.setInputFiles({ name: 'logo.bmp', mimeType: 'image/bmp', buffer: Buffer.from('BM') });
  await expect(page.locator('.toast')).toContainText('Bestandstype .bmp wordt niet ondersteund');
  const calls = await withMock(page, (m) => m.calls.map((c) => c[0]));
  expect(calls).not.toContain('savePhoto');
});

test('review 41 M3: a delete the core refuses is reported, not shown as done', async ({ page }) => {
  await page.goto('/');
  const group = await readMockJson<Record<string, unknown>>(
    page,
    `${YEAR}/groups/3a-nat-${YEAR}.json`,
  );
  const id = `leeg-nat-${YEAR}`;
  const rel = `${YEAR}/groups/${id}.json`;
  await seedFiles(page, { [rel]: { ...group, id, name: 'Lege groep', student_ids: [] } });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  const card = page.locator(`[data-group-card="${id}"]`);
  await expect(card.getByRole('button', { name: 'Meer acties' })).toBeVisible();
  // A colleague's student lands in the group; this window has not seen it yet.
  await withMock(
    page,
    (m, a) => {
      const files = (m as unknown as { files: Map<string, Uint8Array> }).files;
      const old = JSON.parse(new TextDecoder().decode(files.get(a.rel)!)) as object;
      const next = { ...old, student_ids: [a.student] };
      files.set(a.rel, new TextEncoder().encode(JSON.stringify(next)));
    },
    { rel, student: String((group.student_ids as string[])[0]) },
  );
  await cardMenu(card, 'Verwijderen');
  await page.getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await expect(page.getByText(/Niet opgeslagen: Deze groep heeft 1 leerling/)).toBeVisible();
  await expect(page.locator('.toast', { hasText: 'Groep verwijderd' })).toHaveCount(0);
  expect(await readMockJson(page, rel)).not.toBeNull();
});

test('M-GRP-1: a deleted group disappears from the admin list', async ({ page }) => {
  await page.goto('/');
  const group = await readMockJson<Record<string, unknown>>(
    page,
    `${YEAR}/groups/3a-nat-${YEAR}.json`,
  );
  const id = `leeg-nat-${YEAR}`;
  await seedFiles(page, {
    [`${YEAR}/groups/${id}.json`]: { ...group, id, name: 'Lege groep', student_ids: [] },
  });
  await login(page, 'nat', 'admin');
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  const card = page.locator(`[data-group-card="${id}"]`);
  await cardMenu(card, 'Verwijderen');
  await page.getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Groep verwijderd');
  await expect(card).toHaveCount(0);
});

test('U20: a file dropped on the editor is ignored', async ({ page }) => {
  await login(page);
  const frame = await openFirstOpdrachtInEditor(page);
  const content = frame.locator('.cm-content');
  const before = await content.textContent();
  // CodeMirror would read a dropped file asynchronously. Positive marker in place of a fixed
  // wait (review 1.0 m61): the guard refuses the drag and the drop before they reach
  // CodeMirror, so no read can start.
  const seen = await content.evaluate((el) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['GEDROPT'], 'figuur.png', { type: 'image/png' }));
    let reached = 0;
    const mark = () => (reached += 1);
    el.addEventListener('dragover', mark, true);
    el.addEventListener('drop', mark, true);
    const prevented = ['dragover', 'drop'].map((type) => {
      const ev = new DragEvent(type, {
        dataTransfer: dt,
        bubbles: true,
        cancelable: true,
        composed: true, // as a real drag: CodeMirror sits in a shadow root
      });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    el.removeEventListener('dragover', mark, true);
    el.removeEventListener('drop', mark, true);
    return { prevented, reached };
  });
  expect(seen).toEqual({ prevented: [true, true], reached: 0 });
  expect(await content.textContent()).toBe(before);
});

test('B24: a question added after a deletion gets a new id', async ({ page }) => {
  const examId = `nat-lege-toets-${YEAR}`; // q1..q3, no scores
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, examId, 'Toets bewerken');
  await toetsTab(page, 'vragen');
  await page.locator('.q-rij[data-qi="0"] .qi-del').click();
  await page.locator('#f-addq').click();
  await page.locator('#f-esave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await expect(async () => {
    const exam = await readMockJson<{ questions: { id: string }[] }>(
      page,
      `${YEAR}/exams/${examId}.json`,
    );
    expect(exam.questions.map((q) => q.id)).toEqual(['q2', 'q3', 'q4']);
  }).toPass();
});

test('U8: a resit description is shown as text in the group overview', async ({ page }) => {
  await page.goto('/');
  const resit = await withMock(
    page,
    async (m, year) => {
      const exams = (await m.readAllJson(`${year}/exams`)) as Record<string, unknown>[];
      return exams.find((e) => e.description === 'HERKANSING')!;
    },
    YEAR,
  );
  const NASTY_DESC = `"><b class="u8">x</b>`;
  await seedFiles(page, {
    [`${YEAR}/exams/${resit.id as string}.json`]: { ...resit, description: NASTY_DESC },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="groepen"]').click();
  await page.getByRole('button', { name: '3a nat', exact: true }).click();
  const badges = page.locator('.dlg .attempt-badge');
  await expect(page.locator('.dlg b.u8')).toHaveCount(0);
  // In the fixture the resit is the best grade of some 3a students.
  // The resit dot names the attempt (spec 3.10): "<word> (poging N)", the word as typed.
  expect(await badges.first().getAttribute('title')).toMatch(
    /^"><b class="u8">x<\/b> \(poging \d\)$/,
  );
});

test('a migrated config.json without activeYear opens every tab on the current school year', async ({
  page,
}) => {
  // Since Step 7a config.json holds only schema_version; the reference fell back to the
  // current school year when activeYear was missing (user, 2026-11-03).
  await page.clock.setFixedTime(new Date('2025-11-03T12:00:00'));
  await seedFiles(page, { 'config.json': { schema_version: 2 } });
  await login(page);
  for (const [screen, select] of [
    ['leerlingen', '#student-year-select'],
    ['groepen', '#groups-year-select'],
    ['toetsen', '#toetsen-year-select'],
  ] as const) {
    await page.locator(`.nav-btn[data-screen="${screen}"]`).click();
    await expect(page.locator(`${select} .csel-trigger`)).toContainText('2025-2026');
  }
});

test('U11: Alles/Niets in a filter group act once, however often someone logged in', async ({
  page,
}) => {
  await login(page);
  for (let i = 0; i < 2; i++) {
    await logout(page);
    await chooseVak(page, 'nat');
    await page.locator(`.user-badge[data-user-id="${TEACHER}"]`).click();
    await enterPin(page);
    await expect(page.locator('#topbar')).toBeVisible();
  }
  const writes = () =>
    withMock(page, (m) => m.calls.filter((c) => c[0] === 'writeLocalSession').length);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  for (const [group, which] of [
    ['soort', 'Niets'],
    ['soort', 'Alles'],
    ['jaarlaag', 'Niets'],
  ] as const) {
    const before = await writes();
    await filterAll(page, group, which).click();
    await flushTasks(page); // every handler's write has landed (review 15 m6)
    expect(await writes()).toBe(before + 1);
  }
});

test('55b.1: the PDF viewer shows Dutch text for a file it cannot open', async ({ page }) => {
  await page.goto('/pdf-viewer.html?file=/geen.pdf');
  await expect(page.locator('#status')).toHaveText(
    'Fout bij laden: Er ging iets onverwachts mis. Probeer het opnieuw.',
  );
});

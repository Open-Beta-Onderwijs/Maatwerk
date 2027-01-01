// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 36 (PLAN-2 decisions 81-82): the Gastaccount of a sectie reads everything and writes
// nothing; "Kopieer naar…" copies an opdracht to another sectie as a teacher there.

import { expect, test, type Page } from '@playwright/test';
import { EXAMS, cell, gridTable } from './grid-driver';
import {
  YEAR,
  chooseVak,
  enterPin,
  examMenuItem,
  openExamMenu,
  readMockJson,
  seedFiles,
  watchErrors,
  withMock,
  openSettings,
  withRoles,
  rolesOf,
} from './helpers';

const BIO = 'gebr-1756713600002'; // Docent Leven, bio
const BIO_PIN = '24680';

/** `pins`: more teachers to switch on with a PIN (seedFiles keeps only its last call). */
async function seed(
  page: Page,
  gast = true,
  pins: Record<string, string> = {},
  extra: (files: Record<string, unknown>) => Promise<void> = async () => {},
): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  const files: Record<string, unknown> = {
    'school.json': withRoles(school, gast ? { nat: { gast: true } } : {}),
  };
  for (const [id, pin] of Object.entries({ [BIO]: BIO_PIN, ...pins })) {
    const user = await readMockJson<Record<string, unknown>>(page, `gebruikers/${id}.json`);
    files[`gebruikers/${id}.json`] = { ...user, actief: true, pinHash: `mock$${pin}` };
  }
  await extra(files);
  await seedFiles(page, files);
}

async function loginGast(page: Page): Promise<void> {
  await page.goto('/');
  await chooseVak(page, 'nat');
  await expect(page.locator('.login-group[data-group="gast"] h2')).toHaveText('Gast');
  await page.locator('.badge-gast[data-gast-id="gast-nat"]').click();
  await expect(page.locator('#topbar')).toBeVisible();
}

test('the admin switches the Gastaccount of a sectie on', async ({ page }) => {
  await seed(page, false);
  await page.goto('/');
  await chooseVak(page, 'nat');
  await expect(page.locator('.badge-gast')).toHaveCount(0);
  await page.locator('.user-badge[data-user-id="admin"]').click();
  await enterPin(page);
  await openSettings(page, 'secties');
  await page.locator('[data-gast-vak="nat"]').click();
  await page.locator('#settings-save').click();
  await expect(page.locator('.toast').last()).toHaveText('Instellingen opgeslagen.');
  const school = await readMockJson<{ secties: Record<string, unknown> }>(page, 'school.json');
  expect(rolesOf(school)).toEqual({ nat: { gast: true } });
});

test('a gast sees the norm of a toets with two marks and cannot change it', async ({ page }) => {
  const rel = `${YEAR}/exams/${EXAMS.h2}.json`;
  const cesuur = { percentage: 50, cijfer: 5.5 };
  const norm = { methode: 'cesuur', apart: { havo: cesuur, vwo: { ...cesuur, percentage: 60 } } };
  await seed(page, true, {}, async (files) => {
    const exam = await readMockJson<Record<string, unknown>>(page, rel);
    files[rel] = { ...exam, schoolsoort: ['Havo', 'Vwo'], norm };
  });
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, EXAMS.h2, 'Scores invoeren');
  await page.locator('#sc-norm-knop').click();
  const velden = page.getByRole('region', { name: 'Norm' }).locator('button, input');
  await expect(velden).toHaveCount(12);
  for (const veld of await velden.all()) await expect(veld).toBeDisabled();
});

test('a gast logs in without a PIN and nothing is writable on any tab', async ({ page }) => {
  const errors = watchErrors(page);
  await seed(page);
  await loginGast(page);
  await expect(page.locator('#gast-pill')).toBeVisible();
  await expect(page.locator('#gast-pill')).toHaveText('Alleen lezen (gast)');
  await expect(page.locator('html')).toHaveAttribute('data-gast', '');

  const tabs = page.locator('.nav-btn:visible');
  const names = await tabs.evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.screen));
  expect(names.length).toBeGreaterThan(3);
  // No Instellingen tab for a gast (step 45, decision 96).
  expect(names).not.toContain('instellingen');
  for (const name of names) {
    await page.locator(`.nav-btn[data-screen="${name}"]`).click();
    await expect(page.locator(`#screen-${name}`)).toBeVisible();
    await expect(page.locator('[data-write]:visible')).toHaveCount(0);
  }

  // Behavioural (review M3): clicking the card titles opens nothing to edit.
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  await page.locator('[data-action="edit-obs"]').first().click();
  await expect(page.locator('.dlg')).toHaveCount(0);
  const writes = await withMock(
    page,
    (m) =>
      m.calls
        .filter(([name]) =>
          [
            'writeJson',
            'deleteFile',
            'writeTextFile',
            'savePhoto',
            'saveExamFamily',
            'createOpdrachtFolder',
            'saveOpdrachtImage',
            'importOpdrachtImage',
            'copyOpdrachtFolder',
            'deleteOpdrachtFolder',
          ].includes(name),
        )
        .filter(([, rel]) => !String(rel).startsWith('aanwezigheid/')).length,
  );
  expect(writes).toBe(0);

  // Toetsen: only what reads; Opdrachten genereren is off.
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await openExamMenu(page, `[data-action="exam-menu"][data-id="${EXAMS.h2}"]`);
  const items = page.getByRole('menuitem');
  await expect(items).toHaveText([
    'Scores invoeren',
    'Overzicht openen',
    'Rapport genereren',
    'Opdrachten genereren',
    'Scores exporteren naar CSV',
  ]);
  for (const name of ['Opdrachten genereren', 'Scores exporteren naar CSV'])
    await expect(page.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');

  // The score grid is read-only throughout.
  await examMenuItem(page, EXAMS.h2, 'Scores invoeren');
  await expect(gridTable(page, 0)).toBeVisible();
  await expect(cell(page, 0, 2, 0)).toHaveClass(/sc-locked/);
  await expect(page.locator('#sc-nterm .spin-val')).toBeDisabled();
  await expect(page.locator('#sc-edit-exam')).toBeHidden();
  await page.keyboard.press('Escape');

  // The backend (mock) refuses writes; presence is allowed.
  const refused = await withMock(
    page,
    (m, rel) =>
      m.writeJson(rel, { x: 1 }).then(
        () => null,
        (e: { code: string }) => e.code,
      ),
    `${YEAR}/exams/x.json`,
  );
  expect(refused).toBe('read_only');

  // The user menu has no PIN or photo item.
  await page.locator('#user-badge-btn').click();
  await expect(page.locator('#acc-pin')).toHaveCount(0);
  await expect(page.locator('#acc-photo')).toHaveCount(0);
  await expect(page.locator('.user-menu__role')).toContainText('Gast');
  await page.locator('#acc-logout').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-gast', '');
  expect(errors).toEqual([]);
});

test('Kopieer naar…: a wrong PIN copies nothing, the right one copies as that teacher', async ({
  page,
}) => {
  await seed(page);
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const count = () => withMock(page, async (m) => m.allOpdrachten().length);
  const before = await count();
  // Step 48b: a message on the original stays there; the copy starts without a thread.
  const MSG = '20261205T090000000Z-6f6f6f6f';
  await withMock(
    page,
    (m, id) =>
      m.externalWrite(`berichten/opdracht_opdracht_1756713600200/${id}.json`, {
        id,
        author: 'gebr-1756713600001',
        createdAt: '2026-12-05T09:00:00.000Z',
        text: 'Over deze opdracht',
        tags: [],
      }),
    MSG,
  );
  await page.locator('[data-action="opd-menu"][data-id="opdracht_1756713600200"]').click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  await expect(d.locator('.dlg-title')).toHaveText('Kopieer naar…');
  await expect(d).toContainText('gekoppelde observatie');
  await d.locator('#kn-vak').selectOption('bio');
  await d.locator('#kn-docent').selectOption(BIO);
  await d.locator('#kn-pin').fill('11111');
  await d.locator('#kn-ok').click();
  await expect(d.locator('.pin-error')).not.toBeEmpty();
  expect(await count()).toBe(before);

  // The PIN field is emptied after a wrong PIN; the first wrong one has no wait.
  await d.locator('#kn-pin').fill(BIO_PIN);
  await expect(d.locator('#kn-ok')).toBeEnabled();
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('Gekopieerd naar Biologie');
  const all = (await withMock(page, (m) => m.allOpdrachten())) as {
    id: string;
    vakken?: string[];
    observaties?: string[];
    _meta?: { createdBy?: string };
  }[];
  expect(all.length).toBe(before + 1);
  const copy = all.find((c) => c.vakken?.[0] === '1018' && c._meta?.createdBy === BIO);
  expect(copy).toBeTruthy();
  expect(copy!.observaties).toEqual([]);
  const peek = (rel: string) => withMock(page, (m, p) => m.peek(p), rel);
  expect(await peek(`berichten/opdracht_opdracht_1756713600200/${MSG}.json`)).not.toBeNull();
  expect(await peek(`berichten/opdracht_${copy!.id}/${MSG}.json`)).toBeNull();
});

test('Kopieer naar… wiskunde asks for the vakken (step 50.0b)', async ({ page }) => {
  const errors = watchErrors(page);
  // The fixture's wiskunde teacher is inactive: seed switches them on with a PIN.
  const WI = 'gebr-1756713600003';
  // An onderwerp of the list of natuurkunde, and subdomein C2 of wiskunde B vwo (M5.8).
  const C2 = 'ad110dd1-e8b6-4f94-89e0-03a74df98ac6';
  const OPD = 'opdrachten/opdracht_1756713600200/opdracht.json';
  const list = {
    id: '1023_havo',
    vak: '1023',
    schoolsoorten: ['Havo'],
    domeinen: [{ id: 'dom-x', naam: 'Practicum' }],
    onderwerpen: [{ id: 'ow-x', onder: 'dom-x', naam: 'Meetverslag' }],
  };
  await seed(page, true, { [WI]: '13579' }, async (files) => {
    const source = await readMockJson<Record<string, unknown>>(page, OPD);
    files['eindtermen/1023_havo.json'] = list;
    files[OPD] = { ...source, onderwerpen: ['ow-x', C2] };
  });
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('[data-action="opd-menu"][data-id="opdracht_1756713600200"]').click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  const chips = d.locator('.kn-vakken');
  await expect(chips).toBeHidden();
  await d.locator('#kn-vak').selectOption('wi');
  await expect(chips).toBeVisible();
  await d.locator('#kn-docent').selectOption(WI);
  await d.locator('#kn-pin').fill('13579');
  await expect(d.locator('#kn-ok')).toBeDisabled();
  await chips.getByRole('button', { name: 'Wiskunde B', exact: true }).click();
  await expect(d.locator('#kn-ok')).toBeEnabled();
  // Another sectie hides the chips; back at wiskunde they are chosen anew.
  await d.locator('#kn-vak').selectOption('bio');
  await expect(chips).toBeHidden();
  await d.locator('#kn-vak').selectOption('wi');
  await chips.getByRole('button', { name: 'Wiskunde B', exact: true }).click();
  await d.locator('#kn-docent').selectOption(WI);
  await d.locator('#kn-pin').fill('13579');
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('Gekopieerd naar Wiskunde');
  await expect(page.locator('.toast').last()).toContainText(
    'Niet meegegaan: het onderwerp Meetverslag.',
  );
  const all = (await withMock(page, (m) => m.allOpdrachten())) as {
    vakken?: string[];
    onderwerpen?: string[];
    _meta?: { createdBy?: string };
  }[];
  expect(all.find((c) => c._meta?.createdBy === WI)?.vakken).toEqual(['1025']);
  expect(all.find((c) => c._meta?.createdBy === WI)?.onderwerpen).toEqual([C2]);
  expect(errors).toEqual([]);
});

test('Kopieer naar… versions: a checkbox per version; two copy as a new group (step 52)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const A = 'opdracht_1756713600200';
  const B = 'opdracht_1756713600299';
  await seed(page, true, {}, async (files) => {
    const o = await readMockJson<Record<string, unknown>>(page, `opdrachten/${A}/opdracht.json`);
    files[`opdrachten/${A}/opdracht.json`] = { ...o, versie: 'A', versieGroep: A };
    files[`opdrachten/${B}/opdracht.json`] = { ...o, id: B, versie: 'B', versieGroep: A };
  });
  await loginGast(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator(`[data-action="opd-menu"][data-id="${A}"]`).click();
  await page.getByRole('menuitem', { name: 'Kopieer naar…' }).click();
  const d = page.locator('.dlg').last();
  const rows = d.locator('.vpick-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.locator('.vbadge')).toHaveText(['A', 'B']);
  await expect(rows.nth(0)).toContainText('aangeklikt');
  await expect(rows.nth(0).locator('input')).toBeChecked();
  await expect(rows.nth(1).locator('input')).not.toBeChecked();
  await expect(rows.nth(0).locator('input')).toBeFocused();

  await d.locator('#kn-vak').selectOption('bio');
  await d.locator('#kn-docent').selectOption(BIO);
  await d.locator('#kn-pin').fill(BIO_PIN);
  await expect(d.locator('#kn-ok')).toBeEnabled();
  // No version: nothing to copy.
  await rows.nth(0).locator('input').uncheck();
  await expect(d.locator('#kn-ok')).toBeDisabled();
  await rows.nth(1).locator('input').check();
  await rows.nth(0).locator('input').check();
  if (process.env.MAATWERK_SHOTS)
    await page.screenshot({ path: `${process.env.MAATWERK_SHOTS}/kopieer-naar-versies.png` });
  await d.locator('#kn-ok').click();
  await expect(page.locator('.toast').last()).toContainText('2 versies gekopieerd naar Biologie');
  const copies = (
    (await withMock(page, (m) => m.allOpdrachten())) as {
      id: string;
      vakken?: string[];
      versie?: string;
      versieGroep?: string;
    }[]
  )
    .filter((c) => c.vakken?.[0] === '1018')
    .sort((x, y) => x.versie!.localeCompare(y.versie!));
  expect(copies.map((c) => c.versie)).toEqual(['A', 'B']);
  expect(new Set(copies.map((c) => c.id)).size).toBe(2);
  expect(copies.every((c) => c.versieGroep === copies[0]!.id)).toBe(true);
  expect(errors).toEqual([]);
});

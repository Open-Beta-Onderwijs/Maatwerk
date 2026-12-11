// SPDX-License-Identifier: AGPL-3.0-or-later

// "Scores exporteren naar CSV" in the ⋮ menu of a test and a PO (user, 2026-12-10). The mock
// records the save; the CSV's layout is unit-tested (screens/scores/csv-export.test.ts).

import { expect, test, type Page } from '@playwright/test';
import { EXAMS } from './grid-driver';
import { examMenuItem, login, seedFiles, watchErrors, withMock } from './helpers';
import { PO_ID, poSeed } from './po-seed';
import { screen } from './views';

async function savedCsv(page: Page): Promise<[string, string]> {
  await expect
    .poll(() => withMock(page, (m) => m.calls.some((c) => c[0] === 'saveTextAs')))
    .toBe(true);
  const call = await withMock(page, (m) => m.calls.find((c) => c[0] === 'saveTextAs'));
  return [String(call?.[1]), String(call?.[2])];
}

test('a test exports its score table as CSV', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await screen(page, 'toetsen');
  await examMenuItem(page, EXAMS.h2, 'Scores exporteren naar CSV');
  const [name, csv] = await savedCsv(page);
  expect(name).toMatch(/\.csv$/);
  const lines = csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n');
  expect(lines[3]).toMatch(/^Groep;#;Naam;.*;Totaal;Cijfer;;R%;T1%;T2%;I%$/);
  expect(lines.at(-1)).toMatch(/^[^;]+;;STD;/);
  expect(lines.some((l) => /;;Gemiddelde;/.test(l))).toBe(true);
  expect(errors).toEqual([]);
});

test('a PO exports its score table as CSV', async ({ page }) => {
  const errors = watchErrors(page);
  // poSeed opens the page itself and waits for it: a goto here first raced its navigation
  // (WebKit: "Importing a module script failed.", CI 53e).
  await seedFiles(page, await poSeed(page, { grading: true }));
  await login(page);
  await screen(page, 'toetsen');
  await examMenuItem(page, PO_ID, 'Scores exporteren naar CSV');
  const [, csv] = await savedCsv(page);
  const lines = csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n');
  expect(lines[0]).toMatch(/^Groep;#;Naam;Projectgroep;.*;Punten;Groep ±;Eigen ±;Cijfer$/);
  expect(lines.some((l) => /;Valtoren;/.test(l))).toBe(true);
  expect(errors).toEqual([]);
});

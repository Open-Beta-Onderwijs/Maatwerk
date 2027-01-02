// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo's pre-renders (M1.1h, decisions 41-42): the demo build as its docent with real Typst
// renders (e2e/real-renders.ts on the `demo` fixture). Records the opdrachten (preview pages and
// a plain PDF each), the rubric (preview and PDF), a sample rapport per kind of toets and of a PO, and a
// sample batch of Opdrachten genereren, and writes them to ui/src/demo/renders/ (ui/src/demo/renders.ts serves
// them). Run with `npm run demo:renders` after a template or fixture change, and commit.
// Not a test: playwright.config.ts ignores this file.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { examMenuItem, viewSettled, withMock } from './helpers';
import { bootRenders, realRenders, setRenderFixture, stopRenderer } from './real-renders';

const OUT = fileURLToPath(new URL('../src/demo/renders/', import.meta.url));

/** Students in the sample rapport, jobs in the sample batch: enough to see, small to ship. */
const SAMPLE_STUDENTS = 3;
const SAMPLE_JOBS = 4;

setRenderFixture('demo');
test.afterAll(stopRenderer);

interface Recorded {
  svg: Record<string, string[]>;
  pdf: Record<string, string>;
}

/** Wraps the real renders: keeps every result under a name, and trims the samples. */
async function record(page: Page, students: number, jobs: number): Promise<void> {
  await withMock(
    page,
    (m, { students, jobs }) => {
      type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const mm = m as unknown as Any;
      const rec: Recorded = { svg: {}, pdf: {} };
      (window as unknown as { __demoRec: Recorded }).__demoRec = rec;
      const b64 = (path: string): string => {
        const bytes = (mm.pdfs as Map<string, Uint8Array>).get(path)!;
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000)
          bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(bin);
      };
      const svg = mm.renderAssignmentSvg;
      mm.renderAssignmentSvg = async (id: string, ...rest: unknown[]) => {
        const r = await svg(id, ...rest);
        rec.svg[`opdracht-${id}`] = r.pages;
        return r;
      };
      const batch = mm.renderAssignmentBatch;
      mm.renderAssignmentBatch = async (all: Any[], opts: unknown) => {
        const one = all.length === 1;
        const r = await batch(one ? all : all.slice(0, jobs), opts);
        rec.pdf[one ? `opdracht-${all[0]!.opdrachtId}` : 'opdrachten-genereren'] = b64(r.pdfPath);
        return r;
      };
      const rubricSvg = mm.renderRubricSvg;
      mm.renderRubricSvg = async (info: unknown) => {
        const r = await rubricSvg(info);
        rec.svg.rubric = r.pages;
        return r;
      };
      const rubricPdf = mm.renderRubricPdf;
      mm.renderRubricPdf = async (info: unknown) => {
        const r = await rubricPdf(info);
        rec.pdf.rubric = b64(r.pdfPath);
        return r;
      };
      const rapport = mm.renderRapportPdf;
      mm.renderRapportPdf = async (id: string, all: Any[], info: unknown) => {
        // The first students with something to show: two observaties or more (M3 decision 115).
        const several = all.filter((s) => (s.observaties as unknown[]).length > 1);
        const r = await rapport(id, several.slice(0, students), info);
        rec.pdf[id] = b64(r.pdfPath);
        return r;
      };
      const poRapport = mm.renderPoRapportPdf;
      mm.renderPoRapportPdf = async (id: string, all: Any[], info: unknown) => {
        const r = await poRapport(id, all.slice(0, students), info);
        rec.pdf[id] = b64(r.pdfPath);
        return r;
      };
    },
    { students, jobs },
  );
}

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { __demoRec: Recorded }).__demoRec);

/** The toetsen with a sample rapport of their own, by its name (BEOORDELING in tools/fixtures/demo.mjs). */
const KINDS = {
  'rapport-twee-cijfers': 'wi-2-hv-t2-2026-2027',
  'rapport-obit': 'wi-3-h-t2-2026-2027',
  'rapport-cesuur': 'wi-3-h-t4-2026-2027',
};
const PO = 'wi-h4-a-po-2026-2027';

const dialog = (page: Page) => page.locator('.dlg').filter({ visible: true }).last();

async function closeDialog(page: Page): Promise<void> {
  await dialog(page).getByRole('button', { name: 'Sluiten' }).first().click();
  await expect(page.locator('.dlg').filter({ visible: true })).toHaveCount(0);
}

/** Makes the rapport of a toets or PO on the Toetsen screen; its PDF is recorded under the id. */
async function makeRapport(page: Page, exam: string): Promise<void> {
  await examMenuItem(page, exam, 'Rapport genereren');
  await pdfRecorded(page, exam);
  await closeDialog(page);
}

/** Waits until `name` is recorded as a PDF. */
async function pdfRecorded(page: Page, name: string): Promise<void> {
  await expect
    .poll(async () => !!(await recorded(page)).pdf[name], { timeout: 180_000 })
    .toBe(true);
}

async function start(page: Page, role: string): Promise<void> {
  await page.goto('/');
  await page.locator(`.demo-role[data-role="${role}"]`).click();
  await expect(page.locator('#topbar')).toBeVisible();
  await realRenders(page);
  await record(page, SAMPLE_STUDENTS, SAMPLE_JOBS);
  await viewSettled(page);
}

test('demo pre-renders', async ({ page }) => {
  test.setTimeout(15 * 60_000);
  await bootRenders(page);
  await start(page, 'docent');

  // Every opdracht of the fixture: its preview pages and its plain PDF (Afdrukken).
  const ids = await withMock(page, async (m) => {
    type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const mm = m as unknown as Any;
    const out: string[] = [];
    for (const { path, text } of mm.peekFiles('opdrachten/') as { path: string; text: string }[]) {
      if (!path.endsWith('/opdracht.json')) continue;
      const id = path.split('/')[1]!;
      const naam = String((JSON.parse(text) as { naam?: unknown }).naam ?? id);
      await mm.renderAssignmentSvg(id, naam);
      const job = { key: id, opdrachtId: id, label: naam, mode: 'plain', header: { title: naam } };
      await mm.renderAssignmentBatch([job], { outputName: 'opdracht.pdf' });
      out.push(id);
    }
    return out;
  });
  expect(ids.length).toBeGreaterThan(0);

  // The rubric: its preview on the Rubrics screen, then Afdrukken.
  await page.locator('.nav-btn[data-screen="rubrics"]').click();
  await page.locator('[data-rubric-id]').first().click();
  await expect.poll(async () => (await recorded(page)).svg.rubric?.length ?? 0).toBeGreaterThan(0);
  await page.locator('#rubric-preview').getByRole('button', { name: 'Afdrukken' }).click();
  await pdfRecorded(page, 'rubric');
  await closeDialog(page);

  // A sample rapport and a sample batch, on the first scored exam of the Toetsen screen; then a rapport
  // of each kind of toets that the fixture has (ui/src/demo/renders.ts, `rapportName`).
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  const menu = page.locator('#exam-list [data-action="exam-menu"]:not([data-kind="summary"])');
  await expect(menu.first()).toBeVisible();
  const exam = (await menu.first().getAttribute('data-id'))!;
  await makeRapport(page, exam);
  // The demo starts with the havo only; the class with two marks is havo/vwo.
  await page.getByRole('button', { name: 'Wis filters' }).click();
  for (const id of Object.values(KINDS)) await makeRapport(page, id);
  await examMenuItem(page, exam, 'Opdrachten genereren');
  await dialog(page).locator('[data-action="og-generate"]').click();
  await pdfRecorded(page, 'opdrachten-genereren');

  const rec = await recorded(page);
  // What each pre-render was made from (tools/fixtures/demo.test.mjs compares it with the
  // fixture): per opdracht its folder, for the rubric the rubrics folder.
  const sources = await withMock(page, async (m) => {
    type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const files = (m as unknown as Any).peekFiles('') as { path: string; text: string }[];
    const hash = async (prefix: string) => {
      const enc = new TextEncoder();
      const text = files
        .filter((f) => f.path.startsWith(prefix))
        .map((f) => `${f.path.slice(prefix.length)}\n${enc.encode(f.text).length}\n${f.text}`)
        .join('');
      const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    };
    const ids = [
      ...new Set(
        files.filter((f) => f.path.startsWith('opdrachten/')).map((f) => f.path.split('/')[1]!),
      ),
    ];
    const out: Record<string, string> = {};
    for (const id of ids) out[`opdracht-${id}`] = await hash(`opdrachten/${id}/`);
    out.rubric = await hash('rubrics/');
    return out;
  });
  // The PO of havo 4 has no group of the docent.
  await start(page, 'voorzitter');
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await makeRapport(page, PO);
  const po = (await recorded(page)).pdf[PO]!;

  const names = new Map<string, string>([
    [exam, 'rapport'],
    ...Object.entries(KINDS).map(([name, id]): [string, string] => [id, name]),
  ]);
  const pdfs = Object.entries({ ...rec.pdf, 'rapport-po': po });
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/\.(svg|pdf)$/.test(f)) rmSync(join(OUT, f));
  for (const [name, pages] of Object.entries(rec.svg))
    pages.forEach((svg, i) => writeFileSync(join(OUT, `${name}-${i + 1}.svg`), svg));
  for (const [key, b64] of pdfs)
    writeFileSync(join(OUT, `${names.get(key) ?? key}.pdf`), Buffer.from(b64, 'base64'));
  writeFileSync(join(OUT, 'sources.json'), `${JSON.stringify(sources, null, 2)}\n`);
  expect(Object.keys(rec.svg).sort()).toEqual(
    [...ids.map((id) => `opdracht-${id}`), 'rubric'].sort(),
  );
});

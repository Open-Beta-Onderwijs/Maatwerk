// SPDX-License-Identifier: AGPL-3.0-or-later

// pdf.js shows a real compiled rapport (embedded fonts, colour emoji as Type3
// glyphs) under the strict CSP without errors or warnings (backlog 3a m8). The PDF comes
// from `cargo test -p maatwerk-core --test typst_rapport`; without it the test
// is skipped, except in the CI step after the cargo tests, which sets
// MAATWERK_REAL_PDF=1 and fails when the PDF is missing.
// Review 6b m3: the PDF goes through the output scheme as in the app on Windows
// (`http://maatwerk-out.localhost/<id>`, answered here with the headers of
// src-tauri/src/scheme.rs), and the pages carry the app's connect-src instead of the mock's
// `blob:`. The scheme handler itself is tested in Rust; the app's real WebView is manual
// check M-TOE-5.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { APP_CSP, MOCK_CSP } from '../vite/csp';
import { examMenuPick, login, watchErrors, withMock } from './helpers';

const PDF = fileURLToPath(new URL('../../target/tmp/e2e/rapport-valid.pdf', import.meta.url));
const SCHEME = 'http://maatwerk-out.localhost';

/** The app's connect-src in place of the mock's, so a fetch outside the scheme is refused. */
const appConnectSrc = () => {
  const of = (csp: string) => csp.split('; ').find((d) => d.startsWith('connect-src '))!;
  // 'self' stays: the mock build loads its own modules with fetch (module preload).
  return MOCK_CSP.replace(of(MOCK_CSP), `${of(APP_CSP)} 'self'`);
};

test('a real rapport renders through the output scheme without CSP errors or warnings', async ({
  page,
}) => {
  const missing = `no ${PDF}: run cargo test -p maatwerk-core --test typst_rapport`;
  // Required only where the PDF must exist (review 6 m3). Not plain CI: the
  // general e2e step runs before the cargo tests that write the PDF.
  if (process.env.MAATWERK_REAL_PDF) expect(existsSync(PDF), missing).toBe(true);
  test.skip(!existsSync(PDF), missing);
  const errors = watchErrors(page);
  const warnings: string[] = [];
  page.on('console', (m) => {
    // pdf.js logs its warnings as `Warning: …` (verbosity WARNINGS).
    if (m.type() === 'warning' || m.text().startsWith('Warning:')) warnings.push(m.text());
  });

  // Every page (the app and pdf-viewer.html) gets the app's connect-src.
  const csp = appConnectSrc();
  expect(csp.split('; ').find((d) => d.startsWith('connect-src '))).not.toContain('blob:');
  await page.route(/\/([\w-]+\.html)?(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(MOCK_CSP, csp);
    await route.fulfill({ response, body: html });
  });
  // The output scheme: the PDF, with the CORS echo and headers of scheme.rs.
  const bytes = readFileSync(PDF);
  const served: string[] = [];
  await page.route(`${SCHEME}/**`, async (route) => {
    served.push(new URL(route.request().url()).pathname);
    const origin = route.request().headers()['origin'];
    await route.fulfill({
      status: 200,
      body: bytes,
      headers: {
        'Content-Type': 'application/pdf',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
      },
    });
  });

  await login(page);
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
    'content',
    csp,
  );
  await withMock(
    page,
    (m, scheme) => {
      // As tauri-api.ts outputUrl on Windows: the output ID in the scheme's path.
      (m as unknown as { pdfUrl: (p: string) => string }).pdfUrl = (p) =>
        `${scheme}/${encodeURIComponent(p)}`;
    },
    SCHEME,
  );
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuPick(
    page,
    '[data-action="exam-menu"]:not([data-kind="summary"])',
    'Rapport genereren',
  );
  const viewer = page.frameLocator('.rapport-pdf-frame');
  await expect(viewer.locator('canvas').first()).toBeVisible();
  expect(served.length).toBeGreaterThan(0);
  // pdf.js renders pages lazily; scroll through them so every font and glyph is used.
  const pages = viewer.locator('.page-wrap');
  const count = await pages.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i++) {
    await pages.nth(i).scrollIntoViewIfNeeded();
    await expect(pages.nth(i).locator('canvas')).toBeVisible();
  }
  // Proves "nothing more is logged": pdf.js reports font and glyph problems while it draws and
  // loads fonts. Every page's render has finished (the viewer marks its canvas with the scale)
  // and the viewer's fonts are loaded (review 1.0 m61: positive markers, no fixed wait).
  await expect(
    viewer.locator('.page-wrap canvas:not([data-scale="stale"])[data-scale]'),
  ).toHaveCount(count);
  await viewer.locator('body').evaluate(async () => {
    await document.fonts.ready;
    // Then what is queued in the viewer has run (as helpers.ts flushTasks).
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))),
    );
  });
  expect(errors).toEqual([]);
  expect(warnings).toEqual([]);
});

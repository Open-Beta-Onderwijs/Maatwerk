// SPDX-License-Identifier: AGPL-3.0-or-later

// Visual regression of every screen and modal on the mock build (tiny
// fixture), for refactors that must not change the look (Step 3a: inline
// styles -> CSS classes).
//
// Local (project "visual", all three looks, exact): the baseline images are
// machine-specific and not committed.
//
//   npm run test:visual -- --update-snapshots   # baseline before the change
//   npm run test:visual                         # compare after the change
//
// CI (projects "visual-ci-chromium" / "visual-ci-webkit", step 16b): the light
// look only, baselines per CI platform committed in e2e/visual-baselines/, a
// small tolerance for runner antialiasing. New baselines come from the CI run
// "update visual" (docs/testing.md), never from a local machine.

import { expect, test, type Page } from '@playwright/test';
import { viewSettled } from './helpers';
import { VIEWS, openView } from './views';

/**
 * Lazy tabs and averages are read after the modal opens: wait until no skeleton is left, the
 * fonts and images are loaded and what is queued has run (review 1.0 m61: no fixed wait).
 * `toHaveScreenshot` then also waits for two equal screenshots in a row.
 */
async function settle(page: Page): Promise<void> {
  await viewSettled(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) => (img.complete ? null : img.decode().catch(() => null))),
    );
  });
}

// Tall window: modals show most of their content without scrolling.
test.use({ viewport: { width: 1280, height: 2000 } });

// Light/blauw (the default, no suffix), dark, and yellow (the contrast edge
// case: dark text on the accent). Set through the dev theme menu's storage key.
const LOOKS = [
  { suffix: '', look: null },
  { suffix: '--dark', look: { theme: 'dark', accent: 'blauw' } },
  { suffix: '--geel', look: { theme: 'light', accent: 'geel' } },
] as const;

for (const { suffix, look } of LOOKS) {
  for (const view of VIEWS) {
    test(`${view.name}${suffix}`, async ({ page }, info) => {
      const ci = info.project.name.startsWith('visual-ci');
      test.skip(ci && look !== null, 'CI compares the light look only');
      if (look)
        await page.addInitScript(
          (v) => localStorage.setItem('maatwerk.dev.look', v),
          JSON.stringify(look),
        );
      await openView(page, view);
      await settle(page);
      const opts = ci
        ? { animations: 'disabled' as const, maxDiffPixelRatio: 0.002 }
        : { animations: 'disabled' as const, maxDiffPixels: 0 };
      const file = `${view.name}${suffix}.png`;
      if (view.target === 'modal')
        await expect(page.locator('.dlg').last()).toHaveScreenshot(file, opts);
      else await expect(page).toHaveScreenshot(file, { ...opts, fullPage: true });
    });
  }
}

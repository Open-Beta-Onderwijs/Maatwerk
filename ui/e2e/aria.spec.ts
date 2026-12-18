// SPDX-License-Identifier: AGPL-3.0-or-later

// ARIA snapshots of every screen and modal on the mock build (decision 241, step 56): the
// accessibility tree (roles, names, text, states) of each view in `views.ts`, committed as YAML
// in `aria.spec.ts-snapshots/<view>.aria.yml`. They replace the pixel baselines: a step that
// changes a view updates that view's file on purpose; a diff in a view the step did not touch
// is a regression.
//
//   npm run test:e2e -w ui                                   # compare (also in test:e2e:webkit)
//   npm run test:e2e -w ui -- aria --update-snapshots=changed  # re-record the views you changed
//
// Pages: the whole body (top bar, navigation, the active screen; hidden screens are not in the
// tree). Modals: the top dialog box. Text that depends on the clock or the release (dates,
// version numbers) is a regex in the YAML (`/…/`), not a literal; Playwright writes most numbers
// as `\d+` itself (the grade numbers have their own goldens).
//
// Chromium and WebKit share the files: at step 56 both gave the same tree for every view.

import { expect, test } from '@playwright/test';
import { viewSettled } from './helpers';
import { VIEWS, openView } from './views';

for (const view of VIEWS) {
  test(`ARIA snapshot: ${view.name}`, async ({ page }) => {
    await openView(page, view);
    await viewSettled(page);
    const target = view.target === 'modal' ? page.locator('.dlg').last() : page.locator('body');
    await expect(target).toMatchAriaSnapshot({ name: `${view.name}.aria.yml` });
  });
}

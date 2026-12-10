// SPDX-License-Identifier: AGPL-3.0-or-later

// The screen catalogue (step 53b): numbered screenshots of every view for design reviews, on a
// mock build of the `school` fixture with real Typst renders (maatwerk-cli render-serve).
// Not a test and not in CI: `npm run catalogue -w ui` (docs/testing.md).

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'catalogue.spec.ts',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  // Per section: a hung page fails its section, the next one starts in a fresh worker.
  timeout: 10 * 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4174',
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    viewport: { width: 1500, height: 1500 },
    deviceScaleFactor: 1,
    // A step that waits for something that never comes fails (and is logged) instead of hanging.
    actionTimeout: 15_000,
  },
  webServer: {
    command:
      'npx vite build --mode mock --outDir dist-catalogue && ' +
      'npx vite preview --outDir dist-catalogue --port 4174 --strictPort',
    url: 'http://localhost:4174',
    env: { MAATWERK_FIXTURE: 'school' },
    reuseExistingServer: false,
    timeout: 300_000,
  },
});

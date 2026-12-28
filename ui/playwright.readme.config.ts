// SPDX-License-Identifier: AGPL-3.0-or-later

// The README screenshots (M1.1c, decision 23): the demo build (`--mode demo`, the `demo`
// fixture) at a fixed window size in the light look, with real Typst renders, into
// docs/images/readme/. Not a test and not in CI: `npm run readme:shots` after a UI change.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'readme-shots.spec.ts',
  workers: 1,
  reporter: 'list',
  timeout: 10 * 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4175',
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    colorScheme: 'light',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1.5, // sharp on a phone or a HiDPI screen
    actionTimeout: 15_000,
  },
  webServer: {
    command:
      'npx vite build --mode demo --outDir dist-readme && ' +
      'npx vite preview --outDir dist-readme --port 4175 --strictPort',
    url: 'http://localhost:4175',
    reuseExistingServer: false,
    timeout: 300_000,
  },
});

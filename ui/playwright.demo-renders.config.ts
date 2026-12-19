// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo's pre-renders (M1.1h, decision 42), as the README shots: the demo build (`--mode demo`, the `demo`
// fixture) with real Typst renders, into ui/src/demo/renders/. Not a test and not in CI:
// `npm run demo:renders` after a template or demo fixture change.

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: 'demo-renders.spec.ts',
  workers: 1,
  reporter: 'list',
  timeout: 15 * 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4175',
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    colorScheme: 'light',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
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

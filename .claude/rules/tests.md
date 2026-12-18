---
paths:
  - '**/tests/**'
  - '**/*.test.ts'
  - '**/*.test.mjs'
  - 'ui/e2e/**'
  - 'tools/fixtures/**'
  - 'tests/golden/**'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Tests

How the suites fit together: `docs/testing.md`.

- A bug gets a failing test first, then the fix.
- Fixtures are synthetic only (`tools/fixtures`, fixed seed). Never real names or data.
- Goldens (`tests/golden/`, the numbers golden, Typst goldens) are Maatwerk's regression tests.
  A golden changes only on purpose: ask the user, re-bless with the reason
  (`MAATWERK_BLESS=<why> MAATWERK_BLESS_IDS=<ids> cargo test …`) and repeat the reason in the
  commit message. The `reference` fields in golden files are history: leave them.
- ARIA snapshots (`ui/e2e`, `.aria.yml`): update them for the views the step changes only; a
  diff in another view is a regression to fix, not to re-record. Mask dates and versions.
- Visual review is the user's: `/design-round` and the catalogue before/after go to the
  scratchpad, nothing is committed.
- e2e runs on the mock build (`npm run test:e2e`), Chromium and WebKit; WebKit on Windows has
  known `dragTo` failures (`ROADMAP.md` intake, "WebKit on Windows").

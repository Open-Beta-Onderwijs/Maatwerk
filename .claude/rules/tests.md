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
- An approval covers what was shown. A golden or snapshot that changed further after the user's
  OK needs a new OK, with the new diff.
- After a change of the data model or a rule, check that the premises of the existing tests can
  still occur: a test whose set-up is no longer possible, or that compares a field that is gone,
  cannot fail. See a rewritten test fail against broken code before you trust it.
- A layout also holds in a wide font, as the one of CI on Linux: test it so. A test never looks during an
  animation or before the start page is there: wait for the end state (M6.3, M6.4, M6.5).
- Visual review is the user's: `/design-round` and the catalogue before/after go to the
  scratchpad, nothing is committed.
- e2e runs on the mock build (`npm run test:e2e`), Chromium and WebKit; three drag-and-drop tests
  of the PO projectgroepen (`dragTo`) always fail in WebKit on Windows and pass in CI on macOS and Linux (user,
  2027-01-01). They are known, no finding: do not investigate or ask. Any other WebKit failure is one. In `po.spec.ts`:
  "Willekeurig indelen, …" and "grades from the category scores; …"; in `po-grading.spec.ts`: "a student who changes
  projectgroep …". See `ROADMAP.md` intake, "WebKit on Windows".

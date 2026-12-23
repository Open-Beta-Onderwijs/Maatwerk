<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.5: numbers approved, step finish)
Branch: `step/M3.5-kop-en-filters`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

## Step M3.5: Header and filters on Leerlingen, Groepen and Toetsen

Plan: `PLAN.md` section 4, "M3.5" (sub-tasks a-d, size M). Branched from the M3.4 branch (`79a50d8c`)
without waiting for PR #28 (user, 2026-12-23). #28 is merged: `step-M3.4` is tagged on `fd8f7f7f` and
`origin/main` is merged in.

- [x] Start: baseline lint, typecheck, links, knip, SPDX, `npm test` and the e2e tests (Chromium) green; the
      Rust checks are taken over from the gate of M3.4 (the same commit).
- [x] a. `shell/filter-bar.ts` split into state, drawer and bar (`2629c78c`), no ARIA snapshot changed.
- [x] b. Header D: one row on the three tabs, admin views too (`29900784`).
- [x] c. Filters: radios per tab, "Leerlingen zonder groep", Soort resultaat (`8eec63b8`); "Eigen …" as a
      chip in its own commit after it. Data folder untouched: `filtersByUser.<user>.tabs` in
      `<userData>/session.json` (M3 decision 73).
- [x] **Stop 1:** approved by the user (2026-12-23, M3 decisions 103, 104): the design, the choices built on
      the way and re-recording three ARIA snapshots.
- [x] The class results in the rapport follow the groups of the exam (M3 decision 102). Numbers approved by
      the user (2026-12-23, M3 decision 105): `docs/notes/M3.5-rapport-numbers.md`. No golden differs.
- [ ] d. `/step-finish`.

**Next action:** `/step-finish`: e2e, review, triage, gate, exe, PR.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

None. The tie rule of the "beste 10%/20%" lines stays (user, 2026-12-23, M3 decision 105).

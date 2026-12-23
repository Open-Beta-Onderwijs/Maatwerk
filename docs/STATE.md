<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.5: stop 1 approved)
Branch: `step/M3.5-kop-en-filters`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

## Step M3.5: Header and filters on Leerlingen, Groepen and Toetsen

Plan: `PLAN.md` section 4, "M3.5" (sub-tasks a-d, size M). Branched from the M3.4 branch (`79a50d8c`)
without waiting for PR #28 (user, 2026-12-23): `main` is merged in once #28 is merged, and
`step-M3.4` is tagged then.

- [x] Start: baseline lint, typecheck, links, knip, SPDX, `npm test` and the e2e tests (Chromium) green; the
      Rust checks are taken over from the gate of M3.4 (the same commit).
- [x] a. `shell/filter-bar.ts` split into state, drawer and bar (`2629c78c`), no ARIA snapshot changed.
- [x] b. Header D: one row on the three tabs, admin views too (`29900784`).
- [x] c. Filters: radios per tab, "Leerlingen zonder groep", Soort resultaat (`8eec63b8`); "Eigen …" as a
      chip in its own commit after it. Data folder untouched: `filtersByUser.<user>.tabs` in
      `<userData>/session.json` (M3 decision 73).
- [x] **Stop 1:** approved by the user (2026-12-23, M3 decisions 103, 104): the design, the choices built on
      the way and re-recording three ARIA snapshots.
- [ ] The class results in the rapport follow the groups of the exam (M3 decision 102): built and
      committed locally, **not pushed**, awaiting the user's OK on the before/after table in
      `docs/notes/M3.5-rapport-numbers.md` (examples: `target\rapport-M3.5\`). No golden differs.
- [ ] d. `/step-finish`.

**Next action:** the user's approval of the rapport's before/after table (question 1 below). Then
`/step-finish` for M3.5: it re-records the three snapshots; its PR comes after #28 is merged.

Gotchas:

- Three ARIA snapshots are red until `/step-finish` re-records them (approved, M3 decision 103; only these):
  `exam-menu`, `user-menu-teacher`, `user-menu-admin`.
  `npx playwright test aria --project=chromium -g "exam-menu|user-menu" --update-snapshots=changed`
- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- `target\release\maatwerk.exe` is the M3.4 build that the user may still try: no `build:exe`, no
  `cargo clean` until PR #28 is merged.

## Open questions

1. The class results in the rapport: are the numbers in `docs/notes/M3.5-rapport-numbers.md` OK? With it:
   a student outside the groups gets no "beste 10%/20%" line (built so).
2. The "beste 10%/20%" rule with ties (same note, options A-C). Recommended: A, leave it as it is.

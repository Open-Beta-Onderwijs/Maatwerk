<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.5: stop 1)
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
- [ ] **Stop 1:** `target\catalogue-M3.5\compare.html` (before = M3.4, `79a50d8c`) and `target\screens-M3.5\`
      wait for the user.
- [ ] After stop 1: the class results in the rapport follow the groups of the exam (M3 decision 102).
      First a before/after table for the user's OK, then the change; goldens only after that OK.
- [ ] d. `/step-finish`.

**Next action:** the user's answer at stop 1 (questions below).

Built as a proposal, awaiting the user (not decided; each is easy to change):

1. "Eigen toetsen" (groepen, leerlingen) is a chip and goes with Wis filters, as in mock 133; decision
   144 of 1.0 kept it out. Own commit.
2. Jaarlaag stays shared by all tabs, as in 1.2; Schoolsoort, Vak, Eigen and Soort resultaat are per tab.
   Wis filters clears its own tab and Jaarlaag.
3. After the update Schoolsoort and Vak start at "Alle"; Eigen is taken over from 1.2.
4. A "Havo / vwo" group is a choice of its own and not under "Havo" or "Vwo", as its heading in M3.6.
5. Vak on Leerlingen: a student with groups by the vak of those groups, one without by the jaarlaag.
6. "Alle" also shows groups and students without a schoolsoort; 1.2 never showed them.
7. The admin's group "Vak" on Groepen is called "Sectie", as the vakken of the sectie are "Vak" now.
8. Periode stays at the bottom on Toetsen (user, 2026-12-10); the mock does not have it.

Gotchas:

- Three ARIA snapshots are red until the user decides (question 1): `exam-menu`, `user-menu-teacher`,
  `user-menu-admin`. e2e in CI fails on them.
- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- `target\release\maatwerk.exe` is the M3.4 build that the user may still try: no `build:exe`, no
  `cargo clean` until PR #28 is merged.

## Open questions

1. Re-record the ARIA snapshots `exam-menu`, `user-menu-teacher` and `user-menu-admin`? They are not in the
   plan's list of views, but show the new header and filters behind the menu; nothing else differs.
   Recommended: yes. `npx playwright test aria --project=chromium -g "exam-menu|user-menu" --update-snapshots=changed`

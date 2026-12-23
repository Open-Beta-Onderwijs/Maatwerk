<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.5: started)
Branch: `step/M3.5-kop-en-filters`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

## Step M3.5: Header and filters on Leerlingen, Groepen and Toetsen

Plan: `PLAN.md` section 4, "M3.5" (sub-tasks a-d, size M). Branched from the M3.4 branch (`79a50d8c`)
without waiting for PR #28 (user, 2026-12-23): `main` is merged in once #28 is merged, and
`step-M3.4` is tagged then.

- [x] Start: baseline lint, typecheck, links, knip, SPDX, `npm test` and the e2e tests (Chromium) green; the
      Rust checks are taken over from the gate of M3.4 (the same commit).

**Next action:** sub-task a.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- `target\release\maatwerk.exe` is the M3.4 build that the user may still try: no `build:exe`, no
  `cargo clean` until PR #28 is merged.

## Open questions

1. Review M3.4 M2: must the class numbers in the rapport (class result per question, top 10/20,
   histogram) follow the groups of the exam too? Before/after table in `docs/reviews/M3.4.md`;
   recommended: yes.

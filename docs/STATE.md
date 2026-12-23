<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.6: extra sub-tasks)
Branch: `step/M3.6-categorieen`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`.

## Step M3.6 (2026-12-23): Categories, Leerlingen per group and verzamelkaarten

Plan: `PLAN.md` section 4, "M3.6" (size L). Started from `main` after the merge of #29; tag `step-M3.5`.

Baseline: lint, typecheck and `npm test` run here. The rest (fmt, clippy, cargo test, e2e) is taken over
from the CI of #29, which ran on the same code.

- [x] `school` fixture (M3 decision 106).
- [x] Combined vakken (M3 decision 109).
- [x] Rapport by the groups (M3 decision 108).
- [x] Group name and leeradvies on the rapport (M3 decision 110).
- [x] a. Category headings.
- [ ] b. Leerlingen per group.
- [ ] c. Verzamelkaarten over combinations.
- [ ] Stop 1: the numbers (`docs/notes/M3.6-numbers.md`).
- [ ] Stop 2: the look. Then d.

**Next action:** the first open box.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1. (User, saved for M3.7) What looked wrong in the groups of `demo`? All 756 toetsen there have exactly the
   groups they were made for.

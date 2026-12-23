<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.5: step finish)
Branch: `step/M3.5-kop-en-filters`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`.

**Next:** the user merges the PR of M3.5. Then the next step of `PLAN.md`, M3.6; `/next-step` tags
`step-M3.5` first.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS").
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

1 and 2 are from the review of M3.5 (`docs/reviews/M3.5.md`, `ROADMAP.md` intake); neither blocks the merge.

1. **M1, numbers:** should a student of another jaarlaag in a chosen group count in the class results of the
   rapport, as on the card? Recommended: yes, after a before/after table.
2. **m1:** may the rapport take the group name, and with it the leeradvies of an exam of several vakken, from
   the exam's own groups first? Recommended: yes.
3. (User, 2026-12-23, being considered) A separate look at the sample data of the `school` and `demo` fixtures.

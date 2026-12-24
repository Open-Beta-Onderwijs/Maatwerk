<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-24 (M3.7 finished, its PR open; Stop 2 not done)
Branch: `step/M3.7-demo-ci-release`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where). The finished steps
of M3: `docs/archive/M3/state/`.

Current step: none. M3.7 was the last step of M3 (`docs/archive/M3/state/M3.7.md`).

**Next actions,** in this order:

1. **Stop 2 of M3.7, not done:** the user checks 1.3 on a copy of real data, before the merge. The short list is
   in `docs/manual-test.md`, "Migration to 1.3".
2. The user merges the PR of M3.7 with a merge commit.
3. The release of 1.3.0: a green `main` run on that commit, the tag `v1.3.0`, the draft, publishing
   (`docs/release.md`, sections 3 and 4). The release date is 24 december 2026, in
   `ui/src/changelog/wat-is-nieuw.md` only: on another day, change it there before the merge.
4. `/milestone-closeout`.

Gotchas:

- The macOS CI job may get no runner, or fail on `driver_reports_external_writes_but_not_own_writes`
  (`ROADMAP.md` intake "Flaky watcher test on macOS"): before the tag, re-run the failed job of the `main` run,
  or the tag builds everything itself.
- The first real test of the tag run is the tag `v1.3.0` itself.

## Open questions

- Should the draft release wait for the policy job (`ROADMAP.md` intake, M3.7 n1)? Not needed for 1.3.0.

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.2: PR open, stops 2 and 3 open)
Branch: `step/M3.2-migration`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

**Current step:** M3.2 (Migration to 1.3 and vakcodes everywhere). Sub-tasks a-g are done, the PR
is open. **Stops 2 and 3 wait for the user: neither is approved yet.** What was done and what to
check: `docs/archive/M3/state/M3.2.md`; the review: `docs/reviews/M3.2.md`.

**Next action:** the user's checks, before the merge:

1. Stop 2: `target\release\maatwerk.exe` on a copy of real data (M-MIG13-1 to 3 of
   `docs/manual-test.md`).
2. Stop 3: the catalogue before/after, `target\catalogue-M3.2\compare.html`.

Both fine: the user merges the PR. Something wrong: fix it on this branch first. After the merge:
`/next-step` for M3.3 (it tags `step-M3.2`).

The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
`config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.

On this PC the full Rust tests in the background were stopped once for low memory: run them per
package with `-j 3`.

Note for M3.3: the mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie
under "Meer tonen"; the beroepsgerichte vakken belong there too.

## Open questions

1. Stop 2: does the migration on a copy of real data look right (the screen, the number list, the
   app after it)?
2. Stop 3: are the changed views right?
3. Review m6: where does the app show the notices of the migration (`ROADMAP.md` intake)?
4. The klaar screen says that the new numbers are in the rapport; no rapport prints one (M3 decision
   81). Change the text?

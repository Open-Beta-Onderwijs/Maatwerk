<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.3 in progress)
Branch: `step/M3.3-instellingen-vakken-secties`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

**Current step:** M3.3 (Instellingen and login for vakken and secties). Plan: `PLAN.md` section 4,
"M3.3" (sub-tasks a-j, size L).

- [x] Start (2026-12-23): PR #26 is merged (`eb766f88`, tagged `step-M3.2`); stops 2 and 3 of M3.2 are
      OK. Branched from `main`; the baseline gate is green.
- [x] Follow-ups of M3.2 (M3 decisions 87-89): the notices with their number on the done screen and in
      the list, also later in Instellingen › Snapshots; the text without the rapport; the vakken on an
      opdracht card end in a count.

- [x] The four opening questions are answered (user, 2026-12-23): M3 decisions 90-93.
- [x] a. Spec: `docs/design/README.md` 4.20.

**Next action:** the sub-tasks b-i, then stop 1.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- The mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie under "Meer
  tonen"; the beroepsgerichte vakken belong there too (M3 decision 33).

## Open questions

None.

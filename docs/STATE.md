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
- [x] Core: the locks on vakken and secties, and the renumbering after a changed combination
      (`renumber.rs`, M3 decision 90): list, confirmation, a fresh list when the data changed, "Nummers
      herstellen" after an interruption.
- [x] b-h: Instellingen › Vakken, Secties and Combinatievakken / -groepen, groups without a vak, the login,
      the vak chips per sectie, the RTTI-uitleg per vak.
- [x] i. 55b.1: no raw error text.
- [x] Prepared for stop 1: `target/catalogue-M3.3/compare.html` (voor/na) and `target/screens-M3.3/` (light
      and dark, also the toetsnummers list, which the catalogue lacks).

- [x] Stop 1 (user, 2026-12-23): the design, the visible differences from the mocks and the choices
      below are OK (M3 decision 95). The badges of exams of other school years can show the new
      letters: put to the user as well, no objection.
- [x] The trend rule (user, 2026-12-23, M3 decision 94): `trend.rs`, `docs/notes/M3.3-numbers.md`.

**Next action:** `/step-finish` (j): review, triage, gate, PR.

The choices of stop 1:

- Giving a group with students its missing vak asks for confirmation, since it is then fixed.
- The last chosen vak of the own sectie cannot be turned off in an observatie or opdracht; a sectie with one
  vak has it chosen in a new opdracht.
- A vak ticked in the vakcodetabel is removed with ⋮ › Verwijderen, not by unticking it.
- Extending a combination: remove it first, then make the larger one.

M3 decision 39 (no Schoolsoort filter with one schoolsoort) is left to M3.5, with the filters.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- The mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie under "Meer
  tonen"; the beroepsgerichte vakken belong there too (M3 decision 33).

## Open questions

None.

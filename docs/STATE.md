<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.3 waits for the answers to its opening questions)
Branch: `step/M3.3-instellingen-vakken-secties`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

**Current step:** M3.3 (Instellingen and login for vakken and secties). Plan: `PLAN.md` section 4,
"M3.3" (sub-tasks a-j, size L).

- [x] Start (2026-12-23): PR #26 is merged (`eb766f88`, tagged `step-M3.2`); stops 2 and 3 of M3.2 are
      OK. Branched from `main`; the baseline gate is green.
- [x] Follow-ups of M3.2 (M3 decisions 87-89): the notices with their number on the done screen and in
      the list, also later in Instellingen › Snapshots; the text without the rapport; the vakken on an
      opdracht card end in a count.

**Next action:** wait for the user's answers to the questions below; put them in `PLAN.md` as
decisions, then start sub-task a. No sub-task of M3.3 has started.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.
- The mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie under "Meer
  tonen"; the beroepsgerichte vakken belong there too (M3 decision 33).

## Open questions

1. **A combination changed after the migration.** The sectie can add or remove a combinatievak or
   combinatiegroep later (sub-task d). That merges or splits categories, so existing numbers can
   clash: V401 and G401 would both become VG401. What happens to the exams that exist?
   - (a) After a list of old and new numbers and a confirmation, the affected exams of the current
     school year get new numbers, in the order of M3 decision 68. **Recommended.**
   - (b) Existing numbers stay; only new exams follow the new combination. Two exams can then look
     as if they have the same number.
   - (c) The change is refused as long as the current year has exams in those categories.

   With each option, a combination that an exam shares between its groups cannot be removed, with the
   reason (M3 decision 62).

2. **Changing a vak from the vakcodetabel.** The mocks show jaarlagen and badge letter in Secties, but
   not where the admin changes them.
   - (a) ⋮ › Bewerken in Instellingen › Vakken, in the dialog of Eigen vak, with name and code
     locked. **Recommended.**
   - (b) In the sectie card of Instellingen › Secties.
3. **Removing a sectie.** M3 decision 70 is about vakken only, and the ⋮ menu in the mock has no items.
   - (a) Only an empty sectie can be removed: no vakken, no docenten and no score folders.
     **Recommended.**
   - (b) A sectie can never be removed, only renamed.
4. **The notice for groups without a vak** (M3 decision 63): where does the admin see it?
   - (a) A bar above the admin's Groepen list with the number of groups; it opens Groep bewerken.
     **Recommended.**
   - (b) On Instellingen › Vakken.

Settled by the plan, no answer needed: the admin also edits combinations (sub-task d; the mock says
only voorzitter and secretaris), with a choice of sectie first; the beroepsgerichte vakken are under
"Meer tonen" (M3 decision 33).

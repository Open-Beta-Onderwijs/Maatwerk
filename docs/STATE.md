<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-23 (M3.4 started)
Branch: `step/M3.4-toetsen-groepen-nummering` (worktree `C:\Users\Matthias\git\maatwerk-M3.4`)

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

M3.3 is merged (PR #27, 2026-12-23, tag `step-M3.3`): `docs/archive/M3/state/M3.3.md`,
`docs/reviews/M3.3.md`.

## Step M3.4: Exams: groups, badge, numbering

Plan: `PLAN.md` section 4, "M3.4" (sub-tasks a-d, size M). Started from the M3.3 branch (user,
2026-12-23); `origin/main` with the merge of #27 is merged in.

- [x] Start: `npm run knip` in `CLAUDE.md`, the cross-spawn update in the `ROADMAP.md` intake.
- [x] a. Groepen row.
- [x] Review M3.3 m3 and n2, answered by the user (M3 decisions 96, 97).
- [x] b. Only the chosen groups count.
- [x] c. The badge in two halves.
- [ ] Stop 1: `/numbers-diff` is ready (`docs/notes/M3.4-numbers.md`), awaiting the user's OK.
- [ ] Stop 2: catalogue before/after.
- [ ] d. `/step-finish`.

**Next action:** the user's answer on stop 1 and on the open questions; then stop 2.

Gotchas:

- The macOS CI job may fail on `driver_reports_external_writes_but_not_own_writes` (a late event for
  `config.json`; `ROADMAP.md` intake "Flaky watcher test on macOS"). On PR #25 a rerun passed.
- On this PC the full Rust tests in the background were stopped once for low memory: run them per
  package with `-j 3`.

## Open questions

Stop 1 (numbers):

1. Is it OK that only students of the chosen groups count in an exam's numbers? A student who left
   those groups keeps every grade on their own page.
2. An exam whose groups have students but no grades shows no numbers, even when others have grades.
   Recommended: keep. An exam whose groups have no students at all counts everyone.

Built provisionally by Claude, awaiting the user (recommended: keep each):

3. A PO group with students in a projectgroep cannot be unticked.
4. The Groepen row can also be changed in Verzamelkaart bewerken (not in the plan's list).
5. The group overview leaves out the exams that the group does not take, unless a student there has
   data for it (own commit `39434273`).
6. A PO also counts every student in a projectgroep.
7. Schoolsoort in a new toets or PO is one choice per category.
8. The modals keep their stacked fields; the mock has the labels on the left.
9. Step 2 of a new toets still shows Vak, without the Groepen row.
10. A new exam needs at least one group: Verder is off when no group fits.
11. The light half of the badge has darker text than the mock, for a contrast of 4.5:1.
12. The lock on RTTI-uitleg (M3 decision 96) is for own vakken only.

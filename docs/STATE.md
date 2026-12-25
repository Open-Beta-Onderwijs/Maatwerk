<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.4, format approved, decisions up to 117)
Branch: `step/M5.4-data-model`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Open questions

None.

## M5.4 Data model, rights and periodes (core)

Plan: `PLAN.md`, section M5.4. The branch starts from `130fc28b`, the head of `step/M5.3-onderwerpen`, whose PR #35 is
still open: the user wants M5.4 to start without waiting for the merge (2026-12-25). After the merge: tag the merge commit
`step-M5.3` and merge `origin/main` into this branch, no rebase. No new baseline gate: the full gate was green on
`130fc28b` the same day.

**Stop 1 is answered** (user, 2026-12-25, "All approved"): the format, the 11 choices and the two open questions of M5.3 are
decisions 104-117. Anything beyond `docs/reference/data-files-v3.md`, "Eindtermen en leerlijn (1.5)", is a new question.

**Done:**

- [x] Sub-task a: the format. Two tests that pin what a too old app does (`snapshots/tests.rs`, `auth/tests.rs`).
- [x] The answers in `PLAN.md`; the open points for M5.5-M5.10 stand in their sections there.
- [x] Decision 116 (A-havo 23 is "Extremen") and decision 115 (`docs/process/yearly-update.md`).

**Next action:** the version to 1.5.0 (decision 76), then sub-tasks b, c and d with the work list in
`docs/notes/M5.4-plan.md`.

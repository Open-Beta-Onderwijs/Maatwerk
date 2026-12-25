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

Plan: `PLAN.md`, section M5.4. The branch started from `130fc28b`, the head of M5.3. PR #35 (M5.3) is merged by the user as
`880740ef` and tagged `step-M5.3`; `origin/main` is merged into this branch (no rebase, no file changed). No new baseline
gate: the full gate was green on `130fc28b` the same day.

**After this step** (user, 2026-12-25): once the PR of M5.4 is open, M5.5 starts straight away from
`step/M5.4-data-model`, without waiting for the merge. After the merge: tag the merge commit `step-M5.4` and merge
`origin/main` into the M5.5 branch, no rebase.

**Stop 1 is answered** (user, 2026-12-25, "All approved"): the format, the 11 choices and the two open questions of M5.3 are
decisions 104-117. Anything beyond `docs/reference/data-files-v3.md`, "Eindtermen en leerlijn (1.5)", is a new question.

**Done:**

- [x] Sub-task a: the format. Two tests that pin what a too old app does (`snapshots/tests.rs`, `auth/tests.rs`).
- [x] The answers in `PLAN.md`; the open points for M5.5-M5.10 stand in their sections there.
- [x] Decision 116 (A-havo 23 is "Extremen") and decision 115 (`docs/process/yearly-update.md`).
- [x] The version is 1.5.0 (decision 76), no release and no tag.
- [x] Sub-tasks b and c in core: `crates/maatwerk-core/src/eindtermen/`, the raise in `rubrics::guard_write`, the restore in
      `snapshots.rs`, `validate/eindtermen.rs`, `locks/school.rs`, the schemas, the fixture `school`. In the UI: the types
      (`ui/src/domain/eindtermen.ts`), the longest code of an own vak, the lock on a vak with a list.

**Next action:** sub-task d: the six commands (`eindtermen_catalogus`, `eindtermen_lijst`, `leerlijn_lijst`,
`eindtermen_gebruik`, `eindtermen_wijzig`, `onderwerp_namen`) in `src-tauri` on top of `eindtermen::wijzig`, their rows in
`tests/rights/session-commands.json`, the bindings, the mock with its rights, `rights.md`, `edit-locks.md`. The rights in core
(`kind_of`, `check_json_write`, `check_school_write`) and their tests are done. Then the full checks. No /step-finish.

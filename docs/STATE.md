<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.4 at Stop 1; decisions up to 103)
Branch: `step/M5.4-data-model`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## Open questions

1. **Before M5.4 fixes the data model** (review M5.3 m7): the item numbers of an onderwerp are right for both examenjaren only
   while the two syllabi have the same numbers, as now. Which year holds once an item moves? Recommended: the newest
   syllabus, and the source line then names that year only (its words are approved in decision 90).
2. Review M5.3 m8: the same thing has another name in two lists. Recommended: "Maximum en minimum van een formule" (A-havo 23)
   and "Extremen" (A-vwo 36) get one name; the other two pairs stay (`docs/notes/M5.3-onderwerpen.md`, "Choices made").

## M5.4 Data model, rights and periodes (core)

Plan: `PLAN.md`, section M5.4. The branch starts from `130fc28b`, the head of `step/M5.3-onderwerpen`, whose PR #35 is
still open: the user wants M5.4 to start without waiting for the merge (2026-12-25). After the merge: tag the merge commit
`step-M5.3` and merge `origin/main` into this branch, no rebase. No new baseline gate: the full gate was green on
`130fc28b` the same day.

**The data format is not approved.** Until the user's explicit OK (Stop 1): no storage code, schema, fixture, `types.ts`,
`minAppVersion` or version number changes.

**Done:**

- [x] Sub-task a: the proposal, `docs/reference/data-files-v3.md`, section "Eindtermen en leerlijn (1.5)", with 11 choices.
- [x] Before the OK, nothing of the new format: two tests that pin what a too old app does (`snapshots/tests.rs`,
      `auth/tests.rs`), and the work list for sub-tasks b, c and d in `docs/notes/M5.4-plan.md`.
- [ ] **Stop 1: the user's OK on the format and the 11 choices.**

Open questions 1 and 2 above stay open; the proposal works with either answer.

**Next action:** wait for the user's answer. Then: the answers as decisions in `PLAN.md`, and the work list from the top.

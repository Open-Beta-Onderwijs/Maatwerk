<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.9: sub-tasks a to d are built; the new numbers wait for the user)
Branch: `step/M5.9-results-per-onderwerp`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## M5.9 Results per onderwerp in the Toetsoverzicht

Plan: `PLAN.md` section 4, M5.9; decisions 51, 52, 54-56, 75, 142-148. There is **no PR yet**.

PR #40 (M5.8) is merged by the user (`33e2047c`, 2026-12-27) and tagged `step-M5.8`; `main` is merged into this branch without content changes.

### Decided by the user (2026-12-27)

- Questions 1 to 7 of [the proposal](notes/M5.9-results-per-onderwerp.md): **a** for each, with its sections 3, 4 and 5 (decision 144).
- Question 9: the percentages and the order of the RTTI-verloop stay (decision 145).
- **The graphs of a groep show only what a groep takes** (decision 146), also in the groepsoverzicht. A student overview shows everything.
- Question 8: the table of [the RTTI-verloop before and after](notes/M5.9-numbers.md) is OK as shown (decision 147).
- In the groepsoverzicht only the graphs change; the tables Resultaten and Observaties keep such a column (decision 148).

### Done

- **The proposal of stop 1** (`docs/notes/M5.9-results-per-onderwerp.md`), with the functions for `maatwerk-grades` in section 5.
- **The RTTI-verloop of the Toetsoverzicht and the graphs of the groepsoverzicht** (decisions 142, 146, 148): `ui/src/domain/class-exams.ts` holds the
  rule. No grade function and no Rust changed. Tests: `exam-overview.test.ts`, `model.test.ts`, `overviews.spec.ts`. Manual tests M-TOE-18, M-GRP-5.
- **a. The grade functions** (`crates/maatwerk-grades/src/topics.rs`), every example of the note in `tests/golden/logic/onderwerpen.json`, grade rule 36.
- **b. The tab Onderwerpen** (`ui/src/modals/exam-overview/onderwerpen.ts`); what counts for a student is `ui/src/domain/onderwerp-resultaten.ts`. M-TOE-19.
- **c. The card "Toetsvragen met meer onderwerpen"** (`ui/src/screens/instellingen/telling-kaart.ts`), field `onderwerpTelling`. M-TOE-20.
- **d.** e2e (`onderwerp-resultaten.spec.ts`, `eindtermen.spec.ts`), ARIA snapshots of the touched views only, design spec 4.6 and 4.21, and part 2 of
  [the numbers](notes/M5.9-numbers.md): the new numbers, with the existing ones identical.

### Not approved

- The new numbers of the results per onderwerp, as the app shows them (the note, part 2). The rules are (decision 144).
- The graphs of a groep that takes no toets itself are now empty (one groep in the test data, "2e nat"; the note, "Measured again").

### Questions for the user

1. **A klas made later in the year, of the same schoolsoort and vak** ("2e nat": havo/vwo, its students come from 2a and 2c). Its toetsen are taken by 2a to 2c, not by
   2e, so its graphs are empty. (a) Leave it; (b) a toets that a student brought along stays when it is for the schoolsoort and vak of the klas; a
   havo toets and wiskunde B still go. Recommended: (b): it follows the user's words, and the graphs of 2e nat are then as before. Built: (a).

### Provisional choices (Claude, tell the user)

For the graphs, see the note, "Choices by Claude". The main one: a toets without `groepen` (older data) is in the graph of a groep only when it is for all
schoolsoorten of the groep.

The graph of wiskunde in the bovenbouw no longer shows the other vakken of the sectie: that follows from the rule, but the user did not mention it.

For the tab and the card, see the note, part 2, "Choices by Claude".

### Not known

- The result of the user's tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12, 13 and 14) on a copy of real data: both PRs are merged, nothing was
  said about the tests. How fast the tab Opdrachten opens on a large folder was not measured.
- `target/release/maatwerk.exe` is still that of M5.8 (2026-12-27 00:08, `5fba07e4`), without the new graph. Ask the user before a new release build over it.

### Gate

2026-12-27, on `769e9132`; after it only this section: every check of `CLAUDE.md` is green, the Rust tests per package, e2e in Chromium 949 passed.
WebKit on this PC: 942 passed, 7 failed. Three are the known drag tests (`po-grading.spec:481`, `po.spec:313`, `po.spec:373`). The other four
(`dialog.spec:216`, `gecombineerde-vakken.spec:79`, `shell.spec:162`, `toets-bewerken.spec:131`) timed out on a click under load, as in the Gotchas of
`docs/archive/M5/state/M5.8.md`, and passed five times each when run again. No reviewer and no `/step-finish` yet.

### Next action

1. **Stop 2:** the user looks at the new numbers (the note, part 2) and answers the question above. Then `/step-finish`: gate, reviewer, PR.
2. M5.9 may run up to an open PR (user, 2026-12-27). **M5.10 does not start** without a new word of the user.

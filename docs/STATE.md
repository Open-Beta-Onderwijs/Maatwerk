<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.9 started: the user answered questions 1 to 7 and 9)
Branch: `step/M5.9-results-per-onderwerp`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## M5.9 Results per onderwerp in the Toetsoverzicht

Plan: `PLAN.md` section 4, M5.9; decisions 51, 52, 54-56, 75, 142-146. There is **no PR yet**.

PR #40 (M5.8) is merged by the user (`33e2047c`, 2026-12-27) and tagged `step-M5.8`; `main` is merged into this branch without content changes.

### Decided by the user (2026-12-27)

- Questions 1 to 7 of [the proposal](notes/M5.9-results-per-onderwerp.md): **a** for each, with its sections 3, 4 and 5 (decision 144).
- Question 9: the percentages and the order of the RTTI-verloop stay (decision 145).
- **The graphs of a groep show only what a groep takes** (decision 146), also in the groepsoverzicht. A student overview shows everything.

### Questions for the user

1. **Question 8: is the table of [the RTTI-verloop before and after](notes/M5.9-numbers.md) OK?** The user is reading a summary. It blocks only the merge.
2. **Decision 146 in the groepsoverzicht:** (a) only the graphs (RTTI-analyse, Cijferverdeling, Boxplot) leave the toets of the earlier class out, while the
   tables Resultaten and Observaties keep it; (b) the tables leave it out too. Recommended and built, provisionally: (a), as the year average of the
   student still counts that grade.

### Done

- **The proposal of stop 1** (`docs/notes/M5.9-results-per-onderwerp.md`), with the functions for `maatwerk-grades` in section 5.
- **The RTTI-verloop** (decision 142): `ui/src/domain/class-exams.ts` holds the rule, for the groepsoverzicht and the Toetsoverzicht. No grade function
  and no Rust changed. Failing tests first: `exam-overview.test.ts`, `overviews.spec.ts`. Manual test M-TOE-18.

### Not approved

- The new numbers of the results per onderwerp, as the app shows them. The rules are (decision 144).
- The numbers of the RTTI-verloop (question 8). The rule itself is the user's (decisions 142 and 146).

### Provisional choices (Claude, tell the user)

All in the RTTI-verloop, copied from the groepsoverzicht (the note, "Choices by Claude"):

1. A toets that none of the groepen takes stays when a student of them has data for it (somebody who changed class). One such student brings the
   havo toetsen back into the graph of a havo/vwo klas. Without this exception the two graphs would differ.
2. A toets without `groepen` (older data) stays for every class of its vak and jaarlaag.
3. A toets also stays when a groep takes only its herkansing or inhaal.
4. An open toets without a groep shows every toets of the jaarlaag, as before.

The graph of wiskunde in the bovenbouw no longer shows the other vakken of the sectie: that follows from the rule, but the user did not mention it.

**Left for after the answers: the card "Toetsvragen met meer onderwerpen"** (sub-task c). Its field `onderwerpTelling` is approved (decision 117), and
the rights and the mock know it, so it can be built at once; but until the numbers exist it is a choice that does nothing, and questions 1 and 2 can
change its text.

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

1. The rule of decision 146 in both overviews, with its tests, and the numbers note measured again.
2. Sub-task a: `topic_results` and the others in `maatwerk-grades`, every example of the note first as a failing test; WASM; `grade-rules.md`.
   Then b (the tab), c (the card), d. The table of the new numbers goes into `docs/notes/M5.9-numbers.md` as part 2 (stop 2).
3. M5.9 may run up to an open PR (user, 2026-12-27). **M5.10 does not start** without a new word of the user.

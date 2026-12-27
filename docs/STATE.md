<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.9 started: the RTTI-verloop is built, seven questions wait for the user)
Branch: `step/M5.9-results-per-onderwerp`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## M5.9 Results per onderwerp in the Toetsoverzicht

Plan: `PLAN.md` section 4, M5.9; decisions 51, 52, 54-56, 75, 142, 143. There is **no PR yet**.

PR #40 (M5.8) is merged by the user (`33e2047c`, 2026-12-27) and tagged `step-M5.8`; `main` is merged into this branch without content changes.

### Questions for the user

Seven about the numbers. The examples stand in [the proposal](notes/M5.9-results-per-onderwerp.md), section 2; "rest fine" also
covers its sections 3 (what follows from earlier decisions) and 4 (six small choices). Recommended is always **a**.

1. A question linked to a **whole subdomein**: (a) counts only in the total of the subdomein, on a line of its own; (b) at every onderwerp in it.
2. Linked to a **whole subdomein and an onderwerp in it**: (a) two parts, so half each; (b) the onderwerp gets everything.
3. A **havo/vwo class**: the points are divided over (a) the onderwerpen in the student's own list; (b) all onderwerpen of the question.
4. An onderwerp of both lists while the question holds **only the id of one**: (a) counts for havo and vwo, as the picker shows; (b) only for that one.
5. An exam of **wiskunde A and C**: a student counts (a) only in the vak of their own class; (b) in both.
6. An **unknown onderwerp**: (a) keeps its part, on the line "Onbekend onderwerp"; (b) is ignored.
7. **"2 vragen"** next to an onderwerp: (a) all normal questions of the exam with it; (b) only those that have a score.

Two about the graph:

8. **Is the table of [the RTTI-verloop before and after](notes/M5.9-numbers.md) OK?** Needed before the merge. Recommended: yes. In 934 of 934 comparable
   toetsen of the test data the graph now has the same toetsen as that of the groepsoverzicht; no percentage of a toets that stays changed.
9. **The percentages and the order in this graph stay as they were:** (a) keep: all students of the groepen of each toets, the original poging, by toetsnummer;
   (b) as in the groepsoverzicht: only the students of the open toets's groepen, the poging that counts, by periode. Recommended: (a); it is a
   change of numbers that nobody asked for.

An answer such as "3b, rest fine" is enough.

### Done

- **The proposal of stop 1** (`docs/notes/M5.9-results-per-onderwerp.md`), with the functions for `maatwerk-grades` in section 5.
- **The RTTI-verloop** (decision 142): `ui/src/domain/class-exams.ts` holds the rule, for the groepsoverzicht and the Toetsoverzicht. No grade function
  and no Rust changed. Failing tests first: `exam-overview.test.ts`, `overviews.spec.ts`. Manual test M-TOE-18.

### Not approved

- The special cases (questions 1 to 7), and with them every change of `maatwerk-grades`, the tab Onderwerpen and any new number.
- The numbers of the RTTI-verloop (question 8). The rule itself is the user's (decision 142).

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

1. Get the answers to questions 1 to 9 and record them as decisions in `PLAN.md` (144 and on), with the date.
2. Then sub-task a: `topic_results` and the others in `maatwerk-grades`, every example of the note first as a failing test; WASM; `grade-rules.md`.
   Then b (the tab), c (the card), d. The table of the new numbers goes into `docs/notes/M5.9-numbers.md` as part 2 (stop 2).
3. M5.9 may run up to an open PR (user, 2026-12-27). **M5.10 does not start** without a new word of the user.

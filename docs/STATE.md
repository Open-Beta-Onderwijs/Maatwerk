<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.1 done, PR 51 waits for the user)
Branch: `step/M6.1-maintenance`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: none. M6.1 is done ([its STATE](archive/M6/state/M6.1.md), [review](reviews/M6.1.md)). M5 is released (1.5.0, 2026-12-28) and closed out (tag `closeout-M5`). M6.2 starts with stop 1, the rules and the data format.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

**Next action** (user, 2026-12-31): M6.2, the next step of `PLAN.md`, starts straight away from `step/M6.1-maintenance` (PR 51), without waiting for the merge.
After the merge of M6.1: tag the merge commit `step-M6.1` and merge `origin/main` into the branch of M6.2, no rebase.
Of stop 1 of M6.2 one question is answered (M6 decision 70, a 1.5 app); the rules and the table of the data format still need the user's OK.

## Open questions

- **A student in two groepen of one toets** (found in M6.1, an older bug): the two rows in Scores invoeren do not follow each other, and an input over a
  stale value is not saved. `ROADMAP.md` intake, "Robustness and performance". It touches grade numbers (`berekend`), so: fix it in M6.3, or earlier?
- **Choices of M6.1 by Claude, not yet approved:** the perf build has its own identifier and settings folder; `tools/perf/folder.mjs` and two options of
  `measure.mjs` stay, to measure again; M3.3 m4 is parked, not fixed; the slow first visit of Opdrachten and Instellingen is an intake item; while
  Opslaan runs, the page of Instellingen takes no edits (review M6.1 M1).
- **Manual tests not run** (user, 2026-12-31): M-SYNC-8, M-SYNC-9, M-TOE-16, M-OPD-13, M-DEMO-1 and M-DEMO-2 (`docs/manual-test.md`). They stay open; the
  list is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

- **The planning of M7:** `FUTURE_PLAN.md`, decisions F7, F18 and the parts of F3, F11 and F15 marked "tell the user".
- **The planning of M8:** `FUTURE_PLAN.md`, decisions G4, G7, G16, G19, G21 and the parts of G9, G14, G20 and G22 marked "tell the user".
- **The planning of M9:** `FUTURE_PLAN.md`, decisions H3, H4, H6, H8, H9, H16, H19 to H25, the parts of H15 and H18 marked "tell the user".

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".

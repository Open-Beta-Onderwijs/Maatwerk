<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.2, stop 1 waits for the user)
Branch: `step/M6.2-rules-and-data`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: M6.2. M6.1 is done ([its STATE](archive/M6/state/M6.1.md), [review](reviews/M6.1.md)), PR 51 waits for the merge. M5 is released (1.5.0, 2026-12-28) and closed out (tag `closeout-M5`).

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## M6.2 Rules and data

Plan: `PLAN.md`, "M6.2 Rules and data". The branch starts from `step/M6.1-maintenance` at `2959ce39`, the open PR 51 (user, 2026-12-31: do not wait for the
merge). Do not push to that branch. **After the merge of PR 51:** tag the merge commit `step-M6.1`, push the tag, and merge `origin/main` into this branch, no rebase.

**Baseline** (2026-12-31): the full local gate passed at `0b5c8f32`, and only docs commits came after it. So here only lint, links and the tests of `maatwerk-grades`
ran; all green.

**Done**

- A subagent does not wait for CI any more (user, 2026-12-31): `docs/process/remote-session.md`.
- Stop 1, the note [M6.2-rules.md](notes/M6.2-rules.md): the open rules with examples and the exact data format. The approved table of `PLAN.md` came out the
  same. No code, no version bump.

**Waiting for the user: stop 1.** Eighteen questions in section 1 of the note, each with a recommendation (a). "1b, rest fine" is a complete answer. Rules: 1 limits of
the fields, 2 bonus above full marks, 3 no normal points, 4 "Voldoende vanaf" without bonus, 5 a damaged norm, 6 averages and trend, 7 a herkansing with
another number of marks, 8 which poging gives the levels, 9 one mark to two with overwritten cijfers, 10 another class, 11 a level the toets does not have, 12 two
classes or none, 13 SD and histogram, 14 the average of the jaarlaag. Data format: 15 the fields, 16 the place of "Staat voorop", 17 the moment of
`minAppVersion`, 18 two fields that the plan did not name.

**Next action:** wait for the OK on both halves. Then record the answers as decisions in `PLAN.md` (from 71 on), correct the data-format table of M6.2 there, and start
sub-task a (version 1.6.0 first, decision 67).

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

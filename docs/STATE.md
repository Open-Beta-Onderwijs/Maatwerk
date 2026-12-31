<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.3 started; M6.2 waits for stop 2)
Branch: `step/M6.3-toets-windows`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: M6.3, below. M6.2 is built and reviewed ([its STATE](archive/M6/state/M6.2.md), [review](reviews/M6.2.md)); PR 52 is open and waits for
stop 2. M6.1 is done ([its STATE](archive/M6/state/M6.1.md), [review](reviews/M6.1.md)), tag `step-M6.1`. M5 is released (1.5.0, 2026-12-28).

## M6.3 Toets windows and Scores invoeren

Plan: `PLAN.md`, "M6.3 Toets windows and Scores invoeren". The user decided on 2026-12-31 to start before the merge of M6.2.

**Based on the open PR 52** (`step/M6.2-rules-and-data` at 85996379). Nothing of M6.3 goes to that branch. After its merge: tag the merge commit `step-M6.2`,
merge `origin/main` into this branch, no rebase.

**Baseline** (2026-12-31): the full gate passed in M6.2 on the same code (7c5d046a, only docs after it). Here lint, typecheck and links ran: green.

**Done**

- Nothing yet.

**Next action:** sub-task a, split `showExamEditor`.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## Open questions

- **Stop 2 of M6.2:** the user's OK on parts 1 and 2 of [M6.2-numbers.md](notes/M6.2-numbers.md); part 3 is approved (M6 decision 93). **No merge of PR 52
  before their explicit OK.**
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

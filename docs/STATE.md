<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-02 (close-out of M6)
Branch: `chore/M6-closeout`

**Current step: none.** Phases 1-2, M1, M2, M3, M5 and M6 are history: `docs/archive/` (`README.md` says what is where).

M6 is done: M6.1 to M6.5 are merged and tagged, and 1.6.0 was published on 2027-01-02. The user approved M6.5 as presented that day
([STATE of M6.5](archive/M6/state/M6.5.md), M6 decision 103).

## Now

The M6 close-out (`docs/process/milestone-closeout.md`) is finished up to its pull request, `chore/M6-closeout` into `main`. The user answered "All fine" on 2027-01-02 to the backlog, the
lessons and the points of M7 (M7 decisions 45, 49, 53, 57 and 60 to 63).

**Next action:** the user merges the pull request. Then `/next-step` for M7.1 (`PLAN.md`), which first sets the tag `closeout-M6` on the merge commit. M7.1 begins with six small items
that need no stop; its stop 1, the rules and the data format, comes before any other code.

M8 and M9 are planned ahead (2026-12-30) in `FUTURE_PLAN.md`. Do not start them: the M7 close-out moves M8 into `PLAN.md`, the M8 close-out M9. The design round of M9 is done.

## Open questions

- **Manual tests of 1.6: no result reported.** Before the release the user said they would run them later (2027-01-02). The ten that matter most are at the top of
  `docs/manual-test.md`, on a copy of real data. Of M6.1: M-TOE-29 to 32 and M-BEH-5; of M6.2: M-TOE-33; of M6.3: M-TOE-34 to 37 and M-GRP-7; of M6.4: M-TOE-38 to 41, M-GRP-8, M-LLN-12 and M-CARD-6; of M6.5:
  M-TOE-42 to 45, M-TAX-1 to 3, M-DEMO-3 and M-SYNC-10.
- **Manual tests not run** (user, 2026-12-31): M-SYNC-8, M-SYNC-9, M-TOE-16, M-OPD-13, M-DEMO-1 and M-DEMO-2 (`docs/manual-test.md`). They stay open; the
  list is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

- **M7, four choices from the check against M6:** `PLAN.md`, decisions 64 to 67.
- **The planning of M8:** `FUTURE_PLAN.md`, decisions G4, G7, G16, G19, G21 and the parts of G9, G14, G20 and G22 marked "tell the user"; and the question for 1.8 under "From the check against M6".
- **The planning of M9:** `FUTURE_PLAN.md`, decisions H3, H4, H6, H8, H16, H19 to H24, the parts of H9, H15, H17, H18, H25 and H26 marked "tell the user", two in the steps
  (M9.3 d, M9.5 c), and the question for 1.9 under "From the check against M6".

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".

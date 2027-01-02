<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-02 (M6.5, `/step-finish`)
Branch: `step/M6.5-taxonomieen-rapport`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1 to M6.4 are done, merged and tagged (`step-M6.1` to `step-M6.4`; STATE of [M6.1](archive/M6/state/M6.1.md), [M6.2](archive/M6/state/M6.2.md),
[M6.3](archive/M6/state/M6.3.md), [M6.4](archive/M6/state/M6.4.md)). M6.3 and M6.4 are approved as a whole (M6 decisions 96 and 99 to 101). M5 is released
(1.5.0, 2026-12-28).

## Now

M6.5 is finished up to its pull request: [STATE of M6.5](archive/M6/state/M6.5.md), [review](reviews/M6.5.md). It is the last step of M6.

**Next, in this order:**

1. The user looks at the pull request. **Not seen yet** (M6 decision 102): the choices 36 to 55, the Dutch texts, the four new goldens, the samples of the demo and the
   changed snapshots. All of them are listed in the STATE of M6.5.
2. **Stop 2, the manual tests, has not happened.** It comes before the release: the ten at the top of `docs/manual-test.md`, also on a copy of real data. Open are of M6.3 M-TOE-34
   to 37 and M-GRP-7; of M6.4 M-TOE-38 to 41, M-GRP-8, M-LLN-12 and M-CARD-6; of M6.5 M-TOE-42 to 45, M-TAX-1 to 3, M-DEMO-3 and M-SYNC-10.
3. The day of the release in "Wat is nieuw" (now 2 januari 2027; `docs/release.md`, section 3).
4. The user merges; CI on `main` green; the tags `step-M6.5` and `v1.6.0`; the draft release is published (`docs/release.md`).
5. `/milestone-closeout`.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## Open questions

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

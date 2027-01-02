<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-02 (close-out of M6)
Branch: `chore/M6-closeout`

**Current step: none.** Phases 1-2, M1, M2, M3, M5 and M6 are history: `docs/archive/` (`README.md` says what is where).

M6 is done: M6.1 to M6.5 are merged and tagged, and 1.6.0 was published on 2027-01-02 (`v1.6.0` and `step-M6.5` on a8bb8273). The user approved M6.5 as
presented that day: "Everything looks good to me". Those are the choices 36 to 55, the Dutch texts, the four new goldens, the samples of the demo and the changed snapshots
([STATE of M6.5](archive/M6/state/M6.5.md)), and 2 January 2027 as the day of the release.

## Now

The M6 close-out (`docs/process/milestone-closeout.md`):

- [x] 1. Precondition.
- [x] 2. Archive. `docs/notes/M6-tooltips.md` stays where it is: `taxonomie.test.ts` and `norm-keuze.test.ts` in `ui/tests/domain/` read it.
- [ ] 3. Backlog: what M6 finished is out of the `ROADMAP.md` intake, four small items are in. **Stop:** the user goes through the 39 points of list 1.
- [ ] 4. Lessons: eleven proposals are ready (list 2), none is applied. **Stop:** the user picks.
- [ ] 5. Size check. 6. Next milestone (M7): the fresh `PLAN.md`; list 3 has what to do, the five points to tell the user and what no longer fits after M6. 7. GitHub. 8. Gate and PR.

**Next action:** the user's answers on lists 1 and 2 and on the five points of list 3 (F3, F7, F11, F15, F18); apply them, then sections 5 to 8. The branch is not pushed and
has no `PLAN.md` until section 6: do not merge it before that.

**The lists** are on this PC, outside the repository, in the folder `M6-closeout` of the scratchpad of the session: `1-backlog.md`, `2-lessons.md` and `3-m7.md`. When they
are gone: list 1 is the intake, list 2 comes from the reviews and the Gotchas in `docs/archive/M6/`, list 3 from `FUTURE_PLAN.md`, part M7.

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: section 6 moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## Open questions

- **Manual tests of 1.6: no result reported.** Before the release the user said they would run them later (2027-01-02). The ten that matter most are at the top of
  `docs/manual-test.md`, on a copy of real data. Of M6.1: M-TOE-29 to 32 and M-BEH-5; of M6.2: M-TOE-33; of M6.3: M-TOE-34 to 37 and M-GRP-7; of M6.4: M-TOE-38 to 41, M-GRP-8, M-LLN-12 and M-CARD-6; of M6.5:
  M-TOE-42 to 45, M-TAX-1 to 3, M-DEMO-3 and M-SYNC-10.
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

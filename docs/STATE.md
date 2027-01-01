<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-01 (M6.4 done, its pull request waits for the user)
Branch: `step/M6.4-overviews`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1, M6.2 and M6.3 are done, merged and tagged (`step-M6.1`, `step-M6.2`, `step-M6.3`; [STATE of M6.1](archive/M6/state/M6.1.md), [of M6.2](archive/M6/state/M6.2.md),
[of M6.3](archive/M6/state/M6.3.md)). M6.3 is approved as a whole (M6 decision 96). M5 is released (1.5.0, 2026-12-28).

## M6.4 is ready for the merge

The branch `step/M6.4-overviews` has its pull request; the user merges. The step is in [STATE of M6.4](archive/M6/state/M6.4.md).

**Not yet approved by the user:** the choices 31 to 35 (the question "Heeft iedereen Maatwerk 1.6?") with its Dutch text, and the four snapshots that changed after
M6 decision 99: `toets-twee-rtti-analyse`, `modal-toets-new`, `modal-toets-edit`, `modal-herkansing`. All in the same file.

**Next: M6.5** (`PLAN.md`), with `/next-step` after the merge.

**For M6.5, not to forget:**

- **"Cijfer onder …" takes the havo cijfer for everyone** in a toets with two marks, also for a vwo leerling (`ui/src/domain/opdrachten.ts`; review M6.4 m2). Opdrachten
  genereren does not say so, and the choices are open now. Sub-task c; 1.6.0 cannot go out without it.
- "Rapport genereren" is greyed for a toets with a new choice (`rapportLater` in `ui/src/utils/beoordeling.ts`). Sub-task b takes it out.

**Manual tests to do:** of M6.3 M-TOE-34 (with `maatwerk-M6.3.exe`), M-TOE-35 to M-TOE-37 and M-GRP-7; of M6.4 M-TOE-38 to M-TOE-42, M-GRP-8, M-LLN-12 and M-CARD-6.
Those that save a new kind of toets only on a copy or a synthetic folder: that makes the folder read-only for 1.5.

**The exe files** (`target/release/`, not in git): `maatwerk.exe` is the build of M6.4, with the choices **open**; `maatwerk-M6.3.exe` has them greyed;
`maatwerk-M6.3-open.exe` and `maatwerk-M6.2.exe` are older.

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

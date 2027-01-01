<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-01 (M6.4 started)
Branch: `step/M6.4-overviews`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1, M6.2 and M6.3 are done, merged and tagged (`step-M6.1`, `step-M6.2`, `step-M6.3`; [STATE of M6.1](archive/M6/state/M6.1.md), [of M6.2](archive/M6/state/M6.2.md),
[of M6.3](archive/M6/state/M6.3.md)). M6.3 is approved as a whole (M6 decision 96). M5 is released (1.5.0, 2026-12-28).

## M6.4 Overviews, leerlingprofiel and cards

Plan: `PLAN.md`, "M6.4 Overviews, leerlingprofiel and cards". Started on 2027-01-01 from `main` at d693481b (merge of PR 53).

**Done:**

- The baseline on d693481b: all checks of the gate for Rust, lint, typecheck and `npm test` green.
- **a. The shared parts:** `ui/src/domain/niveau-stijl.ts` (letter, name and colour of every level), `ui/src/overview/wissel.ts` (the switches),
  and the card, the graph and the legend for every taxonomie. The switch between taxonomieën is first used in c.

**Next action:** sub-task b, the Toetsoverzicht and the Verzameloverzicht.

## From M6.3, still open

**Manual tests to do:** M-TOE-34 to M-TOE-36 and M-GRP-7 with the normal build; M-TOE-37 with the open one.

**The exe files** (`target/release/`, not in git) are from M6.3, before the fix for a wide font (7334c3e1): `maatwerk.exe` is the normal build, with the new
choices greyed; `maatwerk-M6.3-open.exe` has them **open**; `maatwerk-M6.2.exe` is the build of before M6.3. The open build raises the minimum version of a
data folder at the first save of a new kind of toets: only for a copy or a synthetic folder.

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

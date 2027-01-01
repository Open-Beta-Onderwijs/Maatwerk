<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-01 (M6.4, halfway: a and b done)
Branch: `step/M6.4-overviews`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1, M6.2 and M6.3 are done, merged and tagged (`step-M6.1`, `step-M6.2`, `step-M6.3`; [STATE of M6.1](archive/M6/state/M6.1.md), [of M6.2](archive/M6/state/M6.2.md),
[of M6.3](archive/M6/state/M6.3.md)). M6.3 is approved as a whole (M6 decision 96). M5 is released (1.5.0, 2026-12-28).

## M6.4 Overviews, leerlingprofiel and cards

Plan: `PLAN.md`, "M6.4 Overviews, leerlingprofiel and cards". Started on 2027-01-01 from `main` at d693481b (merge of PR 53).

**Done:**

- The baseline on d693481b: all checks of the gate for Rust, lint, typecheck and `npm test` green. No Rust file changed since.
- **a. The shared parts** (28295e08): `ui/src/domain/niveau-stijl.ts` (letter, name and colour of every level), `ui/src/overview/wissel.ts`
  (the switches), and the card, the graph and the legend for every taxonomie. The switch between taxonomieën is first used in c.
- **b. Toetsoverzicht and Verzameloverzicht** (the commit "the Toetsoverzicht shows both marks and every taxonomie"): `ui/src/modals/exam-overview/`,
  the histogram and the boxplot in `ui/src/overview/`, `attemptMarks` in `ui/src/screens/scores/roster.ts`, `computeBestGradeMap` with both marks in
  `ui/src/store/scores.ts`. Tests: `niveaus.test.ts` in both folders, `ui/e2e/overviews-niveaus.spec.ts`. Design README 4.6.
- **Ordinary toetsen:** every tab of every Toetsoverzicht and Verzameloverzicht in the synthetic fixtures, compared between d693481b and b (text, tooltips,
  bars, colours): no
  difference in `tiny` (66 tabs) and `school` (1787). In `beoordeling` the toetsen with a new taxonomie or two marks differ, as meant; its ordinary
  RTTI toetsen differ only in the new line under the verloop (choice 2). The scripts were temporary; `/numbers-diff` still has to run before h.
- **No ARIA snapshot changed.** Snapshots of the new states come in sub-task g.

**In progress:** nothing. This is the planned halfway point (decision 65).

**Next action:** sub-task c, the Groepsoverzicht (board 161 C) and the jaarlaag overview. Start with the data in `ui/src/modals/group-overview/`:
give its data the taxonomie and the marks per toets (`metNiveaus`, `studentMarks`, `attemptMarks`), then put in the switches of `ui/src/overview/wissel.ts`.

**Do not open the new choices:** `keuzesOpen()` in `ui/src/utils/beoordeling.ts` opens only in sub-task h, after `/numbers-diff`, the images and the user's OK.

**Choices by Claude in a and b, provisional** (the user has not seen them; the advice is to keep them all):

1. In the graph the letter stands before the percentage only for OBIT and Bloom. The board has it for RTTI too; that would change the ordinary graph.
2. The verloop stays in the analysis tab, though board 162 A does not draw it. It has the toetsen of the same taxonomie, and a line says how many others there are.
3. Every taxonomie has the layout of RTTI; no extra frame "Bloom per groep".
4. OBIT has the four RTTI colours. Bloom levels 2 and 4 have a darker shade for text, for the contrast.
5. The names of the levels are in lower case.
6. Boxplot: havo and vwo have the two colours of the board, and each set has a row per mark.
7. Cijferverdeling: a groep with one mark has a card of half the width and gaps are filled, so 2v can stand before 2hv. At step 0,5 every other axis label is hidden.
8. The havo/vwo switch of the cijfergroepen starts on vwo. The cijfergroepen of Observaties have a switch of their own.
9. The switches and the Stapgrootte stay as they are when a colleague's save refreshes the overview. For the Stapgrootte this also holds for ordinary toetsen.
10. "onvoldoendes" is written in full, where the board has "onv.".
11. Geen: the bars of the Vraaganalyse have the accent colour, without a legend.
12. Verzameloverzicht: a column with the attempt that counts per mark. Totaal and the levels come from the attempt of the highest mark (decision 78).

**Open questions:** none that block c.

**Gotchas:**

- "Nog geen scores ingevoerd" also shows when the norm of a toets is damaged; it did so before M6.4.
- With many toetsen the labels under the verloop overlap. It is so for ordinary toetsen too; not part of M6.4, a candidate for the intake.
- `tools/fixtures` has a fixture `beoordeling` with all new kinds of toetsen; the e2e seed is `ui/e2e/beoordeling-seed.ts` (`startToetsen`).
- knip fails on an export that only its own file uses: run it after each sub-task.

**Commands**, from the root: `npm run lint`, `npm run typecheck`, `npm test`, `npm run knip`, `npm run test:e2e`;
in `ui/`: `npx playwright test overviews --project chromium`.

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

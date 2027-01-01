<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-01 (M6.4: a to h done, `/step-finish` running)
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
- **No ARIA snapshot changed in a and b.** Snapshots of the new states come in sub-task g.

- **c. Groepsoverzicht and jaarlaag overview** (the commit "the Groepsoverzicht shows both averages"): `ui/src/modals/group-overview/`. The two
  averages come from `perNiveau` of the core; `atNiveau` in `ui/src/domain/cijfer-niveaus.ts` takes the nearest level (decision 81). Tests:
  `niveaus.test.ts` in the folder, and a test in `ui/e2e/overviews-niveaus.spec.ts`. Design README 4.5.

- **Decision 97, choice 1:** in the graph of the levels the letter stands before the percentage for RTTI too (`ui/src/overview/rtti-line.ts`).

- **Choice 10, decisions 97 and 98:** `ui/src/utils/krap.ts` (`inkortbaar` marks the words, `houdPassend` fits the lines with `data-krap` after
  every drawing) and `.kort` in `controls.css`. Used in the Toetsoverzicht, Verzameloverzicht, Groepsoverzicht and the jaarlaag overview; the cards follow
  in e. The test of the steps is in `ui/e2e/overviews-niveaus.spec.ts`.

- **d. Leerlingprofiel** (the commit "the leerlingprofiel shows both marks"): `ui/src/modals/profile/`. `loadProfile` gives each toets its `cijfers`, by
  the classes of its school year. Tests: `niveaus.test.ts` in the folder, with a student who was in a mixed class and is in a vwo class now. The
  profile of an ordinary student is the same picture as in d693481b (fixture `tiny`, light and dark). Design README 4.15.

- **e. The cards** (the commit "the cards fade between havo and vwo"): `ui/src/screens/cards/card-html.ts`, `ui/src/screens/toetsen/card-fill.ts`,
  the numbers in `ui/src/domain/cards.ts` and `cohorts.ts`. `data-krap-ruimte` on a card lets its width decide over the line; `data-krap-samen`
  gives both marks the same form. Tests beside the files and in `ui/e2e/cards-niveaus.spec.ts`. Design README 4.3, 4.4 and 4.7.

- **f. The Rapport button** (the commit "Rapport genereren says"): `rapportLater` in `ui/src/utils/beoordeling.ts`, used in the ⋮ menu of a toets
  (`ui/src/screens/exam-menu.ts`), the only place that opens a rapport. **M6.5 takes it out again**, with its tests.

- **g. e2e and ARIA snapshots:** the new states of a to e in `ui/e2e/niveaus-aria.spec.ts`; the specs of c to f are `overviews-niveaus.spec.ts` and
  `cards-niveaus.spec.ts`. The design README was updated with each sub-task.

- **The bars of the Cijferverloop** (the commit "the bars of the Cijferverloop stand above their toets"): a bug of d, found in the images, with a test that
  failed first.

- **The numbers comparison:** [M6.4-numbers.md](notes/M6.4-numbers.md). An ordinary school: 7904 views, no number differs.

- **The SPDX check** (`tools/check-spdx.sh`) passes over the folder of the new ARIA snapshots too, as it did for the existing one: Playwright writes them.

- **The stop before h** (M6 decision 99, 2027-01-01): the numbers note, the images, choices 14 to 30 and the snapshots below are approved; the choices may open.
  With it every havo/vwo switch starts on havo (changes choice 8).

- **Two points from the images:** the line of a class in the jaarlaag overview breaks between havo and vwo, not within one (70ecbb28). The grey "+ PO" in one
  image was the moment of the screenshot, right after a change of theme (the buttons fade in 0,12 s); at rest nothing differs, also with reduced motion.
- **h. The choices are open** (the commit "the new choices are open"), in the app and the demo. `keuzesOpen()`, `LATER` and the build switch
  `MAATWERK_BEOORDELING` are gone; an open build is no longer needed. **The question before the first save** that 1.5 cannot read: `newIn16` in
  `ui/src/domain/exam-version.ts`, `magVersieOpslaan` in `ui/src/modals/toets-edit-opslaan.ts`, its text in `ui/src/modals/eindtermen/pagina.ts`.
  Tests: `ui/e2e/beoordeling.spec.ts`, `mock-exam-version.test.ts` (agrees with the rule that raises `minAppVersion`).

**In progress:** `/step-finish`, up to an open PR.

**Next action:** the gate, the reviewer, triage, push and PR. The user merges.

The before/after images were temporary and are not in the repository; the main session has them.

**Choices by Claude in a and b** (1 to 12): answered by the user on 2027-01-01, M6 decision 97. Choices 1 and 10 change, the rest stays as built.

**Choices by Claude from c on**, approved by the user (M6 decision 99). Number 13 is not used: it was the number of
another question to the user.

14. Groepsoverzicht: the tab is always "Niveau-analyse", as on the board, also in a school with only RTTI.
15. Jaarlaag overview: for a mark that a student does not get, the cell is empty and grey, with the reason as tooltip. The one average of that student
    counts in both columns "gem." (decision 84), and is muted in the column of the other level.
16. The switch Havo/Vwo is in the header, starts on havo, and is only there on the three tabs with cijfers. It stays as it is after a refresh.
17. A mixed class without a toets with two marks has one average and no switch.
18. The line under the name has the onvoldoendes of both averages: "havo: … · vwo: …".
19. The note under the verloop names the toetsen of other taxonomieën and those with Geen. In Cijferverdeling and Boxplot "· havo" stands after the title.
20. The steps of decision 97 hold for ordinary toetsen too: in a narrow line "onv." there as well. A heading has "H" and "V"; "vmbo" is never
    shortened (its letter is that of vwo). The two marks in one card always have the same form.
21. Leerlingprofiel, "Ten opzichte van het toetsgemiddelde": a row per mark, each next to the average of that mark. The board does not draw this card.
22. The card "Gemiddeld <jaar>" in Analyse stays the last one, as in 1.5; the board has it first. Moving it would change every ordinary profile.
23. A herkansing with one mark, of a toets with two, has one row, without a level.
24. Cards: a card fades only when havo and vwo show something different; otherwise it stands still, without a level.
25. Cards: an SE average (one number for both levels) stands beside each of the two, it does not take a turn of its own.
26. Cards with reduced motion: the line per level stands where the numbers stand, not under the name as on the board, so the card keeps its height.
    As on the board without bars or distribution.
27. Toetsen: the number of leerlingen fades along when it differs per mark. A mark that nobody has is left out.
28. Toetsen: the line with the points per level has the letters of the taxonomie of the toets, with Geen it is not there; the tooltip names the
    cijferbepaling of the toets instead of an N-term that does not count.
29. Toetsen: in a narrow card the line with the onvoldoendes is shortened before the number of leerlingen is cut off, on ordinary cards too.
30. "Rapport genereren" is greyed for a toets with a new choice, with the reason as tooltip ("Het rapport voor een toets met twee cijfers komt in een
    volgende versie."), as the other greyed items of that menu. A PO and an ordinary toets keep their rapport.

**Choices by Claude in h, provisional** (the user has not seen them; the advice is to keep them all):

31. The question has the title, the first lines and the buttons of the one about 1.5: "Heeft iedereen Maatwerk 1.6?", Annuleren (has the focus), "Toch opslaan".
32. It names what is new in the toets ("twee cijfers", "een andere cijferbepaling dan de N-term", "een andere taxonomie dan RTTI", "geen taxonomie")
    and what an older app shows of it: another cijfer, or no analysis per level.
33. A last line says how to wait: "Wil je nog wachten? Annuleer en kies RTTI, N-term en Eén cijfer." A new toets for a havo/vwo class starts with
    two marks by itself, and that stays (M6 decision 100), so a teacher can come to this question without having chosen anything new.
34. One question at most: when both the one about 1.5 and the one about 1.6 apply, only the one about 1.6.
35. Never in the demo, as the one about 1.5: it has no colleagues and no other version.

**Snapshots, approved by the user** (M6 decision 99):

- `modal-groep-leerlingen.aria.yml`: the name of the tab, "RTTI-analyse" is now "Niveau-analyse" (choice 14).
- `modal-overzicht-rtti-analyse.aria.yml`: the letter before every percentage in the verloop (decision 97).
- New, 18 files in `ui/e2e/niveaus-aria.spec.ts-snapshots/`: with two marks the Toetsoverzicht (Resultaten, Cijferverdeling, Boxplot, RTTI-analyse), the
  Groepsoverzicht (Resultaten, Cijferverdeling, Boxplot), the jaarlaag overview, the leerlingprofiel (both tabs) and a card of a toets, groep,
  jaarlaag and leerling; with Bloom the Toetsoverzicht (Resultaten, Bloom-analyse), the Niveau-analyse of a groep and a card of a toets.

**Snapshots changed after that approval, not yet seen by the user:**

- `toets-twee-rtti-analyse.aria.yml`: "RTTI per cijfergroep" has Havo pressed in place of Vwo, with the group sizes of havo (M6 decision 99).
- `modal-toets-new`, `modal-toets-edit` and `modal-herkansing`: the new choices are no longer `[disabled]`; nothing else.

**Open questions:** none that block the work.

**Gotchas:**

- "Nog geen scores ingevoerd" also shows when the norm of a toets is damaged; it did so before M6.4.
- With many toetsen the labels under the verloop overlap. It is so for ordinary toetsen too; not part of M6.4. It is in the `ROADMAP.md` intake:
  "Overlapping badges under the RTTI-verloop".
- `tools/fixtures` has a fixture `beoordeling` with all new kinds of toetsen; the e2e seed is `ui/e2e/beoordeling-seed.ts` (`startToetsen`).
- **WebKit on Windows:** three drag-and-drop tests of the PO projectgroepen always fail here and pass in CI; known, no finding (names in
  `.claude/rules/tests.md`).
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

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-01 (M6.5 started)
Branch: `step/M6.5-taxonomieen-rapport`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1, M6.2 and M6.3 are done, merged and tagged (`step-M6.1`, `step-M6.2`, `step-M6.3`; [STATE of M6.1](archive/M6/state/M6.1.md), [of M6.2](archive/M6/state/M6.2.md),
[of M6.3](archive/M6/state/M6.3.md)). M6.3 is approved as a whole (M6 decision 96). M5 is released (1.5.0, 2026-12-28).

M6.4 is approved as a whole (M6 decisions 99 to 101; [STATE of M6.4](archive/M6/state/M6.4.md)). Its pull request 55 is open; the user merges. After the
merge: the tag `step-M6.4` on the merge commit, then merge `origin/main` into this branch, no rebase.

## M6.5 Taxonomieën, rapport and release 1.6.0

Plan: `PLAN.md`, "M6.5 Taxonomieën, rapport and release 1.6.0". Started on 2027-01-01. The branch starts from the branch of PR 55 (67e1fbde), not from `main`.

**Done:**

- The baseline: the full gate passed on 67e1fbde at the finish of M6.4; here lint, typecheck, `npm test` and links again, all green.

- **a. Instellingen › Taxonomieën** (the commit "Instellingen › Taxonomieën"): `ui/src/screens/instellingen/taxonomieen.ts` (the page) and
  `niveau-teksten.ts` (its cards), the texts of board 166 in `ui/src/domain/niveau-teksten.ts`, in place of `rtti-uitleg.ts`. Tests:
  `niveau-teksten.test.ts`, `ui/e2e/taxonomieen.spec.ts`. Design README 4.21.

**Paused** on 2027-01-01 until 00:30 (user). Of b only the reading is done: no code of it is written, and the tree is that of sub-task a.

**Next action:** sub-task b, the rapport. First render the "before" PDF from the unchanged template. Then build, by this design:

- A toets with RTTI, the N-term and one mark gets no new key in its data: the goldens of `tests/golden/typst/rapport-*` and `tests/golden/logic` stay byte-identical.
- `ui/src/domain/rapport.ts` adds, only for a new choice: `exam_info.taxonomie` (the name) and `niveaus` (letter and name; empty for Geen), `uitleg` per letter (also per
  student with several vakken), `exam_info.norm`; per student `niveau_points` (`rapportNiveaus`) and, with two marks, `cijfers` (level, cijfer, bin, ranking,
  overwritten). The `rtti` of a vraag holds the letter of its level. The marks per student: `studentMarks` of `screens/scores/roster.ts`, its rule moved to the domain.
  An overwritten cijfer may stand in `override.apart`.
- Decision 83: bins and ranking per mark, over the students of the classes of the toets who get that mark. A student with one of the two marks reads the sentence of one
  mark, and one wide histogram.
- `ui/src/services/rapport.ts` reads the texts of the taxonomie (`tekstenPad`, without a file `zonderBestand`), none for Geen.
- `rapport.typ`: the sentence per cijferbepaling, six hatches, two histograms side by side; Geen as the toets with "Alleen totaal" (one page).
  `typst_svc/rapport.rs`, `rapport_eval_fields`: check the texts of these levels too. `typst-contract.md` 2.1 and 2.3.
- Take out `rapportLater` with its test. The new goldens (OBIT, Bloom, Geen, two marks) are candidates outside the repo until the user approves them (Stop 1).

Then c, "Cijfer onder …".

**Choices by Claude, provisional** (the user has not seen them; the advice is to keep them all):

36. "Staat voorop" is saved with the save bar, like the texts, not at once; Annuleren takes it back.
37. Without saved texts OBIT and Bloom show the default texts as real text, and the rapport uses them (`M6.2-rules.md`, 4.6). RTTI shows them as a grey
    example: a rapport of a school without RTTI texts keeps its "—".
38. "Standaardtekst invullen" gives for the uitleg of RTTI the shorter sentences of board 166. Saved texts stay.
39. The page opens on the texts of the taxonomie that staat voorop (with Geen: RTTI).
40. The admin has a select for the vak, as before, because there are too many for buttons; a sectie has the buttons of the board.
41. Only what was changed is written. Before, the first save wrote a file for every jaarlaag, also empty ones.

**Dutch texts, not yet approved** (those of the boards are):

- "Iemand anders heeft intussen een andere taxonomie voorop gezet. Kies Annuleren om de nieuwste keuze te zien.", after "Staat voorop is niet
  opgeslagen."; "Dit vak hoort nog bij geen sectie."; "Uitleg gekopieerd naar 2 jaarlagen."
- "… heeft nog uitleg of leeradvies (klas 1). Maak eerst die teksten leeg bij Instellingen › Taxonomieën." (was "RTTI-uitleg"), and the same name in
  "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de uitleg en het leeradvies (Instellingen › Taxonomieën)."

**Snapshots changed, not yet approved:** `admin-instellingen-taxonomieen` (was `admin-instellingen-rtti`), the whole page; in the 13 others of Instellingen only the
name in the menu, "RTTI-uitleg" is now "Taxonomieën".

**Not to forget:**

- **"Cijfer onder …" takes the havo cijfer for everyone** in a toets with two marks, also for a vwo leerling (`ui/src/domain/opdrachten.ts`; review M6.4 m2).
  Sub-task c; 1.6.0 cannot go out without it.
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

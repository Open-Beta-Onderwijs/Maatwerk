<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2027-01-02 (M6.5 e)
Branch: `step/M6.5-taxonomieen-rapport`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

M6.1 to M6.4 are done, merged and tagged (`step-M6.1` to `step-M6.4`; STATE of [M6.1](archive/M6/state/M6.1.md), [M6.2](archive/M6/state/M6.2.md),
[M6.3](archive/M6/state/M6.3.md), [M6.4](archive/M6/state/M6.4.md)). M6.3 and M6.4 are approved as a whole (M6 decisions 96 and 99 to 101). M5 is released
(1.5.0, 2026-12-28).

## M6.5 Taxonomieën, rapport and release 1.6.0

Plan: `PLAN.md`, "M6.5 Taxonomieën, rapport and release 1.6.0". Started on 2027-01-01. The branch started from the branch of PR 55 (67e1fbde); `main` with the
merge of PR 55 (77cc6935) is merged in.

**Done:**

- The baseline: the full gate passed on 67e1fbde at the finish of M6.4; here lint, typecheck, `npm test` and links again, all green.

- **a. Instellingen › Taxonomieën** (the commit "Instellingen › Taxonomieën"): `ui/src/screens/instellingen/taxonomieen.ts` (the page) and
  `niveau-teksten.ts` (its cards), the texts of board 166 in `ui/src/domain/niveau-teksten.ts`, in place of `rtti-uitleg.ts`. Tests:
  `niveau-teksten.test.ts`, `ui/e2e/taxonomieen.spec.ts`. Design README 4.21.

- **b. The rapport** (the commit "the rapport of every taxonomie and cijferbepaling"): `rapport.typ`, `ui/src/domain/rapport.ts` and `services/rapport.ts`,
  `typst-contract.md` 2.1 and 2.3. A toets with RTTI, the N-term and one mark has no new field: the existing goldens are byte-identical. Tests:
  `ui/tests/domain/rapport-niveaus.test.ts`, `crates/maatwerk-core/tests/typst_rapport.rs`. **New goldens** `rapport-obit`, `-bloom`, `-geen` and `-two-marks`:
  committed on the general go-ahead of the user (M6 decision 102), **not yet seen by the user**. `rapportLater` is out.

- **c. "Cijfer onder …"** (the commit "Cijfer onder names the mark"): `ui/src/domain/opdrachten.ts` (`cijferRegels`, `assignOpdrachten`) and
  `ui/src/modals/opdrachten-genereren/`. Tests: `opdrachten-niveaus.test.ts`, `ui/e2e/opdrachten-niveaus.spec.ts`. It solves m2 of the review of M6.4.

- **d. The demo** (the commit "the demo has two marks, OBIT and a Cesuur"): `BEOORDELING` in `tools/fixtures/demo.mjs`, for toetsen of the current year
  only; no student, score or observatie changed. A sample rapport per kind of toets and one for a PO (`ui/src/demo/renders.ts`), **not yet seen by the
  user**. The sample of an ordinary toets is the same file. The two parked notes are done.

- **e. The docs** (the commit "release notes, README and manual tests of 1.6"): `docs/release-notes/1.6.0.md`, "Wat is nieuw", the README with two new
  images, `docs/manual-test.md` (a short list of ten for the release; M-TOE-42 to 45, M-TAX-1 to 3, M-DEMO-3, M-SYNC-10).

**Next action:** `/step-finish` with its pull request (M6 decision 102; no stop in between).

**Choices by Claude** on the go-ahead of 2027-01-02 (M6 decision 102). The user has not seen them and can still change each; behind it the alternative:

36. "Staat voorop" is saved with the save bar, like the texts, not at once; Annuleren takes it back. _(Or: save at once.)_
37. Without saved texts OBIT and Bloom show the default texts as real text, and the rapport uses them (`M6.2-rules.md`, 4.6). RTTI shows them as a grey
    example: a rapport of a school without RTTI texts keeps its "—". _(Or: no texts on the rapport until the sectie saves them.)_
38. "Standaardtekst invullen" gives for the uitleg of RTTI the shorter sentences of board 166. Saved texts stay. _(Or: the longer sentences of 1.5.)_
39. The page opens on the texts of the taxonomie that staat voorop (with Geen: RTTI). _(Or: always RTTI.)_
40. The admin has a select for the vak, as before, because there are too many for buttons; a sectie has the buttons of the board. _(Or: buttons for everyone.)_
41. Only what was changed is written. Before, the first save wrote a file for every jaarlaag, also empty ones. _(Or: as before.)_

42. A leerling who gets one of the two marks (a vwo class) reads the sentence of one mark, without the level, and sees one wide histogram. _(Or: "Op
    vwoniveau is je cijfer een …".)_
43. The "beste 10%" line stands there once when both marks say the same, as on the board. When they differ, a line per level. _(Or: only the best of the two.)_
44. The N-term of two marks has a decimal ("N=1,0", as on the board); with one mark it stays "N=1", because that rapport may not change. _(Or: also
    "N=1" with two marks.)_
45. Geen has the layout of "Alleen totaal": one page with text, the second one empty for printing on two sides. _(Or: the histogram on a second page, as
    for the other taxonomieën.)_
46. An overwritten havo cijfer without scores: only that cijfer is named. _(Or: also "op vwoniveau een —".)_

47. **The question of the plan, c:** a rule "Cijfer onder 5,5" of before, on a toets that gets two marks, becomes two rules, one for havo and one for vwo, with the
    same opdrachten. Nobody who is below it falls out, and the teacher sees both and can remove one. A leerling of a mixed class with a 5,5 for havo and a
    4,8 for vwo then also gets the opdracht. _(Or: only the havo rule, and who has no havo cijfer gets nothing; or: the havo cijfer for everyone, as in M6.4.)_
48. Opening the window saves nothing; the two rules are written with the first change. _(Or: write them at once.)_
49. A new rule is for the level that has none yet, else for the lower one. _(Or: always the lower one.)_
50. Back to one mark the level falls away, and two rules that then say the same become one. _(Or: keep both.)_

51. The demo: all toetsen of the havo/vwo class of klas 2 (`HV2Cwi`, of the docent of the demo) have two marks, 2.2 with a Cesuur and the others with the N-term; in
    klas 3 havo 3.2 has OBIT and 3.4 a Cesuur. _(Or: one toets of each, or Bloom in place of OBIT.)_ The demo still starts with the filter Havo, so the class
    with two marks shows after "Wis filters". _(Or: start with all schoolsoorten.)_
52. The demo has sample rapporten for an ordinary toets, two marks, OBIT, a Cesuur and a PO. A toets that a visitor makes with Bloom, Geen or points shows the
    ordinary sample. _(Or: a sample of every kind.)_

53. "Wat is nieuw" has the date 2 januari 2027. It has to be the day of the release; changing it needs a new CI run. _(Or: leave the date to you.)_
54. The README names OBIT, Bloom, the cijferbepaling and two marks in words; its images still show RTTI, and only the two that really changed are new.
    _(Or: an extra image of a toets with two marks.)_

**Dutch texts, not yet approved** (those of the boards are):

- "Iemand anders heeft intussen een andere taxonomie voorop gezet. Kies Annuleren om de nieuwste keuze te zien.", after "Staat voorop is niet
  opgeslagen."; "Dit vak hoort nog bij geen sectie."; "Uitleg gekopieerd naar 2 jaarlagen."
- "… heeft nog uitleg of leeradvies (klas 1). Maak eerst die teksten leeg bij Instellingen › Taxonomieën." (was "RTTI-uitleg"), and the same name in
  "Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de uitleg en het leeradvies (Instellingen › Taxonomieën)."
- On the rapport (those of board 167 are approved; these are not on it):
  - Goed per punt, two marks: "Op havoniveau zijn elke 4 punten één cijferpunt waard, op vwoniveau elke 4,5 punten."; Fout per punt: "Op havoniveau kosten
    elke 4 punten die je miste één cijferpunt, op vwoniveau elke 4,5 punten."; of 1 punt: "Elk punt is één cijferpunt waard.", "Elk punt dat je miste, kost één cijferpunt."
  - Two Cesuren with their own cijfer: "Voor een 5,5 had je op havoniveau 50% van de punten nodig en voor een 6,0 op vwoniveau 60%."
  - "Deze cijfers zijn met de hand overschreven door de docent." and "Het cijfer op havoniveau is met de hand overschreven door de docent."
  - "Gefeliciteerd! Je resultaat op vwoniveau hoort bij de beste 10% van de toetsresultaten!", only when the two marks differ.
- Opdrachten genereren: "Cijfer [havo] onder 5,5" with the field "Welk cijfer", and the reason "Cijfer vwo onder 5,5", also on the opdracht.

- The release notes of 1.6.0, the seven new lines of "Wat is nieuw" and the changed lines of the README.

**Snapshots changed, not yet approved:** `admin-instellingen-taxonomieen` (was `admin-instellingen-rtti`), the whole page; in the 13 others of Instellingen only the
name in the menu, "RTTI-uitleg" is now "Taxonomieën".

**Images and PDFs for the user** (on this PC, outside the repo): the folder `M6.5` in the scratchpad of the session, `a` (Instellingen), `b` (the rapporten, before and after) and
`c` (Opdrachten genereren).

**Manual tests to do:** of M6.3 M-TOE-34 (with `maatwerk-M6.3.exe`), M-TOE-35 to M-TOE-37 and M-GRP-7; of M6.4 M-TOE-38 to M-TOE-41, M-GRP-8, M-LLN-12 and M-CARD-6;
of M6.5 M-TOE-42 to M-TOE-45, M-TAX-1 to M-TAX-3, M-DEMO-3 and M-SYNC-10. The ten that matter most are at the top of `docs/manual-test.md`. Stop 2 (these tests,
also on a copy of real data) has **not** happened; it comes before the release.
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

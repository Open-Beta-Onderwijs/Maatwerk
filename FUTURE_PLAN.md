<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Future plan: milestones M7, M8 and M9

**Temporary.** Plans of milestones that are planned ahead wait here while `PLAN.md` holds M6; nothing in this file is started before the milestone
in front of it is closed out. The M6 close-out moves part M7 into the fresh `PLAN.md`, the M7 close-out moves part M8, the M8 close-out part M9; the last one deletes this file
(`docs/process/milestone-closeout.md`, section 6). `/next-step` reads only `PLAN.md`.

- [Part M7: Observaties and Onderwerpen together (1.7)](#part-m7-observaties-and-onderwerpen-together-17), decisions F1 to F18, steps M7.1 to M7.4
- [Part M8: Opmerkingen on questions and exams (1.8)](#part-m8-opmerkingen-on-questions-and-exams-18), decisions G1 to G23, steps M8.1 to M8.3
- [Part M9: Across vakken (1.9)](#part-m9-across-vakken-19), decisions H1 to H27, steps M9.1 to M9.5 (a last look of the user at the changed boards)

# Part M7: Observaties and Onderwerpen together (1.7)

Planned in Claude desktop on 2026-12-29, against `main` at `2eda3a30`, before any step of M6 was built. Scope: `ROADMAP.md`.

## M7: when this moves into PLAN.md

1. The decisions below get the next free numbers of the new `PLAN.md`, and "F3" in the step sections becomes that number. Until then cite them as
   `M7 plan F3`, in no code.
2. The working rules and the decisions that still hold come from the M6 plan, as at every close-out.
3. Check the plan against what M6 built, and change the text where it differs:
   - the overviews: the havo/vwo switch, the switch between taxonomies, "Niveau-analyse", and the files in `ui/src/overview/` and
     `ui/src/modals/exam-overview/` (M6.4);
   - Scores invoeren: two columns and the bar with the norm (M6.3); the split of `toets-edit.ts` (M6.3 a);
   - the rules of Opdrachten genereren, "Cijfer onder …" with two marks (M6.5 c), and the rapport and its goldens (M6.5 b);
   - `minAppVersion` is 1.6.0 where a folder uses something new of M6; the checks in `validate/` (M6.2 b).
4. Intake items and parked notes that came up during M6: take along what M7 changes anyway (M6 decision 43).
5. Choose whether M7 starts with a maintenance step, as M6 did. None is planned here.

## M7: decisions

| #   | Decision                                                                                                                                                                                                                                                                                                                                     | Who                                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| F1  | (2026-12-28, M5 decision 177) **An observatie is about a skill that does not belong to one onderwerp.** Every observatie has one of four categories: Basisvaardigheden (lezen, schrijven, rekenen), Gedrag (homework, attitude), Metacognitief (checking an answer, making a plan), Vakspecifiek, overkoepelend (significantie, rekenfouten) | user (the short names: boards 173 and 174)             |
| F2  | (2026-12-29) **Existing observaties start as "Zonder categorie".** The window "Observaties indelen" lists them all, so a sectie sorts them in a few minutes; it is not forced. A new or edited observatie must have a category                                                                                                               | user                                                   |
| F3  | (2026-12-29) **The order is alphabetical everywhere:** the categories (Basisvaardigheden, Gedrag, Metacognitief, Vakspecifiek, and Zonder categorie last), and the observaties by name within a category                                                                                                                                     | user (Zonder categorie last: Claude, tell the user)    |
| F4  | (2026-12-29) **An observatie can be linked to at most one onderwerp per list** (vak and schoolsoort), optional. A whole subdomein or domein is allowed, for example significantie to the Vaardigheden of natuurkunde                                                                                                                         | user                                                   |
| F5  | (2026-12-29) **A link never changes the percentage of an onderwerp.** The observatie is only shown with it                                                                                                                                                                                                                                   | user                                                   |
| F6  | (2026-12-29) **Archive:** an observatie in use cannot be deleted but can go to the archive. It is no longer offered for a toets or rubric that does not have it; where it is already used it can still be ticked, and its results stay. An extra filter on the tab shows the archive, and brings one back                                    | user                                                   |
| F7  | (2026-12-29) **An observatie that is shared with another sectie** cannot be archived, as it cannot be deleted now: a sectie first takes its own vak out                                                                                                                                                                                      | Claude, tell the user                                  |
| F8  | (2026-12-29) **An onderwerp or own domein comes back from the archive** through a filter in Instellingen › Eindtermen (intake M5.5)                                                                                                                                                                                                          | user                                                   |
| F9  | (2026-12-29) **One tab "Onderwerpen en observaties"** (boards 168 A, 169) in the Toetsoverzicht, the groepsoverzicht and the leerlingprofiel: one list, an observatie under its onderwerp, then "Observaties zonder onderwerp" per category. The cards per groep and per cijfergroep stay under it. A PO keeps its own tab Observaties       | user                                                   |
| F10 | (2026-12-29) **Groepsoverzicht** (board 169): a row per onderwerp, a column per toets with the percentage of the group, and the year last. The year adds up the points of the toetsen; it is not the average of the percentages                                                                                                              | user                                                   |
| F11 | (2026-12-29) **Leerlingprofiel:** an observatie shows "2 van 3 toetsen" for the chosen years. The table "Observaties per schooljaar" moves from the tab Analyse to under the list, so the comparison between years is not lost                                                                                                               | user (board 169); the table: Claude, tell the user     |
| F12 | (2026-12-29) **Scores invoeren** (board 171 A): the icon with the name slanted above it, as the rubric categories of a PO. Sorted by category and by name (F3), **without** an extra row for the categories and without lines between them                                                                                                   | user                                                   |
| F13 | (2026-12-29) **Tab Observaties** (board 173 A): a heading per category that folds, and the filters Categorie and Actief (options Actief, the default, Gearchiveerd and Alle). A yellow bar "… observaties hebben nog geen categorie" with "Indelen…" stands there until all are sorted                                                       | user                                                   |
| F14 | (2026-12-29) **"Onderwerp onder … %"** (board 176) next to "Cijfer onder …" and "Vraag onder …": it looks at this toets only. The teacher adds the rule by hand; the opdrachten of the onderwerp are already ticked                                                                                                                          | user                                                   |
| F15 | (2026-12-29) **Its details:** 55% at first, the border of the red colour in the overviews; strictly below, compared with the whole percentage that the overviews show; a student without a result for the onderwerp gets nothing. An onderwerp or a subdomein of the toets can be chosen                                                     | user (55, no result); Claude, tell the user (the rest) |
| F16 | (2026-12-29) **Rapport:** the observaties stay where they are and in the same order; a linked one names its onderwerp, "(bij Kettingregel)". Categories are not shown to the student                                                                                                                                                         | user                                                   |
| F17 | (2026-12-29) **Not in M7:** onderwerpen on rubrics                                                                                                                                                                                                                                                                                           | user                                                   |
| F18 | (2026-12-29) **M7 has four steps.** The app version becomes 1.7.0 in M7.1, before the first write that raises `minAppVersion` (as M6 decision 67). The release is in M7.4                                                                                                                                                                    | Claude, tell the user                                  |

## M7: status

| Step | Title                                                | Size | Status  |
| ---- | ---------------------------------------------------- | ---- | ------- |
| M7.1 | Rules and data: category, link, archive, results     | M    | planned |
| M7.2 | Tab Observaties, Observatie bewerken and the archive | L    | planned |
| M7.3 | Scores invoeren and the combined tab                 | L    | planned |
| M7.4 | Opdrachten, rapport, demo and release 1.7.0          | L    | planned |

## M7: steps

The boards 168 to 176 are on the canvas "Maatwerk redesign", page "observaties en onderwerpen (M7)"; the mock files named below are in
`docs/design/mocks/`. The numbers in the mocks are made up.

### M7.1 Rules and data

**Goal:** every number and every stored field of M7 exists and is tested, without a change on a screen except Gegevenscontrole.

**Decisions:** F1-F7, F10, F11, F14, F15, F18.

**Stop 1 (rules and data format), before any code:** one note, `docs/notes/M7.1-rules.md`, and the user's explicit OK on both halves.

_Data format._ Proposal, all additive:

| Where                        | Field                                                                   | Meaning                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `observaties/<id>.json`      | `categorie`: `"basis"`, `"gedrag"`, `"metacognitief"`, `"vakspecifiek"` | absent: Zonder categorie. No migration                                                                                                                                           |
| `observaties/<id>.json`      | `onderwerpen`: a list of ids, at most one per list                      | an onderwerp, subdomein or domein; absent when empty, as on a question                                                                                                           |
| `observaties/<id>.json`      | `archief`: `true`                                                       | absent: not in the archive, as in `eindtermen/`                                                                                                                                  |
| toets, `opdrachtenOnderwerp` | `[{ id, onderwerpen: [id], onder, opdrachten: [opdrachtId] }]`          | next to `opdrachtenCijfer` and `opdrachtenVraag`; the key goes when it is empty. A list of ids, because one choice can stand for a copied onderwerp in the lists of havo and vwo |

**A question for this stop:** when `minAppVersion` goes to 1.7.0. Check first that a 1.6 app keeps the fields when it saves an observatie or a toets.
If so, recommendation: not for a category or a link (a 1.6 app only does not show them), but at the first archived observatie and the first
`opdrachtenOnderwerp`. A 1.6 app would offer the archived one again, and would leave out the opdrachten of the rule without a word.

_Rules, with worked examples:_

- the percentage of a groep per toets, and of the year: the points pooled by grade rules 36 and 37, for the toetsen that a groep shows (M6 decisions
  36 to 38), the best poging, no diagnostic toetsen in the year. A student who came from another groep; a toets of two vakken; both ways of
  `onderwerpTelling`;
- "2 van 3 toetsen" in the leerlingprofiel. Proposal: of the chosen toetsen, those that have the observatie and in which the student has a score;
- "Onderwerp onder … %": 54,5% shows as 55% and is not below 55; empty questions; bonus and diagnostic questions; a rule on a whole
  subdomein; an onderwerp that is no longer on the toets (the rule stays and says so).

**Sub-tasks:**

- **a. The data format:** version 1.7.0 first (F18), then `model.rs`, `ui/src/domain/types.ts`, the schemas (`observatie.schema.json` misses `toetstypes` too),
  `data-files-v3.md`, the guard and the synthetic fixtures.
- **b. Locks and rights in the core:** `eindtermen::gebruik` counts an onderwerp that an observatie or a rule names as in use, also after a split of vmbo-gl
  and vmbo-tl. The guard on an observatie: one link per list, an id of a list that fits its vakken and schoolsoorten, archiving by F7. Who may do it is
  who may edit an observatie now (`rights.md`). An archived observatie stays on toetsen, pogingen and rubrics that have it, and is refused on others.
- **c. Gegevenscontrole:** an unknown category, two links in one list, an unknown onderwerp, a rule without onderwerp or with a percentage outside 1 to 100. In
  a file under `validate/`.
- **d. Numbers:** the groep per toets and per year from `pooled_topics` (`crates/maatwerk-grades/src/topics.rs`) through the WASM and the mock, in one batch call per
  groep. When no function of the crate fits: stop and ask. Measure on a large folder against `docs/perf.md`.
- **e. The order (F3):** one comparison in `ui/src/domain/`, used by every list of M7.2 and M7.3.
- **f.** `grade-rules.md` with the approved examples as tests, `rights.md`, `edit-locks.md`, `/step-finish`.

**Stop 2 (numbers), before the merge:** `/numbers-diff`: existing numbers do not change; a table of the new ones next to the examples of stop 1.

**Views touched:** Gegevenscontrole. **Size:** M.

### M7.2 Tab Observaties, Observatie bewerken and the archive

**Goal:** a sectie can sort, link and archive its observaties.

**Decisions:** F1-F4, F6-F8, F13. Mock: `M7ObsScherm` (`scherm`: tab, indelen, bewerken).

**Sub-tasks:**

- **a. Tab Observaties** (board 173 A): headings per category that fold as those of Leerlingen, Groepen and Toetsen; an empty category has no heading;
  the onderwerp as a pill on the card; the filters Categorie and Actief (Actief, Gearchiveerd, Alle) above Toetstype (`ui/src/screens/observaties/`). With it the parked notes 53 m8
  rest (tests for the match rules of the search) and 53 n4 (the redraw timer after leaving the tab), because `filter-bar.ts` and the search are
  touched anyway.
- **b. Observatie bewerken** (board 174): Categorie with one line that explains the chosen one, required; Onderwerp per list with the picker of M5
  (`onderwerp-kiezer.ts`), one choice. The picker offers a domein only when it has no subdomeinen; here every whole
  domein can be chosen too (F4), and exam questions keep what they have. Taking out a vak or schoolsoort also takes out its link, and the window says so. "Archiveren" and "Terughalen", also in the menu of the card,
  with the reason when it is not possible (F7).
- **c. Observaties indelen** (board 174): all observaties without a category that the login may edit, four buttons each. Opslaan writes only what was
  chosen, one file at a time; what a colleague changed meanwhile is kept, and what failed stays in the list. A gast does not see the bar.
- **d. Offering:** Toets bewerken, Nieuwe toets, Poging toevoegen, the rubric editor and Opdracht bewerken list by category (F3), without archived
  ones that they do not have already. An archived one that they do have says "gearchiveerd".
- **e. Archive of onderwerpen (F8):** in Instellingen › Eindtermen the same filter Actief (Actief, Gearchiveerd, Alle), which shows archived onderwerpen and own domeinen, with "Terughalen"
  (`eindtermen-kaarten.ts`, `eindtermen/wijzig.rs`). An onderwerp under an archived own domein brings the domein back too. Take the item out of the intake.
- **f.** e2e with a colleague's save while a window is open, keyboard, 1024 px, light and dark; ARIA snapshots; `docs/design/README.md` (4.12, 4.16, 4.21).
  `/step-finish`.

**Stop:** none planned halfway. For the user's look at the PR: before and after of the views, and the sorting window on a copy of real data.

**Views touched:** Observaties, Observatie bewerken, Observaties indelen (new), Toets bewerken, Nieuwe toets, Poging toevoegen, rubric editor, Opdracht bewerken,
Instellingen › Eindtermen. **Size:** L.

### M7.3 Scores invoeren and the combined tab

**Goal:** a teacher sees the name of an observatie while scoring, and results per onderwerp and observaties in one place.

**Decisions:** F3, F5, F9-F12; M6 decisions 36-38, 61, 62. Mocks: `M7ScoresScherm` (variant A), `M7OverzichtScherm` (`scherm`: toets, groep, profiel; variant A).

**Sub-tasks:**

- **a. Scores invoeren** (board 171 A): icon and slanted name with `slantHeadHtml` (`ui/src/components/slant-head.ts`), the order of F3, no extra row. A long
  name ends in "…" and is whole in the tooltip and for a screen reader. The columns for scores and grades do not get wider; the height of the head is
  measured by the longest name, with a limit. The CSV export follows the same order. **Say in the release notes** that the columns stand in another order than in
  1.6: who pastes ticks from a spreadsheet has to look.
- **b. Toetsoverzicht** (board 168 A): the tabs Onderwerpen and Observaties become "Onderwerpen en observaties" (`exam-overview/onderwerpen.ts`, `rtti-obs.ts`). The
  table Per leerling gets a column per observatie after the onderwerpen. The cards per groep and per cijfergroep stay under it, with the havo/vwo switch of
  M6. A toets with only a total, without onderwerpen, and the Verzameloverzicht show the observaties alone; without observaties only the onderwerpen.
- **Halfway:** a and b are done and the tree is green; `/pause` and a fresh session.
- **c. Groepsoverzicht** (board 169) and the jaarlaag overview: one table; a linked observatie under its onderwerp; a tooltip with the points; the columns of PO's stay for
  the observaties. The columns are those of the tables now (M6 decision 37). A toets of an other vak or schoolsoort than the list has no onderwerpen in
  it. The lists load when the tab opens.
- **d. Leerlingprofiel** (board 169, F11): the observaties in the list, for the buttons of M5 (school year, Onderbouw or Bovenbouw, SE); the table per
  schooljaar moves here from `profile/analyse.ts`.
- **e.** An observatie linked to a whole subdomein or domein stands directly under that heading. One that is linked to an onderwerp that the view does not have
  stands with "Observaties zonder onderwerp", with "bij …" after its name, so none disappears.
- **f.** e2e, ARIA snapshots, `docs/design/README.md` (4.5, 4.6, 4.10, 4.15). `/step-finish`.

**Stop (numbers), before the merge:** `/numbers-diff`: the results per onderwerp and the counts per observatie are those of before; the new ones of the groep as
approved in M7.1. Before and after of the views, light and dark.

**Views touched:** Scores invoeren, Toetsoverzicht, Verzameloverzicht, groepsoverzicht, jaarlaag overview, leerlingprofiel. **Size:** L.

### M7.4 Opdrachten, rapport, demo and release 1.7.0

**Goal:** opdrachten follow the result per onderwerp, the demo shows how it all works together, and 1.7.0 is out.

**Decisions:** F14-F16, F18; M5 decisions 184, 193-195. Mock: `M7RegelsItem`.

**Sub-tasks:**

- **a. "Onderwerp onder … %"** in `ui/src/domain/opdrachten.ts` and `modals/opdrachten-genereren/`: the choice of the onderwerpen and subdomeinen of this toets, the
  percentage, the opdrachten that are linked to it and fit the toets already ticked, and the number of students at once. The reason on the opdracht: "Kettingregel onder
  55%". Not for a PO or a toets with only a total. A rule with a deleted opdracht or an archived onderwerp keeps working for what is left.
- **b. Rapport:** "(bij …)" after the name of a linked observatie, by the list of the student; `rapport.typ`, `rapport.rs`, `ui/src/domain/rapport.ts`,
  `typst-contract.md`. A golden with a linked observatie.
- **Stop 1 (goldens):** the PDFs before and after in the scratchpad. A rapport without a linked observatie does not change.
- **c. The demo:** the eight observaties about an onderwerp go (`M5.12-demo-observaties.md`, section 2), their opdrachten are linked to the onderwerp and get a rule; the others get their
  category from that note, and a few a link. Every opdracht still reaches students. Then the pre-rendered PDFs and the README images again.
- **d. Docs:** `docs/manual-test.md`, also for a 1.6 app next to 1.7 on one folder; the release notes and "Wat is nieuw": sort your observaties, the new
  order of the columns, what an older app does. The README, "Van observatie naar opdracht".
- **Stop 2 (the user):** the manual tests, also on a copy of real data (`.claude/rules/data-format.md`), before the release.
- **e.** `/step-finish`; after the merge the tag and the draft release (`docs/release.md`). Then `/milestone-closeout`.

**Views touched:** Opdrachten genereren, rapport, the demo. **Size:** L.

### The parked notes and M7

The planning went through `ROADMAP.md`, "Parked notes" (M6 decision 43). Done in M7: 53 m8 rest and 53 n4 (M7.2 a). As far as the changed lines go: lines over 100
columns, the `u-*` utilities, and files over 500 lines. The others stay parked. They are not marked in `ROADMAP.md` yet, because M6 may still change that list.

# Part M8: Opmerkingen on questions and exams (1.8)

Planned in Claude desktop on 2026-12-30, against `main` at `dc4bc797`, before any step of M6 or M7 was built. Scope: `ROADMAP.md`. A teacher writes an
opmerking about one student, on a vraag or on the whole toets, for the student or only for teachers.

## M8: when this moves into PLAN.md

1. As points 1, 2, 4 and 5 of part M7: "G3" becomes the next free number, and until then it is cited as `M8 plan G3`, in no code.
2. Check the plan against what M6 and M7 built, and change the text where it differs:
   - Scores invoeren: the bar with the norm and two columns for the grade (M6.3 f), icon and slanted name (M7.3 a);
   - the tabs of the Toetsoverzicht and the leerlingprofiel (M6.4, M7.3 b and d);
   - the rapport: the blocks Observaties and Leeradvies and the goldens (M6.5 b, M7.4 b);
   - what a gast can read, and the fields in the score file (`overrides` per level, M6.2).
3. Look again whether `#num` means the same in `lib.typ` (package zero) and in the rapport (package unify).

## M8: decisions

All of 2026-12-30.

| #   | Decision                                                                                                                                                                                                                                                                                              | Who                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| G1  | **One opmerking per student per place:** on one vraag, or on the toets as a whole. A checkbox "Zichtbaar voor leerling" decides whether the student sees it on the rapport                                                                                                                            | user                                                                             |
| G2  | **The checkbox is off** for a new opmerking, so nothing reaches a student by accident                                                                                                                                                                                                                 | user                                                                             |
| G3  | **Who reads:** every teacher of the vak, as the scores. **The gast does not** read an opmerking that is not visible to the student                                                                                                                                                                    | user                                                                             |
| G4  | **The gast does see the visible ones,** because the rapport preview of a gast shows them                                                                                                                                                                                                              | Claude, tell the user                                                            |
| G5  | **Who writes:** who may change the scores of that student for that toets, also an opmerking of a colleague. The app keeps who saved it last and when, and no history                                                                                                                                  | user (accepted default)                                                          |
| G6  | **PO:** a new opmerking per leerling on the PO as a whole, with the checkbox. The opmerkingen of the projectgroep (per category and on the whole) stay as they are, plain text and always on the rapport                                                                                              | user                                                                             |
| G7  | **The opmerking per leerling belongs to the student,** as the own bonus and malus lines: it goes along to another projectgroep                                                                                                                                                                        | Claude, tell the user                                                            |
| G8  | **Text:** bold (`*vet*`), italic (`_cursief_`), formulas between `$ $`, and `#quan`, `#num`, `#qty` and `#unit`. All else is ordinary text: `3*4`, `a_b` and a loose `#` stay as typed, and line breaks are kept                                                                                      | user                                                                             |
| G9  | **Buttons B and I** in the window, and Ctrl+B and Ctrl+I (Cmd on a Mac)                                                                                                                                                                                                                               | user (bold and italic); Claude, tell the user (the keys)                         |
| G10 | **A preview stands under the text** as soon as there is something of G8 in it. It is drawn by Typst, so it looks as on the rapport                                                                                                                                                                    | user                                                                             |
| G11 | **A mistake never breaks a rapport.** The window says what is wrong; the opmerking is saved anyway, and the part with the mistake comes on the rapport as typed                                                                                                                                       | user (accepted default)                                                          |
| G12 | **`#quan` works in a leeradvies too,** next to `#qty`                                                                                                                                                                                                                                                 | user (accepted default)                                                          |
| G13 | **Suggestions while typing:** texts used earlier on this vraag of this toets (or on the toets as a whole), the most used first. The student gets an own copy, so a later change of one does not change the other                                                                                      | user                                                                             |
| G14 | **Scores invoeren** (board 177 A): a window at the cell, by a right click, Shift+F2, or the column Opm. for the toets as a whole. A blue corner in the cell, filled when the student sees it and open when only teachers do. Pointing at the cell shows the text                                      | user (the window and the corners); Claude, tell the user (Shift+F2, as in Excel) |
| G15 | **Toetsoverzicht and leerlingprofiel** (board 181): a tab Opmerkingen, only when there are any. In the Toetsoverzicht per vraag or per leerling, in the profile per toets over the years; both with the filter Alle, Zichtbaar, Alleen docenten. Not in the groepsoverzicht                           | user                                                                             |
| G16 | **The PO-overzicht** gets the same tab, one line per leerling                                                                                                                                                                                                                                         | Claude, tell the user                                                            |
| G17 | **Rapport** (board 183): one block "Opmerkingen van je docent" between Observaties and Leeradvies, first the one on the toets, then a table per vraag. Not there without visible opmerkingen. On the PO rapport "Opmerking voor jou" under "Opmerking van de docent"                                  | user                                                                             |
| G18 | **Each poging has its own opmerkingen.** A toets with only a total has only the one on the whole toets. They are not in the CSV export                                                                                                                                                                | user (accepted defaults)                                                         |
| G19 | **An opmerking counts as use:** a student, a vraag or a toets that has one is locked as one with scores (`edit-locks.md`)                                                                                                                                                                             | Claude, tell the user                                                            |
| G20 | **Not in M8:** a text for several students at once, search over all opmerkingen, opmerkingen on opdrachten. Berichten stay what they are, between teachers                                                                                                                                            | user (the first; Berichten: M5 decision 180); Claude, tell the user (the rest)   |
| G21 | **M8 has three steps.** The app version becomes 1.8.0 in M8.1, before the first write that raises `minAppVersion` (as F18). The release is in M8.3                                                                                                                                                    | Claude, tell the user                                                            |
| G22 | **The Leeradvies in Observatie bewerken gets the preview too** (M8.2 g): the same block under the field, drawn as a leeradvies on the rapport. A leeradvies stays full Typst markup; the rules of G8 are only for opmerkingen. No B and I there                                                       | user (2026-12-30); Claude, tell the user (the second half)                       |
| G23 | **The texts in Instellingen › Taxonomieën get the preview too** (board 184 B, M8.2 h): under the row of the field, over the full width, one at a time and only for the field with the focus. For the uitleg of a niveau that is right under the field. A field with a mistake keeps its orange border | user (2026-12-30)                                                                |

## M8: status

| Step | Title                                      | Size | Status  |
| ---- | ------------------------------------------ | ---- | ------- |
| M8.1 | Rules and data: opmerkingen, rights, text  | M    | planned |
| M8.2 | Writing: Scores invoeren and PO beoordelen | L    | planned |
| M8.3 | Overviews, rapport, demo and release 1.8.0 | L    | planned |

## M8: steps

The boards 177 to 185 are on the canvas "Maatwerk redesign", page "opmerkingen (M8)"; the mock files named below are in
`docs/design/mocks/`. The names and numbers in the mocks are made up. M8 changes no grade and no other number.

### M8.1 Rules and data

**Goal:** an opmerking can be stored, read, checked and drawn, without a change on a screen except Gegevenscontrole.

**Decisions:** G1-G8, G10-G12, G18, G19, G21-G23.

**Stop 1 (data format and text), before any code:** one note, `docs/notes/M8.1-opmerkingen.md`, and the user's explicit OK on both halves.

_Data format._ Proposal, additive, in the score file (`<year>/scores/<vak>/<id>.json`), next to `scores` and `observations`:

```
opmerkingen: { <examId>: { toets?: Opmerking, vragen?: { <questionId>: Opmerking } } }
Opmerking = { tekst, zichtbaar?: true, door: <gebruikerId>, op: <UTC time> }
```

- `zichtbaar` absent: only teachers. So a field that gets lost hides an opmerking and never shows one.
- `tekst` as typed, at most 2.000 characters; an empty text removes the opmerking, and an empty object its key.
- A PO uses only `toets` (G6). It is not in `po`: what is there of the projectgroep is copied to every member.
- **Why the score file:** the rights, the snapshots, the conflict check and the watcher are then those of the scores, and the overviews read the file already. The price
  is point b: a gast reads this file, so the core has to take the hidden ones out.
- **A question for this stop:** `minAppVersion` to 1.8.0 at the first opmerking. Recommendation: yes. A 1.7 app would leave
  the opmerkingen out of a rapport without saying so, and does not take the hidden ones out of what a gast reads.

_Text._ The rules of G8 with worked examples, one list that is the test of the core and of the UI:

- `*vet*` and `_cursief_` only as a pair on one line, with no space at the inside and no letter or digit at the outside; so `3*4*5`, `snelheid_begin` and a single
  `*` stay as typed. Bold in italic and the other way round;
- `$x^2$` is a formula; a single `$` is a dollar sign; `\$`, `\*` and `\_` are the sign itself;
- `#quan("3.5 m/s")` and the other three, with only a text between quotes as argument, and the form with `[ ]`. Any other `#` is ordinary text, also `#read(…)` and `#import`;
- inside a formula no `#` at all: a formula cannot run code. The time limit of the rapport counts too.

**Sub-tasks:**

- **a. The data format:** version 1.8.0 first (G21), then `model.rs`, `ui/src/domain/types.ts`, `scores.schema.json`, `data-files-v3.md`, the guard and the
  synthetic fixtures (made-up texts only).
- **b. Rights in the core:** `opmerkingen` in `EXAM_KEYS` (`rights/scores.rs`), so the score lock holds per toets. A teacher outside the groepen of the
  student may only remove, as the consequence of a deleted toets. In a PO the opmerking is as `ownLines`: who may grade the projectgroep does not
  change that of a student outside their own groepen. For a gast the core leaves out what is not `zichtbaar`, in **every** way a score file reaches the UI (`rights/access.rs`: a single
  read, a batch, a change event), with a test per way. `door` and `op` are set by the core and not by the UI. `ui/src/domain/rights.ts` follows. With it the parked note review 1.0 n9 (every
  score save decrypts the groepen of every vak): look, and do it only when it is small.
- **c. The text in the core:** one parser that makes a list of parts (text, bold, italic, formula, unit) and one function that draws one opmerking as SVG,
  with the fonts and the scope of the rapport. A part that does not compile becomes ordinary text with its message in Dutch. A command for the preview: the latest text wins, and an older one that still runs is stopped, as in the
  editor (`typst_svc/editor.rs`).
  The preview command takes a leeradvies and an uitleg as well (G22, G23): not through the parser, but the way of the rapport (`sanitizeTypstMarkup`, `_guard_markup`, `_eval_scope`), with its
  error in Dutch.
- **d. `#quan` in a leeradvies (G12):** `quan` of package zero in `_eval_scope` of `rapport.typ`, set to Dutch numbers. The goldens do not change.
- **e. Gegevenscontrole:** an opmerking of a toets or vraag that does not exist, an unknown gebruiker, no text, a text that is too long. In a file under `validate/`.
- **f. Locks (G19):** deleting a student, a vraag, a toets or a PO, and a groep off a toets, look at `opmerkingen` too. With it the known gap that
  `examHasScores` and `studentHasScores` skip `observations` and `po` (`edit-locks.md`, point 14).
- **g.** `rights.md`, `edit-locks.md`, `typst-contract.md`, `/step-finish`.

**Stop 2, before the merge:** the PDF and the SVG of the list of examples, next to each other, for the user's look.

**Views touched:** Gegevenscontrole. **Size:** M.

### M8.2 Writing: Scores invoeren and PO beoordelen

**Goal:** a teacher writes an opmerking while scoring, without losing the pace of entering scores.

**Decisions:** G1, G2, G5-G11, G13, G14, G18, G22, G23. Mocks: `M8ScoresScherm` (variant A), `M8Venster` (`staat`: seven states), `M8RapportItem` (middle), `M8InstelScherm` (variant B).

**Sub-tasks:**

- **a. The window** (board 180), one component for Scores invoeren and the PO: text, checkbox, B and I, who saved it last, Verwijderen, Klaar. It opens next to the cell and stays within the
  dialog, also at 1024 px. Escape, Klaar and a click beside it save, as a cell does; Ctrl+Enter too. The focus goes back to the cell. B and I put the marks around the
  selection, or take them away.
- **b. The preview** (G10, G11) under the text, 200 ms after typing, light and dark; the old one stays until the new one is there, so the window does not jump.
  A mistake shows only once typing stops. In the browser demo there is no Typst: the preview there is for the rendered examples only.
- **c. Suggestions** (G13): from the score files that the dialog already has, from two letters on, at most five, with the number of times. ↑ ↓ and Enter choose, Escape closes only the
  list. The checkbox does not come along. A text of a student whose scores the teacher may not change is offered too: they may read it.
- **Halfway:** a to c work in a test page and the tree is green; `/pause` and a fresh session.
- **d. Scores invoeren** (board 177 A): the corner in the cell (filled or open, not by colour alone), the column Opm. after the grades, "Opmerking…" in the menu of a right click and Shift+F10
  (`cell-menu.ts`; the grade cell keeps its own items), Shift+F2, the tooltip, the text for a screen reader, the legend and the help. A mark on a cell without a score too. The colours
  of a score keep their meaning. A locked row shows its opmerkingen and does not open for writing.
- **e. Saving:** through the queue of the scores (`session.ts`, `saveCell`), with undo and redo. When a colleague saved an opmerking on the same cell meanwhile: the window
  says so and shows both texts, nothing is lost. Another cell of the same student is no conflict. Pasting scores and Delete on a cell do not touch its opmerking.
- **f. PO** (board 183): in Projectgroep beoordelen the field per leerling under the bonus and malus per leerling, with the parts of a; in the PO scores the corner in the cell of the name.
  A move to another projectgroep keeps it (G7), and the warning there says so.
- **g. Observatie bewerken** (G22): the preview of b under Leeradvies, as soon as the text has Typst markup in it. It opens with the window when the text already has some. A mistake is
  shown with the warning that the rapport of every student with this observatie fails on it; saving stays possible. No board of its own: it looks as on board 180.
- **h. Instellingen › Taxonomieën** (G23, board 184 B): the same part under the row, with a small arrow to the field, for the leeradviezen and the uitleg of every taxonomie. It goes when the
  focus goes to a field without markup, not when it only leaves the fields, so a click on a button does not make the page jump. The fields with a mistake are found when the page opens too.
- **i.** e2e with two teachers at once, a gast, keyboard only, 1024 px, light and dark, WebKit; ARIA snapshots; `docs/design/README.md` (4.10, 4.13, Observatie bewerken and Taxonomieën), `docs/specs/score-grid.md`;
  measure Scores invoeren on a large folder against `docs/perf.md`. `/step-finish`.

**Stop:** none planned halfway. For the user's look at the PR: a few minutes of entering scores with opmerkingen in a development build.

**Views touched:** Scores invoeren, Scores invoeren (PO), Projectgroep beoordelen, Observatie bewerken, Instellingen › Taxonomieën. **Size:** L.

### M8.3 Overviews, rapport, demo and release 1.8.0

**Goal:** the student reads what is meant for them, the teacher finds everything back, and 1.8.0 is out.

**Decisions:** G3, G4, G6, G11, G15-G18, G21. Mocks: `M8OverzichtScherm` (`scherm`: toets, profiel), `M8RapportItem`.

**Sub-tasks:**

- **a. The tab Opmerkingen** (board 181) in the Toetsoverzicht, the leerlingprofiel and the PO-overzicht: one part in `ui/src/overview/`, with bold, italic and formulas drawn. Per vraag in the
  order of the toets, per leerling by name; in the profile the newest toets first, with the school year or all years. A click on a line opens Scores invoeren at that cell. In the Verzameloverzicht the toets
  stands with it. The drawings load when the tab opens, in one batch.
- **b. Rapport** (board 183): `rapport.typ`, `rapport-po.typ`, `rapport.rs`, `ui/src/domain/rapport.ts`, `ui/src/domain/po-rapport.ts`, `typst-contract.md`. The template gets the parts of M8.1 c and never the
  loose text. **Only `zichtbaar` opmerkingen go into the data of the rapport,** with a test that looks for the text of a hidden one in the whole PDF and in its data. A long opmerking may run over a page.
  A vraag that is not on the toets any more is left out. Before printing, the window Rapport says how many opmerkingen have a mistake.
- **Stop 1 (goldens):** the PDFs before and after in the scratchpad. A rapport without visible opmerkingen does not change; new goldens with bold, italic, a formula, a
  unit and a mistake, and one for a PO.
- **Halfway:** a and b are done and the tree is green; `/pause` and a fresh session.
- **c. The demo:** opmerkingen on two toetsen and a PO, visible and hidden, with the pre-rendered drawings and PDFs. The README images only where they change.
- **d. Docs:** `docs/manual-test.md` (also a 1.7 app next to 1.8, a gast, two teachers on two PCs); the release notes and "Wat is nieuw". They say that a hidden opmerking can be read by every teacher of
  the vak, that a student or parent can ask the school to see what is written about them, and that a deleted one stays in the snapshots until they expire.
- **Stop 2 (the user):** the manual tests, also on a copy of real data (`.claude/rules/data-format.md`), before the release.
- **e.** `/step-finish`; after the merge the tag and the draft release (`docs/release.md`). Then `/milestone-closeout`.

**Views touched:** Toetsoverzicht, Verzameloverzicht, leerlingprofiel, PO-overzicht, rapport, PO rapport, the demo. **Size:** L.

### The parked notes and M8

The planning went through `ROADMAP.md`, "Parked notes" (M6 decision 43) and the intake. In M8: review 1.0 n9, when it is small (M8.1 b), and point 14 of `edit-locks.md` (M8.1 f). As far as the changed lines go: lines over 100
columns, the `u-*` utilities, and files over 500 lines. The others stay parked. They are not marked in `ROADMAP.md` yet, because M6 and M7 may still change that list.

# Part M9: Across vakken (1.9)

Planned in Claude desktop on 2026-12-30, against `main` at `f2ec4a57`, before any step of M6, M7 or M8 was built. Scope: `ROADMAP.md`. Three parts: the
leerlijn between secties, the tab Andere vakken of a student, and an advice per vak for the profielkeuze.

Design round 26 is on the canvas "Maatwerk redesign", page "across vakken (M9)": boards 186 to 198; the mock files named below are in `docs/design/mocks/`, and
their names and numbers are made up. **Chosen** (user, 2026-12-30): 186 B; 188 C, a mix of A and B, with the criteria in "Overzicht" too; 190 with the results above the observaties; 192 with changed words and colours; 193 B; 194 with the vakken in
alphabetical order. No remarks on 191. 195 A and C together, C per periode.
197 narrow, with abbreviations and after the chosen periode; the card in Toetsen (198).
**For a last look of the user:** boards 188, 190, 191, 197 and 198, made after those remarks, and one question: which results count (H27). M9.1 does not fix the data format before that.

## M9: when this moves into PLAN.md

1. As points 1, 2, 4 and 5 of part M7: "H3" becomes the next free number, and until then it is cited as `M9 plan H3`, in no code.
2. Check the plan against what M6, M7 and M8 built, and change the text where it differs:
   - two marks in a mixed class, the switch between taxonomies and the leerlingprofiel (M6.4);
   - "Onderwerpen en observaties" in the leerlingprofiel, the categories and the archive of observaties, the links from an observatie to an onderwerp (M7.1, M7.3 d);
   - the tab Opmerkingen, and what the core leaves out of a score file for a gast (M8.1 b): an opmerking never goes to another sectie;
   - the preview of a text and its rules (M8.1 c), when the toelichting of an advice uses them.
3. Ask whether the school has approved Andere vakken (H5).

## M9: decisions

All of 2026-12-30, unless a date stands there.

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Who                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| H1  | (2026-12-28, M5 decision 179) **Tab Andere vakken** in the leerlingprofiel: per vak the average of the current year, which opens to the results of the toetsen (grades). **Never points.** Also onderwerpen and observaties. **The observaties of all vakken stand together below the results, by the four categories of M7** (user, 2026-12-30), in two views with a switch: **"Per vak"**, a table of vakken by category and observatie, and **"Per periode"**, per category and periode how many toetsen have one. Not by date: a toets has a periode and no date                                                                                                                                                                                                            | user                                                                                                           |
| H2  | **Who sees it is a setting of the admin** for who may look: only the teachers of that student, or all teachers. **The voorzitter and secretaris see it in both,** and nobody at "Uit" (H5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | user                                                                                                           |
| H3  | **"A teacher of that student"** is named in `docenten` of a groep that the student is in this school year, of any sectie. **The bestuur** sees it for every student, not only those of the own sectie, when logged in as bestuur                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Claude, tell the user                                                                                          |
| H4  | **The gast never sees the tab.** When the admin switches it on, "only the teachers of that student" is the first choice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Claude, tell the user                                                                                          |
| H5  | **A third position "Uit",** at which nobody sees the tab, also not the voorzitter and secretaris. It is the start, until the school has approved the tab. Limits "always" in H2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | user                                                                                                           |
| H6  | **The core gives out the results only,** through its own command: no score file, no points, no score per vraag, no opmerkingen. The rule "other vakken's scores: never" of `rights.md` stays for the files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Claude, tell the user                                                                                          |
| H7  | **Leerlijn between secties: one sectie sets the link.** An onderwerp gets "Komt na …", an onderwerp of another vak: Differentiëren (wiskunde B) after Snelheid bepalen met raaklijn (natuurkunde). The other sectie sees it, and both get a warning when the order in the leerlijnen is wrong                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                                           |
| H8  | **Every teacher may read the lists and leerlijnen of the other secties** (no student data is in them), so that an onderwerp can be chosen. Changing stays with the own sectie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Claude, tell the user                                                                                          |
| H9  | **The order has three colours:** green when the other onderwerp comes in an earlier periode, yellow in the same periode (it can be fine), red when it comes later. Each has a sign too, not the colour alone. **The message is exact:** "Natuurkunde behandelt dit in klas 4, periode 4, twee periodes later dan Raaklijnen in de leerlijn van wiskunde B staat." It compares the first place (Introductie) of both; when the hoofdstuk of the onderwerp that has to come first runs over two periodes, its last periode counts. An onderwerp that is not planned gives "nog niet ingepland". A message never stops a save                                                                                                                                                      | user (two periodes, the sign, not planned and never stops a save: Claude, tell the user)                       |
| H10 | **The profielkeuzerapport is built on an advice per vak.** A sectie gives an advice for each of its students at the step to the bovenbouw                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | user                                                                                                           |
| H11 | **The admin sets the levels,** for example Positief, Twijfel, Negatief: a name, an abbreviation (P, T, N) and the order, for the whole school. The abbreviation stands in the narrow columns, the full name in the tooltip and everywhere with room. A vak has its `afkorting` of the vak catalogue (wisA to wisD), so nobody enters that. An abbreviation has at most three characters and is unique                                                                                                                                                                                                                                                                                                                                                                           | user                                                                                                           |
| H12 | **The sectie sets criteria for each level** (board 186 B): one table, a criterion per row and a level per column; an empty cell does not count for that level. **The kinds:** the average of this year, the grade of a certain toets, the number of grades below …, **the score on an onderwerp, the number of times an observatie was given,** and an own field. **Rules per level, no weights:** a student gets the highest level of which all criteria hold; the lowest level has none and is what is left                                                                                                                                                                                                                                                                   | user (rules per level replace the weighing that was named first; onderwerp and observatie added on 2026-12-30) |
| H13 | **An advice per bovenbouw vak:** wiskunde A, B, C and D each have their own criteria and advice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | user                                                                                                           |
| H14 | **Own fields:** a sectie adds fields with a name, such as Inzetbereidheid, and fills them in for each student. A field is a scale of 1 to 5, or yes or no, and can be used in a criterion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | user                                                                                                           |
| H15 | **Filling in** (board 188 C): a table per groep with a choice on top, "Overzicht" and each vak. **Overzicht** has all criteria of the vakken together, each once, the own fields to fill in, and then a narrow column per vak with the abbreviations of vak and level; a click on an advice opens a window with the criteria, the own choice and the toelichting. A criterion can have another limit in each vak, so the values have no colour there, except those of the student whose advice is open, for that vak. **A vak** has full names, and all its criteria as columns, each in the colour of the level it allows, the own fields to fill in, the generated advice, the own choice and the toelichting. **The generated advice can be overwritten,** and stays visible | user (that it stays visible: Claude, tell the user)                                                            |
| H16 | **Who does what:** the voorzitter and secretaris set the fields and criteria. A teacher fills in and overwrites for the students of the own groepen, the bestuur for all students, as with the scores                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Claude, tell the user                                                                                          |
| H17 | **The advices come together in four places:** a PDF per student, the tab Andere vakken, an overview per klas that shows what is missing, and an export to Excel or CSV. The PDF has the average per vak next to the advice (board 193 B). Vakken stand in alphabetical order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | user (the order on the PDF and in the tab: Claude, tell the user)                                              |
| H18 | **Every teacher of the student can make the PDF,** and so can the bestuur and the admin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | user (the bestuur and the admin: Claude, tell the user)                                                        |
| H19 | **For which klassen:** havo and vwo klas 3, vmbo klas 2. The admin can change it per schoolsoort, together with the periode (H26)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Claude, tell the user                                                                                          |
| H20 | **A criterion without a result** (the toets was not made, a field is empty) is not "no". When it decides, there is no generated advice but "Nog niet te bepalen", with what is missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Claude, tell the user                                                                                          |
| H21 | **Vaststellen:** the bestuur of a sectie fixes the advices of a vak. From then on a new grade does not change them, and only then do they stand on the PDF. It can be undone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Claude, tell the user                                                                                          |
| H22 | **A toelichting** per advice, optional, a short text that comes on the PDF                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Claude, tell the user                                                                                          |
| H23 | **M9 has five steps.** The app version becomes 1.9.0 in M9.1, before the first write that raises `minAppVersion` (as F18). The release is in M9.5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Claude, tell the user                                                                                          |
| H24 | **Not in M9:** a role for the mentor or decaan, a choice of the student in the app, weights, checks of the rules of a profiel (which vakken go together), an advice on the schoolsoort                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Claude, tell the user                                                                                          |
| H25 | **The way to the advices** (boards 197 and 198). **Groepsoverzicht,** tab Resultaten: a narrow block "Advies" right after the periode of H26 and before the next one, a column per bovenbouw vak, with "Invullen…" in its heading. **Toetsen:** in the jaarlaag with advice a card "Profielkeuze-advies" after the toetsen of that periode, as a periode of its own with the name "Advies". Also in the ⋮ menu of a groep card, and "Profielkeuzeadviezen…" in the tab Leerlingen for the overview per klas                                                                                                                                                                                                                                                                     | user (the block and the card); the ⋮ menu, Leerlingen and what stands on the card: Claude, tell the user       |
| H26 | **The admin sets the periode in which the advices are given,** per schoolsoort next to the klas (board 191). Without a periode there is no advice for that schoolsoort: no block and no card                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | user (per schoolsoort, and nothing without a periode: Claude, tell the user)                                   |
| H27 | **Which results count:** those of the toetsen up to and including that periode, so a toets in periode 3 does not change an advice of periode 2. A toets without a periode does not count, and the window says so                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | **question for the user**                                                                                      |

## M9: status

| Step | Title                                              | Size | Status  |
| ---- | -------------------------------------------------- | ---- | ------- |
| M9.1 | Rules, rights and data                             | L    | planned |
| M9.2 | Leerlijn between secties                           | M    | planned |
| M9.3 | The tab Andere vakken                              | M    | planned |
| M9.4 | Advies: levels, criteria, own fields, filling in   | L    | planned |
| M9.5 | Rapport, overview per klas, export, demo and 1.9.0 | L    | planned |

## M9: steps

### M9.1 Rules, rights and data

**Goal:** the core can give out the results of other vakken, store the links and the advices, and work out an advice, without a change on a screen except
Gegevenscontrole.

**Decisions:** H1-H9, H11-H16, H19-H21, H23, H26, H27.

**Stop 1 (rights, data format and rules), before any code:** one note, `docs/notes/M9.1-rules.md`, and the user's explicit OK on each of the three parts.

_Rights._ This changes a privacy rule, so an amendment of ADR-0006 and the table of `rights.md` come first. A table with worked examples: a teacher with the student
in a groep of another sectie; a teacher of two secties; a student who changed groep during the year; a teacher who logs in as docent and is also voorzitter; a
deactivated user; the gast.

_Data format._ Proposal, all additive:

| Where                                     | Field                                                                                                   | Meaning                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `eindtermen/<vak>_<soort>.json`           | on an onderwerp `komtNa`: a list of ids                                                                 | onderwerpen or whole subdomeinen of another vak; absent when empty                                         |
| `school.json`                             | `andereVakken`: `"docenten"` or `"alle"`                                                                | absent: Uit (H5)                                                                                           |
| `school.json`                             | `advies`: `{ niveaus: [{ id, naam, afkorting }], jaarlagen: { <schoolsoort>: { jaarlaag, periode } } }` | the levels from high to low; absent: no advice in this school                                              |
| `<year>/advies/<sectie>/criteria.json`    | the fields, and per vak and schoolsoort the criteria per level                                          | per school year, because a criterion can name a toets                                                      |
| `<year>/advies/<sectie>/<studentId>.json` | the values of the fields; per vak `niveau` (overwritten), `toelichting`, `vastgesteld`                  | one file per student and sectie, so two teachers do not wait for each other, and the student can be locked |

- **The generated advice is not stored** until it is fixed (H21); then the level and the date are.
- **A question for this stop:** `minAppVersion` to 1.9.0 at the first file in `advies/`. Recommendation: yes, because a 1.8 app would delete a toets or student that an advice
  uses. Not for `komtNa` and `andereVakken`; check first that a 1.8 app keeps them.

_The rules of an advice._ With worked examples, in `grade-rules.md`:

- which results count (H27), for every kind; an average up to a periode may need a new grade function;
- kinds of criterion: the average of this year at least …; the result of a certain toets at least …; at most … grades below …; an own field at least …, or yes; the score on an onderwerp or a whole subdomein at least … %; an observatie at
  most (or at least) … times;
- the score on an onderwerp: the points of the toetsen of this year pooled, as in the leerlingprofiel, with the choice of the sectie for several onderwerpen
  (`onderwerpTelling`), compared as the whole percentage that is shown. Without a question on it: no result (H20);
- an observatie counts the toetsen and PO's of this year in which the student got it, as "2 van 3 toetsen" in the leerlingprofiel (M7 plan F11). A toets that does not have the observatie does not count.
  Never given is 0, and that is a result. To decide at the stop: what it is when no toets had the observatie. Proposal: no result;
- the average is compared as it is shown (`Shown`), so 6,45 that shows as 6,5 is 6,5. Grades: the best poging, without diagnostic toetsen;
- a level holds when all its criteria hold. From high to low: one "no" goes to the next level; without a "no" but with an unknown one it stops at "Nog niet te
  bepalen" (H20);
- a mixed class with two marks: the criteria are per schoolsoort, so each uses its own mark. To decide at the stop: whether such a student gets an advice for both;
- a student without a result at the sectie (a vak that starts in the bovenbouw): only fields and an overwritten level.

**Sub-tasks:**

- **a. The data format:** version 1.9.0 first (H23), then `model.rs`, `ui/src/domain/types.ts`, new schemas, `data-files-v3.md`, `storage-layout.md`, the guard, the snapshots, the watcher and the
  synthetic fixtures.
- **b. Rights in the core:** one function "teacher of the student" next to the score lock (`rights/`), new kinds for `advies/` in `rights/access.rs`, and the lists and leerlijnen open for every teacher (H8). A
  teacher reads an advice of another sectie only through the command of c.
- **c. The command for other vakken:** per sectie and vak the average, the results (title, periode, SE, grade), the percentages per onderwerp and the observaties of one student, from
  `numbers::vak_numbers`. A test looks for points, scores per vraag and opmerkingen in all that it returns. **A finding to solve here:** which onderwerpen
  belong together is worked out in TypeScript (`ui/src/domain/onderwerp-keuze.ts`), from the lists and the toetsen, which this teacher may not open. Proposal: the core counts per id, with the name from the
  list, and does not join two lists. When that gives other numbers than the own profiel: stop and ask.
- **d. The advice** as a pure function in `maatwerk-grades`. It is a new grade function, so it needs the OK of stop 1.
- **e. Locks:** `komtNa` counts as use of the onderwerp of the other sectie (`eindtermen::gebruik`), so that is archived and not deleted. A toets, onderwerp or observatie that a criterion names (the last two go to the archive), a field with values, a
  level in use and a student with an advice are locked (`edit-locks.md`).
- **f. Gegevenscontrole:** an unknown onderwerp in `komtNa`, one of the own vak, two onderwerpen that each come after the other; an advice of an unknown student, level, field or vak; a criterion of a
  toets, onderwerp or observatie that is gone.
- **g.** `rights.md`, ADR-0006, `edit-locks.md`, `grade-rules.md`, `tests/rights/session-commands.json`, `/step-finish`.

**Stop 2, before the merge:** a table of made-up students with their criteria and advice next to the examples of stop 1; `/numbers-diff`: existing numbers do not change.

**Views touched:** Gegevenscontrole. **Size:** L.

### M9.2 Leerlijn between secties

**Goal:** a sectie says which onderwerp of another vak has to come first, and both secties see when the plans do not fit.

**Decisions:** H7-H9. Mock: `M9LeerlijnItem` (board 192).

**Sub-tasks:**

- **a. "Komt na …"** in the window of an onderwerp (`ui/src/modals/eindtermen/onderwerp.ts`), with the picker of M5 for the vakken of other secties: first the vak, then its onderwerpen for the
  same schoolsoort and the programme of the same cohort.
- **b. Doorlopende leerlijn:** a mark on an onderwerp with a link, with the other onderwerp, its vak, klas and periode in the tooltip; its border has the colour of H9, the worst one when it has
  several links. One list "Afstemming met andere vakken" under the grid, with the headings "Wiskunde B afhankelijk van andere vakken" and "Andere vakken afhankelijk van wiskunde B" (the
  name of the vak that is open) and the message of H9 per link. The number of periodes counts over the klassen, with the number of periodes of the school (3 to 5). After moving a hoofdstuk
  the messages are right at once.
- **c. The other side:** at the onderwerp of natuurkunde stands "Nodig voor Differentiëren (wiskunde B)". That sectie cannot change the link. Archiving that onderwerp says which sectie uses it.
- **d. Reading:** the page of another sectie can be opened to read, with the choice of the sectie on top as the admin has it now. The tab Opdrachten and Toets bewerken offer nothing of another sectie: that does not change.
- **e.** Keep the speed: the lists of other secties are read when there is a link or when the picker opens. e2e with two secties, keyboard, 1024 px, light and dark; ARIA snapshots;
  `docs/design/README.md`. `/step-finish`.

**Views touched:** Instellingen › Eindtermen, Instellingen › Doorlopende leerlijn. **Size:** M.

### M9.3 The tab Andere vakken

**Goal:** a teacher sees how a student does in the other vakken, and nothing more than the school allows.

**Decisions:** H1-H6. Mocks: `M9VakkenItem` (board 190), `M9BeheerItem` (board 191, right).

**Sub-tasks:**

- **a. The setting** in Instellingen of the admin, with one sentence per position about who sees what, and that the bestuur does at both but not at "Uit".
- **b. The tab** in the leerlingprofiel: a bar per vak with the average of this year, in the grade colours of the app (`gradeBarColor`: red below 5,5, then yellow to green), as the bars of the toetsen; it opens to the toetsen with their grades, onderwerpen as percentages, and observaties. Two marks of a mixed class as in the profile of M6.
  Vakken in alphabetical order. The tab is not there when the login may not see it, and loads when it opens.
- **c. Observaties of all vakken** below the results, the own vak too, as in board 195 (mock `M9ObsScherm`, variant AC), with the switch "Per vak" and "Per periode"; the choice is kept as the other view choices. An observatie with several `subjects` counts in each vak where it was
  given. A category counts the toetsen with at least one observatie of it, so vakken that use other observaties can still be compared. "Zonder categorie" stands last, and only when it has
  something. Counts as "2 van 3 toetsen" (M7 plan F11). In "Per vak" an observatie of one vak has no row of its own, but counts in its category.
  In "Per periode" stands "6 van 9 toetsen" with a block per toets, in the order of the vakken, because the app does not know which toets came first across vakken; a click names the toets
  and its observaties. The periodes are those of the school (3 to 5); toetsen without a periode stand in a last column "Zonder periode", only when there are any.
- **d. No comparison:** no average of the klas of another vak, because the teacher does not know that klas. (Claude, tell the user.)
- **e.** A change of the setting, or of a groep, takes effect at once in an open window. e2e per role and per position; a test that the data in the UI holds no points; ARIA snapshots; measure on a
  large folder against `docs/perf.md`, because every sectie is read. `/step-finish`.

**Stop (numbers), before the merge:** the averages and grades of the tab are those of the profile in the vak itself, for the students of the `school` fixture.

**Views touched:** leerlingprofiel, Instellingen (admin). **Size:** M.

### M9.4 Advies: levels, criteria, own fields, filling in

**Goal:** a sectie has an advice for each of its students, generated by its own rules, and changed by hand where needed.

**Decisions:** H10-H16, H19-H22, H25-H27. Mocks: `M9BeheerItem` (board 191, left), `M9CriteriaScherm` (variant B),
`M9InvulScherm` (variant C).

**Sub-tasks:**

- **a. Levels (admin):** names, abbreviations and order, and the klas and the periode per schoolsoort (H26). At least two levels. One in use can get another name, but cannot be removed.
- **b. Criteria (bestuur):** per bovenbouw vak and schoolsoort the table of board 186 B. "+ Criterium" offers the six kinds; an onderwerp is chosen with the picker of M5, an observatie from
  the list by category (M7), without archived ones. "Kopieer van …" for wiskunde A to B, and from last year without the toetsen. The bar with the number of students per level follows every
  change at once, so a sectie sees what a rule does.
- **c. Own fields (bestuur):** a name, scale 1 to 5 or yes and no, and an optional short explanation. A field belongs to the sectie, and all its vakken can use it.
- **Halfway:** a to c are done and the tree is green; `/pause` and a fresh session.
- **d. Filling in** (board 188 C, H15). Works with the keyboard as Scores invoeren. Overzicht has all criteria and the own fields, without colours, and the advices in narrow columns with a legend of the abbreviations below. A click on an advice colours the values of that student for that vak and opens a window beside it, that does not cover the row: which criteria hold and which do not, with the
  values, the own choice and the toelichting; Escape or a click outside closes it. In a vak a new value in an own field changes the colours and the advice at once. An own field without a criterium
  in this vak stands there too, without a colour, or it could not be filled in anywhere. An own field is one value per student, the same in every vak of the sectie. With many criteria the
  table scrolls sideways and the name stays. An overwritten level has a border and a pencil, and "Terug naar het berekende advies" undoes it.
- **The way in, groepsoverzicht** (H25, mock `M9IngangItem`): the block after the periode of H26 (`ui/src/modals/group-overview/resultaten.ts`), only for a jaarlaag with advice (H19) and when the admin has set levels and a periode.
  Without toetsen in that periode it stands after the last earlier one. An abbreviation has the full name of vak and level in its tooltip and accessible name.
  "Invullen…" opens the window of d for this groep; a click on one advice opens the small window with the criteria. When the sectie has no criteria yet, the column says "Nog geen criteria". The
  row Gemiddelde stays empty there. The column is not in the numbers of the other tabs. Many toetsen: the table scrolls sideways as it does now. The ⋮ menu of a groep card gets "Profielkeuzeadvies invullen…".
- **The way in, Toetsen** (H25, mock `M9ToetsenItem`): the card in `ui/src/screens/toetsen/cards.ts` (`gridHtml`), under its own label "Advies" with the divider of a periode. A bar per vak with the number of students per level, the number that is "Nog niet te bepalen", and "voorlopig" or "vastgesteld" (H21).
  It is not a toets: it does not count in the numbers above the list and cannot be selected, copied or dragged. The periode filter shows it with the periode of H26. A click opens the window of d with the first own groep; the title of the window has a choice of the other groepen.
- **e. Vaststellen** (H21) per vak, by the bestuur, with the number that is still missing or "Nog niet te bepalen" in the question before it.
- **f.** e2e with two teachers at once, a teacher outside the groep, keyboard only, 1024 px, light and dark; ARIA snapshots; `docs/design/README.md`. `/step-finish`.

**Stop (the user), before the merge:** the criteria of a real sectie, tried on a copy of real data, outside the repo.

**Views touched:** Instellingen (admin and sectie), groepsoverzicht, Groepen, Toetsen, Advies invullen (new). **Size:** L.

### M9.5 Rapport, overview per klas, export, demo and release 1.9.0

**Goal:** the school has every advice in one place, and 1.9.0 is out.

**Decisions:** H16-H18, H21-H23. Mocks: `M9OverzichtItem` (board 194), `M9RapportItem` (board 193 B).

**Sub-tasks:**

- **a. Overview per klas:** the students of a stamklas or jaarlaag down, the vakken across in alphabetical order, the level in the cell; what is missing or not fixed stands out, not by colour alone. A login sees the students that H2 allows; the admin sees all. It opens from the tab Leerlingen, with "Profielkeuzeadviezen…" next to the filters when a klas with advice is chosen (H25).
- **b. The advices in the tab Andere vakken,** with "voorlopig" when they are not fixed.
- **c. The PDF:** a new template in `crates/maatwerk-core/assets/templates`, one page per student: per vak the average as shown in the app, the level and the toelichting, in the style of the rapport. Per student and for a whole klas. Only fixed advices; the
  window says which vakken are missing. Values of own fields are not on it. (Claude, tell the user.)
- **Stop 1 (goldens):** the PDFs in the scratchpad, before they become goldens.
- **d. Export:** the overview of a as CSV that opens well in a Dutch Excel (`;`, decimal comma, UTF-8), and as .xlsx only when that needs no new dependency outside `deny.toml`. A text that starts with `=`, `+`, `-` or `@` is not run
  as a formula. A teacher exports what the teacher sees.
- **Halfway:** a to d are done and the tree is green; `/pause` and a fresh session.
- **e. The demo:** a second sectie does not exist there (wiskunde only, M5 decision 64). For the user at the start of the step: a small second sectie with made-up results, or leave Andere vakken and the
  links out of the demo. The advice for wiskunde A, B, C and D can be shown in any case.
- **f. Docs:** `docs/manual-test.md` (also a 1.8 app next to 1.9, two secties on two PCs, every position of the setting); the release notes and "Wat is nieuw". They say who can see the results of other vakken,
  and that the school decides that first.
- **Stop 2 (the user):** the manual tests, also on a copy of real data (`.claude/rules/data-format.md`), before the release.
- **g.** `/step-finish`; after the merge the tag and the draft release (`docs/release.md`). Then `/milestone-closeout`.

**Views touched:** Overzicht adviezen (new), leerlingprofiel, the profielkeuzerapport (new), the demo. **Size:** L.

### The parked notes and M9

The planning went through `ROADMAP.md`, "Parked notes" (M6 decision 43). M9.1 b works in `rights/`: review 1.0 n9, if M8 left it. As far as the changed lines go: lines over 100 columns, the `u-*` utilities, and
files over 500 lines. The others stay parked.

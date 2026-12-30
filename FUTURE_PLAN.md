<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Future plan: milestones M7 and M8

**Temporary.** Plans of milestones that are planned ahead wait here while `PLAN.md` holds M6; nothing in this file is started before the milestone
in front of it is closed out. The M6 close-out moves part M7 into the fresh `PLAN.md`, the M7 close-out moves part M8; the last one deletes this file
(`docs/process/milestone-closeout.md`, section 6). `/next-step` reads only `PLAN.md`.

- [Part M7: Observaties and Onderwerpen together (1.7)](#part-m7-observaties-and-onderwerpen-together-17), decisions F1 to F18, steps M7.1 to M7.4
- [Part M8: Opmerkingen on questions and exams (1.8)](#part-m8-opmerkingen-on-questions-and-exams-18), decisions G1 to G23, steps M8.1 to M8.3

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

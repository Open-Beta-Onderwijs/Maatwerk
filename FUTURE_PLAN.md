<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Future plan: milestone M7, Observaties and Onderwerpen together (1.7)

**Temporary.** The plan of M7 waits here while `PLAN.md` holds M6; nothing in this file is started before M6 is closed out. The M6 close-out
moves it into the fresh `PLAN.md` and deletes this file (`docs/process/milestone-closeout.md`, section 6). `/next-step` reads only `PLAN.md`.

Planned in Claude desktop on 2026-12-29, against `main` at `2eda3a30`, before any step of M6 was built. Scope: `ROADMAP.md`.

## When this moves into PLAN.md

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

## 1. Decisions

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

## 2. Status

| Step | Title                                                | Size | Status  |
| ---- | ---------------------------------------------------- | ---- | ------- |
| M7.1 | Rules and data: category, link, archive, results     | M    | planned |
| M7.2 | Tab Observaties, Observatie bewerken and the archive | L    | planned |
| M7.3 | Scores invoeren and the combined tab                 | L    | planned |
| M7.4 | Opdrachten, rapport, demo and release 1.7.0          | L    | planned |

## 3. Steps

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
  domein can be chosen too (F4), and exam questions keep what they have. Taking out a vak or schoolsoort also takes out its link, and the window says so. "Naar archief" and "Uit archief", also in the menu of the card,
  with the reason when it is not possible (F7).
- **c. Observaties indelen** (board 174): all observaties without a category that the login may edit, four buttons each. Opslaan writes only what was
  chosen, one file at a time; what a colleague changed meanwhile is kept, and what failed stays in the list. A gast does not see the bar.
- **d. Offering:** Toets bewerken, Nieuwe toets, Poging toevoegen, the rubric editor and Opdracht bewerken list by category (F3), without archived
  ones that they do not have already. An archived one that they do have says "in archief".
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

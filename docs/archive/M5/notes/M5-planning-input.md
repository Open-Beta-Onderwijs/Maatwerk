<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# M5 planning input: Eindtermen and Doorlopende leerlijn

Input for the planning chat in Claude desktop, written by Claude Code on 2026-12-24. It says what the app
has today, what is known about the sources, and which questions the chat has to answer. It decides nothing:
the scope is the user's text in `ROADMAP.md` ("M5"), decisions go into `PLAN.md` section 1 (from 35 on).

## M5 in short

A sectie records what has to be learned (**Eindtermen**: domeinen, subdomeinen, onderwerpen, from the
examenprogramma and syllabus of each vak) and when it is taught (**Doorlopende leerlijn**: which
onderwerpen in which jaarlaag and periode). Both are menus in Instellingen, changed by the
sectievoorzitter and secretaris, read by docenten. Opdrachten and exam questions can be linked to
onderwerpen, so that Maatwerk can show where a student can still gain. M7 (exam composer) builds on it.

## What the app has today

- **No onderwerp anywhere.** A question has `id`, `section`, `number`, `max_points`, `rtti`, `kind`; an
  opdracht has `vakken`, `jaarlagen`, `schoolsoort`, `observaties`; an observatie has `subjects`,
  `jaarlagen`, `schoolsoort` (`docs/schemas/`).
- **Observaties already link exams to opdrachten:** an exam has `obs_ids`, and `opdrachten` per observatie.
- **Vakken (1.3):** `school.json` `vakken` with vakcodes, jaarlagen and schoolsoorten; own vakken (`x-…`,
  the onderbouw) have no legal code. A sectie holds one or more vakken and can combine schoolsoorten or
  vakken (`docs/reference/data-files-v3.md`, "Vakken (1.3)").
- **Periode** is a field of an exam, 1 to 5 in the forms. There is no list of periodes with dates.
- **Rights:** bestuur (voorzitter, secretaris) already changes the RTTI-uitleg and the combinations of the
  own sectie (`docs/reference/rights.md`); checked in core. Whether docenten see an Instellingen page they
  cannot change is new: they have none for these two today.
- **Precedents to copy:** Instellingen › RTTI-uitleg (texts per vakcode and jaarlaag, one file each in
  `templates/rtti/`), Combinatievakken / -groepen (bestuur only), and the vak catalogue: law text
  converted by `tools/vakcodes/vakcodes.mjs` to JSON that ships with the app.
- **AI:** the editor's assistant can take a syllabus PDF from a local `syllabus/` folder (ADR-0009).

## The sources

- **Structure:** an examenprogramma has domeinen (A, B, …), subdomeinen (B1, B2, …) and numbered
  eindtermen, and says which subdomeinen are in the centraal examen; the rest is schoolexamen. Seen in
  the [examenprogramma biologie vwo](https://www.examenblad.nl/2026/vwo/documenten/examenprogramma-biologie-vwo).
  Onderwerpen are not a level there: they come from the syllabus or the sectie.
- **They change during the life of this feature.** SLO's
  [planning of 2026](https://www.slo.nl/publish/pages/24449/planning-invoering-nieuwe-examenprogrammas-en-examinering-slo-2026.pdf):

  | Vakken                                                                       | First cohort | First centraal examen         |
  | ---------------------------------------------------------------------------- | ------------ | ----------------------------- |
  | wiskunde vmbo                                                                | Sept 2027    | 2029                          |
  | wiskunde E&M, N&G, N&T (havo/vwo), Nederlands, moderne talen, Latijn, Grieks | Sept 2029    | 2031 (vmbo, havo), 2032 (vwo) |
  | biologie, natuurkunde, scheikunde                                            | Sept 2029    | 2031 (vmbo, havo), 2032 (vwo) |
  | wiskunde D (new name to follow)                                              | Sept 2031    | none, schoolexamen only       |

  So for some years a school teaches the old programme in the higher jaarlagen and the new one below it.
  Wiskunde A, B and C get other names too; wiskunde C&M is a schoolexamen only, on vwo from 2029 and on havo
  from 2030.

- **SLO open data:** the examenprogramma's are published as JSON with domeinen, subdomeinen and eindtermen
  as separate items, [CC BY 4.0](https://data.overheid.nl/dataset/examenprogramma-s-slo-curriculum).
  Not checked: how complete and current it is, whether the API needs a key, and what the syllabus set
  holds. The law text itself has no copyright (M3 decision 60 used that). A licence for shipped content is
  a stop-and-ask item (`.claude/rules/deps-licences.md`).

## Questions for the planning chat

**Content**

1. Where do the domeinen and eindtermen come from: shipped with the app per vakcode and schoolsoort,
   imported by the sectie, or typed? May the sectie change shipped text, or only add to it?
2. Which levels does a teacher see and link: domein, subdomein, eindterm, onderwerp? Are onderwerpen the
   sectie's own list under a subdomein?
3. Onderbouw and own vakken have no examenprogramma: only own onderwerpen, or kerndoelen?
4. Old and new programme side by side: a version per vak, tied to the jaarlaag or to the cohort? What
   happens to links when a vak changes programme?
5. One list per schoolsoort, or one per vak with the schoolsoorten marked? And for combined vakken
   (wiskunde A & C) and schoolsoorten (Vwo & gymnasium)?

**Doorlopende leerlijn**

6. Is the leerlijn one standing plan per vak and schoolsoort, or one per school year (history, copying)?
7. Can an onderwerp be in several periodes and jaarlagen (repetition)? Hours or weeks as well, or only
   the periode?
8. Who sees it besides the sectie: docenten of other secties, gast, the admin?

**Links**

9. Opdracht: one or several onderwerpen, optional or required? Does an observatie get them too?
10. Exam question: one or several onderwerpen? Is it set in Toets bewerken, also after scores are in, and
    do a herkansing and a copied exam take it along?
11. "Alleen puntentotaal" exams and PO's have no such questions: left out?
12. What do existing opdrachten and exams show without links, and is there a quick way to fill them in?

**What it shows**

13. Results per onderwerp for a student, a group or both, and where: profile, exam overview, rapport,
    opdracht suggestions? These are **new numbers**: a function in `maatwerk-grades`, `/numbers-diff` and
    the user's OK. The rapport also means Typst goldens. This may be a step of its own, or a later
    milestone.
14. How many points or questions does an onderwerp need before a result is shown?

**Around it**

15. Data format: new files or fields, and `minAppVersion` (a 1.3 app that saves an exam must not drop the
    links). A stop-and-ask item.
16. What M6 (other taxonomies per question) and M7 (question metadata) need from the question fields now.
17. The demo: wiskunde only (M5 decision 31), with which onderwerpen and leerlijn?
18. The version: 1.5 in `ROADMAP.md`, but 1.4 was never used (M4 was merged into M3).

## What the chat delivers

As for M3 (`docs/archive/M3/PLAN.md` and `docs/archive/M3/notes/M3-design-round-21.md`):

- `PLAN.md`: decisions from 35 on, step sections from M5.2 on (goal, decisions, sub-tasks with files, stops,
  views touched, size), the status table;
- `ROADMAP.md`: the scope of M5 and its row, when they change;
- for a design round: mocks as `docs/design/mocks/M5*.dc.html` and `docs/notes/M5-design-round-22.md`
  with the board list and the choice per board.

After that, Claude Code does an intake check against the code before M5.2 starts, as it did for M3.

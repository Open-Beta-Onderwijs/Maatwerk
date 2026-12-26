<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Plan: milestone M5, Eindtermen and Doorlopende leerlijn

The plan of the current milestone. Planning happens in Claude desktop; Claude Code starts a step
with `/next-step`. Archived to `docs/archive/M5/` at the close-out
(`docs/process/milestone-closeout.md`). Milestones, M5's scope and intake: `ROADMAP.md`.

## 1. Decisions

Decisions that hold in M5, numbered from 1; in brackets the number in the M3 plan
(`docs/archive/M3/PLAN.md`), then the M2, M1 and phase 2 numbers where they have one. Not carried
over: M3 32-74 and 77-120, the decisions of steps M3.1-M3.7 (vakken, secties, combinations, groups
per exam, filters, numbers, the demo's content). What they decided is in the design spec
(`docs/design/README.md`), `docs/reference/` (`data-files-v3.md`, `grade-rules.md`, `rights.md`) and
the archived plan. Cite these decisions as `M5 decision <n>` (decision 28). New decisions: next
number, date, "user" or "Claude (tell the user)".

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Who                                                                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | (M3 1, M2 1, M1 1, 241, 2026-12-18) UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign                                                                                                                          | user                                                                                             |
| 2   | (M3 2, M2 2, M1 2, 242, 2026-12-18) Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                                                                                                                                                        | user                                                                                             |
| 3   | (M3 3, M2 3, M1 3, 243, 2026-12-18) The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                                                                                                                                               | user                                                                                             |
| 4   | (M3 4, M2 4, M1 4, 245, 2026-12-18) STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                                                                                                                                                      | user                                                                                             |
| 5   | (M3 5, M2 5, M1 5, 246, 2026-12-18) Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                                                                                                                                            | user                                                                                             |
| 6   | (M3 6, M2 6, M1 6, 247, 2026-12-18) `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                                                                                                                                                    | user                                                                                             |
| 7   | (M3 7, M2 7, M1 7, 248, 2026-12-18) Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`, and since M3 `/remote-session` (`docs/process/remote-session.md`). Subagent: `reviewer`                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 8   | (M3 8, M2 8, M1 8, 249, 2026-12-18) Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                                                                                                                                                     | user                                                                                             |
| 9   | (M3 9, M2 9, M1 9, 250, 2026-12-18) Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                                                                                                                                                 | user                                                                                             |
| 10  | (M3 10, M2 10, M1 10, 251, 2026-12-18) **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 11  | (M3 11, M2 11, M1 11, 252, 2026-12-18) A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                                                                                                                                                 | user                                                                                             |
| 12  | (M3 12, M2 12, M1 12, 253, 2026-12-18) CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                                                                                                                                                        | user                                                                                             |
| 13  | (M3 13, M2 13, M1 13, 254, 2026-12-18) Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 14  | (M3 14, M2 14, M1 14, 255, 2026-12-18) Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                                                                                                                                            | user                                                                                             |
| 15  | (M3 15, M2 15, M1 15, 256, 2026-12-18) Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                                                                                                                                              | user                                                                                             |
| 16  | (M3 16, M2 16, M1 16, 258, 2026-12-18) `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 17  | (M3 17, M2 17, M1 17, 259, 2026-12-18) The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                             |
| 18  | (M3 18, M2 18, M1 18, 260, 2026-12-18) The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 19  | (M3 19, M2 19, M1 19, 261, 2026-12-18) A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 20  | (M3 20, 31, 56; M2 20, M1 20, 2026-12-19, 2026-12-21) Milestones: M5 eindtermen and doorlopende leerlijn, M6 beoordeling (taxonomies and grading schemes in one milestone), M7 exam composer, M8 exam versions, answer sheets and scan grading. M4 was merged into M3; the numbers stay, and a version is set when its milestone is planned. Scopes in `ROADMAP.md`                                                                                                                                                              | user                                                                                             |
| 21  | (M3 21, M2 21, M1 22, 2026-12-19) The README is **Dutch**, written for teachers / secties and for school leaders / ICT. It holds the pitch, screenshots, the demo link and a short install section. The full install and build instructions move from the README to `docs/` (English, as now)                                                                                                                                                                                                                                    | user                                                                                             |
| 22  | (M3 22, M2 22, M1 23, 2026-12-19) README screenshots: Scores invoeren, an RTTI analysis, the Observaties → Opdrachten flow and a leerlingrapport (PDF). Made by a **Playwright script on the mock build** in the repo, so they can be made again after UI changes                                                                                                                                                                                                                                                                | user                                                                                             |
| 23  | (M3 23, M2 23, M1 25, 2026-12-19) Demo entry: a **role picker** on the login screen (docent, sectievoorzitter, beheer), no PIN. A banner says the data is made up and nothing is saved, with a link to the download; changes are gone on reload                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 24  | (M3 24, M2 24, M1 26, 2026-12-19) In the demo the **AI features are visible** with canned example messages and input: they show how it works and looks, without working. The data folder and file paths are hidden (gegevensmap, OneDrive conflict screens). Berichten and the editor stay                                                                                                                                                                                                                                       | user                                                                                             |
| 25  | (M3 25, M2 25, M1 27, 2026-12-19) The demo is built and deployed to **GitHub Pages under `/demo/`** by CI on every push to `main`                                                                                                                                                                                                                                                                                                                                                                                                | user                                                                                             |
| 26  | (M3 26, M2 26, M1 40, 2026-12-19) The mock's numbers become fast through **batch calls in `maatwerk-grades-wasm`** (`seAverageMany`, `yearAverageMany`, `trendMany`; exams sent once), like `examResultsMany`. `maatwerk-grades` is unchanged and the numbers stay identical (numbers-parity). Login, screen and year switches, overviews and saving scores all felt slow                                                                                                                                                        | user                                                                                             |
| 27  | (M3 27, M2 27, M1 41, 2026-12-19) The demo shows **pre-rendered** Typst output: the 10 opdrachten (editor preview, Opdrachten screen, Opdrachten genereren PDF), the rubric (preview and PDF) and **one sample rapport** for every toets. Rendered locally with maatwerk-cli by an npm script and committed; they do not follow edits                                                                                                                                                                                            | user                                                                                             |
| 28  | (M3 28, 2026-12-21, M2 close-out) Phase 3 decisions are cited with their milestone in code and docs (`M2 decision 33`), because the numbers restart in every `PLAN.md`; phase 1-2 numbers stand alone (`.claude/rules/docs.md`)                                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 29  | (M3 29, 2026-12-21, M2 close-out) The reviewer subagent may confirm a finding with a targeted run from PowerShell (one test, one Vitest file, a scratch test it deletes); it does not rerun the gate and never edits                                                                                                                                                                                                                                                                                                             | user                                                                                             |
| 30  | (M3 30, 75, 2026-12-21) **Release without its own PR:** the version bump is the last sub-task of the last step, and the tag run takes the packages of the green `main` run of the same commit when no signing secrets are set; with them it builds. The `main` run after a merge is not skipped (it keeps the caches warm). The build label comes from the Cargo version                                                                                                                                                         | user                                                                                             |
| 31  | (M3 76, 116, 2026-12-21, 2026-12-24) **The demo stays wiskunde-only,** and only the demo starts with the filter Havo on; the app itself starts at "Alle"                                                                                                                                                                                                                                                                                                                                                                         | user                                                                                             |
| 32  | (2026-12-24, M3 close-out) **The first step of M5, M5.1, is maintenance:** cross-spawn, the draft release that waits for the policy job, the badge cut off in Scores invoeren, the flaky watcher test on macOS. No release of its own: it ships with M5                                                                                                                                                                                                                                                                          | user                                                                                             |
| 33  | (2026-12-24, M3 close-out) **The logo stays off the rapport and the watermark off opdrachten;** the idea is dropped, not postponed (M3 decision 120)                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                             |
| 34  | (2026-12-24, M3 close-out) **With the PR of the previous step still open,** the user chooses each time: wait for the merge, or continue from its branch (`/next-step`)                                                                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 35  | (2026-12-24) **M5 covers:** Eindtermen, Doorlopende leerlijn, onderwerpen on opdrachten and exam questions, results per onderwerp (Toetsoverzicht, leerlingprofiel, rapport), and a new layout of Toets bewerken and Nieuwe toets. Left out: onderwerpen on observaties and rubrics, automatic opdracht suggestions, hours or weeks, a leerlijn per school year, syllabus text, kerndoelen                                                                                                                                       | user                                                                                             |
| 36  | (2026-12-24) **Domeinen, subdomeinen and eindtermen ship with the app** and are always shown; a sectie cannot change or hide them. Source: SLO's open data, checked against the current examenprogramma. The eindterm is text to read, not a level to link                                                                                                                                                                                                                                                                       | user                                                                                             |
| 37  | (2026-12-24) **Onderwerpen belong to the sectie.** An onderwerp sits under one subdomein, or under the domein when it has none (wiskunde B vwo, domein D)                                                                                                                                                                                                                                                                                                                                                                        | user                                                                                             |
| 38  | (2026-12-24) **A link points to** an onderwerp, or to the subdomein (or the domein without subdomeinen) when no onderwerp fits                                                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                             |
| 39  | (2026-12-24) **Suggested onderwerpen** come from the syllabi: short names, loaded by choice, from then on the sectie's own. An update never changes or removes the sectie's onderwerpen. In M5 for natuurkunde and wiskunde, havo and vwo; every vak gets its domeinen and subdomeinen                                                                                                                                                                                                                                           | user                                                                                             |
| 40  | (2026-12-24) **A repeatable generator** makes the catalogue and the suggestions. It is the first item of a new yearly update list (`docs/process/yearly-update.md`)                                                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 41  | (2026-12-24) **Badges:** a new suggestion is a proposal with "Nieuw" and Toevoegen; an item that ends has "Vervalt na examenjaar …". A badge stays until the voorzitter or secretaris handles it. Existing links keep working                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 42  | (2026-12-24) **Old and new examenprogramma side by side, by cohort.** M5 builds and tests this; the new programmes ship in a later update, once they are published                                                                                                                                                                                                                                                                                                                                                               | user                                                                                             |
| 43  | (2026-12-24) **The cohort follows from the examenjaar:** every programme and item has a first and last examenjaar; the examenjaar of a group is the end year of the school year plus the years left to the last jaarlaag of its schoolsoort. Example: vwo 4 in 2029-2030 has examenjaar 2032. No setting needed; it gives the dates of SLO's planning                                                                                                                                                                            | Claude (tell the user)                                                                           |
| 44  | (2026-12-24) **One list per vak and schoolsoort,** with "Kopieer onderwerpen van …". Vwo and gymnasium share one                                                                                                                                                                                                                                                                                                                                                                                                                 | user                                                                                             |
| 45  | (2026-12-24) **Combined vakken** (wiskunde A & C) keep a list and a leerlijn per vak; a shared exam or opdracht shows both, grouped per vak                                                                                                                                                                                                                                                                                                                                                                                      | user                                                                                             |
| 46  | (2026-12-25) **Havo and vwo are combined in one class only in the onderbouw,** never in the bovenbouw. An exam of such a class offers the lists of both schoolsoorten, grouped; there they will overlap more. An onderwerp that was copied from one list to the other stands in the picker once and links both. A student sees the results of the list of their own schoolsoort                                                                                                                                                  | user (picker and results: Claude, tell the user)                                                 |
| 47  | (2026-12-25) **Own domeinen and subdomeinen,** for the onderbouw and for bovenbouw content outside the programme: numbered X1, X1.1 by Maatwerk, an own colour and the label "Eigen", under the heading "Van de sectie". Not inside an official domein. An own onderwerp can name the bovenbouw subdomein it prepares for (optional, information only)                                                                                                                                                                           | user                                                                                             |
| 48  | (2026-12-24, 2026-12-25) **Doorlopende leerlijn:** one standing plan per vak and schoolsoort (a separate one for a new programme), jaarlagen by periodes. A hoofdstuk sits in one jaarlaag and one or two consecutive periodes and holds onderwerpen or whole subdomeinen; onderwerpen without a hoofdstuk are possible. An onderwerp may come back: the first place is Introductie, later ones Herhaling. **(2026-12-26, user)** A hoofdstuk may also hold a whole domein (decision 132)                                        | user                                                                                             |
| 49  | (2026-12-25) **The number of periodes** is a setting of the school, 1 to 5 (2026-12-26, user; was 3 to 5), changed only by the admin. The leerlijn and the exam forms use it. Without the setting it is 5, as today. **(2026-12-26, user)** Raising is possible at any time; lowering only when no exam or PO sits in a periode that would go (one in periode 3: from 5 to 3, not to 2). See decision 134                                                                                                                        | user (default: Claude, tell the user)                                                            |
| 50  | (2026-12-24) **Rights:** the voorzitter and secretaris change both menus of the own sectie, docenten read them, the admin sees and changes every sectie. Others see only the names on opdrachten they may already open                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 51  | (2026-12-25) **An exam question can have several onderwerpen;** the sectie chooses how it counts: **Verdeelde punten** (default: each onderwerp gets an equal part) or **Volle punten** (each gets all points). It works at once for earlier exams; grades never change                                                                                                                                                                                                                                                          | user                                                                                             |
| 52  | (2026-12-25) With Verdeelde punten the points are divided per vak, so each vak of a combined exam adds up. In a total of a subdomein or domein a question counts once, also with Volle punten                                                                                                                                                                                                                                                                                                                                    | user (first part: Claude, tell the user)                                                         |
| 53  | (2026-12-25) **Opdrachten** can have several onderwerpen, never required. **Exam questions** can be linked at any time, also after scores; that never asks for confirmation. A copied exam keeps its links; a herkansing or inhaal starts from the original's where the questions are the same. Totaal exams and PO's have none. Several questions can be linked at once                                                                                                                                                         | user                                                                                             |
| 54  | (2026-12-25) **Results per onderwerp are new grade numbers** in `maatwerk-grades`, by today's RTTI rules: normal questions only, N and an invalid score are 0 of the maximum, empty is left out, a group is pooled points. In the profile the best attempt counts and diagnostic exams do not. **They need the user's OK before the merge**                                                                                                                                                                                      | user (rules: Claude, tell the user)                                                              |
| 55  | (2026-12-25) **A percentage everywhere,** also for an onderwerp with one question; the number of questions stands next to it                                                                                                                                                                                                                                                                                                                                                                                                     | user                                                                                             |
| 56  | (2026-12-25) **Toetsoverzicht:** a tab Onderwerpen with bars for all students and a table student by onderwerp, with a row per group. **Leerlingprofiel:** a tab Onderwerpen with bars per domein; a switch for the chosen school year or "Alle jaren"                                                                                                                                                                                                                                                                           | user                                                                                             |
| 57  | (2026-12-25) **Rapport:** a block Onderwerpen under the Scoretabel whenever questions are linked, drawn like the Scoretabel: the length of the line is the maximum, no percentage of the student, Gemiddeld as "3,6 / 4,5 (80%)" (percentage from the rounded average, as in the Scoretabel)                                                                                                                                                                                                                                     | user                                                                                             |
| 58  | (2026-12-25) **Toets bewerken** (board 151 B): questions grouped per opgave, with the number of questions and points in the heading. Columns: Vraag, Punten (spinner), Type, RTTI, Bonus / diag (N, B, D), Onderwerpen, 24 px apart. Tabs Vragen, Gegevens en groepen, Observaties. Replaces variant A, chosen earlier that day                                                                                                                                                                                                  | user                                                                                             |
| 59  | (2026-12-25) **Opgaven always count up:** "Nieuwe opgave vanaf deze vraag", "Samenvoegen met vorige", adding and removing renumber everything below. "+ Vraag" per opgave, "+ Vraag" and "+ Opgave" at the bottom. The checkboxes for several questions at once (Punten, Type, RTTI, Bonus / diag, onderwerp) stay in this variant                                                                                                                                                                                               | user (checkboxes: Claude, tell the user)                                                         |
| 60  | (2026-12-25) **Nieuwe toets** (board 152 B): gegevens left, groepen right. PTA and D become one choice Soort (Toets, PTA, Diagnostisch); the stored fields stay. Below: Weging, Weging SE, Taxonomie / Cijferbepaling, N-term, Cesuur / Nummering. With "Alleen totaal" the Puntentotaal stands next to Nummering                                                                                                                                                                                                                | user (Puntentotaal: Claude, tell the user)                                                       |
| 61  | (2026-12-25) **Greyed out until M6:** the taxonomies OBIT, Bloom and Geen, and the cijferbepaling Cesuur with two fields. They hold their place, cannot be chosen and store nothing                                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 62  | (2026-12-25) The menu overhaul is a step of its own, before the links, so the column Onderwerpen is built once                                                                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                             |
| 63  | (2026-12-25) **Data format:** the lists, the leerlijn and the links are new files and fields. **They need the user's OK**, with `minAppVersion` 1.5.0 so an older app cannot drop links                                                                                                                                                                                                                                                                                                                                          | user (OK at the stop of M5.4)                                                                    |
| 64  | (2026-12-25) **Version 1.5.0** (1.4 is skipped, so the number matches the milestone). **The demo** (wiskunde only, decision 31) shows onderwerpen, a filled leerlijn, linked exams and the results                                                                                                                                                                                                                                                                                                                               | user                                                                                             |
| 65  | (2026-12-25) Profiel and rapport (M5.10) come last before the release: when M5 takes too long, 1.5.0 can ship without them                                                                                                                                                                                                                                                                                                                                                                                                       | Claude (tell the user)                                                                           |
| 66  | (2026-12-25) **Type per question:** Open vraag, or MC with 2 to 6 opties. A new stored field, so the user's OK on the data format comes first; a question without it is an Open vraag. It changes no points or grades and may change after scores. M7 and M8 build on it                                                                                                                                                                                                                                                         | user (rules: Claude, tell the user)                                                              |
| 67  | (2026-12-25) **A new exam starts with one opgave and one vraag;** Aantal vragen is gone. A new question takes the points and type of the one before it, RTTI T1 as today. Observaties is the third step, optional: Opslaan is there from step 2. The herkansing window keeps its Aantal vragen                                                                                                                                                                                                                                   | user (from the second sentence: Claude, tell the user)                                           |
| 68  | (2026-12-25, intake check) **Empty questions in the block Onderwerpen of the rapport count as 0 of their maximum,** as in the leeradvies and RTTI bars there (grade rule 24). The Toetsoverzicht and the profiel leave them out. Changes decision 54 for the rapport                                                                                                                                                                                                                                                             | user                                                                                             |
| 69  | (2026-12-25, intake check) **The percentage behind Gemiddeld in that block comes from the unrounded average,** as in the Scoretabel (grade rule 15): 2,25 of 3 is "2,3 / 3 (75%)". Corrects decision 57                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 70  | (2026-12-25, intake check) **Herkansing and inhaal: a choice "Vragen van het origineel overnemen",** off by default. On: points, type, RTTI, bonus / diag and onderwerpen come along, and Aantal vragen does not apply. Off: blank questions with Aantal vragen, as today. Replaces "where the questions are the same" in decision 53. The app has no copy of an exam, so that part of decision 53 has no work                                                                                                                   | user                                                                                             |
| 71  | (2026-12-25, intake check) **An onderwerp in use that is removed is archived:** gone from the lists, the picker and the leerlijn, while existing links and results keep its name. One without links is deleted. The same for an own domein or subdomein (Claude, tell the user)                                                                                                                                                                                                                                                  | user                                                                                             |
| 72  | (2026-12-25, intake check) **M5.7, M5.8 and M5.10 stay whole.** Each has a fixed point halfway to `/pause` and go on in a fresh session                                                                                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 73  | (2026-12-25, intake check) **At most 20 opgaven** (I-XX, A-T, 1-20), was 10. At 20 the buttons that add one are off, with the reason                                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                             |
| 74  | (2026-12-25, intake check) **Vmbo-gl and vmbo-tl share one list and leerlijn** for a vak when the catalogue gives them the same examenprogramma, as vwo and gymnasium do. Bb and kb each have their own. Adds to decision 44                                                                                                                                                                                                                                                                                                     | user                                                                                             |
| 75  | (2026-12-25, intake check) **A student with several schoolsoorten** sees the results of the lists of all of them, a copied onderwerp once; with one schoolsoort only that list. In "Alle jaren" each exam follows the schoolsoort of its own school year. Adds to decision 46                                                                                                                                                                                                                                                    | user                                                                                             |
| 76  | (2026-12-25, intake check) **The app version becomes 1.5.0 in M5.4,** before the first write that raises `minAppVersion` to 1.5.0; a 1.3.0 build would lock itself out (M3.2 did the same). The release itself stays in M5.11                                                                                                                                                                                                                                                                                                    | Claude (tell the user)                                                                           |
| 77  | (2026-12-25, intake check) **A gast reads** the lists and the leerlijn of the sectie, as the other data of the sectie, and has no Instellingen tab                                                                                                                                                                                                                                                                                                                                                                               | Claude (tell the user)                                                                           |
| 78  | (2026-12-25, Stop 0 of M5.2) **SLO's dataset is used under CC BY 4.0,** as a separate data file under its own licence, not relabelled AGPL. The code around it stays AGPL. SLO is not asked to confirm the licence first                                                                                                                                                                                                                                                                                                         | user                                                                                             |
| 79  | (2026-12-25, Stop 0 of M5.2) **The attribution** stands in Over Maatwerk (Dutch), in `THIRD_PARTY_LICENSES.md` and in the generated `THIRD_PARTY_NOTICES.txt`: source, licence, that Maatwerk selected, converted and corrected the data, and that SLO is not involved. `deny.toml` does not change                                                                                                                                                                                                                              | user                                                                                             |
| 80  | (2026-12-25, Stop 0 of M5.2) **The check is against the law text,** the Regeling examenprogramma's voortgezet onderwijs (BWBR0022061, version 2026-10-01, XML), not the PDFs on examenblad.nl                                                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 81  | (2026-12-25, Stop 0 of M5.2) **The new wiskunde vmbo** (vakcode 1156, Staatscourant 2026, 33642) stays out of M5.2. It is the first catalogue update afterwards and must ship before August 2027 (`ROADMAP.md`, intake)                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 82  | (2026-12-25, Stop 0 of M5.2) **Vakken that SLO's dataset lacks** (praktijkgericht, beroepsgericht, elementaire talen and so on) stay out of the catalogue and are listed in `docs/notes/M5.2-catalogue.md`                                                                                                                                                                                                                                                                                                                       | user                                                                                             |
| 83  | (2026-12-25, Stop 1 of M5.2) **The content of wiskunde A-D and natuurkunde** (havo, vwo) in the catalogue is approved, as shown on the overview of `f5466d9f`                                                                                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 84  | (2026-12-25, Stop 1 of M5.2) **The 154 corrections** of SLO's data against the law text (`tools/eindtermen/correcties.json`) are approved. A later change of the content is told to the user separately                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 85  | (2026-12-25, Stop 1 of M5.2) **Filosofie:** the subdomeinen after the first (B2, B3 and so on) stay CE, as SLO has them; the law leaves it open                                                                                                                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 86  | (2026-12-25, Stop 1 of M5.2) **The vakcode table** (`tools/eindtermen/tabel.mjs`) is approved with its doubtful cases as built: languages on 1001-1009 only, beeldende vorming 0417-0422, maatschappijkunde 1127, Fries vmbo for all leerwegen, wiskunde vmbo 0153 up to and including 2029                                                                                                                                                                                                                                      | user                                                                                             |
| 87  | (2026-12-25, Stop 1 of M5.2) **The eindterm texts of the other havo and vwo vakken** are compared with the law text in the yearly update (M5.3 d), not in M5.2                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                             |
| 88  | (2026-12-25) **The eindterm texts of 18 more vwo programmes are compared in full with the law text** at the start of M5.3 (its first sub-task lists them): those the user teaches at a gymnasium, vwo only, without bedrijfseconomie. Narrows decision 87; the other havo and vwo programmes stay for the yearly update                                                                                                                                                                                                          | user                                                                                             |
| 89  | (2026-12-25) **The changes to the M5.2 catalogue after its approval** (Stop 1, decision 84) are approved: the list "Changed after the approval" in `docs/notes/M5.2-catalogue.md`, 165 corrections as in `1805da9b`. The corrections of the 18 vwo programmes (decision 88) are not part of this                                                                                                                                                                                                                                 | user                                                                                             |
| 90  | (2026-12-25, Stop 0 of M5.3) **Only our own names and the item numbers of the syllabi ship.** No syllabus text, also not shortened or reworded sentences, in the app, the repo, a commit or a review table; the PDFs stay outside the repo. Source line in the app: "De namen van de onderwerpen zijn van Maatwerk. De nummers verwijzen naar de syllabi centraal examen 2027 en 2028 van het College voor Toetsen en Examens (examenblad.nl). Het CvTE is niet betrokken bij Maatwerk." In English in `THIRD_PARTY_LICENSES.md` | user                                                                                             |
| 91  | (2026-12-25, Stop 0 of M5.3) **Style and detail of the names** as in the example for wiskunde B vwo, B5: Lineaire en kwadratische vergelijkingen (B5.1, B5.2); Machts- en wortelvergelijkingen (B5.3); Exponentiële en log. vergelijkingen (B5.4); Snijpunten van twee grafieken (B5.5); Ongelijkheden (B5.6, B5.10); Stelsels van lineaire vergelijkingen (B5.7); Vergelijking opstellen bij een situatie (B5.8); Vergelijkingen met een parameter (B5.9)                                                                       | user                                                                                             |
| 92  | (2026-12-25, Stop 0 of M5.3) **Subdomeinen without a syllabus** (schoolexamen only, and all of wiskunde D) get a few names each from the law text, without numbers                                                                                                                                                                                                                                                                                                                                                               | user                                                                                             |
| 93  | (2026-12-25, Stop 0 of M5.3) **The 39 corrections of the 18 vwo programmes** (decision 88) are approved                                                                                                                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 94  | (2026-12-25, Stop 0 of M5.3) **The same mistakes in the havo programmes,** and similar typing errors in other programmes, are corrected too, each checked against its own law text                                                                                                                                                                                                                                                                                                                                               | user                                                                                             |
| 95  | (2026-12-25, Stop 0 of M5.3) **Informatica: the domeinen G-R are marked as a choice** (`keuze`), havo and vwo                                                                                                                                                                                                                                                                                                                                                                                                                    | user                                                                                             |
| 96  | (2026-12-25, Stop 0 of M5.3) **Filosofie eindterm 1** stays as it is                                                                                                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                             |
| 97  | (2026-12-25, Stop 1 of M5.3) **Natuurkunde vwo, E1:** the four names of our own choice (Fasen en faseovergangen, Warmtetransport, Soortelijke warmte, Vervorming van materialen) stay                                                                                                                                                                                                                                                                                                                                            | user                                                                                             |
| 98  | (2026-12-25, Stop 1 of M5.3) **"Soorten kansverdelingen"** (wiskunde A and C vwo, E5) becomes two onderwerpen, "Binomiale verdeling" and "Normale verdeling". The recommendation was "yes, if you teach both"; the user's "All fine" is read as yes                                                                                                                                                                                                                                                                              | user                                                                                             |
| 99  | (2026-12-25, Stop 1 of M5.3) **The other names that were in doubt** stay as they are, those of havo included (list in `docs/notes/M5.3-onderwerpen.md`)                                                                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 100 | (2026-12-25, Stop 1 of M5.3) **No names where the law names no content,** or only what the subdomein is called, and none for the keuzeonderwerpen. Limits decision 92                                                                                                                                                                                                                                                                                                                                                            | user                                                                                             |
| 101 | (2026-12-25, Stop 1 of M5.3) **Domein A:** no names in wiskunde; natuurkunde has five (havo) and seven (vwo). The summary for the user said six for havo; the list itself had five                                                                                                                                                                                                                                                                                                                                               | user                                                                                             |
| 102 | (2026-12-25, Stop 1 of M5.3) **The exact corrections of decisions 94 (66) and 95 (24)** are approved, as listed in `docs/notes/M5.2-catalogue.md` at `43a4eedd`                                                                                                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 103 | (2026-12-25, Stop 1 of M5.3) **All other suggested names** are approved, as in `43a4eedd`. A later change is told to the user separately                                                                                                                                                                                                                                                                                                                                                                                         | user                                                                                             |
| 104 | (2026-12-25, Stop 1 of M5.4) **A loaded suggestion gets its own id** (`ow-…`); the suggestion stands in `bron`                                                                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                             |
| 105 | (2026-12-25, Stop 1 of M5.4) **A copied onderwerp gets its own id** with `herkomst`, the first one it was copied from. A link to it names the ids of both lists                                                                                                                                                                                                                                                                                                                                                                  | user                                                                                             |
| 106 | (2026-12-25, Stop 1 of M5.4) **MC is `type: "mc"` with `opties`** 2-6; an Open vraag has neither field                                                                                                                                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 107 | (2026-12-25, Stop 1 of M5.4) **A 1.3 app becomes read-only** (`minAppVersion` 1.5.0) at the first save of a list, a leerlijn, a link or an MC question, or of an exam with an eleventh opgave. A warning stands before it (a screen: M5.5)                                                                                                                                                                                                                                                                                       | user                                                                                             |
| 108 | (2026-12-25, Stop 1 of M5.4) **The leerlijn is a file per programme,** so an old and a new one stand side by side                                                                                                                                                                                                                                                                                                                                                                                                                | user                                                                                             |
| 109 | (2026-12-25, Stop 1 of M5.4) **Vmbo-gl and vmbo-tl share one file** (decision 74); a sectie splits it by hand when it needs to                                                                                                                                                                                                                                                                                                                                                                                                   | user                                                                                             |
| 110 | (2026-12-25, Stop 1 of M5.4) **X numbers follow from the order** and are not stored                                                                                                                                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 111 | (2026-12-25, Stop 1 of M5.4) **Onderwerpen without a hoofdstuk** are a hoofdstuk without a name. Replaces `los` in the sketch of M5.4                                                                                                                                                                                                                                                                                                                                                                                            | user                                                                                             |
| 112 | (2026-12-25, Stop 1 of M5.4) **Suggestions left unticked** in the load window are remembered as handled                                                                                                                                                                                                                                                                                                                                                                                                                          | user                                                                                             |
| 113 | (2026-12-25, Stop 1 of M5.4) **A vak with a list or a leerlijn** can move to another sectie, but cannot be removed or get another code                                                                                                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 114 | (2026-12-25, Stop 1 of M5.4) **Restoring an older `school.json`** keeps the highest `minAppVersion`                                                                                                                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 115 | (2026-12-25, Stop 1 of M5.4) **The item numbers follow the newest syllabus** once the two examenjaren differ, and the source line then names that year only. Now nothing changes: the numbers of 2027 and 2028 are the same                                                                                                                                                                                                                                                                                                      | user                                                                                             |
| 116 | (2026-12-25, Stop 1 of M5.4) **Wiskunde A havo 23 (C2): "Maximum en minimum van een formule" becomes "Extremen",** as in wiskunde A vwo. Changes decision 103 for this name; the id stays                                                                                                                                                                                                                                                                                                                                        | user                                                                                             |
| 117 | (2026-12-25, Stop 1 of M5.4) **The data format** of `docs/reference/data-files-v3.md`, "Eindtermen en leerlijn (1.5)", is approved as proposed at `0f084517`, with `minAppVersion` 1.5.0 (decision 63) and the app version 1.5.0 (decision 76). A further field, another meaning, a migration or an earlier raise is a new question. Also the OK on `type`, `opties` and `onderwerpen` for M5.7 and M5.8                                                                                                                         | user                                                                                             |
| 118 | (2026-12-25, end of M5.4) **Removing an onderwerp in use** always archives it, never deletes it. A place in the leerlijn counts as use. Adds to decision 71                                                                                                                                                                                                                                                                                                                                                                      | user                                                                                             |
| 119 | (2026-12-25, end of M5.4) **A loaded suggestion that is deleted** counts as "not wanted" and does not come back as "Nieuw"; it can still be loaded again by hand. Adds to decision 112                                                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 120 | (2026-12-25, end of M5.4) **A copy leaves out "Bereidt voor op"** (`bereidtVoorOp`)                                                                                                                                                                                                                                                                                                                                                                                                                                              | user                                                                                             |
| 121 | (2026-12-25, end of M5.4) **Splitting vmbo-gl and vmbo-tl splits the leerlijnen too;** archived onderwerpen stay in the old file. Adds to decision 109                                                                                                                                                                                                                                                                                                                                                                           | user                                                                                             |
| 122 | (2026-12-25, end of M5.4) **The code of a new own vak** has at most 40 characters                                                                                                                                                                                                                                                                                                                                                                                                                                                | user                                                                                             |
| 123 | (2026-12-25, end of M5.4) **What refuses a save of a list or leerlijn:** dropping an id in use, and a structural problem that the file did not have yet. An `onder` or link that this version does not know never refuses one                                                                                                                                                                                                                                                                                                    | user (2026-12-25)                                                                                |
| 124 | (2026-12-25, end of M5.4) **A restored `school.json`** gets the highest `minAppVersion` of the disk, the snapshots and what the data needs (decision 114). When the file on disk has no version any more, an exam or opdracht that does not open counts as needing 1.5.0                                                                                                                                                                                                                                                         | user (2026-12-25)                                                                                |
| 125 | (2026-12-25, end of M5.4) **Bad values:** `periodes` or `onderwerpTelling` is refused on a write and a warning in Gegevenscontrole; a question of type `mc` without `opties` is an error there                                                                                                                                                                                                                                                                                                                                   | user (2026-12-25)                                                                                |
| 126 | (2026-12-25, end of M5.4) **A hoofdstuk counts at its last periode** when the number of periodes is lowered; the counts come with the admin's `school_usage`                                                                                                                                                                                                                                                                                                                                                                     | user (2026-12-25)                                                                                |
| 127 | (2026-12-25, end of M5.4) **The text and date of "Nieuw in deze versie" 1.5.0** as they stand in `wat-is-nieuw.md`; M5.11 settles them with the release notes                                                                                                                                                                                                                                                                                                                                                                    | user (2026-12-25)                                                                                |
| 128 | (2026-12-25, end of M5.4) (review M2) **After a split a link of before it,** to an id of gl, counts as use for tl too. Copies between havo and vwo do not count for each other                                                                                                                                                                                                                                                                                                                                                   | user (2026-12-25)                                                                                |
| 129 | (2026-12-25, end of M5.4) (review m6) **The suggestions that gl had loaded** count as handled in the new list of tl, so they are not "Nieuw" there                                                                                                                                                                                                                                                                                                                                                                               | user (2026-12-25)                                                                                |
| 130 | (2026-12-25, end of M5.4) (review m5) **`onderwerp_namen` leaves out an opdracht** that the login may not open or that is damaged, instead of refusing the call                                                                                                                                                                                                                                                                                                                                                                  | user (2026-12-25)                                                                                |
| 131 | (2026-12-25, end of M5.4) (review n7) **"Kopieer onderwerpen van …" also takes another vak** of the same sectie, for the onderbouw. Wider than decision 44                                                                                                                                                                                                                                                                                                                                                                       | user (2026-12-25)                                                                                |
| 132 | (2026-12-26) **A hoofdstuk takes onderwerpen, whole subdomeinen and whole domeinen.** Choosing a (sub)domein shows its onderwerpen, all ticked; the user can untick the ones that are done elsewhere. While all are ticked the (sub)domein itself is stored, so an onderwerp added later belongs to the hoofdstuk too; else the ticked onderwerpen are stored, and whole subdomeinen of a partly chosen domein stay whole                                                                                                        | user                                                                                             |
| 133 | (2026-12-26) **A partly chosen (sub)domein stays visible in the hoofdstuk,** as a weak link: grey around its onderwerpen, with "3 van 5" and a tooltip about new onderwerpen. It is derived from `onder` and not stored, so an onderwerp that was added by itself shows its subdomein too; a domein shows when more than one of its subdomeinen is there                                                                                                                                                                         | user (derived, the domein rule and the wording: Claude, tell the user)                           |
| 134 | (2026-12-26) **What blocks a lower number of periodes:** exams and PO's of the current and later school years. Those of earlier years do not, and keep and show their periode; hoofdstukken do not either, they stay visible and the setting says how many before the save. The core refuses on the save, against the data of that moment, and names the periode and the numbers; it also refuses when an exam cannot be read                                                                                                    | user (when use cannot be read, and the current school year from 1 August: Claude, tell the user) |
| 135 | (2026-12-26) **The last missing onderwerp makes its (sub)domein whole** in the hoofdstuk, also when it is dragged in or comes by the menu or "Inplannen" (as decision 132 in the window)                                                                                                                                                                                                                                                                                                                                         | user                                                                                             |
| 136 | (2026-12-26) **Docenten see "Nog niet ingepland"** in the leerlijn too; they only cannot change it. Without a plan they only read who makes one                                                                                                                                                                                                                                                                                                                                                                                  | user (without a plan: Claude, tell the user)                                                     |

## 2. Working rules

- Read at the start of a step (`/next-step` does this): `CLAUDE.md`, this file's sections 1-3,
  the step's section, `docs/STATE.md`. Not the archive.
- One branch per step, `step/M5.<k>-slug` from `main`. A commit per sub-task with the tree green
  (build, tests); STATE updated after each sub-task.
- The step's section lists sub-tasks and **Stop** points; at a stop, report and wait.
- Numbers: a change to a grade, average, SD, percentage or rapport number needs `/numbers-diff`
  and the user's OK. Data format: `.claude/rules/data-format.md`.
- Screens: the catalogue before/after of the touched views in the scratchpad for the user; ARIA
  snapshots change only for those views.
- End of step: `/step-finish` (full gate, reviewer subagent, triage, STATE to the archive, PR).
  The user merges on GitHub. No release per step: one when M5 ends.
- Out of context or usage: `/pause`; continue in a fresh session with `/resume`.

## 3. Status

| Step  | Title                                   | Size | Status  |
| ----- | --------------------------------------- | ---- | ------- |
| M5.1  | Maintenance                             | S    | done    |
| M5.2  | Examenprogramma catalogue               | L    | done    |
| M5.3  | Suggested onderwerpen, yearly update    | L    | done    |
| M5.4  | Data model, rights and periodes (core)  | L    | done    |
| M5.5  | Instellingen › Eindtermen               | L    | done    |
| M5.6  | Instellingen › Doorlopende leerlijn     | L    | done    |
| M5.7  | Toets bewerken and Nieuwe toets         | L    | planned |
| M5.8  | Onderwerpen on questions and opdrachten | L    | planned |
| M5.9  | Results in the Toetsoverzicht           | L    | planned |
| M5.10 | Leerlingprofiel and rapport             | L    | planned |
| M5.11 | Demo, docs and release 1.5.0            | M    | planned |

## 4. Steps

M5 was planned in Claude desktop on 2026-12-24 and 2026-12-25 (decisions 35-67). Design round 22:
`docs/notes/M5-design-round-22.md`, mocks `docs/design/mocks/M5*.dc.html`. The input was
`docs/notes/M5-planning-input.md`. M5.1 ran beside it. Before M5.2 starts, Claude Code checks the
plan against the code, as for M3; what it finds goes into section 1. That check was done on 2026-12-25
(decisions 68-77); where they differ from 35-67, the later number holds.

Two kinds of stop need the user's explicit OK and are never assumed from this plan: a change of the
**data format** (M5.4, M5.7, M5.8) and new **grade numbers** (M5.9, M5.10).

### M5.1 Maintenance

Goal: four small items from the intake (M5 decision 32) and one added by the user (e), each its own
commit. Size S. Branch
`step/M5.1-maintenance`. No data format, no grade numbers, no goldens.

- **a. cross-spawn:** `npm audit fix` (development only; three advisories, one critical audit
  result). Only `package-lock.json` changes; `npm audit` is clean afterwards.
- **b. Draft release waits for the policy job** (review M3.7 n1): add the policy job to `needs` of the
  job "Draft release" in `.github/workflows/ci.yml`, and adjust `docs/release.md` section 4, which
  says that the draft does not wait. Its first real run is the next tag.
- **c. Badge in Scores invoeren:** in a window of 900 to 1000 pixels wide a longer badge (HV101) is
  partly behind the "?" button. An e2e test at 900 pixels that fails first.
- **d. Flaky watcher test on macOS:** `driver_reports_external_writes_but_not_own_writes` (an extra
  `config.json` event; the event timing of FSEvents is the likely cause). Find the cause first; the
  test keeps checking that own writes are not reported. When the app itself reports an own write,
  that is a bug to tell the user about, not a test to loosen.
- **e. Space between folded category headers** (user, 2026-12-24): in Leerlingen, Groepen and Toetsen
  the space between the collapsible category headers is good when they are open, but too big when they
  are closed. Make it smaller for closed ones; open ones stay as they are. Start at `.cat` and
  `.cat--jaarlaag` in `ui/src/styles/cards.css` (`margin-top` 18px and 34px, open or closed).

Stop: none planned. For the user's look at the PR: Scores invoeren in a narrow window, and the three tabs
with folded categories, before and after.

### M5.2 Examenprogramma catalogue

**Goal:** the domeinen, subdomeinen and eindtermen of every vak of the vakcodetabel that has an
examenprogramma ship with the app as one checked JSON file, made by a script that can run again.

**Decisions:** 36, 40, 42, 43, 74, 78-88.

**Sub-tasks:**

- **Stop 0 (licence): answered 2026-12-25** (decisions 78-82): SLO's data under CC BY 4.0 with the approved
  attribution. The attribution lands in the same commit as the data.
- **a. Generator** `tools/eindtermen/examenprogramma.mjs`: reads a pinned commit of the dataset (107
  programmes; four files, 1.7 MB) and writes `crates/maatwerk-core/assets/eindtermen/programmas.json`:
  per programme the vakcodes, schoolsoorten, source, date, first and last examenjaar; per item a permanent
  id (SLO's), code (`C2`), name, eindterm text, CE/SE. Codes and names normalised ("Subdomein C3." and
  "Subdomein C3:"). Vakcodes through a hand-made table from SLO title to vakcode. Test with a fixture.
- **b. Check against the current text:** most programmes say "versie 2020". Compare with the law text
  (decision 80): the wiskunde and natuurkunde ones (havo, vwo) in full, the others on their list of domeinen; a list of
  differences and vakken without a programme in `docs/notes/M5.2-catalogue.md`. Corrections go in a patch file
  that the generator applies.
- **c. Core:** `maatwerk-core::eindtermen::catalogue` (`include_str!`, as `vakken::catalogue`), lookup by the
  codes of the vak (not its key: natuurkunde is `1023` and in the vmbo `0173`), schoolsoort and examenjaar
  (decision 43) with tests on the first cohorts: vmbo wiskunde 2029, havo 2031, vwo 2032. A made-up second
  programme in the tests shows two programmes side by side. It also says whether two schoolsoorten have
  the same programme (gl and tl, decision 74).
- **Stop 1: answered 2026-12-25** (decisions 83-87): the summary for the user: counts per schoolsoort, wiskunde A-D and natuurkunde in full, the
  differences found, the vakken without a programme.
- **d. Finish:** `/step-finish`.

**Views touched:** none. **Size:** L.

### M5.3 Suggested onderwerpen and the yearly update

**Goal:** short, concrete onderwerpen for wiskunde and natuurkunde (havo, vwo) from the syllabi, and a written
procedure to renew them every year.

**Decisions:** 39-41, 87-103.

**Sub-tasks:**

- **First: the law text of 18 vwo programmes** (decision 88), before Stop 0 is answered: compare every eindterm text of
  these programmes with the Regeling (BWBR0022061, as in M5.2 b): Nederlands, Engels, Frans, Duits, Latijn, Grieks,
  scheikunde, biologie, informatica, geschiedenis, aardrijkskunde, economie, maatschappijleer, filosofie, CKV,
  kunst (algemeen), kunst (beeldende vormgeving), lichamelijke opvoeding; vwo only. Clear mistakes go through
  `correcties.json` with the passage of the law and are listed for the user; what the law leaves open becomes a
  question. Update `docs/notes/M5.2-catalogue.md` and `controle.omvang` in the generator.
- **Stop 0 (copyright): answered 2026-12-25** (decisions 90-96). The syllabi carry a copyright notice of the CvTE. Read the conditions and propose what
  ships: own short names with the item number of the syllabus, no syllabus text. Ask the user.
- **a. Generator** `tools/eindtermen/onderwerpen.mjs`: the specific eindtermen from SLO's syllabus set (up to
  examenjaar 2024) and the newer syllabi from examenblad.nl (the yearly Regeling syllabi centrale examens
  lists them; changes are marked yellow). The syllabi stay in a git-ignored folder.
- **b. Names:** Claude Code drafts short names (at most about 40 characters; several specific eindtermen may be
  one onderwerp) in a review table; the app uses no AI for this. Output
  `assets/eindtermen/onderwerpen.json`: permanent id, subdomein id, name, syllabus numbers, first and last
  examenjaar. An id is never reused.
- **c. Diff report:** last year against this year: new, ended, renamed, unsure. SLO's set shows why a person must
  look: from 2023 to 2024 wiskunde B vwo changed 1 of 163 items, biologie havo 140 of 145 without a pointer to
  the old ones.
- **Stop 1: answered 2026-12-25** (decisions 97-103): the user reviews the names per vak (`docs/notes/M5.3-onderwerpen.md`).
- **d. Yearly list:** `docs/process/yearly-update.md`: each July, when the new regeling is out: syllabi and
  onderwerpen, examenprogramma's, and the vakcodetabel (`tools/vakcodes`); who checks what, and that it ships
  as a normal release. Linked from `docs/process/README.md`. The examenprogramma's part also has the comparison
  that M5.2 left out (decision 87): the eindterm texts of the havo and vwo programmes not yet compared
  with the law text (`docs/notes/M5.2-catalogue.md`, "Method"). Before M5.4 stores ids, the generator stops when an id of
  the shipped file is gone, unless that is confirmed (review M5.2 m5).
- **e. Finish:** `/step-finish`.

**Views touched:** none. **Size:** L (most of it the user's review).

### M5.4 Data model, rights and periodes (core)

**Goal:** the files for the sectie's lists and the leerlijn, who may write them, and the number of periodes.
No screens yet.

**Decisions:** 37, 38, 44-52, 63, 66, 71, 74-77, 104-131.

**Sub-tasks:**

- **a. The format,** section "Eindtermen en leerlijn (1.5)" in `docs/reference/data-files-v3.md`:

  ```
  eindtermen/<vak>_<soort>.json        { id, vak, schoolsoorten, domeinen: [own: { id, naam, subdomeinen }],
                                         onderwerpen: [{ id, onder, naam, bron?, herkomst?, bereidtVoorOp?,
                                         archief? }], afgehandeld, _meta }
  leerlijn/<vak>_<soort>_<programma>.json
                                       { id, vak, schoolsoorten, programma, hoofdstukken: [{ id, naam?,
                                         jaarlaag, periodes: [2, 3], items: [<id>] }], _meta }
  school.json                          periodes: 4; secties.<sectie>.onderwerpTelling: "verdeeld" | "vol"
  <year>/exams/<id>.json               questions[].type: "mc", opties: 2-6       (written from M5.7)
                                       questions[].onderwerpen: [<id>]           (written from M5.8)
  opdrachten/<id>/opdracht.json        onderwerpen: [<id>]                       (written from M5.8)
  ```

- **Stop 1 (data format): answered 2026-12-25** (decisions 104-117): the user's explicit OK on the files, the
  fields, `minAppVersion` 1.5.0 and what
  happens to a 1.3 app (opens read-only from the first such write, for the whole school). Only then the
  version in `Cargo.toml` to 1.5.0 (decision 76).
- **b. Storage:** the two folders in the layout; Gegevenscontrole (`validate.rs` `place`, else they are strays;
  unknown ids, double codes, periodes above the setting); the raise of `minAppVersion` in
  `rubrics::guard_write`; schemas, `ui/src/domain/types.ts`, fixtures. Snapshots, encryption and the watcher
  go by file type: a test that they take the new folders.
- **c. Rules:** numbering of X items; removing an onderwerp that is in use says where, asks and archives it
  (decision 71); a vak with a list or a leerlijn counts as used (`locks/school.rs` `VakUse`); Introductie and
  Herhaling derived, not stored; the badges from the catalogue and `afgehandeld`; copy from another schoolsoort, where
  a copied onderwerp remembers its origin (decision 46).
- **d. Rights:** `rights::check_json_write` for both folders (bestuur of the sectie that owns the vak, admin),
  new kinds in `rights/access.rs` `kind_of` (the default is deny); reading for docenten and the gast of the
  sectie (decision 77), names only for others through a command of its own (decision 50); of `school.json` the
  bestuur may also change `onderwerpTelling` (`check_school_write`), `periodes` is the admin's. Each new command
  gets its class and its row in `tests/rights/session-commands.json`, and its mock.
  `docs/reference/rights.md`, `edit-locks.md`.
- **e. Finish:** `/step-finish`.

**Views touched:** none. **Size:** L.

### M5.5 Instellingen › Eindtermen

**Goal:** the sectie fills in its onderwerpen and own domeinen (boards 139 and 141, variant A).

**Decisions:** 36-41, 44, 47, 50, 71, 74, 77.

**Sub-tasks:**

- **a. The page:** vak and schoolsoort, domeinen that fold open, eindterm text, CE/SE, onderwerpen as chips;
  "Examenprogramma" and "Van de sectie". Docenten get Instellingen with only the two new items, read-only
  (today hidden for them: `shell/user-badge.ts` `ADMIN_ONLY`, `renderInstellingen`); a gast does not.
- **b. Editing:** onderwerp add, rename, move, remove; Eigen domein and subdomein, with the optional "Bereidt voor op"
  (decision 47; not in the mock); "Kopieer onderwerpen van …";
  "Voorgestelde onderwerpen laden…" with what is already there ticked and locked. Reload notice when a colleague
  changes the file.
- **c. Badges and the syllabus notice,** "Wijzigingen bekijken", Toevoegen, afhandelen.
- **d. Usage per onderwerp:** opdrachten, toetsvragen and place in the leerlijn (empty until M5.6 and M5.8).
- **e.** Mock bridge, e2e, ARIA snapshots, design spec section "Eindtermen en leerlijn". `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- "Kopieer onderwerpen van …" needs a step "waar komt dit onder": code and name of the subdomeinen agree for 21 of 31 in natuurkunde havo and vwo, but for 3 of 13 in wiskunde B and 3 of 17 in wiskunde A. No mock has it. Own domeinen copy as a whole.
- "Bereidt voor op" is in no mock.
- The warning before the first save that makes 1.3 read-only for the whole school (decision 107) is in no mock. Handling a badge
  "Vervalt" can be that first save too: it shows also for a vak without a list (review M5.4 n6).
- Removing an onderwerp looks for its use twice, the second time under the commit lock: 0.4 s on 500 exams and 400 opdrachten on a
  local disk, more on a slow one. Look once, before the lock, and under it only at what changed (review M5.4 m8).

**Stop:** the user looks at the catalogue shots (voorzitter, docent, onderbouw, dark, 1024 px).

**Views touched:** Instellingen (navigation, new page), the user menu of docenten. **Size:** L.

### M5.6 Instellingen › Doorlopende leerlijn

**Goal:** the plan per vak and schoolsoort (boards 140 and 142, variant A), and the number of periodes.

**Decisions:** 45, 48-50.

**Sub-tasks:**

- **a. The grid:** jaarlagen of the vak by periodes, hoofdstukken over one or two periodes, onderwerpen without a
  hoofdstuk, Introductie and Herhaling, X items in their own colour, "Nog niet ingepland".
- **b. Hoofdstuk bewerken:** name, periodes, onderwerpen or a whole subdomein with search; remove.
- **c. Moving:** drag, and the same through the menu and the keyboard (as Instellingen › Secties).
- **d. Periodes:** the setting under School, 1 to 5, admin only (decisions 49 and 134); Nieuwe toets, Toets bewerken, Verzamelkaart
  bewerken, the PO form and the Periode filter (`shell/filter-labels.ts`) show that many, through one shared field
  that M5.7 reuses. An exam in a higher periode keeps its value and shows it.
- **e.** Mock bridge, e2e (also WebKit for the drag), ARIA snapshots, design spec. `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- Settled (2026-12-26, user): a hoofdstuk may also hold a whole domein (decision 132).

**Stop:** the user looks at the shots, and at the exam forms with 4 periodes.

**Views touched:** Instellingen (new page, School), toets and PO forms and Verzamelkaart bewerken (Periode), Toetsen
(filter). **Size:** L.

### M5.7 Toets bewerken and Nieuwe toets

**Goal:** both windows in the new layout, with everything they do today, and a Type per question (boards
151-154, variant B of both).

**Decisions:** 58-62, 66, 67, 70, 72, 73.

**Sub-tasks:**

- **Stop 1 (data format), before the first write:** the user's explicit OK on `questions[].type`, unless it was
  given at stop 1 of M5.4. `minAppVersion` 1.5.0 from that moment; the checklist of
  `.claude/rules/data-format.md`.
- **a. Inventory first:** every function of `toets-edit.ts`, `toets-edit-row.ts`, `toets-edit-total.ts`,
  `toets-nieuw.ts`, `exam-fields.ts`, `exam-groepen.ts` and `vak-field.ts` in a list that the tests tick off:
  the four numberings and "Alleen totaal", the maximum that cannot go below an entered score, no removal of a
  question with scores, the question after scores, locked fields of a family, locked observaties, vakken and
  groepen locks, the reload notice. Also: the N-term and the name stay editable for an attempt whose other
  fields are locked; numbering, jaarlaag and schoolsoort cannot change after creation; the question about
  missing vakken of observaties; one confirmation per window for a changed maximum or soort after scores; the
  note at Diagnostisch and the Weging it sets to 0; Weging SE only with PTA; Alles / Niets, the badge and the
  counts at Groepen.
- **b. Opgaven** in `question-structure.ts`, failing tests first: split, merge, add, remove, always consecutive.
  An existing exam that skips an opgave (I, III) opens as it is stored and is renumbered only by one of these
  actions; so does one that goes back to an earlier opgave. At most 20 (decision 73: `SEC_ROMAN`,
  `SEC_ALPHA2`, `sectionLabels`). Numbering "1 2 3" has one block without a heading; "Alleen totaal" keeps its steppers. The last
  question cannot be removed. Splitting and merging change labels, not question ids, so scores stay with their
  question.
- **c. Question table:** heading row, Punten spinner (typing works too, 0-10 as today; a higher maximum in an
  existing exam stays), Type, RTTI and Bonus / diag with full names for a screen reader, several questions at
  once. The column Onderwerpen comes in M5.8.
- **d. Tabs** Vragen, Gegevens en groepen (the form of Nieuwe toets, with what cannot change locked), Observaties.
- **Halfway (decision 72):** Toets bewerken is done and the tree is green; `/pause` and a fresh session.
- **e. Nieuwe toets:** two columns, Soort as one choice, the rows of decision 60, the greyed parts of decision 61
  with the tooltip "Komt in een volgende versie"; step 2 starts with one opgave and one vraag. The PO form keeps
  its layout, so `kindBoxFields` (PTA and D) stays for it.
- **f. Herkansing** uses the same question table and gets "Vragen van het origineel overnemen" (decision 70);
  its observaties stay locked. **Verzamelkaart bewerken** gets Soort as one choice.
- **g.** Fixtures and schema for `type`, e2e, ARIA snapshots, design spec 4.11, manual test. `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- An exam with more than 10 opgaven raises `minAppVersion` too (decision 107), so the warning of M5.5 has to stand before that save as well when nothing of 1.5 was written yet. The same for the first MC question.

**Stop 2:** the user tries both windows on a copy of real data (an exam with scores, a family with a herkansing, a
combined exam, a totaal exam).

**Views touched:** Nieuwe toets, Toets bewerken, herkansing, Verzamelkaart bewerken. No grade numbers change.
**Size:** L.

### M5.8 Onderwerpen on exam questions and opdrachten

**Goal:** questions and opdrachten point to onderwerpen, and opdrachten can be found by them.

**Decisions:** 38, 45, 46, 51-53, 63, 70-72, 75.

**Sub-tasks:**

- **Stop 1 (data format), before the first write:** the user's explicit OK on `questions[].onderwerpen` and
  `opdracht.json` `onderwerpen` (unless given at stop 1 of M5.4), and the checklist of
  `.claude/rules/data-format.md`.
- **a. Core:** both fields; an unknown id, or one of another vak, is a warning in Gegevenscontrole and never refuses
  a save (a list may still be syncing); copy to another
  sectie (own onderwerpen of the source are dropped and named), usage per onderwerp for M5.5.
- **b. The column Onderwerpen** in the question table with the picker (board 143, popover of A): first what the
  leerlijn has for this jaarlaag and periode, then the domeinen, search; also for several questions at once. For a
  havo/vwo class in the onderbouw both lists, with a copied onderwerp once (decision 46).
- **c. Attempts:** onderwerpen come along with the copied questions (decision 70); a change of only the
  onderwerpen never asks for confirmation. **Halfway (decision 72):** `/pause` and a fresh session.
- **d. Opdracht bewerken:** field Onderwerpen. The window builds `opdracht.json` from its form
  (`opdracht-edit.ts` `save`), so it has to keep the onderwerpen of another sectie, which it shows but cannot
  change; "Versie toevoegen" takes them along. The Opdrachten tab: filters Onderwerp and Periode (through the
  leerlijn), chips on the card.
- **e.** Mock bridge, e2e, ARIA snapshots, docs. `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- Two suggestions with the same name, loaded for havo and for vwo, are not a copy: the picker of a mixed class shows both. The same holds for a whole subdomein of both programmes.

**Stop 2:** a manual check by the user on a copy of real data, with a 1.3 app next to it.

**Views touched:** Toets bewerken, Nieuwe toets (vragen), Opdracht bewerken, Opdrachten. **Size:** L.

### M5.9 Results per onderwerp in the Toetsoverzicht

**Goal:** the new numbers, and where a group and its students can still gain within one exam (board 144 A).

**Decisions:** 51, 52, 54-56, 75.

**Sub-tasks:**

- **Stop 1 (new grade functions), before `maatwerk-grades` changes:** the proposal with worked examples, and the
  user's explicit OK. Starting point: question 1 (max 4, Kettingregel and Raaklijnen) scored 2, question 2
  (max 2, Kettingregel) scored 2.

  | Result       | Verdeelde punten | Volle punten |
  | ------------ | ---------------- | ------------ |
  | Kettingregel | 3 / 4 = 75%      | 4 / 6 = 67%  |
  | Raaklijnen   | 1 / 2 = 50%      | 2 / 4 = 50%  |
  | C1 and C2    | 1 / 2, 3 / 4     | 2 / 4, 4 / 6 |

  Also: N, empty, invalid, bonus, diagnostic, three onderwerpen (thirds), two onderwerpen in one subdomein, a
  combined exam, a question without an onderwerp, rounding.

- **a. `maatwerk-grades`:** points per item and per subdomein and domein, for one attempt and pooled for a group,
  with the count of questions; WASM batch call; `docs/reference/grade-rules.md`; numbers-parity.
- **b. Tab Onderwerpen:** bars for all students with the subdomein totals, the table per group; the line that says
  how many questions have no onderwerp; wide exams scroll sideways with the names fixed. Not in the
  Verzameloverzicht (disabled, as Vraaganalyse).
- **c. The card "Toetsvragen met meer onderwerpen"** on Instellingen › Eindtermen (decision 51) with its example;
  here and not in M5.5, because the choice does something only from now on.
- **d.** e2e, ARIA snapshots, design spec. `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- A question of a mixed class holds the ids of two lists. "Verdeeld" has to divide over the onderwerpen of the student's own list, and count the two ids of one copied onderwerp as one (part of stop 1).

**Stop 2 (numbers):** `/numbers-diff`: today's numbers are identical; a table of the new ones on the fixtures in
`docs/notes/M5.9-numbers.md`. The user's explicit OK before the merge.

**Views touched:** Toetsoverzicht, Instellingen › Eindtermen. **Size:** L.

### M5.10 Leerlingprofiel and rapport

**Goal:** results over several exams, and the block in the rapport (boards 145 A and 146 B).

**Decisions:** 54-57, 65, 68, 69, 72, 75.

**Sub-tasks:**

- **a. Profile numbers:** pooled per onderwerp over the best attempts of the year or of all years, without
  diagnostic exams. **Stop 1 (new numbers):** examples and the user's explicit OK first; also for the rapport
  (empty as 0, the unrounded average: decisions 68 and 69) and for a best attempt without onderwerpen while the
  original has them.
- **b. Tab Onderwerpen** in the profile. The profile already loads the exams of every year
  (`modals/profile/data.ts`); measure it on a large folder. **Halfway (decision 72):** `/pause` and a fresh
  session.
- **c. Rapport:** the block under the Scoretabel in `rapport.typ` (`lollipop_track`, one scale over its rows;
  a third of a point is new there: "1,3" has to fit the circle), the data in `ui/src/domain/rapport.ts`
  (`buildRapportData`) and `ui/src/services/rapport.ts`, `docs/reference/typst-contract.md`, `rapport.rs`. Check a long exam (25 questions, 15
  onderwerpen) and where the pages break. PO and totaal rapporten do not change.
- **d.** Goldens: only rapporten of exams with links change. `/step-finish`.

**Open points from the check of the format** (M5.4), to settle in this step:

- An archived own onderwerp has no X number (the numbers skip it), so a result on it shows only its name.

**Stop 2 (numbers and goldens):** `docs/notes/M5.10-numbers.md`, the PDFs before and after, and the user's
explicit OK before any golden is re-blessed.

**Views touched:** leerlingprofiel, rapport. **Size:** L.

### M5.11 Demo, docs and release 1.5.0

**Goal:** the demo and the README show M5, and 1.5.0 is released.

**Decisions:** 30, 31, 64.

**Sub-tasks:**

- **a. Demo:** wiskunde with loaded onderwerpen, own domeinen in the onderbouw, a filled leerlijn, linked exams
  and opdrachten; pre-rendered rapporten again.
- **b.** README shots (a leerlijn and the results per onderwerp), release notes (older apps, what a sectie does
  first), `docs/manual-test.md`.
- **c.** The user's manual test on a copy of real data, also two PCs in one folder.
- **d.** `/step-finish`, tag (M5 decision 30); the version is 1.5.0 since M5.4 (decision 76). Then `/milestone-closeout`.

**Stop:** the user publishes the release.

**Views touched:** the demo. **Size:** M.

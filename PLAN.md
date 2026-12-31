<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Plan: milestone M6, Beoordeling

The plan of the current milestone (1.6). Planning happens in Claude desktop; Claude Code starts a step
with `/next-step`. Archived to `docs/archive/M6/` at the close-out
(`docs/process/milestone-closeout.md`). Milestones, M6's scope and intake: `ROADMAP.md`.

## 1. Decisions

Decisions that hold in M6, numbered from 1; in brackets the number in the M5 plan
(`docs/archive/M5/PLAN.md`), then the M3, M2, M1 and phase 2 numbers where they have one. Not carried
over: M5 20 (replaced by M5 177), 32, and the decisions of steps M5.1-M5.12 that are done. What those decided is in the design spec
(`docs/design/README.md`), `docs/reference/` (`data-files-v3.md`, `grade-rules.md`, `rights.md`),
`docs/process/yearly-update.md` and the archived plan. Cite these decisions as `M6 decision <n>` (decision 27). New decisions:
next number, date, "user" or "Claude (tell the user)".

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Who                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | (M5 1, M3 1, M2 1, M1 1, 241, 2026-12-18) UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign                                                                                                                           | user                                                                                 |
| 2   | (M5 2, M3 2, M2 2, M1 2, 242, 2026-12-18) Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                                                                                                                                                         | user                                                                                 |
| 3   | (M5 3, M3 3, M2 3, M1 3, 243, 2026-12-18) The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                                                                                                                                                | user                                                                                 |
| 4   | (M5 4, M3 4, M2 4, M1 4, 245, 2026-12-18) STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                                                                                                                                                       | user                                                                                 |
| 5   | (M5 5, M3 5, M2 5, M1 5, 246, 2026-12-18) Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 6   | (M5 6, M3 6, M2 6, M1 6, 247, 2026-12-18) `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                                                                                                                                                     | user                                                                                 |
| 7   | (M5 7, M3 7, M2 7, M1 7, 248, 2026-12-18) Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`, and since M3 `/remote-session` (`docs/process/remote-session.md`). Subagent: `reviewer`                                                                                                                                                                                                                                                                                   | user                                                                                 |
| 8   | (M5 8, M3 8, M2 8, M1 8, 249, 2026-12-18) Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                                                                                                                                                      | user                                                                                 |
| 9   | (M5 9, M3 9, M2 9, M1 9, 250, 2026-12-18) Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                                                                                                                                                  | user                                                                                 |
| 10  | (M5 10, M3 10, M2 10, M1 10, 251, 2026-12-18) **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                                                                                                                                                    | user                                                                                 |
| 11  | (M5 11, M3 11, M2 11, M1 11, 252, 2026-12-18) A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                                                                                                                                                 | user                                                                                 |
| 12  | (M5 12, M3 12, M2 12, M1 12, 253, 2026-12-18) CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                                                                                                                                                        | user                                                                                 |
| 13  | (M5 13, M3 13, M2 13, M1 13, 254, 2026-12-18) Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                                                                                                                                                    | user                                                                                 |
| 14  | (M5 14, M3 14, M2 14, M1 14, 255, 2026-12-18) Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                                                                                                                                            | user                                                                                 |
| 15  | (M5 15, M3 15, M2 15, M1 15, 256, 2026-12-18) Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                                                                                                                                              | user                                                                                 |
| 16  | (M5 16, M3 16, M2 16, M1 16, 258, 2026-12-18) `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                                                                                                                                                  | user                                                                                 |
| 17  | (M5 17, M3 17, M2 17, M1 17, 259, 2026-12-18) The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 18  | (M5 18, M3 18, M2 18, M1 18, 260, 2026-12-18) The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                                                                                                                                                    | user                                                                                 |
| 19  | (M5 19, M3 19, M2 19, M1 19, 261, 2026-12-18) A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                                                                                                                                              | user                                                                                 |
| 20  | (M5 21, M3 21, M2 21, M1 22, 2026-12-19) The README is **Dutch**, written for teachers / secties and for school leaders / ICT. It holds the pitch, screenshots, the demo link and a short install section. The full install and build instructions move from the README to `docs/` (English, as now)                                                                                                                                                                                                                                    | user                                                                                 |
| 21  | (M5 22, M3 22, M2 22, M1 23, 2026-12-19) README screenshots: Scores invoeren, an RTTI analysis, the Observaties → Opdrachten flow and a leerlingrapport (PDF). Made by a **Playwright script on the mock build** in the repo, so they can be made again after UI changes                                                                                                                                                                                                                                                                | user                                                                                 |
| 22  | (M5 23, M3 23, M2 23, M1 25, 2026-12-19) Demo entry: a **role picker** on the login screen (docent, sectievoorzitter, beheer), no PIN. A banner says the data is made up and nothing is saved, with a link to the download; changes are gone on reload                                                                                                                                                                                                                                                                                  | user                                                                                 |
| 23  | (M5 24, M3 24, M2 24, M1 26, 2026-12-19) In the demo the **AI features are visible** with canned example messages and input: they show how it works and looks, without working. The data folder and file paths are hidden (gegevensmap, OneDrive conflict screens). Berichten and the editor stay                                                                                                                                                                                                                                       | user                                                                                 |
| 24  | (M5 25, M3 25, M2 25, M1 27, 2026-12-19) The demo is built and deployed to **GitHub Pages under `/demo/`** by CI on every push to `main`                                                                                                                                                                                                                                                                                                                                                                                                | user                                                                                 |
| 25  | (M5 26, M3 26, M2 26, M1 40, 2026-12-19) The mock's numbers become fast through **batch calls in `maatwerk-grades-wasm`** (`seAverageMany`, `yearAverageMany`, `trendMany`; exams sent once), like `examResultsMany`. `maatwerk-grades` is unchanged and the numbers stay identical (numbers-parity). Login, screen and year switches, overviews and saving scores all felt slow                                                                                                                                                        | user                                                                                 |
| 26  | (M5 27, M3 27, M2 27, M1 41, 2026-12-19) The demo shows **pre-rendered** Typst output: the 10 opdrachten (editor preview, Opdrachten screen, Opdrachten genereren PDF), the rubric (preview and PDF) and **one sample rapport** for every toets. Rendered locally with maatwerk-cli by an npm script and committed; they do not follow edits                                                                                                                                                                                            | user                                                                                 |
| 27  | (M5 28, M3 28, 2026-12-21, M2 close-out) Phase 3 decisions are cited with their milestone in code and docs (`M2 decision 33`), because the numbers restart in every `PLAN.md`; phase 1-2 numbers stand alone (`.claude/rules/docs.md`)                                                                                                                                                                                                                                                                                                  | user                                                                                 |
| 28  | (M5 29, M3 29, 2026-12-21, M2 close-out) The reviewer subagent may confirm a finding with a targeted run from PowerShell (one test, one Vitest file, a scratch test it deletes); it does not rerun the gate and never edits                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 29  | (M5 30, M3 30, 75, 2026-12-21) **Release without its own PR:** the version bump is the last sub-task of the last step, and the tag run takes the packages of the green `main` run of the same commit when no signing secrets are set; with them it builds. The `main` run after a merge is not skipped (it keeps the caches warm). The build label comes from the Cargo version                                                                                                                                                         | user                                                                                 |
| 30  | (M5 31, M3 76, 116, 2026-12-21, 2026-12-24) **The demo stays wiskunde-only,** and only the demo starts with the filter Havo on; the app itself starts at "Alle"                                                                                                                                                                                                                                                                                                                                                                         | user                                                                                 |
| 31  | (M5 33, 2026-12-24, M3 close-out) **The logo stays off the rapport and the watermark off opdrachten;** the idea is dropped, not postponed (M3 decision 120)                                                                                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 32  | (M5 34, 2026-12-24, M3 close-out) **With the PR of the previous step still open,** the user chooses each time: wait for the merge, or continue from its branch (`/next-step`)                                                                                                                                                                                                                                                                                                                                                           | user                                                                                 |
| 33  | (M5 61, 2026-12-25) **Greyed out until M6:** the taxonomies OBIT, Bloom and Geen, and the cijferbepaling Cesuur with two fields. They hold their place, cannot be chosen and store nothing                                                                                                                                                                                                                                                                                                                                              | user                                                                                 |
| 34  | (M5 90, 2026-12-25, Stop 0 of M5.3) **Only our own names and the item numbers of the syllabi ship.** No syllabus text, also not shortened or reworded sentences, in the app, the repo, a commit or a review table; the PDFs stay outside the repo. Source line in the app: "De namen van de onderwerpen zijn van Maatwerk. De nummers verwijzen naar de syllabi centraal examen 2027 en 2028 van het College voor Toetsen en Examens (examenblad.nl). Het CvTE is niet betrokken bij Maatwerk." In English in `THIRD_PARTY_LICENSES.md` | user                                                                                 |
| 35  | (M5 138, 2026-12-26) **The greyed Taxonomie and Cijferbepaling stay in Toets bewerken too,** until M6 (M5 decision 61). For M6: Nieuwe poging gets an option for another cijferbepaling, such as Cesuur, for that poging; the taxonomie is the same for all pogingen of an exam                                                                                                                                                                                                                                                         | user                                                                                 |
| 36  | (M5 146, 2026-12-27) **The graphs of a groep follow the schoolsoort and vak of the groep,** in the groepsoverzicht and the Toetsoverzicht: only the toetsen and PO's that a groep takes, also when a student of it has results elsewhere (from havo to havo/vwo, from wiskunde B to A). A student overview shows the whole history of the student. Changes M5 decision 142, also for the groepsoverzicht                                                                                                                                | user ("a groep takes the toets" as the test: Claude, tell the user)                  |
| 37  | (M5 148, 2026-12-27) **In the groepsoverzicht only the graphs follow M5 decision 146.** The tables Resultaten and Observaties keep the column of a toets that a student brought along from an earlier class                                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 38  | (M5 150, 2026-12-27) **Graphs of a groep: a toets that a student brought along from another class** stays out, unless it fits the schoolsoort and vak of the groep; then it is shown, as a havo/vwo toets that only the parallel class took. A havo-only toets in a havo/vwo groep and wiskunde B in a wiskunde A groep still stay out. Adds to M5 decision 146; the tables stay as in M5 decision 148                                                                                                                                  | user ("fits": the vak and **all** schoolsoorten of one groep: Claude, tell the user) |
| 39  | (M5 157, 2026-12-27) **`cargo deny` ignores RUSTSEC-2026-0724** (zbus 5.19.0, through tauri-plugin-opener 2.7.3; Linux and BSD only, local denial of service, fixed in zbus 6.9.0). Maatwerk does not call the part of the plugin that uses zbus. The exception goes once the plugin asks for a fixed zbus; it is re-checked on every update of the plugin. Gone since 2026-12-31: zbus 5.19.2 has the fix too (M6.1 h)                                                                                                                 | user                                                                                 |
| 40  | (M5 177, 2026-12-28) **New milestones.** M7 Observaties and Onderwerpen, M8 Opmerkingen, M9 across vakken, M10 periode- and jaarrapporten, M11 jaarovergang, new school and help, M12 opdrachten editor, M15 dashboard. The exam composer becomes M13, exam versions and scan grading M14. M6 also gets the RTTI views per taxonomy. Scopes in `ROADMAP.md`. Changes M5 decision 20                                                                                                                                                     | user                                                                                 |
| 41  | (2026-12-29, M5 close-out) **The first step of M6, M6.1, is maintenance:** the small fixes of the intake, the measuring tools and what was never measured, a look at the dependencies, and one re-check of the older review minors. No release of its own: it ships with M6                                                                                                                                                                                                                                                             | user                                                                                 |
| 42  | (2026-12-29, M5 close-out) **The other intake items:** an onderwerp or own domein back from the archive in M7; the new wiskunde vmbo in M11, started early, before August 2027, with a second reader; preview clicks after a Typst error and image changes in an opdracht folder in M12; splitting the large toets window function, a meerkeuzevraag without valid opties and a toets with more than 20 runs of questions in M6. The others stay in the intake for later                                                                | user                                                                                 |
| 43  | (2026-12-29, M5 close-out) **Parked notes:** what was proposed to drop stays as notes in `ROADMAP.md`, each with the code it touches. The user's words: "If those points touch code that is going to be updated anyway (which will appear when a milestone is planned), we'll do them, otherwise they're parked." The planning goes through that list                                                                                                                                                                                   | user                                                                                 |
| 44  | (2026-12-29, M5 close-out) **The ten lessons of M5** are applied (rules, processes, `CLAUDE.md`). One changes what is allowed: the reviewer may write scratch files outside the repository; inside it only its review file. Adds to decision 28                                                                                                                                                                                                                                                                                         | user                                                                                 |
| 45  | (2026-12-29, M5 close-out) **The manual tests of M5** count as covered by "Tests are OK" (M5 decision 203), without ticking them one by one. M-SYNC-8 and 9, M-TOE-16, M-OPD-13 and M-DEMO-1 and 2 were not run and stay open (user, 2026-12-31)                                                                                                                                                                                                                                                                                        | user                                                                                 |
| 46  | (2026-12-29, M5 close-out) **The older review minors** of phases 1 and 2 get one re-check, in M6.1; what does not come out of it as worth doing is dropped                                                                                                                                                                                                                                                                                                                                                                              | user                                                                                 |
| 47  | (2026-12-29) **Cijferbepalingen in 1.6:** the N-term (unchanged), Cesuur, Goed per punt and Fout per punt. Cesuur is two straight lines, from 1 to the cesuur grade and from there to 10, not the CvTE formula. The formulas are in M6.2                                                                                                                                                                                                                                                                                                | user                                                                                 |
| 48  | (2026-12-29) **The fields of Cesuur are a percentage and a grade.** The points of the percentage are calculated and shown; the formula uses the exact percentage (60% of 37 = 22,2)                                                                                                                                                                                                                                                                                                                                                     | user                                                                                 |
| 49  | (2026-12-29) **Goed per punt counts from 0, Fout per punt from 10; the lowest grade is 1,0. The formula wins:** with Goed per punt full marks can stay below 10, with Fout per punt 0 points can stay above 1. The form shows the highest or lowest possible grade                                                                                                                                                                                                                                                                      | user                                                                                 |
| 50  | (2026-12-29) **Two marks in a mixed class:** a toets has the choice "Eén cijfer" or "Havo en vwo apart". With two marks every student of the mixed class gets both, for the same work. The two norms have the same cijferbepaling with their own values. A class of one level gets only its own mark, also when a mixed class takes the same toets                                                                                                                                                                                      | user                                                                                 |
| 51  | (2026-12-29) **Two averages,** one per level. A toets with one mark counts in both. An overwritten grade, the best poging and the trend work per mark, so a herkansing can count for havo and not for vwo                                                                                                                                                                                                                                                                                                                               | user                                                                                 |
| 52  | (2026-12-29) **Which classes may be mixed:** at most two levels; vmbo/havo up to klas 2, havo/vwo up to klas 3. Vwo and Gymnasium are one level, and so are Vmbo-gl and Vmbo-tl. Mixes within the vmbo (bb/kb, kb/gl) are allowed, always with one mark. So two marks never meet an SE. Groep bewerken refuses other mixes; no existing class breaks the rule, so no migration, only a warning in Gegevenscontrole                                                                                                                      | user                                                                                 |
| 53  | (2026-12-29) **Taxonomies in 1.6:** RTTI, OBIT (Onthouden, Begrijpen, Integreren, Toepassen), Bloom in the revised version (Onthouden, Begrijpen, Toepassen, Analyseren, Evalueren, Creëren) and Geen. Levels are never converted from one taxonomie to another. With Geen there are no level tabs or graphs, as with Alleen totaal; the analysis per vraag stays                                                                                                                                                                       | user                                                                                 |
| 54  | (2026-12-29) **The sectie chooses a taxonomie per vak ("Staat voorop"):** it is the default in Nieuwe toets, and shown first where a view has toetsen of more taxonomies                                                                                                                                                                                                                                                                                                                                                                | user                                                                                 |
| 55  | (2026-12-29) **Leeradvies for every level but the highest,** as RTTI has now. The default texts end with a short sentence that motivates ("Zet hem op!"). The texts for OBIT and Bloom are on board 166                                                                                                                                                                                                                                                                                                                                 | user                                                                                 |
| 56  | (2026-12-29) **"Voldoende vanaf … punten"** stands after a norm: the lowest score in half points whose rounded grade is at least 5,5 (60% of 37 gives 22). A new number, so it comes from `maatwerk-grades`                                                                                                                                                                                                                                                                                                                             | user                                                                                 |
| 57  | (2026-12-29) **"Cijfer onder …"** for opdrachten says which of the two marks it uses                                                                                                                                                                                                                                                                                                                                                                                                                                                    | user                                                                                 |
| 58  | (2026-12-29) **Tooltips on Taxonomie and Cijferbepaling** in Nieuwe toets, Toets bewerken and Poging toevoegen: a taxonomie explains its levels, a cijferbepaling shows three settings of a toets of 20 points with a graph. The numbers come from `maatwerk-grades`. Texts and tables: `M6-tooltips.md` in `docs/notes/`                                                                                                                                                                                                               | user                                                                                 |
| 59  | (2026-12-29) **A PO keeps its rubric grade:** no taxonomie and no other cijferbepaling. `N`, empty, invalid, bonus and diagnostic questions count in every cijferbepaling as they do now (`grade-rules.md`)                                                                                                                                                                                                                                                                                                                             | Claude; confirmed by the user, 2026-12-31                                            |
| 60  | (2026-12-29) **The toets windows** (boards 155 B, 157 A): a norm block under the choice, one line per norm; the levels as one letter, for Bloom O B T A E C; the column is named after the taxonomie and Geen has none. The questions come in step 2 of Nieuwe toets, so step 1 says that the points of a percentage are not known yet                                                                                                                                                                                                  | user                                                                                 |
| 61  | (2026-12-29) **Scores invoeren** (board 159 A): two columns for two marks. A cijferbepaling with one field stays in the header; Cesuur and two norms get a button that opens a bar under the header, so the grades stay in sight                                                                                                                                                                                                                                                                                                        | user                                                                                 |
| 62  | (2026-12-29) **Overviews** (boards 161 C, 162 A, 163 A): in the groepsoverzicht a havo/vwo switch for the toetsen, while the last columns always show both averages, and the trend arrow follows the switch; the Toetsoverzicht has both marks side by side; the leerlingprofiel has both in one graph. The verloop is one graph with all levels, for every taxonomie. A switch between taxonomies stands there only when the view has more than one                                                                                    | user                                                                                 |
| 63  | (2026-12-29) **The cards** (board 165) of Leerlingen, Groepen and Toetsen fade between havo and vwo, as the bovenbouw does for SE (`swap-clock.ts`). With havo or vwo in front the text is short: "8 onv. (34%)"; elsewhere it stays "8 onvoldoende (34%)". With reduced motion both stand there, still                                                                                                                                                                                                                                 | user                                                                                 |
| 64  | (2026-12-29) **Instellingen and rapport** (boards 166, 167): the page RTTI-uitleg becomes "Taxonomieën", with "Staat voorop" per vak. The rapport has one sentence per cijferbepaling, with two marks "Op havoniveau … op vwoniveau …"                                                                                                                                                                                                                                                                                                  | user                                                                                 |
| 65  | (2026-12-29) **M6 has five steps.** Two marks have no step of their own, so each screen changes once. M6.4 has a `/pause` halfway                                                                                                                                                                                                                                                                                                                                                                                                       | user                                                                                 |
| 66  | (2026-12-29) **The new choices open at the end of M6.4.** Until then they are greyed in the app and in the demo, behind one constant that the tests and a development build can turn on. Replaces decision 33 at that moment                                                                                                                                                                                                                                                                                                            | user                                                                                 |
| 67  | (2026-12-29) **The app version becomes 1.6.0 in M6.2,** before the first write that raises `minAppVersion` to 1.6.0; a 1.5.0 build would lock itself out (as M5 decision 76). The release itself stays in M6.5                                                                                                                                                                                                                                                                                                                          | Claude; confirmed by the user, 2026-12-31                                            |
| 68  | (2026-12-29) **When a toets can have two marks:** its schoolsoorten are exactly the two levels of an allowed mix, in a klas where that mix is allowed. With a mixed class among its groepen "apart" is chosen at first, otherwise "Eén cijfer". Existing toetsen keep one mark                                                                                                                                                                                                                                                          | Claude; confirmed by the user, 2026-12-31                                            |
| 69  | (2026-12-29) **Changing the taxonomie** of a toets whose questions have levels clears those levels, after a warning that says so. It changes for all pogingen at once                                                                                                                                                                                                                                                                                                                                                                   | Claude; confirmed by the user, 2026-12-31                                            |
| 70  | (2026-12-31) **A 1.5 app next to 1.6 is read-only,** once `minAppVersion` is 1.6.0, and still shows the grade by the N-term for a toets with a new cijferbepaling or two marks. Accepted. The warning before the first save that raises the version says so (M6.4 h), and so do the release notes of 1.6.0. Refusing the folder is rejected                                                                                                                                                                                             | user                                                                                 |

## 2. Working rules

- Read at the start of a step (`/next-step` does this): `CLAUDE.md`, this file's sections 1-3,
  the step's section, `docs/STATE.md`. Not the archive.
- One branch per step, `step/M6.<k>-slug` from `main`. A commit per sub-task with the tree green
  (build, tests); STATE updated after each sub-task.
- The step's section lists sub-tasks and **Stop** points; at a stop, report and wait.
- Numbers: a change to a grade, average, SD, percentage or rapport number needs `/numbers-diff`
  and the user's OK. M6 changes numbers, so this counts for nearly every step after M6.1. Data format:
  `.claude/rules/data-format.md`.
- Screens: the catalogue before/after of the touched views in the scratchpad for the user; ARIA
  snapshots change only for those views.
- Planning a step: go through the parked notes in `ROADMAP.md` (decision 43).
- End of step: `/step-finish` (full gate, reviewer subagent, triage, STATE to the archive, PR).
  The user merges on GitHub. No release per step: one when M6 ends.
- Out of context or usage: `/pause`; continue in a fresh session with `/resume`.

## 3. Status

| Step | Title                                                 | Size | Status  |
| ---- | ----------------------------------------------------- | ---- | ------- |
| M6.1 | Maintenance                                           | L    | done    |
| M6.2 | Rules and data: cijferbepaling, taxonomies, two marks | L    | planned |
| M6.3 | Toets windows and Scores invoeren                     | L    | planned |
| M6.4 | Overviews, leerlingprofiel and cards                  | L    | planned |
| M6.5 | Taxonomieën, rapport and release 1.6.0                | L    | planned |

## 4. Steps

Planned on 2026-12-29. The boards 155 to 167 are on the canvas, page "beoordeling (M6)"; the mock files named below are in
`docs/design/mocks/`.

### M6.1 Maintenance

**Goal:** the small fixes from the intake are out of the way before M6 changes the same screens, and the lists of old review
points and of unmeasured speed are closed. Each item is its own commit; a bug gets a failing test first. Branch `step/M6.1-maintenance`.
No data format and no grade numbers. The items with their background: `ROADMAP.md`, intake, marked _M6.1_.

**Decisions:** 41, 43, 46.

**Opening question** (asked by `/next-step`): sub-task g changes the free text `description` in the three goldens
`tests/golden/logic/onderwerpen*.json`, no value. Answer: yes, only that text (user, 2026-12-31).

**Sub-tasks:**

- **a. RTTI-verloop:** the dashed lines do not run through the percentages. `ui/src/overview/rtti-line.ts` draws the graph for the
  Toetsoverzicht and the groepsoverzicht, so both change. Light and dark, and a graph with many toetsen.
- **b. Vraaganalyse:** "1 punt" (`ui/src/modals/exam-overview/charts.ts`). Look for the same mistake elsewhere: "1 vragen", "1 toetsen".
  Then the README images `rtti-analyse` and `vraaganalyse` again (`npm run readme:shots`); only those two are committed.
- **c. The tooltip of an overwritten grade:** the Toetsoverzicht gets that of the app in place of the browser's
  (`gradeCell` in `ui/src/modals/exam-overview/resultaten.ts`), with one text shared with Scores invoeren (`ui/src/screens/scores/cells.ts`);
  Scores invoeren also shows it for the cell selected with the arrow keys. Tests: pointer, keyboard, a cell that changes meanwhile.
- **d. An error toast never lies over Opslaan** of a window or of Instellingen (`#toast-container` in `ui/src/style.css`,
  `ui/src/shell/toast.ts`). An e2e test at 1024 px that fails first; the toast still stays until it is closed.
- **e. The school year on 1 August:** `renumber::school_year` (`crates/maatwerk-core/src/renumber.rs`, also used by `locks/school.rs`) takes the
  local time of the PC, as `currentSchoolYear` in the UI does. A test at 0:30 and 1:59 on 1 August in Dutch summer time. When the
  local time cannot be read, UTC as now.
- **f. Instellingen:** the menu and the tabs wait while Opslaan runs, and a second Opslaan cannot start
  (`ui/src/components/settings-menu.ts`). The other half of the item, "quitting drops unsaved Instellingen", looks done: `ui/src/services/quit-guard.ts` asks,
  and `ui/e2e/unsaved-work.spec.ts` tests it. Check it in the exe and strike it. From the parked notes, because it is the same item type: a flag
  in place of the Dutch group label for what the demo hides (M1.1 n4, `ui/src/screens/instellingen.ts`).
- **g. Small in the code:** a gast's list of opdrachten reads `school.json` once per list (`rights/access.rs` `may_read`; the rights tests stay as
  they are); the 8 files that name `docs/notes/M5.*` name the note by its file name only.
- **h. Dependencies:** look at tauri-specta, TypeScript 7 and the ignored advisories in `deny.toml`. Update only what is easy: no
  UI-wide change of null handling, no pinned release candidate for its own sake. The outcome goes into the intake.
- **Halfway:** a to h are done and the tree is green; `/pause` and a fresh session.
- **i. The measuring tools:** `maatwerk-cli encrypt` writes the version of the data folder into `config.json` (it writes 4), with a test;
  `tools/perf/measure.mjs` finds the login tiles again (`.login-group[data-group]`).
- **j. Measuring, time-boxed to one session:** on the synthetic `school` fixture with onderwerpen: the tab Onderwerpen of the leerlingprofiel, the
  tab Opdrachten with onderwerpen, and a change of vakken or combinations. Numbers into `docs/perf.md`. A small cause is fixed here; a larger one
  becomes an intake item with its number. The budget is that of `docs/perf.md`.
- **k. The older review minors, time-boxed to one pass:** the sections of `docs/archive/phase-2/backlog.md` that are not struck through. Check each
  point against the code. What is still true and worth it goes into the intake or the parked notes; the rest is dropped. The list of what was
  dropped, one line each, in `docs/notes/M6.1-old-minors.md`. Nothing from it is built in this step.
- **l.** `docs/manual-test.md`, `/step-finish`.

**Stop:** none planned halfway. For the user's look at the PR: before and after of a to d, the two README images, the list of k.
A result of j or k that would change a grade number or the data format is a question, not a fix.

**Views touched:** Toetsoverzicht (RTTI-analyse, Vraaganalyse, Resultaten), groepsoverzicht (RTTI-verloop), Scores invoeren, Instellingen, the toasts.
**Size:** L: a to h are small, i to k are the time-boxed half.

### M6.2 Rules and data

**Goal:** every number and every stored field of M6 exists and is tested, without a change on a screen. With RTTI, the N-term and one mark
every number stays what it is.

**Decisions:** 33, 35, 47-53, 56, 57, 59, 65-69, 70.

**The formulas** (decisions 47 to 49). `S` points scored with bonus, `L` the maximum of the normal questions; between 1 and 10, rounded once to
one decimal.

- Cesuur, percentage `p`, grade `g`, `C = p × L`: `S ≤ C`: `1 + (g − 1) × S / C`; above it `g + (10 − g) × (S − C) / (L − C)`
- Goed per punt `x`: `S / x`
- Fout per punt `x`: `10 − (L − S) / x`

`L` = 40, cesuur 60% = 5,5 (24 points), `x` = 4:

| Points | N = 1 | Cesuur | Goed per punt | Fout per punt |
| ------ | ----- | ------ | ------------- | ------------- |
| 12     | 3,7   | 3,3    | 3,0           | 3,0           |
| 20     | 5,5   | 4,8    | 5,0           | 5,0           |
| 24     | 6,4   | 5,5    | 6,0           | 6,0           |
| 30     | 7,8   | 7,2    | 7,5           | 7,5           |
| 36     | 9,1   | 8,9    | 9,0           | 9,0           |

**Stop 1 (rules and data format), before any code:** one note, `docs/notes/M6.2-rules.md`, and the user's explicit OK on both halves.

_Rules, with worked examples._ The user approved the formulas and the table above; these cases still need the OK:

- the lowest and highest value of each field, and `L` = 0;
- bonus points above `L`, with every cijferbepaling;
- two averages over a toets with one mark, a toets with two, an overwritten grade and a herkansing that counts for one level only;
- a student who moves from a mixed class to havo or vwo, or back, during the year. Proposal: the averages follow the class of now; a toets with two
  norms gives the mark of that level;
- a toets that changes from one mark to two, or back, with grades already overwritten;
- the SD, the histogram, the trend and the cijfergroepen per mark.

_Data format._ Proposal, all additive; a field that is absent means what 1.5 does, so an existing toets does not change:

| Where                                | Field                                             | Meaning                                                                                                            |
| ------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| toets                                | `taxonomie`: `"obit"`, `"bloom"`, `"geen"`        | absent: RTTI. The same in all pogingen                                                                             |
| question                             | `niveau`                                          | the level in OBIT or Bloom. Not in `rtti`: a 1.5 app would count the I of OBIT as Inzicht                          |
| toets                                | `norm`: scheme and values, or values per level    | absent: `n_term`, one mark. Per poging                                                                             |
| score file, `overrides[examId]`      | a grade per level next to `cijfer` and `berekend` | only for a toets with two marks                                                                                    |
| `school.json`, per vak of the sectie | the taxonomie of decision 54                      | absent: RTTI                                                                                                       |
| `templates/obit/`, `templates/bloom` | as `templates/rtti/<vakcode>_<jaar>.json`         | uitleg, leeradvies and grenswaarden; the same rights (`rights/access.rs`), also for an own vak (`locks/school.rs`) |

`minAppVersion` goes to 1.6.0 at the first save of a taxonomie other than RTTI, a cijferbepaling other than the N-term, or two marks.
What a 1.5 app does then: decision 70.

**Sub-tasks:**

- **a. The data format:** version 1.6.0 first (decision 67), then the fields in `model.rs` and `ui/src/domain/types.ts`, the schemas,
  `data-files-v3.md`, the guard, the synthetic fixtures (a toets of each kind, a havo/vwo class). A restored older `school.json` keeps the highest
  `minAppVersion` (as M5 decision 114).
- **b. Gegevenscontrole:** an unknown taxonomie, a level that is not in it, a norm out of range, two marks where decision 68 does not allow them, a
  class with a mix that decision 52 refuses. In a file of their own under `validate/`. With it the parked note 54a n6 (`berichten-gelezen` of a
  removed gebruiker).
- **c. Levels as a list:** `RttiPoints` with its four fields becomes a list of the levels of the taxonomie, in `maatwerk-grades`, the WASM and the
  core. First only the rebuild, with RTTI: the goldens and numbers-parity do not change by a digit. Then OBIT, Bloom and Geen, and the pooling per
  taxonomie, never across two.
- **Halfway:** a to c are done and the tree is green; `/pause` and a fresh session.
- **d. Cijferbepaling:** `calc_grade` takes a norm; "Voldoende vanaf"; the points of a percentage; the highest and lowest possible grade; the points
  of the graph for the tooltips. `grade.rs` (828 lines) is split with it.
- **e. Two marks:** the results, averages, best poging, trend, SD, histogram and ranking per mark (`averages.rs`, `attempts.rs`, `trend.rs`,
  `stats.rs`), and which marks a student has (`groups.rs`).
- **f. Core, WASM, bridge and mock:** `numbers/compute.rs`, `maatwerk-grades-wasm`, the bindings and `ui/src/domain/grades.ts` give one or two marks.
  The screens still take the first. Measure the numbers of a large folder against `docs/perf.md`: this is more work per student.
- **g.** `grade-rules.md` with the approved examples as tests, `/step-finish`.

**Stop 2 (numbers), before the merge:** `/numbers-diff` in `docs/notes/M6.2-numbers.md`: the fixtures of before M6 give the same numbers; a table of the
new ones next to the examples of stop 1. The user's explicit OK.

**Views touched:** none, except Gegevenscontrole. **Size:** L.

### M6.3 Toets windows and Scores invoeren

**Goal:** a teacher can make a toets with any taxonomie, cijferbepaling and one or two marks, and enter its scores. Still greyed for users
(decision 66).

**Decisions:** 33, 35, 47-54, 56, 58-61, 66, 68, 69. Mocks: `M6NieuwScherm`, `M6VragenScherm`, `M6ScoresScherm`.

**Sub-tasks:**

- **a. Split `showExamEditor`** (`ui/src/modals/toets-edit.ts`, about 400 lines in one function for three windows; intake M5.7 m4). No change on the
  screen: the ARIA snapshots stay as they are.
- **b. The norm block** (board 155 B) in Nieuwe toets, Toets bewerken and Poging toevoegen, in place of `cijferRijen` in `toets-edit-gegevens.ts`: the
  cijferbepaling, its fields, the points of the percentage, "Voldoende vanaf", the highest or lowest possible grade. "Eén cijfer" or "Havo en vwo
  apart" (decision 68), named after the levels of the toets, so also "Vmbo en havo apart". The constant of decision 66. New rows use component
  classes, no `u-*` utilities.
- **c. Tooltips** (decision 58) on hover and keyboard focus, with the graph from the WASM. Text and tables: `docs/notes/M6-tooltips.md`.
- **d. Taxonomie and step 2, Vragen** (board 157 A): the choice with the default of the sectie, the letters per question, the warning of decision 69.
  A bericht about a vraag says "gewijzigd" also when its level in OBIT or Bloom changed. With it the intake item M5.7 n4: a question with
  `type: "mc"` and no valid `opties` can be put right by choosing Open vraag, and a toets with more than 20 runs of questions gets no label twice.
- **e. Groep bewerken** refuses a mix outside decision 52, with a sentence that says which mixes are allowed. Check whether groepen are also made in another way (an import, the new school year); the rule holds there too.
- **Halfway:** `/pause` and a fresh session when b to e took long.
- **f. Scores invoeren** (board 159 A): the columns, the bar under the header, overwriting per mark, the tooltip of an overwritten grade, saving a
  norm as `nterm.ts` does now (the exam takes the value only once the save succeeded), the CSV export with a column per mark.
- **g.** e2e for each kind of toets with the choices opened, keyboard and 1024 px; ARIA snapshots; `docs/design/README.md` (4.10, 4.11).
  `/step-finish`.

**Stop:** none planned halfway. For the user's look at the PR: before and after of the four windows, light and dark, and a few minutes with a
development build that has the choices open.

**Views touched:** Nieuwe toets, Toets bewerken, Poging toevoegen, Groep bewerken, Scores invoeren. **Size:** L.

### M6.4 Overviews, leerlingprofiel and cards

**Goal:** every view follows the taxonomie of the toets and shows one or two marks; then the new choices open.

**Decisions:** 36-38, 50, 51, 53, 54, 62, 63, 65, 66. Mocks: `M6OverzichtScherm`, `M6KaartenItem`.

**Sub-tasks:**

- **a. The shared parts** in `ui/src/overview/`: the colours of up to six levels, light and dark (`docs/design/README.md` 2.6), the graph of
  the levels (`rtti-line.ts`), the card (`rtti-card.ts`), the havo/vwo switch and the switch between taxonomies with the number of toetsen.
- **b. Toetsoverzicht** (board 162 A): two marks in Resultaten, Cijferverdeling and Boxplot; the tab is named after the taxonomie ("Bloom-analyse")
  and is not there with Geen; a card per cijfergroep has its own havo/vwo switch, because a student is in one cijfergroep per mark. Also the
  Verzameloverzicht.
- **Halfway (decision 65):** the Toetsoverzicht is done and the tree is green; `/pause` and a fresh session.
- **c. Groepsoverzicht** (board 161 C) and the jaarlaag overview: the switch for the toetsen, both averages always in the last columns, the trend arrow with
  the switch, "Niveau-analyse", the verloop per taxonomie. Which toetsen a groep shows stays decisions 36 to 38.
- **d. Leerlingprofiel** (board 163 A): both marks in one graph, a light bar for havo and a full bar for vwo. A student who was in a mixed class and is
  not any more, over more years, needs a test.
- **e. Cards** (board 165): Leerlingen, Groepen and Toetsen fade with `swap-clock.ts`; bars, average, last grade and arrow belong to the mark that
  is shown; the short "onv." with havo or vwo in front.
- **f. The Rapport button** says for a toets with a new taxonomie, cijferbepaling or two marks that the rapport comes in M6.5, so none comes out wrong in
  between. M6.5 takes this out.
- **g.** e2e, ARIA snapshots, `docs/design/README.md` (4.3 to 4.7, 4.15).

**Stop (before the choices open):** `/numbers-diff`: a school with only RTTI, the N-term and one mark sees the same numbers in every view. Before
and after of all views, light and dark, and the user's OK to open the choices.

- **h.** Open the choices (decision 66); with it the warning before the first save that makes a 1.5 app read-only. `/step-finish`.

**Views touched:** Toetsoverzicht, Verzameloverzicht, groepsoverzicht, jaarlaag overview, leerlingprofiel, the cards of Leerlingen, Groepen
and Toetsen. **Size:** L, the largest step of M6.

### M6.5 Taxonomieën, rapport and release 1.6.0

**Goal:** students read the right words, opdrachten follow the right mark, and 1.6.0 is out.

**Decisions:** 29, 54, 55, 57, 64, 67. Mocks: `M6InstelItem`, `M6RapportItem`.

**Sub-tasks:**

- **a. Instellingen › Taxonomieën** (board 166) in place of RTTI-uitleg: "Staat voorop" per vak; uitleg, leeradvies and grenswaarden per
  taxonomie and jaarlaag, with the texts of the board as default. `rtti-uitleg.ts` (536 lines) is split with it. The RTTI texts of a school do not
  change; "Zet hem op!" is only in the default texts.
- **b. Rapport** (board 167): `rapport.typ` has four fixed fills and categories, it gets the list of the taxonomie with six hatches; the sentence per
  cijferbepaling; two marks with two histograms side by side; Geen without the level column, the uitleg and the level graphs. `rapport.rs`,
  `ui/src/domain/rapport.ts`, `typst-contract.md`. Take out the message of M6.4 f. New goldens: OBIT, Bloom, Geen, two marks.
- **Stop 1 (goldens):** the PDFs before and after in the scratchpad. A rapport with RTTI, the N-term and one mark does not change; the user's OK on
  the new ones, and on any golden that does.
- **c. "Cijfer onder …"** (decision 57): with two marks the rule names the level, in `modals/opdrachten-genereren/` and `domain/opdrachten.ts`. A rule of
  before M6 on a toets that gets two marks: a question at the stop, with a proposal.
- **d. The demo** (wiskunde only, decision 30): a toets with OBIT or Bloom, one with Cesuur and a havo/vwo class with two marks; the sample rapporten rendered
  again. With it two parked notes: a sample rapport for a PO (M1.1 m1), and `npm test` makes the `demo` fixture once (M1.1 n7).
- **e. Docs:** `docs/manual-test.md` for each kind of toets and for a 1.5 app next to 1.6 on one folder; the release notes and "Wat is nieuw" say
  what an older app does; the README where it speaks of RTTI only.
- **Stop 2 (the user):** the manual tests, also on a copy of real data (`.claude/rules/data-format.md`), before the release.
- **f.** `/step-finish`. The version is 1.6.0 since M6.2; after the merge the tag and the draft release (`docs/release.md`). Then
  `/milestone-closeout`.

**Views touched:** Instellingen › Taxonomieën, rapport, Opdrachten genereren, the demo. **Size:** L.

### The parked notes and M6

The planning went through `ROADMAP.md`, "Parked notes" (decision 43). Done in M6, because the code changes anyway: 54a n6 (M6.2 b), M1.1 n4 (M6.1 f),
M1.1 m1 and n7 (M6.5 d). As far as the changed lines go: lines over 100 columns, the `u-*` utilities, and files over 500 lines (`grade.rs`, `toets-edit.ts`,
`rtti-uitleg.ts`; new checks outside `validate.rs`). The others stay parked: M6 does not change the watcher, `rights/scores.rs`, the `typst` commands of the
CLI, the search of the tabs or how the README images are saved. The grade cache (33b) stays parked unless the measurement of M6.2 f is slow.

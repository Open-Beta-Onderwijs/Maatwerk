<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Plan: milestone M3 (1.3), Vakken

The plan of the current milestone. Planning happens in Claude desktop; Claude Code starts a step
with `/next-step`. Archived to `docs/archive/M3/` at the close-out
(`docs/process/milestone-closeout.md`). Milestones, M3's scope and intake: `ROADMAP.md`.

## 1. Decisions

Decisions that hold in M3, numbered from 1; in brackets the number in the M2 plan
(`docs/archive/M2/PLAN.md`), then the M1 and phase 2 numbers where they have one. Not carried
over: M2 28-40, the decisions of step M2.1 (several admins); what they decided is in ADR-0006
(amendment "several admins"), `docs/reference/data-files-v3.md` and
`docs/admin-procedures.md`. Cite these decisions as `M3 decision <n>` (decision 28). New
decisions: next number, date, "user" or "Claude (tell the user)".

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Who                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 1   | (M2 1, M1 1, 241, 2026-12-18) UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign                                                                                                                                                                                                              | user                   |
| 2   | (M2 2, M1 2, 242, 2026-12-18) Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                                                                                                                                                                                                                                            | user                   |
| 3   | (M2 3, M1 3, 243, 2026-12-18) The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                                                                                                                                                                                                                                   | user                   |
| 4   | (M2 4, M1 4, 245, 2026-12-18) STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                                                                                                                                                                                                                                          | user                   |
| 5   | (M2 5, M1 5, 246, 2026-12-18) Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                                                                                                                                                                                                                                | user                   |
| 6   | (M2 6, M1 6, 247, 2026-12-18) `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                                                                                                                                                                                                                                        | user                   |
| 7   | (M2 7, M1 7, 248, 2026-12-18) Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`. Subagent: `reviewer`                                                                                                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 8   | (M2 8, M1 8, 249, 2026-12-18) Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 9   | (M2 9, M1 9, 250, 2026-12-18) Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                                                                                                                                                                                                                                     | user                   |
| 10  | (M2 10, M1 10, 251, 2026-12-18) **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 11  | (M2 11, M1 11, 252, 2026-12-18) A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                                                                                                                                                                                                                                      | user                   |
| 12  | (M2 12, M1 12, 253, 2026-12-18) CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                                                                                                                                                                                                                                             | user                   |
| 13  | (M2 13, M1 13, 254, 2026-12-18) Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 14  | (M2 14, M1 14, 255, 2026-12-18) Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                                                                                                                                                                                                                                 | user                   |
| 15  | (M2 15, M1 15, 256, 2026-12-18) Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                                                                                                                                                                                                                                   | user                   |
| 16  | (M2 16, M1 16, 258, 2026-12-18) `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                                                                                                                                                                                                                                       | user                   |
| 17  | (M2 17, M1 17, 259, 2026-12-18) The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | user                   |
| 18  | (M2 18, M1 18, 260, 2026-12-18) The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 19  | (M2 19, M1 19, 261, 2026-12-18) A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                                                                                                                                                                                                                                   | user                   |
| 20  | (M2 20, M1 20, 2026-12-19) Milestones after M1, in this order: M2 second admin login, M3 vakken, M4 layout of Leerlingen / Groepen / Toetsen, M5 eindtermen and doorlopende leerlijn, M6 beoordeling (taxonomies and grading schemes in one milestone), M7 exam composer, M8 exam versions, answer sheets and scan grading (the composer split in two). Scopes in `ROADMAP.md`                                                                                                                                                                                                                                 | user                   |
| 21  | (M2 21, M1 22, 2026-12-19) The README is **Dutch**, written for teachers / secties and for school leaders / ICT. It holds the pitch, screenshots, the demo link and a short install section. The full install and build instructions move from the README to `docs/` (English, as now)                                                                                                                                                                                                                                                                                                                         | user                   |
| 22  | (M2 22, M1 23, 2026-12-19) README screenshots: Scores invoeren, an RTTI analysis, the Observaties → Opdrachten flow and a leerlingrapport (PDF). Made by a **Playwright script on the mock build** in the repo, so they can be made again after UI changes                                                                                                                                                                                                                                                                                                                                                     | user                   |
| 23  | (M2 23, M1 25, 2026-12-19) Demo entry: a **role picker** on the login screen (docent, sectievoorzitter, beheer), no PIN. A banner says the data is made up and nothing is saved, with a link to the download; changes are gone on reload                                                                                                                                                                                                                                                                                                                                                                       | user                   |
| 24  | (M2 24, M1 26, 2026-12-19) In the demo the **AI features are visible** with canned example messages and input: they show how it works and looks, without working. The data folder and file paths are hidden (gegevensmap, OneDrive conflict screens). Berichten and the editor stay                                                                                                                                                                                                                                                                                                                            | user                   |
| 25  | (M2 25, M1 27, 2026-12-19) The demo is built and deployed to **GitHub Pages under `/demo/`** by CI on every push to `main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | user                   |
| 26  | (M2 26, M1 40, 2026-12-19) The mock's numbers become fast through **batch calls in `maatwerk-grades-wasm`** (`seAverageMany`, `yearAverageMany`, `trendMany`; exams sent once), like `examResultsMany`. `maatwerk-grades` is unchanged and the numbers stay identical (numbers-parity). Login, screen and year switches, overviews and saving scores all felt slow                                                                                                                                                                                                                                             | user                   |
| 27  | (M2 27, M1 41, 2026-12-19) The demo shows **pre-rendered** Typst output: the 10 opdrachten (editor preview, Opdrachten screen, Opdrachten genereren PDF), the rubric (preview and PDF) and **one sample rapport** for every toets. Rendered locally with maatwerk-cli by an npm script and committed; they do not follow edits                                                                                                                                                                                                                                                                                 | user                   |
| 28  | (2026-12-21, M2 close-out) Phase 3 decisions are cited with their milestone in code and docs (`M2 decision 33`), because the numbers restart in every `PLAN.md`; phase 1-2 numbers stand alone (`.claude/rules/docs.md`)                                                                                                                                                                                                                                                                                                                                                                                       | user                   |
| 29  | (2026-12-21, M2 close-out) The reviewer subagent may confirm a finding with a targeted run from PowerShell (one test, one Vitest file, a scratch test it deletes); it does not rerun the gate and never edits                                                                                                                                                                                                                                                                                                                                                                                                  | user                   |
| 30  | (2026-12-21, M2 close-out) M3 takes in the intake item "Fewer CI runs per release": no separate release PR (the version bump is the last sub-task of the last step) and a tag run that reuses the packages of the green `main` run of the same commit. Not done: skipping the `main` run after a merge (it keeps the caches warm)                                                                                                                                                                                                                                                                              | user                   |
| 31  | (2026-12-20) **M4 is merged into M3**: the layout of Leerlingen, Groepen and Toetsen (sorting by schoolsoort and vak) is part of M3 (1.3). `ROADMAP.md` marks M4 as merged; later milestones keep their names                                                                                                                                                                                                                                                                                                                                                                                                  | user                   |
| 32  | (2026-12-20) **Sectie and vak, two levels.** A sectie is the login unit (rights, voorzitter, secretaris, gast, score files `<year>/scores/<sectie>/`, RTTI templates, observaties and opdrachten). It holds one or more vakken. A vak belongs to exactly one sectie. Wiskunde A-D and Latijn/Grieks are both vakken of a sectie (subcategory and combined vak are one concept)                                                                                                                                                                                                                                 | user                   |
| 33  | (2026-12-20) **Vak catalogue = Bijlage VI** of the Regeling codetabellen vo, vso en mbo (BWBR0048579, in force from 2026-10-22): the havo/vwo and vmbo tables. Shipped as a snapshot with its date, updated in a release when the regeling changes. Vakken past their last exam year are hidden unless in use; beproevingen, OCW-licence vakken and (2026-12-22, Stop 0 of M3.1) the vmbo beroepsgerichte vakken are behind "Meer tonen"; "past its last exam year" counts schooljaar 2026-27 as exam year 2027. The admin picks the school's vakken and adds own vakken                                       | user                   |
| 34  | (2026-12-20) **Vak key:** the 4-digit havo/vwo vakcode (biologie `1018`, wiskunde A `1024`), else the vmbo code (`0153`), else an own code `x-…`. One Maatwerk vak carries the codes of the other schoolsoorten as attributes (biologie: vmbo `0191`). The table's vwo column counts for Vwo and Gymnasium                                                                                                                                                                                                                                                                                                     | user                   |
| 35  | (2026-12-20) **Sectie keys stay** `wi`, `nat`, `bio`, `schk` (score folders, `secties.<key>`, logins, template names unchanged); a new sectie gets a slug from its name (`kt`)                                                                                                                                                                                                                                                                                                                                                                                                                                 | user                   |
| 36  | (2026-12-20) **Migration to vakcodes** of everything stored per vak: `subcategory`/`subcategories` (both `onderbouw` and `wisob`), observaties' `subjects[]`, opdrachten' `vakken[]`; groups and exams of single-vak secties get their vakcode too. Runs at the first start of 1.3: backup zip, migrate, `minAppVersion` 1.3.0 (1.2 and older refuse the folder). `maatwerk-cli` gets a dry run. Board 117 is the screen (precise: M3 decisions 58, 59, 65-67, 69)                                                                                                                                             | user                   |
| 37  | (2026-12-20) **Own vakken** (onderbouw and anything without a legal code): name, code `x-…`, sectie, jaarlagen, schoolsoorten, badge letter, CSV names. Today's Wis OB becomes such a vak                                                                                                                                                                                                                                                                                                                                                                                                                      | user                   |
| 38  | (2026-12-20) **All wiskunde special cases become generic** (score lock per vak, vak filters, CSV aliases from the catalogue, jaarlagen and schoolsoorten per vak validated against the table: no wiskunde C on havo)                                                                                                                                                                                                                                                                                                                                                                                           | user                   |
| 39  | (2026-12-20) **A sectie's schoolsoorten are those of its vakken.** With one schoolsoort (Klassieke talen: gymnasium only) the Schoolsoort filter is hidden                                                                                                                                                                                                                                                                                                                                                                                                                                                     | user                   |
| 40  | (2026-12-20) **Exam badge** `<schoolsoort letters><jaarlaag><vak letters><nn>`: `H4A01`, `VG5D01`, `G301`, `HV206`, `GLTL201`. Letters H, V, G, HV, VG, BB, KB, GL, TL; vak letters only where the sectie has several vakken in that jaarlaag; a resit keeps its suffix (`H4A01-H`). The black A-D pill goes. Drawn in two halves: soort and jaarlaag light, vak and number in the exam colour (board 114 B)                                                                                                                                                                                                   | user                   |
| 41  | (2026-12-20) **Exam numbers count per category from 01**; the migration renumbers existing exams in date order, and the user checks a before/after list (stop) (order: M3 decision 68)                                                                                                                                                                                                                                                                                                                                                                                                                         | user                   |
| 42  | (2026-12-20) **Categories on Groepen, Leerlingen and Toetsen:** a heading per schoolsoort (or combination) + jaarlaag + vak (or combination), in the order jaarlaag, schoolsoort, vak, name. Full vak names ("Havo 4 wiskunde A", "Gymnasium 4 Latijnse taal en cultuur"); the vak only where the sectie has several vakken in the jaarlaag; the joiner is "&" ("Vwo & gymnasium 1"). A group with several soorten that are not combined stays its own heading ("Havo / vwo 1"). Headings fold (remembered per user) and show counts; a verzamelkaart from two groups on                                       | user                   |
| 43  | (2026-12-21) **Combinatievakken / -groepen** (supersedes "schoolsoorten die samen toetsen" on the School page): the voorzitter or secretaris of a sectie sets which schoolsoorten (Vwo & gymnasium) and which vakken (wiskunde A & wiskunde C) always go together, in every jaarlaag, in Instellingen › Combinatievakken / -groepen (board 128). A group joins a combination only if all its soorten are in it. At the 1.3 migration the combinations are derived from mixed groups and shared exams, with a notice for the voorzitter to confirm them                                                         | user                   |
| 44  | (2026-12-21) **Filters on Groepen, Toetsen and Leerlingen:** Schoolsoort and Vak are radio buttons with "Alle" on top (the options follow the combinations); the choice is remembered per user and tab, the first time "Alle". Jaarlaag stays checkboxes. "Eigen" is a radio (Alle / Eigen groepen, toetsen, leerlingen); on Leerlingen "Leerlingen zonder groep" is a checkbox indented under "Alle leerlingen", disabled with "Eigen"; no "Tonen" group. On Toetsen the filter **Soort resultaat** (toets, PO, SE-toets, SE-PO, diagnostisch, with colour blocks) replaces the legend and stands above Eigen | user                   |
| 45  | (2026-12-21) **Header of these tabs (board 131 D):** the title stands above the filter column; one row holds the active-filter chips, Wis filters, the counter, Alles inklappen and the buttons (+ PO, + Toets). Content starts about 60 px higher                                                                                                                                                                                                                                                                                                                                                             | user                   |
| 46  | (2026-12-20) **Leerlingen per group** of the sectie, under the category heading (no longer per stamklas). A student in two groups (wiskunde B and D) appears twice, each card with only that vak's results and a label "ook <groep>". Students without a group per schoolsoort and jaarlaag at the end, in orange                                                                                                                                                                                                                                                                                              | user                   |
| 47  | (2026-12-21) **Groups per exam:** in Toets toevoegen › 1 · Gegevens a new row lists the groups that match schoolsoort, jaarlaag and vak, all ticked by default; only ticked groups appear in Scores invoeren and count. A group that has scores for the exam cannot be unticked (locked). Existing exams get all matching groups at the migration. An exam stands under the category of its groups                                                                                                                                                                                                             | user                   |
| 48  | (2026-12-20) **Admin screens** (gekozen variants): Instellingen › Vakken with the vakcodetabel in a dialog and vmbo codes linked to an existing vak (110 A); Eigen vak as a dialog (111 A); Secties as cards with vakken, order, badge letters and bestuur (112 A); login tiles of 144 px in rows of seven, a strip after the choice, "Kies je sectie" (113 A); vak chips grouped per sectie in the observatie, opdracht and gebruiker modals (116 A)                                                                                                                                                          | user                   |
| 49  | (2026-12-20) **Numbers:** per-vak numbers on student cards, verzamelkaarten over combined groups and exam numbers over the exam's chosen groups are new numbers: `/numbers-diff` and the user's OK; a missing `maatwerk-grades` function is a stop                                                                                                                                                                                                                                                                                                                                                             | user                   |
| 50  | (2026-12-21) **The GitHub Pages demo follows M3:** the `demo` fixture gets vakcodes, a second sectie with several vakken (Klassieke talen), combinations and groups per exam; the mock gets the new filters, headings and badges; README shots are made again (amended: M3 decision 76, no Klassieke talen in the demo)                                                                                                                                                                                                                                                                                        | user                   |
| 51  | (2026-12-21) **Design round 21** (canvas page "vakken en secties (M3)", boards 110-138; gekozen 133-138, overview 134 and 135). Mocks in `docs/design/mocks/M3*.dc.html`, the board list and choices in `docs/notes/M3-design-round-21.md`. The spec (`docs/design/README.md`) gets its section in the first step that builds a screen                                                                                                                                                                                                                                                                         | user                   |
| 52  | (2026-12-21) **Combinatievakken / -groepen is variant A** of board 128 (rows with chips, "+ Combinatie" opens a picker). The notice after the migration has the button "Accepteren"; until it is pressed the voorzitter and secretaris see the notice                                                                                                                                                                                                                                                                                                                                                          | user                   |
| 53  | (2026-12-21) **Wiskunde B & wiskunde D cannot be combined**: the picker and the matrix disable the pair (a student can take both and would count twice in one verzamelkaart). The general rule (which vak pairs a student can take together) is settled in the intake check (the rule: M3 decision 61)                                                                                                                                                                                                                                                                                                         | user                   |
| 54  | (2026-12-21) **Badge letters in a combined category** are the letters of the vakken of the exam's chosen groups (VG4A01 for only the wiskunde A groups, VG4AC02 for A and C); the number counts per category                                                                                                                                                                                                                                                                                                                                                                                                   | user                   |
| 55  | (2026-12-21) **No category prefix in exam names**: the badge carries schoolsoort, jaarlaag and vak, so the `demo` fixture's exam names drop prefixes like "VG5 D · T1" ("T1 Differentiaalvergelijkingen"); real exam names are what the teacher typed                                                                                                                                                                                                                                                                                                                                                          | user                   |
| 56  | (2026-12-21) **Milestone numbers stay** after M4's merge: M5-M8 keep their names in `ROADMAP.md`; their versions are set when they are planned                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | user                   |
| 57  | (2026-12-21, intake check) **Combinations are stored in `school.json`** `secties.<key>.combinaties` (with `combinatiesBevestigd` for the notice of M3 decision 52). The core lets the voorzitter and secretaris of that sectie change only those fields of `school.json`; everything else in it stays the admin's (`rights::check_json_write`, `rights.md`)                                                                                                                                                                                                                                                    | user                   |
| 58  | (2026-12-21, intake check) **New fields `vak` and `vakken`:** a group has `vak` (one vakcode), an exam `vakken` (a list of vakcodes), for every sectie. The migration writes them and removes `subcategory` and `subcategories`                                                                                                                                                                                                                                                                                                                                                                                | user                   |
| 59  | (2026-12-21, intake check) Observaties' `subjects[]` and opdrachten' `vakken[]` hold **vakcodes only** (`nat` becomes natuurkunde's code, `wisa` 1024, `wisob` the own onderbouw vak); which sectie owns an item follows from `school.json`                                                                                                                                                                                                                                                                                                                                                                    | user                   |
| 60  | (2026-12-21, intake check) **Bijlage VI source:** Claude fetches the tables from wetten.overheid.nl (BWBR0048579) and converts them with a script kept in `tools/`; the JSON carries its date and source. The user checks a summary (stop). Law texts carry no copyright (Auteurswet art. 11)                                                                                                                                                                                                                                                                                                                  | user                   |
| 61  | (2026-12-21, intake check; the open point of M3 decision 53) **Vak pairs that cannot be combined:** a fixed list in the catalogue (wiskunde D with A, B and C), refused by the core, plus a check on the current year in the picker: a pair is disabled when a student is in groups of both vakken in a jaarlaag they share, with the reason ("een leerling volgt beide")                                                                                                                                                                                                                                      | user                   |
| 62  | (2026-12-21, intake check) **An exam whose groups span categories that are not combined is not supported** (a wiskunde B + D exam of phase 2 decision 188, or havo and vwo groups without that combination): the user expects none in real data. The dry run and the migration report one as an error and stop; the 1.3 UI offers only the groups of one category                                                                                                                                                                                                                                              | user                   |
| 63  | (2026-12-21, intake check) **A group whose vak cannot be derived** (a CSV-imported `4awi`): no `vak`, a heading "Vak onbekend" in its jaarlaag, it fits every exam of the sectie (today's lenient rule), and the admin sees a notice to set it in Groep bewerken                                                                                                                                                                                                                                                                                                                                               | user                   |
| 64  | (2026-12-21, intake check) **Steps re-split:** M3.1 builds the model, the catalogue, generic secties, the category key and a migration planner with `maatwerk-cli migrate --dry-run` (the user runs it on real data early); M3.2 runs the migration at start and switches every reader to vakcodes, with the fixtures and the demo in the 1.3 format                                                                                                                                                                                                                                                           | user                   |
| 65  | (2026-12-21, intake check) **Older apps:** `config.json` `schema_version` 5 makes 1.2 and older refuse the folder at start ("nieuwere versie"); `minAppVersion` 1.3.0 as well, so a 1.2 that is already open turns read-only at once. Makes "refuse" in M3 decision 36 precise                                                                                                                                                                                                                                                                                                                                 | user                   |
| 66  | (2026-12-21, intake check) **The migration resumes, it does not roll back:** a claim file, the backup first, every file rewritten idempotently, `schema_version` 5 written last as the marker; a failed run continues on the next try. No automatic restore; the fout screen of board 117 says nothing is lost and Maatwerk goes on where it stopped                                                                                                                                                                                                                                                           | user                   |
| 67  | (2026-12-21, intake check) **Backup** = a snapshot `snapshots/voor-1.3 <date>.zip`, exempt from the retention pruning, restorable on the admin's Snapshots page                                                                                                                                                                                                                                                                                                                                                                                                                                                | user                   |
| 68  | (2026-12-21, intake check) **Renumbering order** within a category: periode, then the old `volgnummer`, then `_meta.createdAt` (exams have no date; replaces "in date order" in M3 decision 41)                                                                                                                                                                                                                                                                                                                                                                                                                | user                   |
| 69  | (2026-12-21, intake check) **RTTI uitleg and leeradvies per vakcode:** `templates/rtti/<vakcode>_<jaar>.json`; the migration renames every file; Instellingen › RTTI-uitleg picks a vak within the sectie                                                                                                                                                                                                                                                                                                                                                                                                      | user                   |
| 70  | (2026-12-21, intake check) **A vak in use** (groups, exams, observaties or opdrachten in any year) cannot move to another sectie or be removed from the school; an unused one can. Score folders stay per sectie                                                                                                                                                                                                                                                                                                                                                                                               | user                   |
| 71  | (2026-12-21, intake check) Intake item **55b.1** (raw error text in the UI) is a sub-task of M3.3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | user                   |
| 72  | (2026-12-21, intake check) **A group made after an exam** is not added to the exam's groups: it appears unticked in Toets bewerken                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | user                   |
| 73  | (2026-12-21, intake check) **Folded headings and the radio choices** are remembered in the PC's local session file next to today's filters (`filtersByUser`): per user per PC, no writes to the data folder                                                                                                                                                                                                                                                                                                                                                                                                    | user                   |
| 74  | (2026-12-21, intake check) **The draft M3.5 is split:** M3.5 header and filters, M3.6 category headings, Leerlingen per group and verzamelkaarten; the demo and the release become M3.7                                                                                                                                                                                                                                                                                                                                                                                                                        | user                   |
| 75  | (2026-12-21, intake check; M3 decision 30 part 2) **The tag run reuses the green `main` run's packages** of the same commit when no signing secrets are set; with signing secrets it builds as today. The build label comes from the Cargo version, not `git describe`                                                                                                                                                                                                                                                                                                                                         | user                   |
| 76  | (2026-12-21, intake check) **The demo stays wiskunde-only:** no Klassieke talen sectie (amends M3 decision 50; it was for the design canvas). The demo gets vakcodes, the combinations Vwo & gymnasium and wiskunde A & C, groups per exam, the new filters, headings and badges                                                                                                                                                                                                                                                                                                                               | user                   |
| 77  | (2026-12-21, intake check) `volgnummer` stays stored as jaarlaag × 100 + the sequence, now counted per category; the badge text is built from the category (M3 decisions 40, 54). No new field                                                                                                                                                                                                                                                                                                                                                                                                                 | Claude (tell the user) |
| 78  | (2026-12-21, intake check) An exam without `groepen` (none after the migration; a safety net) counts every matching group                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Claude (tell the user) |
| 79  | (2026-12-21, intake check) The `school` fixture gets a Klassieke talen sectie (Latijn, Grieks, an own onderbouw vak) so the tests cover a sectie with several vakken besides wiskunde, now that the demo stays wiskunde-only                                                                                                                                                                                                                                                                                                                                                                                   | Claude (tell the user) |
| 80  | (2026-12-21, intake check) The **category key and labels** are built in core (Rust) and in the UI (TS) with one shared logic golden, `tests/golden/logic/categories.json`, as `ids.json` does                                                                                                                                                                                                                                                                                                                                                                                                                  | Claude (tell the user) |
| 81  | (2026-12-21, intake check) No Typst golden changes for the badge: no template prints an exam number (the rapport shows the sectie name). The draft M3.4 stop "Typst goldens re-blessed" is dropped                                                                                                                                                                                                                                                                                                                                                                                                             | Claude (tell the user) |
| 82  | (2026-12-22, review M3.1 M2) **Wiskunde in vmbo 4 becomes `0153`:** the migration gives wiskunde groups and exams in jaarlaag 4 with only vmbo schoolsoorten the vak Wiskunde (`0153`), whatever letter 1.2 has (it asks for A-D there, which the vmbo does not have). Vmbo 1-3 stays Wiskunde onderbouw                                                                                                                                                                                                                                                                                                       | user                   |
| 83  | (2026-12-22, M3.2b) **A new folder** starts in the 1.3 format with the four secties of 1.2 and their vakken on havo, vwo and gymnasium, and `minAppVersion` 1.3.0. The floor of an opened folder (`app_version.rs`) stays 0.47.0: the migration raises it to 1.3.0 itself, after its backup                                                                                                                                                                                                                                                                                                                    | Claude (tell the user) |
| 84  | (2026-12-22, M3.2b) **Migration screen, text:** "een paar minuten" instead of the board's "halve minuut" (the claim alone settles for 45 s); the fout screen says whether files were changed. Gegevenscontrole and Map openen have their own commands, which work without a login only after a failed migration                                                                                                                                                                                                                                                                                                | Claude (tell the user) |
| 85  | (2026-12-23, review M3.2) **Groups follow the vakken:** a vak added to or removed from an exam adds or removes its matching groups in `groepen`; a PO moved to another jaarlaag or schoolsoort gets the matching groups there. The number changes only when the category does (A to A & C keeps it when they are combined)                                                                                                                                                                                                                                                                                     | Claude (tell the user) |
| 86  | (2026-12-23, review M3.2) **A finished migration is not repeated:** the state file names the PC that finished; another PC that has it before `config.json` 5 waits. Putting a whole 1.2 folder back on another PC needs that file removed (`data-files-v3.md`)                                                                                                                                                                                                                                                                                                                                                 | Claude (tell the user) |
| 87  | (2026-12-23, review M3.2 m6) **Notices of the migration:** the done screen shows their number with the list below it. They also go into the "Lijst met oude en nieuwe toetsnummers", so that they can be looked up later. The list was only on the done screen; the admin now also has it in Instellingen › Snapshots, read from `snapshots/migratie-1.3.json`, no format change (that place: Claude, tell the user)                                                                                                                                                                                           | user                   |
| 88  | (2026-12-23) **The done screen no longer says that the new toetsnummers are in the rapport:** no rapport prints one (M3 decision 81). The same in `docs/manual-test.md`                                                                                                                                                                                                                                                                                                                                                                                                                                        | user                   |
| 89  | (2026-12-23) **A long list of vakken on an opdracht card** shows as many as fit, then a count of the rest ("+5"), with the full list on hover and for screen readers                                                                                                                                                                                                                                                                                                                                                                                                                                           | user                   |
| 90  | (2026-12-23, M3.3 question 1) **A combination changed after the migration:** Maatwerk shows the old and new toetsnummers and asks for confirmation; then the affected exams of the current school year are numbered again, in the order of M3 decision 68. Exams of other school years keep their files. A combination that an exam's groups share cannot be removed (M3 decision 62)                                                                                                                                                                                                                          | user                   |
| 91  | (2026-12-23, M3.3 question 2) **Changing a vak from the vakcodetabel:** ⋮ › Bewerken in Instellingen › Vakken, in the dialog of Eigen vak, with name and code locked                                                                                                                                                                                                                                                                                                                                                                                                                                           | user                   |
| 92  | (2026-12-23, M3.3 question 3) **Only an empty sectie can be removed:** no vakken, no docenten and no score files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | user                   |
| 93  | (2026-12-23, M3.3 question 4) **Groups without a vak:** a bar above the admin's Groepen list with the number of groups; it opens Groep bewerken                                                                                                                                                                                                                                                                                                                                                                                                                                                                | user                   |
| 94  | (2026-12-23) **The trend's last exam** is the highest toetsnummer in the last periode with a grade, so an exam of an earlier periode that is added later does not become the last one. New toetsnummers can still change the last exam within one periode: accepted. The rule and its edge cases: `docs/reference/grade-rules.md` decision 34; numbers: `docs/notes/M3.3-numbers.md`                                                                                                                                                                                                                           | user                   |
| 95  | (2026-12-23, M3.3 stop 1) **The design and four choices are OK:** a group with students getting its missing vak asks for confirmation; the last chosen vak of the own sectie cannot be turned off in an observatie or opdracht, and a sectie with one vak has it chosen in a new opdracht; a standard vak is removed with ⋮ › Verwijderen; extending a combination means removing it and making the larger one                                                                                                                                                                                                 | user                   |
| 96  | (2026-12-23, review M3.3 m3) **The RTTI-uitleg of an own vak** counts as use of the vak: while a jaarlaag has a text, the code is locked and the vak cannot be removed; the name and the other fields stay editable. The dialog and the refusal say so, and that the texts must be emptied first. Nothing is moved or deleted                                                                                                                                                                                                                                                                                  | user                   |
| 97  | (2026-12-23, review M3.3 n2) **Groep bewerken of a group without a vak** asks for the missing vak on every save, also when something else changes                                                                                                                                                                                                                                                                                                                                                                                                                                                              | user                   |
| 98  | (2026-12-23, M3.4 stop 1) **The numbers of an exam count only the students of its chosen groups.** When nobody in those groups has a grade while others do, the card shows no numbers; when those groups have no students at all, everyone with a score counts. A student who left the groups keeps every grade on their own page. `docs/reference/grade-rules.md` decision 35; numbers: `docs/notes/M3.4-numbers.md`                                                                                                                                                                                          | user                   |
| 99  | (2026-12-23, M3.4) **Groups of an exam, the choices built on the way are OK:** a PO group with students in a projectgroep cannot be unticked, and every student in a projectgroep counts; the group overview leaves out the exams that the group does not take, unless a student there has data for them; a new exam needs at least one group; the Groepen row is also in Verzamelkaart bewerken                                                                                                                                                                                                               | user                   |
| 100 | (2026-12-23, M3.4) **Forms and badge, the choices built on the way are OK:** Schoolsoort in a new toets or PO is one choice per category; the modals keep their stacked fields (the mock has the labels on the left); step 2 of a new toets still shows Vak; the light half of the badge has darker text than the mock, for a contrast of 4.5:1. The lock on the RTTI-uitleg (M3 decision 96) is for own vakken only: reported, no objection                                                                                                                                                                   | user                   |
| 101 | (2026-12-23, M3.4 stop 2) **The look of the badge, the Groepen row and the forms is OK** (catalogue before/after)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | user                   |
| 102 | (2026-12-23, review M3.4 M2) **The class results in the rapport count only the students of the exam's chosen groups**, like the card and the overview: the result per question, the "beste 10%/20%" lines and the histogram. A separate change after stop 1 of M3.5. It changes numbers, so the user approves a before/after table first, and goldens are re-blessed only after that                                                                                                                                                                                                                           | user                   |

## 2. Working rules

- Read at the start of a step (`/next-step` does this): `CLAUDE.md`, this file's sections 1-3,
  the step's section, `docs/STATE.md`. Not the archive.
- One branch per step, `step/M3.<k>-slug` from `main`. A commit per sub-task with the tree green
  (build, tests); STATE updated after each sub-task.
- The step's section lists sub-tasks and **Stop** points; at a stop, report and wait.
- Numbers: a change to a grade, average, SD, percentage or rapport number needs `/numbers-diff`
  and the user's OK. Data format: `.claude/rules/data-format.md`.
- Screens: the catalogue before/after of the touched views in the scratchpad for the user; ARIA
  snapshots change only for those views.
- End of step: `/step-finish` (full gate, reviewer subagent, triage, STATE to the archive, PR).
  The user merges on GitHub. No release per step: `1.3.0` when M3 ends.
- Out of context or usage: `/pause`; continue in a fresh session with `/resume`.

## 3. Status

Planned in Claude desktop on 2026-12-20/21; intake check in Claude Code on 2026-12-21 (M3
decisions 57-81: the draft M3.1/M3.2 re-split, the draft M3.5 split, the demo stays
wiskunde-only).

| Step | Title                                                | Size | Status  |
| ---- | ---------------------------------------------------- | ---- | ------- |
| M3.1 | Vak model, catalogue and migration planner (core)    | L    | done    |
| M3.2 | Migration to 1.3 and vakcodes everywhere             | XL   | done    |
| M3.3 | Instellingen and login for vakken and secties        | L    | done    |
| M3.4 | Exams: groups, badge, numbering                      | M    | done    |
| M3.5 | Header and filters on Leerlingen, Groepen, Toetsen   | M    | busy    |
| M3.6 | Categories, Leerlingen per group and verzamelkaarten | L    | planned |
| M3.7 | Demo, README shots, CI and release 1.3.0             | M    | planned |

## 4. Steps

Board numbers refer to `docs/notes/M3-design-round-21.md`; mocks are
`docs/design/mocks/M3*.dc.html` (read only the ones a sub-task names). Every step that changes
core behaviour also changes the mock bridge (`ui/src/bridge/mock/`: `mock-api.ts`,
`mock-locks.ts`, `mock-rights.ts`, `mock-numbers.ts`, `mock-share.ts`), because the e2e tests and
the GitHub Pages demo run on it. Any fixture change regenerates `tools/fixtures/manifest.json`
and says why in the commit message.

What exists (intake check, 2026-12-21):

- Secties are hard-coded as `nat`, `bio`, `schk`, `wi`: `storage::SUBJECTS`
  (`storage/mod.rs:44`: score folders in `ensure_year`, `seed_admin`; `auth.rs:747` a new
  admin's `vakken`; `validate.rs:191` score paths), `validate.rs:211` `is_template_name`, and in
  the UI `domain/vakken.ts` (`VakKey`, `VAK_NAMES`, `VAK_CHIPS`), `domain/login.ts` `vakTiles` and
  `VAK_EMOJI`, `screens/instellingen/secties.ts`, `rtti-uitleg.ts`, `modals/gebruiker-edit.ts`,
  `groep-edit.ts`, `domain/csv-import.ts` `VAK_ALIASES`, `domain/ids.ts`
  `subjectFromGroupName`, `editor/ai/model.ts` `VAK_WORDS`, `bridge/mock/mock-api.ts`.
  `rights::is_vak_key` and the role parsing are generic already.
- Wiskunde special cases: `rights.rs` `WI_VARIANTS`/`vakken_fit`, `rights/scores.rs`
  `exam_wis_subs`/`group_wis_sub` (reads `4wisB2` from the name), `locks.rs` `wis_sub_problem`,
  `guard_wis_subs`, `fits_vak`, `copy_to_sectie.rs`, `berichten/access.rs` `exam_number`,
  `numbers/load.rs`, `numbers/compute.rs` `by_variant`, `rights::rtti_template_vak`; UI
  `domain/wis-subs.ts`, `wis-renumber.ts`, `exam-info.ts` `examNumber`, `ids.ts`
  `parseGroupName`/`nextVolgnummer`, `cohorts.ts`, `numbers.ts` `numbersInVariant`,
  `rapport.ts` (RTTI file per variant), `modals/wis-sub-field.ts`, `obs-variants.ts`,
  `opdrachten.ts`, `store/catalog.ts`, `shell/filter-labels.ts`, `filter-groups.ts` ("Subvak").
- Numbering today: per year, sectie and jaarlaag **across schoolsoorten**, wiskunde bovenbouw
  per variant; stored `volgnummer` = jaarlaag × 100 + sequence. `maatwerk-grades` uses
  `volgnummer` to order exams (the trend's last exam, `trend.rs:52`): renumbering is a numbers
  change.
- No migration code is left (removed in 54b); `maatwerk-cli` has no `migrate`. A higher
  `minAppVersion` makes an older app read-only per write (`Storage::check_writable`); only
  `config.json` `schema_version` above 4 makes it refuse at open (`check_folder`). The edit locks
  (`locks::guard_write`) would refuse the migration's writes; `locks::unlocked` is the bypass
  (snapshot restore, `reset-pin`). The stamklas fix of 44c (claim, backup, raise, rewrite,
  marker last) is the model.
- Typst prints the sectie name (`subject_display`), never an exam number: no Typst golden
  changes in M3. Logic goldens with subcategory values: `tests/golden/logic/ids.json`,
  `csv.json`, `rapport.json`.
- A verzamelkaart over any set of groups fits the existing `statsOfAverages` and
  `histogramOfAverages` (per student, their own vak's average): no new grade function.

### M3.1 Vak model, catalogue and migration planner (core)

**Goal:** the 1.3 data model in core with its docs and schemas, the Bijlage VI catalogue,
secties that are no longer hard-coded, the category key, and a dry run of the migration that the
user runs on real data before anything is written. No screen changes; the app still reads and
writes the 1.2 shapes.

**Decisions:** M3 decisions 32-35, 37-39, 42, 43, 53, 57-64, 68-70, 77, 80.

**Sub-tasks:**

- **a. Catalogue.** `tools/vakcodes/` (script, SPDX header) fetches Bijlage VI of the Regeling
  codetabellen vo, vso en mbo (BWBR0048579, in force 2026-10-22), the havo/vwo and vmbo tables,
  and writes `crates/maatwerk-core/assets/vakcodes/bijlage-vi.json`: date, source URL, per vak
  the code, name, schoolsoort columns (the vwo column counts for Vwo and Gymnasium, M3 decision
  34), last exam year, beproeving and OCW-licence marks. `maatwerk-core::vakken::catalogue`
  reads it (`include_str!`), with a test. The non-combinable pair list (wiskunde D with A, B, C;
  M3 decision 61) lives next to it. Check that `deny.toml` and the notices need nothing.
- **Stop 0:** a summary of the catalogue for the user (counts per table, the wiskunde, klassieke
  talen and science rows, vakken hidden past their last exam year, a few samples).
- **b. Model.** `maatwerk-core::vakken`: `school.json` `vakken` (key per M3 decision 34: the
  havo/vwo code, else the vmbo code, else `x-…`; name, codes per schoolsoort, sectie, jaarlagen,
  schoolsoorten, badge letter, CSV names, own vak) and `secties.<key>` (`naam`, `emoji`, vakken in
  order, `combinaties: { schoolsoorten: [[…]], vakken: [[…]] }`, `combinatiesBevestigd`);
  validation (jaarlagen and schoolsoorten against the catalogue, M3 decision 38: no wiskunde C
  on havo; a vak in exactly one sectie; badge letters unique per sectie and jaarlaag; the pair
  list); group `vak`, exam `vakken` and `groepen` (M3 decisions 47, 58). Docs: a section
  "Vakken (1.3)" in `docs/reference/data-files-v3.md`; schemas `school`, `group`, `exam`,
  `observatie`, `opdracht`, `rtti-template`; `ui/src/domain/types.ts`.
- **c. Rights and generic secties.** A `school.json` write by the bestuur of a sectie may change
  only `secties.<own>.combinaties` and `combinatiesBevestigd` (M3 decision 57,
  `rights::check_json_write`, `docs/reference/rights.md`); the pair list is refused. Replace
  `storage::SUBJECTS` with the secties of `school.json` (the four as the fallback when it has
  none) in `ensure_year`, `seed_admin`, `auth.rs` (a new admin's `vakken`), `validate.rs` (score
  paths, template names). Tests with a sectie `kt`.
- **d. Category key.** `maatwerk-core::categories` and `ui/src/domain/categories.ts`: the
  schoolsoort set (normalised by the sectie's combinations) + jaarlaag + vak set; the Dutch
  heading (M3 decision 42: full vak names, the vak only where the sectie has several vakken in
  the jaarlaag, "&" as the joiner, "Havo / vwo 1" for soorten that are not combined); the badge
  text (M3 decisions 40, 54, 77: `H4A01`, `VG4AC02`, `G301`, the resit suffix `-H`). One shared
  golden `tests/golden/logic/categories.json` (M3 decision 80).
- **e. Migration planner.** `maatwerk-core::migrate_13`, a pure function from the 1.2 folder (as
  read) to a plan: `vakken` and `secties` derived (the existing secties; wiskunde A-D by their
  codes, Wis OB as an own vak `x-…`, M3 decision 37); every group's `vak` (field, else the name,
  else none: M3 decision 63); every exam's `vakken` and `groepen` (all matching groups, M3
  decision 47); observaties' `subjects` and opdrachten' `vakken` (M3 decision 59); the RTTI file
  renames (M3 decision 69); the combinations derived from mixed groups and shared exams (M3
  decision 43); the renumbering per category (M3 decisions 41, 68, 77) with the before/after
  list; errors (an exam across categories that are not combined, M3 decision 62; unreadable
  files). `maatwerk-cli migrate --dry-run <data>` prints the summary, the number list, the
  derived combinations, the groups without a vak and the errors; it writes nothing. Tests on a
  hand-made 1.2 folder and on `tiny` and `school` (still 1.2 here).
- **Stop 1:** the user runs `maatwerk-cli migrate --dry-run` on a copy of real data and checks
  the number list, the combinations, the groups without a vak and the errors (the stop of M3
  decision 41, early).
- **f. Finish:** `/step-finish`.

**Stops:** data format (this step defines it: the user's OK at stop 0/1 covers it); any new
grade function (none expected).

**Views touched:** none. ARIA snapshots unchanged. Numbers unchanged (no `/numbers-diff`).

**Size:** L.

### M3.2 Migration to 1.3 and vakcodes everywhere

**Goal:** the first start of 1.3 migrates the folder, with the migration screen; every reader
and writer in core, UI and mock uses vakcodes, categories and the new numbering; the fixtures and
the demo are in the 1.3 format. After this step `main` opens only migrated folders.

**Decisions:** M3 decisions 36, 38, 41, 47, 55, 58, 59, 62, 63, 65-69, 76-79.

**Sub-tasks:**

- **a. The run.** In `Core::open` (`src-tauri/src/state.rs`), after seeding and before the
  watcher: when `schema_version` is 4, a claim (as `snapshots/state.json`), the backup snapshot
  `voor-1.3 <date>.zip` (`snapshots::write_zip_of`, exempt from pruning, restorable: M3 decision
  67), `minAppVersion` 1.3.0, the plan of M3.1e applied through `Storage` under
  `locks::unlocked` (the migration added as its named caller), the RTTI renames, and last
  `schema_version` 5 (M3 decisions 65, 66). `check_folder` accepts 4 (to migrate) and 5;
  `devtools.rs`, `validate.rs`, the normalised marker and snapshot restore follow. Tests: an
  interrupted run resumes, two handles at once, a schema 5 folder is refused by the 1.2 check,
  every edit lock passes for the migration only.
- **b. Migration screen** (board 117, `M3VakMigratie.dc.html`): bezig with the steps, klaar with
  the list of old and new exam numbers, wachten (another PC holds the claim: its name), fout
  with the text of M3 decision 66 and Map openen, Gegevenscontrole, Opnieuw proberen. Progress
  events from core; Tauri command, `npm run bindings`.
- **c. Core readers.** `rights.rs` `vakken_fit` (a vakcode of the sectie), `rights/scores.rs`
  (the score lock per group `vak`), `locks.rs` (vak checks against `school.json`, `fits_vak`),
  `copy_to_sectie.rs`, `berichten/access.rs` `exam_number` (the badge text of M3.1d),
  `numbers/load.rs` and `numbers/compute.rs` (`by_variant` becomes per vak, same numbers per
  vak), `rights::rtti_template_vak`, `validate.rs` (a group without `vak`: warning; an exam
  without `vakken`: error). The wiskunde constants go.
- **d. UI readers.** `domain/vakken.ts` from `school.json` (`VakKey` goes), `wis-subs.ts` and
  `wis-renumber.ts` replaced by vak functions, `exam-info.ts` `examNumber` (badge text),
  `ids.ts` `nextVolgnummer` per category and `parseGroupName`, `csv-import.ts` aliases from the
  catalogue, `cohorts.ts` per vak, `rapport.ts` (RTTI file per vakcode), `filter-labels.ts`,
  `filter-groups.ts` (the "Subvak" relabel goes), `editor-header.ts`, `editor/ai/model.ts`,
  `login.ts` tiles from the secties, `obs-variants.ts`, `opdrachten.ts`, `store/catalog.ts`;
  the Toets and PO modals' Subvak field (`modals/wis-sub-field.ts`) becomes a Vak field with the
  sectie's vakken (the Groepen row is M3.4). The mock follows.
- **e. Fixtures and demo in the 1.3 format.** `tools/fixtures/generate.mjs` (`tiny`; `school`
  with a Klassieke talen sectie: Latijn, Grieks, an own onderbouw vak, M3 decision 79),
  `demo.mjs` (vakcodes, Wis OB as an own vak, combinations Vwo & gymnasium and wiskunde A & C,
  groups per exam, numbers per category, titles without the category prefix: M3 decisions 55,
  76; the title matching at `demo.mjs:624, 790, 801` replaced by fields), `demo.test.mjs`,
  the manifest, the numbers golden (`tools/numbers-golden.mjs`), the logic goldens `ids.json`,
  `csv.json`, `rapport.json` re-blessed with the reason.
- **f. Docs:** `data-files-v3.md` (the 1.3 migration), `rights.md` (vak ownership by vakcode),
  `business-rules.md` (numbering), `docs/manual-test.md` (migrate a copy; a 1.2 PC refuses; two
  PCs start 1.3 at once), release notes `docs/release-notes/1.3.0.md` started (older apps).
- **Stop 1**, **done** (2026-12-22): `/numbers-diff` on `tiny`, `school` and `demo` (per-vak
  numbers; the trend after renumbering), `docs/notes/M3.2-numbers.md`, approved by the user.
- **Stop 2**, **done** (2026-12-23: the user would merge PR #26 once the check was fine, and
  merged it): the user runs the 1.3 build on a copy of real data: the migration screen, the
  number list, the app after it (the stop of M3 decision 41).
- **Stop 3**, **done** (2026-12-23, as stop 2): catalogue before/after of the touched views
  (`docs/archive/M3/state/M3.2.md` says where it is and what to look at).
- **g. Finish:** `/step-finish`. A long step: `/pause` and `/resume` between sub-tasks.

**Stops:** data format (as planned in M3.1); grade numbers (stop 1).

**Views touched:** startup (migration screen, new), login, Toetsen (badge text), toets and PO
modals (Vak field), Groepen (cohort titles), Scores invoeren (header), exam menu. ARIA snapshots
of those only.

**Size:** XL.

### M3.3 Instellingen and login for vakken and secties

**Goal:** the admin picks the school's vakken and sets up secties; the bestuur sets the
combinations; login with many secties; vak chips per sectie in the modals; the raw error texts
(55b.1).

**Decisions:** M3 decisions 33, 35, 37, 39, 43, 48, 51-53, 57, 61, 63, 69-71, 87-95.

**Sub-tasks:**

- **Follow-ups of M3.2** (before a; M3 decisions 87-89): the notices of the migration, the text of
  its done screen, the vakken on an opdracht card.
- **a. Spec:** `docs/design/README.md` section 4.20 "Vakken en secties (M3)" with boards 110-113,
  116, 117, 128, 131 D and 136 (M3 decision 51) and the board table row.
- **b. Instellingen › Vakken** (board 110 A, 111 A; `M3VakkenScherm.dc.html`): the school's
  list, the vakcodetabel dialog (havo/vwo and vmbo tabs, "Vak in Maatwerk", vakken past their
  last exam year hidden unless in use, beproevingen, OCW-licence and vmbo beroepsgerichte vakken
  behind "Meer tonen"),
  a vmbo code linked to an existing vak, the Eigen vak dialog; the lock of M3 decision 70.
  `screens/instellingen/vakken.ts`, `modals/eigen-vak.ts` (new).
- **c. Instellingen › Secties** (board 112 A; `M3SectiesScherm.dc.html`): a card per sectie with
  emoji, vakken in order with code, jaarlagen and badge letter, voorzitter, secretaris, gast; a
  new sectie gets a slug from its name (M3 decision 35). Replaces the table in `secties.ts`.
- **d. Combinatievakken / -groepen** (board 128 A; `M3CombinatieScherm.dc.html`, variant A): for
  the voorzitter, the secretaris and the admin; the picker disables the catalogue pairs and,
  with the reason, pairs a student of the current year takes both of (M3 decision 61); the
  notice after the migration with "Accepteren" (M3 decision 52). Gegevenscontrole warns about a
  combined pair that the current year's data breaks.
- **e. Groups without a vak:** the admin's notice and Groep bewerken (M3 decision 63).
- **f. Login** (board 113 A; `M3VakLogin.dc.html`): 144 px tiles in rows of seven, the strip
  after the choice, "Kies je sectie"; the emoji per sectie.
- **g. Vak chips per sectie** (board 116 A; `M3VakChips.dc.html`) in the observatie, opdracht
  and gebruiker modals (secties in Gebruiker bewerken), Kopieer naar (gast) and Kopiëren naar
  mijn vak; Groep bewerken's vak; the CSV imports' aliases from the catalogue.
- **h. RTTI-uitleg** per vak within the sectie (M3 decision 69).
- **i. 55b.1** (M3 decision 71): `userMessage(error)` (`bridge/errors.ts`) instead of
  `e.message` in `components/settings-menu.ts`, `components/berichten/thread.ts`,
  `components/preview-panel/cache.ts`, `screens/instellingen/form.ts`,
  `utils/csv-example.ts`, the editor's status line and `pdf-viewer.ts`. A failing test first.
- **Stop 1**, **done** (2026-12-23, user; M3 decision 95): catalogue before/after of the touched
  views for the user's design check.
- **Trend rule** (after stop 1; M3 decision 94): the last exam by periode, then toetsnummer.
- **j. Finish**, **done** (2026-12-23): `/step-finish`, review `docs/reviews/M3.3.md`.

**Views touched:** login, Instellingen (Vakken, Secties, Combinatievakken / -groepen,
RTTI-uitleg), the gebruiker, groep-edit, observatie and opdracht modals. Numbers: only which exam the
trend takes as the last (M3 decision 94).

**Size:** L.

### M3.4 Exams: groups, badge, numbering

**Goal:** an exam names its groups; only those count; the badge in two halves everywhere.

**Decisions:** M3 decisions 40, 41, 47, 49, 54, 62, 72, 77, 78, 81.

**Sub-tasks:**

- **a. Groepen row** (board 136; `M3ToetsGroepenModal.dc.html`) in Toets toevoegen › 1 ·
  Gegevens, Toets bewerken, PO toevoegen and PO bewerken: the groups of one category that match
  schoolsoort, jaarlaag and vak (M3 decision 62), ticked by default; a group with scores for the
  exam is locked (core: `locks.rs` refuses removing it); the empty state; a group made later
  appears unticked (M3 decision 72); the badge preview and the renumbering when the vakken
  change ("Badge wordt VG4AC03").
- **b. Only the chosen groups count:** Scores invoeren (`screens/scores/roster.ts`), the score
  lock (`rights/scores.rs`), the numbers (`numbers/compute.rs`), the exam and PO overviews;
  absent `groepen` counts every matching group (M3 decision 78).
- **c. The badge in two halves** (board 114 B; `M3ToetsBadges.dc.html`): toets cards and stacks,
  the overview headers, Scores invoeren, Berichten, the profile (cijferverloop, analyse), the
  exam menu; the black A-D pill goes. No Typst change (M3 decision 81).
- **Stop 1:** `/numbers-diff` (exam numbers over the chosen groups; a fixture exam with one group
  unticked shows the difference) and the user's OK.
- **Stop 2:** catalogue before/after.
- **d. Finish:** `/step-finish`.

**Views touched:** toets-new/edit, PO new/gegevens, scores, Toetsen, overzicht-\*, profiel-\*,
exam menu, Berichten.

**Size:** M.

### M3.5 Header and filters on Leerlingen, Groepen and Toetsen

**Goal:** header D and the new filters on the three tabs (admin views included).

**Decisions:** M3 decisions 39, 44, 45, 73, 74.

**Sub-tasks:**

- **a. Split `shell/filter-bar.ts`** (650 lines) without a behaviour change, tests green.
- **b. Header D** (board 131 D; `M3KopScherm.dc.html`, `M3GekozenScherm.dc.html`): the title
  above the filter column; one row with the active-filter chips, Wis filters, the counter and
  the buttons (+ PO, + Toets); content about 60 px higher. "Alles inklappen" comes with the
  headings in M3.6.
- **c. Filters:** Schoolsoort and Vak as radios with "Alle" on top, options following the
  combinations, Schoolsoort hidden with one soort (M3 decision 39); Jaarlaag checkboxes; Eigen
  as a radio; on Leerlingen "Leerlingen zonder groep" indented under "Alle leerlingen", disabled
  with "Eigen"; on Toetsen Soort resultaat with colour blocks above Eigen, replacing the legend
  (`#toetsen-legend`, `ui/index.html`); no "Tonen" group. Remembered per user and tab in
  `filtersByUser` (`store/users.ts`, M3 decision 73), the first time "Alle".
- **Stop 1:** catalogue before/after.
- **d. Finish:** `/step-finish`.

**Views touched:** screen-leerlingen, screen-groepen, screen-toetsen, screen-toetsen-po,
admin-groepen, admin-leerlingen. Numbers unchanged.

**Size:** M.

### M3.6 Categories, Leerlingen per group and verzamelkaarten

**Goal:** the folding category headings on the three tabs, Leerlingen per group with a card per
vak, verzamelkaarten over combined groups.

**Decisions:** M3 decisions 42, 46, 49, 53, 61, 63, 73.

**Sub-tasks:**

- **a. Category headings** on Groepen, Toetsen and Leerlingen (admin views too): order
  jaarlaag, schoolsoort, vak, name; the labels of M3.1d; fold with counts, remembered (M3
  decision 73); "Alles inklappen" in the header; the "Vak onbekend" heading (M3 decision 63).
  `screens/groepen.ts`, `toetsen.ts`, `leerlingen.ts`.
- **b. Leerlingen per group** (M3 decision 46): from the sectie's groups; a student in two
  groups twice, each card with that vak's numbers and "ook <groep>"; students without a group,
  per schoolsoort and jaarlaag, at the end in orange; keep the idle rendering of
  `leerlingen.ts`.
- **c. Verzamelkaarten over combinations:** `cohorts.ts` keyed by category with each group's
  vak; `statsOfAverages` and `histogramOfAverages` over each student's own vak average (no new
  grade function); the jaarlaag overview modal (`group-overview/index.ts`, `model.ts`) keyed by
  category.
- **Stop 1:** `/numbers-diff` (student cards per vak, verzamelkaarten over combinations) and the
  user's OK.
- **Stop 2:** catalogue before/after.
- **d. Finish:** `/step-finish`.

**Views touched:** screen-leerlingen, screen-groepen, screen-toetsen(-po), admin-groepen,
admin-leerlingen, verzamelkaart, groep-leerlingen, overzicht-\*.

**Size:** L.

### M3.7 Demo, README shots, CI and release 1.3.0

**Goal:** the demo and the README show 1.3; the release needs fewer CI runs; 1.3.0.

**Decisions:** M3 decisions 30, 50, 55, 75, 76.

**Sub-tasks:**

- **Opening questions (before any change):** ask the user which groups appear in which exams in
  the demo. The havo / vwo groups (the havo/vwo onderbouw classes and the Vwo & gymnasium
  bovenbouw groups) do not match what the user expects to see in the exams' Groepen row,
  Scores invoeren and the category headings. Show the current mapping from the `demo` fixture
  (per jaarlaag: each exam's category, its `groepen`, the groups' schoolsoorten), investigate
  with the user, and fix `tools/fixtures/demo.mjs` (and `demo.test.mjs`) as agreed. M3.2e wrote
  the groups per exam mechanically (all matching groups); this is where the demo's content is
  checked.
- **a. Demo check:** the demo (1.3 format since M3.2) shows the combinations, groups per exam,
  headings, filters and badges; the role picker stays wiskunde-only (M3 decision 76).
- **b. Renders again:** `npm run demo:renders` (`rapport.pdf`, `opdrachten-genereren.pdf`, the
  opdrachten if their files changed), `sources.json`.
- **c. README shots again:** `npm run readme:shots` (the hard-coded `RAPPORT_PAGE` in
  `ui/e2e/readme-shots.spec.ts`); README text where it names vakken.
- **d. CI** (M3 decisions 30, 75): the tag run downloads the packages of the green `main` run of
  the same commit when no signing secrets are set (`actions: read`, the run looked up by SHA
  and checked green), and builds as today with them; the build label from the Cargo version
  (`ui/vite.config.ts`); `docs/release.md` and `docs/process/milestone-closeout.md`: no release
  PR, the version bump is the last sub-task, the tag goes on the merge commit.
- **Stop 1:** the README shots for the user's check.
- **Stop 2:** the user's manual check of 1.3 on a copy of real data (`.claude/rules/data-format.md`
  item 5) and the manual tests of `docs/manual-test.md` for the migration.
- **e. Release (last sub-task):** version 1.3.0 (`Cargo.toml`, `ui/package.json`,
  `npm install`), release notes `docs/release-notes/1.3.0.md` (the migration, the backup
  snapshot, older apps refuse the folder).
- **f. Finish:** `/step-finish`; after the merge the tag `v1.3.0` on the merge commit (the user)
  and `/milestone-closeout`.

**Views touched:** none new (demo build only).

**Size:** M.

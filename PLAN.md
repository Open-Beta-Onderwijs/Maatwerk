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

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                | Who  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1   | (M3 1, M2 1, M1 1, 241, 2026-12-18) UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign | user |
| 2   | (M3 2, M2 2, M1 2, 242, 2026-12-18) Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                               | user |
| 3   | (M3 3, M2 3, M1 3, 243, 2026-12-18) The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                      | user |
| 4   | (M3 4, M2 4, M1 4, 245, 2026-12-18) STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                             | user |
| 5   | (M3 5, M2 5, M1 5, 246, 2026-12-18) Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                   | user |
| 6   | (M3 6, M2 6, M1 6, 247, 2026-12-18) `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                           | user |
| 7   | (M3 7, M2 7, M1 7, 248, 2026-12-18) Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`, and since M3 `/remote-session` (`docs/process/remote-session.md`). Subagent: `reviewer`                                                                                                                                                         | user |
| 8   | (M3 8, M2 8, M1 8, 249, 2026-12-18) Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                            | user |
| 9   | (M3 9, M2 9, M1 9, 250, 2026-12-18) Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                        | user |
| 10  | (M3 10, M2 10, M1 10, 251, 2026-12-18) **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                           | user |
| 11  | (M3 11, M2 11, M1 11, 252, 2026-12-18) A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                        | user |
| 12  | (M3 12, M2 12, M1 12, 253, 2026-12-18) CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                               | user |
| 13  | (M3 13, M2 13, M1 13, 254, 2026-12-18) Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                           | user |
| 14  | (M3 14, M2 14, M1 14, 255, 2026-12-18) Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                   | user |
| 15  | (M3 15, M2 15, M1 15, 256, 2026-12-18) Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                     | user |
| 16  | (M3 16, M2 16, M1 16, 258, 2026-12-18) `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                         | user |
| 17  | (M3 17, M2 17, M1 17, 259, 2026-12-18) The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                    | user |
| 18  | (M3 18, M2 18, M1 18, 260, 2026-12-18) The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                           | user |
| 19  | (M3 19, M2 19, M1 19, 261, 2026-12-18) A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                     | user |
| 20  | (M3 20, 31, 56; M2 20, M1 20, 2026-12-19, 2026-12-21) Milestones: M5 eindtermen and doorlopende leerlijn, M6 beoordeling (taxonomies and grading schemes in one milestone), M7 exam composer, M8 exam versions, answer sheets and scan grading. M4 was merged into M3; the numbers stay, and a version is set when its milestone is planned. Scopes in `ROADMAP.md`                                     | user |
| 21  | (M3 21, M2 21, M1 22, 2026-12-19) The README is **Dutch**, written for teachers / secties and for school leaders / ICT. It holds the pitch, screenshots, the demo link and a short install section. The full install and build instructions move from the README to `docs/` (English, as now)                                                                                                           | user |
| 22  | (M3 22, M2 22, M1 23, 2026-12-19) README screenshots: Scores invoeren, an RTTI analysis, the Observaties → Opdrachten flow and a leerlingrapport (PDF). Made by a **Playwright script on the mock build** in the repo, so they can be made again after UI changes                                                                                                                                       | user |
| 23  | (M3 23, M2 23, M1 25, 2026-12-19) Demo entry: a **role picker** on the login screen (docent, sectievoorzitter, beheer), no PIN. A banner says the data is made up and nothing is saved, with a link to the download; changes are gone on reload                                                                                                                                                         | user |
| 24  | (M3 24, M2 24, M1 26, 2026-12-19) In the demo the **AI features are visible** with canned example messages and input: they show how it works and looks, without working. The data folder and file paths are hidden (gegevensmap, OneDrive conflict screens). Berichten and the editor stay                                                                                                              | user |
| 25  | (M3 25, M2 25, M1 27, 2026-12-19) The demo is built and deployed to **GitHub Pages under `/demo/`** by CI on every push to `main`                                                                                                                                                                                                                                                                       | user |
| 26  | (M3 26, M2 26, M1 40, 2026-12-19) The mock's numbers become fast through **batch calls in `maatwerk-grades-wasm`** (`seAverageMany`, `yearAverageMany`, `trendMany`; exams sent once), like `examResultsMany`. `maatwerk-grades` is unchanged and the numbers stay identical (numbers-parity). Login, screen and year switches, overviews and saving scores all felt slow                               | user |
| 27  | (M3 27, M2 27, M1 41, 2026-12-19) The demo shows **pre-rendered** Typst output: the 10 opdrachten (editor preview, Opdrachten screen, Opdrachten genereren PDF), the rubric (preview and PDF) and **one sample rapport** for every toets. Rendered locally with maatwerk-cli by an npm script and committed; they do not follow edits                                                                   | user |
| 28  | (M3 28, 2026-12-21, M2 close-out) Phase 3 decisions are cited with their milestone in code and docs (`M2 decision 33`), because the numbers restart in every `PLAN.md`; phase 1-2 numbers stand alone (`.claude/rules/docs.md`)                                                                                                                                                                         | user |
| 29  | (M3 29, 2026-12-21, M2 close-out) The reviewer subagent may confirm a finding with a targeted run from PowerShell (one test, one Vitest file, a scratch test it deletes); it does not rerun the gate and never edits                                                                                                                                                                                    | user |
| 30  | (M3 30, 75, 2026-12-21) **Release without its own PR:** the version bump is the last sub-task of the last step, and the tag run takes the packages of the green `main` run of the same commit when no signing secrets are set; with them it builds. The `main` run after a merge is not skipped (it keeps the caches warm). The build label comes from the Cargo version                                | user |
| 31  | (M3 76, 116, 2026-12-21, 2026-12-24) **The demo stays wiskunde-only,** and only the demo starts with the filter Havo on; the app itself starts at "Alle"                                                                                                                                                                                                                                                | user |
| 32  | (2026-12-24, M3 close-out) **The first step of M5, M5.1, is maintenance:** cross-spawn, the draft release that waits for the policy job, the badge cut off in Scores invoeren, the flaky watcher test on macOS. No release of its own: it ships with M5                                                                                                                                                 | user |
| 33  | (2026-12-24, M3 close-out) **The logo stays off the rapport and the watermark off opdrachten;** the idea is dropped, not postponed (M3 decision 120)                                                                                                                                                                                                                                                    | user |
| 34  | (2026-12-24, M3 close-out) **With the PR of the previous step still open,** the user chooses each time: wait for the merge, or continue from its branch (`/next-step`)                                                                                                                                                                                                                                  | user |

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

| Step | Title       | Size | Status  |
| ---- | ----------- | ---- | ------- |
| M5.1 | Maintenance | S    | planned |
| M5.2 | to plan     | -    | to plan |

## 4. Steps

M5 is planned in its own chat in Claude desktop, from the scope in `ROADMAP.md` ("M5 Eindtermen and
Doorlopende leerlijn"). That chat fills the step sections from M5.2 on (goal, decisions, sub-tasks,
stops, size), the status table and the version. Its input, with the open questions:
`docs/notes/M5-planning-input.md`. M5.1 runs beside it, on the same branch.

### M5.1 Maintenance

Goal: four small items from the intake (M5 decision 32), each its own commit. Size S. Branch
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

Stop: none planned. For the user's look at the PR: Scores invoeren in a narrow window, before and
after.

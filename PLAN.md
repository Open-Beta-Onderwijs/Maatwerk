<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Plan: milestone M1 (1.1), README and demo

The plan of the current milestone. Planning happens in Claude desktop; Claude Code starts a step
with `/next-step`. Archived to `docs/archive/M1/` at the close-out
(`docs/process/milestone-closeout.md`). Milestones and intake: `ROADMAP.md`.

## 1. Decisions

Decisions that hold in phase 3, numbered from 1; the number in brackets is the phase 2 number
(`docs/archive/phase-2/PLAN-2.md`). Phase 1-2 decisions still in force are cited where they
apply (`.claude/rules/`, `docs/reference/`); the full lists are in the archive. Not carried over
(one-off actions of step 56): 244 (archive phases 1-2), 257 (intake chat after step 56), 262
(friction scan). New decisions: next number, date, "user" or "Claude (tell the user)".

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                              | Who  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1   | (241, 2026-12-18) UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign | user |
| 2   | (242, 2026-12-18) Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                               | user |
| 3   | (243, 2026-12-18) The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                      | user |
| 4   | (245, 2026-12-18) STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                             | user |
| 5   | (246, 2026-12-18) Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                   | user |
| 6   | (247, 2026-12-18) `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                           | user |
| 7   | (248, 2026-12-18) Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`. Subagent: `reviewer`                                                                                                                                                                                                                            | user |
| 8   | (249, 2026-12-18) Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                            | user |
| 9   | (250, 2026-12-18) Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                        | user |
| 10  | (251, 2026-12-18) **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                              | user |
| 11  | (252, 2026-12-18) A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                           | user |
| 12  | (253, 2026-12-18) CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                                  | user |
| 13  | (254, 2026-12-18) Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                              | user |
| 14  | (255, 2026-12-18) Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                      | user |
| 15  | (256, 2026-12-18) Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                        | user |
| 16  | (258, 2026-12-18) `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                            | user |
| 17  | (259, 2026-12-18) The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                       | user |
| 18  | (260, 2026-12-18) The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                              | user |
| 19  | (261, 2026-12-18) A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                        | user |

## 2. Working rules

- Read at the start of a step (`/next-step` does this): `CLAUDE.md`, this file's sections 1-3,
  the step's section, `docs/STATE.md`. Not the archive.
- One branch per step, `step/M1.<k>-slug` from `main`. A commit per sub-task with the tree green
  (build, tests); STATE updated after each sub-task.
- The step's section lists sub-tasks and **Stop** points; at a stop, report and wait.
- Numbers: a change to a grade, average, SD, percentage or rapport number needs `/numbers-diff`
  and the user's OK. Data format: `.claude/rules/data-format.md`.
- Screens: the catalogue before/after of the touched views in the scratchpad for the user; ARIA
  snapshots change only for those views.
- End of step: `/step-finish` (full gate, reviewer subagent, triage, STATE to the archive, PR).
  The user merges on GitHub. No release per step: `1.1.0` when M1 ends.
- Out of context or usage: `/pause`; continue in a fresh session with `/resume`.

## 3. Status

| Step | Title                            | Size | Status                |
| ---- | -------------------------------- | ---- | --------------------- |
| M1.1 | README and demo: questions first | ?    | to plan (intake chat) |

## 4. Steps

### M1.1 README and demo: questions first

Stub, filled in by the planning chat in Claude desktop. From decision 135 of phase 2 (X-14): a
Dutch README on GitHub (what Maatwerk is and why it exists; the first paragraph makes clear why
it beats Excel and why the Observatie / Opdrachten flow is such a win; screenshots of the mock
app) and a mock version of the app on GitHub Pages from a subfolder of this repo, so new users
can explore with mock data. Its own step or steps; questions to the user first (content, what
Claude needs from the user).

Opening questions (to be settled in planning): audience and tone of the README; which
screenshots and from which fixture; the Pages subfolder and how the mock build is published
(CI job or by hand); what the demo must not show (AI features, file paths); licence and
attribution lines.

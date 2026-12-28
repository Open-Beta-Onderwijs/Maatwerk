<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# How work runs (phase 3)

## Files

| File            | Holds                                                                             | Lives                      |
| --------------- | --------------------------------------------------------------------------------- | -------------------------- |
| `ROADMAP.md`    | milestones (a minor version with a theme), the intake list, the parked notes      | for good                   |
| `PLAN.md`       | decisions, working rules, status table and step sections of the current milestone | archived at close-out      |
| `docs/STATE.md` | the current step: done, in progress, next action, open questions, gotchas         | sections archived per step |
| `docs/reviews/` | the reviewer's report per step                                                    | archived at close-out      |
| `docs/notes/`   | step notes: numbers tables, checklists, inventories                               | archived at close-out      |
| `docs/archive/` | phases 1-2 and finished milestones                                                | history, not edited        |

## A step, from plan to merge

1. **Plan** in Claude desktop: the step section in `PLAN.md` (goal, sub-tasks, stops, size). A
   design round first becomes a step section with `/design-round`. The planning also goes through the
   "Parked notes" of `ROADMAP.md`: a note whose code the milestone changes anyway comes along.
2. **`/next-step`** in Claude Code: reads `PLAN.md` and STATE, checks `git status`, runs the
   baseline gate, creates `step/M<n>.<k>-slug`, asks the step's opening questions.
3. **Work**: a commit per sub-task with the tree green; STATE updated after each sub-task.
   Numbers changes: `/numbers-diff` and the user's OK. Screens: the catalogue before/after in
   the scratchpad for the user's look.
4. **Break**: `/pause` (WIP commit, STATE "Next action"), `/clear`, `/resume`.
5. **`/step-finish`**: full gate, the `reviewer` subagent (fresh context) writes
   `docs/reviews/<step>.md`, blockers and majors fixed, the STATE section moves to
   `docs/archive/M<n>/state/`, PR opened. CI is the required check.
6. **Merge**: the user merges the PR on GitHub (merge commit). The next `/next-step` first
   tags that merge commit `step-M<n>.<k>` and pushes the tag, if it is missing (the last step of
   a milestone: `/milestone-closeout`). With the PR still open, the user may choose to continue
   from its branch.
7. **Release** at the end of the milestone: `1.<n>.0` (`docs/release.md`); fixes `1.<n>.y`.
8. **Close-out**: `/milestone-closeout` (`milestone-closeout.md`).

Each July the catalogues are renewed (vakcodes, examenprogramma's, onderwerpen): `yearly-update.md`.

## Skills and agent

| Command               | Does                                                                              |
| --------------------- | --------------------------------------------------------------------------------- |
| `/next-step`          | start the next step of `PLAN.md`                                                  |
| `/pause`, `/resume`   | stop cleanly with a STATE that is enough to continue; continue in a fresh session |
| `/step-finish`        | gate, review, triage, PR                                                          |
| `/numbers-diff`       | before/after table of grade and rapport numbers on the fixtures                   |
| `/design-round`       | turn a design round into a step section                                           |
| `/milestone-closeout` | the close-out procedure, with stops                                               |
| `/remote-session`     | orchestrator with subagents, from a distance (`remote-session.md`)                |
| `reviewer` (agent)    | fresh-context review of a step, writes the review file, fixes nothing             |

Rules per part of the tree: `.claude/rules/`. Hooks (`.claude/settings.json`) run Prettier,
block cargo in Git Bash and `2>&1` on native programs in PowerShell, and check commits.

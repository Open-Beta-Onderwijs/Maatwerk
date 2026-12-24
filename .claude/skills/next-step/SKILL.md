---
name: next-step
description: Start the next step of the current milestone in Maatwerk. Use when the user types /next-step or asks to start the next planned step from PLAN.md. Reads PLAN.md and docs/STATE.md, tags a merged previous step, runs the baseline gate, creates or checks out the step branch and asks the step's opening questions.
argument-hint: '[step id, e.g. M1.2]'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Start the next step

The flow is in `docs/process/README.md`; the rules in `PLAN.md` section 2.

1. Read `CLAUDE.md`, `PLAN.md` sections 1-3 and `docs/STATE.md`. Pick the step: `$ARGUMENTS` if
   given, else the first step in the `PLAN.md` status table that is not done. Read only that
   step's section in `PLAN.md` section 4. Not the archive.
2. `git status` (must be clean; else stop and ask), `git fetch origin --tags`.
3. The previous step: if its PR is merged and the tag `step-M<n>.<k>` is missing, tag the merge
   commit on `origin/main` (`git tag -a step-M<n>.<k> -m "…" <merge-sha>`) and push that tag.
   The first step of a milestone: do the same for the close-out PR of the previous one, with the
   tag `closeout-M<n>`.
   If the previous PR is still open, say so and ask: wait for the merge, or continue from its
   branch? Never decide this yourself.
4. Branch: `git switch main && git pull --ff-only`, then `git switch -c step/M<n>.<k>-<slug>`
   (or switch to it if it exists and matches STATE). When the user chose to continue from an open
   PR: branch from that PR's branch and write that in STATE. After its merge, tag the merge commit
   and merge `origin/main` into the new branch (no rebase).
5. Baseline gate on the fresh branch, as in `CLAUDE.md` "Commands" (cargo from PowerShell):
   fmt, clippy, cargo test, lint, typecheck, `npm test`. Report anything red before starting.
6. STATE: write the step's section (title, branch, plan reference, empty done list, **Next
   action**), keep the header and open questions short.
7. If the step section has opening questions or a **Stop** before the first sub-task: ask them
   now (one message, numbered) and wait. Else start at the first sub-task.

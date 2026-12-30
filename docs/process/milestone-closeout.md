<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Milestone close-out

Run after every milestone (decision 246), by the `/milestone-closeout` skill, which stops for the
user where this file says **Stop**. Step 56 was the first run, adapted for the change from phase
2 to phase 3. `<n>` is the milestone number (`M1` = 1.1).

## 1. Precondition

- The milestone's release is tagged (`v1.<n>.0`) and published; `main` is green on CI. The tag is on
  the merge commit of the milestone's last step, which holds the version bump and the release notes:
  there is no separate release PR (`docs/release.md`, M3 decision 30).
- The last step's merge commit also has its tag `step-M<n>.<k>`: no `/next-step` follows to set it,
  so set and push it here. Check that the previous `closeout-M<n-1>` exists too.
- No open step: `docs/STATE.md` says "Current step: none". Otherwise **stop**.

## 2. Archive

Branch `chore/M<n>-closeout` from `main`. Into `docs/archive/M<n>/`, with `git mv` only, in one
commit without edits (`docs(M<n>): archive`), so `git log --follow` keeps working:

- `PLAN.md` (its decisions, rules and step sections);
- `docs/archive/M<n>/state/` already holds the steps' STATE sections (moved there by
  `/step-finish`, decision 245);
- `docs/reviews/*` of the milestone, to `M<n>/reviews/`;
- `docs/notes/*` (step notes, numbers tables, checklists) and any step prompts, to `M<n>/notes/`.

Then fix links (`npm run links`) in a separate commit and add a row to `docs/archive/README.md`.

Until section 6 the branch has no `PLAN.md`: do not merge it before that.

## 3. Backlog

- Move done items out of the `ROADMAP.md` intake (they are in the archived `PLAN.md` and the
  release notes).
- Keep the open ones with their ids; add the minors the reviews deferred.
- **Stop:** go through the intake with the user (keep, drop, next milestone, later).

## 4. Lessons

- Read the milestone's STATE sections ("Gotchas") and the reviews; optionally run
  `node tools/friction-scan.mjs` (from the root; it reads this repository's Claude Code
  transcripts) and compare with `docs/archive/phase-2/friction-scan.md`. Quote no student data.
- Propose changes to `CLAUDE.md`, `.claude/rules/`, the skills, the reviewer agent and the hooks.
  Check that every skill still matches how work is done (a skill that was worked around is a
  sign). **Stop:** the user picks; then make the approved changes.

## 5. Size check

- `CLAUDE.md` under 150 lines; each rule file one concern.
- `docs/STATE.md` under ~200 lines (header, current step, open questions).
- `npm run links` passes; `npm run lint` passes (Prettier on the docs).

## 6. Next milestone

- A fresh `PLAN.md` for `M<n+1>`, same shape: decisions that still hold (renumbered from 1,
  old number in brackets), working rules, status table, step sections (stubs until the planning
  chat in Claude desktop fills them). When the next milestone was planned before the close-out
  (its decisions and step section in the archived `PLAN.md`, as for M2), move them over, with
  the changes made since; a step already started stays "in progress".
- **A `FUTURE_PLAN.md` in the root** holds milestones planned ahead, a part each (M7, M8 and M9, 2026-12-29 and 30). When one of them is the next: follow the section
  "when this moves into PLAN.md" of its part, put its decisions and steps in the fresh `PLAN.md`, and take the part out of the file, with its mentions in
  `ROADMAP.md`, `docs/STATE.md` and here. With the last part the file goes. Check a part that stays against what was built.
- Go through the "Parked notes" of `ROADMAP.md` for every step that is written out here: take the ones whose code the
  step changes anyway into its sub-tasks, leave the rest parked.
- `ROADMAP.md` milestone table: `M<n>` done with its version and date; `M<n+1>` current.

## 7. GitHub

- Merged `step/*` branches are gone (GitHub deletes head branches after a merge); delete
  leftovers after asking.
- Open PRs: closed or carried over into the new `PLAN.md`.

## 8. Finish

- Full gate, `npm run links`. PR `chore/M<n>-closeout` -> `main`; the user merges. The tag
  `closeout-M<n>` goes on the merge commit; the first `/next-step` of the next milestone sets it.
- Report: what moved, the lessons applied, the size check, anything the user must do.

---
name: numbers-diff
description: Before/after table of grade numbers (grades, averages, SD, percentages, rapport numbers) on the synthetic fixtures between main and the step branch. Use when a Maatwerk step changes or might change any number a teacher sees, before asking the user to approve the change.
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Numbers diff

Numbers come only from `maatwerk-grades` (`.claude/rules/grades.md`); a change needs the user's
OK (`PLAN.md` section 2). Work in the scratchpad; nothing here is committed except the note.

1. Fixtures: `node tools/fixtures/generate.mjs tiny <scratch>/tiny` and the same for `school`.
   The CLI opens only encrypted folders: seal each with a debug CLI,
   `maatwerk-cli encrypt <plain> <sealed> --test-key` (a release build refuses the test key;
   `tools/numbers-golden.mjs` does the same).
2. Two debug CLIs (PowerShell): `git worktree add <scratch>/main origin/main`, then
   `cargo build -p maatwerk-cli` there and in the repo. Remove the worktree at the end.
   Check that the "before" is a real one: its commit does not hold the change yet (a step that
   started from an open PR, or a change already merged, needs an older commit than `origin/main`).
   Repair a fixture before the comparison, never between the two sides, and use the same sealed
   fixtures for both. Large differences: look at the test data first.
3. For each sealed fixture, school year and vak in it, run both:
   `maatwerk-cli numbers <sealed> --year <year> --vak <vak>`, save the JSON per side.
4. Compare: a table per screen and group with the rows that differ (student or exam, field,
   before, after, difference). Same for the numbers golden:
   `node tools/numbers-golden.mjs` on the branch (PowerShell: it runs cargo), then `git diff --stat` and the changed values
   in `crates/maatwerk-core/tests/fixtures/numbers/`. Rapport numbers: the Typst goldens that
   fail (`cargo test -p maatwerk-core --test typst_rapport`) and their text diff.
5. Write it to `docs/notes/<step>-numbers.md` (SPDX comment, what changed and why, the tables,
   the commands). Synthetic data only.
6. Stop: show the summary, link the note, and ask the user to approve before re-blessing any
   golden (`docs/testing.md` "Goldens").

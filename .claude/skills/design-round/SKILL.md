---
name: design-round
description: Turn a Maatwerk design round (boards or mocks from Claude Design, the user's choices) into a step section in PLAN.md. Use when the user brings new design boards or mock files and wants them planned as a step; lists boards, choices and conflicts and stops for open choices.
argument-hint: '[folder or files of the design round]'
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Design round to step

The design spec is `docs/design/README.md` (it wins over the mocks). The format to follow is
`docs/archive/phase-2/step-53b-prompt.md`.

1. List what came in (`$ARGUMENTS`, else ask): boards, mock files, screenshots, with the
   catalogue numbers they refer to. Read only the boards you need; mocks are large.
2. List the user's choices from the round, and every **conflict**: with the design spec, with
   the grade rules (`docs/reference/grade-rules.md`: no new numbers in the UI), with the data
   format, with rights, with what the code does now (name the file).
3. Map each change to views (`ui/e2e/views.ts` names): these are the views whose ARIA snapshots
   may change and whose catalogue before/after the user will see.
4. Write the step section in `PLAN.md` section 4 in the 53b format: goal, decisions, sub-tasks
   with files, stops, the views touched, size. Add the row to the status table.
5. Stop: list the open choices (numbered, each with options) and wait for the user.

---
name: milestone-closeout
description: Close a finished Maatwerk milestone - archive, backlog, lessons, size check, next milestone, GitHub. Only when the user types /milestone-closeout after the milestone's release.
disable-model-invocation: true
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Milestone close-out

Follow `docs/process/milestone-closeout.md` section by section, in order. Each **Stop** in it
is a real stop: report and wait for the user before the next section. Commit per section on a
branch `chore/M<n>-closeout`, and finish with a PR like any step (`/step-finish` rules for the
gate; the review is the user's reading of the PR).

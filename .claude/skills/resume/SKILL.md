---
name: resume
description: Continue a Maatwerk step in a fresh session after /pause, /clear or a usage stop. Use when the user types /resume or asks to pick up where the last session stopped. Reads CLAUDE.md, the STATE current step and only that step's PLAN.md section, checks the branch and last commit, then continues at Next action.
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Resume

1. Read `CLAUDE.md` and `docs/STATE.md` (header, current step, open questions). From `PLAN.md`
   read section 2 (working rules) and only the current step's section. Not the archive.
2. Check: `git status`, the current branch and `git log --oneline -5`. The branch must be the
   one STATE names and the last commit must match its done list. If not, stop and report the
   difference; do not guess.
3. If STATE has open questions waiting for the user, ask them first.
4. Rerun the commands STATE lists for the work in progress, to see where things stand.
5. Continue at **Next action**. Update STATE after each sub-task as usual.

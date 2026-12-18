---
name: pause
description: Stop work cleanly so a fresh session can continue (context limit, usage stop, end of day). Only when the user types /pause. Makes the tree build, commits work in progress, rewrites the STATE current-step section with a concrete next action and prints the resume line.
disable-model-invocation: true
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Pause

1. Start nothing new. Finish or back out the edit in hand so the tree builds (a quick
   `npm run typecheck`, and `cargo check` from PowerShell if Rust changed). Tests may be red if
   that is the honest state: say which.
2. Rewrite the current step's section in `docs/STATE.md` so a session without this context can
   continue (decision 261):
   - **Done**: sub-tasks with their commits.
   - **In progress**: what is half done, which files, what still fails.
   - **Next action**: one concrete action (file, function, command), not "continue".
   - **Open questions** for the user, and answers already given.
   - **Gotchas** found this session (commands that failed and why, traps in the code).
   - **Commands**: the exact commands to rerun (tests, builds) with their working folder.
3. Commit everything on the step branch: `wip(<step>): <what>`, STATE included. Do not push
   unless the user asks.
4. Print the resume line for the user: `/clear`, then `/resume`.

---
name: remote-session
description: Run Maatwerk work as an orchestrator that hands each phase to a subagent and relays short reports to the user. Use when the user types /remote-session, or asks to run steps in subagents from a remote-control session.
---

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Remote-control session

Typing this command is the user's request to use subagents for the work of this session.

1. Read `docs/process/remote-session.md` (how to work, the user's defaults) and `docs/STATE.md`.
2. Check `git status`, the branch, the open PRs and, if STATE waits for a merge, whether it happened.
3. Tell the user in a few lines where things stand and what comes next. Ask what STATE has open for
   them. If the next action is theirs (a merge, a check on data, a release), stop there.
4. Otherwise brief a subagent for the next phase, as that file describes. Do not do the step's work
   in this session. The brief asks for the task list and an update after each sub-task ("Progress" there).
5. Relay the task list and each update as they come, starting with the current time ("Jan 1, 19h58: **e is done.**") and after
   checking the duration against the commit times, and each report after checking it. Each time a PR is opened, ask whether to wait for the user's
   OK or to continue straight away.
6. Before `/clear`: no subagent running, everything committed and pushed, decisions in STATE.

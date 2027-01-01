<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Remote-control session: one orchestrator, subagents do the work

How M3.2 to M3.7 were run (2026-12-22 to 24). The user follows along from a distance (phone or browser)
and answers short questions. The main session, the **orchestrator**, stays small: it briefs subagents,
checks and relays their reports, and keeps track of what the user decided. Start it with
`/remote-session`. The steps themselves are those of `README.md`; this file only says who does what.

## Defaults (user, 2026-12-24)

- **Stops:** a step runs on through its planned stops to a green PR. The user checks the numbers, the
  catalogue and the exe together, before merging. Until then they are recorded as _not approved_.
- **Next step:** each time a PR is opened, ask the user whether to wait for their OK or to continue
  straight away with the next step.
- **Choices:** what is easy to change is built as recommended, in its own commit where practical, marked
  provisional in STATE, and listed for the user to confirm.
- **Always wait for the user:** grade numbers beyond what was agreed, a new grade function, the data
  format, goldens and unplanned ARIA snapshots, anything hard to undo, and the rest of "Stop and ask" in
  `CLAUDE.md`. The work that does not depend on the answer goes on.
- **Progress** (user, 2027-01-01): the user gets a short list of the tasks the subagent will work on, at the level of the plan's
  sub-tasks (a, b, c, …). Each time one is done, a short update: that it is done, the time it took, and an estimate for
  the remaining tasks of that assignment. Every update starts with the current time: "Jan 1, 19h58: **e is done.**"
- **Always the user's:** merging, the `v*` tag, publishing, and the check on a copy of real data.

## The orchestrator

1. **Look before briefing.** Read STATE and the step's `PLAN.md` section; check the branch, the tree, the
   PR and its merge commit on GitHub. Leave the rest of the reading to the subagent.
2. **One writer in the checkout.** Only one subagent at a time edits, builds or switches branches. A second
   one may run beside it if it only reads and keeps its files in the scratchpad (a CI diagnosis, an analysis
   of fixtures).
3. **One folder.** No worktree, unless two writers really must work at once: it has no `.env`, so no release
   build, and the user does not want two folders.
4. **A new subagent per phase** (start up to a stop, a separate change, step-finish), with a complete brief.
   It starts without this conversation.
5. **Pass on answers at once** with SendMessage to the running subagent, and say whether they are the user's
   decision or your reading. A decision for later goes into STATE or `PLAN.md`, not only into the chat.
6. **Check reports before relaying them.** A report is a subagent's word, not the user's approval. Verify what
   the user will rely on: the merge, the CI, a command they are to type, the exe being newer than the last
   source change. Say what was not run; "the full gate passes" needs every check, `knip` included.
7. **Do not guess about running work.** Until the report is in, say that it is running.
8. **Watch CI yourself** (user, 2026-12-31). A subagent that waits for CI blocks the next work. It pushes, opens the PR where that
   is its task, and reports at once. Watch the run in the background; when it fails, brief a subagent with the failing job
   and its log.
9. **Relay progress at once.** Pass on the task list at the start and each update as it comes, in a few lines, without waiting for
   the final report. Start with the time at which you send it, in the form above. Check a reported duration against the
   commit times first (on 2027-01-01 one was reported as 35 minutes and was 15).

### After a step's PR is opened

- Relay the report, then ask: wait for the merge, or continue straight away?
- **Wait:** on "merged", check the merge on GitHub and start the next step from the updated `main`.
- **Straight away:** the next branch starts from the open PR's branch, once its subagent is done with the
  folder. After the merge: tag the merge commit, then merge `origin/main` into the new branch, no rebase.
- The exe of the open PR stays in `target\release` until the user has tried it; tell them before a new build
  replaces it.

## A brief for a subagent

- **Where:** folder, branch, head commit, whether the tree is clean, open PRs, and "no worktree".
- **Read first:** `CLAUDE.md`, STATE, the `PLAN.md` section and decisions, the skill's `SKILL.md`, the rules.
- **What the user decided**, with the date, and what is _not_ approved. Ask to have it recorded.
- **The work** in order, with a commit per sub-task, and the exact point to stop.
- **What waits for the user**, and that the rest goes on meanwhile.
- **Progress:** first the list of tasks, then an update after each one, to "main" with SendMessage; then carry on without
  waiting for an answer. Each update starts with the time at which it is sent ("Jan 1, 19h58: **e is done.**"). Times come from the clock (`date`, commit times), estimates are a range based on the finished
  tasks; without a basis, say so. A few plain lines, no file lists.
- **No waiting for CI:** report right after the push or the PR, with the commit that CI runs on.
- **Limits:** which branch and tag may be pushed; no merge, release, force push or history rewriting;
  synthetic data only; never weaken a test; which exe and `target` folders to leave alone; stop only its own
  processes; do not read `.env`.
- **Practical:** cargo from PowerShell, Rust tests per package with `-j 3`, never `npm test` together with
  `cargo test`; light checks at the same time.
- **The report:** commits, what the user should open (full paths), numbers, choices and questions with a
  recommendation, checks that failed or were not run, whether the tree is clean.

For step-finish also: the `reviewer` subagent is the one agent it may start (at M3.6 also a read-only one for a
test check). If it cannot start agents it returns the reviewer's inputs, and does not review its own work.
It builds the exe from the final code, opens the PR and reports at once; the orchestrator watches CI (step 6 of `/step-finish`).

## Messages to the user

- Lead with what they need to know or do. Then what to open, the numbers in a small table, the questions.
- Number the questions, each with a recommendation, so that "1a, rest fine" is enough.
- Full paths and commands that can be pasted. For the exe: `MAATWERK_DATA_DIR` on a **copy** of the data, and
  `Test-Path` on its `config.json` first. An exe next to a copy can still open the real folder.
- Plain words for a teacher; details stay in the review and the notes.
- Correct an earlier statement openly when it turns out to be wrong.

## Learned in M3

- **An approval covers what was shown.** The three menu snapshots approved in M3.5 had to be asked again in
  M3.6, because something else had changed in them.
- **Compare against a real "before".** Twice care was needed that the old build did not already hold the
  change. Repair fixtures before a comparison, and use the same fixtures on both sides.
- **Look at the test data** when a before/after table shows large changes: `school` had a bug since its first
  version.
- **macOS runners:** GitHub cancels the job when none is free (it has no steps then). Rerun only the failed jobs, at most
  once per half hour, and check first whether the user already did. In M5 it took up to 8 attempts. Before a `v*` tag the
  `main` run on that commit has to be green, or the tag builds everything itself, with the same wait for a runner.
- **`gh`:** if `gh pr` is refused, use the REST API (`gh api repos/<owner>/<repo>/pulls`).
- **PR events** may not reach the session: ask the user for a short "merged".
- **A refused action** (auto mode) is reported to the user, not done another way.

## Learned in M5

- **Phases:** take sub-tasks that belong together as one phase with one brief, up to the next stop.
- **Images:** send them in the chat with SendUserFile; the user cannot open a path from a phone. The subagent saves them in
  the scratchpad and gives full paths; the orchestrator looks at them first.
- **Texts to approve** (README, release notes) go to the user as files too.
- **Order:** the process documents say what comes first. A brief that differs from them is reported, not followed silently:
  the close-out comes after the release.

## Stopping and `/clear`

Safe when no subagent is running, the work is committed and pushed, and STATE names the next action and the
open questions. Then `/clear`, and `/remote-session` or `/resume`. A decision that exists only in the chat is
lost: write it down first.

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Claude Code prompt: step 56, phase 2 close-out and phase 3 set-up

Planned with the user in Claude desktop on 2026-12-18. This file replaces the step 56 section of
`PLAN-2.md` (decisions 134 and 135 still hold where this file does not change them). Put it at
`docs/phase-2/step-56-prompt.md` before starting; it moves to the archive with the rest.

Paste this to start:

> Read CLAUDE.md, PLAN-2.md sections 1-3, docs/STATE.md (top section only) and
> docs/phase-2/step-56-prompt.md, then do step 56 as that file describes. Stop where it says
> and report.

---

## Scope and size

Step 56 is **L, two sessions**: **56a** (sub-tasks 0-6: friction scan, archive, docs, CLAUDE.md,
rules, new planning files) and **56b** (sub-tasks 7-12: tests, CI, skills, agent, hooks, GitHub,
merge). No app release: nothing that ships changes. Because tests and CI change, the gate is the
**full gate** (PLAN.md 2.2) plus a link check over the moved files, not only lint and SPDX.

Branch `step/56-phase-3` from `main` after the `v1.0.0` tag. Commit per sub-task. Tag `step-56a`
at the end of 56a. Step 56 ends with the first PR under the new flow, the merge and the tag
`phase-3`.

## Decisions (user, 2026-12-18)

Add these to `PLAN-2.md` section 1 (241-262) in sub-task 0, so they get archived with the rest;
the ones that hold in phase 3 also go into the new `PLAN.md` (sub-task 6).

| #   | Decision                                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 241 | UI regressions: **ARIA snapshots** per view (`toMatchAriaSnapshot`, YAML files committed next to the spec) replace the pixel baselines. The committed `ui/e2e/visual-baselines/` (3 platforms), the `visual-ci-*` projects and the local `visual` project go. Changes to screens are expected now; an ARIA diff in a view the step didn't touch is the warning sign |
| 242 | Visual review is human: the catalogue (step 53b) shoots **before/after of the views a step touches** into an ignored scratch folder for the user's design check. Nothing is committed                                                                                                                                                                               |
| 243 | The Electron-era goldens become **Maatwerk's own regression tests**: kept, re-blessed with a reason when a step changes output on purpose. `parity.md`, `quirks.md`, `naming-map.md` and port-only docs are archived; the reviewer checklist drops "parity with the reference"                                                                                      |
| 244 | Phase 1-2 documents are archived with `git mv` into `docs/archive/phase-1/` and `docs/archive/phase-2/`. Tags `step-NN` and `v1.0.0` stay the fixed points                                                                                                                                                                                                          |
| 245 | STATE stays small: when a step merges, its STATE section moves to the archive of the current milestone. STATE holds a short header, the current step and open questions                                                                                                                                                                                             |
| 246 | Milestone cleanup is repeatable: procedure in `docs/process/milestone-closeout.md`, run by the `/milestone-closeout` skill. Milestones are listed in `ROADMAP.md`                                                                                                                                                                                                   |
| 247 | `CLAUDE.md` is a short index (target under 150 lines). Instructions that apply to part of the tree go to `.claude/rules/*.md` with `paths:` frontmatter. `.claude/` (skills, agents, rules, hooks, `settings.json`) is committed; `settings.local.json` and `CLAUDE.local.md` are ignored                                                                           |
| 248 | Skills: `/next-step`, `/pause`, `/resume`, `/step-finish`, `/numbers-diff`, `/design-round`, `/milestone-closeout`. Subagent: `reviewer`                                                                                                                                                                                                                            |
| 249 | Hooks enforce what used to be memory notes: Prettier after edits, no `cargo` from Git Bash, SPDX header check on new files, bindings reminder after Rust command changes, plus what the friction scan (sub-task 1) finds                                                                                                                                            |
| 250 | Phase 3 works in **milestones**. A milestone is a **minor version with a theme** (1.1, 1.2, …). Steps are numbered per milestone: `M1.1`, `M1.2`, … Branch `step/M1.1-slug`, tag `step-M1.1`                                                                                                                                                                        |
| 251 | **Release per milestone**: steps merge to `main` without a release; `1.x.0` when a milestone ends, `1.x.y` for fixes. The "release per step" rule ends                                                                                                                                                                                                              |
| 252 | A finished step reaches `main` through a **PR**; CI is a required check; the user merges on GitHub with a merge commit. The review file stays in the repo                                                                                                                                                                                                           |
| 253 | CI: pushes to `step/**` run policy + Windows only; the full three-OS matrix and packaging run on PRs, `main` and tags. Docs-only changes skip the build jobs. A `v*` tag creates a **draft** GitHub release with the artefacts; the user publishes                                                                                                                  |
| 254 | Merged `step/*` branches on GitHub are deleted; GitHub deletes head branches after a merge from now on                                                                                                                                                                                                                                                              |
| 255 | Planning happens in Claude desktop (step sections in `PLAN.md`); in Claude Code the user types `/next-step`. No pasted prompts                                                                                                                                                                                                                                      |
| 256 | Phase 3 files: `ROADMAP.md` (milestones, intake; lives on), `PLAN.md` (decisions, rules and steps of the current milestone; archived at close-out), `docs/STATE.md` (current step). Supersedes "`PLAN-3.md`" in decision 134                                                                                                                                        |
| 257 | The phase 3 intake happens in a separate Claude desktop chat after step 56. Step 56 sets up the structure, moves the open backlog in and makes M1 "README and demo" (decision 135, X-14) the first milestone draft                                                                                                                                                  |
| 258 | `_reference/` is retired: no rule, doc or tool depends on it any more. The user deletes the local folder after the merge                                                                                                                                                                                                                                            |
| 259 | The fresh-context reviewer runs at the end of **every** step (`/step-finish`)                                                                                                                                                                                                                                                                                       |
| 260 | The 5-hour session clock rules go (15-minute start budget, STATE every ~45 minutes). Kept: a commit per sub-task with the tree green. `/pause` handles usage limits and context resets                                                                                                                                                                              |
| 261 | A long step may continue in a fresh session: `/pause`, `/clear`, `/resume`. The STATE written by `/pause` must be enough to continue without the old context                                                                                                                                                                                                        |
| 262 | Past Claude Code transcripts are scanned once (sub-task 1) for recurring failed tool calls; the lessons go into hooks, rules or CLAUDE.md, whichever enforces them best                                                                                                                                                                                             |

## Session 56a

### 0. Start

- Check: `v1.0.0` tag exists, `main` green, step 55 done. If not, stop and ask.
- `git status`, branch `step/56-phase-3`, baseline: the full gate.
- Commit this file and decisions 241-262 into `PLAN-2.md` (`docs(step-56): plan`).

### 1. Friction scan of past sessions (decision 262)

Read-only, outside the repo. The transcripts are JSONL files in
`%USERPROFILE%\.claude\projects\` (the folders whose name contains `maatwerk`).

- Write a small Node script in a scratch folder outside the repo (not committed). It walks the
  files and tallies **failed tool calls**: `tool_result` entries with `is_error: true`, grouped by
  tool name and by a normalised error message (strip paths and numbers). For `Edit`, also collect
  "string not found" / "not unique" cases and look at what the `old_string` contained (backslashes,
  `$`, backticks, CRLF, non-ASCII, tabs). For `Bash`/`PowerShell`: exit codes with the first error
  line (encoding, quoting, `link.exe`, path issues).
- Also count user corrections that repeat ("again", "I told you", "you forgot") as a hint, without
  quoting them.
- Report (top 15 patterns, counts, one short example each, proposed fix: hook, rule, CLAUDE.md
  line or skill) in `docs/archive/phase-2/friction-scan.md`. No student names or data in it:
  if a transcript shows real data, leave the example out.
- **Stop and show the user the top patterns and proposed fixes** before continuing; the approved
  fixes feed sub-tasks 4 and 10.

### 2. Inventory and archive (decisions 243, 244, 258)

First make a table for the user (in the PR description later, and in STATE now): every file under
`docs/`, the root `.md` files and `tools/` with **stays live / moves to archive / deleted**, with
a reason. Starting proposal:

| Stays live (maybe new place)                                                                                                                                                                       | Archive (`git mv`)                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADRs (`docs/adr/`), `docs/reference/` except port-only files, `docs/architecture.md`, `docs/assignment-format.md`, `docs/ai-context/`, `docs/assignment-examples/`, `docs/schemas/`, `docs/specs/` | `PLAN.md` → `phase-1/`; `PLAN-2.md`, `ROADMAP.md`, full `STATE.md` → `phase-2/`                                                                                                                             |
| The design spec and boards the app still follows: move to `docs/design/` (README, spec, mocks, assets)                                                                                             | `docs/phase-2/` (step notes, numbers tables, step prompts, inventory), `docs/phase-2/design/step-*`                                                                                                         |
| `docs/release.md` (updated in 9), `docs/manual-test.md`, `docs/testing.md` (rewritten in 7), `docs/dev-setup.md`, `docs/code-signing-policy.md`, `docs/release-notes/`                             | `docs/reviews/` → `phase-2/reviews/` (phase 1 ones to `phase-1/reviews/` if the split is clear from the step numbers)                                                                                       |
| The open part of `docs/backlog.md` (goes into `ROADMAP.md` intake in 6)                                                                                                                            | `docs/parity.md`, `docs/reference/quirks.md`, `docs/reference/naming-map.md`, `docs/cutover-runbook.md`, `docs/architecture-review.md`, `docs/perf.md` (unless still used), the closed part of `backlog.md` |
| `THIRD_PARTY_*`, `LICENSE`, `README.md`                                                                                                                                                            | Tools that only served the port (`tools/numbers-parity.mjs`, anything reading `_reference/`): **delete** if nothing calls them; list first                                                                  |

Then `git mv` in one commit (`docs(step-56): archive phases 1-2`), no edits in that commit, so
`git log --follow` keeps working. Add `docs/archive/README.md`: what is where, and which tag
belongs to which phase.

### 3. Links and paths

- `git grep` for every old path; fix links in live docs, `.prettierignore`, `knip.jsonc`,
  `tools/`, `ui/`, the CI workflow, code comments that point into docs.
- Archived files keep their old internal links (history); add one line at the top of
  `docs/archive/README.md` saying so.
- Link check over all live `.md` files (a small script or `lychee --offline` if available;
  relative links and anchors must resolve). Commit.

### 4. CLAUDE.md and rules (decisions 247, 249, 258)

Rewrite `CLAUDE.md` as an index, target under 150 lines. The test for every line: would Claude
make a mistake without it? Content:

- What Maatwerk is (two lines), how work runs (`/next-step`, `ROADMAP.md`, `PLAN.md`, STATE,
  milestones), where things are (layout map).
- Commands (as now, PowerShell note kept).
- Hard rules that hold everywhere, short: no real student data; grade numbers only from
  `maatwerk-grades` (one line, details in the rule file); stop and ask list; conventional commits;
  English code and docs, Dutch UI with decimal comma; SPDX; licences (one line, details in rule).
- **Windows and tooling gotchas**: the lessons of phases 1-2 (PowerShell UTF-8 and BOM,
  `Get-Content`/`Set-Content` re-encoding, Python CRLF, backslash escapes, commit messages from
  Git Bash heredoc, Prettier on docs, `bindings.ts`) plus the approved findings of sub-task 1.
  Each one line; where a hook now enforces it, say so in a few words instead of explaining.
- Glossary: keep it (it is used in every step), compact.
- Out: phase-2 specifics, `_reference/`, JS→TS rule, parity, the session clock rules
  (decision 260), anything a linter or CI already enforces.

`.claude/rules/` with `paths:` frontmatter (one concern per file; check the current Claude Code
docs for the exact frontmatter before writing):

| File                | `paths`                                                                       | Content                                                                                         |
| ------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `grades.md`         | `crates/maatwerk-grades/**`, `crates/maatwerk-core/**`, `ui/src/**`           | The full grade-numbers rule (today's CLAUDE.md text, decision 224 on punten)                    |
| `ui.md`             | `ui/**`                                                                       | Layering, tokens, light/dark, Dutch texts, decimal comma, CSP, no inline styles, ARIA snapshots |
| `tauri-commands.md` | `src-tauri/**`                                                                | Thin handlers, no logic, `spawn_blocking`, path checks, bindings regeneration                   |
| `core.md`           | `crates/maatwerk-core/**`, `crates/maatwerk-cli/**`                           | No `tauri`, paths helper, data safety (CAS, partial writes), data-format change checklist       |
| `data-format.md`    | storage/format code and fixtures (find the paths)                             | Additive field or migration, fixture test, minimum-version guard, manual check on a copy        |
| `deps-licences.md`  | `Cargo.toml`, `**/Cargo.toml`, `package.json`, `ui/package.json`, `deny.toml` | Licence allowlist, `THIRD_PARTY_LICENSES.md`, notices                                           |
| `docs.md`           | `docs/**`, `*.md`                                                             | English, Prettier, SPDX comment, where STATE/PLAN/ROADMAP content goes                          |
| `tests.md`          | `**/tests/**`, `ui/e2e/**`, `tools/fixtures/**`                               | Failing test first for bugs, synthetic fixtures only, re-bless goldens with a reason            |

Update `.gitignore`: ignore `.claude/settings.local.json`, `CLAUDE.local.md`; do **not** ignore
the rest of `.claude/`. Commit (`docs(step-56): CLAUDE.md as index, path-scoped rules`).

### 5. Milestone procedure (decision 246)

`docs/process/milestone-closeout.md`, written so it can be repeated after every milestone (this
step is its first run, adapted for the phase change). Steps:

1. Precondition: the milestone's release is tagged (`v1.x.0`), `main` green.
2. Archive into `docs/archive/M<n>/`: `PLAN.md`, the milestone's STATE sections (already there by
   decision 245), reviews, step notes and prompts.
3. Backlog: move done items out of `ROADMAP.md`, keep open ones, re-triage with the user.
4. Lessons: read the milestone's STATE gotchas and reviews (and optionally re-run the friction
   scan script, kept in `tools/friction-scan.mjs` if the user wants it in the repo); propose updates
   to `CLAUDE.md`, rules, skills and hooks. Check every skill still matches how work is done.
5. Size check: `CLAUDE.md` under 150 lines, STATE under ~200 lines, live docs links pass.
6. Fresh `PLAN.md` for the next milestone (same shape), ROADMAP milestone table updated.
7. GitHub: merged branches gone, open PRs closed or carried over.
8. Branch `chore/M<n>-closeout`, PR, merge, tag `closeout-M<n>`. Report.

Also `docs/process/README.md` (one screen): how a step runs from planning to PR, which skill does
what, where files go.

### 6. New planning files (decisions 250, 255-257)

- `ROADMAP.md` (new): context in five lines; the milestone table (`M1` 1.1 "README and demo"
  draft, more after the intake chat); the intake list = the open backlog items with their ids
  kept; the area list if still useful; the decision log pointer.
- `PLAN.md` (new, for M1): decisions that hold in phase 3 (241-262 renumbered from 1, with the
  old number in brackets), working rules (short: branch, commit per sub-task, gate, `/step-finish`,
  PR, `/pause`), status table, steps (only `M1.1` "README and demo: questions first", per
  decision 135, as a stub that the planning chat fills in). Section "Prompts" is gone: the user
  types `/next-step`.
- `docs/STATE.md` (new): one-screen summary of phases 1-2 (what was built, 1.0, where the archive
  is, the tags), then "Current step: none, waiting for the M1 plan", open questions.
- Tag `step-56a`, update STATE, **stop and report** (end of 56a): show the inventory table, the
  CLAUDE.md diff stats (old 92 lines, new N + rules), and the new files.

## Session 56b

### 7. Tests (decisions 241-243)

- ARIA snapshots: one test per view in `e2e/views.ts` (mock build, light look, Chromium), stored
  as `.aria.yml` files next to the spec. Snapshot the view's main region; mask or regex dynamic
  text (dates, versions, counts that depend on the clock). Run in the normal e2e project, so
  WebKit runs them too where the tree is the same; if WebKit differs only in engine details, run
  them on Chromium only and say why.
- Remove `visual.spec.ts`, the `visual`, `visual-ci-chromium`, `visual-ci-webkit` projects, the
  `test:visual*` scripts and `ui/e2e/visual-baselines/` (22 MB). The images stay in history.
- Catalogue before/after: `npm run catalogue -w ui -- --views <ids> --out <dir>` (add the
  options if missing) writes the touched views; a tiny script puts `before/` and `after/` side by
  side in one HTML page in the scratch folder for the user. Ignored by git.
- Goldens: docs only. In `docs/testing.md` they are Maatwerk's regression tests; the `reference`
  field in the golden files stays as history (no rewrite of the files).
- Rewrite `docs/testing.md` around what runs now: Vitest, node tests, Rust tests, goldens, e2e,
  ARIA snapshots, catalogue review, fixtures. Port-era sections (harness assumptions, coverage
  matrix) go to the archive file.
- Full gate. Commit.

### 8. CI (decisions 253, 254)

- `on.push` for `step/**`: policy + windows only (lint, typecheck, unit, e2e Chromium, cargo,
  no packaging). PRs, `main` and `v*` tags: the full matrix as today, minus the visual steps.
- `paths-ignore` for docs-only pushes (`docs/**`, `**/*.md` except files CI checks, such as
  `THIRD_PARTY_LICENSES.md`); careful: the required check must still report on docs-only PRs (use
  a small always-running job that the others depend on, or `paths` filters in a job, so branch
  protection does not wait for a skipped workflow).
- Draft release: a job on `v*` tags, after the three build jobs, downloads their artefacts and
  creates a **draft** release (`gh release create --draft`, notes from `docs/release-notes/`),
  with `contents: write` only for that job. Publishing stays manual.
- Remove the old visual-baseline steps and artefact uploads.
- Push and check the runs on the step branch.

### 9. Release doc

Update `docs/release.md` for release-per-milestone (decision 251), the draft release and the
PR flow. Release notes per milestone in `docs/release-notes/1.x.0.md`.

### 10. Skills, agent, hooks (decisions 248, 249, 259-261)

Check the current Claude Code docs for skill, agent, hook and settings syntax first (they change;
don't rely on memory). All under `.claude/`, committed. Each skill: `SKILL.md` with a precise
`description` (when to use it), short body, pointing to docs instead of copying them. Skills the
user starts by hand (`/pause`, `/step-finish`, `/milestone-closeout`) should not trigger
automatically (`disable-model-invocation` or the current equivalent).

| Skill                 | Does                                                                                                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/next-step`          | Reads `PLAN.md` (rules, status, the next step's section) and STATE; `git status`; baseline gate; creates or checks out the step branch; asks the step's opening questions if it has any; starts at STATE "Next action"                                                 |
| `/pause`              | Stop starting new work; make the tree build; WIP commit; rewrite the STATE "current step" section: done, in progress, **next action** (concrete), open questions, gotchas found this session, exact commands; print the one-line resume prompt                         |
| `/resume`             | For a fresh session (after `/clear` or a usage stop): read CLAUDE.md, STATE current step and only the step's `PLAN.md` section; verify branch and last commit match STATE; continue at "Next action"                                                                   |
| `/step-finish`        | Full gate; spawn the `reviewer` subagent; triage (blockers and majors fixed, minors fixed or to the ROADMAP intake); re-run gate; move the step's STATE section to `docs/archive/M<n>/state/`; open the PR with a summary, how to try it, review link; stop and report |
| `/numbers-diff`       | Before/after table of grades, averages, SD, percentages and rapport numbers on the fixtures (`tools/numbers-golden.mjs`, the CLI) between `main` and the branch; writes it to the step notes; reminds that the user's OK is needed                                     |
| `/design-round`       | Turn a design round into a step: list the boards and mock files, the user's choices, conflicts with spec, grade rules and code; write the step's prompt section in the format of `step-53b-prompt.md`; stop for open choices                                           |
| `/milestone-closeout` | Runs `docs/process/milestone-closeout.md` step by step with stops for the user                                                                                                                                                                                         |

Subagent `.claude/agents/reviewer.md`: fresh context, read-only tools plus writing the review
file; system prompt = Appendix C of `PLAN.md` (phase 1) without "parity", plus "data safety",
"grade rule", "ARIA diffs outside the step's views"; output `docs/reviews/<step>.md` with
blocker/major/minor/nit, `file:line`, evidence, fix; never fixes anything itself.

Hooks in `.claude/settings.json`, scripts as Node in `.claude/hooks/*.mjs` (works in PowerShell
and Git Bash):

| Hook                   | Event, matcher                                                  | Action                                                                                                                  |
| ---------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Prettier               | PostToolUse, Edit/Write                                         | `prettier --write` on the file if Prettier handles its type and it isn't in `.prettierignore`                           |
| No cargo in Git Bash   | PreToolUse, Bash                                                | Block a command that runs `cargo` (exit code 2) with "run cargo from PowerShell: Git Bash's link shadows MSVC link.exe" |
| SPDX                   | PostToolUse, Write                                              | New source/config file without the SPDX line: tell Claude (don't block)                                                 |
| Bindings               | PostToolUse, Edit/Write on `src-tauri/src/**` and command types | Remind: run `npm run bindings` from PowerShell before `cargo test`                                                      |
| From the friction scan | as approved in sub-task 1                                       | e.g. encoding checks after writes, a safer edit path for files with backslashes                                         |

Test each hook once by hand (a deliberate trigger), note the result in STATE. Commit.

### 11. GitHub (decisions 252, 254)

- List merged `step/*` branches on GitHub (`git branch -r --merged origin/main`); show the count
  and **ask before deleting** (hard to undo; tags keep the history). Then delete them.
- Settings the user does by hand (or with `gh` if Claude Code has the rights; ask): "Automatically
  delete head branches"; a branch ruleset for `main`: PR required, required check = the CI jobs
  that always report (see 8), no force push.

### 12. Finish

- Full gate, link check, `/step-finish` for this step (its first run is its test), review at
  `docs/archive/phase-2/reviews/step-56.md`.
- PR `step/56-phase-3` → `main`; the user merges; tag `phase-3`.
- Report: what changed, the final inventory, hook test results, CI run times before and after,
  anything the user must do (GitHub settings, delete `_reference/` locally, start the intake chat).

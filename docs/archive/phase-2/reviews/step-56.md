<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Review: step 56 (phase 2 close-out, phase 3 set-up)

Reviewer: fresh-context `reviewer` subagent, 2026-12-18. Base `6469816`, head `37d9e82`
(`step/56-phase-3`, 18 commits). Plan: `docs/archive/phase-2/step-56-prompt.md`, sessions 56a and
56b.

## Summary

Read: `git log` and `git diff --stat` of the whole range. I checked that `2db1728` is 276 pure
`R100` renames and that `5e54af3` removes `ui/e2e/visual-baselines/`. I read the full diff of
`.github/workflows/ci.yml`, `.claude/settings.json`, every `.claude/hooks/*.mjs`, every skill, the
reviewer agent, every rule file, `CLAUDE.md`, `PLAN.md`, `docs/STATE.md`, `docs/process/*`,
`docs/testing.md`, `docs/release.md`, `ui/e2e/aria.spec.ts` and `ui/playwright.config.ts`. I also
read the `tools/` additions (`catalogue*.mjs`, `check-links.mjs`, `friction-scan.mjs`,
`claude-hooks.test.mjs`), `docs/archive/phase-2/friction-scan.md`, and the ROADMAP head and
README diff. I grepped the 62 ARIA snapshots for clock- or version-dependent text. I ran the
hook library's pure checks (`encodingProblem`, `missingSpdx`) read-only over the tracked files
with `node`. I did not build or test anything.

Verdict: the step does what the plan asks. The archive is clean, links are fixed, CLAUDE.md is
an index under 150 lines, the rules, skills, agent and hooks are in place, and CI has the step,
PR and tag split with a draft release. Two majors need attention before this flow is relied on:

- The required check can probably be satisfied by the reduced step-push run.
- The `/numbers-diff` skill would fail as written.

The rest are minors in the hooks (false positives) and in the docs.

## Findings

### Blocker

None.

### Major

**M1. The required check `CI result` can be met by the step-push run, before the full PR run
reports.** `.github/workflows/ci.yml:7-10, 487-501`

- Evidence: a push to `step/**` and the `pull_request` event both run this workflow on the same
  head commit. Both runs have a job named `CI result`.
- The step-push run is Windows only: `full=false`, and macOS and Linux are skipped (lines 43,
  273, 373). It finishes long before the PR run. STATE gives about 44 min for three OS jobs and
  88 min for macOS on `main`.
- A job with `needs` gets its check run only when its dependencies are done. So while macOS and
  Linux are still running in the PR run, the only `CI result` check on the head SHA is the
  push run's, and it is green.
- A ruleset that requires a check by name (`CI result`, STATE 56b.11) then lets the PR merge
  without the three-OS matrix. That defeats decision 253 ("the full three-OS matrix … run on
  PRs").
- `/step-finish` pushes first and then opens the PR (SKILL.md step 5), so this order is the
  normal case.
- Needs a check on GitHub to confirm: look at a PR's merge box while the PR run's macOS job is
  still running.
- Fix: give the summary job an event-dependent name, so that only the PR run produces the
  required context. For example `name: ${{ github.event_name == 'push' && 'CI result (push)' || 'CI result' }}`.
  Or skip `result` on step pushes (`if: always() && !(github.event_name == 'push' && startsWith(github.ref, 'refs/heads/step/'))`).
  Keep `main` and tag pushes reporting if you want a status there.

**M2. `/numbers-diff` would fail as written.** `.claude/skills/numbers-diff/SKILL.md:15-21`

- Step 1 generates a _plain_ fixture (`generate.mjs tiny <scratch>/tiny`). Step 3 runs
  `maatwerk-cli numbers <fixture> …` on it with a `--release` CLI (step 2).
- The CLI opens only encrypted folders. `tools/numbers-golden.mjs:87` says: "The CLI opens only
  an encrypted folder (step 54b); the golden folder stays plain". It encrypts with
  `encrypt … --test-key` first and uses the debug CLI (`tools/build-cli.mjs:16`).
- The CLI usage (`crates/maatwerk-cli/src/main.rs`, "encrypt") says `--test-key` is "for
  folders of a debug build". A release CLI wants the master key.
- So the skill's commands fail, or they push Claude to use the real key. This skill is the
  mechanism behind a hard rule (grade numbers change only with a before/after table and the
  user's OK).
- Also, step 4 runs `node tools/numbers-golden.mjs` without "(PowerShell)". That script spawns
  cargo, and from Git Bash it hits the `link.exe` shadowing that the Bash hook cannot see,
  because the command text has no `cargo`. `docs/testing.md:20` does say PowerShell.
- Fix: use debug builds in both trees. Seal each fixture with
  `maatwerk-cli encrypt <plain> <sealed> --test-key` and run `numbers` on the sealed copy, as
  `numbers-golden.mjs` does. Mark step 4 "(PowerShell)".

### Minor

**m1. The commit-check hook refuses any commit that stages `tools/friction-scan.mjs`.**
`.claude/hooks/lib.mjs:95`, `tools/friction-scan.mjs:85`

- `encodingProblem` over the tracked files reports
  `tools/friction-scan.mjs mojibake on line 85 ("â€[\x8")`. That line is the scanner's own
  mojibake regex literal (`/Ã[\x80-\xbf©«»¨]|â€[…]/`).
- The file was committed in `138cd40`, before the hook existed. The next edit to it, such as
  the milestone close-out step "optionally run `tools/friction-scan.mjs`", will be blocked.
- Line 146 also holds a raw U+FEFF inside `'﻿'`.
- Fix: write both literals with escapes (`Ã`, `â€`, `﻿`), built with
  `String.fromCharCode` if the editor turns them raw (CLAUDE.md gotcha), and grep afterwards.
  Alternatively exempt `tools/friction-scan.mjs` in `encodingExempt`. Add a test case that runs
  the check over that file.

**m2. The SPDX hook looks only at the first 12 lines of Markdown, so it gives false reminders
for long frontmatter.** `.claude/hooks/lib.mjs:124-128`

- `missingSpdx` flags `.claude/rules/data-format.md` (SPDX on line 15),
  `.claude/rules/deps-licences.md` and `.claude/agents/reviewer.md` (line 17). Every `Write` of
  them prints "has no SPDX line".
- That invites a second header, or one placed before the frontmatter, which would break the
  frontmatter.
- Fix: for Markdown, skip a leading `---`…`---` block, then check the next few lines.

**m3. The "Markdown carries SPDX by convention" rule is not true of the live docs, so the SPDX
hook nags on routine rewrites.** `CLAUDE.md:83-85`, `.claude/rules/docs.md:13`

- 35 tracked live Markdown files have no SPDX comment. Among them are `CLAUDE.md` itself,
  `README.md`, `docs/release.md`, all ADRs, `docs/reference/*.md`, `docs/release-notes/*.md` and
  `docs/design/README.md` (from running `missingSpdx` over `git ls-files`).
- `.claude/hooks/spdx.mjs` reminds on every `Write` of any of them.
- Fix: either add the comment to the live Markdown files in one commit, or narrow the hook and
  the CLAUDE.md line to new files. For the release notes, check whether an HTML comment is
  acceptable in the GitHub release body (`--notes-file`); GitHub hides it, so it probably is.

**m4. The close-out skill and the close-out doc name different branches.**
`.claude/skills/milestone-closeout/SKILL.md:12` vs `docs/process/milestone-closeout.md:17,72`

- The skill says "a branch `step/M<n>-closeout`". The doc says `chore/M<n>-closeout` in
  sections 2 and 8, and the plan (5.8) also says `chore/`.
- The choice matters for CI: only `step/**` gets push runs (`ci.yml:8`).
- Fix: pick one and use it in both places.

**m5. `/step-finish` cannot be started by the model, yet its description says it may be.**
`.claude/skills/step-finish/SKILL.md:3-4`

- The skill has `disable-model-invocation: true`, but the description says "Only when the user
  types /step-finish **or the step plan says to run it**". With model invocation disabled,
  Claude cannot run it when the plan says so (step 56's own plan, 12, does).
- Fix: drop the "or the step plan says" clause, so the user always types it. Or remove
  `disable-model-invocation` and keep the narrow description.

**m6. Live docs point to the archived cutover runbook for procedures that are still current.**

- The README cites `docs/archive/phase-2/cutover-runbook.md` for restoring the whole folder
  from a snapshot (§7) and for the encryption notes (§10).
- `docs/release.md:144` cites it for how a release is distributed (§4).
- The CLI usage text cites it for `admin reset-pin`.
- The runbook was archived as "port-only" (decision 243), and `docs/archive/` is not to be
  edited (`.claude/rules/docs.md`). So these live procedures can no longer be kept up to date.
- Fix: move the still-live sections (snapshot restore, distribution, reset-pin, the encryption
  notes) into a live doc, for example `docs/operations.md` or the README. Or keep the runbook
  live.

**m7. The CLAUDE.md escape gotcha shows the raw character it warns about.** `CLAUDE.md:103`

- The line reads "Escapes such as `￼` in heredocs …". The bytes are `357 277 274`, a raw
  U+FFFC, not the text `￼`. That is exactly the failure the line describes, and the
  example is invisible in most viewers.
- The same applies to row 15 of `docs/archive/phase-2/friction-scan.md`; it is archived, so
  leave it.
- Fix: write the escape as text (build the backslash with `chr(92)`) and grep for
  `\\uFFFC` afterwards.

**m8. The catalogue before/after recipe renders the "before" PDFs with the step's CLI.**
`docs/testing.md:115-120`

- `cargo build --release -p maatwerk-cli` runs once, on whatever branch is checked out. Then
  both runs use that binary for `render-serve`.
- The Typst templates are embedded in the CLI, so for a step that changes rapport or opdracht
  output, the "before" shots already show the new PDFs.
- `git switch main` also needs a clean tree, and the snippet does not say so.
- Fix: build the CLI on each side, for example in a `git worktree` for `main`, as `/numbers-diff`
  does. Or note that PDF shots are only comparable when templates did not change. Say "commit
  or stash first".

### Nit

**n1.** `ci.yml:72-73` and `:91-92`: `tools/check-spdx.sh` runs in both "Changes and docs" and
`policy`. The second can go.

**n2.** `ci.yml:454-457`: `pattern: maatwerk-*` also downloads `maatwerk-windows-unsigned`
(signed tag builds). It is harmless because the copy names explicit folders, but list the three
artifact names instead.

**n3.** `.claude/agents/reviewer.md:4`: the agent has `Bash`, and the `reviews-only.mjs` guard
covers only `Edit|Write`. The "writes only its review file" guarantee therefore rests on
instructions for Bash. That is acceptable, but say so in the agent body or the process doc.

**n4.** `PLAN.md` decision 4 and `.claude/rules/docs.md:22` say a step's STATE section moves to
the archive "when the step merges". `/step-finish` step 4 moves it before the PR is opened.
Align the wording ("at `/step-finish`").

**n5.** `.claude/hooks/lib.mjs:85-88` (`psMergesStderr`): `2>&1` inside a quoted string or
here-string is blocked too, for example a PowerShell `git commit -m @'…2>&1…'@`. CLAUDE.md routes
commit messages through Bash, so the cost is low. Stripping quoted strings first, as
`commandWords` does, would fix it.

**n6.** `tools/catalogue-compare.mjs:42-44`: hrefs are HTML-escaped but not URL-encoded, so a
`#` or `%` in a folder name breaks them; use `encodeURI` per segment. Also, `pairShots` keys a
`Map` by shot name, so two shots with the same section and name collapse into one pair.

**n7.** `docs/archive/phase-2/friction-scan.md:11` commits the developer's Windows profile path
(`C--Users-<name>-git-maatwerk`). It is not student data, but it is a personal detail in a
public repo. `<project-folder>` would do.

## Checked, no findings

- **Grade rules**: no grade, average, SD or percentage code changed. The Rust, TS and CSS edits
  in `crates/`, `src-tauri/`, `ui/src`, `ui/tests` are comment and doc-path updates only (I
  checked the non-comment diff lines). No golden changed.
- **Data safety**: no storage, vault, format or fixture-generator logic changed. The two fixture
  tool edits are comment paths. No real student data in the new tools, docs, snapshots or
  commit messages. The ARIA snapshots use the synthetic names ("Docent van Natuur",
  "Administrator"). The friction scan quotes commands and error lines only and left out the AI
  assistant transcript folders.
- **Security**: CI `contents: write` only on the `release` job. Secrets stay confined to the
  packaging and signing steps as before. `gh release create --draft --verify-tag`, notes file
  required. The hooks take paths through `repoPath` (outside the repo gives null, then exit 0).
- **Draft release job**: the artifact layout matches the copy paths:
  - Windows uploads several paths, so `target/release/...` is kept under the root.
  - macOS and Linux upload a single directory, so the files land at the artifact root.
  - The job needs all three OS jobs, so it runs only when they succeed.
- **Docs-only filter**: the folders that code reads (`docs/ai-context`,
  `docs/assignment-examples`, `docs/schemas`; `include_str!` in `ai/workspace.rs`,
  `assignment/tests.rs`) and `THIRD_PARTY_*` count as code. No other code or test reads `docs/`.
  New-branch and PR ranges are handled with `fetch-depth: 0`. Tags always build.
- **ARIA snapshots**: one file per view (62 views, 62 files). The paths are shared across
  projects and OSes via `expect.toMatchAriaSnapshot.pathTemplate` (Playwright 1.66). Clock- and
  version-dependent text is a regex: the splash version, "vandaag om \d+:\d+", the school-year
  button `\d+-\d+`. I found no literal dates, weekdays, years or relative times in the YAML.
  Prettier and SPDX skip the folder consistently (`.prettierignore`, `check-spdx.sh`,
  `SPDX_EXEMPT`).
- **Hooks, other**: `runsCargo` and `runsGitCommit` strip heredocs and quoted strings, and the
  tests cover the common false positives. The Prettier hook respects `.prettierignore`, so
  `bindings.ts` is safe. The reviewer guard regex allows `docs/reviews/*.md` and
  `docs/archive/*/reviews/*.md` only. Hook behaviour by hand is recorded in STATE 56b.10.
- **Links into moved files**: I found no live reference to an old path (`docs/phase-2/`,
  `PLAN-2.md` at the root, `docs/backlog.md`, `docs/parity.md`, `visual-baselines`,
  `test:visual`) outside history text. `_reference/` remains only in `.gitignore` and
  `.prettierignore` (on purpose, until the user deletes it) and as citations in
  `business-rules.md`.
- **Rule and skill references**: the files named in the rules and skills exist (`storage/commit.rs`,
  `atomic.rs`, `paths.rs`, `rights`, `app_version.rs` with `minAppVersion`, `domain/format.ts`,
  `command_tests.rs`, `numbers-golden.mjs`, `MAATWERK_BLESS`/`MAATWERK_BLESS_IDS`). The tag
  `step-56a` exists. `CLAUDE.md` is 119 lines and STATE is 122.
- **Performance**: not applicable (no runtime code changed).

## Triage

By the implementer, 2026-12-18. Note: the `reviewer` agent file was added in this session and
is loaded only by a new session, so this review ran as a general-purpose agent told to follow
`.claude/agents/reviewer.md` exactly (same instructions, without the frontmatter write guard).

- **M1 fixed:** the result job is named `CI result` only in a full run (PR, `main`, tag); a
  step push reports `CI result (step push)`, which the ruleset does not require.
- **M2 fixed:** `/numbers-diff` seals each fixture with `encrypt --test-key`, uses debug CLIs
  and marks `numbers-golden.mjs` as PowerShell.
- **m1 fixed:** the regex in `tools/friction-scan.mjs` is written with `\u` escapes (same
  pattern); the file no longer trips the commit check.
- **m2, m3 fixed:** the SPDX hook skips the whole frontmatter and reminds about Markdown only
  for new files; `CLAUDE.md` says new Markdown files carry the comment. Tests added.
- **m4 fixed:** the skill says `chore/M<n>-closeout`, as the procedure does.
- **m5 fixed:** the description no longer suggests the model starts it.
- **m6 deferred:** `ROADMAP.md` intake, "Code health" (56 m6).
- **m7 fixed:** `CLAUDE.md` shows the text `\uFFFC`.
- **m8 fixed:** the recipe builds the CLI on each side.
- **n1, n2, n3, n4, n5, n6:** left as they are (harmless or by design: the duplicate SPDX run
  is seconds; the unsigned artifact is never copied; Bash is needed to read the diff; a quoted
  `2>&1` in PowerShell is rare and the block message says what to do).
- **n7:** left: the profile name is in a folder slug that is also in earlier archived reviews.

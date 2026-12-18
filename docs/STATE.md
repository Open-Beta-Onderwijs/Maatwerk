<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-18 (56b done; PR open, waiting for the user's merge)
Branch: `step/56-phase-3` (from `main` `266dd4e`, after tags `step-55` and `v1.0.0`)

## Phases 1-2 in short

- **Phase 1** (steps 0-10, tags `step-00` … `step-10`, `v0.2.0-parity` … `v0.3.x`): the
  Electron app ported to Rust + Tauri 2 with a TypeScript UI, checked against goldens of the
  reference app.
- **Phase 2** (steps 12-55, tags `step-13` … `step-55`, `v0.4.0` … `v1.0.0`): the redesign
  (tokens, themes, cards, sidebar filters), data format v3, then encrypted (ADR-0012) and
  normalised (0.47); the grade rules in one crate (`maatwerk-grades`, also as WebAssembly);
  toetsen with attempts and resits, PO with rubrics, observaties and opdrachten with versions,
  the opdracht editor with an AI assistant, Berichten, rights checked in Rust; Windows, macOS
  and Linux builds, signing-ready CI. **1.0.0 released on 2026-12-18** (unsigned).
- Archive: `docs/archive/` (`README.md` says what is where); the full STATE up to step 55 is
  `docs/archive/phase-2/STATE.md`. Phase 3 works in milestones: `ROADMAP.md`, `PLAN.md`,
  `docs/process/README.md`.

**Current step:** 56 (below). When it merges: none, waiting for the M1 plan (intake chat in
Claude desktop).

## Open questions

- None. Answered by the user for 56b (2026-12-18, MC): (1) delete the merged `step/*` branches
  on GitHub after showing the list and count, no extra stop; (2) Claude sets "Automatically
  delete head branches" and the `main` ruleset (PR required, CI required check, no force push)
  with `gh` if the token has admin rights, else writes the steps for the user; (3) after the
  user merges the step 56 PR, Claude tags the merge commit `step-56` and `phase-3` and pushes
  the tags; (4) ARIA snapshots run on Chromium only when WebKit differs only in engine details.

## Step 56 (2026-12-18, on `step/56-phase-3`): phase 2 close-out, phase 3 set-up

Plan: `docs/archive/phase-2/step-56-prompt.md` (replaces the step 56 section of `PLAN-2.md`).

- [x] 56a.0 Start: `v1.0.0` tagged, `main` CI green (`6469816`). Baseline gate green (fmt, clippy, cargo test, lint, typecheck, Vitest 2075, node tests 51, SPDX).
      Prompt and decisions 241-262 in `PLAN-2.md` (`789a321`).
- [x] 56a.1 Friction scan (`806b2c5`): `docs/archive/phase-2/friction-scan.md`, 215 transcripts,
      855 failed calls, top 15 patterns. User (2026-12-18): all proposed fixes approved
      (hooks: PowerShell `2>&1` block, commit check for Prettier + BOM/mojibake, cargo in Git
      Bash; `PYTHONUTF8=1` in `settings.json` env; `CLAUDE.md` lines for patterns 4, 6, 7, 11,
      15); the script goes in the repo: `tools/friction-scan.mjs` (`138cd40`).
- [x] 56a.2 Inventory (below); 276 pure renames in `2db1728`; `docs/archive/README.md`.
- [x] 56a.3 Links and paths (`f228375`): 77 live files point to the new places; new
      `tools/check-links.mjs` (`npm run links`, with node tests): 38 live Markdown files OK.
      `docs/STATE.md` is new (this file); the archived STATE ends at step 55.
- [x] 56a.4 `CLAUDE.md` as an index (92 -> 119 lines, `.claude/rules/` 8 files, 204 lines):
      the friction-scan lessons are in "Windows and tooling gotchas". Rules format checked on
      code.claude.com/docs/en/memory (`paths:` YAML list, loaded when a matching file is read
      or edited). New convention in `docs.md`: step notes go to `docs/notes/`. `.gitignore`:
      `.claude/settings.local.json`, `CLAUDE.local.md`.
- [x] 56a.5 `docs/process/milestone-closeout.md` (8 steps, stops for the user) and
      `docs/process/README.md`. Choice made without the user: after the user merges a step PR,
      the next `/next-step` sets the missing `step-M<n>.<k>` tag on the merge commit.
- [x] 56a.6 New `ROADMAP.md` (milestone table with M1 1.1 "README and demo" as a draft; intake
      from the curated "After 1.0" and "User requests" lists, reviews 53, 53b and 1.0; older
      minors as one "re-check" item, because step 53 worked through the old backlog without
      striking every item), `PLAN.md` for M1 (decisions 1-19 = phase 2 241-262 without the
      one-off 244, 257, 262; working rules; M1.1 stub), this STATE. The old roadmap's area
      table was dropped (it named the JS files of phase 2). Tag `step-56a`.
- [x] 56b.7 Tests (`5e54af3`): `ui/e2e/aria.spec.ts`, one ARIA snapshot per view of
      `views.ts` (62 YAML files, 340 KB); page body or top dialog. WebKit gave the same tree
      for all 62 views, so they run in both e2e projects with one set of files (answer 4 did
      not apply). Removed `visual.spec.ts`, the `visual*` projects and scripts,
      `ui/e2e/visual-baselines/` (22 MB). Catalogue `--views <tags>` / `--out <dir>`
      (`tools/catalogue.mjs`, section tags) and `tools/catalogue-compare.mjs` (pairs by name);
      tried on `--views gast`, 7 pairs. `docs/testing.md` rewritten; the old one archived as
      `docs/archive/phase-2/testing.md`. e2e Chromium 675 passed.
- [x] 56b.8 CI (`de7c3b5`): job "Changes and docs" always runs (SPDX, Prettier, links; decides
      docs-only and full); step pushes run policy + Windows without packaging; PRs, `main`,
      tags the three OS jobs; "CI result" is the one required check; a `v*` tag makes a draft
      release (`contents: write` for that job only). Visual steps gone.
- [x] 56b.9 `docs/release.md` (`3728b34`): release per milestone, notes in the release commit,
      the draft release, what CI runs when.
- [x] 56b.10 Skills, agent, hooks (`8c7a7ac`): 7 skills, `reviewer` agent (writes only its
      review file, frontmatter hook), hooks in `.claude/settings.json` + `PYTHONUTF8=1`. Docs
      checked on code.claude.com (skills, sub-agents, hooks, settings). Hook tests by hand:
      `cargo --version` in Bash blocked; `node --version 2>&1` in PowerShell blocked; Write of
      a `.rs` file under `src-tauri/src` without SPDX gave both the bindings and the SPDX
      reminder; a commit with a BOM file and an unformatted `.mjs` refused with both reasons;
      Prettier reformatted a written test file and left `bindings.ts` alone; the reviewer guard
      allows only `docs/reviews/*.md` and `docs/archive/*/reviews/*.md`. The three manual skills
      (`/pause`, `/step-finish`, `/milestone-closeout`) are not offered to the model.
- [x] 56b.11 GitHub: 41 merged `step/*` branches deleted on GitHub (list in the step 56 PR);
      "Automatically delete head branches" on; ruleset `main` (id 29919492): no deletion, no
      force push, PR required (merge commits only, 0 approvals), required check `CI result`.
- [x] 56b.12 Gate green (fmt, clippy, cargo test, lint, typecheck, `npm test`, e2e Chromium,
      links, licences, `cargo deny`, SPDX, knip). Review
      `docs/archive/phase-2/reviews/step-56.md`: 0 blockers, 2 majors, 8 minors, 7 nits; majors
      and minors fixed except m6 (ROADMAP intake), triage in the file (`519a3c9`). The
      `reviewer` agent file loads only in a new session, so this review ran as a general-purpose
      agent following `.claude/agents/reviewer.md`; `/step-finish` is manual-only, so its steps
      were followed by hand. PR `step/56-phase-3` -> `main` opened.
- **Next action:** after the user merges the PR: tag the merge commit `step-56` and `phase-3`
  and push both tags (answer 3); then move this section to
  `docs/archive/phase-2/state/step-56.md` and leave STATE waiting for the M1 plan.

CI times (wall clock): before, a step push ran all three OS jobs, 44 min (run 49875278131);
`main` at 1.0 took 88 min (macOS). After, step push `50333286347`: 13 min (changes and docs 27 s, policy 3 min, Windows 13 min,
macOS and Linux skipped).

Inventory (decisions 243, 244, 258). Differences from the prompt's proposal: `business-rules.md`,
`typst-contract.md`, `specs/storage-spec.md` and `perf.md` stay live, because code, tests and
tools cite their sections and row ids (S01-S40, paths A-D, BR sections); `numbers-parity.mjs`
stays (it compares Rust with the mock's mirror, not with `_reference/`). No tool reads
`_reference/`; nothing is deleted. The `_reference/` lines in `.gitignore`/`.prettierignore` stay
until the user has deleted the local folder.

| Path                                                                                                                                                           | Verdict                                                     | Reason                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `README.md`, `LICENSE`, `THIRD_PARTY_*`, `CLAUDE.md`                                                                                                           | live                                                        | product files; `CLAUDE.md` rewritten in 56a.4                                      |
| `docs/adr/`, `docs/architecture.md`, `docs/assignment-format.md`, `docs/ai-context/`, `docs/assignment-examples/`, `docs/schemas/`, `docs/specs/score-grid.md` | live                                                        | describe the app as it is                                                          |
| `docs/specs/storage-spec.md`, `docs/reference/business-rules.md`, `docs/reference/typst-contract.md`                                                           | live                                                        | specs that code and tests cite by row id or section                                |
| `docs/reference/data-files-v3.md`, `edit-locks.md`, `rights.md`                                                                                                | live                                                        | the data format, lock and rights rules                                             |
| `docs/phase-2/step-19-grade-rules.md`                                                                                                                          | live, to `docs/reference/grade-rules.md`                    | the grade rules (`maatwerk-grades`), cited 14 times                                |
| `docs/phase-2/step-41b-storage-layout.md`                                                                                                                      | live, to `docs/reference/storage-layout.md`                 | the encrypted layout (ADR-0012, `vault`)                                           |
| `docs/phase-2/design/README.md`, `mocks/`, `assets/`                                                                                                           | live, to `docs/design/`                                     | the design spec and boards the app follows                                         |
| `docs/perf.md`, `docs/testing.md`, `docs/manual-test.md`, `docs/dev-setup.md`, `docs/release.md`, `docs/release-notes/`, `docs/code-signing-policy.md`         | live                                                        | used by tools/perf and the release; `testing.md` and `release.md` rewritten in 56b |
| `tools/*` (all, incl. `numbers-parity.mjs`, `friction-scan.mjs`)                                                                                               | live                                                        | called by npm scripts, CI or by hand; none reads `_reference/`                     |
| `PLAN.md`                                                                                                                                                      | archive `phase-1/`                                          | phase 1 plan                                                                       |
| `docs/reviews/step-00` … `step-10`, `manual-test-step-06`, `-10`                                                                                               | archive `phase-1/reviews/`                                  | phase 1 reviews (steps 0-11 are `PLAN.md`)                                         |
| `docs/architecture-review.md`, `docs/reference/VERSION.md`, `data-files.md`, `ipc-api.md`, `metrics.md`, `ui-map.md`                                           | archive `phase-1/` (reference docs in `phase-1/reference/`) | step 1 analysis of the Electron app                                                |
| `PLAN-2.md`, `ROADMAP.md`, `docs/STATE.md`, `docs/backlog.md`                                                                                                  | archive `phase-2/`                                          | phase 2 planning; the open backlog goes into the new `ROADMAP.md` (56a.6)          |
| `docs/parity.md`, `docs/cutover-runbook.md`, `docs/reference/quirks.md`, `naming-map.md`, `data-files-v2.md`                                                   | archive `phase-2/` (reference docs in `phase-2/reference/`) | port-only or history (decision 243)                                                |
| `docs/phase-2/*` (other step notes, numbers tables, prompts, inventory)                                                                                        | archive `phase-2/`                                          | step history                                                                       |
| `docs/phase-2/design/implementation-plan.md`, `step-48` … `step-52` notes and prompts, `step-53b/`                                                             | archive `phase-2/design/`                                   | design-round history                                                               |
| `docs/reviews/` (the rest: steps 13-54b, reviews 1.0, security, manual tests)                                                                                  | archive `phase-2/reviews/`                                  | phase 2 reviews                                                                    |

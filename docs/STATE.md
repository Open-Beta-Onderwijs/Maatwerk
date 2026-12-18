<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-18 (step 56a: sub-tasks 0-5 done)
Branch: `step/56-phase-3` (from `main` `266dd4e`, after tags `step-55` and `v1.0.0`)

Phases 1-2 (the full STATE up to step 55): `docs/archive/phase-2/STATE.md`.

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
- **Next action:** 56a.6 new `ROADMAP.md`, `PLAN.md` (M1), `docs/STATE.md`; tag `step-56a`;
  stop and report.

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

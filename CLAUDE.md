# Maatwerk: working notes for Claude Code

Desktop app (Rust + Tauri 2, TypeScript UI) for Dutch secondary-school teachers: exam scores,
RTTI analysis, Typst PDF reports and remedial assignments (opdrachten). Version 1.0 shipped
2026-12-18; phase 3 works in milestones.

## How work runs

- Planning happens in Claude desktop; the user types `/next-step` here. Skills in
  `.claude/skills/`, the reviewer subagent in `.claude/agents/`, the flow in
  `docs/process/README.md`.
- `ROADMAP.md`: milestones and intake. `PLAN.md`: decisions, working rules and steps of the
  current milestone. `docs/STATE.md`: the current step (done, next action, open questions).
  Phase 3 decisions are cited with their milestone (`M2 decision 33`): numbers restart per plan.
- A milestone is a minor version with a theme (`M1` = 1.1). Steps `M1.1`, `M1.2`, …; branch
  `step/M1.1-slug`, a commit per sub-task with the tree green, `/step-finish` (gate, reviewer,
  PR); the user merges on GitHub; tag `step-M1.1`. Release `1.x.0` at the end of a milestone.
- Context limit or usage stop: `/pause`, then `/clear` and `/resume`.
- Phases 1-2 (the port and the road to 1.0) are history: `docs/archive/`.

## Layout

| Path                                                     | What                                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `crates/maatwerk-grades`                                 | the grade rules, pure (`docs/reference/grade-rules.md`); WASM build in `-grades-wasm`          |
| `crates/maatwerk-core`                                   | pure Rust domain, storage, Typst; never depends on `tauri` (CI checks)                         |
| `crates/maatwerk-core/assets/templates`                  | Typst templates (rapport, opdracht); `assets/fonts`, `assets/packages` are vendored            |
| `crates/maatwerk-cli`                                    | headless tools on top of core                                                                  |
| `src-tauri/` (package `maatwerk-app`, binary `maatwerk`) | thin shell: command handlers parse, call core, map errors                                      |
| `ui/`                                                    | Vite + TypeScript; `ui/e2e` Playwright, `ui/tests` + `*.test.ts` Vitest                        |
| `tests/golden/`                                          | logic and Typst goldens (node tests)                                                           |
| `tools/`                                                 | fixtures (`tools/fixtures`, fixed seed), bindings, notices, licence and SPDX checks            |
| `docs/`                                                  | ADRs, `reference/` (data format, rights, grade rules), `design/`, `release-notes/`, `process/` |

Layering: `ui -> bridge -> Tauri -> commands -> maatwerk-core`; the grade rules are the
exception (WebAssembly, no I/O). There is no `CHANGELOG.md`: release notes are
`docs/release-notes/<version>.md`.

## Commands

Run cargo from **PowerShell**, not Git Bash: Git Bash's `/usr/bin/link` shadows MSVC `link.exe`
(a hook blocks cargo in Bash).

```powershell
npm ci                                   # install JS deps (root + ui workspace)
npm run build:ui                         # needed once before cargo: generate_context! wants ui/dist
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
npm run lint; npm run typecheck; npm test
npm run test:e2e                         # Playwright (mock build), ARIA snapshots
npm run bindings                         # regenerate ui/src/bridge/bindings.ts after command changes
npm run links                            # relative links in live Markdown
npm run knip                             # unused files, exports and dependencies
npm run licenses                         # npm licence allowlist (shipped deps only)
npm run notices                          # regenerate THIRD_PARTY_NOTICES.txt (needs cargo-about 0.9)
cargo deny check licenses bans sources advisories
bash tools/check-spdx.sh                 # SPDX headers; over 2 minutes here: in the background
npm run dev                              # tauri dev (Vite on :1420)
npm run build:exe                        # target/release/maatwerk.exe (portable, no installer)
```

The gate (`/step-finish`) is all of the above checks plus e2e. Before a push: the full local
suite on the final commit, also after a small CSS fix.

## Hard rules

- **No real student data** anywhere: repo, tests, fixtures, docs, commit messages. Fixtures are
  synthetic (`tools/fixtures`, fixed seed). The user tests on a copy of real data, outside the repo.
- **Grade numbers come only from `maatwerk-grades`**; the UI and core only format them. If no
  crate function fits: stop and ask. Details: `.claude/rules/grades.md`.
- Data-format changes: additive field or migration, fixture test, minimum-version guard
  (`.claude/rules/data-format.md`).
- UI text Dutch, decimal comma (`1,5`). Code, comments, docs, commits in English. Domain words
  stay Dutch (glossary below). RTTI names: R, T1, T2, I (never "toepassen bekend/nieuw").
- Every source file starts with `SPDX-License-Identifier: AGPL-3.0-or-later` in the file's
  comment syntax, TOML/YAML too, not JSON (`tools/check-spdx.sh`). New Markdown files carry it
  as an HTML comment (after the frontmatter in `.claude/`); older docs may lack it. No per-file copyright lines.
- Dependencies, fonts, Typst packages: AGPL-compatible licences only, one allowlist `deny.toml`
  (`.claude/rules/deps-licences.md`).
- Conventional commits. A golden or fixture update says why in the commit message.
- Never commit `data/`, `target/`, `node_modules/`, secrets (`.env`), real student data.
- Paths from the UI: reject `..`, absolute paths and symlink escapes (`maatwerk-core::paths`).
- Bugs: a failing test first.

**Stop and ask the user:** a grade-number change or a new grade function; a data-format change;
a non-permissive licence; deviating from ADR-0002; anything hard to undo (deleting branches or
tags, force pushes, publishing a release); re-blessing goldens; a STOP gate in the step plan.

## Windows and tooling gotchas

- Run `npm test` and `cargo test` one after the other: together, Vitest fails under load
  without a failing test. A `vite preview` left running (the demo on :1430) blocks
  `npm run test:e2e` from starting (`vite:command-lock`): stop it first.
- WebKit on Windows: three drag-and-drop tests of the PO projectgroepen (two in `po.spec.ts`, one in
  `po-grading.spec.ts`) always fail here and pass in CI on macOS and Linux. Known, no finding: do not
  investigate or ask. Any other WebKit failure is one.
- Low memory: the full Rust tests in the background were stopped once on this PC. Run them per
  package, `cargo test -p <package> -j 3`.
- The macOS CI job may get no runner (cancelled, without steps): re-run only the failed jobs, at most
  once per half hour, and check first whether the user already did.
- PowerShell 5.1: no `2>&1` on native programs (cargo, npm, npx, node): it turns stderr into
  errors and fails a passing run (hook). Drop it, or `cmd /c "<command> 2>&1" | Select-String …`.
- PowerShell 5.1 `Get-Content`/`Set-Content`/`Out-File` re-encode files (mojibake, BOM). Never
  edit files or write commit messages with them; use Edit/Write or Node/Python with explicit
  UTF-8 (a commit hook refuses BOM and mojibake).
- PowerShell keeps its working folder between calls: no bare `cd ui`. Use absolute paths, or
  run from the root with `npm … -w ui` / `npx playwright test --config ui/playwright.config.ts`.
- grep, sed, head, find: in Bash (or the Grep tool), not PowerShell. PowerShell is for cargo
  and Windows-only work.
- Python on Windows: `open(p, 'w')` writes CRLF; pass `newline='\n'`. `PYTHONUTF8=1` is set
  for tool shells (`.claude/settings.json`).
- Edit scripts longer than a few lines: write them to a file in the scratchpad and run that;
  long heredocs with quotes break Bash ("unexpected EOF"). For repo files prefer Edit.
- Escapes such as `\uFFFC` in heredocs and Write/Edit arrive as the raw character. Build them
  with `chr(92)` / `String.fromCharCode` and grep afterwards.
- Commit messages: `git commit -F -` with a quoted heredoc from Git Bash.
- Prettier formats Markdown in `docs/` too (lint fails otherwise); a hook runs it after
  Edit/Write, a commit hook checks staged files. A line starting `45.` becomes a list item.
- Never `prettier --write ui/src` broadly: `ui/src/bridge/bindings.ts` is generated; regenerate
  it with `npm run bindings`.

## Glossary

leerling = student; toets = exam; opdracht = remedial assignment (Typst); opgave = exercise in an
opdracht; vraag = question in an opgave; observatie = reusable observation; leeradvies = study
advice; groep = class; vak (`nat`, `bio`, `schk`, `wi`) = subject; jaarlaag = year level;
schoolsoort = school type; herkansing / inhaal = resit / make-up; cijfer = grade; punten =
points; n-term = normalisation term; rapport = per-student report; PO = praktische opdracht
(project, graded with a rubric); sectie = department; gebruiker = teacher account; school =
school settings; RTTI = reproductie, training, transfer, inzicht (R, T1, T2, I).

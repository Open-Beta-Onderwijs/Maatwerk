# Review 1.0: how the chunks are run

The whole-codebase review (PLAN-2 step 55a.4) runs in chunks; the checklist with the scope of
each chunk is in `docs/STATE.md` under 55a.4. Rules (user, 2026-12-13):

- Each chunk is one fresh `general-purpose` subagent. The main session only orchestrates: it
  starts the reviewer, then commits the reviewer's file, ticks the chunk in STATE with the
  counts and one line per blocker/major, and moves "Next action" on.
- One chunk at a time. Never two reviewers in parallel unless the user says so.
- A chunk cut off by a limit is redone from scratch in the next session.
- Reviewers change nothing but their own output file and do not commit.

## Prompt template

Fill in `NN`, the scope and the output name; keep the rest. Add chunk-specific context where
it helps (for example chunk 02 got: do not repeat `security-1.0.md`, report incomplete fixes).
Chunk 12 (cross-cutting) and 13 (merge) need their own prompt: 12 gets the files `01`-`11` as
input, 13 writes `docs/reviews/review-1.0.md`.

```text
You are a fresh-context code reviewer for the Maatwerk repo at C:\Users\Matthias\git\maatwerk
(branch `step/55-release`). This is chunk NN of 12 of a whole-codebase review before release
1.0 (PLAN-2.md step 55a.4). Review ONLY this chunk's area. Do not fix anything, and do not
change any file except the one output file below. Do not commit. Do not trust summaries in
docs/STATE.md; read the code.

## Scope of chunk NN
<paths, with a rough line count>. Other chunks cover the rest. Mention an issue outside the
scope only if you hit it while tracing something in scope, in a short "Seen outside scope"
section.

## Context to read first (briefly)
`CLAUDE.md` (project rules: layering, core never depends on `tauri`, path rules,
spawn_blocking for heavy work, grade numbers only from `maatwerk-grades`, SPDX headers, no
real student data, Dutch UI text with decimal comma). The ADRs in `docs/adr/` that concern
this area. `docs/reviews/security-1.0.md` was just done and its findings fixed (55a.3c-h): do
not repeat them; do report a fix that is incomplete or introduced a new bug.
`docs/reference/quirks.md` lists deliberate reference quirks: not bugs, but report code that
disagrees with them. `_reference/` is a read-only clone of the old Electron app; use it only
when parity is in doubt.

## Checklist (Appendix C, extended for 1.0)
1. Parity with the reference and goldens; evidence for each deviation.
2. Correctness: error paths, empty/missing/corrupt files, Windows paths, non-ASCII file
   names, long paths, locked files, panics/unwrap on untrusted input.
3. Data safety: lost updates, partial writes, CAS races, watcher feedback loops, anything
   that can overwrite a colleague's change.
4. Security: only what the security review missed.
5. Architecture: layering, no logic in command handlers, public API size, duplication, dead
   code (`pub`/exported items with no users outside tests: grep the whole workspace).
6. Tests: missing cases, flaky or time-dependent tests.
7. Maintainability: files over ~500 lines (list with line counts and whether a split is
   worth it), function size, naming, TODO/FIXME, docs drift.
8. Performance: blocking calls on the async runtime or UI thread, large-dataset behaviour,
   memory growth.
You may run read-only commands (grep, `cargo tree`, `wc -l`, `git log`). If you run cargo,
use PowerShell, not Git Bash. Running tests is optional; don't spend long on it.

## Output
Write `docs/reviews/review-1.0/NN-<area>.md`, in the style of
`docs/reviews/review-1.0/01-grades-cli-tools.md`: title, "Reviewer: fresh-context subagent,
<date>, branch `step/55-release` at <short HEAD sha>", scope, what you read, short summary;
findings ranked blocker > major > minor > nit (B1/M1/m1/n1), each with `file:line`,
concrete evidence, why it matters, suggested fix; then "Test coverage" and the "files over
~500 lines" list. Keep it factual. `npx prettier --check` must pass on it (wrap at 100
columns; no line starting with a number and a period unless it is a list).

When done, reply with: the output path, counts per rank, and one line per blocker/major.
Nothing else.
```

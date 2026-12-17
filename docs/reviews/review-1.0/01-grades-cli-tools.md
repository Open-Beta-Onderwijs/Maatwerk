# Review 1.0, chunk 01: grade rules, WASM build, CLI, tools

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `19b4000`.

Scope: `crates/maatwerk-grades/`, `crates/maatwerk-grades-wasm/`, `crates/maatwerk-cli/`,
`tools/` (without the licence texts under `tools/notices/fonts/` and generated fixture data).

Read: `CLAUDE.md`, `docs/phase-2/step-19-grade-rules.md` (whole), ADR-0011, the relevant parts of
`docs/phase-2/step-27-card-numbers.md`, `step-38-numbers.md`, `step-47-numbers.md` and PLAN-2
decisions 12 and 90-93; every source file of the three crates (unit tests skimmed by name, the
golden tests' structure read); `ui/src/domain/core.ts` and `ui/vite/grades-wasm.ts` for the ABI;
`maatwerk-core` `numbers/load.rs`, `numbers/compute.rs` (trend and history), `paths.rs`
(`DataDir::open`), `storage/codec.rs` (`for_folder`) and `validate.rs` (exam checks) where a trace
led there; every script under `tools/`. No code was changed and no checks were run.

## Summary

The grade crate is in good shape: small, pure (serde and serde_json only, no I/O, no clock), one
rounding function with noise removal that the generated exact-arithmetic test set
(`tests/data/shown_averages.json`, 688 "trap" cases) pins, and reference goldens
(`tests/reference_goldens.rs`) that allow only the documented decisions as deviations. Every
spec table in section 2-3 of the grade rules has a matching unit test. The WASM wrapper holds no
rules of its own and its `unsafe` is limited to a 77-line ABI file. I found no blocker.

The one major finding is the trend arrow: it compares with the year average at afronden 1 while
the card shows the year average under the school's Cijfergemiddelden format, so under a
non-default format the arrow can contradict the two numbers on screen (decision 13). The
minors are mostly consistency gaps at the edges: the CLI `stats` command has its own data loader
that already disagrees with `maatwerk_core::numbers` in three ways, diagnostic tests with a
weging and resit chains are handled differently by different functions, a public function can
panic through the WASM interface, and read-only CLI commands create the data folder when the
path is mistyped.

## Findings

### Blockers

None.

### Majors

**M1. The trend arrow ignores the school's average format (decision 13 vs decisions 91-92).**
`crates/maatwerk-grades/src/trend.rs:70-71`: `let average = round1(year_average(exams, rec)?);`
`let d = round1(last - average);`. The core passes no format either
(`crates/maatwerk-core/src/numbers/compute.rs:353-354`: `average: Shown::of(year_average(..),
formats.r)` next to `trend: trend(exams, &rec)`). Decision 13 says "d = the two rounded numbers on
screen", and `step-27-card-numbers.md` says "minus the shown year average". Under afkappen 0 the
student card shows the year average as a whole number, the arrow still uses one decimal. The
committed golden shows it: `docs/phase-2/step-47-numbers.md`, k0-a2 table, student 900007:
Puntentoets 5,6, r shown **4**, trend **slightUp** (computed from 5,6 - 4,8 = 0,8); from the
numbers on the card the difference is 1,6, which is strongUp. The trend column is identical in
the a1-a1 and k0-a2 tables for all 8 students, so the format never reaches it. Why it matters: a
teacher reads an arrow that contradicts the card it sits on, and decision 92 lists the
Leerlingen card among the places the setting applies to. Fix: the crate already has
`shown_difference(own, own_fmt, mean)` for exactly this; give `trend` the r format and compute
`d` from `shown_average(avg, fmt)` (keep `last` at afronden 1). This changes a crate function and
the step-47 golden, so it needs the user's OK; also decide whether `Trend::average` becomes the
shown value. Worked example for the user: last 5,6, raw average 4,8 (k0 shows 4): today
slightUp, after the change strongUp; at the default a1 nothing changes.

### Minors

**m1. `maatwerk-cli stats` has its own data loader that disagrees with the app's numbers.**
`crates/maatwerk-cli/src/stats.rs:121-229` re-implements reading exams, rubrics, score records
and the cross-year history, beside `maatwerk_core::numbers` (which `numbers`, ten lines higher,
uses). Concrete differences: (a) `read_rubric` (`stats.rs:170-175`) attaches
`rubrics/<rubric_id>.json` by file name with no vak check, while `numbers/load.rs:84-101`
(`attach_rubric`) requires the same `id` **and** the exam's `subject`, so a PO pointing at
another vak's rubric has a grade in `stats` and none on screen; (b) the wiskunde variants
(`compute.rs:360-410`) are not applied; (c) year and SE averages are printed with `round1`
(`stats.rs:317-319`), not the school's format; (d) one unparsable exam or score file aborts the
whole report (`read_exams`/`read_records` use `?`), where the app skips it. The usage text says
`stats` is "for checking them by hand" against the screens, which it no longer reliably is, and
CLAUDE.md wants the CLI as a thin layer over core. Fix: build `stats` on `vak_numbers` (plus the
per-exam statistics), or drop it in favour of `numbers`.

**m2. A diagnostic test with a weging counts in the year average and the trend.**
The crate's `Exam` (`model.rs:131-167`) has no `diagnostic` field; `year_average` and `trend`
exclude a test only through weging 0. `validate.rs:1077-1088` warns "Een diagnostische toets telt
niet mee, maar heeft een weging", i.e. tells the teacher it does not count, while it does.
`step-27-card-numbers.md`: "a diagnostic test is a grey bar and counts for nothing"; PLAN-2
decision 12: trend "diagnostic tests ignored". The app writes weging 0 when D is ticked, so this
needs a hand-edited or older file. Fix (user decision, crate change): either read `diagnostic`
in `Exam` and drop such tests from `families`-based averages and the trend, or change the
validate message to say it does count. Example: 6,0 (w1), diagnostic 3,0 (w1): today 4,5,
with the change 6,0.

**m3. A resit of a resit (or a self-parent) is dropped from the year average but counted for the
SE.** `attempts.rs:29-63` (`families`): heads are exams without `parent_id`; a resit is attached
only to its direct parent if that parent is a head, and becomes an orphan family only when the
parent id is missing. So exam C with `parent_id` B, where B has `parent_id` A, is in no family:
it falls out of `year_average`, `best_attempt` and `trend`. `resolve_best_attempts`
(`attempts.rs:126-129`) keys families by `parent_id`, so C forms its own family `year/B` and
counts in `se_average`. A self-parent (`parent_id == id`) is likewise in no family. Validate
checks only that the parent exists (`validate.rs:1223-1227`). Fix: resolve the root (follow
`parent_id` with a cycle guard) in one helper used by both, and let validate report chains and
self-parents.

**m4. `histogram` can panic, and the WASM doc says nothing can.**
`stats.rs:55-63`: any `step` other than 0,5 gets the whole-grade bins (`start` 0,5, 10 bins) but
the width `(step * 10.0) as i64`; for `step < 0.1` the width is 0 and `div_euclid(0)` panics;
`step` 0,25 silently gives width 2 with 10 bins. The WASM `histogram` entry
(`crates/maatwerk-grades-wasm/src/lib.rs:180-183`) passes the step straight from JSON, and
`call` is documented "Never panics on bad input" (`lib.rs:274`). A panic in wasm32 traps: the UI
gets a `RuntimeError`, and the name and argument buffers allocated in `core.ts:47-49` are never
freed. Today the UI passes only 0,5 and 1. Fix: take an enum (`Half`/`Whole`) or return an error
for any other step; add `("histogram", [[5.0], 0.05])` to
`every_function_answers_without_panicking`.

**m5. The WASM `alloc` can hand out a null pointer.** `abi.rs:17-20` returns
`std::alloc::alloc(..)` unchecked; on out-of-memory that is null, and `call` (`abi.rs:52-54`)
then copies the reply to address 0, and `core.ts:41` writes the arguments there: in wasm linear
memory this silently overwrites memory instead of failing. Only under memory exhaustion (a very
large batch such as `examResultsMany` on a big school). Fix: `if ptr.is_null() {
std::alloc::handle_alloc_error(layout) }`. Related: the crate opts out of the workspace lints
entirely (`Cargo.toml` comment), so `unsafe` is allowed in `lib.rs` too; a crate-level
`#![deny(unsafe_code)]` with `#[allow(unsafe_code)]` on `mod abi` keeps the stated boundary
enforced.

**m6. Read-only CLI commands create the data folder when the path does not exist.**
`numbers` (`stats.rs:54`), `rubric check` on a folder (`rubric.rs:107`), `admin reset-pin`
(`data.rs:84`) and `render-serve` (`render_serve.rs:37`) go through `Storage::open` or
`DataDir::open`, which calls `std::fs::create_dir_all` (`maatwerk-core/src/paths.rs:139`). A
mistyped `maatwerk-cli admin reset-pin <shared>\dta` creates an empty folder in the shared
(synced) location and then reports "Geen beheerder gevonden". `numbers` and `rubric check` are
documented as "Reads only". Fix: in the CLI, refuse a path that is not an existing directory
before opening storage.

**m7. An overwritten grade is not range-checked anywhere outside the UI input.**
`model.rs:263-269` reads `cijfer` as any JSON number; `grade.rs:215` uses it as the grade
(`cijfer.map(round1)`), so a stored 65 (for 6,5) or 0 counts in every average and statistic.
The score grid refuses input outside 1,0-10,0 (`ui/src/screens/scores/group-grid.ts:365`), but
validate has no check on `overrides` (only the key-shape check at `validate.rs:1318`). Fix:
let Gegevenscontrole warn on an override outside 1-10 (core, other chunk); whether the crate
should ignore such a value is a user decision.

**m8. `se_average` may take the weight and PTA flag from a same-id test of another year.**
`averages.rs:42-51`: the parent of a resit is searched in all years' exams; if none is in the
resit's own year it falls back to the first match from any year (`.unwrap_or(first)`), while
`resolve_best_attempts` treats ids in different years as different tests (`attempts.rs:125`).
Only matters when the original was deleted and an exam with the same id exists in another year
(the fixture's ids carry the year, so it is rare). Fix: no fallback; an orphan resit uses its own
weight, as decision 9 says for the year average.

**m9. Some CLI output prints data-derived text without escaping control characters.**
Review 18 n1 introduced `plain()` (`main.rs:174-189`) for names from the data, and
`validate-data` uses it. `rubric check` prints `naam`, the file name, category ids and error
texts that embed `naam` unescaped (`rubric.rs:123-149`); `assignment check` prints diagnostic
messages, vraag labels and answers from the opdracht unescaped (`assignment.rs:135-173`). A
crafted rubric name or opdracht can move the cursor or recolour the terminal. Fix: route these
through `plain()`.

**m10. `resolve_best_attempts` and `se_average` are quadratic with allocations in the inner
loop.** `attempts.rs:130-152`: `keys.contains` is linear per entry; for every key the
`family_key` `String` is rebuilt for every entry (`format!` K x N times); `history[best].grade()`
recomputes a full `calc_results` on every comparison. `averages.rs:43` scans all exams per
entry. `vak_numbers` calls this per student over all years, so on the `school` fixture this is
tens of thousands of allocations per student. Not a problem at today's sizes, but cheap to fix:
compute each entry's key and grade once, group with a `HashMap`, index exams by id.

**m11. `tools/notices/generate.mjs` breaks on a repository path with spaces or non-ASCII
characters.** Line 15: `new URL('../../', import.meta.url).pathname.replace(...)` keeps
percent-encoding (`C:/Users/J%C3%B6rg/...`, `%20`), so every `readFileSync` and the
`cargo about` cwd fail. The other tools use `fileURLToPath`. Fix:
`const ROOT = fileURLToPath(new URL('../../', import.meta.url));`.

### Nits

**n1.** `grade.rs:180`: `&& !exam.is_po()` is always true there (POs returned at line 150).

**n2.** `crates/maatwerk-cli/Cargo.toml` description lists "validate-data, encrypt/decrypt,
assignment check/render"; it misses `stats`, `numbers`, `rubric check`, `render-serve`,
`typst compile`, `admin reset-pin`. `main.rs:46` is one 180-character usage line.
`typst compile` has no time limit (the `assignment` commands do); `render-serve` batch answers
drop the warnings (`render_serve.rs:240`).

**n3.** `tools/numbers-golden.mjs:35` deletes the committed golden before `cargo build` runs;
a failed build leaves it deleted (git restores it) and the temp folder is not removed on failure
(no `try/finally`). `numbers-golden.mjs:69-74` and `numbers-parity.mjs:40-45` hard-code
`target/debug`, so they run a stale binary when `CARGO_TARGET_DIR` is set.

**n4.** `tools/fixtures/generate.mjs:716-717`: "The previous year has the same students one
jaarlaag lower", but `makeStudents(p, r)` is called again per year with the advancing PRNG, so
the same student number gets a different name and geslacht in 2024-2025. Harmless (synthetic),
but changing it moves the manifest and goldens, so fix the comment instead.

**n5.** `tools/perf/measure.mjs:8-9` and `editor.mjs:11` still say "the school fixture
(migrated to v2)"; the fixture is v3 and nothing migrates any more.

**n6.** `tools/notices/generate.mjs:57` and `:61` repeat the same comment; the npm list is sorted
with `localeCompare` (`:91`, `:150`), whose order depends on the machine's locale, which `--check`
on CI then compares byte for byte.

**n7.** `rapport.rs:151-160`: `advice_bracket(_, 0.0, _)` computes NaN and returns `Hoog`;
callers only pass a category with a maximum, but `None` or `Laag` would be the safer answer.
`rubric.rs:410`: `line_valid` accepts values within 1e-6 of a tenth (0,1000001 counts as a line
of 0,1000001, not 0,1); harmless with `lines_sum`'s `clean`, but the rule says "at most one
decimal".

## Test coverage

**maatwerk-grades.** Strong. Every table of spec sections 2-3 and every decision with an
example (1-29) has a named unit test (`the_approved_*`); `exact_halves_round_up_for_every_score`
sweeps the rounding fix; `reference_goldens.rs` pins grade sweep, results, attempts, best-grade
map, averages, statistics, grade groups, boxplot, histogram and question analysis to the
reference with each deviation named; `shown_averages.rs` runs 3000+ weighted averages and 200
groups under all six formats against exact integer results. Gaps: no test of `trend` under a
non-default format (M1), of a diagnostic test with weging (m2), of resit chains (m3), of
`histogram` with another step (m4), of an out-of-range override (m7), of `se_average` with a
parent only in another year (m8). Nothing time-dependent or flaky.

**maatwerk-grades-wasm.** The dispatcher is tested natively: argument padding, nulls from the
UI, batch forms equal to one-by-one, and a smoke test that every function answers. The ABI itself
(`abi.rs`) is only exercised through the UI's vitest run (`ui/src/domain/core.test.ts`,
`grades-batch.test.ts`), which is the Rust-vs-WASM parity check ADR-0011 asks for. Missing: the
panic case in m4.

**maatwerk-cli.** End-to-end tests for `typst compile`, `assignment check/render/export-lib`,
`admin reset-pin` on an encrypted folder, and `stats`/`numbers` (including "writes nothing" and
an encrypted folder); argument parsing is unit-tested for every command. No end-to-end test for
`validate-data`, `rubric check`, `decrypt`/`encrypt` (their core functions are tested in core,
and CI runs `encrypt` and `validate-data` on the fixture) or `render-serve` (used by the
catalogue e2e). No test for a non-existent data path (m6).

**tools.** `generate.test.mjs` pins both fixtures to `manifest.json` and the Rust opdracht
fixtures to the generator; `shown-averages.test.mjs` keeps the generated test set current;
`spdx.test.mjs` covers the licence-expression parser. `numbers-golden.mjs` output is checked by
`maatwerk-core/tests/numbers_golden.rs` and `ui/tests/numbers-golden.test.ts`. The perf and
notices scripts have no tests (notices has `--check` in CI).

## Files over ~500 lines

- `crates/maatwerk-grades/src/grade.rs`: 829 (about 310 code, 520 tests). Worth a split: move
  the tests to `grade/tests.rs` as `rubric.rs` already does; no logic change.
- `crates/maatwerk-grades-wasm/src/lib.rs`: 529 (about 280 code, 250 tests). Optional, same
  pattern; the `dispatch` match is long but flat and readable.
- `crates/maatwerk-grades/tests/reference_goldens.rs`: 516. A test file of independent cases;
  no split needed.
- `tools/fixtures/generate.mjs`: 784. Mostly data lists and one function per file kind; a split
  would not help, and any reordering risks the byte-identical manifest.
- `crates/maatwerk-grades/tests/data/shown_averages.json`: 7454, generated; not applicable.

# Review 1.0, chunk 03: Typst service, opdrachten, PDF merge and outputs

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `335717c`.

Scope: `crates/maatwerk-core/src/typst_svc/` (all files), `assignment.rs` and
`assignment/tests.rs`, `opdracht_images.rs`, `pdf_merge.rs`, `outputs.rs`, `rapporten.rs`, and
the integration tests `crates/maatwerk-core/tests/typst_*.rs`.

Read: `CLAUDE.md`; ADR-0002 sections 5 and 12 (Typst service, editor watchdog), ADR-0009 item 4,
ADR-0012 (which files stay plain); `docs/reviews/security-1.0.md` (findings and the fix table,
m3 in particular) and commit `1997591`; quirks T4, T23, T24, T30. Every non-test line of
`typst_svc/{mod,compile,rapport,batch,opdracht,project,world,diagnostics,vragen,fonts}.rs`, the
non-test part of `editor.rs` (lines 1-860) and the head of `ide.rs`; `assignment.rs`,
`opdracht_images.rs`, `pdf_merge.rs`, `outputs.rs`, `rapporten.rs` in full (unit tests skimmed
by name); the integration tests by name and in part. Traced into `src-tauri/src/render.rs`,
`editor.rs`, `opdrachten.rs`, `commands.rs` (`blocking`), `ui/src/screens/opdrachten/preview.ts`,
`ui/src/modals/editor.ts`, `maatwerk-grades/src/rapport.rs` and `rapport.typ` where a call led
there. No code was changed and no checks were run.

## Summary

The Typst service is in good shape. The sandbox is tight: one `World` per compile, mounts
resolved through `canonicalize` plus a prefix check (links and junctions out are refused, with
tests), `..` and drive prefixes refused, packages only from the embedded set, no machine paths
in diagnostics. Batch failures are collected per opdracht (T23), the merge streams in job order
and a panic in one job is caught. The rapport template only formats numbers the grade crate
already rounded (`class_question` rounds `class_avg`; `fmt1` re-rounds a one-decimal value). The
security fix for m3 is in place on every non-editor render path (`limited` in `rapport.rs` and
`opdracht.rs`, hence every batch job), and `project_files` with `may_update` is called
consistently from all three callers.

I found no blocker and no major. The main point is that the m3 fix bounds the wait but not the
cost: every render given up on leaves a thread at full CPU until the app quits, with no cap
(the editor's watchdog has one for exactly this reason), and two of the triggering paths run
without the teacher asking for a render. The time-out message itself has two runs of ten spaces
in it. The other minors are smaller gaps at the edges: reads that the new 65 MiB cap does not
cover, three separate time-limit helpers, a non-atomic image overwrite, and docs that no longer
match the code.

## Findings

### Blockers

None.

### Majors

None.

### Minors

**m1. Renders given up on after 120 s pile up without a limit (security m3 fix incomplete).**
`typst_svc/compile.rs:123-154` (`within_time_limit`) spawns a fresh `maatwerk-render` thread per
render and, on a time-out, leaves it running ("Typst cannot stop a compile"). Nothing counts
those threads. The editor's own watchdog does (`editor.rs:52-54`, `MAX_ABANDONED = 2`, "so a
document that always times out cannot pile up threads"); this path has no equivalent. Paths that
reach it:

- the Opdrachten tab preview renders the selected card on selection
  (`ui/src/screens/opdrachten/preview.ts:69` -> `render_assignment_svg` ->
  `render_assignment_svg_pages` -> `limited`). Clicking a looping opdracht, another card and
  back again leaves one more spinning thread each time;
- the AI preview (`ui/src/modals/editor.ts:191`) renders model output the same way;
- a batch: each worker that picks up a job of a looping opdracht before the first failure is
  recorded leaves its own thread (up to `batch_workers()` = 4 per looping opdracht);
- a rapport whose eval'd text loops: one thread per attempt.

Before the fix such a render held a blocking thread for ever; now it holds one for ever and the
UI is free again, so the teacher retries, which makes it worse. The message says the render "is
afgebroken", which it is not: the CPU stays at 100 % per thread until Maatwerk is closed. Fix:
count live render threads (an `Arc` strong count, as `Shared::alive` in the editor) and, above a
small cap, refuse a new render at once with a message that a previous render is still running
and that restarting Maatwerk stops it; say the same in `render_timeout_message`. A test with an
injectable limit (see m8) can pin the cap.

**m2. The render time-out message contains two runs of ten spaces.**
`typst_svc/compile.rs:93` is one 206-character line; the string literal reads
`...Waarschijnlijk staat er een          lus in een tekst ... (bijvoorbeeld een observatie, het
leeradvies of de          opdracht).` (checked with `od -c`). It looks like the line
continuations (`\` at the end of each line) were lost in an edit. The text reaches the teacher
through `CommandError::typst(e.to_text())` (`src-tauri/src/render.rs:164` and the other render
commands) and the batch failure text; wherever errors keep whitespace the gaps show. The unit
test checks only `starts_with("Het rapport duurde langer dan 120")`, so it passes. Fix: restore
`\` continuations as in `editor.rs:409-410` and assert the whole message in the test.

**m3. The new 65 MiB read cap does not cover the Typst World or pasted images.**
Commit `1997591` caps reads in `storage/atomic`, but `world.rs:340` (`load_mounted`) reads any
file of the mounted opdracht folder or `afbeeldingen/` with a plain `std::fs::read`, without a
size check, and the rapport watermark check (`rapport.rs:56`, 5 MiB) is the only cap on that
side. A multi-GB file in an opdracht folder that the opdracht reads (`read`, `image`) is loaded
whole on every PC that previews or prints it. Separately, `opdracht_images::store`
(`opdracht_images.rs:174-213`) has no size check: `MAX_IMAGE_BYTES` (25 MiB) is enforced only in
`import_file` (`:241`), not for a pasted image (`src-tauri/src/opdrachten.rs:113-116`,
`save_opdracht_image`) or the AI's images (`ai/apply.rs:140,173`). Fix: in `load_mounted`, check
`Fingerprint`'s length (already read before the read) against a limit and return
`FileError::Other`; move the `MAX_IMAGE_BYTES` check into `store`.

**m4. Three time-limit helpers; the older one reports a panic as a time-out.**
`assignment.rs:293-331` (`with_time_limit`, `with_time_limit_or`, used by the CLI and
`ai/check.rs:30`, `ai/guard.rs:45`), `compile.rs:123` (`within_time_limit`) and the editor
watchdog each run work on a thread and give up after a limit. In `with_time_limit_or` a panic in
`work` drops the sender, `recv_timeout` returns `Disconnected` and the function returns `None`
(`:324`), which the callers report as a time-out (`maatwerk-cli/src/assignment.rs:117,218`:
`timed_out(...)`). `within_time_limit` re-raises the panic instead. Fix: one helper in
`compile.rs` with the optional `stop` callback, re-raising panics, used by all three (the cap of
m1 then applies to the AI check too).

**m5. Overwriting an opdracht image deletes the old file before the new one is written.**
`opdracht_images.rs:200-205`: with `overwrite`, every file with the same stem is deleted, then
the new one is written with `Expect::Any`. If that write fails (OneDrive holding the folder, disk
full, the 65 MiB cap), the old image is gone and the opdracht no longer compiles on any PC. Fix:
write the new file first, then delete only the others (a different extension); a same-name
overwrite needs no delete at all.

**m6. Docs disagree with the code on time limits and batch memory.**
The brief for this review mentions an ADR-0006 amendment on render time limits; there is none
(`grep -rn "120 s\|time limit" docs/adr/` finds only the editor and AI items). ADR-0009 item 4
(`docs/adr/0009-ai-integration.md:76-78`) still says the headless `check`/`render` "have no time
limit yet" (they have had `with_time_limit` since step 9 m3, and the AI check uses it).
ADR-0002 (`0002-target-architecture.md:162-164`) says a class batch "holds every compiled
document until the merge"; it merges as jobs finish since backlog 5b n2 (`batch.rs:3-6`). Also
undocumented: the editor limit is an admin setting up to 300 s, the print limit a fixed 120 s,
so an opdracht that compiles in 150 s under a raised editor limit previews but cannot be printed.
Fix: record the 120 s limit, its scope and the residual (m1) in ADR-0002 section 12 or ADR-0006,
and correct the two stale sentences.

**m7. A read-only session sees an unchanged old `lib.typ` as "changed by the teacher".**
`project.rs:190-202`: with `may_update == false`, an unchanged copy of an older release falls
through to `Some(_) => ProjectFileState::Outdated`, whose doc (`:127`) is "Changed by the
teacher, and a newer bundled version exists". Same for a read-only app (`:196-198`). A teacher
opening another vak's opdracht (step 55a.3) gets the outdated warning with "Bekijk verschillen"
on a file nobody edited. Fix: either a separate state (`OldRelease`) or fix the doc and the UI
text so they do not claim a teacher change; a test with `may_update = false` on an old release
(none today besides the write path).

**m8. The m3 fix is tested only through a sleeping closure.**
`compile.rs:222-255` tests `within_time_limit` with `thread::sleep`; nothing renders a looping
Typst text through `limited`, `render_rapport_pdf` or `name_eval_field_limited` (the path that
returns `err` unchanged after a time-out, `rapport.rs:293-300`). `RENDER_TIME_LIMIT` is a
`const`, so such a test would take 120 s. Fix: pass the limit in (a `pub(crate)` variant with a
`Duration`, or a test-only override) and test a `#for i in range(100000000) {}` leeradvies and
opdracht with a 200 ms limit, including the message (m2) and, after m1, the cap.

### Nits

**n1. Public items without users outside their module.** Re-exported from `typst_svc/mod.rs`
with no user outside `typst_svc` (grep of `src-tauri`, `crates/`): `FAILURE_SEPARATOR` (the UI
keeps its own copy, `ui/src/modals/opdrachten-genereren/failures.ts:15`), `batch_workers`,
`compile_svg_pages`, `timeout_message`, `DEFAULT_DEBOUNCE`, `SessionFactory`, `PageUpdate`,
`check_project_files` (tests and docs only). Also `pdf_merge::pdf_merge` and `MergePart` (tests
only), `outputs::clean_name_part`, `opdracht_images::thumbnail_data_url`. In the private
`compile` module, `RENDER_TIME_LIMIT`, `limited`, `timed_out`, `is_timed_out`,
`within_time_limit` and `render_timeout_message` are `pub` but not re-exported: `pub(crate)`
says what they are.

**n2. Lines over 100 columns.** `compile.rs:93` (206, see m2), `compile.rs:122` (146),
`world.rs:38` (138), `outputs.rs:5` (107), `batch.rs:502` (113). rustfmt does not wrap comments
or string literals, so `cargo fmt --check` does not catch them.

**n3. A very wide image makes a very large thumbnail.** `opdracht_images.rs:405-410`: a
16 384 x 1 image (inside `MAX_DIMENSION`) is resized to 786 432 x 48 px, about 150 MB of RGBA,
to show a 48 px high thumbnail. Clamp the width (e.g. to 10 x the height) or return `None`.

**n4. `vragen` can total an infinite or NaN punten.** `vragen.rs:141` accepts any
`Value::Float`, so `punten: calc.inf` makes the editor's `total_punten` infinite;
`assignment.rs:277` filters `is_finite` for the CLI report only. Filter in `number` instead.

**n5. Naming the failing text evicts after every compile.** `name_eval_field`
(`rapport.rs:303-321`) compiles each distinct teacher text on a render thread that does not
defer eviction, so a failed rapport with 100 texts ages an open editor's cache 100 steps (the
concern of review 8a m2). Wrap it in `deferring_eviction` and evict once at the end.

**n6. `with_extension` for a file without extension.** `assignment.rs:408-411` makes
`name..maatwerk-tmp` for a package file without an extension (e.g. a `LICENSE`). Harmless;
`format!("{}.maatwerk-tmp", file_name)` is simpler.

## Test coverage

**Typst service.** Goldens for every rapport kind (toets, total, PO, rubric) and every opdracht
mode, SVG previews and batches (duplex, answer key, job order with 1-4 workers); determinism
with a fixed clock; the sandbox (images visible, `..`, drive prefixes, junction to another
opdracht, mount outside its boundary, packages); tofu warnings; teacher-text errors named (T26,
T27, 5a m3). The editor has thorough tests for generations, staleness, the watchdog, restart and
queries. Missing: the m3 paths (m8); `project_files` with `may_update = false` (m7);
`find_ignoring_case` with a non-ASCII name differing in case (`Ë` vs `ë`: `to_lowercase`
handles it, a test would pin it; the ambiguous case is covered).

**Flaky or costly tests.** The editor watchdog tests (`editor.rs:1436-1530`) use a 400 ms limit
that also covers the opening compile in unoptimised Typst, and their `SLOW` text
(`range(50000000)`, `:1373`) keeps running on an abandoned thread through the rest of the test
binary, as does the 2 s sleep in `compile.rs:227`. On a busy runner this slows the other timing
tests. Consider a smaller `SLOW` that still exceeds 400 ms, or a loop that checks a stop flag.

**Outputs, merge, images, rapporten.** `outputs` covers names, IDs, print copies (unique
names, OS path, long names) and what may be opened; `pdf_merge` covers duplex padding, dropped
catalogs and an unreadable part; `opdracht_images` covers name cleaning, store/overwrite/copy/
delete, the import size cap, thumbnails and their limits, and collation; `rapporten` covers
usage, cleanup (older years only, gast, read-only) and links. Missing: an overwrite whose write
fails (m5); a pasted image over 25 MiB (m3); stale run folders in `OutputStore::open`.

## Files over ~500 lines

- `crates/maatwerk-core/src/typst_svc/editor.rs`: 1557 (about 860 code, 700 tests). Worth a
  split: the tests to `editor/tests.rs`, and the `LiveEditor` threading (`:417-860`) apart from
  `EditorSession` (`:150-415`); both halves are coherent on their own.
- `crates/maatwerk-core/src/typst_svc/world.rs`: 772 (about 560 code, 210 tests). Optional: the
  tests to `world/tests.rs`; `find_ignoring_case` and `list_files` could live in a small
  `fs_lookup` module, as `rapport.rs` uses the former too.
- `crates/maatwerk-core/src/opdracht_images.rs`: 727 (about 465 code, 260 tests). Optional:
  thumbnails and `nl_compare` are independent of the folder logic.
- `crates/maatwerk-core/src/outputs.rs`: 579 (about 330 code, 250 tests). No split needed.
- `crates/maatwerk-core/src/typst_svc/batch.rs`: 547 (about 340 code, 200 tests). No split
  needed.
- `crates/maatwerk-core/tests/typst_rapport.rs`: 773 and `tests/typst_opdracht.rs`: 753.
  Independent test cases with shared helpers; no split needed.

## Seen outside scope

- `src-tauri/src/render.rs:339-345`: `plain_mode_note` (two file reads, a rights check and maybe
  a write) runs once per batch job, not once per distinct opdracht; a class batch of 30 students
  reads the same `main.typ`/`lib.typ` 30 times before the first compile.

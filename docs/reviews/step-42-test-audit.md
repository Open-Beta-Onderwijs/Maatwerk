# Step 42: audit of tests that no longer test anything

User request (2026-11-29): find tests made obsolete by later features or restrictions, remove
them, and report. Three read-only subagents swept the e2e specs, the Vitest units and the Rust
tests; every finding below was checked by grep before acting. "Done" names the commit.

## Summary

The suite was in better shape than feared: no permanent `skip`/`fixme`, no test without an
assertion that should have one, and every selector the e2e specs use still exists (each apparent
miss is built at runtime). What it found: tests of code nothing calls any more (section 1),
assertions that the app changed under so they could no longer fail (2), checks that accepted any
error (3), old data shapes and folder names (4), and tests of the mock instead of the app (5).

Counts: cargo test 799 -> 802 (3 dead tests out, 6 command/CLI tests in), Vitest 1014 -> 1008,
e2e chromium 450 -> 452.

## 1. Tests of dead code, removed with the code

| Test                                      | Dead code                         | Why dead                                 | Commit    |
| ----------------------------------------- | --------------------------------- | ---------------------------------------- | --------- |
| `exam-info.test.ts` "the points line…"    | `pointsLine`                      | card redesign F-27 (`646100e`)           | `4f9fe2e` |
| `exam-info.test.ts` (2 lines)             | `testKindToken`, `cssToken`       | `kindColor` went in 29c (`ca1dc5c`)      | `4f9fe2e` |
| `po.test.ts` (2 lines)                    | `rubricLine`                      | card redesign (`646100e`)                | `4f9fe2e` |
| `rubric.test.ts` "PO grade (decision 16)" | TS `poGrade`                      | never called; Rust tests the rule        | `4f9fe2e` |
| `grade-colors.test.ts` (2 tests)          | `pctBarColor`, `rttiPctCellColor` | callers went in 29b (`1a3ab76`)          | `4f9fe2e` |
| `tests/store/year-average.test.ts`        | `Store.studentYearAverage`        | Profiel uses the Rust numbers since 38.5 | `4f9fe2e` |
| `overview.test.ts` (as expected value)    | TS `meanOfAverages`               | only the test used it; now a literal     | `4f9fe2e` |
| `lib.rs` 3 tests                          | `greeting`                        | the step 0 hello-world bootstrap         | `88645ff` |

**Not removed, needs your OK (grades crate rule):** `maatwerk-grades` `po_points` / `PoPoints`
(its test and the WASM `poPoints` entry are its only users), `GRADE_GROUP_LABELS` (Rust never
uses it; the UI has its own copy in `ui/src/utils/grades.ts`), and the WASM dispatch entries
`poGrade`, `meanOfAverages`, `classQuestion` that no UI code calls any more. Options: delete them,
or (for `GRADE_GROUP_LABELS`) export it through WASM and drop the TS copy.

**Kept, your call:** `Role::as_string` (only its test), `ai::workspace::read_baseline` (only its
test; delete unless restart recovery is planned), `KeyFile::rotate` (only its test; ADR-0012
mentions rotation). Also ~18 dead UI exports without tests (`formRow`, `toggleTick`, `skelPill`,
`gradePillHtml`, `store.js` `getGroupsByJaarlaag`, …): a cleanup for step 43 or 44.

## 2. Assertions that could no longer fail (rewritten)

All in `dca14b2` unless noted.

- **U7 (`quirks.spec.ts`)** checked `data-x` on `#f-ukleur`, which since step 28 is a radiogroup
  `div`; the colour sits on a child swatch's `data-ring`. Now checks the swatch.
- **Card search (`cards.spec.ts`)** proved "computed once" by counting reads, but since step 38
  the numbers come from `vakNumbers`, which it did not count.
- **Read-only year change (`shell.spec.ts`)** picked `.first()` year = the year already shown
  (one year in the fixture): a no-op that could never toast. Now a real second year.
- **Footer primary (`dialog.spec.ts`)** returned early for modals without a primary button
  (20 of the views): they are now listed and asserted to have none.
- **Locked rows (`rights.spec.ts`)**: Delete on a locked row was tested on empty rows, so it had
  nothing to remove. The row now holds a colleague's score; paste and cut added (`f4810c3`).
- `toMatchObject({})` / `objectContaining({})` (always true) replaced by the stored value;
  "labels in a row" and "cards below a stack" now fail if their elements are missing.
- Gast write list did not include the step 41 `saveExamFamily` or the opdracht folder and image
  writes.

## 3. Errors accepted without the reason

- The opdracht sandbox tests (review 10 n7) passed on **any** failure, a syntax error included.
  Each case now pins its refusal: access denied, would escape the project root, package not found
  (`88645ff`).
- **Suspected, not changed:** `is_err()` where a specific refusal matters in `locks/tests.rs:269`,
  `migrate/legacy_ids_tests.rs:243,246`, `migrate/devtools.rs:299,300,305`,
  `storage/key_copies.rs:217,255`, `auth/tests.rs:214,367`, `snapshots/tests.rs:322-341`,
  `rubrics/tests.rs:451`. Worth pinning in 42b.

## 4. Old data shapes and names

- Migration summary fixture was v1 -> v2 (refused since step 39): now v3 -> v4 (`4f9fe2e`).
- Snapshot contents and the watcher's ignore list tested only the v2 `fotos/`, never the v3
  `afbeeldingen/` (`88645ff`).
- CLI `admin reset-pin` was tested on a plain v3 folder only; now also on an encrypted one
  (`087c96e`).
- **Question for you:** plain-only Rust tests (C19 stamps on plain JSON, invalid-UTF-8 and garbage
  file handling, `cross_process.rs`) cover a path only the CLI still reaches (it opens unmigrated
  copies). Keep them while the CLI reads v3 (recommended), or drop them with v3 reading at 1.0?
- **Kept:** the v1 bare-array students shape in `domain/v2.ts` (and its tests): validation reports
  it, but removing the tolerance is a data-format change, so not without you.
- `tests/golden/logic/display.json` is read by no behaviour test (only a structure check): wire
  it to the format functions or delete it (42b).

## 5. Tests of the mock instead of the app

- "A removed secretaris loses the role at the next write" wrote through the mock only; now goes
  through the grid (all groups locked, nothing stored); the core rule is in
  `rights/tests.rs` (`dca14b2`).
- `ui/src/domain/rights.test.ts` mostly tests the mock's copy of the core rule (kept: the e2e
  rights tests rely on it); relabelled, and `editableStudents`, the app's own lock, got a test.
- The direct mock-write refusals in `rights.spec.ts` and `gast.spec.ts` stay, labelled as "the
  mock mirrors the core".
- Removed: MockApi "implements every ported method" (the compiler checks `implements`).

## 6. Duplicates kept on purpose

Several Vitest files re-test Rust rules through WASM (`statistics.test.ts` shown averages,
`tests/domain/grades.test.ts` golden sweep, PO grading in `po.test.ts`). They are weaker than the
Rust tests but do test the WASM bridge and argument passing (review 19 m9); kept. Trimming them to
one round trip per function is possible but saves little.

## 7. Timing (step 42.1)

Fixed waits and click retries replaced by signals (`0b896d1`). Kept with a reason: waits that
prove "nothing happens" on paths with app timers (`dialog.spec.ts` scroll and reload notice,
`quirks.spec.ts` file drop, `real-pdf.spec.ts`, visual `SETTLE`). The two flaky suspects ran
20x each without a failure; Rust timing tests that remain (watcher 3-10 s windows, AI fake CLI,
editor close-during-compile) are listed in the Rust audit for 42b.

## 8. Step 42b

**Your answers (2026-11-29), done:** `po_points`/`PoPoints` and the WASM entries `poPoints`,
`poGrade`, `meanOfAverages`, `classQuestion` removed, `GRADE_GROUP_LABELS` reaches the UI through
WASM (`gradeGroupLabels`, the TS copy is gone) (`d252ce2`); `Role::as_string` and
`read_baseline` removed, with the `baseline.json` write nothing read (`a6effca`); the v1
bare-array students file is refused like any unknown shape, in the UI and the numbers loader
(`06a5026`); `display.json` is tested against `formatGrade`, `isFail` and the grade groups, with
the two decided differences listed (8,65 exact half-up, decision 3; `≥8`, step 19) (`3db3d47`).
Kept as you said: `KeyFile::rotate`, the plain-v3 Rust tests.

**Section 3's suspected `is_err()`:** all 15 pinned to their message (`68c3ca1`). Each was the
intended refusal; none hid another error.

**CI failures of 42a**, fixed in `d3b2d79`: the command tests sent IPC from the Windows origin on
macOS and Linux, which the ACL refused as remote (they never ran there); the parallel T23 batch
test asserted job 0, but a job that starts after another of its opdracht failed is skipped, so
the reported job is the lowest one that *ran* (doc corrected); the thumbnail cache test read a
process-global counter that a parallel test also moved (41 m6, 41b; now per thread).

**Review test gaps:** 13 n9, 14 m4 (footer left group, U12), 19 m9 (reference goldens pin the
decided values instead of a tolerance), 20 m6 (all five), 26-28 m8 (the CSV row checks moved to
`domain/groups.ts` and the examples run through them), 29 m7, 33 m4, 34 m6, 35-36 n4 (the mock
now reads ids and the presence folder as the core; its tests failed first), 7c m5, 6b m3 (the
real PDF through the scheme URL under the app's connect-src). Obsolete: 33 m4's "PO
Verzamelkaart does nothing" (step 37 gave it the verzameloverzicht).

**Left, with the reason:** U15 and unit tests of `dialog.ts` need a DOM in Vitest (jsdom, your
call); 34 m6's last point (move the Opdrachten filter predicates next to `filterObservaties`) is a
refactor for step 43; 19 m9's screen wiring is covered since step 38 by `numbers-parity` (the
screens show Rust's numbers).

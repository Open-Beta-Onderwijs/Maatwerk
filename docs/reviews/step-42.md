# Review: step 42, tests and CI hygiene (42a + 42b)

Reviewer: fresh-context subagent, 2026-11-29. Scope: `git diff step-41b..HEAD` (40 commits up to
`6d13ff6`; `c449e6f` version bump and `a59dc40` audit formatting landed during the review and were
looked at too). Checked against the code, not the audit report or commit messages. CI evidence:
GitHub run 46276383890 (`6d13ff6`), still running for macOS when this was written.

## Summary

The dead-code removal is clean (no callers left anywhere, including docs code, mock and
bindings), the grades crate changed only by the OK'd removal plus the label export, the v1
students shape is gone from both readers, and the security claim about the Typst sandbox on Unix
holds. Most new tests can fail when the behaviour breaks. However, two new e2e tests break the
WebKit CI jobs (one blocker), and the CSV refactor changed what the teacher sees in the skip
toasts (one major). The rest are small mock drifts, one vacuous assertion and a few timing risks.

Counts: 1 blocker, 1 major, 7 minor, 8 nits.

## Blocker

### B1. The score-modal stage tests fail on WebKit: CI red on Linux (and macOS)

`ui/e2e/perceived-speed.spec.ts:173-186` (`holdableIdle`). The init script runs
`const real = window.requestIdleCallback.bind(window)`. WebKit has no `requestIdleCallback`, so
the script throws before `__holdIdle` is defined. CI run 46276383890, job "Build and test
(Linux)", `npm run test:e2e:webkit`: 2 failed, 465 passed:

```
[webkit] › e2e/perceived-speed.spec.ts:208:3 › … a colleague change to a group still waiting …
[webkit] › e2e/perceived-speed.spec.ts:242:3 › … closing while a group waits, then another exam …
Error: page.evaluate: TypeError: window.__holdIdle is not a function.
```

The macOS job runs the same WebKit suite. Even if the script did not throw, holding
`requestIdleCallback` would not hold anything on WebKit: `ui/src/utils/idle.ts:17` falls back to
`setTimeout` when the function is missing. So these are the third platform-dependent test
assumption to reach CI in this step (after `APP_ORIGIN` and the sandbox reason).

Fix: have the init script install a `requestIdleCallback`/`cancelIdleCallback` pair when none
exists (backed by `setTimeout`, so `idle.ts` takes the idle path and the hold applies), or skip
the two tests on WebKit with a reason. Then re-run the WebKit suites before the merge.

## Major

### M1. The group CSV skip toasts now show `&quot;` literally

`ui/src/modals/groep-edit.js:564` and `:649`: `toast(escHtml(message), 'error')`. `toast`
(`ui/src/app.js:405-408`) sets `el.textContent`, so it needs no escaping. Before the refactor, only
the interpolated values went through `escHtml`. The literal quotes in the template stayed `"`. Now
the whole message is escaped, so the three common skip messages from `groupsFromCsvRows`
(`ui/src/domain/groups.ts:151-161`, e.g. `ongeldige Schoolsoort "Mavo2"`) show as
`ongeldige Schoolsoort &quot;Mavo2&quot;`. A name with `&` or `<` shows as `&amp;`/`&lt;`, which
the old code already got wrong. The refactor was meant to keep behaviour the same. No test covers
the toast (the Vitest tests check `skipped`, no e2e covers the import's skip path).

Fix: `toast(message, 'error')` in both places (textContent already makes it safe). Add an e2e or
DOM test that imports a CSV with a bad Schoolsoort and checks the toast text.

## Minor

### m1. The mock numbers still read the v1 bare-array students file

`ui/src/bridge/mock/mock-numbers.ts:159-163` still accepts `Array.isArray(file) ? file : …`.
Core `load_students` (`crates/maatwerk-core/src/numbers/load.rs:139`) now returns no students for
that shape. `vakNumbers` is described as "`maatwerk_core::numbers::vak_numbers`", so mock and core
now disagree. Fix: read only `file?.students` and add the same case to a mock test.

### m2. The mock's bestuur check looks up the path's vak, not the role's

`ui/src/bridge/mock/mock-api.ts:1161-1165`: the role compare is now case-insensitive, but
`bestuurOf(this.schoolJson(), vak)` uses the vak from the score path. The core checks membership
for the session's vak (`rights.rs:141-142`, `role_allowed`) and only then compares it to the path
case-insensitively (`rights.rs:214`). So with `scores/NAT/…` and role `bestuur:nat`, the core
allows the write and the mock falls through to the teacher rules. Also, `role.toLowerCase()`
accepts `Bestuur:nat`, which `Role::parse` refuses. Fix: take the vak from the role
(`role.slice('bestuur:'.length)`), look it up as is, compare it to the path vak ignoring case, and
add a mock test for `NAT`.

### m3. The per-group Observaties assertion `toContain('100%')` can never fail

`ui/src/modals/exam-overview/exam-overview.test.ts:159`. The two groups' colours come from
`groupColor(0, 2)` = `color-mix(in srgb, var(--accent) 100%, var(--surface))`
(`charts.ts:28-30`), and that string is in the HTML as `data-bg`. So `'100%'` is always present,
whatever 3A's denominator is. `'50%'`/`'33%'` are also loose substrings. Fix: assert the count
labels, e.g. `toContain('<span class="ov-obs__n">1 (100%)</span>')`, `'1 (33%)'`, `'2 (50%)'`.

### m4. Login "Escape during the flight" races the 600 ms animation

`ui/e2e/login.spec.ts:79-83`. The test checks `getAnimations().length > 0`, then presses Escape in
a separate round trip. `FLIGHT_MS = 600` (`ui/src/screens/login/login.ts:40`). On a slow runner
the flight can end between the check and the key press, or before the check, and the test then
fails (Escape goes back to `vak`). Fix: pause the hero's animations in the same `evaluate`
(`getAnimations().forEach(a => a.pause())`) and press Escape after that, or drive it with
`page.clock`.

### m5. A new fixed wait in a step that removes fixed waits

`ui/e2e/item-cards.spec.ts:250`: `await page.waitForTimeout(500)` ("the first close's timer does
not remove it afterwards"). This is wall-clock time against a 350 ms close: a slow runner may not
have fired the timer yet, so the check passes without testing anything. Fix: `page.clock.install()`
plus `runFor(400)`, as done in `editor.spec.ts`.

### m6. The bundle licence check has no test

`ui/vite/bundle-licences.ts:27-35` (`packageDir`) is exported but no test uses it. If it returned
`null` for every id (a path-separator mistake on one OS, for example), the check would pass
silently on that platform. Fix: a small Vitest test with POSIX and Windows-style ids, scoped
(`@scope/pkg`), nested `node_modules`, a `\0` virtual id and a `?query`.

### m7. `real-pdf` on WebKit has not run yet in its new form

`.github/workflows/ci.yml:218` and `:316` run `--project=webkit real-pdf` after `cargo test`. Every
CI run since `ef3d885` stopped earlier (B1 and the earlier cargo failures), so the CSP rewrite and
the `http://maatwerk-out.localhost` route have only run on Chromium. From reading, the rewrite
should work there: the same `MOCK_CSP` string is in every page, the route is page-wide (iframes
included), and a non-rewritten `pdf-viewer.html` would refuse the fetch, so the test fails closed.
On macOS and Linux, though, the app uses `maatwerk-out://localhost/…`, a form this test never
exercises. Fix: after B1, confirm the WebKit `real-pdf` steps pass. Say in the header comment that
the custom-scheme form stays manual check M-TOE-5.

## Nits

- n1. `tools/check-npm-licenses.mjs:12`: `NPM_ONLY = ['BlueOak-1.0.0']` is a second (one-entry)
  allowlist, while CLAUDE.md now says "One allowlist: `deny.toml`". Move it into `deny.toml` with a
  comment, or adjust the wording. The npm allowlist also grew silently (MIT-0, BSL-1.0, Unicode-*,
  LGPL-2.1-or-later): all compatible, but worth a line in the commit or STATE.
- n2. `crates/maatwerk-core/src/typst_svc/batch.rs:137-139`: the doc now says a failed opdracht
  may be reported with a later job than its first. That changes the T23 description in
  `docs/reference/quirks.md:647`. Record it there, or keep the old guarantee by reporting the
  lowest index of a failed or skipped job.
- n3. `ui/src/bridge/mock/mock-api.ts:749` `useRealPdf` is now unused (real-pdf goes through the
  scheme). Remove it.
- n4. `ui/e2e/perceived-speed.spec.ts:282`: a local `openExamMenu(page, examId)` with a different
  signature from the helper `openExamMenu(page, selector)` in `helpers.ts`. Rename the local one
  (`openPrebuiltMenu`) or reuse `openMenuAt`.
- n5. `docs/backlog.md:626-627` still says "the helpers retry". They no longer do. Update it, or
  close the item if the stats fill no longer re-renders the list (`toetsen.ts:328-346` fills in
  place).
- n6. `ui/src/domain/rights.ts:177`: the projectgroep is found with `student_ids.map(String)`
  (turns `null` into `"null"`), while the core uses `str_list` (strings and numbers only). The rest
  of the function now uses `strList`. Use it here too.
- n7. `src-tauri/src/state.rs:158`: `CoreSlot::set` became `pub(crate)` only for the command
  tests. A `#[cfg(test)]` constructor would keep the production surface as it was.
- n8. `Cargo.toml:27-35`: `debug = "line-tables-only"` also removes local variable info for
  debugger sessions in dev builds. Fine for the disk-space goal, but worth one line in
  `docs/STATE.md` or the README dev notes so nobody wonders why breakpoints show no locals.

## Verified claims

- Dead code gone with no users left: `po_points`/`PoPoints`, WASM `poPoints`, `poGrade`,
  `meanOfAverages`, `classQuestion`, `Role::as_string`, `read_baseline` and the `baseline.json`
  write, `greeting`, and the TS `cssToken`, `pctBarColor`, `rttiPctCellColor`,
  `studentYearAverage`, `testKindToken`, `pointsLine`, `rubricLine` (grep over crates, src-tauri,
  ui/src, ui/tests, ui/e2e; only docs history mentions them). Rust `po_grade`, `class_question`
  and `mean_of_averages` stay and are used.
- `maatwerk-grades/src`: only `rubric.rs` (the `po_points` removal) and its test changed. No rule
  changed. `GRADE_GROUP_LABELS` reaches the UI through WASM `gradeGroupLabels`
  (`ui/src/utils/grades.ts:11`, called after `core.ts`'s top-level await, so it is safe at import).
  It is pinned in the WASM test and in `display-golden.test.ts`.
- No new grade arithmetic in UI or core. The new tests pin literal values (reference goldens,
  exam overview, display golden) instead of computing them.
- v1 bare array: refused by `decode` (`ui/src/domain/v2.ts:51-52`, throws, never an empty list),
  read as no students by `load_students`, reported as an error by `validate.rs:375`, and ignored by
  the lock guards in core and mock. v1 folders are already refused by `migrate` (`mod.rs:141`).
  The only leftover is the mock numbers (m1). `docs/reference/data-files-v2.md` already documents
  only `{ students }`.
- Typst sandbox claim (`world.rs:280-339`): every non-package, non-overlay id goes through a
  mount: `vpath_parts` (refuses `:`), `RelPath::parse`, `canonicalize`, then
  `starts_with(root)`. On Unix, `/tmp/x/geheim.txt` is looked up as `<opdracht>/tmp/x/geheim.txt`
  and comes back "file not found". A virtual path is never mapped to a machine path. The
  per-platform reasons in `assignment/tests.rs:157-176` match.
- Mock gast presence (`mock-api.ts:247-251`) matches `is_presence` (`storage/mod.rs:191-195`):
  a first segment equal to `aanwezigheid` ignoring case, and a bare `aanwezigheid` refused. The
  bestuur check is only partly mirrored (m2).
- CSV refactor: same columns, vak map, jaarlagen, Docent full-name match, same group shape, and
  `parseGroupName` is the same function the Store re-exports (`store.js:39`). The behaviour
  difference is the escaping (M1).
- `command_tests.rs`: the IPC origin per platform is right (`http://tauri.localhost` on Windows,
  `tauri://localhost` elsewhere). The tests check codes, the gast refusal and that disk stays
  unchanged. Print is left to the manual checklist, as the file says.
- `THUMB_DECODES` per thread is sound: `list` decodes on the calling thread. The T23 assertion
  still pins the report order and the second opdracht's index.
- The `is_err()` pins (68c3ca1) each check the intended reason. None depends on the platform's
  path separator.
- `theme.test.ts` matches a selector containing `\n`. That is safe: `.gitattributes` sets
  `eol=lf`.
- CI: actions pinned by SHA with Dependabot (github-actions only). PR runs are skipped only for
  same-repo `step/` branches. The Windows target is gone from `rust-toolchain.toml` (deny's
  `[graph] targets` does not need it installed). `LICENSE` sha256 `0d96a4ff…abcb0` is the verbatim
  GNU AGPL-3.0 text. SPDX check passes. The new files have headers, except the review Markdown,
  which follows the other reviews' convention.
- The Windows `npm run lint` failure in run 46276383890 (Prettier on the audit report) is fixed by
  `a59dc40` (not yet pushed when checked).
- The dev profile has no test or CI step that needs dependency debug info. `start_error.rs`
  backtraces keep file:line for the workspace crates.

## Triage (implementer, 2026-11-29)

- **B1 fixed:** the idle stub installs `requestIdleCallback`/`cancelIdleCallback` where WebKit has
  none; both stage tests pass locally on WebKit, as does `real-pdf` (m7: WebKit run locally; the
  `maatwerk-out://` form stays manual check M-TOE-5, as the header says).
- **M1 fixed:** the skip messages go to `toast` unescaped (`textContent`); the old code escaped
  the names, so a name with `&` showed `&amp;` before too.
- **Fixed:** m1 (mock numbers read only `{ students }`), m2 (the role's vak, as the core), m3
  (the bar labels `n (p%)` are checked), m4 (the first flight is paused as it starts, so Escape
  surely comes mid-flight), m5 (fake clock, `runFor(400)`), n2 (quirks T23), n3, n4
  (`openMenuWithPrebuild`), n5 (backlog line), n6.
- **Open, for later steps:** m6 (a `packageDir` test, step 43), n1 (the one-entry `NPM_ONLY`
  list: step 43), n7 (`CoreSlot::set` visibility, step 44), n8 (noted in STATE).

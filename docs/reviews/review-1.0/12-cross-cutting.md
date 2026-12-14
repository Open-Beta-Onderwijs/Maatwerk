# Review 1.0, chunk 12: cross-cutting, tool-driven pass

Reviewer: fresh-context subagent, 2026-12-14, branch `step/55-release` at `d7a439a`.

Scope: the whole repository, for what no per-area chunk sees: layering, the grade-number rule,
files over ~500 lines, dead code and unused dependencies, duplication across areas, docs drift,
SPDX, test coverage per area, flaky or time-dependent tests, CI and licence policy.

Input: the chunk reports `01` to `08` (finding titles, "files over ~500 lines" and test sections
read; findings below cite them as `01 m1` and so on and are not repeated). Chunks 09
(`ui/src/modals`), 10 (`ui/src/components`, editor, top-level UI files) and 11 (CSS) were being
written in parallel and were **not available as input**; files of those areas appear below only
through the tools.

Read: `CLAUDE.md`, the ADR titles and status lines, the summary of `docs/reviews/security-1.0.md`,
`README.md`, `docs/architecture.md`, `docs/release.md`, `docs/reference/naming-map.md`,
`THIRD_PARTY_LICENSES.md`, `deny.toml`, `tools/notices/about.toml`, `tools/check-spdx.sh`,
`.github/workflows/ci.yml`, `package.json`, `ui/package.json`, `ui/eslint.config.js`, and the code
at every place cited below.

Ran (read-only; cargo from PowerShell):

- `cargo tree -p maatwerk-core -i tauri`, same for `maatwerk-grades` and `maatwerk-cli`: "package
  ID specification `tauri` did not match any packages", so none of them depends on Tauri.
- `cargo tree -p maatwerk-app --target <t> -e normal --prefix none` for Windows, macOS and Linux,
  compared as sets; `cargo deny --target x86_64-unknown-linux-gnu check licenses`: "licenses ok".
- `bash tools/check-spdx.sh`: exit 0.
- `wc -l` over every tracked `.rs`, `.ts`, `.mjs`, `.js`, `.sh`, `.css`, `.html`, `.typ`.
- Two throwaway Node scripts (in the session scratchpad, not in the repo) that list exported TS
  symbols and `pub fn` items of `maatwerk-core`/`maatwerk-grades` without a user in another
  file; every hit reported below was checked again with `git grep -w` over `ui/`, `crates/` and
  `src-tauri/` (tests included).
- Greps for `@tauri-apps`/`invoke(` outside `ui/src/bridge`, for `toFixed`, `Math.round`,
  `.round()`, `reduce(... + ...)` and `* 100` in the UI and core, for decimal-comma, path-segment,
  CSV and DOM helpers, for `sleep`/`waitForTimeout`/`Date.now` in tests.
- `knip`, `ts-prune`, `cargo machete` and `cargo udeps` are not installed; nothing was installed.
  Cargo and npm dependencies were checked by grepping each declared crate/package name in its own
  crate or workspace.

## Summary

The architecture rules hold where tools can see them. No core, grade or CLI crate depends on
Tauri, no UI file outside `ui/src/bridge` imports `@tauri-apps` or calls `invoke`, the domain
layer imports neither bridge nor screens, and the grade-number rule is kept: outside
`maatwerk-grades` I found no rounding, averaging or weighting of grades in core or shell, and in
the UI only formatting of crate results plus the cases chunks 01 and 07 already list (`01 m1`,
`07 n1`, `07 n2`). Every declared Cargo and npm dependency is used. SPDX headers pass.

The two majors are release-shaped. First, the licence tooling only looks at the Windows build,
while CI ships the same `THIRD_PARTY_NOTICES.txt` with the macOS and Linux packages: the licence
texts of 102 Linux-only and 25 macOS-only crates are missing, and `cargo deny` never checks the
Linux graph. Second, the security read cap (55a.3h) is applied per call site, and three chunks
independently found sites that bypass it (`02 m2`, `03 m3`, `05 m2`); with about 60 raw
`fs::read` calls left, a fourth is likely.

The minors are patterns that recur across chunks: public API wider than its users with no tool
to catch it (7 chunks), rights rules in four implementations, the "numeric id or text" rule in
five, eight different "one path segment" checks, user-facing docs that still describe the removed
migration and Typst 0.14, time-dependent tests, and policy checks narrower than the rules they
guard.

Counts: 0 blockers, 2 majors, 8 minors, 5 nits.

## Findings

### Blockers

None.

### Majors

**M1. Third-party notices and `cargo deny` cover the Windows build only; CI ships the notices
with the macOS and Linux packages.** `tools/notices/about.toml:10`:
`targets = ["x86_64-pc-windows-msvc"]`; `deny.toml` `[graph]`:
`targets = ["x86_64-pc-windows-msvc", "aarch64-apple-darwin", "x86_64-apple-darwin"]` (no Linux).
`.github/workflows/ci.yml` copies the one `THIRD_PARTY_NOTICES.txt` into `dist-mac/` and
`dist-linux/` and uploads it with the `.dmg`, `.AppImage` and `.deb`. The crate sets differ:
`cargo tree -p maatwerk-app --target ...` gives linux=541, win=459, mac=464 crates; 102 are
Linux-only (`atk`, `cairo-rs`, `dbus`, `async-io`, `gtk`/`glib`, `webkit2gtk`, ...) and 25
macOS-only (`objc2*`, `core-foundation`, `core-graphics`, `block2`, ...).
`grep -ciE "webkit2gtk|gtk-rs|glib" THIRD_PARTY_NOTICES.txt` and the same for
`objc2|cocoa|core-foundation` both give 0. The licences themselves are fine today
(`cargo deny --target x86_64-unknown-linux-gnu check licenses`: "licenses ok"), but advisories,
bans and sources are never evaluated for the Linux-only crates, and a future Linux-only
dependency with a non-allowed licence would pass CI. In addition `about.toml:4-9` keeps its own
`accepted` list ("Keep `accepted` in sync with deny.toml"), which already differs (`BlueOak-1.0.0`
is in `deny.toml`, not in `about.toml`), against CLAUDE.md's "One allowlist: `deny.toml`". Why it
matters: MIT, Apache-2.0 and BSD require the licence text with every binary distribution; 1.0
ships three platforms with the notices of one. Fix: list all four targets (Windows, both macOS,
`x86_64-unknown-linux-gnu`) in `about.toml` and `deny.toml`; let `tools/notices/generate.mjs`
write `accepted` from `deny.toml` as `check-npm-licenses.mjs` already does; regenerate the notices
and let the `--check` step guard it.

**M2. The read cap is enforced per call site; three chunks found bypasses.** The security fix
(55a.3h, security m3) added `storage::atomic::read_capped` and `MAX_READ_BYTES`
(`crates/maatwerk-core/src/storage/atomic.rs:126-130`). It is `pub(crate)` and its only
production caller is `atomic.rs:118`. Independently, `02 m2` (plain root files, `config.json`),
`03 m3` (the Typst World and pasted images) and `05 m2` (validate and snapshots) each found
readers of shared-folder files that skip it. `git grep -nE "fs::read\(|fs::read_to_string\("`
over non-test files of `maatwerk-core/src` and `src-tauri/src` still gives about 60 calls in 27
files (`devtools.rs` 11, `storage/key_copies.rs` 9, `outputs.rs` 4, `validate.rs` 3, `world.rs`
2, `opdracht_images.rs` 2, ...); many read local files and are fine, but nothing tells the two
kinds apart. Why it matters: the cap is a 1.0 security item, and "fixed in three places, found
open in three more" means it cannot be verified by reading one function. Fix: one capped reader
for shared-folder files in `storage` (or `paths`), and a `clippy.toml` with `disallowed-methods`
for `std::fs::read` and `std::fs::read_to_string` in `maatwerk-core` (CI runs clippy with
`-D warnings`), with `#[allow(clippy::disallowed_methods)]` and a one-line reason at each
audited local-file read.

### Minors

**m1. Public API wider than its users, in every area, and no tool that catches it.** Seven
chunks report it separately: `02 n1`, `03 n1`, `04 n2`, `05 n1`, `06 m2` (three commands without
a caller), `07 n3`, `08 n1`. Root causes: `crates/maatwerk-core/src/lib.rs` declares every module
`pub mod`, so `unreachable_pub` and `dead_code` cannot fire, and no TS dead-export check runs
(`knip`/`ts-prune` are not installed). The scratch scan finds about 430 exports in `ui/src` with
no importer in another `ui/src` file (most are types or test hooks used in their own file), and
these with no user at all, not yet reported by a chunk: `components/form.ts:77` `toggleTick`,
`components/skeleton.ts:14` `skelPill`, `components/user-menu.ts:56` `isUserMenuOpen`,
`editor/ai/review-layout.ts:124` `resetReviewLayout`, `editor/preview.ts:101` `currentSession`,
`editor/status.ts:165` `hasRenderError`, `screens/opdrachten/versions.ts:142` `openVersionGroup`,
`shell/modals.ts:80` `requestCloseModal`; `utils/grades.ts:10` `GRADE_GROUP_MIDPOINTS` is used by
one test only. Rust test-only `pub` items are covered by the chunks (`Storage::stamp_issues`,
`KeyFile::rotate`, `Kek::is_test` in `02 n1`; `thumbnail_data_url` in `03 n1`). Why it matters:
dead code costs review time (this review found it seven times) and hides which functions the
rules really go through. Fix: `pub(crate) mod` in `maatwerk-core/src/lib.rs` for modules only the
crate uses, then `#![warn(unreachable_pub)]`; `knip` as a dev dependency with a CI step (it also
covers unused npm dependencies); delete the eight functions above.

**m2. User-facing and licence docs still describe the removed migration and Typst 0.14.**

- `README.md:103-104`: "A folder from the old Electron app is converted once, after a backup";
  `README.md:113`: "The conversion from the old app writes a verified backup zip". Since 54b
  nothing is converted (`docs/cutover-runbook.md:3-7` says so; `migrate` is gone).
- `README.md:11`: "Maatwerk is one portable Windows exe", above the macOS and Linux sections;
  `README.md:24-25`: "It is not signed with an Apple Developer ID", while a tag build with the
  Apple secrets is now signed and notarised (`ci.yml`, `MACOS_SIGNING`).
- `THIRD_PARTY_LICENSES.md:29` and `:86-89`: "typst ... (0.14.2)", "`typst-assets` 0.14.2";
  `crates/maatwerk-core/Cargo.toml:41-48` pins `=0.15.1` and `Cargo.lock` has `typst-assets`
  0.15.1. `:20` "zip (migration backup, snapshots)"; `typst-layout` (a direct dependency,
  `Cargo.toml:45`) is not listed.
- `docs/architecture.md`: the crate list has no `maatwerk-grades` or `maatwerk-grades-wasm` (the
  one source of grade numbers, ADR-0011), none of the core modules `ai`, `berichten`, `rights`,
  `locks`, `numbers`, `rubrics`, `versies`, `copy_to_sectie`, `vault`; the shell list misses
  `ai`, `berichten`, `scheme`; the CLI list (`:24-26`) misses `rubric check`, `stats`,
  `render-serve` (`crates/maatwerk-cli/src/main.rs:128-148`); `:7` still says "JS + TypeScript".
- `docs/reference/data-files-v2.md:8`: "The migration (`maatwerk-core::migrate`, `maatwerk-cli
migrate`) turns a v1 folder into this format".

Chunks also found module-level drift (`02 n2`, `03 m6`, `05 n2`). Why it matters: README,
architecture and the licence overview are what a school admin, a contributor and a licence check
read first. Fix: update these lines; add the grades crates and a one-line module list to
`architecture.md`.

**m3. The rights rules exist in four implementations.** Core (`maatwerk-core::rights`), the
shell's `data:changed` filter (`06 M1`) and handler-side checks (`06 m1`, `06 m3`), the UI
domain (`ui/src/domain/rights.ts`, 496 lines; `07 m1` shows it already disagrees on numeric
ids), and the mock backend (`ui/src/bridge/mock/mock-api.ts` about lines 1360-1660; `06 M2` shows
it lacks the session-checked class). Each chunk saw one pair; together the pattern is that every
rights change has to be made four times, and the e2e suite tests the mock's copy. Fix: keep the
UI copy to "what to grey out" and derive it from one table the core exports through the
bindings (as `ui/src/bridge/bindings.ts` does for types); move the shell rules into the core
(`06 M1`/`m3`); give the mock a test that runs the same case table as `rights/tests.rs`.

**m4. "Is this id a number or text" is decided in five places, with two answers.**
`numbers::load::id_text` accepts a number (`05 n3`, `load.rs:42-48`); `locks::id_text`
(`locks.rs:202`) and `rights/scores.rs:170-173` `id_string` take text only;
`ui/src/domain/rights.ts` `strList` turns numbers into text (`07 m1`); `ui/src/domain/types.ts:218`
`sameId` compares both and has no user (`07 n3`). Validate warns on numeric ids
(`validate.rs:387-393`), so 0.47 data should not have them, but a hand-edited or old file is read
differently by the numbers and the rights. Fix: one `ids` helper in the core (text only, as 0.47
decided) used by `numbers::load`, `locks` and `rights`; the UI follows (`07 m1`).

**m5. Eight "one path segment" checks with different rules and error kinds.**
`paths.rs:82` `check_segment` (dots, control and Windows-forbidden characters, reserved names,
trailing dot or space); `ai/workspace.rs:87` and `opdracht_images.rs:97` (`[A-Za-z0-9_-]`,
`InvalidArgument`); `berichten/ids.rs:42` `is_segment`; `copy_to_sectie/share.rs:48` (only
separators and dots, `InvalidPath`); `presence.rs:138` (the same, `InvalidArgument`, and no
empty check); `vault/mod.rs:328` (separators, dots, NUL, a length cap); `outputs.rs:195`
(`[A-Za-z0-9_.-]`, `.pdf`). The weak ones are safe today only because the result goes through
`RelPath::parse` afterwards. Why it matters: CLAUDE.md wants path checks in `maatwerk-core::paths`;
a new caller that skips `RelPath` inherits the weakest copy, and the same bad id yields different
error codes per feature. Fix: `paths::check_segment` public (or `paths::Segment::parse`), the
id-alphabet variant as a second function, and the six local copies call them.

**m6. Time-dependent tests.** Rust: `typst_svc/editor.rs:1424` sleeps 200 ms and assumes the slow
compile has started (if not, the test passes without testing the close), then asserts
`elapsed < 2 s`; `watcher/tests.rs:568-570`, `:592`, `:622`, `:646-648` wait for real OS events
with 3-5 s deadlines and 20 ms polls; `typst_svc/compile.rs:227` is the sleeping closure `03 m8`
names. UI: `ui/src/services/quit-guard.test.ts:69-71` asserts `Date.now() - t < 1000`;
`ui/src/utils/one-at-a-time.test.ts:15` uses a real 5 ms timer; `ui/e2e` has 34
`waitForTimeout` calls, 27 in `catalogue.spec.ts` (not in CI) and 7 in CI specs, mostly "wait,
then assert nothing happened" (`dialog.spec.ts:147`, `:301`, `wat-is-nieuw.spec.ts:47`,
`quirks.spec.ts:394`, `toetsen.spec.ts:212`). Why it matters: on a loaded CI runner these either
flake or pass without testing. Fix: replace the 200 ms sleep with the `started` channel pattern
`editor.rs:1342-1353` already uses; fake timers for the two Vitest cases; for negative e2e waits,
wait for a positive marker of the event that would have happened (an `expect.poll` on a counter
the mock exposes).

**m7. The least-tested code relative to size holds rules.** From the table below: `src-tauri` has 38
tests for about 6200 lines (`06 m6`: 21 of the commands invoked), `ui/src/modals` 76 test cases for
14 500 lines, `ui/src/editor` 40 for 7200, `ui/src/screens` 130 for 11 300, core `ai` 53 unit plus
20 integration tests for 4800 lines; against `maatwerk-grades` (141 for 3900) and `ui/src/domain`
(413 for 7900). Chunks found untested rules in exactly these areas (`06 M1`, `08 m5`). Fix: not more
tests across the board, but move the rules found there (filters, rights, warnings) into `domain/` or
the core where the tests already live.

**m8. Policy checks are narrower than the rules they guard.** (a) CI checks only
`maatwerk-core` and `maatwerk-grades` for Tauri (`ci.yml`, "must not depend on tauri"), not
`maatwerk-grades-wasm` or `maatwerk-cli`. (b) No lint rule keeps `@tauri-apps` imports inside
`ui/src/bridge` (`ui/eslint.config.js` restricts only `src/domain`); it holds today by grep only.
(c) `tools/check-spdx.sh` matches `*.rs *.ts *.js *.mjs *.cjs *.css *.html *.sh *.typ *.toml *.yml
*.yaml`; tracked `tools/notices/about.hbs` (a template) has no header and is not checked, nor are
future `.ps1`, `.py`, `.xml` or `.plist` files (the two tracked ones do have it). (d)
`docs/release.md` "Gate" requires `npm audit --omit=dev` to be clean; CI does not run it. Fix: add
the two crates to the CI loop; a `no-restricted-imports` rule for `@tauri-apps/*` on
`src/**/*.ts` except `src/bridge/**`; widen the SPDX pattern (Handlebars takes `{{!-- --}}`);
an `npm audit --omit=dev --audit-level=moderate` step in the policy job.

### Nits

**n1. Decimal-comma formatting is written seven times.** TS: `domain/format.ts:13` `comma` and `:68`
`formatNumber` (`String(x)`, so `1e-7` prints as `1e-7`), `domain/po-grading.ts:64` and `:221`
inline `.replace('.', ',')` (`07 n1` covers the rounding of the second), `domain/rapport.ts:159`
`fmtNum` (a pass-through to `formatCompact`). Rust: `maatwerk-cli/src/stats.rs:320`,
`maatwerk-cli/src/assignment.rs:157` and `:162`, `maatwerk-grades/src/rubric.rs:387` (`to_string`,
which never uses an exponent, so a tiny value prints differently from the UI). Fix: the TS ones call
`format.ts`; one `fmt_nl` in `maatwerk-grades` for the Rust ones.

**n2. Small helpers and tables copied per file.** `byId` DOM lookup in six files
(`editor-init.ts:77`, `editor/layout-files.ts:27`, `editor/preview.ts:45`, `editor/save.ts:28`,
`editor/toolbar/index.ts:95`, `pdf-viewer.ts:27`); vak name tables beyond the six of `07 n8` in
`modals/groep-edit.ts:23` and `shell/filter-labels.ts:13`; Dutch month names in
`domain/berichten.ts:102` and `domain/changelog.ts:23` (the own `escapeHtml` there is in `07`).
Fix: one `utils/dom.ts`, `domain/vakken.ts` with named variants, one month table.

**n3. Smaller docs drift.** `CLAUDE.md:38` "JS UI migrates gradually" (CI forbids `.js` under
`ui/src`); `ui/eslint.config.js:37` and `:44` "Use confirmDialog (app.js) or askConfirm
(editor-init.js)" (they live in `components/dialog.ts:620` and `editor/bridge.ts:90`);
`docs/release.md:3-5` "SemVer below 1.0 ... `0.3.0-rc.1`", and its gate cites `npm run test:e2e`
as one of "the commands in CLAUDE.md", which CLAUDE.md does not list; `docs/reference/naming-map.md`
rows that never happened or changed (`.uitleg-copy-*`: the code still has `.rtti-copy-wrap`,
`screens/instellingen/rtti-uitleg.ts:106`; `maatwerk-read-text` is now
`maatwerk-read-text-versioned`; `maatwerk-render-assignment-svg` is gone); `README.md:4` names the
RTTI parts "Toepassen 1, Toepassen 2" where the CLAUDE.md glossary says training and transfer;
ADR numbers 0007 and 0008 do not exist and nothing says why.

**n4. 144 Rust lines over 100 columns in 53 files** (rustfmt does not wrap comments or string
literals): most in `ai/events/tests.rs` (21) and `ai/workspace/request.rs` (12); chunks `03 n2`
and `04 n10` list some. About 320 TS lines over 100 outside template literals (Prettier leaves
long strings and comments). Fix: a check in `tools/` or accept it; not worth a sweep before 1.0.

**n5. Exports used only by their own file.** Of the ~430 in m1, many are `export`ed constants and
types that only the file itself uses (`presence.ts:27` `HEARTBEAT_MS`, `screens/about.ts:16-17`,
`screens/toetsen/stack-layout.ts:29-41`, `services/quit-guard.ts:14-16`, ...). Harmless, but it
is what makes m1 hard to see; `knip` reports them as a separate class.

## Test coverage per area

Counts: `#[test]` per crate or module (unit tests in `tests.rs` and inline modules), Vitest
`it(`/`test(` per `ui/src` area (colocated `*.test.ts` plus `ui/tests/<area>`), Playwright `test(`
in `ui/e2e`. "Lines" are non-test source lines, rounded.

| Area                               |                Tests |    Lines | Note                                                    |
| ---------------------------------- | -------------------: | -------: | ------------------------------------------------------- |
| `maatwerk-grades`                  | 141 (+14 golden/set) |     3900 | Best covered; generated exact-arithmetic set            |
| `maatwerk-grades-wasm`             |                   12 |      600 | ABI only                                                |
| `maatwerk-cli`                     |             25 (+12) |     1800 | `stats` has its own loader (`01 m1`)                    |
| core `storage`                     |                   68 |     2400 |                                                         |
| core `typst_svc` (+ Typst goldens) |             67 (+81) |     5300 | Goldens in `tests/typst_*.rs`                           |
| core `ai` (+ fake/real CLI tests)  |             53 (+20) |     4800 | Thin for its size                                       |
| core `rights`                      |                   50 |     1300 |                                                         |
| core `berichten`                   |                   35 |     1400 |                                                         |
| core `watcher`                     |                   33 |      900 | Driver tests on real OS events (m6)                     |
| core `validate`                    |                   30 |     1550 |                                                         |
| core `vault`                       |                   26 |      840 |                                                         |
| core `snapshots`, `rubrics`        |              21 + 21 |  700+420 |                                                         |
| core `locks`, `copy_to_sectie`     |              20 + 20 | 1350+630 |                                                         |
| core `auth`                        |                   19 |      620 |                                                         |
| core `presence`                    |                   16 |      680 |                                                         |
| core `numbers` (+ golden)          |              15 (+1) |     1260 | One golden test carries most of the cases               |
| core small modules                 |            0-13 each |   30-730 | `error.rs`, `machine.rs`, `lib.rs`: none                |
| `src-tauri`                        |                   38 |     6200 | Thin; `06 m6`                                           |
| `ui/src/domain`                    |                  413 |     7900 | Best covered UI area                                    |
| `ui/src/screens`                   |                  130 |    11300 | Filter and warning rules untested (`08 m5`)             |
| `ui/src/bridge` (incl. mock)       |                   89 |     7000 | Mock rights not tested against the core table (m3)      |
| `ui/src/modals`                    |                   76 |    14500 | Lowest density                                          |
| `ui/src/components`                |                   57 |     6000 |                                                         |
| `ui/src/shell`                     |                   50 |     2400 |                                                         |
| `ui/src/store`                     |                   41 |     2400 |                                                         |
| `ui/src/editor`                    |                   40 |     7200 | Low density                                             |
| `ui/src/overview`                  |                   26 |      960 |                                                         |
| `ui/src/utils`, `ui/src/services`  |              20 + 16 |  710+480 |                                                         |
| `ui/src/*.ts` (top level)          |   3 files with tests |     2000 | `editor-live.ts`, `pdf-viewer.ts`, `editor-init.ts`: no |
| `ui/e2e` (Playwright, mock build)  |                  460 |    16600 |                                                         |

Total Rust test attributes: 922. Time-dependent tests are in m6. Temp folders: Rust tests use
`tempfile`; `tools/fixtures/generate.test.mjs` and `ui/tests/store/generation.test.ts` remove
theirs; the two `std::env::temp_dir()` uses (`data_location.rs:276`, `typst_svc/vragen.rs:208`)
only build paths and create nothing.

## Files over ~500 lines (whole repository)

Merged with the chunk lists (the "From" column; `-` = no chunk report available or none in
scope). Generated files and design mocks (`docs/phase-2/design/mocks/*.html`, 523-863) and the
generated `shown_averages.json` are left out.

| File                                                | Lines | From | Split worth it?                                                      |
| --------------------------------------------------- | ----: | ---- | -------------------------------------------------------------------- |
| `ui/src/bridge/mock/mock-api.ts`                    |  2407 | 06   | Yes: rights guards and accounts/snapshots to own files (m3, `06 M2`) |
| `crates/maatwerk-core/src/typst_svc/editor.rs`      |  1557 | 03   | Yes: tests out, `LiveEditor` apart from `EditorSession`              |
| `crates/maatwerk-core/src/validate.rs`              |  1458 | 05   | Yes: place, exams, scores submodules                                 |
| `crates/maatwerk-core/src/validate/tests.rs`        |  1299 | 05   | No                                                                   |
| `crates/maatwerk-core/src/storage/tests.rs`         |  1245 | 02   | No                                                                   |
| `ui/e2e/toetsen.spec.ts`                            |  1187 | -    | Optional: by feature (cards, stack, editor dialog)                   |
| `crates/maatwerk-core/src/locks.rs`                 |  1176 | 02   | Yes: observatie rules and exam rules to submodules                   |
| `ui/e2e/catalogue.spec.ts`                          |  1105 | -    | No: a screenshot script, not in CI                                   |
| `crates/maatwerk-core/src/storage/mod.rs`           |  1070 | 02   | Optional: folder setup to `storage/folder.rs`                        |
| `ui/e2e/score-grid.spec.ts`                         |   994 | -    | No                                                                   |
| `crates/maatwerk-core/src/rights/tests.rs`          |   972 | 02   | No                                                                   |
| `ui/e2e/berichten.spec.ts`                          |   968 | -    | No                                                                   |
| `crates/maatwerk-core/src/berichten/tests.rs`       |   954 | 04   | No                                                                   |
| `ui/src/bridge/bindings.ts`                         |   934 | 06   | No, generated                                                        |
| `crates/maatwerk-core/src/watcher/tests.rs`         |   899 | 04   | No                                                                   |
| `crates/maatwerk-grades/src/grade.rs`               |   829 | 01   | Yes: tests to `grade/tests.rs`                                       |
| `ui/src/editor/ai/panel.ts`                         |   819 | 10   | Chunk 10's call (one `AiPanel` class)                                |
| `src-tauri/src/lib.rs`                              |   789 | 06   | Some: classification tests to their own module                       |
| `crates/maatwerk-core/src/numbers/compute.rs`       |   786 | 05   | Yes: split `compute` (215 lines), tests out                          |
| `tools/fixtures/generate.mjs`                       |   784 | 01   | No (byte-identical manifest)                                         |
| `crates/maatwerk-core/tests/typst_rapport.rs`       |   773 | 03   | No                                                                   |
| `crates/maatwerk-core/src/typst_svc/world.rs`       |   772 | 03   | Optional: tests out                                                  |
| `crates/maatwerk-core/assets/templates/rapport.typ` |   760 | -    | No: from the reference, golden-compared                              |
| `crates/maatwerk-core/tests/typst_opdracht.rs`      |   753 | 03   | No                                                                   |
| `ui/src/components/dialog.ts`                       |   747 | 10   | Chunk 10's call (`Dialog` class 127-550 plus four helpers)           |
| `crates/maatwerk-core/src/opdracht_images.rs`       |   727 | 03   | Optional: thumbnails out                                             |
| `crates/maatwerk-core/src/locks/tests.rs`           |   700 | 02   | No                                                                   |
| `ui/e2e/beheer.spec.ts`                             |   698 | -    | No                                                                   |
| `crates/maatwerk-core/src/snapshots.rs`             |   696 | 05   | Optional: `snapshots/restore.rs`                                     |
| `ui/e2e/po-grading.spec.ts`                         |   691 | -    | No                                                                   |
| `crates/maatwerk-core/src/snapshots/tests.rs`       |   681 | 05   | No                                                                   |
| `crates/maatwerk-core/src/presence.rs`              |   681 | 04   | Small gain: tests out                                                |
| `src-tauri/src/state.rs`                            |   679 | 06   | No                                                                   |
| `ui/src/editor/ai/composer.ts`                      |   657 | 10   | Chunk 10's call                                                      |
| `ui/src/shell/filter-bar.ts`                        |   650 | 08   | Yes: sidebar mode and DOM out                                        |
| `ui/src/components/score-grid/score-grid.ts`        |   624 | 10   | Chunk 10's call                                                      |
| `crates/maatwerk-core/src/auth.rs`                  |   621 | 02   | No                                                                   |
| `crates/maatwerk-core/src/vault/tests.rs`           |   615 | 02   | No                                                                   |
| `src-tauri/src/editor.rs`                           |   599 | 06   | No                                                                   |
| `ui/src/modals/po-beoordelen.ts`                    |   588 | 09   | Chunk 09's call                                                      |
| `crates/maatwerk-core/src/outputs.rs`               |   579 | 03   | No                                                                   |
| `crates/maatwerk-core/src/copy_to_sectie/tests.rs`  |   576 | 04   | No                                                                   |
| `crates/maatwerk-core/src/rights/access/tests.rs`   |   567 | 02   | No                                                                   |
| `ui/e2e/overviews.spec.ts`                          |   566 | -    | No                                                                   |
| `ui/src/editor/ai/review.ts`                        |   561 | 10   | Chunk 10's call                                                      |
| `src-tauri/src/command_tests.rs`                    |   559 | 06   | No                                                                   |
| `ui/e2e/ai-panel.spec.ts`                           |   558 | -    | No                                                                   |
| `crates/maatwerk-core/src/berichten/ops.rs`         |   549 | 04   | Not now                                                              |
| `crates/maatwerk-core/src/typst_svc/batch.rs`       |   547 | 03   | No                                                                   |
| `ui/src/screens/instellingen/rtti-uitleg.ts`        |   546 | 08   | Borderline                                                           |
| `src-tauri/src/render.rs`                           |   546 | 06   | No                                                                   |
| `src-tauri/src/auth.rs`                             |   540 | 06   | No                                                                   |
| `ui/src/components/preview-panel/panel.ts`          |   538 | 10   | Chunk 10's call                                                      |
| `ui/src/modals/toets-edit.ts`                       |   537 | 09   | Chunk 09's call                                                      |
| `ui/src/bridge/mock/mock-berichten.ts`              |   537 | 06   | No                                                                   |
| `ui/e2e/rubrics.spec.ts`                            |   534 | -    | No                                                                   |
| `ui/src/screens/toetsen.ts`                         |   530 | 08   | Yes, with `08 m5`/`m6`                                               |
| `crates/maatwerk-grades-wasm/src/lib.rs`            |   529 | 01   | Optional: tests out                                                  |
| `src-tauri/src/commands.rs`                         |   528 | 06   | No                                                                   |
| `crates/maatwerk-core/src/rubrics/tests.rs`         |   517 | 05   | No                                                                   |
| `crates/maatwerk-grades/tests/reference_goldens.rs` |   516 | 01   | No                                                                   |
| `ui/src/editor/ai/cards.ts`                         |   513 | 10   | Chunk 10's call                                                      |
| `ui/src/screens/opdrachten.ts`                      |   512 | 08   | No                                                                   |
| `ui/src/modals/rubric-editor.ts`                    |   512 | 09   | Chunk 09's call                                                      |
| `ui/src/modals/groep-edit.ts`                       |   505 | 09   | Chunk 09's call                                                      |
| `crates/maatwerk-core/src/auth/tests.rs`            |   505 | 02   | No                                                                   |
| `ui/src/modals/po-groepen.ts`                       |   501 | 09   | Chunk 09's call                                                      |

Just under: `crates/maatwerk-core/src/assignment/tests.rs` 499, `ui/src/bridge/api.ts` 498,
`ui/src/domain/rights.ts` 496 (`07`: split with m3), `crates/maatwerk-core/src/rights.rs` 492.

CSS, counted only (chunk 11): 16 423 lines in 49 files; eight over 500: `ui/src/style.css` 1824,
`ui/src/editor.css` 1044, `ui/src/styles/toetsen.css` 768, `login.css` 618, `item-cards.css` 596,
`beheer.css` 592, `editor-ai.css` 560, `controls.css` 558.

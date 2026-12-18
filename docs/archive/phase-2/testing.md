<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Testing (phases 1-2, archived)

`docs/testing.md` as it stood at 1.0 (step 55), archived in step 56 when the pixel baselines gave
way to ARIA snapshots (decision 241). Kept for the port-era sections: the harness assumptions the
goldens were captured with, the visual baselines in CI, the coverage matrix (reference behaviour
-> tests) and the step 10 security checks. Paths in it are as they were then; the live file is
[`docs/testing.md`](../../testing.md).

Strategy and layers: docs/archive/phase-1/PLAN.md section 5. This file holds the practical side: commands, the
golden format, harness assumptions, size budget and the **coverage matrix** (reference behaviour
-> tests), which the reviewer checks.

## Commands

| Command                                                 | Needs `_reference/`               | What it does                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                                              | no                                | UI unit tests, tool tests, fixture determinism, golden structure checks                                                                                                                                                                                                                                                              |
| `node tools/fixtures/generate.mjs <tiny\|school> <dir>` | no                                | Writes a synthetic data folder                                                                                                                                                                                                                                                                                                       |
| `node tools/numbers-golden.mjs`                         | no (cargo; PowerShell on Windows) | Rewrites the list-screen numbers golden (`crates/maatwerk-core/tests/fixtures/numbers`, `tiny` at a1/a1 and k0/a2) that `numbers_golden.rs` (Rust) and `ui/tests/numbers-golden.test.ts` (MockApi mirror) check                                                                                                                      |
| `npm run test:e2e`                                      | no                                | Builds the mock UI and runs Playwright: smoke, UI quirk fixes, CSP walkthrough (CI)                                                                                                                                                                                                                                                  |
| `npm run test:e2e:webkit`                               | no                                | The same suite in Playwright's WebKit (CI on macOS; also runs on Windows after `npx playwright install webkit` in `ui/`)                                                                                                                                                                                                             |
| `npm run test:visual -w ui [-- --update-snapshots]`     | no                                | Local screenshot comparison of 39 views, three looks; baseline is machine-specific, not committed                                                                                                                                                                                                                                    |
| `npm run test:visual:ci -w ui -- --project visual-ci-…` | no                                | CI, every job: the light look of every view against the committed baselines of that CI platform (`ui/e2e/visual-baselines/`)                                                                                                                                                                                                         |
| `npm run catalogue -w ui`                               | release `maatwerk-cli`            | Not a test, not in CI (step 53b): numbered 1500x1500 shots of every view (`001.png`…) for design reviews, `school` fixture, real Typst renders through `maatwerk-cli render-serve`; into `~/Pictures/maatwerk-shots/<date>` or `CATALOGUE_OUT`; names in `target/catalogue-index.txt`, failed steps in `target/catalogue-failed.txt` |
| `npm run dev:mock`                                      | no                                | The UI in a browser on the in-memory `MockApi` (`MAATWERK_FIXTURE=school` for more)                                                                                                                                                                                                                                                  |
| `npm run bindings`                                      | no                                | Regenerates `ui/src/bridge/bindings.ts` (`cargo test` fails while it is stale, ADR-0005); run it from PowerShell (Git Bash's `link` shadows MSVC's)                                                                                                                                                                                  |
| `npm run data:dev` then `npm run dev`                   | no                                | Synthetic `school` data in the current format in `data/` (refuses a non-empty folder), then the real app on it                                                                                                                                                                                                                       |

### UI tests (Step 3a)

- Vitest (`npm test`): `ui/tests/domain/*` run the TypeScript domain modules against the Step 2
  logic goldens; `ui/tests/store/*` run the ported `store.js` on a `MockApi` seeded with a golden's
  `data` folder (`ui/tests/store-session.ts`). The environment matches the harness (TZ, nl
  collation, frozen clock: `ui/tests/setup.ts`). Cases that pin reference behaviour the port fixes
  on purpose are compared after applying exactly that fix, named after the quirk (B22, T26, T27,
  B9). `ui/src/bridge/mock/mock-api.test.ts` is the bridge contract.
- Playwright (`ui/e2e`, mock build with the strict CSP): `smoke`, `quirks` (one test per UI quirk
  fix, written before the fix), `csp` (every view, no violations, no console errors), and the local
  `visual` project. `e2e/views.ts` lists the views; `e2e/helpers.ts` has `seedFiles` (replace
  fixture files before boot) and `withMock` (`MockApi.fail()` injects errors).

The goldens were captured from the reference app (`_reference/` at `0e30a70`) by a harness that
went at 1.0 with the other v1 paths (PLAN-2 decision 88, step 39a): `tests/golden/*.test.mjs`
check their structure, the Vitest and Rust tests compare the port with them. A golden changes
only when a step changes that output on purpose (decision 9): the Typst goldens are rewritten from
the port with `MAATWERK_BLESS=<why> MAATWERK_BLESS_IDS=<ids> cargo test` after the user's visual
check, with the reason in the commit message. The logic goldens' `data` cases (and the score
files of `score-writes`) were captured as v1 folders and converted once to the current format
in step 39b (user's OK: string student ids, `"N"` for `null`, the students wrapper, one file
per user, opdracht folders, the v3 exam fields); the tests read them as they are. The opdracht
folders there have no `main.typ`/`lib.typ` (the domain tests do not compile them).

## Layout

- `tools/fixtures/`: seeded generator, current format. `tiny` = 1 class (70 files); `school` = 4 subjects, 6
  jaarlagen x 4 classes, 600 students, 2 school years (5130 files, ~22 MB, never committed).
  `manifest.json` pins a SHA-256 over the generated tree. Edge cases: bonus/diag questions, `N`,
  invalid and missing scores, resit chain (herkansing + inhaal with another structure), cluster
  groups (students in two groups), empty exam, one-student exam, diacritics, apostrophes,
  tussenvoegsels, a very long name, Typst-special characters (`# $ " \ @ < > * _`), emoji
  (including ZWJ and flag sequences), grade overrides, saved couplings with deleted opdrachten,
  grade cards, opdrachten with PNG/JPG/SVG images, zero vragen, vragen in grids and figures, and
  long opdrachten with odd and even page counts.
- `tests/support/`: the golden codec (`golden.mjs`), the fixed clock, time zone and collation
  the goldens were captured with (`environment.mjs`), and small hand-built data folders in the
  current format for the Store tests (`scenario.mjs`). The reference harness that wrote the goldens and
  the verbatim reference shims went at 1.0 (step 39a).
- `tests/golden/logic/*.json`: logic goldens.

## Golden format

```json
{
  "format": 1,
  "suite": "grades",
  "description": "...",
  "reference": { "commit": "0e30a70...", "code": ["renderer/store.js:743-754 calcGrade", "..."] },
  "cases": [{ "id": "nterm-lo1", "rule": "BR 11.2", "input": {}, "output": {} }]
}
```

`rule` points into `docs/reference/business-rules.md` (`BR`), `data-files.md` (`DF`),
`typst-contract.md` (`TC`) or `quirks.md`. JSON cannot hold some JavaScript values, so they are
tagged: `{"$undefined": true}`, `{"$number": "NaN" | "Infinity" | "-Infinity" | "-0"}`,
`{"$throws": "TypeError: ..."}` for an exception, `{"$map": [[k, v], ...]}` and `{"$set": [...]}` for Map and Set. A case named `data` holds the scenario's data
folder for the other cases of that suite. Consumers (Vitest in Step 3, Rust in Steps 4-5) must
decode these tags.

## Harness assumptions

These make runs deterministic. Each is a choice about the environment, not about the code:

| Assumption                                                                        | Why                                                                                                                   |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Clock frozen at `2026-03-02T10:00:00` local (`environment.mjs`)                   | `_meta` timestamps, `currentSchoolYear()`                                                                             |
| `TZ=Europe/Amsterdam`                                                             | The school year turns over on 1 August local time                                                                     |
| `localeCompare` without a locale collates as `nl-NL`                              | The app runs on Dutch Windows; Node's default locale depends on the host                                              |
| IPC arguments and results pass through `structuredClone`                          | Same as Electron IPC                                                                                                  |
| `readdirSync` in `main.js` returns names in NTFS order (case-insensitive ordinal) | `fs:readAllJson` order decides e.g. which group a student gets (quirk B31); checked with `MAATWERK_READDIR_REVERSE=1` |
| `app.whenReady()` never resolves                                                  | No seeding, watcher or window during tests                                                                            |
| Admin-only flows run after `Store.loadYear(year, null)`                           | The admin view loads all groups (group-assignment CSV import)                                                         |

## WebKit (step 16a)

`npm run test:e2e:webkit` runs the e2e suite in Playwright's WebKit build: the engine of
WKWebView (macOS) and WebKitGTK (Linux), not the OS integration (menus, file dialogs, IPC). The
tests differ from Chromium only where the engine or Playwright does:

- A native `<select>` makes WebKit report a CSP `style-src-attr` violation (its own inner styles,
  no sample). `watchErrors` ignores exactly that message on WebKit; the Chromium run still fails
  on any inline style of the app.
- Playwright cannot grant clipboard access on WebKit: `pasteText` / `copySelection`
  (`e2e/grid-driver.ts`) fire the paste/copy event there, and use the real clipboard and keys on
  Chromium.
- `shadowRoot.getSelection()` is Chromium-only; SVG text is hit-tested per glyph (click with
  `force`, the app maps the point); Playwright's scrolling does not reach into a
  `content-visibility: auto` card (scroll with the element's own `scrollIntoView` first); a
  navigation while the first page still imports `app.js` logs "Importing a module script failed."
  (wait for the start screen first).
- On the macOS runner the specs press `ControlOrMeta` for select all, document end, undo and
  Ctrl+click: `Control+A` / `Control+End` are other actions on a Mac. Tests of the Ctrl keys
  themselves (G46) keep `Control`.
- Timing: a full parallel run is slower than Chromium; poll timeouts that assume Chromium speed
  may need more room (G52).

## Visual baselines in CI (step 16b)

User decision 2026-11-06: CI compares the **light look** of every view (`e2e/views.ts`) per
platform: `visual-ci-chromium` in the Windows job, `visual-ci-webkit` in the macOS and Linux
jobs. The baselines are committed in `ui/e2e/visual-baselines/<project>-<platform>/` (~2.5 MB
per platform), with `maxDiffPixelRatio: 0.002` for runner antialiasing. Dark and yellow stay
in the local `visual` project (exact, not committed).

- They come from CI only, never from a local machine (other fonts and antialiasing).
- A platform without a baseline folder writes its baselines in that run (a warning, the step
  passes) and uploads them as the artifact `visual-windows` / `visual-macos` / `visual-linux`:
  copy `visual-baselines/` from it into `ui/e2e/` and commit.
- An intended visual change: delete the affected folders (or files) and push; commit what the
  next run writes, after looking at it. A failed comparison uploads the expected, actual and
  diff images (`test-results/`) in the same artifact. Deleting single files keeps the other views
  compared: CI runs with `--update-snapshots=missing`, so that run writes the missing files,
  passes, and lists them in a warning (step 51). Copy only the
  platform's own folder (an artifact holds all three). A view can change within the tolerance, so
  a passing view is not proof that its baseline is current: take the list from the local `visual`
  project (exact) and also replace those.

## Size budget

| Area                     | Budget | Now    |
| ------------------------ | ------ | ------ |
| `tests/golden/logic/`    | 1 MB   | 414 KB |
| `tests/golden/typst/`    | 5 MB   | 2.6 MB |
| `tools/fixtures/assets/` | 50 KB  | 5 KB   |

## Coverage matrix

### Logic (`docs/reference/business-rules.md` section 11)

Suite = `tests/golden/logic/<suite>.json`, case ids after the colon.

| #   | Behaviour                                   | Golden                                                                                                                                 |
| --- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Linear grade, n = 1                         | grades: `linear-n1-*`, `calcGrade-sweep`                                                                                               |
| 2   | n-term bound lo1                            | grades: `nterm-lo1`, `calcGrade-sweep`                                                                                                 |
| 3   | n-term bound hi1                            | grades: `nterm-hi1`                                                                                                                    |
| 4   | n-term bounds lo2/hi2                       | grades: `nterm-lo2`, `nterm-hi2`                                                                                                       |
| 5   | n = 1.3 and spinner rounding                | grades: `nterm-1.3-*`; scoregrid: `nterm-spinner`                                                                                      |
| 6   | Full marks via bonus, Totaal `(+)`          | grades: `bonus-full-marks`; scoregrid: `grid-O0` row 0                                                                                 |
| 7   | Bonus partly compensating                   | grades: `bonus-partial`                                                                                                                |
| 8   | No entries                                  | grades: `empty-entries`                                                                                                                |
| 9   | All N                                       | grades: `all-N`, `all-N-string`                                                                                                        |
| 10  | Only a bonus question, N                    | grades: `only-bonus-N`                                                                                                                 |
| 11  | Only a diag question                        | grades: `only-diag`, `diag-and-normal`                                                                                                 |
| 12  | Only invalid values                         | grades: `only-invalid`, `invalid-plus-valid`, `negative-score`                                                                         |
| 13  | Partial entry                               | grades: `partial-entry`                                                                                                                |
| 14  | Only bonus/diag questions, with override    | grades: `only-bonus-diag-exam*`                                                                                                        |
| 15  | `max_points = 0`                            | grades: `max-points-0-*`; scoregrid: `normalizeScore-max-0`                                                                            |
| 16  | Decimal comma and odd input                 | scoregrid: `normalizeScore`; grades: `string-numbers`                                                                                  |
| 17  | Float accumulation                          | grades: `float-accumulation*`                                                                                                          |
| 18  | Rounding boundaries                         | display: `grade-boundaries`                                                                                                            |
| 19  | `isFail` at 5.45/5.46/5.5                   | display: `grade-boundaries`; stats: `gradeGroupIdx`                                                                                    |
| 20  | RTTI rounding                               | grades: `rtti-thirds`, `rtti-half-percent`                                                                                             |
| 21  | Override input                              | scoregrid: `parseGradeInput`, `sameOverride`                                                                                           |
| 22  | Override stale flag                         | grades: `override-*`; scoregrid: `grid-O0` gradeInfo                                                                                   |
| 23  | Override without scores                     | grades: `examResults-override-only`                                                                                                    |
| 24  | Resit worse than original                   | attempts: `student-1`, `computeBestGradeMap`; averages: `student-7` (group and profile)                                                |
| 25  | Resit tie                                   | attempts: `student-2`; averages: `student-6`                                                                                           |
| 26  | Override decides the best attempt           | attempts: `student-3`                                                                                                                  |
| 27  | Only the resit taken                        | attempts: `student-4`, `student-8`                                                                                                     |
| 28  | Original with null grade                    | attempts: `student-5`                                                                                                                  |
| 29  | Resit with another structure / n-term       | attempts: `student-6`; stats: `overview-summary`, `computeBestGradeStats`                                                              |
| 30  | Weighted year / SE averages                 | averages: `student-*` (`profileYearAvg`, `profilePtaAvg`, `groupYearAvg`), `examFamilies`, `dossierAverages`, `calcWeightedAvg-direct` |
| 31  | Score-grid summary rows vs overview         | scoregrid: `grid-O0`, `grid-O2`, `grid-one-row`; stats: `computeExamStats`                                                             |
| 32  | Histogram binning                           | stats: `makeHistBins`                                                                                                                  |
| 33  | Boxplot quartiles                           | stats: `boxStats`                                                                                                                      |
| 34  | Vraaganalyse with N and over-max            | stats: `overview-exam` (`qStats`, `qPcts`)                                                                                             |
| 35  | "Cijfer onder" threshold vs rounding        | opdrachten: `getOpdrachtAssignments` (students 1, 2, 6), `getOpdrachtAssignments-exact-boundary` (computed 5,45)                       |
| 36  | Card threshold input                        | scoregrid: `cijfer-onder-input`                                                                                                        |
| 37  | Coupling default vs saved                   | opdrachten: `getOpdrachtCoupling`, `getOpdrachtCijferCards`                                                                            |
| 38  | Same opdracht for two reasons               | opdrachten: `getOpdrachtAssignments` (students 3, 4)                                                                                   |
| 39  | Assignment sorting                          | opdrachten: `getOpdrachtAssignments` (order, student 4 last)                                                                           |
| 40  | `opdrachtMatchesExam` matrix                | opdrachten: `opdrachtMatchesExam-matrix`                                                                                               |
| 41  | Rapport inclusion                           | rapport: `compileRapport-exam-jaarlaag-3` (students 5, 6, 7, 8)                                                                        |
| 42  | Leeradvies bracket at 40/70, no I row       | rapport: `getScoreBracket`, `compileRapport-*`                                                                                         |
| 43  | Class average rounded before the percentage | rapport: `compileRapport-exam-jaarlaag-3` (`class_avg` 1.3 -> `class_pct` 43)                                                          |
| 44  | CSV parser                                  | csv: `parseCSV-*` (19 cases)                                                                                                           |
| 45  | Student CSV mapping                         | csv: `student-csv`, `student-csv-lowercase-comma`                                                                                      |
| 46  | `currentSchoolYear`                         | ids: `currentSchoolYear`                                                                                                               |
| 47  | `makeExamId`, `volgnummer`                  | ids: `makeExamId`, `makeGroupId`, `upsertExam-volgnummer-meta`                                                                         |
| 48  | Unknown `rtti` tag throws                   | grades: `unknown-rtti-tag`                                                                                                             |

Beyond section 11: group CSV and group assignment import (csv: `group-csv`,
`group-assignment-csv`, BR 9.3-9.4, quirk D34), score-file write format (score-writes:
`sequence`), exam warnings (stats: `computeExamWarnings`), colour scales (display), rapport
helpers (`sanitizeTypstMarkup`, `fmtNum`, `subjectDisplayName`, `scoreDotColor`), name and group
helpers (ids: `fullName`, `jaarlaagFromStamklas`, `sortStudents`, `group-name-parsing`).

### Storage and sync

`docs/specs/storage-spec.md` rows S01-S40 were pinned on the reference by
`tools/reference-shims/storage.test.mjs` until 1.0 (removed with the harness, step 39a); the Rust
storage tests (`crates/maatwerk-core/src/storage/tests.rs`, ids `s01`...) cover the rows.

### Typst (`docs/reference/typst-contract.md` section 10)

Each case in `tests/golden/typst/<case>/` calls a real reference IPC handler on the `tiny` fixture
and stores `case.json` (call arguments, handler result with paths normalised to `<app>`, the
wrapper sources the handler wrote, PDF page count, page sizes and text per page via pdf.js, SVG page
facts) plus one 30 ppi PNG per page, rendered by the reference CLI from the recorded wrapper with
the reference arguments plus `--format png`. Batches with several jobs store text and page
structure only. `tests/golden/typst.test.mjs` checks that the PNG hashes match.

History (the harness went at 1.0, step 39a): regen needed the Typst packages `@preview/cetz:0.3.4`, `@preview/unify:0.8.0` and `oxifmt` in the
local package cache (`%LOCALAPPDATA%\typst\packages`), because the reference does not vendor them
(quirk T1); the script stops if they are missing, so Typst never downloads them silently. The
temporary app folder gets a copy of the reference's `include/fonts` plus Maatwerk's bundled Noto
Color Emoji (`main-process.mjs`, `EMOJI_FONT`; `_reference/` stays untouched), and PNGs are
rendered with `--ignore-system-fonts`, so they do not depend on the machine (quirk T2). PNGs use 30 ppi instead of the 110-144 ppi in typst-contract.md section 10, to keep the
repo small (size budget); Step 5 renders its own PNGs at the same 30 ppi for the comparison.

| #   | Candidate                                                           | Golden case(s)                                                                 |
| --- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | Base template, placeholder header, student mode                     | `opdracht-base-template`, `opdracht-placeholder-pdf`                           |
| 2   | Base template, answers mode                                         | `opdracht-base-template-answers`, `opdracht-grid-answers`                      |
| 3   | Header text injection, emoji observaties                            | `opdracht-lib-features`, `opdracht-images-student`, `opdracht-grid-no-answers` |
| 4   | Empty observaties (quirk T19)                                       | `opdracht-grid-no-answers`                                                     |
| 5   | lib.typ features, images (PNG, JPG, SVG)                            | `opdracht-lib-features`, `opdracht-images-student`, `opdracht-zero-vragen`     |
| 6   | SVG preview, cursor marker (none drawn since main.typ 2), 10+ pages | `svg-preview`, `svg-preview-cursor`, `svg-preview-many-pages`                  |
| 7   | Batch duplex, failing job                                           | `batch-duplex`, `batch-answer-key`, `batch-error`                              |
| 8   | Rapport, one student                                                | `rapport-one-student`                                                          |
| 9   | Rapport, class, override, markup in leeradvies                      | `rapport-valid` (11 students, histogram, long and Typst-special names)         |
| 10  | Rapport edge cases                                                  | `rapport-no-watermark` (T4), `rapport-tiny` (T26), `rapport-markup` (T27)      |
| 11  | Diagnostics name the opdracht file, not `_preview_`                 | `svg-preview-error`, `batch-error`                                             |

Multi-page opdrachten: `opdracht-long-odd` (3 pages), `batch-duplex` (long-even 4 pages).

### Not covered yet, on purpose

| Behaviour                                                                | Where it will be covered                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Legacy `migrate()`                                                       | Not ported (Step 1 decision); behaviour recorded in `data-files.md` |
| Grid interaction (numpad `.` -> `N`, typing, undo, paste)                | Step 3 Playwright smoke tests (UI behaviour, DOM-bound)             |
| Presence files (`users/<id>.json`), local session, photos                | Step 4 Rust tests against `data-files.md`                           |
| Opdracht image and `.typ` file IPC (list, save, import, copy, delete)    | Step 4 Rust tests                                                   |
| Rapport with a 3-page first section (footer still "/ 2", contract 10.10) | Step 5 parity tests                                                 |

## Security checks before the cutover (Step 10, 2026-11-03)

- `cargo deny check licenses bans sources advisories`: ok (advisories use the RustSec database,
  the same as `cargo audit`, which is not installed here; the two quick-xml advisories via Typst
  0.14.2 stay ignored with reason in `deny.toml`).
- `npm audit --omit=dev`: 0. `npm audit` (with dev): 12 moderate, all eslint /
  typescript-eslint -> minimatch (GHSA-g3hv-75wg-m249, ReDoS), dev-only, not shipped.
- CSP (`ui/vite/csp.ts`, `tauri.conf.json`): no `unsafe-inline` / `unsafe-eval` in the app,
  `object-src 'none'`, connect only to IPC and `maatwerk-out`; unchanged since Step 6.
- `innerHTML` audit (U8): 83 sinks; U8 fixed; student ids and observatie lists escaped; nothing
  else with teacher text unescaped (commit `92ab971`).
- Typst sandbox: absolute and drive paths and non-embedded packages refused
  (`assignment::tests::absolute_paths_and_unknown_packages_are_not_readable`).
- Path fuzzing: `paths::tests::any_accepted_path_resolves_under_root` (proptest).
- `/security-review` on the branch: no findings. Whole-codebase review: `docs/archive/phase-1/reviews/step-10.md`.

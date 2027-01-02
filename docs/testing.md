<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Testing

What runs, where it lives and when a test may change. The gate (`/step-finish`, `CLAUDE.md`
"Commands") runs all of it except the catalogue. The phase 1-2 version of this file, with the
harness assumptions of the port, the pixel baselines and the coverage matrix against the
Electron app, is [`docs/archive/phase-2/testing.md`](archive/phase-2/testing.md).

## Commands

| Command                                                                    | What it does                                                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                                                                 | Vitest (UI) and the node tests (`tools/**/*.test.mjs`, `tests/**/*.test.mjs`)                                                  |
| `cargo test --workspace` (PowerShell)                                      | Rust unit and integration tests, the grade rules, the Typst and numbers goldens, the bindings check                            |
| `npm run test:e2e` / `npm run test:e2e:webkit`                             | Builds the mock UI, runs Playwright in Chromium / WebKit, ARIA snapshots included                                              |
| `npm run catalogue -w ui -- [--views <tags>] [--out <dir>]`                | Screenshots of every view (or some sections) for a design check; not a test, not in CI; needs the release `maatwerk-cli`       |
| `npm run catalogue:compare -w ui -- <before> <after>`                      | One HTML page with two catalogue runs side by side                                                                             |
| `npm run dev:demo` / `npm run build:demo -w ui`                            | The public demo (mock build, `demo` fixture, role picker, banner): dev server, or a build into `ui/dist-demo`                  |
| `npm run readme:shots`                                                     | The README screenshots from the demo build into `docs/images/readme/`; not a test; needs the release `maatwerk-cli`            |
| `npm run demo:renders`                                                     | The demo's pre-rendered Typst output into `ui/src/demo/renders/` (commit it); needs the release `maatwerk-cli`                 |
| `node tools/fixtures/generate.mjs <tiny\|school\|demo\|beoordeling> <dir>` | Writes a synthetic data folder (`npm run data:dev` puts `school` in `data/` for `npm run dev`); `demo` also prints a summary   |
| `node tools/numbers-golden.mjs` (PowerShell)                               | Rewrites the list-screen numbers golden that `numbers_golden.rs` and `ui/tests/numbers-golden.test.ts` check (`/numbers-diff`) |
| `npm run bindings` (PowerShell)                                            | Regenerates `ui/src/bridge/bindings.ts`; `cargo test` fails while it is stale (ADR-0005)                                       |
| `npm run dev:mock`                                                         | The UI in a browser on the in-memory `MockApi` (`MAATWERK_FIXTURE=school` for the big fixture, `demo` for the demo's school)   |

## The suites

- **Rust** (`cargo test --workspace`). `crates/maatwerk-grades`: the grade rules
  (`docs/reference/grade-rules.md`), with `tests/reference_goldens.rs` on the logic goldens.
  `crates/maatwerk-core`: unit tests next to the code (storage rows `s01`… after
  `docs/specs/storage-spec.md`, paths, rights, vault, locks) and `tests/` for Typst
  (`typst_*.rs`), the numbers golden, the AI CLI fake and cross-process locking.
  `src-tauri/src/command_tests.rs` checks every command's rights against
  `tests/rights/session-commands.json` (`docs/reference/rights.md`).
- **Vitest** (`npm test`, `ui/`): modules next to their source (`*.test.ts`) and `ui/tests`
  (`domain/` on the logic goldens, `screens/`, the numbers golden on the `MockApi`, the CSP and
  offline checks, bundle licences). `ui/src/bridge/mock/*.test.ts` is the bridge contract: the
  mock must answer as the Rust commands do.
- **Node tests** (`npm test`): the tools (`tools/*.test.mjs`) and the golden structure
  (`tests/golden/*.test.mjs`, also the PNG hashes of the Typst goldens).
- **Playwright** (`ui/e2e`, mock build with the strict CSP, Chromium and WebKit): one spec per
  area (`toetsen`, `po`, `editor`, `rights`, …), `csp.spec.ts` (every view, no violation, no
  console error), `aria.spec.ts` (below). `e2e/views.ts` lists every screen and modal;
  `e2e/helpers.ts` has `login`, `seedFiles` (replace fixture files before boot) and `withMock`
  (`MockApi.fail()` injects errors). `real-pdf.spec.ts` needs the release CLI and skips without.

## Goldens

The goldens are **Maatwerk's own regression tests** (decision 243). They were captured from the
Electron app during the port; the `reference` field in each file is that history and stays as it
is. A golden changes only when a step changes that output on purpose, with the user's OK:

- Typst goldens (`tests/golden/typst/<case>/`, checked by `crates/maatwerk-core/tests/typst_*.rs`):
  `MAATWERK_BLESS="<step and why>" MAATWERK_BLESS_IDS="<case>,<case>" cargo test …` after the
  user's look at the new output; the reason goes in the commit message.
- Logic goldens (`tests/golden/logic/*.json`): read by the grades crate and Vitest; edited by
  hand, with the reason in the commit message.
- Numbers golden (`crates/maatwerk-core/tests/fixtures/numbers`): `node tools/numbers-golden.mjs`;
  `/numbers-diff` shows the before/after table the user approves.

Golden file format (logic):

```json
{
  "format": 1,
  "suite": "grades",
  "description": "...",
  "reference": { "commit": "0e30a70...", "code": ["renderer/store.js:743-754 calcGrade"] },
  "cases": [{ "id": "nterm-lo1", "rule": "BR 11.2", "input": {}, "output": {} }]
}
```

A suite of Maatwerk's own rules (`categories`, `onderwerpen` and its `-profiel` and `-rapport`) has `decisions` ("M3 decisions 40, ...") instead of
`reference`; its `rule` is a sentence.

`rule` points into `docs/reference/business-rules.md` (`BR`) or `typst-contract.md` (`TC`).
Values JSON cannot hold are tagged: `{"$undefined": true}`,
`{"$number": "NaN" | "Infinity" | "-Infinity" | "-0"}`, `{"$throws": "TypeError: ..."}`,
`{"$map": [[k, v], ...]}`, `{"$set": [...]}` (`tests/support/golden.mjs` decodes them). A case
named `data` holds the data folder (current format) for the other cases of its suite.

## Test environment

The JavaScript tests run in a fixed environment (`tests/support/environment.mjs`, used by
`ui/tests/setup.ts`), so results do not depend on the machine:

| Setting                                              | Why                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| Clock frozen at `2026-03-02T10:00:00` local          | `_meta` timestamps, `currentSchoolYear()`                             |
| `TZ=Europe/Amsterdam`                                | The school year turns over on 1 August local time                     |
| `localeCompare` without a locale collates as `nl-NL` | Teachers run Dutch systems; Node's default locale depends on the host |

Playwright runs with `locale: 'nl-NL'`, `timezoneId: 'Europe/Amsterdam'` and a 1280x800 window
(`ui/playwright.config.ts`).

## ARIA snapshots (decision 241)

`ui/e2e/aria.spec.ts` opens every view of `e2e/views.ts` and compares its accessibility tree
(roles, names, text, states) with `ui/e2e/aria.spec.ts-snapshots/<view>.aria.yml`: the whole
page for screens, the top dialog for modals. They replaced the pixel baselines in step 56.
`ui/e2e/niveaus-aria.spec.ts` does the same for the views with two marks and with Bloom.
Chromium and WebKit share the files (both gave the same tree for every view).

- A step that changes a view re-records that view only:
  `npm run test:e2e -w ui -- aria --update-snapshots=changed`, then read the YAML diff before
  committing. A diff in a view the step did not touch is a regression: fix it, do not re-record.
- Playwright writes most numbers as regexes (`\d+`, `\d+,\d+`) itself; text that depends on the
  clock or the release (dates, `versie 1.0.0`) must be a regex too (`/…/` in the YAML).
- The files are written by Playwright: Prettier and the SPDX check skip the folder.
- The snapshots check structure and text, not looks. The look is the user's call (next section).

## Catalogue and design check (decision 242)

The catalogue (`ui/e2e/catalogue.spec.ts`, step 53b) shoots numbered 1500x1500 screenshots of
every view on the `school` fixture with real Typst renders (`maatwerk-cli render-serve`). Each
section has a tag (`@toetsen`, `@po`, `@admin`, `@instellingen`, …; see the spec).

Before/after for a step that changes the look, into an ignored folder (the scratchpad, or
`target/`), never committed:

```powershell
# Each side with its own CLI: the PDF shots use that side's Typst templates.
git switch main;            cargo build --release -p maatwerk-cli
npm run catalogue -w ui -- --views toetsen,po --out <scratch>/before
git switch step/M1.2-slug;  cargo build --release -p maatwerk-cli
npm run catalogue -w ui -- --views toetsen,po --out <scratch>/after
npm run catalogue:compare -w ui -- <scratch>/before <scratch>/after   # <scratch>/compare.html
```

Each run writes `index.txt` next to the images; the compare page pairs shots by name, so a shot
that failed in one run does not shift the rest. Failed steps are listed in
`target/catalogue-failed.txt`, with a screenshot in `target/catalogue-debug/`.

## WebKit

`npm run test:e2e:webkit` runs the suite in Playwright's WebKit: the engine of WKWebView (macOS)
and WebKitGTK (Linux), not the OS integration. The tests differ from Chromium only where the
engine or Playwright does:

- A native `<select>` makes WebKit report a CSP `style-src-attr` violation (its own inner styles,
  no sample). `watchErrors` ignores exactly that message on WebKit; the Chromium run still fails
  on any inline style of the app.
- Playwright cannot grant clipboard access on WebKit: `pasteText` / `copySelection`
  (`e2e/grid-driver.ts`) fire the paste/copy event there, and use the real clipboard and keys on
  Chromium.
- `shadowRoot.getSelection()` is Chromium-only; SVG text is hit-tested per glyph (click with
  `force`); Playwright's scrolling does not reach into a `content-visibility: auto` card (scroll
  with the element's own `scrollIntoView` first); a navigation while the first page still
  imports `app.js` logs "Importing a module script failed." (wait for the start screen first).
- On macOS the specs press `ControlOrMeta` for select all, document end, undo and Ctrl+click.
  Tests of the Ctrl keys themselves keep `Control`.
- A full parallel run is slower than Chromium; poll timeouts may need more room.
- WebKit on Windows has known `dragTo` failures (`ROADMAP.md` intake); CI runs WebKit on macOS
  and Linux.

## Fixtures

`tools/fixtures/` is a seeded generator in the current data format; nothing in it is real.
`tiny` = 1 class (70 files); `school` = a whole school (`school.mjs`): five secties, 533 students,
two school years (~3900 files, never committed). It has klas 1-3 per class (havo, havo/vwo, vwo,
gymnasium) and klas 4-6 per vak, a combination of its own per sectie, and planned toetsen without
scores in periode 3 of the current year. Its odd cases, one of each: a student who changed group
(`5h wisa1`), a student without a group (`901101`), a toets for only some of its groups (`HV5A02`), a
group made after the toetsen (`2e nat`), a student of klas 4 who follows natuurkunde with klas 5
(`5h nat1`), a student who stayed down a year, one who went from vwo to havo, a student in both
vakken of a combination (last year, `5v wisa1` and `5v wisc1`), cluster groups (`6 nat cluster`, and
`6 wi cluster` without a vak), an empty toets, one with a single student, a diagnostic one, one with
only a total, a PO, weging 0, n-term 0 and 2,5, three wrongly typed scores (`HV303`), an inhaaltoets
with other questions and a link to a deleted opdracht. `demo` = the public demo's made-up wiskunde sectie
(`demo.mjs`, `demo-content.mjs`; PLAN.md M1.1): six school years up to 2026-2027, about 850
students a year who keep their id while moving through the classes, about 6200 files, checked by
`demo.test.mjs`. Its onderwerpen and leerlijnen are in `demo-onderwerpen.mjs`: the suggestions of the catalogue in the bovenbouw (so
an update of the catalogue changes this fixture), own domeinen in the onderbouw. One toets, 1.4 of `H1Awi`, is entered for three quarters
and has one overwritten grade. In the current year the toetsen of `HV2Cwi` have two marks (2.2 with a Cesuur), 3.2 of klas 3 havo has OBIT and 3.4 a
Cesuur (`BEOORDELING`). `beoordeling` (`beoordeling.mjs`, 34 files) = klas 2 of wiskunde with a class havo/vwo, a havo and a vwo
class, and a toets of every taxonomie and cijferbepaling of 1.6; a fixture of its own, so the numbers and hashes of the others stay. `manifest.json` pins a SHA-256 over the generated
tree (`npm test` checks it). Edge cases: bonus and diagnostic questions, `N`, invalid and
missing scores, a resit chain with another structure, cluster groups, empty and one-student
exams, diacritics, apostrophes, tussenvoegsels, a very long name, Typst-special characters
(`# $ " \ @ < > * _`), emoji (ZWJ and flags), grade overrides, couplings with deleted
opdrachten, opdrachten with PNG/JPG/SVG images, zero vragen, long opdrachten with odd and even
page counts. `tests/support/scenario.mjs` builds small data folders by hand for the store tests.

## Size budget

| Area                             | Budget | At 1.0 |
| -------------------------------- | ------ | ------ |
| `tests/golden/logic/`            | 1 MB   | 414 KB |
| `tests/golden/typst/`            | 5 MB   | 2.6 MB |
| `tools/fixtures/assets/`         | 50 KB  | 5 KB   |
| `ui/e2e/aria.spec.ts-snapshots/` | 1 MB   | 340 KB |

<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-19 (M1.1 sub-tasks b-e done; at stops 1 and 2)
Branch: `step/M1.1-readme-demo` (from `main` `bc580f2`, tags `step-56` and `phase-3`)

## Phases 1-2 in short

- **Phase 1** (steps 0-10, tags `step-00` … `step-10`, `v0.2.0-parity` … `v0.3.x`): the
  Electron app ported to Rust + Tauri 2 with a TypeScript UI.
- **Phase 2** (steps 12-56, tags `step-13` … `step-56`, `v0.4.0` … `v1.0.0`): redesign, data
  format v3 (encrypted, normalised), `maatwerk-grades`, toetsen, PO, observaties, opdrachten,
  three-OS builds. **1.0.0 released on 2026-12-18.** Step 56 set up phase 3 (milestones).
- Archive: `docs/archive/` (`README.md` says what is where); STATE up to step 55 is
  `docs/archive/phase-2/STATE.md`, step 56 is `docs/archive/phase-2/state/step-56.md`.

**Current step:** M1.1 (below).

## Open questions

- Stops 1 and 2 together (user 2026-12-19): the user clicks through the demo
  (`npm run dev:demo`), edits the README pitch (decision 28) and gives the author name for the
  credits (decision 29; the draft uses the copyright line's name).
- The editor preview in the demo is the mock's canned text PDF, not a Typst render (the demo
  has no Typst in the browser). Keep it, or hide the preview in the demo?

## Step M1.1 (2026-12-18, on `step/M1.1-readme-demo`): README and demo

Plan: `PLAN.md` section 4, "M1.1" (sub-tasks a-g, size M).

- [x] Start: `step-56` and `phase-3` tagged on `bc580f2` and pushed. Baseline gate green (fmt,
      clippy, cargo test, lint, typecheck; Vitest 2075 passed, node tests pass).
- [x] Planned in Claude desktop (2026-12-19): `PLAN.md` M1.1 has sub-tasks a-g and two stops;
      `ROADMAP.md` lists M2-M8.
- [x] a. `demo` fixture profile (`tools/fixtures/demo.mjs`, `demo-content.mjs`, checks in
      `demo.test.mjs`, manifest entry). Decisions 36 (VG gets `wisb3` and `wisb4`, so C and D
      are `wisc5`, `wisd6`) and 37 (bovenbouw stamklassen `H4A`-`H4C`, `V4A`-`V4B`, `G4A`) taken
      with the user. About 840 students a year, 5905 files; validate-data: 0 errors (only the
      "geen stempel" warnings every generated fixture has); the ten opdrachten compile.
- [x] Stop 0 (2026-12-19): the user checked the summary and student paths: "Data looks right".
- [x] User 2026-12-19: c, d and e run straight after b; stops 1 and 2 are taken together after e.
- [x] b. Demo mode: `vite --mode demo` (`npm run dev:demo`, `build:demo` into `ui/dist-demo`)
      sets `__MAATWERK_MOCK__` and `__MAATWERK_DEMO__` (`ui/vite/modes.ts`); the `demo` fixture
      is the default there. `ui/src/demo/`: role picker (docent Joost van Dalen, voorzitter
      Marieke Hoogland, Beheerder; `MockApi.loginWithoutPin`), banner at the bottom (bottom
      centre, so no layout moves), canned AI (`MockAi.script`, a seeded conversation on "Haakjes
      wegwerken", proposals before the last line), wiskunde syllabus list. Hidden: Over Maatwerk
      Gegevensmap and log folder, Instellingen group Gegevens. `ui/vite/demo-guard.ts` fails any
      build that bundles `src/demo/` outside demo mode or `src/bridge/mock/` outside the mock
      builds. Checked by hand in a browser (scratchpad shots); e2e 675 passed.
- [x] d. `docs/install.md` (English): install per OS, checksums, data folder, backup,
      problems, distributing the exe; developer link map in `docs/dev-setup.md`; README
      section references in release.md, manual-test.md, ci.yml, a test comment repointed.
      Published release notes unchanged.
- [x] c. `npm run readme:shots` (`ui/playwright.readme.config.ts`,
      `ui/e2e/readme-shots.spec.ts`): demo build, docent, 1440x900 light, no banner or toasts,
      real Typst renders (`ui/e2e/real-renders.ts`, shared with the catalogue; needs
      `cargo build --release -p maatwerk-cli`). Four PNGs in `docs/images/readme/`, 736 KB in
      all, not further optimised (no PNG tool in the project). Fixture update: demo RTTI
      templates `wi_1`-`wi_6` (manifest 5911 files) so the rapport shows a leeradvies; the
      rapport shot is page 19 (Amira de Jong, G1Fwi).
- [x] e. Dutch README draft: pitch (Excel; observatie → opdracht), demo link, four
      screenshots, what it does, schoolleiding/ICT (no server, nothing sent except the
      teacher's own AI use, encrypted folder, snapshots, AGPL), install, credits, licence.
- **Next action:** stops 1 and 2 (open questions). Then sub-task f (Pages deploy; the user sets
  Pages > Source to "GitHub Actions" first) and g (`/step-finish`).

Gotchas:

- `npm test` run at the same time as `cargo test` failed 6 Vitest files without a failing test
  (load under contention); alone it passed twice. Run them one after the other.
- Exam file names may be at most 64 bytes (`invalid_path`): demo exam ids come from a short key
  (`wi-vg5-b-t1-2021-2022`), not from the title.
- The demo's grade estimate in `demo.mjs` only steers the moves and is never written; the app's
  numbers come from `maatwerk-grades`. The mock bundle with the demo is 10.5 MB (544 KB gzip):
  relevant for the Pages deploy (sub-task f).
- Vite allows one `vite preview` per project (`vite:command-lock`): a preview left running (for
  example the demo on :1430) makes `npm run test:e2e` fail to start. Stop it first.
- `ui/e2e/zz-scratch*.spec.ts` are git-excluded but `test:e2e` runs them: delete scratch specs
  before the suite.
- The editor preview in the mock (and the demo) is the canned text PDF, not a Typst render; for
  stop 1.

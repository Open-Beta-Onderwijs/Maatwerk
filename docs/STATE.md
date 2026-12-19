<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-19 (M1.1 sub-task a done; at stop 0)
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

- Stop 0: the user checks the demo fixture summary and a few student paths in the mock app.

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
- **Next action:** stop 0. The user runs `MAATWERK_FIXTURE=demo npm run dev:mock` and checks the
  summary (`node tools/fixtures/generate.mjs demo <dir>`); then sub-task b (demo mode).

Gotchas:

- `npm test` run at the same time as `cargo test` failed 6 Vitest files without a failing test
  (load under contention); alone it passed twice. Run them one after the other.
- Exam file names may be at most 64 bytes (`invalid_path`): demo exam ids come from a short key
  (`wi-vg5-b-t1-2021-2022`), not from the title.
- The demo's grade estimate in `demo.mjs` only steers the moves and is never written; the app's
  numbers come from `maatwerk-grades`. The mock bundle with the demo is 10.5 MB (544 KB gzip):
  relevant for the Pages deploy (sub-task f).

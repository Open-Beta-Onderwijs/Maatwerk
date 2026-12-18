<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-18 (M1.1 started; waiting for the step plan)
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

- M1.1 opening questions (see the step section): asked on 2026-12-18, not answered yet.

## Step M1.1 (2026-12-18, on `step/M1.1-readme-demo`): README and demo, questions first

Plan: `PLAN.md` section 4, "M1.1" (still a stub: sub-tasks and size to be planned).

- [x] Start: `step-56` and `phase-3` tagged on `bc580f2` and pushed. Baseline gate green (fmt,
      clippy, cargo test, lint, typecheck; Vitest 2075 passed, node tests pass).
- **Next action:** the user answers the opening questions or brings the planned step section
  from Claude desktop; then fill in `PLAN.md` M1.1 (sub-tasks, stops, size) and start the
  first sub-task.

Gotchas:

- `npm test` run at the same time as `cargo test` failed 6 Vitest files without a failing test
  (load under contention); alone it passed twice. Run them one after the other.

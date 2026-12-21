<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-21 (M3.1 started)
Branch: `step/M3.1-vak-model`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

## Step M3.1 (2026-12-21, on `step/M3.1-vak-model`): Vak model, catalogue and migration planner (core)

Plan: `PLAN.md` section 4, "M3.1" (sub-tasks a-f, size L; M3 decisions 32-35, 37-39, 42, 43,
53, 57-64, 68-70, 77, 80).

- [x] Start (2026-12-21): branched from `main` after PR #24 (M2 close-out). The two local
      planning commits that #24 missed (`docs(M3): plan and design round 21` and the M3.7
      opening questions) are cherry-picked onto this branch and reach `main` with this PR.
      Baseline gate green (fmt, clippy, cargo test, lint, typecheck, `npm test`).

- [x] a. Catalogue (`18955cec`): `tools/vakcodes/vakcodes.mjs` (BWB repository XML, version in
      force from 2026-10-22; header guards; vmbo 1337 split over two rows merged) writes
      `assets/vakcodes/bijlage-vi.json` (havo/vwo 102, vmbo 305 vakken);
      `niet-combineerbaar.json` (1027 with 1024-1026); `vakken::catalogue` with tests. No new
      dependency; a `THIRD_PARTY_LICENSES.md` row (law text, Auteurswet art. 11).
- [ ] Stop 0: catalogue summary given to the user (2026-12-21), waiting for the OK.

**Next action:** after the OK at Stop 0, sub-task b (the model in `maatwerk-core::vakken`, docs,
schemas, `types.ts`).

## Open questions

None.

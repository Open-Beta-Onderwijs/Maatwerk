<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-22 (M3.1 stop 0 answered)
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
- [x] Stop 0 (2026-12-22): OK from the user. (1) The beproevingen in the havo/vwo table
      (1151, 1155, 1171) stay behind "Meer tonen". (2) The vmbo beroepsgerichte vakken
      (profielvakken, profielmodules, keuzevakken) go behind "Meer tonen" too: a school has
      only a few (M3 decision 33 amended). (3) Schooljaar 2026-27 counts as exam year 2027.

- [x] b. Model (2026-12-22): `vakken::model` (`SchoolVakken`, `problems`, `combination_problems`),
      `validate-data` checks it when `school.json` has `vakken`; docs section "Vakken (1.3)",
      schemas and samples (validated with ajv), `types.ts`. Tell the user at stop 1: `codes` is per
      table (`havoVwo`, `vmbo`), not per schoolsoort; only `secties.<key>.vakken` says which sectie
      a vak is in (no `sectie` field on the vak); two vakken without a badge letter are fine when
      they share no schoolsoort.

**Next action:** sub-task c (rights of the bestuur on `combinaties`; `storage::SUBJECTS` replaced by
the secties of `school.json`). The user wants no waiting between sub-tasks: work on to stop 1.
Note for M3.3: the mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie
under "Meer tonen"; the beroepsgerichte vakken belong there too.

## Open questions

None.

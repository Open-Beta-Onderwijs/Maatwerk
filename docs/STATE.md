<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-22 (M3.2 started)
Branch: `step/M3.2-migration`

Phases 1-2, M1 and M2 are history: `docs/archive/` (`README.md` says what is where).

## Step M3.2 (2026-12-22, on `step/M3.2-migration`): Migration to 1.3 and vakcodes everywhere

Plan: `PLAN.md` section 4, "M3.2" (sub-tasks a-g, size XL; M3 decisions 36, 38, 41, 47, 55, 58,
59, 62, 63, 65-69, 76-79, 82).

- [x] Start (2026-12-22): branched from `step/M3.1-vak-model` (`e5da4a52`), not from `main`: PR #25
      was still in CI and the user asked to start. Baseline: the full gate was green on that same
      commit. A fix that PR #25 still needs is merged into this branch. After its merge: tag
      `step-M3.1` on the merge commit, then merge `main` into this branch.
- [x] Before a: `migrate_13.rs` split into `read.rs`, `exams.rs` and `derive.rs` (review M3.1 n2),
      no change in behaviour.

**Next action:** a. The run (`Core::open`, claim, backup, the plan applied, `schema_version` 5).
The user said (2026-12-22) to go on without asking until a stop: stop 1 comes after f.

Note for M3.3: the mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie
under "Meer tonen"; the beroepsgerichte vakken belong there too.

## Open questions

None.

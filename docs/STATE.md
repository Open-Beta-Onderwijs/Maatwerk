<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-22 (M3.2: a-f done, at stop 1)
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

- [x] a. The run: the core part is done (`migrate_13::run`): claim, backup `voor-1.3 <date>.zip`,
      `minAppVersion`, the plan stored in `snapshots/migratie-1.3.json`, every file rewritten from
      it, `schema_version` 5 last. A file from a 1.2 snapshot is converted with the stored plan when
      it is restored.
- [x] c. Core readers (`dcd19323`): rights, locks, copying to a sectie, Berichten, numbers and
      validation read `vak` and `vakken` through `vakken::items`; the wiskunde subcategories are
      left only in `migrate_13/old.rs`. `by_variant` is now `by_vak` (the UI still reads
      `byVariant`: d), the scope of a linked test has `vakken` instead of `variants`. Which groups
      an exam names (`groepen`) counts from M3.4 on; Berichten uses it for the badge letters only.

- [x] d + e together (`5cacc21b`), because the mock runs on the fixtures. UI and mock read vakcodes;
      `tiny`, `school` and `demo` are in the 1.3 format, `generate.mjs --format 1.2` writes the old
      one. Goldens re-blessed for the format; in the numbers golden only the order of the trend
      changed. Parity Rust/mock is clean on all three fixtures.

- [x] b. `src-tauri/src/migration.rs` runs it in `Core::open`, status in `CoreSlot` (event
      `migration:changed`, command `migration_status`); `ui/src/screens/migration.ts`. Version
      1.3.0, new folders in the 1.3 format (M3 decisions 83, 84). Tried through `Core::open` on
      encrypted 1.2 copies of `tiny`, `school` and `demo`: 45-65 s each, a second start does
      nothing. The result equals the 1.3 fixtures but for the order of `groepen` and ties within a
      periode (the migration keeps the old order), and the Klassieke talen sectie.

- [x] f. `data-files-v3.md` (the migration), `rights.md`, `business-rules.md`, `manual-test.md`
      (M-MIG13), release notes `1.3.0.md` and Nieuw in deze versie.

**Next action:** wait for the user's OK on `docs/notes/M3.2-numbers.md` (stop 1). Then stop 2: build
the exe (`npm run build:exe`) for the user's check on a copy of real data. PR #25: the macOS job
failed on `driver_reports_external_writes_but_not_own_writes` (a late event for `config.json`, no
code of M3.1) and was started again.

To tell the user at stop 1: in `school` the wiskunde exams are taken by other students than before
(so those numbers differ by the fixture, not by a rule); ARIA snapshots that changed outside the
planned views: vak chips in the observatie and opdracht modals, the order of the secties and the
first vak in Instellingen (by name).

On this PC the full Rust tests in the background were stopped once for low memory: run them per
package with `-j 3`.

The user said (2026-12-22) to go on without asking until a stop: stop 1 comes after f.

Note for M3.3: the mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie
under "Meer tonen"; the beroepsgerichte vakken belong there too.

## Open questions

1. Stop 1: are the number differences in `docs/notes/M3.2-numbers.md` fine (the trend by periode; an
   onderbouw wiskunde group counts only its own vak)?

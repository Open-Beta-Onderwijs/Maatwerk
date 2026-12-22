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

- [ ] a. The run: the core part is done (`migrate_13::run`): claim, backup `voor-1.3 <date>.zip`,
      `minAppVersion`, the plan stored in `snapshots/migratie-1.3.json`, every file rewritten from
      it, `schema_version` 5 last. A file from a 1.2 snapshot is converted with the stored plan when
      it is restored. Not yet called by the app: see Next action.
- [x] c. Core readers (`dcd19323`): rights, locks, copying to a sectie, Berichten, numbers and
      validation read `vak` and `vakken` through `vakken::items`; the wiskunde subcategories are
      left only in `migrate_13/old.rs`. `by_variant` is now `by_vak` (the UI still reads
      `byVariant`: d), the scope of a linked test has `vakken` instead of `variants`. Which groups
      an exam names (`groepen`) counts from M3.4 on; Berichten uses it for the badge letters only.

**Next action:** d and e together (the mock runs on the fixtures), then the call in `Core::open` with b. If the
app migrated now, its readers would still look for `subcategory`. With that call: the workspace
version to 1.3.0 (an app that says 1.2.0 is read-only in a migrated folder) and new folders at
`schema_version` 5 with vakken in `school.json`; `devtools.rs` follows.
The user said (2026-12-22) to go on without asking until a stop: stop 1 comes after f.

Note for M3.3: the mock `M3VakkenScherm.dc.html` names only vervallen, beproeving and OCW-licentie
under "Meer tonen"; the beroepsgerichte vakken belong there too.

## Open questions

None.

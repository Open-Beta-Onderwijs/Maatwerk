# Review: step 54b, removal of the migration code and the pre-0.47 tolerances (decisions 196-212)

Reviewer: fresh-context subagent, 2026-12-12. Scope: `git diff 801f9e5~1..HEAD` on
`step/54-normalise` (commits `17f7935`..`9bbaef7`, 201 files). Checked against the inventory
`docs/phase-2/step-54-normalise.md` (N1-N21, "Then removed in 54b", "Removed in 54b without a
normalise rule"), the 54b part of `docs/STATE.md`, `CLAUDE.md` and PLAN.md Appendix C. I read
`storage::check_folder`, `Storage::open_with_lock_dir`, `seed_initial_data`, `init_encrypted`,
`Codec::for_folder`/`new_folder`/`vault_for`/`entry`, `devtools.rs`, `validate::validate`, the
Tauri start (`state.rs` `Core::open`), `error.rs`, the UI start screen (`startup-error.ts`,
`errors.ts`, `app.ts`), `snapshots.rs` (`find_intact_copy`, `restore_file`, `write_zip_of`),
`key_copies::restore_key_file`, the CLI (`main.rs`, `vault.rs`, `stats.rs`, `data.rs`) and every
N-rule hunk in core, UI and mock. Checks run: `cargo test -p maatwerk-core --lib` for `storage::`,
`devtools`, `validate::`, `snapshots::`, `locks::` (139 pass), `bash tools/check-spdx.sh` (clean).
The gate was not rerun. The tree is unchanged apart from this file.

## Summary

54b does what it says. I found no blockers and no majors. The refusal is complete: every way in
by path (`Storage::open`, `Codec::for_folder`, `validate`, the CLI `stats`/`numbers`/
`validate-data`/`admin`/`rubric`, the Tauri start) goes through `check_folder` before anything is
written. On a refused folder the only side effects are `create_dir_all` on a folder that already
exists and the commit-lock folder, which is local. So nothing is seeded, keyed or backed up, and
`state.rs` has a test for exactly that. A new folder gets the keyless `Codec::new_folder`. It
refuses every encrypted file with `key_file`, lists only plain-kept files, and is swapped for the
encrypted codec at seeding. No route is left that writes an `encrypts` file in plaintext. An
encrypted folder whose `config.json` has not synced yet (key file, its copy or `.mwk` names
present) still opens, and so does an empty folder. The removals match the inventory column, both
in core and in the UI.

The minor findings below are about the edges: an old shape can come back through a snapshot
restore (m1); one leftover N20 tolerance in the single-write guard (m2); the mock still reads the
single observatie `subject` (m3); `maatwerk-cli encrypt` can stamp a real pre-0.47 folder as
normalised (m4); stale current-state docs (m5); a test gap for the CLI refusal (m6).

The five deliberate keeps are all fine (see "Verified OK").

## Blocker

None.

## Major

None.

## Minor

### m1. A snapshot restore can bring back a pre-0.47 shape into a normalised folder

`crates/maatwerk-core/src/snapshots.rs:565` (`find_intact_copy`), `:594` (`restore_file`).
Snapshots are kept for up to 12 months by default (`monthly: 12`), so a folder normalised by 0.47
still has zips made before the run. "Herstellen uit snapshot" picks the newest intact copy of a
damaged or tampered file and writes it back unchanged (only `_meta` is refreshed). Picture a file
whose last few snapshots are bad too, or that did not exist since, while an intact copy only
survives in a monthly zip from before the 0.47 run. The restore then writes the old shape, and
the code that read it is now gone. Concrete cases:

- an observatie with only `subject` gets an empty vakken list and disappears from every catalog;
- one without `toetstypes` fits no test (`obsFits`, `misfits`);
- a PO grading without `projectgroep` is no longer shown (`groupSource`);
- a resit with its own observaties makes every family save refuse.

This is not the "refused older folder" path, so decision 201's guarantee has a hole here. The
trigger is rare, but it lands in the repair flow, where the admin trusts the result.

Fix: skip a snapshot whose zipped `config.json` (plain, always in the zip) lacks
`genormaliseerd: true`, both in `find_intact_copy` and in `restore_file` (refuse with a Dutch
message). Add a test with a zip whose `config.json` has no marker.

### m2. N20: the single-write guard still lets a resit keep observaties the original lacks

`crates/maatwerk-core/src/locks.rs:666-672` (`guard_family_member`). `save_exam_family` (`:785`)
now refuses any attempt observatie the original lacks (decision 207), but the single-exam path
still excuses one the attempt `had` on disk: `gained = … !root_obs.contains(o) &&
!had.contains(o)`. Example: the resit has `["o1","eigen"]` on disk and the original has `["o1"]`.
A single write of `["eigen","o1"]` (reordered, so `had != new_obs`) passes. The same family
through `save_exam_family` is refused ("De observaties van een herkansing … zijn die van het
origineel"). The inventory names only `locks.rs:795-805`, but the `had` tolerance in this guard
is the same N20 "keeps its own" case. `ui/e2e/toetsen.spec.ts:675-688` ("editing an attempt keeps
its observaties locked") still seeds a resit with `obs_ids: ['eigen-obs']`, a pre-0.47 shape, and
relies on it.

Fix: drop `had` from `gained` (keep the `had != new_obs` "unchanged write passes" rule, which is
about links that already did not fit). Seed that e2e test with the original's observaties.

### m3. The mock still reads an observatie's single `subject`; the Store still converts it

- `ui/src/bridge/mock/mock-locks.ts:275`: `scope()` falls back to `x.subject`. The core's
  `obs_vakken` (`locks.rs:946`) now reads `subjects` only (N8), so mock and core disagree on the
  lock scope of such a file. The mock must mirror the core.
- `ui/src/store/catalog.ts:62-65`: `upsertObservation` still destructures `subject` and turns it
  into `subjects`. It is harmless on the write side, but it is the N8 tolerance the inventory
  lists (`catalog.ts`), and `subject` is gone from the `Observatie` type.
- `ui/src/modals/observatie-edit.ts:96`: the comment "Legacy single-subject field." is stale.

Fix: `subjects: ids(x.subjects)` in the mock; `subjects: obs.subjects?.length ? obs.subjects :
[subject]` in the Store; drop the comment.

### m4. `maatwerk-cli encrypt` stamps any plain folder as normalised, also a real pre-0.47 one

`crates/maatwerk-core/src/devtools.rs:120` (`seal_folder`), `:166` (`check_plain`), `:189`
(`sealed_config`). The check only refuses a folder that is already encrypted. A plain v3 folder
from 0.9-0.32, or a `decrypt` copy of an unnormalised v4 folder, is sealed with
`genormaliseerd: true` and no shape check. With `--env` holding the production KEK (the developer
path in `docs/release.md`), the result is a folder that 1.0 opens with every pre-0.47 shape. That
bypasses decision 201 ("open it with 0.47 first"), and the tool's doc says the source "must
already have the current shape" without enforcing it.

Fix: refuse a source whose `config.json` lacks `genormaliseerd: true`. `decrypt` keeps the field
(`plain_config` keeps the other fields), so round trips still work. Let
`tools/fixtures/generate.mjs:689` and `tests/support/scenario.mjs:83` write the marker. Or at
least refuse `schema_version` < 3 and print a warning naming decision 201.

### m5. Docs that describe current behaviour still describe removed things

- `docs/reference/data-files-v3.md:41`: "A `fotos/` or `users/` folder … `validate-data` names
  it". The v2-leftover check went (N18).
- `data-files-v3.md:45`: "`schema_version` is **3**" under the `config.json` heading. Current
  is 4 + marker.
- `data-files-v3.md:64`: "Readers treat an absent field as the default". `validate-data` now
  errors on a missing `kind`/`diagnostic` (only the crate keeps the default).
- `docs/parity.md:179,184`: `migrate_data_folder`/`migrateDataFolder` and CLI `migrate` are
  listed as current commands.
- `crates/maatwerk-cli/Cargo.toml:4`: the description says "validate-data, migrate, …".
- `docs/manual-test.md:31` (M-START-3): "on a converted copy (M-MIG-1) change
  `"schema_version": 2`". M-MIG-1 is 0.29-only now, and the current value is 4.

Fix: update these lines. For the parity table, strike through or move to a "removed in 54b" note.

### m6. No test that the CLI number tools refuse an older folder

STATE 54b.4 names this regression: before, `stats` read a plain folder as empty. Now
`stats.rs:238` goes through `Codec::for_folder` and `:54` through `Storage::open`, but neither
`crates/maatwerk-cli/tests/stats.rs` nor a unit test checks that a plain or unmarked folder gives
`unsupported_folder` (`validate` and `Storage::open` do have tests). Fix: one CLI test with a
plain `schema_version: 3` folder and an unmarked v4 folder, asserting a failing exit code and the
code/message.

## Nit

### n1. The start screen shows the refusal sentence twice

`src-tauri/src/error.rs:104` sets the message to `OLDER_FOLDER`, and `startup-error.ts:45-51`
shows the same Dutch sentence as advice, so the screen reads it twice ("Technische melding: Deze
gegevensmap is …"). Either keep an English technical message for this code, or leave the detail
line out when it equals the advice.

### n2. Seeding can stamp an unsynced, unmarked v4 folder as normalised

`storage/mod.rs:787-802`. Picture an encrypted folder where only `sleutels.json` has arrived so
far (no `config.json`, no `gebruikers/`, no year). It counts as `new`, and seeding writes
`config.json` with the marker (`Expect::Missing`) plus an admin. If the folder is in fact an
unnormalised 0.46 folder, it is now certified. The user confirmed that no such folder exists,
and this is the pre-existing review-18 behaviour plus the marker. Worth one line in
`docs/reference/data-files-v3.md`, or seed only when nothing encrypted exists.

### n3. Golden `ids.json` now deviates from the reference without a record

`tests/golden/logic/ids.json:166`: `fullName({id: 7, name: "Oude Naam"})` is now `#7`. The
file's `reference` block still cites `store.js:376-380`, which returns `name`. The change is
justified (N12, approved), but it is a parity deviation. Record it in `docs/parity.md` or
`docs/reference/quirks.md`, or drop that input case from the golden.

### n4. Numeric student ids are warnings while the core now ignores them

`rights/scores.rs:158` (`id_string`) and `locks.rs:200` read only string ids now (N11), so a
numeric id in a group's `student_ids` or a score's `student_id` silently gives no rights. Yet
`validate.rs:576` and `:1315` (and the students list, `:389`) still only warn, while a numeric
question id is now an error (`:1274`). Make them errors for consistency.

### n5. Stale comments

- `locks.rs:1144` ("an older single `subject` that becomes the same `subjects` list");
- `ui/src/domain/wis-subs.ts:17` ("empty: every group fits");
- `src-tauri/src/commands.rs:333` and the generated `bindings.ts:74` ("Writes
  `users/<userId>.json`"; the inventory listed `bindings.ts:74`);
- `typst_svc/world.rs:38,47,52,399` (`/data/fotos` examples; the inventory's "Typst `fotos`
  docs");
- `storage/mod.rs:101` and `typst_svc/rapport.rs:50` ("`fotos/` before format v3").

### n6. A test case was swapped instead of kept

`outputs.rs:571`: `"snapshots"` became `"ontbreekt"` in the "cannot be shown" list, because
`create_with_lock_dir` now makes `snapshots/`. That is fine if showing `snapshots/` in Explorer
is acceptable. If not, keep a case for it.

## Verified OK

- **Refusal (focus 1):** `check_folder` order is right. A readable `config.json` decides:
  4 + `true` opens; none/1-4/4-without-marker/`false` is `unsupported_folder`; 5+, a string or a
  fraction is `unsupported_schema`. Without a readable one: an encrypted sign opens, data markers
  or a year folder with nothing encrypted are refused, and an empty folder opens. An I/O error
  other than NotFound is an I/O error, not a refusal. `Codec::for_folder` calls it first.
  `validate` reports it as a `Version` error and returns before walking. The Tauri start maps it
  to `ErrorCode::UnsupportedFolder` before seeding, the watcher, presence pruning or the key
  cache. `app.ts` no longer branches on migration, and `isUnusableFolder` covers the new code.
  The UI text matches decision 201 word for word, and so does the core constant. "Andere map
  kiezen…" stays available.
- **Nothing written to a refused folder:** `DataDir::open` only `create_dir_all`s (a no-op on
  an existing folder), and `CommitLock::new` writes in the local lock folder. The test
  `state.rs:555` (`an_older_folder_is_refused_at_start`) checks there is no key file and no
  backup. `restore_key_file` can write only a key file that decodes the folder's own names
  (harmless).
- **New-folder codec (focus 2):** `vault_for` errors `key_file` for every `encrypts` path
  (seal, open, physical), and `entry` marks plain-named data files and `.mwk` names `Foreign`.
  `seed_initial_data` runs `init_encrypted` before any data write and then switches codec. If
  seeding fails, every data write fails closed. Snapshots are always `Stored`. `find_intact_copy`
  treating `Missing` as intact is equivalent to before, because a keyless codec cannot open any
  encrypted entry and old plain zips were removed by the v4 migration. Test
  `a_new_folder_before_seeding_writes_nothing_plain` covers it.
- **N-rules (focus 3):** N1/N3/N19 (modules gone), N2 (the all-four rule gone; `wis_sub_problem`
  is shared by the write guard and validate), N5 (the guess gone; `herkansing.ts`/`toets-edit.ts`
  default `roman`), N6/N11 (validate errors), N7 (no `toets` default in core, UI, mock or
  group-overview; a new observatie starts on Toets in the form), N8 in core and the main UI paths
  (except m3), N9, N10 (`withUsedValues` gone; the core keeps "empty allows all", which the
  inventory did not list), N12, N13, N14 (`groupSource` own group only), N15/N21 (comments only;
  no PNG branch exists), N16, N17 (core and mock read only `berichten-gelezen/`), N18 (watcher,
  snapshots, validate), N20 in `save_exam_family` and `resitObsIds` (except m2).
- **Deliberate keeps:** `withExamDefaults` is save-side only and keeps new exams complete. The
  UI `studentId` number case is UI-internal input coercion, and writes stay strings. A numeric
  jaarlaag was never normalised, so `jaarlaag_text` must stay. A rubric's single `subject` is
  the current rubric shape. `examStructureMode` defaulting to `roman` matches every editor's
  default and only applies to POs (no questions). All five are fine.
- **Tests (focus 4):** the removed tests covered migration, plain folders or removed
  tolerances. The plain `reset-pin` test's assertions live on in
  `reset_pin_works_on_an_encrypted_folder`. The new tests cover refusal (`schema_version_c1`,
  validate, Tauri start, UI unit, e2e C1), the keyless codec, and seal/decrypt round trips. The
  numbers golden is sealed per case. The `ids.json` change is justified by N12 (see n3).
- **CI/tools (focus 5):** `.github/workflows/ci.yml` uses `encrypt --test-key`; no `migrate`,
  `rename-ids` or `normalise` is left in code, CI or tools. `check-spdx.sh` excludes the new
  `tests/fixtures/folder`. ADR-0012, `architecture.md`, the cutover runbook (history banner) and
  `manual-test.md` M-MIG-6 are consistent, apart from m5.
- **Project rules (focus 6):** no `tauri` in `maatwerk-core`; SPDX clean (one new file,
  `devtools.rs`, has it); new UI and validate texts are Dutch; no grade numbers are computed
  outside `maatwerk-grades`; fixtures are synthetic.

## Verdict

Mergeable once m1-m4 are fixed or explicitly accepted by the user. m1 and m4 are the two ways an
old shape can still reach a 1.0 folder. m5/m6 and the nits are cheap clean-ups.

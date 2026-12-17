# Review 1.0, chunk 02: core storage, vault, auth, rights, paths, edit locks

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `779565a`.

Scope: `crates/maatwerk-core/src/` `storage/` (with `codec`, `atomic`, `commit`, `entity`,
`key_copies`), `vault/`, `auth.rs` + `auth/`, `rights.rs` + `rights/`, `paths.rs`, `locks.rs` +
`locks/`, `integrity.rs`, `data_location.rs`, their in-file tests and
`crates/maatwerk-core/tests/cross_process.rs`.

Read: `CLAUDE.md`, ADR-0012 (whole, with the settled sections), `docs/reference/rights.md`,
`docs/reviews/security-1.0.md` (findings and resolution, so they are not repeated here), the
step-41b review's M1 and the step-16 review's m1/m2 where a trace led there; every source file
of the scope in full; the test files by test name, with the storage concurrency, commit-lock,
long-path, seeding and key-copy tests read in full. Traced outside the scope only where a caller
mattered: `src-tauri/src/state.rs` (`Core::open`, `open_located`), `src-tauri/src/commands.rs`
(`write_json`, `delete_file`), `src-tauri/src/data.rs` (`save_choice`),
`opdracht_images.rs` (`list`, `copy`, `delete_all`), `ui/src/screens/choose-folder.ts`. Workspace
greps for every `pub` item that looked unused. No code was changed and no checks were run.

## Summary

The storage layer is careful and well tested where it has been reviewed before: CAS on the plain
content under a commit lock that covers threads, handles and processes (tested with three
processes), an unchanged write skipped so a fresh nonce does not wake every PC, the tamper state
kept per file and writes to a tampered file refused, deterministic AES-SIV names with conflict
copies decoded and skipped, the key file never replaced silently, and the vault pinned by
known-answer vectors, truncation and bit-flip sweeps and a deflate-bomb cap. The rights code
matches `rights.md` row by row; its checks read `old` outside the commit lock, but every UI write
is CAS-only (`commands.rs:200-211`), so the check and the write see the same version. The
security fixes of 55a.3 hold, with one gap in the read cap (m2).

The two majors are both in first-run seeding of a shared folder that is still syncing. An empty
folder (the UI even suggests one) is seeded with a brand-new school key without a confirmation,
so a second key can end up in the shared folder (M1). And whenever `gebruikers/` has not
arrived yet, the app writes a PIN-less `gebruikers/admin.json` at the same encrypted name as the
real admin's file, which OneDrive then resolves as a conflict, possibly in favour of the PIN-less
one (M2). The minors are about the key-fit test, durability of the atomic write under
encryption, a fail-closed flag that never goes false, and edit-lock scans under the commit lock.

Counts: 0 blockers, 2 majors, 6 minors, 7 nits.

## Findings

### Blockers

None.

### Majors

**M1. An empty or still-syncing folder is seeded with a new school key without asking.**
`crates/maatwerk-core/src/data_location.rs:176-177` (`check_chosen` accepts an empty folder, or
one with only noise files), `src-tauri/src/state.rs:210` (`Core::open` calls
`seed_initial_data` on every open), `crates/maatwerk-core/src/storage/mod.rs:782-792` (`new` and
`init_encrypted`), `ui/src/screens/choose-folder.ts:19` ("Kies dan een lege map; Maatwerk vult
hem."). The step-16 review raised this as m1 (backlog: "an empty-folder confirmation"); since
step 41b the consequence is a new key, not only a stray `config.json`. Scenario: a teacher on a
newly linked PC picks the shared folder before OneDrive has put anything in it (or two
colleagues start a new sectie's empty folder at the same moment). `seed_initial_data` finds no
users, no years, no `config.json` and no key file, and `init_encrypted` writes a fresh
`sleutels.json`, `snapshots/sleutels.json`, `config.json` and an admin under that key. When the
real files arrive, OneDrive keeps both versions of `sleutels.json` and `config.json` as a
conflict pair, and which one keeps the name depends on the client. The key-fit check does not
catch the wrong one: `key_copies::names_fit` (`key_copies.rs:147-158`) accepts a key when **any**
`.mwk` name in `gebruikers/` or the root decodes, and the locally seeded admin decodes under the
new key. So if the new key wins, every PC opens the folder with it, every real file is
`Entry::Foreign` (skipped by every listing), the app looks like a fresh school with one PIN-less
admin, and teachers can start entering data under the wrong key. The data is on disk, but
recovery needs a developer. ADR-0012 and layout report section 5 say a new key is never made
for an existing folder; the code holds that only once the folder's files are visible. Why it
matters: the first use on every new PC is exactly when the folder is still syncing. Fix: never
seed from `Core::open` silently; seed only when the user confirmed "nieuwe gegevens beginnen"
for this folder (a flag passed from the choose-folder screen, stored in the local config), and
say on that screen that a shared folder must finish syncing first. Make `names_fit` require that
**most** (or all) decodable-looking names in `gebruikers/` and the root decode, not any one, and
report a mixed folder as a key error. Tests: an empty folder is not seeded without the
confirmation; a folder holding names of two keys is refused.

**M2. A PIN-less admin is written whenever `gebruikers/` has not synced yet.**
`crates/maatwerk-core/src/storage/mod.rs:776-779` (`has_users` from `list_dir("gebruikers")`; a
missing folder lists empty), `:804-806` (`if !has_users { self.seed_admin()? }`, independent of
`new`), `:812-834` (`seed_admin`, `Expect::Missing`). Unlike M1 this needs no empty folder: on a
newly linked PC that already has `config.json`, `sleutels.json` and the year folders but not yet
`gebruikers/` (OneDrive downloads in no fixed order), the codec is encrypted and the folder is
not new, yet `seed_admin` runs. `Expect::Missing` holds locally, so it writes
`{"id": "admin", "isAdmin": true}` without `pinHash` at the physical name the real
`gebruikers/admin.json` has (same key, same AES-SIV name). When the real file arrives OneDrive
makes a conflict copy of one of the two. If the seeded one keeps the name, the shared folder's
admin has no PIN and no recovery codes: the real admin cannot log in with their PIN, and anyone
at any PC can claim the admin with `set_first_pin_as` (`auth.rs:383-426`), which ADR-0006 and
the security review treat as the strongest role. The step-41b M1 fix covered the plain-codec
variants of this path, not this one; `review_18_m1_seeding_never_stamps_a_folder_that_has_data`
(`storage/tests.rs:1143`) asserts no admin is seeded only when `config.json` is missing. Fix:
seed the admin only in the same run that created the folder (`new` and this run wrote
`config.json` or the key file), never in a folder that already had a `config.json` or a key file
when it was opened. A folder without users then shows the login screen's "no users" state (or a
"wacht tot de map klaar is met synchroniseren" notice). Test first: a folder with config, key
file and a year but no `gebruikers/` gets no admin file.

### Minors

**m1. The key-fit check accepts any key for a folder without names in `gebruikers/` or the root.**
`crates/maatwerk-core/src/storage/key_copies.rs:147-158` (`!seen` returns true), `:48-55`
(`key_file_copy`), `:76-118` (candidates: the second copy, then **every** school's key cached on
this PC sorted by file name, then the zips). When `sleutels.json` and its copy are missing and
`gebruikers/` and the root have not synced (or are empty), the first cached key file of any school
this PC ever opened fits, and "Sleutel herstellen" writes it as both `sleutels.json` and
`snapshots/sleutels.json`. Once the real files sync, `for_folder` refuses the folder and a second
restore finds the right copy, so it is recoverable, but the restore has overwritten the second
copy with a foreign key on the way. Fix: refuse to restore when no name can be checked ("de map is
nog niet compleet"); prefer the cache entry whose file name equals the folder's `schoolId` when
any copy names it; never write `snapshots/sleutels.json` from a copy that was not checked against
names.

**m2. The 65 MiB read cap (security m3 fix) misses the plain root files; `config.json` has no
sharing retry.** `crates/maatwerk-core/src/storage/mod.rs:959` (`check_folder`:
`fs::read(config.json)`), `key_copies.rs:30, 51, 66, 78, 93` (`fs::read` of `sleutels.json`, its
copy and the cache files). These are read on every start of every PC, so a planted multi-GB
`config.json` or `sleutels.json` (folder access, the threat of m3) is still read whole into
memory. Separately, `check_folder` uses plain `fs::read` while `codec::read_root` uses
`read_retrying`: a sharing violation while OneDrive replaces `config.json` fails `Storage::open`
with an I/O error screen instead of retrying. Fix: read both through `atomic::read_capped` (a key
file is a few hundred bytes; a 64 KiB cap as for the zip entry fits) with `read_retrying`.

**m3. The atomic write is not durable, and its in-place fallback leaves an encrypted file
"tampered".** `crates/maatwerk-core/src/storage/atomic.rs:46-54` (`fs::write` of the temp file,
no `sync_all` before the rename), `:102-107` (after six sharing errors, or at once on any other
rename error, `fs::write(path, bytes)` in place). With plain JSON a torn file was a parse error;
with encryption a torn or zero-filled file (power loss after the rename but before the data
reached the disk, or a crash during the in-place fallback) fails authentication, is marked
tampered and becomes read-only for every PC until the admin restores it from a snapshot, losing
everything since that snapshot. The fallback also writes while another process holds the file,
so a colleague's PC can read half a file at that moment (transient, cleared on the next read).
Fix: `sync_all` the temp file before the rename (one flush per save is cheap next to the Argon2
and decrypt work already done); for encrypted paths return the error instead of the in-place
write (the UI keeps the change and the next save retries), keeping the fallback for plain files
only. A failure test with a rename that always fails on an encrypted path.

**m4. `observatie_usage` reports `complete: true` when exam or rubric files were skipped.**
`crates/maatwerk-core/src/locks/usage.rs:75, 94` treat only a folder error as incomplete, but
`Storage::read_all_json_named` (`storage/mod.rs:464-466, 475-482, 486`) silently skips a file
that stays locked after the retries, is over the read cap, is tampered or does not parse. An
exam that links an observatie but is unreadable right now is then missing from the usage, so the
Observaties tab shows the observatie as unused and offers to narrow or delete it, the opposite of
the fail-closed rule of review 37 m2. The core guards (`locks::links_of`) do fail closed, so the
write is still refused; the harm is a UI that offers what the core then refuses with a less clear
message. Fix: a variant of `json_files` that reports skipped files (or count them) and set
`complete = false` when any exam or rubric file was skipped.

**m5. The edit-lock guards rescan every score file of the vak several times under the commit
lock.** `crates/maatwerk-core/src/locks.rs:587, 596, 605` (`exam_has_data` up to three times in
one `guard_exam`, each `score_records` reads and decrypts every file of
`<year>/scores/<vak>/`), `:470-480` (`family_has_data`: one full scan for the original and one
per attempt), `:536-553` (`guard_wis_subs`: another scan). These run inside
`commit_bytes_checked`, so every other write of this PC (score saves of the same teacher in
another window, presence) waits. With 600 students of a vak and Files On-Demand (each read may
hydrate a file) an exam edit that removes a question and changes the total mode of a family with
two resits reads 2400 files under the lock. Correct, only slow. Fix: read `score_records` once per
guard call and pass the records down; compute the family's data in one pass.

**m6. Temp files are listed as real files in plain folders.**
`crates/maatwerk-core/src/storage/atomic.rs:172-177` names temp files `<target>.<pid>-<n>.tmp`;
`codec.rs:215-220` maps any plain name in a plain folder to `Entry::File`, so `Storage::list_dir` (`mod.rs:502-526`) returns
`main.typ.4242-7.tmp` in an opdracht folder while a save is in flight, and forever after a crash.
`opdracht_images::copy` (`opdracht_images.rs:284-290`) then copies such leftovers into a new
opdracht. In encrypted folders the temp name is `Foreign` and skipped, and
`opdracht_images::list` filters by image extension, so only the plain opdracht folders are hit.
Fix: treat names matching the temp pattern (`*.tmp`, as `validate.rs:263` already recognises) as
`Entry::Foreign` in `Codec::entry`, plain folders included.

### Nits

- **n1. Unused or test-only public API.** `rights::Access::admin` (`rights/access.rs:141`, no
  caller anywhere, though its doc says "tests and core-internal reads");
  `Storage::stamp_issues` (`storage/mod.rs:336`, tests only: the C19 map is kept and logged but
  never shown); `KeyFile::rotate` and `Kek::is_test` (`vault/keys.rs:265, 114`, vault tests
  only; rotation has no production path, which is fine as a tested capability);
  `locks::unlocked` (`locks.rs:124`) is `pub` while its doc says nothing else may call it and its
  only callers are in the crate (`pub(crate)`).
- **n2. Docs drift.** `auth.rs:7-8` still says "anyone with write access to the folder can edit
  them" (true before ADR-0012); `storage/mod.rs:500` is a doc line over 100 columns;
  `base32.rs:7-8` promises "two physical names must never decode to the same logical name", but
  `decode` accepts either case (`base32.rs:45`), so on a case-sensitive file system (Linux)
  `ABC.mwk` and `abc.mwk` both list as the same logical file.
- **n3. `check_folder` runs twice per open.** `storage/mod.rs:227-228`: `check_schema()` and then
  `Codec::for_folder`, whose first line is `check_folder` again.
- **n4. `Vault::open_with_cap` reserves four times the body up front.** `vault/mod.rs:256`
  (`Vec::with_capacity(plain.len() * 4)`): for a large deflated body this allocates up to about
  256 MiB before inflating. Only authenticated (Maatwerk-written) data gets there, so harmless;
  `read_to_end` grows the buffer anyway.
- **n5. `Storage::delete` has no sharing retry.** `storage/mod.rs:716`: reads and renames retry
  sharing errors (review 4a m6), a delete fails at once while OneDrive holds the file; only
  `opdracht_images::delete_all` wraps it in `delete_retrying`.
- **n6. `ensure_dir` ignores `minAppVersion`.** `storage/mod.rs:742-750` checks the gast guard but
  not `read_only()`, so an app that must be read-only still creates empty year folders
  (`ensure_year`). Harmless, but inconsistent with `remove_empty_dir`, which checks both.
- **n7. Each rights check decrypts the year's groups of every vak.** `rights/scores.rs:384-399`
  (`YearGroups::read` via `read_all_json`) runs per score save, and `check_writable`
  (`storage/mod.rs:304`) decrypts `school.json` once more per write. Milliseconds on a local
  OneDrive copy; worth a note if score saves ever feel slow on a network share.

## Test coverage

**Storage.** Every spec row S01-S27, S37, S38 has a named test; CAS across handles and threads,
the update queue's cleanup, the commit lock held by "another process" (an OS lock on the lock file
with a 50 ms timeout, deterministic), three real processes incrementing one counter
(`tests/cross_process.rs`), long paths over 260 characters with non-ASCII names, sorted listings,
`minAppVersion` in every state, the gast guard, seeding once, review 18 M1 and 41b M1. Encrypted:
names and contents, plain exceptions, conflict copies, unchanged-write skip, tamper marking and
the photo exception, a folder without its key, another school's key. Gaps: seeding an empty
folder (M1) and a folder without `gebruikers/` (M2); a folder with names of two keys (M1); restore
with no checkable names and another school's cached key (m1); `check_folder` on a locked or huge
`config.json` (m2); a rename that always fails on an encrypted path (m3); `observatie_usage` with
an unreadable exam (m4).

**Vault.** Strong: XChaCha20-Poly1305 and AES-SIV known-answer vectors (RFC 5297, Wycheproof),
RFC 4648 base32 vectors, pinned format, every changed byte and every truncation refused, moved and
swapped files, unknown key ids and rotation, the deflate bomb, name limits, conflict-copy
decoding, key file round trip, test-key refusal, master-key parsing and the split. Missing: a
mixed-case name on a case-sensitive file system (n2).

**Auth, rights, locks.** Time is injected (`Instant`, `SystemTime` passed in), so the throttle
tests have no sleeps. Rights cover every row of `rights.md` for reads and writes per role,
including decisions 218-220 and the wiskunde variants; the PIN-field stripping is tested in
`src-tauri/src/command_tests.rs`. Edit locks cover every rule of `edit-locks.md` with
fail-closed reads. Nothing flaky found: the threaded tests assert outcomes, not timings.

## Files over ~500 lines

- `src/storage/tests.rs`: 1245, tests by spec row. No split needed.
- `src/locks.rs`: 1176 (about 1170 code). Worth a split along its own sections: the observatie
  rules (`links_of` to `guard_obs`, about 350 lines) to `locks/observaties.rs` and the exam and
  family rules (about 440 lines) to `locks/exams.rs`, leaving `has_data`, the kinds and the
  dispatch in `locks.rs`.
- `src/storage/mod.rs`: 1070 (about 1065 code). Optional: folder setup and checks
  (`init_encrypted`, `create_key_file*`, `check_folder`, `DATA_MARKERS`, about 200 lines) to
  `storage/folder.rs`; `LocalSession` and the base64 helpers do not belong to the shared folder
  either.
- `src/rights/tests.rs`: 972; `src/locks/tests.rs`: 700; `src/vault/tests.rs`: 615;
  `src/rights/access/tests.rs`: 567; `src/auth/tests.rs`: 505. Test files of independent cases;
  no split needed.
- `src/auth.rs`: 621 (about 615 code). One concern (PINs, codes, throttle, session); no split
  needed. `src/rights.rs` is just under the limit at 492.

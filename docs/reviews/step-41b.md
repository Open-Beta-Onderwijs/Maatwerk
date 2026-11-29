# Review: step 41b, encrypted storage (ADR-0012)

Reviewer: fresh-context subagent, 2026-11-29. Scope: `git diff step-41..HEAD` on
`step/41b-encrypted-storage` (up to `6360052`, 61 files). Checked against ADR-0012, the approved
layout report `docs/phase-2/step-41b-storage-layout.md` sections 1-10, PLAN-2 step 41b and
CLAUDE.md, plus the crypto checklist (nonces, associated data, key handling, failure paths,
leaks). Read-only: I ran no builds or tests. Each finding below comes from reading the code and
tracing it by hand. None was confirmed by running it.

The worktree has uncommitted work that is not part of this review: an untracked
`crates/maatwerk-core/src/storage/key_copies.rs` and two lines in `storage/mod.rs` that wire it
in. M3 covers what HEAD lacks without it.

**Counts: 0 blockers, 3 majors, 6 minors, 6 nits.**

The crypto core is sound. Every seal uses a fresh random 192-bit nonce from the OS RNG, and an
RNG failure is an error, never a fallback. The associated data covers the whole header and the
logical path. Names use AES-SIV with the parent path as associated data and canonical base32. A
release build without the key fails, and a release KEK refuses a test-key file. A file that does
not authenticate is never returned as content. The weak points are not in the crypto. They are
in how the app decides what kind of folder it has. If `config.json` is unparseable or has not
synced yet, an encrypted folder is opened with the plain codec. Seeding can then write a
plain admin without a PIN, or in one case a new school key (M1). The automatic migration can
also make two school keys when two PCs start it at the same time on the shared folder (M2).

## Majors

### M1. An encrypted folder can be opened and seeded as plain: a PIN-less admin, or a new key that overwrites the key copy

- `crates/maatwerk-core/src/storage/codec.rs:108-120` (`Codec::for_folder`),
  `crates/maatwerk-core/src/storage/mod.rs:333` (`check_schema`: an unparseable `config.json` is
  `Ok`), `mod.rs:804-818` (`seed_initial_data`), `mod.rs:887-905` (`create_key_file_with`),
  `src-tauri/src/state.rs:203-213`.
- Evidence. `seed_initial_data` decides "users exist" from `list_dir("gebruikers")` with names
  ending in `.json` (`mod.rs:804-808`). Under the plain codec an encrypted folder's user files
  are `<b32>.mwk`. Under a wrong name key they are `Entry::Foreign`. In both cases
  `has_users` is false. Three traced paths lead there:
  1. **`config.json` unparseable** (a half-synced file, or a colleague editing the one plain
     marker in Notepad). `folder_version` errors, so `Core::open` does not auto-migrate.
     `check_schema` returns `Ok` on the parse error (`mod.rs:333`). `for_folder` gets
     `version = None` and `unsynced = false`, because `config.json` exists, so it picks the
     **plain** codec. `seed_initial_data` then runs `seed_admin()` and writes a plain
     `gebruikers/admin.json` with no `pinHash`. The login list shows only that admin, and
     `set_first_pin_as` (`auth.rs:379-409`) lets anyone at the PC claim it. Data entered in that
     session is written plain into the shared folder. Once `config.json` is fixed it becomes
     `Foreign`, so the data is invisible, not lost from disk.
  2. **`config.json` and `sleutels.json` both missing** (not yet synced on a newly linked PC,
     or deleted, which ADR item 1 says is not prevented), with `gebruikers/` synced and no year
     folder yet (a school that has only set up its users). Then `new` is true, the codec is
     plain and neither root file exists, so `init_encrypted` runs. `create_key_file_with`
     checks only `R/sleutels.json` (`mod.rs:892`). It then **writes `snapshots/sleutels.json`
     first** (`mod.rs:904`), overwriting the intact second copy of the real key with a new,
     unrelated key. That silently creates a new key, which layout section 5 rules out, and it
     destroys one of the copies that would have restored the old key.
  3. **`sleutels.json` replaced by another school's key file from the same build.** It opens,
     because the KEK matches. No user name decodes, so `has_users` is false and `seed_admin`
     writes a PIN-less admin under the wrong key.
- Suggested fix:
  - Count any `.mwk` entry and any `Foreign` entry in `gebruikers/` as "has users", or never
    seed a folder that holds any `.mwk` file.
  - In `for_folder`, treat a present `sleutels.json` as encrypted unless `config.json` is a
    parseable v3. Refuse an unparseable `config.json` next to a key file (`Error::KeyFile` or
    `CorruptJson`) instead of falling back to plain.
  - In `create_key_file_with` and `init_encrypted`, refuse when `snapshots/sleutels.json` or
    any `.mwk` file exists.
  - Add tests for the three cases.

### M2. Two PCs migrating the same online folder at once make two school keys; post-migration writes of one PC are orphaned

- `crates/maatwerk-core/src/migrate/v4.rs:149-170` (claim), `v4.rs:129-133` (key file created
  when missing), `src-tauri/src/state.rs:203-208` (any 0.33 start on a v3 folder migrates).
- Evidence. The claim is read-then-write on `migratie.json`. Over OneDrive each PC only sees
  the other's claim after a sync round, which takes seconds to minutes. When two PCs start 0.33
  on the online v3 folder within that window, both find no claim and no `sleutels.json`, and
  both call `create_key_file`. That gives two random DEKs and two key ids. Each PC verifies
  against its own key (`verify`, `v4.rs:270-298`), deletes the plain files and writes
  `schema_version: 4`. OneDrive then keeps one `sleutels.json` and makes the other a conflict
  copy (`sleutels-<PC>.json`). The losing PC keeps running with its in-memory key, so every
  file it writes after the migration fails to decode for everyone else (`Entry::Foreign`). On
  its next start it opens with the winning key and its own writes are invisible. Recovery is
  manual (`maatwerk-cli decrypt` with the conflict copy, plus the local backups). The runbook
  (`docs/cutover-runbook.md` section 10) asks for the offline procedure but does not say to hold
  back 0.33 from colleagues until the online folder has been replaced. Nothing in the code stops
  a colleague's 0.33 from migrating the online folder.
- Suggested fix:
  - State in the runbook that 0.33 is handed out only after step 3.
  - In code, pick at least one:
    - (a) Let the automatic migration create a new key only after the claim has stood for a
      sync interval (write the claim, wait about 2 minutes, re-read the claim and
      `sleutels.json`, then go on).
    - (b) Make the v3 to v4 conversion an explicit admin action instead of automatic. This
      is a deviation from ADR item 6 and needs the user's OK.
    - (c) At every start of a v4 folder, look for `sleutels*-*.json` conflict copies and stop
      with a clear Dutch message instead of opening.

  Option (c) is cheap and also covers M1 case 3.

### M3. Key file copies incomplete: no per-PC cache and no "Sleutel herstellen" in HEAD

- Layout report section 5 and Q5 ("all four copies with Sleutel herstellen"), and the ADR
  "Settled" bullet "Key file". HEAD has the root file, `snapshots/sleutels.json`
  (`storage/mod.rs:902-905`, written only at creation) and the copy in every snapshot zip
  (`snapshots::contents` picks up the root `.json`).
- Evidence. Nothing in HEAD writes `<app_local_data>/sleutels/<schoolId>.json`, and nothing
  offers a restore. A missing or replaced `sleutels.json` gives `Error::KeyFile` at start
  (`codec.rs:131-137`) with no way back inside the app. `docs/cutover-runbook.md` section 10
  already says "a copy in `snapshots\` and in every snapshot zip". The untracked
  `storage/key_copies.rs` suggests the work is in progress.
- Suggested fix: finish and commit it before the gate. Restore must compare `schoolId` and
  `kek` and never write over an existing root file that opens. Heal `snapshots/sleutels.json`
  when it differs from a root file that opens. Add tests.

## Minors

### m1. Restoring a tampered user file removes the PIN, so anyone can claim the account

- `crates/maatwerk-core/src/snapshots.rs:618-638`, `auth.rs:379-409`.
- Evidence. In the tampered branch `KEPT_USER_FIELDS` (`pinHash`, `recoveryCodeHashes`) are
  removed from the snapshot copy. The account is then PIN-less, and the first person to pick it
  on the login screen sets its PIN, admin rights included. Someone with folder access can flip
  one byte in the admin's `.mwk`, wait for the admin to press "Herstellen uit snapshot", and
  log in first. The snapshot copy's PIN fields are authenticated by the AEAD, so they are
  genuine, only possibly stale.
- Suggested fix (the user's call): keep the snapshot's PIN fields, which gives the PIN at
  snapshot time, or let the restoring admin set a temporary PIN in the same action.

### m2. The associated data is case-sensitive but the file system is not: a folder spelled in another case loses its files

- `crates/maatwerk-core/src/vault/mod.rs:270-309` (the parent is AD as given),
  `storage/codec.rs:32-52` (`encrypts` compares case-insensitively), `migrate/v4.rs:57-81`,
  `247-267` (uses the on-disk spelling from `walk_all`), `typst_svc/rapport.rs:205-214`
  (a Windows-made `Afbeeldingen/` is explicitly supported).
- Evidence. The migration seals `Afbeeldingen/gebr-1.png` with the name AD `Afbeeldingen` and
  the content AD `Afbeeldingen/gebr-1.png`, and `verify` passes because it uses the same
  spelling. The app then asks `Storage` for `afbeeldingen/gebr-1.png`, gets another physical
  name and finds no photo. The same applies to any folder or logical id whose case differs from
  what the code uses: on NTFS these used to be the same file.
- Suggested fix: lowercase the fixed folder names in the AD (a format detail, cheap before the
  first real run), or have the migration block on a case mismatch.

### m3. Plain OneDrive conflict copies from v3 become ordinary records after the migration

- `crates/maatwerk-core/src/migrate/v4.rs:57-81`.
- Evidence. `105455-PC.json` is surveyed like any other file and sealed under the logical name
  `105455-PC.json`. Listings then show it as an extra record, which Q6 meant to stop. Only
  Gegevenscontrole's name-pattern check (`validate::conflict_copy_of`) still flags it.
- Suggested fix: list v3 conflict copies in the survey as warnings, or block until they are
  resolved.

### m4. A test-key build migrates a real v3 folder under the public test key

- `src-tauri/src/state.rs:203-208`, `migrate/v4.rs:105`.
- Evidence. `auto_migrate` uses `Kek::builtin()`, which is the public test KEK in `npm run dev`
  and debug exes. If a developer points one at a copy of real data, that data is converted
  under a public key, and a release app then refuses it (`TestKey`).
- Suggested fix: refuse the automatic migration when `Kek::builtin().is_test()` unless an
  explicit environment opt-in is set.

### m5. The start-up migration is silent and reads every file three times

- `migrate/v4.rs:134-139`, `state.rs:420-450`.
- Evidence. The migration runs with no progress shown, as the runbook says: "a short delay, no
  screen". Each of about 5000 files is read for `convert`, read back, read again in `verify` and
  read once more for the first snapshot. Each one also causes an atomic write and a delete in
  OneDrive. A user facing a frozen start may kill the app. Data stays safe because the
  migration resumes, but the start just repeats.
- Suggested fix: show a "Gegevens worden omgezet…" status in the start screen, and drop the
  read-back in `convert` (the `verify` pass covers it) or skip the second open in `verify`.

### m6. Delete does not respect "read-only until restored"

- `crates/maatwerk-core/src/storage/mod.rs:733`.
- Evidence. ADR item 7 keeps a tampered item read-only. Writes are refused (`mod.rs:697`), but
  `delete` does not check. Cascading deletes, such as removing a student and their score files,
  remove a tampered file without a word, together with the evidence of the tampering.
- Suggested fix: refuse, or at least log, deleting a file that does not open. Otherwise
  document it as intended.

## Nits

- **n1** `storage/mod.rs:913`: the comment on `Current::Unreadable` says "`Expect::Any` may
  replace it", but the code at `mod.rs:697` refuses that (photos excepted).
- **n2** `storage/mod.rs:928`: `is_photo` compares `IMAGES_DIR` case-sensitively, while
  `encrypts` does not (`codec.rs:47`).
- **n3** `validate.rs:281`: the Dutch message contains a run of about 18 spaces ("herstel het
  uit een snapshot"), from a string literal broken without `\`. Users see it.
- **n4** `vault/keys.rs:201`: a `wrap` encryption failure maps to `VaultError::Random`. Use a
  dedicated variant or `KeyFile`.
- **n5** Cipher states (`XChaCha20Poly1305`, `Aes256Siv`) are not zeroized (no `zeroize`
  features), and `Kek::builtin` (`keys.rs:105`) copies the joined key out of its `Zeroizing`
  wrapper. This does not matter under the stated threat model (the key is in the exe); noted
  for completeness.
- **n6** `src-tauri/src/state.rs:420-450`: `auto_migrate` orchestrates migration, validation and
  the report in the shell. Moving it into `maatwerk-core::migrate` would keep the shell thin and
  let the CLI reuse it.

## Checked and fine (crypto checklist)

- **Nonces:** `Vault::seal` draws 24 bytes from `getrandom::fill` on every call
  (`vault/mod.rs:162-171`). An RNG failure is `VaultError::Random`, which surfaces as an I/O
  error and is never a zero nonce. Key wrapping also uses a fresh random nonce
  (`keys.rs:188-205`). `fresh_nonce_per_write` is tested. Nothing derives or reuses a nonce.
- **Content AD:** the 10-byte header (magic, version, flags, key id) followed by the logical
  path (`mod.rs:321-326`). The header has a fixed length, so there is no ambiguity. The flags
  are checked before decrypting but are authenticated anyway. Swap, move, cross-folder copy and
  truncation are tested (`a_file_moved_or_swapped_is_refused`, `every_truncation_is_refused`,
  `every_changed_byte_is_refused`).
- **Name AD and conflict copies:** AES-SIV with the parent path as AD. Decoding accepts only
  canonical base32 (`base32.rs:36-62`), so two physical names cannot map to one logical name.
  The suffix is split at the first character outside the alphabet. OneDrive's `-PC` and
  ` (1)` start with characters outside the alphabet. A name that decodes to a file that should
  be plain is `Foreign` (`codec.rs:182`). Names over 64 bytes are refused, and the migration
  blocks on them before changing anything.
- **Decompression bomb:** `take(cap + 1)` and a 64 MiB cap after authentication
  (`mod.rs:256-264`); tested.
- **Wrong or unknown key id:** `UnknownKey` maps to `Tampered`, never to content. Rotation keeps
  the old ids and the name key (`keys.rs:265-279`).
- **KEK at build time:** only `PROFILE=release` reads it. A missing key, the placeholder, a bad
  key or the test key fails the build. Error messages never include the value (tested). The key
  is stored split with XOR, and `black_box` keeps the joined key from becoming a constant. CI
  passes the secret only to the packaging step, uploads only with the secret, and removes the
  release output from `target/` before the cache is saved.
- **Test key refused by a release KEK:** `check_kek` returns `TestKey` (`keys.rs:312-321`);
  tested.
- **DEK wrapping:** XChaCha20-Poly1305 under the KEK. The AD `maatwerk dek v1\n<schoolId>\n<id>`
  ends in a fixed-width id, so it is unambiguous. Duplicate ids and a `current` or `names` id
  without an entry are refused. HKDF-SHA256 uses separate info strings for the content and
  name keys.
- **A tampered file is never read as content:** `read_bytes`, `json_files` (skipped and
  remembered), the watcher (an unreadable file is not reported), `validate` (`Tampered` issue),
  `snapshots::read_entry` (`None`). Writes are refused except through `Expect::Unreadable`, which
  only the restore uses.
- **CAS:** hashes are over the plain content (`expect_holds_on`). The unchanged-write skip runs
  under the commit lock after the CAS check.
- **Migration ordering:** each file is written encrypted and read back before its plain file is
  removed (`v4.rs:247-267`). `verify` runs before the snapshot, the old snapshots are deleted
  after the new one, the marker comes last, and an existing key file is reused on resume
  (tested in `v4_an_interrupted_run_continues_with_the_same_key`).
- **Leaks:** temp files and `.zip.partial` are named after the physical name. Error and log
  texts hold logical paths only (local logs, as the layout report allows) and never key
  material. Snapshots hold ciphertext. The plain backup zip is local, outside OneDrive, as
  documented.
- **Architecture:** `maatwerk-core` gains no `tauri` dependency. `tampered_files` is a thin
  command. The migration at start runs on the background open thread, not the async runtime.

## Triage (implementer, 2026-11-29)

- **M1 fixed** (`storage/codec.rs` `for_folder`, `storage/mod.rs` `create_key_file_with`):
  a folder without a parseable `schema_version` counts as encrypted when it has `sleutels.json`,
  `snapshots/sleutels.json` or encrypted names in `gebruikers/` or the root; an encrypted codec
  must decode the folder's names (`key_copies::names_fit`: AES-SIV names authenticate, so one
  tampered file cannot block the app, another school's key decodes none), else `key_file`.
  `create_key_file` refuses when the copy in `snapshots/` exists and writes the main file
  first. Test `an_encrypted_folder_is_never_taken_for_a_plain_or_new_one` (cases a, b, c).
- **M2 accepted with a procedure guard:** the user's procedure (ADR item 6) is an offline copy
  replaced in one go; the runbook section 10 now says not to hand out 0.33 before that and why.
  A claim cannot be made atomic over OneDrive. Reported to the user.
- **M3 fixed** before the review finished (`b2b2ca0`, `storage/key_copies.rs`: per-PC cache,
  "Sleutel herstellen" on the start screen); the fit check now uses names (M1).
- **m1 fixed:** a restored tampered user file keeps the snapshot's PIN and recovery codes
  (removing them left the account open to anyone); the confirm dialog says so.
- m2, m3, m4 to `docs/backlog.md` (rare: hand-renamed top folders, v3 conflict copies, a debug
  build on a real folder). m5: no screen is the user's decision (2026-11-29); the extra reads
  are fine at ~80 s for 5000 files in a debug build, once.
- **m6 rejected:** a delete that cascades (an exam with its scores) is the user's intent; refusing
  a tampered member would stop the cascade halfway, which is worse than removing it.
- n1, n2, n3 fixed. n4 (error variant), n5 (zeroizing cipher state, outside the threat model),
  n6 (orchestration in the shell, as for the v2 migration) left as is.

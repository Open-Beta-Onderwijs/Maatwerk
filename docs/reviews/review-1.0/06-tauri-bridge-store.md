# Review 1.0, chunk 06: Tauri shell, bridge, services, store

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `335717c`.

Scope: `src-tauri/` (all Rust sources, `tauri*.conf.json`, `capabilities/`, `Cargo.toml`,
`build.rs`, `entitlements.plist`, the Windows manifest), `ui/src/bridge/` (the generated
`bindings.ts` skimmed only), `ui/src/services/`, `ui/src/store/`.

Read: `CLAUDE.md`, `docs/reference/rights.md` (whole), the outline and resolution of
`docs/reviews/security-1.0.md`; every Rust file of `src-tauri/src` (unit tests read by name and
shape, `command_tests.rs` by the commands it invokes); `tauri-api.ts`, `errors.ts`, `index.ts`,
the rights-related parts of `mock/mock-api.ts` (guards, read rules, session-checked methods,
accounts and snapshots), `ui/src/domain/rights.ts` (`pathKind`, `mayReadPath`,
`otherWriteRefusal`, the score rule); every file of `ui/src/store/` and `ui/src/services/`
except `rapport.ts` and `po-save-status.ts` (skimmed). Traced into `maatwerk-core` where a
handler's behaviour depended on it: `rights/access.rs` (`kind_of`, `Access`, `may_read`,
`writer`), `rights.rs` (`role_allowed`, `effective_role`, `read_school`, `read_user`),
`auth.rs` (`require_admin`, `verify_pin_as`), `storage/mod.rs` (`ensure_dir`, `ensure_year`,
`refuse_guest`), `typst_svc/editor.rs` (`LiveEditor` update/drop), `outputs.rs` (`put`). No
code was changed and no checks were run.

## Summary

The shell is in good shape and mostly as thin as ADR-0002 asks: every command that touches the
data folder runs through `blocking` (`spawn_blocking` plus waiting for the core opened in the
background), the few synchronous commands are cheap (a mutex and a condvar notify, a static
string), errors map one-to-one onto stable codes, and the two classification tests make a new
command fail CI until it is placed for the gast guard and for the rights. The security fixes of
55a.3 are in place where I checked them: the B1 fix (`debug_env.rs`) runs first in `main`,
removes every `WEBVIEW2_*`/`WEBKIT_INSPECTOR*` variable case-insensitively and re-executes
itself, and the perf feature is not in `build:exe`; generic reads refuse `berichten/`, strip the
PIN fields and filter folders; the text and photo reads are limited to their path class; the AI
commands only open the logged-in user's folder. I found no blocker.

The two majors are about the 55a.3 rights work at its edges. The `data:changed` filter is the
only piece of rights logic that lives in the shell, and it has no test at all; it also passes an
exam, group or rubric of another vak whose content cannot be read. And the mock backend, which
`rights.md` says has "the same rules after a login", has none of the session-checked class
(login vak, bestuur/beheer, admin role), ignores deactivation for reads and does not filter
events, so the mock-based UI tests cannot catch a UI path the real app refuses. The minors are
two admin checks with different rules, three dead commands (one of which creates folders
anywhere), rights logic in handlers, the store treating a failed refresh as a deleted file, and
sessions that survive a logout.

## Findings

### Blockers

None.

### Majors

**M1. The `data:changed` rights filter is untested rights logic in the shell, and passes
unreadable content.** `src-tauri/src/lib.rs:75-121` (`visible_changes`) decides which watcher
changes reach the webview: the berichten special case (no gast, only one's own
`berichten-gelezen/<id>.json`), the content read of exams, groups and rubrics, and
`Access::may_read`. Nothing calls it in a test (`grep visible_changes` finds only the definition
and the call in `setup`); `command_tests.rs` invokes no event path, and the core has no
equivalent function. Three behaviours follow from the code that no test pins:

- An exam, group or rubric that changed but cannot be read now (tampered, locked by OneDrive,
  corrupt) gets `content = None` (`lib.rs:107-109`, `.ok().flatten()`), and `may_read` allows a
  content rule without content (`rights/access.rs:196-198`, "None => true"). The event, with its
  path and `_meta` (`updatedBy`, `rev`), then goes to a session of any vak.
- An exam moved from the session's vak to another (subject changed) is judged by its new content
  and filtered out, so the old vak's cached list keeps the exam until the next login
  (`ui/src/store/external.ts` never hears of it).
- Any failure to work out the session (`core.storage()` or `Access::of` erroring,
  `lib.rs:77-85`) drops the whole batch with no log line; the changes are never re-sent. Today
  `Access::of` practically never errors (`read_user`/`read_school` swallow read errors), so this
  is latent, but a silent drop of every colleague's change is the wrong failure mode to leave
  unlogged.

Why it matters: this is the read rule for events in `rights.md` ("The `data:changed` events of
the file watcher follow the same rules"), added in the 55a.3 fixes, and the layering rule says
command handlers hold no business logic. Fix: move the filter into the core
(`rights::visible_change(access, storage, &Change) -> bool` or a batch version), decide
explicitly that unreadable content is judged by the path only for a deleted file and is
**refused** for added/changed ones, log a dropped batch, and add unit tests: a docent sees their
vak's exam and not another's, a gast sees no berichten, only one's own read state, a tampered
other-vak exam is not passed, a deleted other-vak exam is (or is not, as decided).

**M2. The mock backend lacks the session-checked rights class, so its "same rules after a login"
claim is false.** `docs/reference/rights.md:135-137` says the mock "has the same rules after a
login (`mayReadPath`, `otherWriteRefusal`)". It has them for generic reads and writes, but none
of the commands in `SESSION_CHECKED` (`src-tauri/src/lib.rs`, the rights test) check anything in
the mock:

- `vakNumbers` and `examHasData` (`mock-api.ts:1170`, `:1238`): no login-vak check
  (Rust: `require_vak`, `data.rs:115`, `:229`).
- `studentsWithData` (`mock-api.ts:1245`): no role check (Rust: beheer or bestuur only,
  `data.rs:162-178`).
- `validateDataFolder`, `acceptStamp`, `listSnapshots`, `snapshotForFile`, `openDataFolder`
  (`mock-api.ts:1670`, `:1688`, `:2075`, `:2083`, `:1080`): no admin check (Rust:
  `commands::require_admin`, role `beheer`).
- `tamperedFiles` and `rubricUsage` (`mock-api.ts:1683`, `:1263`): no read filtering (Rust:
  `data.rs:254-264`, `:191-215`).
- Reads ignore deactivation and the effective role: `readLogin` (`mock-api.ts:1456-1462`) takes
  the role stored at login; Rust recomputes it per command (`Access::of` ->
  `effective_role`), so a deactivated user reads nothing but config, school, users and photos.
- Writes: `otherWriteRefusal` lets a `bestuur:<vak>` role edit a group's students and teachers
  (`ui/src/domain/rights.ts:465`) without checking that the user is still voorzitter or
  secretaris; Rust falls back to `docent:<vak>` (`rights.rs:191-203`) and refuses.
- `emit` (`mock-api.ts:443-445`) sends every change to every listener; the real events are
  filtered (M1).

Why it matters: the e2e and component tests run on the mock, and the rights doc tells the next
developer they are equivalent. A screen that calls, say, `studentsWithData` for a docent (it is
fine today: `leerlingen.ts` calls it only for the admin, `groep-edit.ts` for the bestuur) or
`vakNumbers` for another vak would pass every mock test and fail in the app. Fix: add the
session checks to the mock (one `requireLogin`/`requireVak`/`requireAdminRole` helper each,
mirroring `commands.rs:61-91`), resolve the effective role per call as `roleAllowed` already
does at login, filter `emit` with `mayReadPath`; or narrow the sentence in `rights.md` to what
the mock does. A small parity test that runs the same table of (role, command) -> allowed
against the mock would keep it honest.

### Minors

**m1. Two admin checks with different rules and error codes.** `commands::require_admin`
(`src-tauri/src/commands.rs:72-79`) checks the session's **role** (`Access::is_admin`: role
`beheer`) and returns `forbidden`. The core's `Auth::require_admin`
(`crates/maatwerk-core/src/auth.rs:453-461`) checks the **user flag** (`isAdmin` and active,
whatever the login role) and returns `invalid_argument`. The shell uses the first for
`validate_data_folder`, `accept_stamp`, `list_snapshots`, `snapshot_for_file`,
`open_data_folder`, and the second for `rapporten_usage`, `rapporten_cleanup`,
`restore_from_snapshot` (`auth.rs:440`, `:461`, `:530`), plus `reset_pin` and
`renew_recovery_codes` inside the core. An admin with `vakken` can log in as `docent:<vak>`
through the backend (`verify_pin_as` -> `role_allowed` checks only `vakken`), and is then
allowed to restore a file from a snapshot and delete printed rapporten, but not to list the
snapshots. The UI never offers that login (`ui/src/domain/login.ts:117` leaves admins out of
the docent tiles), so there is no user impact today, but `rights.md` lists these actions under
`beheer` only and the UI maps the two codes differently. Fix: one rule (the role), one code
(`forbidden`): let the core's `require_admin` take the session's effective role, or have the
shell call `commands::require_admin` everywhere and the core check the role too.

**m2. Three commands have no caller; one of them creates folders anywhere.** `ensure_dir`
(`commands.rs:303-311`), `read_text_file` (`commands.rs:392-398`) and `ai_presets`
(`ai.rs:366-384`) are not called by the UI (`grep` over `ui/src` outside `bridge/` and tests:
only `readTextFileVersioned` and `ensureYear` are used; the editor forwards
`readTextFileVersioned`, `modals/editor.ts:263`). `ensure_dir` is classified as
`SESSION_CHECKED` with only `require_login`, and takes any path but `berichten/`: a logged-in
docent can create empty folders under `snapshots/`, `<year>/scores/<other vak>/` or
`opdrachten/<any id>/` (the core's `ensure_dir` only skips the gast,
`storage/mod.rs:742-750`). Harmless content-wise, but it is surface with no purpose. Fix:
remove the three commands (Rust, `api.ts`, `tauri-api.ts`, the mock, the classification
lists, `bindings.ts`).

**m3. Rights decisions in command handlers.** Beyond M1, several handlers hold rules of their
own rather than calling a core function: `save_exam_family` loops over the family and builds the
paths for `check_json_write` (`data.rs:131-156`, an exam without `id` checks
`<year>/exams/.json`); `students_with_data` matches the role (`data.rs:162-178`);
`rubric_usage` re-reads every using exam to filter (`data.rs:191-215`, a second read of what
`rubrics::usage` already read); `tampered_files` filters (`data.rs:254-264`); `ai_send` reads the
other opdrachten and their titles (`ai/send.rs:118-140`). CLAUDE.md: "Command handlers parse
args, call core, map errors. No business logic." These rules are therefore only testable through
the Tauri mock runtime (and are not tested, see m6), and the TS mock has to copy them from Rust
handlers instead of from `maatwerk_core::rights`. Fix: core functions taking an `Access` (e.g.
`locks::students_with_data_for(access, ..)`, `rubrics::usage_for(access, ..)`,
`rights::check_exam_family(..)`), with unit tests there.

**m4. The store treats a failed refresh as a deleted file.** `ui/src/store/external.ts:188-189`:
`readFresh` returns `readOrNull(relPath)`, and `readOrNull` (`cache.ts:120-122`) turns any read
error except an unusable folder into `null`. For a `changed` event whose file cannot be read at
that moment (OneDrive still writing, a tampered file), `refreshFile` caches the `absent` value
(`external.ts:152-157`): a score row goes empty, `school.json` becomes `null` (so
`getSchoolSync()` returns `{}`: no secties, no voorzitter, no gast switch until the next change
of the file), and for exams and groups `patchCachedLists` removes the item from every list
(`external.ts:122-145`, called from `:199-213`); for `gebruikers` the user is spliced out of
the list. Writes stay safe
(every write re-reads with CAS), but screens show wrong data until the file changes again, and
decisions taken from the cache (e.g. `removeObsFromExamScores` skipping a student whose cached
record looks empty, `scores.ts:136-145`) can be wrong. Fix: distinguish "missing" from
"unreadable": on a read error for an `added`/`changed` event, drop the cache entry
(`invalidate`) so the next screen read retries, instead of caching `null`.

**m5. A logout leaves editor sessions, AI runs and picked files alive; a refused editor open
kills the open one.** `auth::logout` (`src-tauri/src/auth.rs:195-201`) only clears the session.
The live editor (`editor.rs`) keeps compiling and emitting `editor:update` pages of its opdracht,
and the follow-up commands (`editor_update`, `editor_hover`, ...) are classified
`NO_SHARED_DATA` on the grounds that "an editor session `editor_open` checked", i.e. under the
login that opened it. An AI turn keeps running for the previous user, and `Picked` tokens stay
valid for the next login. The UI closes these on navigation, so this is defence in depth, but
the classification relies on it. Separately, `editor_open` calls `editors.close_all()`
(`editor.rs:254`) before its rights check, so a refused open still closes the editor that was
open. Fix: on `logout` (and `login_gast`, `verify_pin`): `Editors::close_all`, stop running AI
turns, clear `Picked`; in `editor_open`, check first and close afterwards.

**m6. No command-level test of the session-checked class.** `command_tests.rs` invokes 21 of the
112 commands (`write_json`, `read_json`, images, berichten, the preview, a gast's writes, the
M2 reads). None of the 29 `SESSION_CHECKED` commands is invoked: nothing shows that
`vak_numbers` refuses another vak, that `list_snapshots` refuses a docent, that
`students_with_data` refuses a docent, or that a command refuses the login screen. The
classification test (`lib.rs`, `every_command_is_classified_for_the_rights`) only proves a
command is listed, not that it calls the check its class promises. Fix: a table-driven test in
`command_tests.rs`: per `SESSION_CHECKED` command, no login -> `forbidden`, a docent of
another vak -> `forbidden` where it is vak-bound, the admin -> not `forbidden`.

**m7. `tampered_files` lists other vakken's exams, groups and rubrics.** `data.rs:260` calls
`access.may_read(storage, &path, None)`; for exams, groups and rubrics "no content" allows
(see M1), so every login sees the paths of every tampered exam, group and rubric of the school.
Paths only (the score paths are filtered by their vak), so a small leak, but the comment says
"Only paths the session may read". Fix: for those kinds read the subject (or refuse them for a
non-admin when the content cannot be read); this belongs with M1's decision.

### Nits

**n1.** `src-tauri/src/error.rs:61` documents `message` as "English, for logs and developers";
for `forbidden`, `invalid_argument`, `edit_locked` and `unsupported_folder` it is the Dutch text
the UI shows (the comment at `error.rs:99` says so). `codes_match_the_core_codes`
(`error.rs:175`) omits
`Tampered` and `KeyFile`.

**n2.** `start_error.rs:19-29`: the start error text names `%LOCALAPPDATA%\...\logs` on every
platform, and the WebView2 advice is the only "missing runtime" text, also on Linux (WebKitGTK).

**n3.** `berichten.rs:133`, `:153`, `:237`: the `seen` mutex is held for the whole
`list_threads`/`read_thread` disk walk, so berichten commands serialise behind a slow OneDrive
listing. Clone the `Seen` state (or take the lock only for the lookup).

**n4.** `ai.rs:356-361`: `ai_open_syllabus_folder` runs `create_dir_all` on the async runtime
(one of the few file calls not in `spawn_blocking`); `ai.rs:328`: `ai_save_context` writes with
`std::fs::write`, not atomically (a crash leaves a truncated file, read back as `null`).

**n5.** `commands.rs:446`: `write_text_file` still accepts a blind write (`expectedHash` absent
-> `Expect::Any`), while `write_json` refuses one (`commands.rs:200-207`). The only caller
without a hash is the editor's copy (`ui/src/modals/editor.ts:270`) of a just-created
opdracht, which could pass `""` (must not exist).

**n6.** `ui/src/store/io.ts:20`: `writeQueues` keeps one settled promise per path ever written
or refreshed for the whole session; `changedAt` next to it is pruned (`cache.ts:100-109`). Drop
the entry when its chain settles and is still the tail.

**n7.** `ui/src/store/users.ts:182-216`: `saveLastSession` and `saveFilterState` are
read-modify-write of the local session file without serialising; two at once (login and a
filter change) lose one update. Local file only; route them through `serialize('session', ..)`.

**n8.** `mock-api.ts:424-425`: two JSDoc blocks stacked; the first ("As the shell's
`readable`...") belongs to `refuseBerichten` below.

**n9.** `lib.rs` `every_command_is_classified_for_the_rights`: `berichten_threads` and
`berichten_thread` are reads listed under `WRITE_RULES` ("a core check of its own"); a
`READ_RULES` entry with that note would match `rights.md`'s description of the classes.

## Checked and fine

- B1 fix: `main.rs:7-8` runs `remove_debug_switches` before anything else (also before
  `--ai-check`); the child inherits the arguments and gets the variables removed
  (`Command::env_remove` matches case-insensitively on Windows); `build:exe` does not enable
  `perf-probe`; the WebView2 policy registry keys under `HKCU\Software\Policies` are not
  writable by a standard user.
- Every command that reads or writes files runs in `spawn_blocking` (`commands::blocking`,
  `off_thread`, the dialogs, `open_with_os`); the synchronous commands (`editor_update` and
  friends, `ai_stop`, `bundled_project_file`, `problem_info`, `restart_app`, `ai_presets`) do no
  I/O, and dropping a `LiveEditor` does not join its thread.
- The core slot: a panic while opening, or in the fallback, still fills the slot; a quit before
  the open completes starts no background work; `shutdown` runs once.
- `write_json` refuses blind writes and re-adds the stored PIN fields before the CAS write; a
  PIN change in between makes the CAS fail, so the PIN fields cannot be lost or replaced.
- `scheme.rs`: CORS only for the app origins, GET only, output ids resolved by the core.
- Store writes: every JSON write re-reads with its hash (`update`, `saveEntity`,
  `saveVersioned`), conflicts retry or surface, writes per file are serialised with external
  refreshes; a folder read in flight does not overwrite a newer cached entry.
- Bridge: the mock is selected only by the build mode and is not bundled into the app;
  presence calls are queued so a logout is not overtaken by a heartbeat.
- SPDX headers on every file in scope (the generated `bindings.ts` too); no TODO/FIXME.

## Seen outside scope

- `ui/src/modals/editor.ts:270`: the blind text write of n5.

## Test coverage

**src-tauri.** Unit tests for the error mapping, the scheme handler (CORS, methods, unknown
ids), the core slot (waiting, panics, quit before open), the choice of data folder, the start
error texts, UI error logging, the debug switch names, and the bindings being up to date.
`command_tests.rs` runs real commands through the Tauri mock runtime for storage, images, the
preview, berichten, the gast and the M2 read rules. Gaps: `visible_changes` (M1), the whole
session-checked class (m6), the admin commands (m1), `editor_open`'s order (m5), the AI `layout`
own-user check, and `remove_debug_switches` itself (only the name matcher is tested; the
re-exec is not, which is acceptable for a process-level path but worth one manual check in the
release checklist). Nothing time-dependent beyond two short sleeps in the slot tests
(`state.rs`, 50 ms and 30 ms before asserting a waiter is still blocked: a slow CI machine can
only make them pass, not fail).

**ui/src/bridge.** `tauri-api.test.ts` covers the result unwrapping, events and the close
handler with a fake backend; the mock has its own suites (locks, berichten, numbers, snapshots,
versies, share, AI, editor). No test compares the mock's rights with Rust's for the
session-checked commands (M2).

**ui/src/store, ui/src/services.** Tests for the cache (generation, external ticks), `io`
(update/conflict), exams, observatie usage, opdrachten, quit guard, read-only, problems and the
vak-numbers cache. Missing: `external.ts` with a read failure on a `changed` event (m4), and
`users.ts` local-session writes (n7).

## Files over ~500 lines

- `ui/src/bridge/mock/mock-api.ts`, 2407: yes. Accounts and snapshots (about lines 1700-2230)
  and the rights guards (about 1360-1660) are self-contained; M2 would add to it, so split first
  (`mock-rights.ts`).
- `ui/src/bridge/bindings.ts`, 934: no, generated.
- `src-tauri/src/lib.rs`, 789: some. About 380 lines are the two classification tests with their
  lists; move them to a test module of their own next to `command_tests.rs`.
- `src-tauri/src/state.rs`, 679: no. About 270 lines are tests; the rest is one concern.
- `src-tauri/src/editor.rs`, 599: no, mostly mirrored types for the bindings.
- `src-tauri/src/command_tests.rs`, 559: no, tests (it should grow, m6).
- `src-tauri/src/render.rs`, 546: no.
- `src-tauri/src/auth.rs`, 540: no; the snapshot and rapporten commands could move to a
  `snapshots.rs` if m1 touches them.
- `ui/src/bridge/mock/mock-berichten.ts`, 537: no.
- `src-tauri/src/commands.rs`, 528: no; the rights helpers (lines 37-120) shrink if m3 moves them
  to the core.

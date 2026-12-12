# Review: step 54a, the normalise run (X-12, decisions 196-209)

Reviewer: fresh-context subagent, 2026-12-12. Scope: `git diff 8360d35..HEAD` on
`step/54-normalise` (33 files): `crates/maatwerk-core/src/migrate/normalise/` (mod, rules,
exams, tests), the hook in `src-tauri/src/state.rs`, the read state in
`berichten-gelezen/<id>.json` (core `berichten/`, `validate.rs`, UI mock and store), the CLI
`normalise` command, the read-only banner CSS and version 0.47.0. Checked against the approved
inventory `docs/phase-2/step-54-normalise.md`, PLAN-2 step 54 and decisions 196-209, `CLAUDE.md`
and PLAN.md Appendix C. I read the UI rules each Rust rule mirrors (`guessStructureMode`,
`nextVolgnummer`/`examNumber`, `colleagueLabel`/`fullName`, `normalTabData`, `groupSource`,
`resitObsIds`, `withExamDefaults`) and the write path (`Storage::write_json`,
`rubrics::guard_write`, `locks::guard_write`/`unlocked`, `rubrics::ensure_min_app_version`,
`v4::claim`, `backup::write`). Checks run: `cargo test -p maatwerk-core --lib
migrate::normalise` (14 pass). The tree is unchanged apart from this file.

## Summary

The rules mostly do what the inventory says, and the order (marker check, datafix markers,
in-memory plan, claim, backup, `minAppVersion`, CAS writes, marker last) is right. Writes go
through `Storage` with the hash read at load, `stamp_meta` keeps `createdBy`/`createdAt` and bumps
`rev`, and `locks::unlocked` is scoped to each write. N16, N17's merge (later time wins), N20
(union, idempotent, and consistent with `resitObsIds`), N5/N6 (match `guessStructureMode` and
`withExamDefaults`), N10, N13, N15 (the `rapport.ts` T10 defaults) and N9's mapping are correct
and idempotent. N4's per-variant numbering matches `nextVolgnummer` and I convinced myself it is
idempotent on a clean run. SPDX headers are present, UI text is Dutch, code is English, `tauri` is
not in core.

Four problems matter for a one-time run on a real, synced folder: the first run conflicts with
its own `minAppVersion` write when `school.json` changes (M1); a crash or conflict halfway leaves
resits with their old number for good (M2); a file that keeps failing makes every PC write a full
backup zip at every start, and the admin never sees why (M3); and N1-N3 are not checked again
although the marker claims the folder is in the 1.0 shape (M4). The tests do not catch M1 or M2
because the rig always raises `minAppVersion` first and never runs a partial write.

## Major

### M1. N21 (and any `school.json` change) conflicts with the run's own `minAppVersion` write on the real folder

`crates/maatwerk-core/src/migrate/normalise/mod.rs:256-264`, `rules.rs:233-246`,
`rubrics.rs:382-412`.

`plan()` reads `school.json` and keeps its hash. Then `ensure_min_app_version(APP_VERSION)`
rewrites `school.json` (new `minAppVersion`, new `_meta.rev`), and then `folder.write` writes the
N21 result with `Expect::Hash(<hash from plan>)`. That is a CAS conflict every time: the write
fails, `report.failed` is not empty, and the marker is not set.

On the school's folder this happens: the datafix markers are already set (0.44-0.46), so the
datafixes return early and do not raise `minAppVersion`; it is still 0.46.x, and the normalise
run is the one that raises it. With a PNG watermark (D29, the case N21 exists for), the first
run reports "Niet gelukt: school.json: …conflict", `maatwerk-cli normalise --apply` on the
offline copy exits 1 (STOP gate 3), and the next start makes a second backup zip and only then
finishes. No data is lost, but the user's check of the offline copy shows a failure the code
causes itself.

The tests miss it: `Rig::new` runs `fill_wis_subs`, which always calls `ensure_min_app_version
(APP_VERSION)`, so `minAppVersion` is already 0.47.0 before the run. The CLI test runs the
datafixes inside `--apply` first, so it is also masked.

Fix: when `school.json` is in the changed set, put the new `minAppVersion` into its in-memory
value and write that one file as the raise (or read `school.json` again after
`ensure_min_app_version` and apply N21 to the new value). Add a test where `school.json` has
`"minAppVersion": "0.46.0"` and a PNG watermark, and the datafix markers are set by hand without
running them: one run, `failed` empty, marker set.

### M2. Resits are renumbered only when their original changes, so a partial run never fixes them

`crates/maatwerk-core/src/migrate/normalise/exams.rs:233-276`.

`new_numbers` holds only originals whose number changes (`(new - vol).abs() > EPSILON`). The
loop at :260 sets a resit's `volgnummer` only through `new_numbers`. Writes go in path order and
continue after an error (`mod.rs:186-203`).

Scenario: original `w3` goes from 403 to 402, and the resit `w3h` must follow. `w3.json` is
written; then the app is closed or crashes, or `w3h.json` conflicts because a colleague saved it
during the backup. Next start: `w3` already has 402, so it is not in `new_numbers`, and `w3h`
keeps 403 for good. The run then sets the marker. The family shows `4A02` and `4A03-H`,
`nextVolgnummer` counts the stale 403 (`% 100`), and history ordering uses it. `volgnummer` is not
in `FAMILY_FIELDS`, so nothing refuses or repairs it later. This breaks the inventory's promise
("Resumable: every rule below is idempotent, so a crash halfway is finished by the next start")
and its N4 rule "a resit gets its original's". A resit that already has a different number than
its original (before the run) is not fixed either.

Fix: for every numbered wiskunde bovenbouw original, compute its final number (new or
unchanged), and set it on every family member whose `volgnummer` differs, whether or not the
original changed. Add a test: seed the original with its new number and the resit with the old
one; one run gives the resit the original's number.

### M3. A file that keeps failing makes every PC back up the whole folder at every start, and the admin sees nothing

`crates/maatwerk-core/src/migrate/normalise/mod.rs:120-138, 256-275, 316-321`.

The marker is set only when `report.failed` is empty. `failed` holds load errors (a file that
does not decrypt or parse) and write errors, including permanent refusals from the guards that
`write_json` still applies: `total_exam_problem`, `versie_problem`/`duplicate_problem` for
`opdracht.json` (N13), the rubric checks. Such a failure comes back at every start:

- If the failing file is one the run changes, `report.files` is not empty, so every start on
  every PC with 0.47 writes a new full backup zip of the school folder (no pruning in
  `backup::write`) and re-reads and decrypts every file before the window opens.
- If it is a load failure only (a corrupt file), `files` is empty after the first run, no report
  is saved (`save_report` is only called in the `files` branch), and the reason exists only in
  the tracing log. The marker never comes, so after 54b the folder is refused with "Open hem
  eerst met Maatwerk 0.47", which cannot help.

Fix: always save the report when `failed` is not empty (and say in the text that the folder
needs Gegevenscontrole). Write a backup only once per PC: for example, skip it when this PC
already has a normalise backup of the folder, or after the first attempt. Decide with the user
what a corrupt file means for the marker: either the marker plus the failure list (Gegevenscontrole
then repairs it), or a visible state in the app (Gegevenscontrole or a toast for the admin).
Add a test with one undecryptable file and one write that a guard refuses.

### M4. N1-N3 are not checked again; the marker certifies a shape the run did not check

`crates/maatwerk-core/src/migrate/normalise/mod.rs:5-6, 249-255`; inventory rows N1-N3; decision
198 ("folded into the normalise run").

The run only waits for the three datafix markers. Those datafixes set their marker even when a
file failed (`wis_subs.rs:121-125`, `score_numbers.rs:186-190`, `stamklas.rs:97-101`). Also, any
file an older copy wrote after the fix ran is not checked again. On the real folder the markers
are from 0.44-0.46, so the normalise run checks nothing for stamklas case, wiskunde
subcategories or score texts, yet sets `genormaliseerd: true`. 54b then removes "none = all four"
(`locks.rs`, `rights/scores.rs`, `wis-subs.ts`) and the stamklas tolerance. A leftover wiskunde
exam without a subcategory then no longer fits its classes.

Fix: run the three datafix rules as normalise rules on the loaded folder (their pure
`convert`/plan functions), as the inventory table says, and list the leftovers in the report. At
least list them in the dry run, so STOP gate 3 shows them.

## Minor

### m1. N17: if the read-state write fails, the user file is still written without the field

`rules.rs:325-362`, `mod.rs:186-203`. The read-state file sorts before `gebruikers/`, so it is
written first. When it fails (most likely a CAS conflict: since this commit `mark_read` on a 0.47
PC creates `berichten-gelezen/<id>.json`, even before the run), the loop goes on, writes
`gebruikers/<id>.json` without `berichtenGelezen`, and the old read state is gone (only in the
backup zip). The next run has nothing left to merge. Impact: threads show as unread again. Fix:
skip a user file whose read-state target failed, or write the pair as one unit (target first,
user file only on success).

### m2. The same user's read state no longer syncs to their other PC

`ui/src/store/external.ts:96-110`, `ui/src/components/berichten/threads.ts:47-51`. The read state
used to change the user's own `gebruikers/<id>.json`, and `Sync.on('gebruikers', …)` refreshed
the unread counts. `berichten-gelezen/` has no pattern in `PATTERNS`, so a read mark on PC A
changes nothing on PC B until a message arrives or the app restarts. The comment at
`threads.ts:47` ("Only the user's own file holds their read state") is now wrong. Fix: add a
`berichtGelezen` change type for `^berichten-gelezen/([^/]+)\.json$` and refresh when the id is
the active user.

### m3. N8 adds a stale `subject` to a non-empty `subjects`, which changes meaning

`rules.rs:122-135`. Today's readers ignore `subject` when `subjects` is non-empty
(`locks.rs:953-962` `obs_vakken`, `observatie-edit.ts:99`). The rule merges it in, so an
observatie with `subjects: ["nat"]` and a leftover `subject: "bio"` (written by a Rust path that
kept the field, e.g. `share.rs`/`copy_to_sectie.rs` before they dropped it) now also belongs to
biologie. The inventory says `subjects: [subject]` for the single-`subject` case only. Fix: when
`subjects` is a non-empty array, only remove `subject`. Note the case in the report.

### m4. N14 skips PO gradings that have scores but no `po[examId]` entry

`exams.rs:321-327`. `groupSource`'s second branch (`po-grading.ts:236-245`) takes any record whose
`gradedGroupOf` is null and whose grading is not empty. That includes a record with
`scores[examId]`/`observations[examId]` and no `po[examId]` at all. N14 only looks at records with
a `po[examId]` object, so such a record gets no projectgroep and is not listed, yet 54b removes
the branch that shows it. Fix: treat a non-empty `scores[examId]` or `observations[examId]` with
no `po[examId]` as a grading without a group (create `po[examId] = { projectgroep }`, or list it).

### m5. The CLI has no key option, unlike the inventory's `--kek-env`

`crates/maatwerk-cli/src/normalise.rs:63`; inventory "Dry run" line. `Storage::open` uses
`Kek::builtin()`, so only a release build that has the release key opens the real offline copy.
A debug or `MAATWERK_RELEASE_TEST_KEY` build fails with a key-file error. Either add `--env
<file>` as `decrypt`/`encrypt` do (`vault.rs:82-97`), or correct the inventory and the usage text
to say a release build is needed.

### m6. The claim stays behind on an error after `claim()`

`mod.rs:258-276`. If `backup::write`, `ensure_min_app_version` or the marker `update` returns an
error, the `?` leaves `migratie.json` behind. That blocks every other PC's datafixes and normalise
run for an hour (`CLAIM_STALE`). The datafixes have the same pattern. Fix: remove the claim in a
guard (`Drop`) or on every exit path.

### m7. The tests miss the write path and most idempotency checks

`normalise/tests.rs`. There is no test for: a CAS conflict between plan and write (marker not
set, claim removed, next run finishes); another PC's fresh claim; an undecryptable file; a
read-only app; a resumed run after a partial write (M2); a folder whose `minAppVersion` is below
0.47 (M1). Only the clean folder and N4 assert that a second run finds nothing. N7-N12, N14, N16,
N17 and N20 do not. Add a `dry_run(...).files.is_empty()` assertion after `run()` in each rule
test, plus the cases above.

### m8. Before the run, 0.47 shows every thread as unread

`berichten/ops.rs:152-158`. 0.47 reads only the new file. Where the run cannot plan (a `list_dir`
error, a datafix claim held by another PC at start), the old `berichtenGelezen` is ignored for
that session, and every thread looks unread. The decision accepts this. Consider reading the old
field as a fallback until `genormaliseerd` is set (0.47 only; 54b removes it), or note it in the
changelog.

## Nit

### n1. A stale module doc

`crates/maatwerk-core/src/berichten/mod.rs:10` still says the read state is `berichtenGelezen` in
the user's own file.

### n2. `full_name` trims, `fullName` does not

`rules.rs:277-285` vs `ui/src/domain/ids.ts:27-31`. A name part with a trailing space gives a
label that differs from `colleagueLabel` by a space. A user with only a tussenvoegsel gets "de"
here and `#id` in the UI. This is harmless because `shownTag` uses the current name anyway. Mirror
the UI rule exactly, or note the difference.

### n3. Message files get `_meta`

`mod.rs:193` stamps every written file, but message files are written without `_meta` by the
berichten ops (`ops.rs:301`). N16's messages end up with `_meta`, and the next Bewerken drops it.
This is harmless, but it is not "the current shape". Consider skipping the stamp below
`berichten/`.

### n4. Edge cases in N9, N21 and N5

`rules.rs:140` matches `"wi"` case-sensitively, while `vakkenFit` lowercases. `rules.rs:237`
clears an SVG name with trailing whitespace. `exams.rs:46-51` guesses `seq` for a numeric
`section` where the UI's `guessStructureMode` gives `alpha`. All are unlikely in real data.

### n5. `minAppVersion` is this app's version

`mod.rs:263,267` raise it to `APP_VERSION`. If a 0.47.1 is the first copy to run it, 0.47.0
copies become read-only. Decision 209 says 0.47.0; use a constant.

### n6. Orphan read-state files

Removing a gebruiker leaves `berichten-gelezen/<id>.json` behind. Gegevenscontrole does not
mention it (`validate.rs:161` accepts any `.json` there).

## Verdict

Not ready for the real folder. Fix M1-M4 first (M1 and M2 are small; M3 and M4 need a short
decision with the user on what a permanently failing file means for the marker). Then add the
tests from m7, so a partial run and a pre-0.47 `minAppVersion` are covered before STOP gate 3.

## Resolution (2026-12-12)

The user decided M3, M4 and m8 (MC, decisions 210-212). Every finding is fixed except n6, which
goes to the backlog.

- **M1** fixed: after `minAppVersion` is raised the run plans again, so every write compares
  against the file as it is now. Test `m1_m4_one_run_on_a_folder_from_046` (datafix markers
  set by hand, `minAppVersion` 0.46.0, a PNG watermark): one run, nothing failed, marker set.
  The minimum is now the constant `NORMALISE_MIN_APP_VERSION` 0.47.0 (n5).
- **M2** fixed: the final number of every original (changed or not) is set on each family member
  whose number differs. Test `m2_a_resit_follows_its_original_after_a_partial_run`.
- **M3** fixed (decision 210): a conflict goes to `retry` and keeps the marker off; an unreadable
  file or a refused write goes to `failed`, is listed and does not block. The backup zip is made
  once per PC and folder (`normalise-backups.json` in the backup folder), and the report is saved
  whenever anything changed, failed or is retried. Tests `m3_a_conflict_is_retried_with_the_same_backup`
  and `m3_an_unreadable_file_is_listed_not_blocking`.
- **M4** fixed (decision 211): N1 (stamklas) and N3 (score texts) are rules again, using the
  datafixes' own functions. N2 redoes the wiskunde fix before the plan
  (`fill_wis_subs_again`), and the dry run lists the exams it would fill. Tests
  `m1_m4_…`, `m4_n3_score_texts_again`, `m4_n2_the_wiskunde_fix_again`.
- **m1** fixed: a user file waits for its read-state file. It is retried when that write
  conflicted, and listed when that write failed. Test `m1_the_user_file_waits_for_its_read_state_file`.
- **m2** fixed: a new change type `berichtGelezen` (`berichten-gelezen/<id>.json`). The threads
  menu refreshes when the active user's own read-state file changes. Test in `store/cache.test.ts`.
- **m3** fixed: next to a non-empty `subjects`, a leftover `subject` is only removed. Test
  `m3_a_leftover_subject_does_not_add_a_vak`.
- **m4** fixed: a grading with `scores`/`observations` for the PO but no `po` entry gets
  `po[examId].projectgroep`. Test `m4_a_po_grading_without_po_entry`.
- **m5** resolved by documentation: the CLI opens a folder with the app's built-in key, like
  `stats` and `validate-data` do. The usage text and the inventory say a release build is needed.
  No `--env` option.
- **m6** fixed: `ClaimGuard` removes the claim file on every way out of the run. The datafixes
  are unchanged; they go in 54b.
- **m7** fixed: the tests above, plus a second-run check (`settled`) in every rule test.
- **m8** fixed (decision 212): core and mock read the old `berichtenGelezen` field as a fallback,
  and a later time in the own file wins. Test `the_old_read_state_counts_until_it_has_moved`.
  The fallback is removed in 54b.
- **n1** fixed (the module doc), **n2** fixed (`full_name` follows `fullName`), **n3** fixed
  (message files are written without `_meta`), **n4** fixed (`wi` in any case, an SVG name with
  spaces, a number section gives alpha), **n5** fixed (see M1).
- **n6** goes to the backlog: Gegevenscontrole does not mention a read-state file of a removed
  gebruiker.

# Review 1.0, chunk 05: core validate, numbers, snapshots, versies, rubrics and the rest

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `335717c`.

Scope: in `crates/maatwerk-core`: `src/validate.rs` + `validate/`, `src/numbers.rs` +
`numbers/`, `src/snapshots.rs` + `snapshots/`, `src/versies.rs` + `versies/`, `src/rubrics.rs` +
`rubrics/`, `app_version.rs`, `assets.rs`, `devtools.rs`, `error.rs`, `jsonfmt.rs`, `lib.rs`,
`machine.rs`, `total_exam.rs`, `build.rs`, `Cargo.toml`, `examples/`, `tests/numbers_golden.rs`,
`tests/cross_process.rs`, `tests/support/`.

Read: `CLAUDE.md`; review 01 (to avoid repeats); PLAN-2 decision 217 and the 55a.3 entries of
`docs/STATE.md`; the relevant parts of `docs/reference/data-files-v3.md` (minAppVersion history,
normalised folders) and `docs/reference/quirks.md` (B9, B29, image case). Every in-scope source
file in full; the unit tests skimmed by name and read where a finding needed it
(`snapshots/tests.rs` restore tests, `numbers/compute.rs` tests). Traced into `storage/mod.rs`
(`write_json`, `json_files`, `expect_holds`, `seed_initial_data`, `walk_all`),
`storage/codec.rs` (`encrypts`, `entry`, `for_folder`), `storage/atomic.rs` (`read_capped`),
`locks.rs` (`unlocked`, `guard_write`, `po_misfits_rubric`), `locks/usage.rs`, `auth.rs` (no-PIN
accounts), `opdracht_images::read_all` and the command handlers in `src-tauri/src/data.rs`,
`auth.rs` and `opdrachten.rs` that call into this chunk. No code was changed, no cargo command
was run.

## Summary

The area is in good shape. `numbers/` keeps the grade-number rule: every grade, average, SD,
percentage, histogram and shown value comes from `maatwerk-grades` (`exam_results`,
`best_attempt`, `year_average`, `se_average`, `shown_average`, `is_fail_shown`, `stats`,
`stats_of_averages`, `histogram(_of_averages)`, `trend`); the core only selects, groups and
counts. `total_exam.rs` checks shape only and its test proves the crate grades a total exam as
the same three questions. Validate reads only, snapshots claim with CAS and settle, versies
serialise "Versie toevoegen" on one PC and clean up a half-made copy. Heavy work runs off the
async runtime (`blocking`, the snapshot thread).

The one major finding: "Herstellen uit snapshot" cannot repair a rubric file that does not
decrypt, because the rubric guard that runs under the commit lock reads the old file and fails
with `tampered`. The minors are a restore that resurrects a deleted file (for a user file: an
account without a PIN), the 55a.3h read cap that validate and snapshots bypass, a new 1.0 folder
without a `minAppVersion` floor, and a handful of validate gaps.

## Findings

### Blockers

None.

### Majors

**M1. A tampered rubric cannot be restored from a snapshot.**
`snapshots.rs:637-652`: for a file that does not decrypt, `restore_file` writes the snapshot's
copy with `storage.write_json(rel, .., Expect::Unreadable)` inside `locks::unlocked`.
`write_json` (`storage/mod.rs:580-588`) runs `rubrics::guard_under_lock` under the commit lock
regardless of `unlocked`, and that guard starts with `let Some(old) = storage.read_json(rel)?
else` (`rubrics.rs:326`). For the tampered file `read_json` returns `Err(Error::Tampered)`
(asserted in `snapshots/tests.rs:632`), so the `?` aborts the restore with `tampered`: the very
error the teacher is trying to fix. `locks::guard_write` returns early under `unlocked`
(`locks.rs:172`), the rubric guard does not. The only test of this path restores a user file
and a score file (`an_encrypted_file_that_does_not_open_is_restored_from_a_snapshot`), so it is
not caught. Why it matters: ADR-0012 item 7 and C19 promise this repair; a tampered rubric
stays read-only and every PO graded with it has no grade (`numbers/load.rs:84-101` attaches
nothing when the rubric does not load). The workaround (copying the encrypted file out of the
zip by hand) is not documented for admins. Fix (failing test first): in `guard_under_lock`, map
`Err(Error::Tampered)` of the old file to "no old version to compare" when the write is a
restore (the `UNLOCKED` flag, or an explicit flag from `restore_file`): the snapshot's copy once
passed the guard and `guard_write` has just validated it. Outside a restore keep refusing. Add
a rubric (in use by a PO) to the tampered-restore test.

### Minors

**m1. A restore recreates a file that was deleted since the check; for a user, an account
without a PIN.** `snapshots.rs:655-689`: the update's default is `|| Value::Null` and the
closure only refuses when the disk copy exists with a good stamp. When the file is gone
(`on_disk` is `None`) the snapshot's copy is written. For `gebruikers/<id>.json` the
`KEPT_USER_FIELDS` loop then removes `pinHash` and the recovery codes (`None => obj.remove(key)`,
`:677-680`), and an absent `pinHash` means "sets a PIN at the next login" (`auth.rs:5`): the
exact account-claim that review 41b m1 closed for the tampered path. The doc comment says the
restore goes ahead "while the file on disk still has a missing or wrong stamp", not a missing
file. Reach: admin only (`src-tauri/src/auth.rs:519-538`), and the UI offers it for files
Gegevenscontrole flagged, so it needs a delete between the check and the click, or a direct
call. Fix: refuse with `not_found` (or `conflict`) when `on_disk` is `None`; add a test.

**m2. The 55a.3h read cap is bypassed by validate and snapshots.** The security fix caps
storage reads at `MAX_READ_BYTES` (`storage/atomic.rs:113-126`) so "a planted multi-GB file is
refused instead of read into memory on every PC". In this chunk these reads are uncapped:
`validate.rs:78` (`config.json`), `:244` (`read_logical`, every owned file),
`:540` (`opdracht.typ` via `read_to_string`); `snapshots.rs:475` (`write_zip_of` reads every
`.json`, `.typ` and opdracht image whole, on the PC that takes the snapshot at start),
`:560` and `:573` (`read_to_end` of a zip entry and of `config.json` in a snapshot, which a
crafted deflated entry can inflate without bound). Plain `.typ` files and images under
`opdrachten/` can be planted by any colleague with write access to the share. Fix: use
`atomic::read_capped` (or `read_retrying`) for file reads, and `entry.take(MAX_READ_BYTES + 1)`
with a size check for zip entries; skip and report an oversized file in validate, leave it out
of the snapshot with a warning.

**m3. A new 1.0 folder has no `minAppVersion`; the per-feature raises stop at 0.45.**
`seed_initial_data` (`storage/mod.rs:775-810`) writes `config.json` with the normalised marker
but no `school.json`, and nothing in core raises `minAppVersion` to 0.47 (grep: only the raises
in `rubrics.rs:34-42`, `total_exam.rs:15`, `versies.rs:34`, `berichten/mod.rs:46-51`,
`rights.rs:29`); `ensure_min_app_version` leaves a missing `school.json` alone
(`rubrics.rs:385-388`). A normalised folder got 0.47.0 from the 0.47 run
(`data-files-v3.md` "Normalised folders"), a new one gets nothing, so an app between the first
encrypted release and 0.46 that opens it can write pre-0.47 shapes, which 1.0 no longer reads
(step 54b). In the other direction, on every normalised folder the raises to 0.12-0.40 can
never change anything, yet each costs a CAS check and a `school.json` read on every matching
write (`rubrics.rs:249-258`): every save of a score file with PO grading, every PO exam, rubric
and PO-observatie save. Fix: write `minAppVersion` 0.47.0 (or this app's version) when seeding
a new folder and in `maatwerk-cli encrypt`, and drop or short-circuit raises below that floor.
Needs a user decision because it touches the data format rules (decision 5).

**m4. Gegevenscontrole does not check the grade inputs it does not list.**
`check_grade_inputs` (`validate.rs:1141-1213`) covers `weging`, `weging_se`, RTTI and question
kind, but not `n_term` or a question's `max_points` (no reference to either in `validate.rs`).
Quirk B29 notes "nothing validates the n-term in the file", and the reference's bound check is
only safe for `n <= 4`. A hand-edited `n_term: 7` or `max_points: -2` changes grades silently.
Fix: warn on a non-finite `n_term` or one outside 0-3 (the UI's range), and on a missing,
negative or non-numeric `max_points` (the total-exam check already has the predicate,
`total_exam.rs:64-67`).

**m5. Validate names whole JSON values in two messages.** `validate.rs:868`
(`"Projectgroep zonder id: {g}"`) and `:1377` (`"bonus/malus {line} is geen regel"`) format
the whole value, which review 18 n4 replaced elsewhere with `brief()` and review 48 n1 avoided
for message text. A projectgroep holds student ids; a long line makes the message unreadable.
Fix: `brief(g)`, `brief(line)`.

### Nits

**n1. Public API wider than its users.** Used only inside their own module (grep over the
workspace): `total_exam::TOTAL_QUESTIONS`, `app_version::parse`, `snapshots::contents`, `keep`,
`prune`, `versies::next_letter`, `group_letters`, `has_versie`, `numbers::load::{load_rubrics,
load_year, load_students, load_groups, id_text, is_upper}`. `snapshots::write_zip_of` is
`pub(crate)` for one test in `storage/key_copies.rs:268`; its doc still says "the migration
writes the first encrypted snapshot" (`snapshots.rs:444`), and the migration is gone.
`lib.rs` exports every module `pub`. Make these `pub(crate)` or private.

**n2. Docs drift.** `machine.rs:3` ("the migration claim"), `snapshots.rs:444` (above),
`rubrics.rs:402` ("as the migration"), `examples/editor_latency.rs:9` ("the v1 opdracht"),
`devtools.rs:5` ("Not shipped to schools": it is compiled into the shipped core, only
unreachable from the app). `jsonfmt.rs` prints integers above 2^53 exactly where
`JSON.stringify` rounds; harmless, but the module doc claims byte parity.

**n3. Duplicate helpers that disagree.** `numbers::load::id_text` accepts a number
(`load.rs:42-48`, and the test pins numeric student ids as students), while
`locks::id_text` reads text only (`locks.rs:202`) because 0.47 turned ids into text and validate
warns on a numeric one (`validate.rs:387-393`). `rubrics::plain_text` (`:160`) is
`locks::jaarlaag_text` (`locks.rs:207`); a `text(v, key)` helper exists in `rubrics.rs:115`,
`locks/usage.rs:53` and `berichten/access.rs:61`. `numbers::format` takes `SETTINGS_FILE` from
`snapshots` (`format.rs:19`). One shared module for these would keep them consistent.

**n4. A claim from a PC whose clock is ahead blocks snapshots.** `snapshots.rs:347`:
`now_ms - t < CLAIM_STALE` is true for any claim in the future. A PC with a clock days ahead
that stops while zipping leaves a claim that makes every other PC report `Busy` until that time
plus 30 minutes. `lastAtMs` and the zip names already have the `ahead` guard (review 7b m5);
give the claim the same.

**n5. Wiskunde variants are keyed by exam id across years.** `numbers/compute.rs:363-368`
merges every year's `wis_sub` into one map by id, and `fits` (`:373-377`) filters history
entries of all years by that id. Two years with the same exam id and different variants would
use the last year's. Ids carry a timestamp in practice; key by `(year, id)` if cheap.

**n6. A tampered `opdracht.json` is skipped when letters are counted.**
`versies.rs:143` uses `opdracht_images::read_all`, which drops files that do not read
(`opdracht_images.rs:267`), so a version whose file is tampered loses its letter to a new
version. Gegevenscontrole reports the duplicate afterwards (`check_versie_groups`); a fail-closed
read would refuse instead.

**n7. Small validate gaps.** `walk_all` skips non-UTF-8 names silently (`storage/mod.rs:847`),
so validate does not list them as strays; `instellingen.json` is not checked at all, so an
unusable `gemiddelden` or `snapshots` value silently falls back to the default
(`numbers/format.rs:32-38`, `snapshots.rs:62-77`); `validate.rs:950` is a 123-column
string.

**n8. Rubric usage and the rubric guard can disagree across vakken.** The guard counts every
exam with the `rubric_id` (`rubrics.rs:127-157`), the `rubric_usage` command now shows only the
login vak's (`src-tauri/src/data.rs:191-215`, 55a.3e). A PO of another vak pointing at the
rubric (already a validate warning, `locks.rs:1105-1108`) makes the editor say "not in use"
while saving is refused "in gebruik bij 1 PO", and `scope_in_use` names that PO's title
(`rubrics.rs:186-200`). Rare; the message could say "een PO van een ander vak".

## Seen outside scope

- `locks/usage.rs:75`: `observatie_usage` sets `complete = false` only when a whole folder
  cannot be read; `read_all_json_named` skips single unreadable or tampered files
  (`storage/mod.rs:424-465`), so one damaged exam or rubric that links an observatie is missing
  from the usage while `complete` stays true, and the UI's Toets/PO lock does not fail closed
  as the doc comment promises (decision 217, 55a.3f).
- `src-tauri/src/data.rs:191-215`: `rubric_usage` filters by rights in the handler and re-reads
  every exam once more after `rubrics::usage` read them; a core function returning the exam
  value with each use would remove both.
- `docs/reference/data-files-v3.md:52` names `maatwerk_core::migrate::uppercase_stamklassen`,
  which no longer exists.

## Test coverage

**numbers.** `tests/numbers_golden.rs` pins `vak_numbers` against the committed golden at every
format on a sealed copy, and the UI mirror is checked against the same files. Unit tests cover
cards, bars, the Verzamelkaart, PO grading with category observaties, group statistics with the
SE over years, and the wiskunde variants (one and several per exam). Missing: a damaged exam or
score file being skipped by `load_year`, a student whose `jaarlaag` is null (stamklas fallback)
end to end, and n5.

**validate.** 30 tests, including the golden folder (no errors), encrypted folders, conflict
copies, lock violations, berichten and versie groups. Missing: `n_term` and `max_points` (m4),
oversized files (m2).

**snapshots.** Strong on the claim (settle, lost claim, stop while settling, other PC's claim),
retention, conflict copies, a far-future snapshot, restore with PIN fields kept, a tampered
file restored, and a pre-0.47 snapshot refused. Missing: a tampered rubric (M1), a restore when
the file is gone (m1), a future-dated claim (n4). The tests pass `now` and the settle wait in,
so nothing is clock-dependent.

**versies, rubrics.** Guards, minimum-version raises, the lock under the commit lock, fail-closed
usage, concurrent "Versie toevoegen" and cleanup after a failure are tested. Missing: a
tampered rubric under `guard_under_lock`.

**Rest.** `app_version`, `jsonfmt` (number formatting checked against Node), `assets` (release
hashes, package sorting), `total_exam` and `devtools` (seal/decrypt round trip, unmarked folder
refused) have unit tests. `tests/cross_process.rs` runs three processes against one file; it
uses a fixed round count and no timing. `tests/support/` is test-only; `bless` rewrites goldens
only with both environment variables set. `machine.rs` is tested from `src-tauri/src/state.rs`.

## Files over ~500 lines

- `src/validate.rs`: 1458, all code (tests are in `validate/tests.rs`). Worth a split:
  `check_references` alone is 200 lines (`:401-600`). Suggested: `validate/place.rs` (layout,
  conflict copies), `validate/exams.rs` (exam, PO, grade inputs, question ids),
  `validate/scores.rs`, keeping `validate.rs` as the walk and the dispatch.
- `src/validate/tests.rs`: 1299. Independent cases; could follow the split above, not needed.
- `src/numbers/compute.rs`: 786 (about 466 code, 320 tests). `compute` is one 215-line
  function (`:252-466`); moving the variant block and the group block into functions and the
  tests to `numbers/compute/tests.rs` would help.
- `src/snapshots.rs`: 696, all code. Optional: `snapshots/restore.rs` for `read_entry`,
  `find_intact_copy` and `restore_file` (about 160 lines).
- `src/snapshots/tests.rs`: 681, `src/rubrics/tests.rs`: 517. Test files of independent cases;
  no split needed.

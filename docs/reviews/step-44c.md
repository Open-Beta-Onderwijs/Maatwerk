# Review: step 44c, CSV imports

Reviewer: fresh-context subagent, 2026-12-02. Scope: `git diff 97cb86b..HEAD` on
`step/44c-csv-imports` (11 commits up to `2e03c11`, 30 files). I read the code itself, not the
commit messages, against decisions 104-113, the "Choices made without the user (2026-11-30)"
paragraph, PLAN-2 step 44c and the STATE notes of 2026-12-02 (stamklas fix: data fix, marker in
`config.json`, no schema bump, `minAppVersion` raised). I ran nothing heavy (a gate runs
separately); the tree is unchanged apart from this file.

## Summary

The shared rules (`csv-import.ts`) match decisions 106-110 closely, the previews escape every CSV
value (attributes included) and the stamklas fix is careful: claim, backup only when something
changes, CAS writes, marker last, idempotent steps, a no-op when read-only or done. It runs on the
dedicated thread that opens the data folder, not on the async runtime.

Two majors, both in the Gebruikers part (decisions 111-113):

- the Gebruikers import never checks the CSV's columns, so an empty file, a header typo or a
  missing column offers to deactivate every teacher, or silently clears fields of every match;
- the new core rule guards only the admin fields; any session (or none) can still clear the
  admin's `pinHash` through `write_json` and then take the admin account, so "enforced in
  `maatwerk-core` too" does not hold.

Counts: 0 blocker, 2 major, 6 minor, 8 nit.

## Major

### M1. Gebruikers import: no header check; an empty or misnamed file offers mass deactivation

- `ui/src/domain/gebruikers-import.ts:84-85`: `cell(r, name)` reads only `Name` or `name`. A
  missing column, or one spelled `AFKORTING`, `Afk.` or `Vak`, reads as `''` for every row.
- `ui/src/domain/gebruikers-import.ts:203-205`: `nietOpnieuw` is every active non-admin gebruiker
  whose afkorting is not in the CSV. With no usable rows, or without an Afkorting column (every
  row skipped as "Afkorting ontbreekt"), that is **everyone**.
- `ui/src/modals/gebruiker-import.ts:171-185, 222-226`: the preview still shows the section with
  the deactivate checkbox, and `hasWork` enables Importeren once it is ticked. A header-only file
  only adds "Geen rijen gevonden." above it.
- `ui/src/domain/gebruikers-import.ts:147-171`: when the Schoolsoort, Vakken or Tussenvoegsel
  column is missing, every matched gebruiker gets `[]` or `''` for that field. That shows as
  old → new in "Bijgewerkt", but it is easy to miss in a list of 60 teachers.

Evidence: `planUserImport([], users)` gives `nietOpnieuw` = every active non-admin. The same
happens for a CSV whose header has `afkorting ` with a trailing space, which `parseCSV` trims; or
`AFKORTING`. The import runs once a year (decision 113), from an export of another system whose
headers rarely match exactly. Deactivation can be undone, but by hand, one teacher at a time, and
wiped vakken also change who the Groepen import matches (`otherVak`).

Fix:

- Match headers case-insensitively, as `parseCSV` headers lower-cased.
- Refuse the file with a Dutch message naming the missing columns. Require at least Voornaam,
  Achternaam and Afkorting. For Schoolsoort, Vakken and Tussenvoegsel, either require them too, or
  keep the stored value when the column is absent (the user should choose; decision 112 says "the
  CSV's names, Schoolsoort and Vakken").
- Do not offer the deactivate checkbox when no row matched or created a gebruiker
  (`nieuw + bijgewerkt + heractiveerd + ongewijzigd === 0`).
- Vitest cases: an empty file, a header-only file, a missing Afkorting column, `AFKORTING`.

### M2. Core rights: any session can clear the admin's PIN and bypass the admin check

- `crates/maatwerk-core/src/rights.rs:281-334`: `check_user_write` refuses a non-admin only when
  an `ADMIN_USER_FIELDS` field changes, or when a file is created or deleted. Every other field of
  **any** gebruiker's file passes for every session, and also with no session at all
  (`session = None` reaches `admin = false` only when an admin field differs). That includes
  `pinHash` and `recoveryCodeHashes`.
- `crates/maatwerk-core/src/auth.rs:379-415`: `set_first_pin_as` lets anyone set a PIN for a
  gebruiker without `pinHash` and logs them in with that role (Beheer for the admin).

So a session that can call `write_json`, a teacher's or none, can do this: write
`gebruikers/<admin>.json` unchanged except without `pinHash` (allowed), then set a first PIN as
the admin. That gives a Beheer session, which passes every check of steps 35, 38 and 44c. The
same write can also change another teacher's `preferences` or `foto`. The project's own model
says the rights guard the shared PC, not the files (`rights.rs:14`). But this step's choice
("the Gebruikers import is enforced in `maatwerk-core` too") only holds if the core also refuses
this route. The gap is older than 44c, but this step is where the core first claims to own
gebruiker writes.

Fix, in `check_user_write`, with the same rules in the mock's `userGuard`:

1. `pinHash` and `recoveryCodeHashes` may never change through `write_json`/`delete_file`, for
   anyone. Only `auth.rs` writes them, through `Storage` directly. Every UI save (`gebruiker-edit`,
   the import, Deactiveren) passes them on unchanged.
2. A non-admin may write only their own file (`gebruikers/<session.user_id>.json`): preferences
   and photo go through `updateOwnFile` (`ui/src/store/users.ts:46-53`).

Add Rust tests: a teacher clearing the admin's `pinHash` is refused; a teacher changing a
colleague's `preferences` is refused; a teacher's own `preferences` and `foto` still pass; the
admin's `gebruiker-edit` save with an unchanged `pinHash` passes.

## Minor

### m1. The stamklas fix raises `minAppVersion` to whatever version the build has (now 0.35.0)

- `crates/maatwerk-core/src/migrate/stamklas.rs:81` passes `APP_VERSION`.
- `Cargo.toml:7` is still `0.35.0` on this branch; step 44 is 0.36 and 44c will be 0.37.

The marker makes the fix one-time, so the first build that runs it on a folder fixes the lock
level for good. If that build is not 0.37 (a dev or test build on a real folder, or a release
without the bump), a 0.35 or 0.36 app stays writable. Those apps write lower-case stamklassen
again, and nothing repairs them later. The STOP check uses a copy, so this is only a process risk.

Fix: a constant `STAMKLAS_MIN_APP_VERSION = "0.37.0"`, as `V3_MIN_APP_VERSION`, and a test that it
is at most `APP_VERSION`. Alternatively, check before the first real run that the version bump
has happened.

### m2. Without `config.json` the fix runs on every start and never sets its marker

`crates/maatwerk-core/src/migrate/stamklas.rs:48-55, 88-92, 143-146`: `stamklas_done` treats a
missing `config.json` as "not done". `update` returns `Ok(0)` for a missing file, so the marker
is never written. Yet the function returns `Some(fix)` and removes the claim. `check_schema`
(`storage/mod.rs:314-321`) allows exactly this case: an encrypted folder whose `config.json` has
not synced yet. Until it syncs, each start claims, raises `minAppVersion` and scans every students
file. The data stays correct, but "runs once" does not hold, and the result says the fix ran.

Fix: return `Ok(None)` up front when `config.json` is absent. Add a test.

### m3. A retry after a partial Gebruikers import reports every saved item as a conflict

`ui/src/modals/gebruiker-import.ts:195-217, 253-260`: after a failure the modal stays open with
the old `plan`. A second click saves every item again over its old `baseRev`. Items already saved
now have a newer rev, and new gebruikers exist with rev 1 against `baseRev` `undefined`
(`ui/src/store/io.ts:171`). So all of them fail as "intussen door iemand anders gewijzigd". No
data is lost, but the message is wrong and the retry cannot work.

Fix: after `runImport`, call `render()` again with fresh users when something failed, so the
preview shows what is left.

### m4. Existing gebruikers without an afkorting can never match, and get duplicated

`ui/src/domain/gebruikers-import.ts:124-128, 203-205`: a gebruiker with an empty `afkorting`
cannot be matched. It always lands in "Niet opnieuw geïmporteerd" (and is deactivated when the
box is ticked). A CSV row for the same person then creates a second, new gebruiker.
`gebruiker-edit` always fills an afkorting (`gebruiker-edit.ts:231`). Migrated or older files may
not have one, and the preview does not say why such a person is listed.

Fix: list them separately ("Zonder afkorting: vul eerst een afkorting in") and keep them out of
the deactivation. A name fallback would change decision 112, so it needs the user.

### m5. The import upper-cases the Afkorting without a length check, not in the decisions

`ui/src/domain/gebruikers-import.ts:168`: `afkorting.toUpperCase()`. A match stored as `Vr`
shows "Vr → VR" and is rewritten. This mirrors `gebruiker-edit` (`toUpperCase()`,
`maxlength="5"`), so it is probably right. But decision 112 only says matching ignores case, and STATE's list of
choices does not mention it. Any length is accepted, where the form allows 5. Tell the user, and
either cap the length or skip a row with an afkorting that is too long.

### m6. The step 44 items deferred to 44c are still open

`docs/backlog.md:7,10`: review 44 m4 (tests for the refused duplicate leerlingnummer, the
groep-edit sort-a-copy fix, School "Enter twice") and n6 (leerling double-click guard). They were
deferred to this step because it reworks the same modals. Do them in 44c, or move them in the
backlog to a named later step.

## Nit

### n1. Three helpers join a name

`candidateName` (`ui/src/domain/csv-import.ts:135-139`), `nameOf`
(`ui/src/modals/gebruiker-import.ts:33-34`) and `fullName` (`ui/src/domain/ids.ts:26-30`) do the
same join. `candidateName` also normalises whitespace, which the matcher needs. Use one exported
helper from `ids.ts` (with a trim) for display, and keep only the folding in the matcher.

### n2. `ADMIN_USER_FIELDS` is kept in Rust and TS by hand; the mock compares differently

`crates/maatwerk-core/src/rights.rs:281` and `ui/src/domain/gebruikers.ts:25-35` have no test
that keeps them equal. A node test could read the Rust array, or the list could go through the
bindings. The mock compares with `JSON.stringify` (`mock-api.ts:1240`), which depends on key
order; the core compares `Value`s, which does not. No field is an object today.

### n3. The docent matcher leaves the admin out; decision 110 does not say so

`ui/src/domain/csv-import.ts:154`. STATE lists this as a choice, but the "Choices made without
the user" paragraph does not. Tell the user, since an admin who also teaches can now not be
linked through the Groepen import.

### n4. `changes_any` is computed before the claim

`crates/maatwerk-core/src/migrate/stamklas.rs:71-74`: a lower-case stamklas written between the
scan and the claim is upper-cased without a backup zip. The window is tiny and the change is
only a case change. Moving the scan after `claim` closes it.

### n5. The fix's claim is the v4 `migratie.json` with `"to": 4`

`crates/maatwerk-core/src/migrate/stamklas.rs:74`. A claim left by a crashed stamklas run makes
`legacy_ids` say the folder is "half-converted to format v4" (`legacy_ids.rs:101-103`), and the
blocking message on another PC says "zet deze gegevensmap om". Both are acceptable for a one-time
fix that goes in 49b; a comment in `v4::claim` noting the second user would do.

### n6. The examples do not fit each other

`ui/src/utils/csv-example.ts:33,38-42`: the group example links `JV, KO`, while the users example
has the afkortingen `VRI`, `OOS`, `DIJ`. An admin who tries both examples gets two unknown
docenten. Use `VRI, OOS` in the group example.

### n7. The backup zip is written while the app waits to open

`src-tauri/src/state.rs:216-228`: on a large shared folder, the first start of 0.37 shows no
progress while the zip is written. This happens once per folder. A `tracing::info!` with the
duration would help the real-data check.

### n8. The Groepen import still toasts once per skipped row

`ui/src/modals/groep-import.ts:240` (older code): a 1000-row file with a wrong Vak column gives
1000 error toasts. The new preview has room for a "Overgeslagen" table, as in the Gebruikers
import.

## Checked and fine

- **Decision 109:** the alias table is exactly the decision's (`wa`-`wd`, `wia`-`wid`,
  `wisa`-`wisd`), shared by both imports. `CSV_VAKKEN` is gone.
- **Decision 106:** the strip uses whole words only. It matches at the start, or at the end after
  `,`/`;`/space, in any case, with regex characters escaped. "Vries-de Boer" with "de" is
  unchanged, and so is a name that would become empty. The Tussenvoegsel column is kept. It is off
  by default, with a live preview, marked cells and a count. The lookbehind already exists in
  `typst-language.ts`, so the targets support it.
- **Decision 107:** the Geslacht words are as decided. An empty cell is not invalid.
- **Decision 108:** `normalStamklas` (trim and upper case) matches `upper()` in the core.
  `leerling-edit` uses it. The csv golden test maps the reference's `3a` to `3A`, with a comment
  saying why.
- **Decision 110:** comma-separated, full name or afkorting, any case; unknown and ambiguous are
  red and left out; another vak is amber and still linked; duplicates are removed from
  `docenten`.
- **Decisions 111-113:** matching ignores case. Empty, duplicate-in-CSV and shared-in-Maatwerk
  afkortingen are skipped and shown. On a match, PIN, kleur, foto, roles and every other field
  are kept (`{ ...old, ...fields, actief: true }`). The admin is never matched or deactivated.
  Deactivation is off by default and uses the same write as the Deactiveren button. Each write
  carries the rev the plan read, and a conflict is named per gebruiker.
- **Stamklas fix:** read-only and done are no-ops. Another PC's fresh claim blocks, and the
  failure is only a warning at start. The fix runs before the watcher and resumes after a crash.
  Numbers and other shapes are left alone. There is a fixture test on the synthetic v3 golden
  folder, plus the app start-up test. It runs in `Core::open` on the open thread
  (`std::thread` in `state.rs`), not on the async runtime.
- **`innerHTML`:** every CSV and user value goes through `esc` (which escapes `"` and `'`),
  `title="..."` attributes included. `data-docent-status` holds only enum values, and the labels
  are constants.
- **Rights:** `is_user_file` matches `gebruikers/<x>.json` in any case. `RelPath` refuses
  backslashes, trailing dots and spaces, so no alias of a user file slips past. The PIN flows in
  `auth.rs` write through `Storage` and are not affected. A teacher's own preferences and photo
  saves change no admin field and still pass.
- **Layout:** parsing and planning are pure in `ui/src/domain/` with Vitest; the modals only
  render and write. SPDX headers are on all new files. `data-files-v3.md` documents the marker.
- **Performance:** previews of 1000+ rows are one string build per render; fine.

## Triage (implementer, 2026-12-02)

- **M1** fixed: `missingUserColumns` (any case) refuses a file without all six columns and names
  them; cells are read under any header case; the deactivate checkbox is only offered when at
  least one row matched an existing gebruiker (`matchedExisting`). Vitest + e2e "44c review M1".
- **M2** fixed: `check_user_write` refuses any change of `pinHash` / `recoveryCodeHashes` through
  a write (admin included; the PIN flows write through `auth`), and a non-admin writes only their
  own file, logged in. Mock mirrors it. Rust test `nobody_changes_the_pin_fields_through_a_write`.
- **m1** kept, for the user: the fix raises `minAppVersion` to the running app's version, as the
  v4 step does; the release build is 0.37.0. A fixed 0.37.0 would make every pre-release build
  read-only on its own test data. The real-data check uses the release exe.
- **m2** fixed: no `config.json` (not synced yet) means the fix waits (test).
- **m3** fixed: after a partial failure the modal plans again from what is saved now.
- **m4**, **m5**: for the user (gebruikers without an afkorting never match; the import stores
  the afkorting upper case, any length, as the edit form does without its 5-character limit).
- **m6**: review 44 m4 and n6 stay in the backlog (not part of the CSV work).
- Nits: left as they are; n1 (three name helpers) and n2 (the two field lists) to the backlog.

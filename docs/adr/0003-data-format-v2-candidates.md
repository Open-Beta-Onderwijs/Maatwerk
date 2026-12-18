# ADR-0003: Data format v2 candidates

Status: **decided** (user, 2026-10-25): **all candidates are accepted**, plus two new ones (C14,
C15). C16-C19 added after the Step 6 manual test (user, 2026-10-30). The concrete v2 format is in
[`docs/archive/phase-2/reference/data-files-v2.md`](../archive/phase-2/reference/data-files-v2.md). C6 and C11 are done during the port (user); the user left the timing of the rest to the
implementer, recorded in "Decision and timing" below. Step 7 writes the migration, backup and
validation for everything that changes files on disk.

## Decision and timing

"Port" = done in the step named, while porting; "Step 7" = part of the v2 migration. Behaviour
changes in the port do not change the files on disk unless stated.

| ID  | Candidate                            | When                                  | Why this timing                                                                                                                                   |
| --- | ------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `schema_version`                     | 4a check, 7 write                     | The new app refuses unknown/newer versions from the start; the migration sets 2                                                                   |
| C2  | Remove legacy files and `migrate()`  | port (3a), 7                          | `migrate()` is not ported (user confirmed no legacy data); the migration moves leftovers into the backup                                          |
| C3  | No `.lock` files                     | port (4a), 7                          | Old and new app never share a folder, so the new app can skip locks from the start; Step 4 concurrency tests confirm; migration deletes leftovers |
| C4  | `lib.typ` not in the shared folder   | superseded by C14                     | `lib.typ` moves into each opdracht folder instead                                                                                                 |
| C5  | Normalise `_meta`                    | 7                                     | Rewrites many files; do it once, in the migration                                                                                                 |
| C6  | CAS for blind writes                 | port (4a)                             | User                                                                                                                                              |
| C7  | Per-teacher `activeYear`             | port (4a/6a)                          | Local session state; no file format change besides `config.json` keeping a default                                                                |
| C8  | Student IDs always strings           | prep 3a, 7                            | Domain code compares as strings from 3a (safe for both); the migration converts the data                                                          |
| C9  | Explicit score encoding              | 7                                     | High risk: needs all goldens first; domain code reads both encodings, the migration converts                                                      |
| C10 | Stable entity IDs                    | 7                                     | High risk: rewrites references everywhere; needs `validate-data` and migration tests                                                              |
| C11 | RTTI template files / `wis*` keys    | port (3a + 5a), 7                     | User. The key fix happens in the port (reads both schemes); the folder rename happens in the migration                                            |
| C12 | No transient files in data folder    | port (5b), 7                          | No previews are written from the start; the migration deletes leftovers                                                                           |
| C13 | Trailing newline in JSON             | 7                                     | Every file changes once; do it with the migration's rewrite                                                                                       |
| C14 | Opdracht project folders             | 5 (abstraction), 7 (disk), 8 (editor) | See ADR-0002 section 5a                                                                                                                           |
| C15 | `rapporten/` folder for printed PDFs | port (6a)                             | A new folder, not a change to existing files; see ADR-0002 section 9                                                                              |
| C16 | Per-record admin files               | 7a                                    | User, after the Step 6 manual test (collision fix)                                                                                                |
| C17 | CAS for `opdracht.typ`               | 7a                                    | User, after the Step 6 manual test (silent overwrite)                                                                                             |
| C18 | `rapporten/` next to `data/`         | 7a                                    | User, manual test `M-TOE-6`; the migration moves existing copies                                                                                  |
| C19 | Integrity stamp `_meta.hash`         | 7a                                    | User, decision 12 (no encryption); the migration stamps every file                                                                                |

Consequence for parity: from Step 4 on, the new app's behaviour differs from the reference in
these points on purpose. The parity matrix (`docs/archive/phase-2/parity.md`) marks each such row with its ADR-0003
ID instead of claiming parity.

## Original evaluation (Step 1)

Context: the cutover is one-time and planned after Step 8; old and new app never share a data
folder (ADR-0001). That makes format changes possible, but every change costs a migration, tests
and risk. Facts below are from `docs/archive/phase-1/reference/data-files.md` and `quirks.md`.

Scale: cost / benefit / risk = low, medium, high.

| ID  | Candidate                                                                      | Cost   | Benefit | Risk   |
| --- | ------------------------------------------------------------------------------ | ------ | ------- | ------ |
| C1  | `schema_version` in `config.json` (folder-level) and optionally per file       | low    | high    | low    |
| C2  | Remove legacy files and the `migrate()` code paths                             | low    | medium  | low    |
| C3  | Drop `.lock` files; rely on CAS + `_meta.rev`                                  | low    | medium  | medium |
| C4  | Stop storing `lib.typ` in the data folder                                      | low    | medium  | low    |
| C5  | Normalise `_meta` (all single-object files, plus array files)                  | medium | medium  | low    |
| C6  | CAS for the blind-written files (`school.json`, `config.json`, RTTI templates) | low    | medium  | low    |
| C7  | Per-teacher `activeYear` instead of the shared `config.json` value             | low    | medium  | low    |
| C8  | Student IDs always strings                                                     | medium | medium  | medium |
| C9  | Explicit score encoding (`N` and invalid input not as `null` / free string)    | high   | medium  | high   |
| C10 | Stable entity IDs independent of titles (exams, groups)                        | high   | medium  | high   |
| C11 | RTTI template files: rename folder/keys, fix the `wis*` key mismatch           | low    | high    | low    |
| C12 | No transient files in the data folder (`_preview_*`, `*.tmp` leftovers)        | low    | low     | low    |
| C13 | Trailing newline and stable key order in JSON                                  | low    | low     | low    |

## Details

### C1. `schema_version`

- **Now:** no version anywhere; the format is inferred (legacy detection by "is this an array").
- **Change:** `config.json` gets `"schema_version": 2`. The new app refuses to write to a folder
  with a lower or higher version (with a Dutch message), and the migration sets it. Per-file
  versions only if a later change needs them.
- **Benefit:** makes the cutover and all later changes safe for the new app.
- **Limit:** an old v1 exe started on a v2 folder ignores the field and still runs `migrate()`
  (harmless once C2 removed the legacy files) and `seedInitialData()` (rewrites `lib.typ` when its
  hash differs, seeds `gebruikers.json` if missing), and it writes v1-shaped data. The cutover
  runbook (Step 7) must therefore remove or block old exes (for example by renaming the folder
  once); `schema_version` alone does not stop them.
- **Risk:** low. Note `config.json` is currently a blind write (C6).

### C2. Remove legacy files and `migrate()`

- **Now:** `students.json`, `groups.json`, `exams.json`, `observaties.json` at the root and
  per-year arrays may still exist as `null`-filled stubs and `*.bak` files; `migrate()` runs on
  every start.
- **Change:** the v2 migration moves them into the backup and deletes them from the folder. The new
  app contains no legacy detection.
- **Risk:** low if C1 exists and the backup is verified. Needs the user's confirmation that no
  folder still holds un-migrated pre-per-year data (architecture review, question 3).

### C3. Drop `.lock` files

- **Now:** a 10 s `.lock` next to every non-score file during a write; not an exclusive create;
  `locked` is never retried; it only lasts one synchronous handler, so it never blocks within one
  process, and across PCs it depends on OneDrive syncing `.lock` files in time (D3, D4).
- **Change:** remove them; CAS on the content hash plus `_meta.rev` already detects lost updates.
- **Benefit:** less OneDrive sync noise (open decision 3), simpler code.
- **Risk:** medium: CAS is per PC; two PCs writing the same file before OneDrive syncs produce a
  OneDrive conflict copy either way. Locks do not prevent that today either, so the risk is that we
  misjudge this; Step 4 concurrency tests should show it.

### C4. `lib.typ` not in the data folder

- **Now:** copied to `data/opdrachten/lib.typ` whenever its SHA-1 differs; teachers on different
  app versions overwrite each other's copy, which shows up as a change for everyone.
- **Change:** the Typst World serves the embedded `lib.typ` at that path (ADR-0002 5); nothing is
  written. Teacher files keep `#import "lib.typ": ...` unchanged.
- **Risk:** low. A teacher who opens an opdracht file in another Typst tool would no longer find
  `lib.typ` next to it; optional "export lib.typ" button if anyone needs that.

### C5. Normalise `_meta`

- **Now:** `_meta` only on exams, groups, observaties, opdrachten; legacy objects count as rev 0;
  field-merge writers bump `rev` without checking it; a legacy file without `_meta` can be silently
  overwritten on create (D-quirks).
- **Change:** every single-object file gets `_meta` on migration (rev 1, `createdBy` unknown);
  consider `_meta` for `students-<year>.json` and score files.
- **Risk:** low; changes many files at cutover (one big OneDrive sync).

### C6. CAS for blind writes

- **Now:** `school.json`, `config.json` and the RTTI template files are written without a check;
  last writer wins silently.
- **Change:** use the same CAS as other files. This is a behaviour change more than a format
  change; it could also be done in the port (ask).
- **Risk:** low.

### C7. Per-teacher `activeYear`

- **Now:** `config.json.activeYear` is shared: one teacher switching the year switches it for
  everyone on their next start.
- **Change:** keep a default in `config.json`, store each teacher's choice locally (session state)
  or under `users/<id>.json`.
- **Risk:** low. Needs the user's view on whether the shared year is intended.

### C8. Student IDs always strings

- **Now:** student numbers stored as JSON numbers in new data, strings in paths and presence; CSV
  re-import can duplicate students whose id is a string (B21).
- **Change:** strings everywhere, migrated once.
- **Risk:** medium: every comparison in the UI must be checked; leading zeros may already have
  been lost in existing data.

### C9. Explicit score encoding

- **Now:** missing key = empty, `null` = N (niet gemaakt), number = points, any other string =
  invalid input kept as typed. Easy to misread (the reference's own CLAUDE.md gets it wrong).
- **Change:** e.g. `{ "q1": 2.5, "q2": "N" }` with invalid input stored separately or not at all.
- **Risk:** high: touches the grade logic, every score file and the goldens. Probably not worth it
  before parity; consider for after cutover.

### C10. Stable entity IDs

- **Now:** exam ID = `<subject>-<slug(title)>-<year>`, group ID = `<slug(name)>-<year>`; the slug
  drops non-ASCII letters (`é` -> `-`), so two titles can collide; older exams have no subject
  prefix.
- **Change:** opaque IDs (e.g. ULID) with the title only as data.
- **Risk:** high: IDs are referenced from score files, groups, opdracht couplings and file names.
  Probably keep the scheme and only make collisions an explicit error.

### C11. RTTI template files

- **Now:** `templates/RTTI explanations and advices/rtti_expl_adv_<fileKey>_<jaar>.json` (spaces in
  the folder name); the rapport reads `wi`, the editor writes `wisa`..`wisd`, so bovenbouw
  wiskunde reports have no advice (B9).
- **Change:** a folder name without spaces and one key scheme; the migration merges the files.
- **Benefit:** high (fixes visible missing advice). **Changes report output**: needs the user's
  OK, and could also be fixed in the port.

### C12. No transient files in the data folder

- **Now:** `_preview_<file>.typ` copies and occasional `*.<pid>.tmp` leftovers in the synced
  folder.
- **Change:** previews are in memory (ADR-0002); the migration deletes leftovers.
- **Risk:** low.

### C13. Trailing newline, stable key order

- **Now:** `JSON.stringify(x, null, 2)`, no trailing newline, insertion order.
- **Change:** trailing newline, keep insertion order.
- **Benefit:** low (nicer diffs). Risk: every file changes once at cutover. Probably skip.

## Not candidates

- Splitting score files further, a database, or a different folder layout: no evidence that the
  current layout is a problem; it is readable and merges well on OneDrive.

## Candidates added after the Step 1 review

### C14. Opdracht folders as self-contained Typst projects

- **Now:** all opdrachten share `opdrachten/` (`<id>.json`, `<id>.typ`, `images/<id>/`, one
  shared `lib.typ`); the wrapper with page setup, header and modes is generated in code.
- **Change:** one folder per opdracht with `opdracht.json`, `main.typ` (the former wrapper),
  `opdracht.typ`, its own `lib.typ` and `images/` (ADR-0002 section 5a). `main.typ` and `lib.typ`
  are editable, with a warning and a reset to the bundled version.
- **Migration:** move the files; rewrite `images/<id>/` to `images/` in `opdracht.typ`; add the
  bundled `main.typ` and `lib.typ`; delete the shared `opdrachten/lib.typ`; update the watcher's
  path patterns and the Store's path builders.
- **Benefit:** high: the editor, the CLI and a later AI session work on one contained folder;
  per-opdracht layout changes; a tighter Typst sandbox.
- **Risk:** medium: teachers can break their own opdracht (mitigated by warning, reset, diff and
  compile check); updates of the bundled `lib.typ` need the version/hash scheme in ADR-0002 5a.

### C15. `rapporten/` folder for printed PDFs

- **Now:** PDFs are written to `temp/` next to the exe and overwritten by the next run.
- **Change:** printing makes a timestamped copy with a descriptive name in
  `rapporten/<schooljaar>/` in the shared folder (ADR-0002 section 9).
- **Benefit:** colleagues can find printed reports; nothing is overwritten.
- **Risk:** low; the folder grows (cleanup policy in the backlog) and holds student data like the
  rest of the folder.

## Candidates added after the Step 6 manual test (user, 2026-10-30)

### C16. Per-record files for shared admin data

- **Now:** `gebruikers.json` is one array without `_meta`; `school.json` has no `_meta`. The CAS
  retry only protects the _other_ records in the file: two admins editing the same user or school
  field overwrite each other silently.
- **Change:** `gebruikers/<id>.json` with `_meta`, and `_meta` on `school.json`. The user and
  school forms get the same stale-edit check (`saveEntity` with `baseRev`) as students, groups and
  exams ("gewijzigd door ... wordt opnieuw geladen").
- **Risk:** low; one more folder for the watcher and the Store.

### C17. Opdracht text with CAS

- **Now:** the editor writes the `.typ` blind every 600 ms; two teachers on one opdracht overwrite
  each other, and an open editor never sees the other's change.
- **Change:** the editor writes `opdracht.typ` with the hash it loaded. On a conflict the
  teacher's text stays in the editor with "Intussen gewijzigd door een collega" and the choices
  "Hun versie laden" / "Mijn versie bewaren als kopie". `.typ` files carry no `_meta`, so the
  colleague is not named. The edit lease follows in Step 8.
- **Risk:** low; no format change.

### C18. `rapporten/` next to the data folder

- **Now (C15):** printed copies go to `data/rapporten/<schooljaar>/`.
- **Change:** `<parent of data>/rapporten/<schooljaar>/`; the migration moves existing copies
  (a name clash gets ` (2)`). The setup docs say to keep the exe, `data\` and `rapporten\`
  together in one shared folder.

### C19. Integrity stamp instead of encryption (decision 12)

- **Change:** every JSON file Maatwerk writes carries `_meta.hash` = SHA-256 of its canonical JSON
  without `_meta.hash` (definition in `data-files-v2.md`). Stamped in one place
  (`maatwerk-core::storage`), checked on every read and by `validate-data`. A mismatch never
  blocks: it is logged and listed for the admin ("Buiten Maatwerk gewijzigd", "Accepteren";
  "Herstellen uit snapshot" follows with 7b). Placement checks list misplaced files, OneDrive
  conflict copies and unknown files as strays.
- **Not:** tamper-proof (anyone can re-stamp), and not for `.typ` files or images.
- **Risk:** low; the canonical form is only ever computed by the core, on parsed values, so JS
  number formatting cannot cause false alarms.

## Decisions on the shape of C9 and C10 (user, 2026-10-30)

- **C9:** `null` ("N", niet gemaakt) becomes the string `"N"`. Numbers stay numbers. Invalid
  typed input stays the typed string (any string other than `"N"`); it is not moved to a separate
  map. Grades and reports do not change (`calcResults` already reads `"N"`).
- **C10:** new exams and groups get opaque IDs (`toets-<id>`, `groep-<id>`). Existing IDs are
  **not** rewritten: they were only ever generated at creation, so they are already stable; a
  rewrite would touch every score file for no functional gain. This fixes B26 (collisions) and a
  re-created exam with an old title picking up the old exam's scores. The CSV group import, which
  relied on recomputing the ID, now matches existing groups by name within the year.

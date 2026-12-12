# Step 54: normalise inventory (X-12, decision 103)

Sub-task 54.1, **for the user's approval** (STOP gate 1). Scope decisions 196-206 (user,
2026-12-12, MC) are in `PLAN-2.md` section 1 and `docs/STATE.md`. Line numbers are at `8360d35`.

## Shape of the run (0.47)

- **When:** automatically at start on an encrypted v4 folder, like the datafixes: nothing to do
  when `config.json` already has `genormaliseerd: true`, or the folder is not synced yet, or this
  app may not write (decision 202).
- **Order:** claim `migratie.json` (another PC's fresh claim blocks) -> backup zip outside the
  folder -> `minAppVersion` 0.47.0 in `school.json` (older apps go read-only first) -> every file
  rewritten in the current shape (only files that change; each through `Storage`, CAS) ->
  `genormaliseerd: true` in `config.json` **last** (`schema_version` stays 4, decision 209) -> report saved next to the other reports.
  Resumable: every rule below is idempotent, so a crash halfway is finished by the next start.
- **Dry run:** `maatwerk-cli normalise <folder> --dry-run` (release build: the app's key; review 54a m5) prints the report (counts
  per rule, the before/after lists: renumbered exams, `wi` observaties, renamed tags, student
  names) for the offline copy (STOP gate 3). The command ships in 0.47 (54a) for that check and goes in 54b.
- **Folders older than v4** (plain v3, v2, v1) are **not** normalised by 0.47: they keep today's
  path (v3 -> v4 at start, then normalise at the same start). After 54b a folder without the marker
  or a plain folder gets: "Deze gegevensmap is van een oudere Maatwerk-versie en wordt niet
  ondersteund. Open hem eerst met Maatwerk 0.47 om hem bij te werken." (decision 201).

## What the run writes (rule per tolerance)

| #   | Old shape tolerated today                                                                           | Normalise writes                                                                                                                                                                         | Then removed in 54b                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | Stamklas in lower case (44c, decision 108; datafix `stamklas.rs`)                                   | Upper case (the datafix's rule)                                                                                                                                                          | `migrate/stamklas*`, marker `stamklasUpper`                                                                                                                                                        |
| N2  | Wiskunde test/PO without subcategory (53d, decision 189; `wis_subs.rs`)                             | The datafix's rule (onderbouw; 4-6 from the family's students' groups, else all four)                                                                                                    | `migrate/wis_subs*`, marker; `locks.rs:509-526` "none = all four"; `rights/scores.rs:328-331`; `ui domain/wis-subs.ts:33-40`; validate 1273                                                        |
| N3  | Score stored as a numeric text (53e, decision 192; `score_numbers.rs`)                              | The number (the datafix's rule); `"N"` and other text stay                                                                                                                               | `migrate/score_numbers*`, marker. The **crate** keeps reading the comma (decision 205)                                                                                                             |
| N4  | Wiskunde bovenbouw exams numbered across variants (backlog, decision 185)                           | Per school year, jaarlaag and variant, ordered by `volgnummer` then id: `volgnummer` = jaarlaag × 100 + 1, 2, …; a resit gets its original's (decision 198). Before/after list in report | nothing (new rule)                                                                                                                                                                                 |
| N5  | Exam without `structureMode` (`guessStructureMode`)                                                 | The guessed mode, written (same rule: first question's section -> roman / alpha2 / alpha / seq)                                                                                          | `guessStructureMode`, the `??` in `examStructureMode`, `toets-edit.ts:87-89`, `herkansing.ts:142-154`                                                                                              |
| N6  | Exam without `kind` / `diagnostic`                                                                  | `kind: "toets"`, `diagnostic: false`                                                                                                                                                     | `withExamDefaults` (`types.ts:166-169`) defaults; validate `None => {}` in `check_exam_v3` becomes an error. Crate `model.rs:152` untouched                                                        |
| N7  | Observatie without `toetstypes`                                                                     | `["toets"]`                                                                                                                                                                              | `locks.rs:965-970`, `types.ts:193`, `mock-locks.ts:316`, validate `check_toetstypes` absent-case                                                                                                   |
| N8  | Observatie with a single `subject` (never migrated)                                                 | `subjects: [subject]`, `subject` removed                                                                                                                                                 | `locks.rs:952-962`, `copy_to_sectie.rs:140-158`, `share.rs:146-168`, `catalog.ts`, `opdrachten.ts:95`, `filter.ts:35`, `observatie-edit.ts:98`, `kopieer-naar.ts:314`, `mock-share.ts`, type field |
| N9  | Observatie vak `wi` (before step 30)                                                                | **Proposal:** replaced by the wiskunde codes its jaarlagen cover: 1-3 -> `wisob`; 4-6 -> `wisa`..`wisd`; both or none -> all five. Listed in the report (decision 204)                   | `item-card.ts:10`                                                                                                                                                                                  |
| N10 | Observatie without jaarlagen or schoolsoorten ("all")                                               | The full lists (jaarlagen 1-6, every schoolsoort of `school.json`)                                                                                                                       | `obs-locks.ts:90-96` (`withUsedValues` empty case)                                                                                                                                                 |
| N11 | Numeric student ids (v2) in groups, scores, locks; numeric question ids                             | Strings                                                                                                                                                                                  | `domain/v2.ts` `studentId()` number case, `locks.rs:198-205`, `rights/scores.rs:157-164`, validate 697/1188/1292                                                                                   |
| N12 | Student with only the legacy `name`                                                                 | **Proposal:** `achternaam` = `name`, `voornaam` empty, `name` removed; listed in the report so the admin can fix them (no guessing at a split)                                           | the `name` fallback in `ids.ts:26-31`                                                                                                                                                              |
| N13 | Opdracht with the v1 field `typFile`                                                                | Field removed                                                                                                                                                                            | `opdrachten.ts:54`                                                                                                                                                                                 |
| N14 | PO grading that names no projectgroep (before step 23)                                              | The projectgroep the student is in now; a student in none keeps the record and is listed                                                                                                 | `po-grading.ts:232-234` second branch, `po-scores.ts:159`                                                                                                                                          |
| N15 | RTTI-uitleg template without grenswaarden                                                           | The defaults (40 % / 70 %, decision 172)                                                                                                                                                 | the "older template" branch of `normalTabData` (the shape clean-up stays)                                                                                                                          |
| N16 | Berichten tag of a colleague stored as "J. de Vries (VRI)"                                          | Label = the colleague's full name (`colleagueLabel`, decision 165). `shownTag` stays: it follows later renames, not old data (decision 200)                                              | the comment about old labels only                                                                                                                                                                  |
| N17 | Read state `berichtenGelezen` in `gebruikers/<id>.json`                                             | **New file** `berichten-gelezen/<id>.json` `{ <thread-id>: <time> }`, encrypted; the field removed from the user file (decision 199)                                                     | `READ_FIELD` in the user file; reads/writes go to the new file only                                                                                                                                |
| N18 | Folders `fotos/`, `users/` (v2 names); `opdrachten/images` (v1)                                     | Nothing (none can exist after v3 -> v4); the refusal covers them                                                                                                                         | `has_v2_dirs`, `V2_IMAGES`, `V2_PRESENCE`, watcher `"fotos"`, validate `v2_leftover`, storage :92                                                                                                  |
| N19 | Exam `parent_id` / group ids still in v1 slug form                                                  | Nothing: kept as they are (they work as opaque ids); `rename-ids` goes (decision 197)                                                                                                    | `migrate/legacy_ids*`, `maatwerk-cli rename-ids`, `cli/src/rename.rs`                                                                                                                              |
| N20 | A resit with observaties its original lacks (Electron era; v3 kept "original's + own")              | Those observaties are added to the original too, so every attempt has exactly the original's; listed in the report. The current data has none (user) (decision 207)                      | the "keeps its own" case: `resitObsIds` (`exam-info.ts:124`), `locks.rs:795-805` `had`, `exam-overview/data.ts:99` comment                                                                         |
| N21 | `school.json` `watermerk` naming a PNG (D29; the upload takes SVG only, the rapport reads SVG only) | Field cleared (the default SVG name applies); the report says "upload een SVG-watermerk" (decision 208)                                                                                  | the PNG fallback in `shell/watermerk.ts`                                                                                                                                                           |

**Kept on purpose** (decisions 205, 206): the crate's score reading (numeric text with a comma, `null`
= N) and its `kind` default (no crate change in this step); an unknown wiskunde group variant
fits every exam (decision 174); a file without `_meta` is rev 0; old `lib.typ`/`main.typ` in
opdracht folders (template versioning, not data format); `Role::Docent(None)`
(session, not data); `settings-menu.ts` deep-link aliases (UI state).

## Removed in 54b without a normalise rule

- `maatwerk-core::migrate` whole, the 0.47 normalise run included: `v3.rs`, `v4.rs`,
  `planner`, `backup`, `report`, the datafixes. `walk_all` (used by `snapshots.rs:174`, `validate.rs:96`) and `CURRENT_VERSION`
  move to `storage`; `folder_version` to `storage`.
- Tauri: `auto_migrate`, the datafix calls (`state.rs:207-248`), `migrate_data_folder` command,
  `ErrorCode::NeedsMigration`/`MigrationBlocked` -> one `UnsupportedFolder` code; bindings.
- UI: `screens/migration.ts` (+ test, CSS), the `needs_migration` branch in `app.ts`, the v1 text
  in `startup-error.ts`, `migrateDataFolder` in api/mock; the startup error shows the new message.
- CLI: `migrate`, `rename-ids`; `decrypt` stays; `encrypt` gets its own small "seal a plain
  v5-shaped folder" path (decision 196), no migration logic.
- **Plain codec** (decision 203): removed from `Storage`, `Codec::for_folder`, `snapshots`
  (Deflated/stamp cases), validate. It lives on only inside `decrypt` (writing) and `encrypt`
  (reading). A new folder is seeded encrypted straight away (`storage/mod.rs:815-823` redesigned).
- **Fixtures** (decision 203): `tests/fixtures/migrate/v2` and `v3` go. `tools/fixtures`
  (school, tiny), the numbers golden folder, `tests/support/scenario.mjs` and the ~15 Rust test
  files that build plain folders switch to encrypted folders under the public test key: the
  generator writes plain JSON, then `maatwerk-cli encrypt` seals it (CI too: `migrate --apply`
  becomes `encrypt`). The UI mock keeps seeding from the plain generator JSON (it is in-memory,
  never a data folder). The tests that only check migration or plain folders go
  (`storage/tests.rs:913-946`, `encrypted_tests.rs:353`, `stats.rs` parity, `validate/tests.rs:963`,
  e2e `quirks.spec.ts:269-308` C1, `state.rs:620-660`).
- Docs: `data-files-v3.md` becomes the v5 reference (or a new `data-files.md` section); stale
  "v2"/`users/`/`fotos` comments (`validate.rs:3,59`, `bindings.ts:74`, `cross_process.rs`,
  `mock-api.ts:5`, Typst `fotos` docs).

Also in this step (user, 2026-12-12): the read-only banner renders cut off (bottom half missing):
failing test first, fixed in 54a so it ships in 0.47.

## Approved (user, 2026-12-12)

The inventory is approved, with the proposals for N9 (`wi` mapping), N12 (`name` ->
`achternaam`), N17 (`berichten-gelezen/<id>.json`) and the marker (decision 209: `genormaliseerd: true` in `config.json`, `schema_version`
stays 4, `minAppVersion` 0.47.0, so a 0.46.x copy opens the folder read-only). N20 and N21 were added after the user's questions (decisions 207, 208).

# Shared `data/` folder, the current format

The format Maatwerk reads and writes: format v3 (step 18; PLAN-2 decisions 5, 11, 13, 14;
ADR-0010 item 7), encrypted (ADR-0012), normalised (0.47, last section) and, from 1.3, with vakcodes
(`schema_version` 5, "Vakken (1.3)"; that section wins over the wiskunde subcategories below).
Only the differences from v2 ([data-files-v2.md](../archive/phase-2/reference/data-files-v2.md)) are listed.

**From step 54b (1.0) only a normalised folder opens.** Every other folder is refused with
"Deze gegevensmap is van een oudere Maatwerk-versie en wordt niet ondersteund. Open hem eerst met
Maatwerk 0.47 om hem bij te werken." (decision 201); that migration code is gone. 1.3 migrates a
normalised folder of 1.0-1.2 itself ("The migration to 1.3"). Notes below on
what "the migration" did are history: they explain why the shapes are as they are.

## Layout

```
data/
├── config.json                 { schema_version: 3, ... }
├── school.json                 + minAppVersion "0.9.0" (or higher)
├── afbeeldingen/               was fotos/: photos, school logo, watermark
├── aanwezigheid/<userId>.json  was users/: presence
├── rubrics/<id>.json           from 0.12 (see "Rubrics" below)
└── ...                         everything else as in v2
```

- **`afbeeldingen/`** (X-07b): the paths in `school.json` (`logo`, `watermerk`) and in
  `gebruikers/<id>.json` (`foto`) say `afbeeldingen/<name>`. The rapport mounts it as
  `/data/afbeeldingen`. The migration moves every file below `fotos/` (any case, quirk T32)
  with its relative path; a different file already at the new place is left alone with a
  warning.
- **`aanwezigheid/`** (X-07c, D20): the presence files. The migration does not move the v2 files
  (with every app closed they are stale) but removes them. Every app removes the files whose
  `heartbeatAt` is more than 30 days old, or missing, when it starts. Since step 53b
  (decision 180) it also removes every file there that is not a readable `<userId>.json` whose
  `userId` is that name (OneDrive copies such as `jan (2).json` or `jan-PC.json`, broken or
  unknown files), and Gegevenscontrole deletes any problem file it finds there instead of
  reporting it (in a read-only folder it only leaves it out of the report).
  Timing since step 53b (decisions 163, 175; the format is unchanged): written at login, every
  60 s, at once when the score modal opens or closes, `online: false` at logout and quit; the
  cursor and `lastEditAt` go out with the next heartbeat. Offline after 150 s without a
  heartbeat, aanwezig with a score entered in the last 150 s (also a score file of theirs that
  arrives through sync, `_meta.updatedBy`), statuses evaluated once a minute.
- `fotos/` and `users/` (the v2 names) cannot exist in a normalised folder; from 1.0 they are not
  treated specially (a plain folder with them is refused as an older one).

## `config.json`, `school.json`

`schema_version` was **3** for plain v3 folders; an encrypted folder has **4** (ADR-0012), and 1.0-1.2
open only 4 with the 0.47 marker (last section). 1.3 writes **5**, migrates 4 first, and refuses
anything else. Apps up to 0.8 refuse the folder at start
(`unsupported_schema`, "een nieuwere versie van Maatwerk"). The migration raised `school.json` `minAppVersion` to `0.9.0`
when it is absent or lower (decision 5), so later additive changes can use the read-only guard.

`config.json` `stamklasUpper: true` (step 44c, decision 108, additive): the one-time fix that
stored every `stamklas` upper case has run (at start on an encrypted folder; backup zip first,
`minAppVersion` raised to that app's version). The import and Leerling bewerken write upper case
from then on. The fix is gone from the app, which no longer reads the field.

## Exams

| Field             | Type              | Default   | Meaning                                                                                                                                                  |
| ----------------- | ----------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`            | `"toets" \| "po"` | `"toets"` | A test or a practical assignment (decision 14; the PO modal is F-20)                                                                                     |
| `diagnostic`      | `bool`            | `false`   | Counts for neither rapport nor SE: weging 0, never `type: "pta"` (decision 6)                                                                            |
| `obs_from_parent` | `bool`            | absent    | An inhaal/herkansing (`parent_id`) whose `obs_ids` are the original's, locked (decision 13, F-12)                                                        |
| `opdrachtenVraag` | `VraagCard[]`     | absent    | F-14: `{ id, vraag, onder, opdrachten: [opdrachtId] }`: a student whose score on question `vraag` is below `onder` points, or `"N"`, gets the opdrachten |

- The migration wrote `kind` and `diagnostic` into every exam that lacked them; the app writes
  them on every save (`Store.upsertExam`). From 1.0 Gegevenscontrole reports a missing one as an
  error (the "Default" column is what a new exam gets).
- A resit got `obs_ids` = the original's, then any of its own that the original did not have, and
  `obs_from_parent: true`; the 0.47 normalise run gave the original those too (decision 207), so a
  resit has exactly the original's. The migration lists every resit's
  observaties before and after (`notes`; the start screen and `migrate --dry-run` show them before
  anything changes). The app copies the original's observaties when it creates a resit; locking
  them in the edit screen is step 20.
- `opdrachtenVraag` is defined now (data part of F-14); Opdrachten genereren sets it since step
  30 ("+ Vraag onder … punten toevoegen"; key removed when empty, like `opdrachtenCijfer`). A
  score kept as typed that is not a number never matches.
  Matching (user 2026-11-07): `onder: 2` matches 0, 1 and `"N"` (not attempted); an empty
  score (not entered) never matches. The link is on the exam, not in `opdracht.json` (the
  ROADMAP F-14 text): the question exists only in that exam, it sits next to `opdrachten` and
  `opdrachtenCijfer`, and linking never rewrites a colleague's shared opdracht file.
- A changed entity file gets `_meta.rev` + 1, `updatedBy: null`, `updatedAt` = migration time.

## Rubrics and observatie toetstypes (0.12, step 21)

An additive change within v3 (PLAN-2 decisions 16, 20, 21, 23); `schema_version` stays 3.

```
data/
├── rubrics/<id>.json           new: one rubric, shared per vak like observaties
└── observaties/<id>.json       + toetstypes
```

**`rubrics/<id>.json`** (CAS + `_meta` like every entity; new ids are opaque, as observaties):

```
{ id, naam, beschrijving?, subject, schoolsoort: [..], jaarlagen: ["4", ..], obs_ids: [obsId],
  categories: [{ id, naam, max, soort: "normaal" | "bonus" | "diagnostisch", obs_ids: [obsId],
                 niveaus: [{ min, max, titel?, uitleg }] }],
  _meta }
```

- Rules (`maatwerk_grades::rubric`, one implementation for the UI, the core and the CLI): a
  category has 2-5 niveaus; `max` and the bounds are whole points (`max` from 1 to 100, user 2026-11-10); a niveau
  lies within `0..max`; niveaus may overlap but no two share a `min` or a `max`; together they
  cover every score from 0 to `max`. `naam` (rubric, category) and `uitleg` are required, `titel`
  is not. A rubric needs a vak, a schoolsoort, a jaarlaag and at least one `normaal` category.
- PO grade (decision 16): 10 × points ÷ max, between 1,0 and 10,0, where points = normal + bonus
  category scores and max = the sum of the normal maxima; diagnostic categories count in
  neither. Whole points only, no N-term.
- **In use** = an exam in any school year names it (`rubric_id`, written from step 22). Then the
  categories (their ids), every `max` and every `soort` are locked, and the file cannot be
  deleted (decision 20); names, niveaus and observaties stay editable.
- `obs_ids` (rubric and category) name observaties of toetstype `po`.

**Observatie `toetstypes`**: `["toets"]`, `["po"]` or both, never empty. Absent means
`["toets"]`; the v2 -> v3 migration writes it, and the observatie form always does. Test screens
list `toets` observaties, PO screens (rubric editor, PO grading) `po`; opdracht bewerken lists all.

**Guards in the core** (`maatwerk_core::rubrics`, inside `Storage::write_json` and `delete`): a
rubric write is refused (`invalid_argument`, Dutch message) when it breaks the rules, when its `id`
is not its file name, or when it is in use and changes what is locked; deleting a rubric in use is
refused. The first rubric, or the first observatie with `po` in `toetstypes`, raises `school.json`
`minAppVersion` to **0.12.0** first, so an older app becomes read-only before it can list PO
observaties in a test or overwrite what it does not know. Without a `school.json` (not synced
yet) nothing is raised.

## PO exams (0.13, step 22)

Additive within v3 (PLAN-2 decisions 16-18, 22). A PO is an exam file with `kind: "po"`:

```
{ id, title, kind: "po", rubric_id, projectgroepen: [{ id, naam?, student_ids: [..] }],
  subject, jaarlaag, schoolsoort, periode, weging, weging_se, type, diagnostic,
  questions: [], obs_ids, parent_id?, attempt?, description?, _meta }
```

- No questions and no N-term (`n_term` is not written; a stray one is ignored). PTA and D work
  as for a test. A herkansing (`parent_id`, `description: "HERKANSING"`) keeps the original's
  `rubric_id` and starts with a copy of its projectgroepen (new ids, editable); there is no
  inhaal for a PO.
- `rubric_id` names a rubric of the same vak with a shared schoolsoort and the PO's jaarlaag
  (the UI offers only those; it is not re-checked later). PO bewerken changes it only while no
  student has a score for the PO (or a herkansing of it).
- `projectgroepen`: a student is in at most one; students of different classes may be together
  (the UI offers the students of the classes with the PO's vak, a shared schoolsoort and its
  jaarlaag); a student alone is a group of one; `naam` is optional ("Projectgroep n" is shown).
  Unplaced students get no grade. Empty groups are dropped on save. A student who leaves every
  projectgroep loses everything their score file holds for the PO (`scores`, `overrides`,
  `observations`, `po` under its id), after a confirm (user 2026-11-10, review 22 M2).
- Wiskunde (until 1.2; from 1.3 `vakken`): `subcategory` as for a test (`onderbouw` up to jaarlaag 3; `wisa`..`wisd` required
  from jaarlaag 4; user 2026-11-10).
- Scores (graded from step 23): `scores[examId][categoryId]`, whole points `0..max`. The grade is
  `maatwerk_grades` `calc_results` with the rubric **attached by the caller** (`exam.rubric`; an
  exam file never holds it): decision 16, rounded to one decimal; no RTTI. A PO without its
  rubric has no grade. The PO's grade counts in the year and SE averages like a test's.
- Guard: the first exam with `kind: "po"` raises `school.json` `minAppVersion` to **0.13.0**
  (`maatwerk_core::rubrics`), as for rubrics.

## PO grading (0.14, step 23)

Additive within v3 (PLAN-2 decisions 17, 19, 24; grade rules decision 28). A student's score file
(`<year>/scores/<vak>/<id>.json`) gets, per graded PO:

```
scores: { <examId>: { <categoryId>: 0..max } }        as in step 22
observations: { <examId>: [obsId] }                    general observaties, as for tests
po: { <examId>: { projectgroep, categoryObs: { <categoryId>: [obsId] },
                  categoryComments: { <categoryId>: "..." }, comment,
                  groupLines: [{ label, value }], ownLines: [{ label, value }] } }
```

- The category scores, `observations`, `categoryObs`, `categoryComments`, `comment` and
  `groupLines` are the projectgroep's: grading writes the same values into every member's file
  (CAS per file; decision 19). `projectgroep` names the group they were copied from. `ownLines`
  are the student's own and are kept when the student moves to another projectgroep; everything
  else is replaced by the new group's (after a warning).
- A line is grade points: at most one decimal, from −9,0 to +9,0, not 0; any other value counts
  nothing (`validate-data` warns). Grade = rubric grade + group lines + own lines, held between
  1,0 and 10,0 once, at the end (`maatwerk_grades` `exam_results`; decision 28). Lines alone give
  no grade.
- Guard: the first score file with a non-empty `po` raises `school.json` `minAppVersion` to
  **0.14.0** (`maatwerk_core::rubrics`): an older app would show PO grades without the lines.

## School AI switch (0.23, step 32c)

Additive within v3 (PLAN-2 decision 73 and the answers under decision 75). `instellingen.json`
gets, next to `snapshots` and `editor`:

```
ai: { enabled: false }
```

- Set by the admin on Beheer › Instellingen ("Docenten mogen de AI-assistent gebruiken"). Missing,
  or any value but the boolean `false`, means on (`maatwerk_core::ai::school::school_allows`).
- Off: no AI rail in the editor, no AI option in Opdracht toevoegen, no "Laat AI dit oplossen";
  `ai_send` refuses a run. The teacher's own settings stay in local app data and are not touched.
- No guard: no app before 0.23 has an AI assistant, so an older app has nothing to switch off,
  and every older app writes the whole settings object back (the field survives). Raising
  `minAppVersion` would only lock older apps out.
- `validate-data` does not check `instellingen.json` fields (as before: unusable values count
  as the default).

## Roles and the score lock (0.26, step 35)

Additive within v3 (PLAN-2 decisions 78-80; ADR-0006 "Roles and rights").

```
school.json   secties: { <vak>: { voorzitter: <userId>, secretaris: <userId> } }
```

- `secretaris` (new): the sectiesecretaris, set by the admin on Gebruikers. Same rights as the
  voorzitter; an active teacher of the vak and not the voorzitter (the dropdown offers only those;
  `validate-data` warns otherwise). Absent or `null`: none.
- The score lock is not stored: a teacher changes the score file of a student only when the
  student is in one of the teacher's groups of that vak (`docenten`), unless logged in as the
  voorzitter or secretaris of the vak (`maatwerk_core::rights`). Wiskunde (step 53, user
  2026-12-09): for an exam with a bovenbouw `subcategory` (`wisa`-`wisd`) only the teacher's
  groups of that subcategory count (the group's `subcategory`, else read from its name, e.g.
  `4wisB2`); an exam without one counts every wiskunde group, and a group whose subcategory is
  unknown (a CSV-imported `4awi`) fits every exam (lenient, user 2026-12-09). An exam file that
  cannot be read refuses the write. No data change. From 1.3 this holds for every sectie: a group
  with a `vak` counts only for the exams that name that vak.
- Guard: every login raises `school.json` `minAppVersion` to **0.26.0**: an older app would ignore
  the lock, so it opens read-only.

## Gastaccount (0.27, step 36)

Additive within v3 (PLAN-2 decisions 81-82).

```
school.json   secties: { <vak>: { ..., gast: true } }
```

- `gast: true`: the admin ticked "Gastaccount" for the sectie on Gebruikers. The vak's login list
  shows a Gast that logs in without a PIN, reads everything of the vak and writes nothing: the
  core refuses every data-folder write of that session (`read_only`), presence excepted
  (`aanwezigheid/gast-<vak>.json`, "Gast (<vak>)"), and no copy goes into `rapporten/` (preview
  only, user 2026-11-21). Absent or any other value: no Gast.
- "Kopieer naar…": the gast's one write, as the target teacher after their PIN; the copy's
  `vakken` is the target vak, `observaties` is emptied.
- No guard: an older app (0.26) ignores the field and shows no Gast.

## Cijfergemiddelden (0.29, step 38)

Additive within v3 (PLAN-2 decisions 91-93). `instellingen.json` gets, next to `snapshots`,
`editor` and `ai`:

```
gemiddelden: {
  r:  { methode: "afronden" | "afkappen", decimalen: 0 | 1 | 2 },
  se: { methode: "afronden" | "afkappen", decimalen: 0 | 1 | 2 }
}
```

- How a student's year average (r) and SE average are shown, school-wide
  (`maatwerk_core::numbers::format`, rule `maatwerk_grades::shown_average`). Missing, or an
  unusable value, is afronden 1 for that average only (a missing `methode` is afronden, a
  missing `decimalen` is 1). Exam numbers are not affected.
- Only the admin changes the field: the core refuses a write by anyone else that changes it
  (`rights::check_json_write`, code `forbidden`); writes that keep it pass for everyone.
- No guard: an older app shows afronden 1 and writes the whole settings object back (the field
  survives).
- `validate-data` does not check it (unusable values count as the default).

## "Alleen puntentotaal" exams (0.40, step 47)

Additive within v3 (PLAN-2 decision 99, F-37). A regular test (not a PO) with
`structureMode: "total"` has exactly three questions, in this order:

```
questions: [ { id: "P", max_points, rtti: "", kind: "normal" },
             { id: "B", max_points, rtti: "", kind: "bonus" },
             { id: "D", max_points, rtti: "", kind: "diag" } ]
```

- No sections, numbers or RTTI. The grade is the grades crate's grade of these three questions,
  unchanged: an empty `rtti` counts in no category (decision 18), bonus and diag as for any test.
  Every RTTI and per-question analysis skips the test.
- The mode is chosen or dropped only while the test has no data (`maatwerk_core::locks`). A
  herkansing picks its own mode (not a family field).
- Guard: a malformed total exam is refused (`maatwerk_core::total_exam`); the first one raises
  `school.json` `minAppVersion` to **0.40.0**: an older app would show three bare questions with
  RTTI gaps and could save them as an ordinary test.

## Berichten (0.41, step 48)

Additive within v3 (PLAN-2 decisions 100-102, 121, 124, 125; F-38). One file per message, so
two machines never write the same file:

```
berichten/<thread-id>/<message-id>.json
  { id, author, createdAt, text, tags: [ { kind, id, label, maxPoints?, rtti? } ],
    quoteOf?, editedAt?, deleted? }
berichten-gelezen/<id>.json   { gelezen: { <thread-id>: <time> } }   (0.47; was gebruikers/<id>.json berichtenGelezen)
```

- **Thread id:** `toets_<year>_<exam id>` (one per attempt: the original and every resit have
  their own, so a `vraag` tag always names a question of its own attempt; user, 2026-12-05, review
  48 M1), `opdracht_<opdracht id>` or `rubric_<rubric id>` (0.44, step 51). The audience of an
  attempt's thread is its family's. A thread whose exam, opdracht or rubric is gone stays on disk
  and is not shown.
- **Message id:** UTC time and 8 random hex digits, `20261205T104200123Z-1a2b3c4d`; the file name
  is the id. `createdAt`, `editedAt` are UTC ISO times with milliseconds.
- **Text:** plain, Shift+Enter lines kept, at most 10.000 characters; one U+FFFC per tag, in the
  order of `tags`. `kind`: `collega` (gebruiker id), `vraag`, `observatie`, `categorie` (PO),
  `leerling`. `label` is what the chip showed when written (a removed target keeps it, struck
  through). A `collega` tag is shown with the colleague's current full name (message, composer,
  menu preview; decision 165, step 53b); new tags save the full name, older ones "J. de Vries
  (VRI)" stay as they are (rendering only, no migration). A `vraag` tag also stores the question's `maxPoints` and `rtti` (decision 124:
  "gewijzigd" when the question with that id no longer matches). An opdracht thread takes only
  `collega` and `observatie`; a rubric thread only `collega` and `categorie` (the rubric's
  categorieën).
- **Edit:** new `text`/`tags`, `editedAt`; no history. **Delete:** `text` "", `tags` [],
  `deleted: true`; the file stays (quotes show "Bericht verwijderd").
- **Read state** (own file since 0.47, decision 199: the normalise run moved `berichtenGelezen` out of
  `gebruikers/<id>.json`; a read mark no longer touches the user file; the generic file commands
  refuse `berichten-gelezen/` as they refuse `berichten/`): the time the user last opened the thread (the later of the clock and the
  newest message); marking a thread read gives the user file a new `_meta.rev` (step 53, review
  48 m2). Unread = messages by others after it, deleted ones left out, plus messages up to 10
  minutes before it that this PC has not shown the user yet (a writer's slow clock; the shown
  ids are kept per user in `berichten-gezien.json` in the app's local data, never the shared
  folder; step 53, review 48 m3, quirk B35). Before 0.47 every colleague's read state came along with the user files (review 48 n7); the
  own file ends that.
- **Rights** (`maatwerk_core::berichten`, decision 100): an exam thread is read and written by the
  teachers of a linked group (one of the `groepen` of an exam of the family; an exam without them:
  its vak, jaarlaag and a shared schoolsoort),
  the voorzitter and secretaris of the vak and the admin; an opdracht thread by the active
  teachers of its vak and the admin; a rubric thread by the active teachers of the rubric's
  `subject` and the admin (user, 2026-12-07); in all by a colleague tagged in a message that is
  not deleted. Only the author edits or deletes. A Gast never reads or writes. The generic file commands (reads and
  writes) refuse `berichten/`; only the `berichten_*` commands touch it.
- **Watcher, snapshots, Gegevenscontrole:** message files are watched (the UI change type
  `bericht`, id = thread) and in every snapshot, so a deleted message's text stays in the
  snapshots until they expire; "Herstellen uit snapshot" never restores a message (step 53,
  review 48 m5). `validate-data`: the file name is the `id`; a
  file that is no message (error), an author or quoted message that does not exist, tag marks
  that do not match the tags (warnings); a thread whose exam, opdracht or rubric is gone (one
  warning on `berichten/<thread>`).
- Guard: the first message raises `school.json` `minAppVersion` to **0.41.0**: an older app would
  show no threads and no unread counts. The first message in a rubric thread raises it to
  **0.44.0** (step 51): a 0.41-0.43 app skips the `rubric_*` folder in its message menu and calls
  it a stray in Gegevenscontrole.

## Opdracht versions (0.45, step 52)

Two additive fields on `opdrachten/<id>/opdracht.json` (decisions 132, 146-156; design
`docs/archive/phase-2/design/step-52-versies.md`):

| Field         | Type     | Default | Meaning                                                                   |
| ------------- | -------- | ------- | ------------------------------------------------------------------------- |
| `versie`      | `string` | absent  | one upper-case letter `A`-`Z`; a lone opdracht may have one without group |
| `versieGroep` | `string` | absent  | the id of the opdracht that started the group; every version carries it   |

- A version in a group has a `versie`; letters are unique within a group, versions in other vakken
  included. Letters never move: deleting a version leaves the others as they are, and "Versie
  toevoegen" gives the letter after the highest in the group (a deleted highest letter can come
  back). A lone opdracht keeps a letter it already has; one without becomes `A`.
- "Versie toevoegen" (core `versies::add_version`) copies the whole folder and `opdracht.json`
  (name as it is, observaties, metadata) to a new id; a lone source first joins a new group
  named after its own id. A plain "Kopiëren" makes a lone opdracht without both fields.
- "Kopieer naar…" (gast, core `copy_to_sectie::copy_opdracht_to_sectie`) and "Kopiëren naar mijn
  vak" copy a list of versions: one becomes a lone opdracht that keeps its letter (no
  `versieGroep`); two or more must be versions of one group and become a new group with the same
  letters, named after the first copy (lowest letter). The gast copy writes all or nothing.
- Exams keep linking one specific version by opdracht id; Berichten has one thread per version.
- Guard: the write of an `opdracht.json` with a bad value or a taken letter is refused; the
  first one with a `versie` raises `school.json` `minAppVersion` to **0.45.0**: the 0.44 edit
  modal rebuilds `opdracht.json` from its form and would drop both fields, splitting the group.
- `validate-data`: a bad `versie`/`versieGroep` and a letter taken twice in a group are errors.

## Several admins (1.2, M2.1)

Additive within v3 (`docs/archive/M2/PLAN.md` decisions 29-33, 36; no `minAppVersion` raise, user 2026-12-20).

```
gebruikers/<id>.json   { ..., isAdmin: true, pinHash: <phc>, pinTemporary: <phc> }
```

- Any number of admins, each a user file of its own with `isAdmin: true` (the seeded `admin` has
  no special status). A new admin (Beheer › Gebruikers, "Beheerder toevoegen") gets the id
  `gebr-<ms>`, every vak, and a temporary PIN; `isAdmin` never changes on an existing file, and
  an admin file is not deleted (deactivate with `actief: false`).
- `pinTemporary` (new): the PIN in `pinHash` is a temporary one an admin typed (a new admin, or
  "Pincode resetten" of another admin). It holds the same hash as `pinHash` and counts only while
  it does: any later PIN write, also by an app that does not know the field, changes `pinHash`,
  so a stale mark is ignored. The login with it only allows choosing a new PIN, which removes the
  field and gives the admin fresh recovery codes. Like `pinHash` it never reaches the UI (the
  record carries `hasTemporaryPin`).
- Guard (`maatwerk_core::auth::admins`): a write that leaves no other active admin with a PIN of
  their own (not temporary) is refused, under this PC's commit lock. Two PCs can still leave
  none; `maatwerk-cli admin reset-pin <data> --user <id>` makes that admin active again without a
  PIN.
- No `minAppVersion` raise: a 1.1 app logs a temporary-PIN admin in without the forced change.
  Only the admin who typed that PIN knows it.

## Vakken (1.3)

M3 decisions 32-39, 43, 47, 53, 57-59, 61, 69, 77, 83. The migration below writes these fields; a
new folder starts with them (the secties `nat`, `bio`, `schk` and `wi` on havo, vwo and gymnasium).

```
school.json   vakken:  { <vak>: { naam, codes: { havoVwo, vmbo }, jaarlagen, schoolsoorten,
                                  letter, csv } }
              secties: { <sectie>: { ..., naam, emoji, vakken: [<vak>],
                                     combinaties: { schoolsoorten: [[...]], vakken: [[<vak>]] },
                                     combinatiesBevestigd } }
<year>/groups/<id>.json   vak: <vak>
<year>/exams/<id>.json    vakken: [<vak>], groepen: [<group id>]
observaties/<id>.json     subjects: [<vak>]
opdrachten/<id>/opdracht.json   vakken: [<vak>]
templates/rtti/<vak>_<jaar>.json
```

- **Vak key**: the 4-digit havo/vwo vakcode, else the vmbo vakcode, else an own code `x-<slug>`
  (lower-case letters, digits, hyphens) for a vak without a legal code. `codes` holds the code per
  table of Bijlage VI (biologie: `havoVwo` `1018`, `vmbo` `0191`); an own vak has no `codes`. The
  tables ship with the app (`assets/vakcodes/bijlage-vi.json`, `maatwerk_core::vakken::catalogue`).
- **`jaarlagen`** `"1"`-`"6"` and **`schoolsoorten`**: where the school teaches the vak. A
  schoolsoort needs a code in that column (no wiskunde C on havo; the vwo column counts for Vwo
  and Gymnasium), and no jaarlaag goes past the last one of its schoolsoorten (vmbo 4, havo 5,
  vwo and gymnasium 6).
- **`letter`** (A-Z, optional): the vak letter in the exam badge. Two vakken of a sectie that
  share a jaarlaag have different letters; both without one only when they share no schoolsoort.
- **`csv`** (optional): other names the CSV import accepts.
- **Sectie**: the login unit. Its key stays `wi`, `nat`, `bio`, `schk`; a new one is a slug (`kt`)
  and safe as a folder name (`<year>/scores/<sectie>/`). `vakken` is in display order. A vak is in
  at most one sectie; only this list says which, the vak itself does not. The schoolsoorten of a
  sectie are those of its vakken (not stored).
- **`combinaties`**: sets of two or more that always go together, in every jaarlaag. An item is in
  one set at most; the vakken are the sectie's, share a jaarlaag and are not on the fixed list of
  pairs a student can take together (`assets/vakcodes/niet-combineerbaar.json`: wiskunde D with
  A, B and C). `combinatiesBevestigd` `false` or absent: derived by the migration, the bestuur
  still sees the notice.
- **Group** `vak` replaces `subcategory`; absent when it cannot be derived (the group then fits
  every exam of the sectie). **Exam** `vakken` replaces `subcategory` and `subcategories`;
  `groepen` are the groups that take it, absent: every matching group. Only they are in
  Scores invoeren and count in the exam's numbers. `subject` stays the sectie
  key in both.
- **`volgnummer`** stays jaarlaag × 100 + a sequence, counted per category (schoolsoort, jaarlaag,
  vak, with the combinations).
- `validate-data`, only when `school.json` has `vakken`: every rule above on `school.json`, and a
  group or exam with a vak of another sectie or of none (errors). A `groepen` entry without a
  group is reported as missing. A group without `vak` is a warning, an exam without `vakken` an
  error.

### The migration to 1.3

`maatwerk_core::migrate_13` (M3 decisions 36, 41, 58, 59, 62, 63, 65-69, 82), at the first start of
1.3 on a folder with `schema_version` 4, while it opens and before anyone can log in.
`maatwerk-cli migrate --dry-run` prints the plan and writes nothing.

1. The plan is made in memory. An error in it (such as a class that took an exam of another
   category) stops here: nothing is written and the folder stays closed.
2. A claim in `snapshots/migratie-1.3.json`, which settles for 45 s so that OneDrive can bring in a
   competing one. Another PC waits and shows who is busy. The run renews its claim; one of over 30
   minutes is taken over, and the PC that lost it stops.
3. The backup `snapshots/voor-1.3 <date>.zip`: never pruned, can be restored.
4. `minAppVersion` **1.3.0**: a 1.2 app that is still open turns read-only. The old value is kept in
   the state file until step 5, so an error found there gives 1.2 its folder back.
5. The plan is made again and stored in `snapshots/migratie-1.3.json`.
6. Every file still in the 1.2 shape is rewritten from the stored plan: `school.json`, groups, RTTI
   files (new names), exams, observaties, opdrachten. Scores and students do not change.
7. A check reads every file back, then `schema_version` becomes **5**. A 1.2 app refuses the folder
   from then on (`unsupported_schema`). A file that came in after step 5 is not in the plan: it
   stays in the 1.2 shape and is a notice, added to the `notices` of the stored plan.
8. The state file says which PC finished (`finishedBy`). On another PC it can come in before
   `config.json`: that PC waits for `schema_version` 5 and does not run the plan again.

A run that stops halfway loses nothing: the next start goes on from the stored plan. That file
stays, because a file restored from a snapshot of before 1.3 is converted with it, and because the
admin looks up the old and new numbers and the notices from it (Instellingen › Snapshots, M3
decision 87). An RTTI text of
before 1.3 cannot be restored by its new name (`1024_4.json`): the backup has it as `wisa_4.json`.

To put a whole 1.2 folder back, also remove `snapshots/migratie-1.3.json`. With that file there, a
PC other than the one that migrated keeps waiting for `schema_version` 5.

| 1.2                                                     | 1.3                                              |
| ------------------------------------------------------- | ------------------------------------------------ |
| group `subcategory` (else read from the name)           | `vak`; absent when it cannot be told             |
| exam `subcategory`, `subcategories`                     | `vakken`, `groepen`                              |
| observatie `subjects`, opdracht `vakken`: `nat`, `wisa` | the vakcodes: `1023`, `1024`                     |
| wiskunde onderbouw (`wisob`)                            | the own vak `x-wisob`                            |
| wiskunde in vmbo 4                                      | `0153`                                           |
| `templates/rtti/<vak>_<jaar>.json`                      | the same per vakcode                             |
| `volgnummer` per jaarlaag                               | per category, by periode and then the old number |

## `validate-data`

Review 1.0 adds (warnings): an `n_term` that is not a number or outside 0-3, a question without a
numeric `max_points` or with a negative one, unusable `gemiddelden` or `snapshots` values in
`instellingen.json`, and file names that are not valid Unicode.

Step 35 adds: `secties.<vak>.secretaris` naming no user (missing), the voorzitter (warning), or no
active teacher of the vak (warning).

Step 23 adds: `po` under an exam id that does not exist (missing), a `po` entry that is not an
object, `groupLines`/`ownLines` that are not lists, and lines that do not count (warnings).

Step 22 adds: a PO without `rubric_id` or with questions (warnings), `projectgroepen` shape
(errors), a student in two projectgroepen (error), a member who is not a student of the year
(missing), and `projectgroepen` on a test (warning).

Step 21 adds: rubric files (the rules above, errors; id = file name), their observaties (missing:
warning; not of toetstype PO: warning), `toetstypes` values (warning) and an exam's `rubric_id`
that names no rubric (warning).

Checks the above: `kind` value, `diagnostic` a bool and not with PTA (error), a diagnostic test
with a `weging` above 0 (warning; `weging_se` may stay, it applies only with PTA), `obs_from_parent` without `parent_id` (warning), `opdrachtenVraag` shape,
question and opdracht references, the shape of a total exam (warning). From 1.0 (step 54b) also as
errors: an exam without `kind` or `diagnostic`, an exam without `vakken` (1.3), an
observatie without `toetstypes`, a numeric question id. As warnings (decisions 222, 223): an
overwritten grade outside 1,0-10,0 (it counts), and a resit of a resit, of itself or in a loop. An
older folder is refused with the 0.47 advice. Nothing is ever removed by `validate-data`.

## Normalised folders (0.47, step 54a)

`config.json` `genormaliseerd: true` (decision 209): the 0.47 normalise run wrote every file in
the current shape (rules N1-N21 of `docs/archive/phase-2/step-54-normalise.md`) and raised
`minAppVersion` to 0.47.0. `schema_version` stays 4. A new folder and `maatwerk-cli encrypt` set
the marker too, and `school.json` `minAppVersion` 0.47.0 (decision 228; `encrypt` raises a lower or
missing one; from 1.3 a new folder starts with 1.3.0 and `schema_version` 5). The per-feature
raises above (0.12-0.45) are below that floor and are skipped since 1.0.
From 1.0 (step 54b) a folder without the marker is refused (`unsupported_folder`), and
the app reads only the normalised shapes: e.g. every observatie has `subjects` and `toetstypes`,
every exam `kind`, `diagnostic` and (a test) `structureMode`, a resit exactly its original's
observaties, a PO grading its `projectgroep`, the read state of Berichten
`berichten-gelezen/<id>.json`.

# Rights: who may read and change what

The one overview of the rights in Maatwerk (step 55a.3, PLAN-2 decisions 216-220; replaces the
"UI rights" of ADR-0006). **Every rule here is checked in Rust** (`maatwerk-core::rights`), in
the command that reads or writes, whatever the UI shows or sends. The UI hides what a role may not
do, but it is not the guard. Default: **deny**. A path or command not listed here is refused.

Enforced since 1.0. The rules match what the UI offered before, except where marked **new**.

## Roles

A session is what the login screen started on this PC. Its role is checked against
`school.json` and the user file again at every guarded read and write, so an admin's change
(sectierol removed, user deactivated) takes effect at once.

| Role            | Who                                                                       | Login     |
| --------------- | ------------------------------------------------------------------------- | --------- |
| (none)          | the login screen, before a PIN or gast login                              | -         |
| `docent:<vak>`  | a teacher, logged in for one of their `vakken`                            | own PIN   |
| `bestuur:<vak>` | the sectievoorzitter or -secretaris of the vak (same rights, decision 80) | own PIN   |
| `beheer`        | the admin                                                                 | admin PIN |
| `gast:<vak>`    | the sectie's gast account, when the admin switched it on                  | no PIN    |

"The vak" below is the session's login vak. A teacher of two vakken logs in for each separately
(**new**, decision 218: score files only of the login vak). A bare `docent` login without a vak
(older apps) reads only what every login reads and writes nothing (**new**). A deactivated user has none either. Which vakken a sectie
owns is in `school.json` `secties.<sectie>.vakken` (1.3): `wi` owns `x-wisob` and `1024`-`1027`, and
an observatie or opdracht belongs to the sectie of each vakcode it names (`SchoolVakken::owns`). The
vak of a login, group, exam and rubric is the sectie key.

How a file belongs to a vak: exams, groups and rubrics by `subject`; observaties by
`subjects[]`, opdrachten by `vakken[]` (both can name several vakken; every file in an opdracht
folder follows its `opdracht.json`); score files by the path, `<year>/scores/<vak>/<id>.json`;
RTTI templates by the file name (`templates/rtti/<vakcode>_<jaar>.json`, from 1.6 also `obit/` and `bloom/`, the sectie of that vakcode);
berichten by their thread's exam, opdracht or rubric.

## Reading

| Data                                                      | (none) | docent / bestuur           | gast      | beheer      |
| --------------------------------------------------------- | ------ | -------------------------- | --------- | ----------- |
| `config.json`, `school.json`, year names                  | yes    | yes                        | yes       | yes         |
| `gebruikers/*` (names, vakken, colour, photo)             | yes ¹  | yes ¹                      | yes ¹     | yes ¹       |
| `afbeeldingen/*` (photos, logo, watermerk)                | yes    | yes                        | yes       | yes         |
| `aanwezigheid/*` (who is online)                          | -      | yes                        | yes       | yes         |
| `<year>/students-<year>.json`                             | -      | yes (every student)        | yes       | yes         |
| `<year>/groups/*`                                         | -      | the vak                    | the vak   | all         |
| `<year>/exams/*`                                          | -      | the vak                    | the vak   | all         |
| `<year>/scores/<vak>/*`                                   | -      | the vak, every student ²   | the vak ² | all         |
| observaties                                               | -      | all ³                      | all ³     | all         |
| rubrics                                                   | -      | the vak                    | the vak   | all         |
| opdrachten (folders, preview, print)                      | -      | all (decision 136)         | the vak   | all         |
| Uitleg and leeradvies (`templates/rtti`, `obit`, `bloom`) | -      | the vak                    | the vak   | all         |
| eindtermen and leerlijn (1.5)                             | -      | the sectie of the vak      | as docent | all         |
| `instellingen.json`                                       | -      | the AI switch only ⁶       | -         | yes         |
| Berichten                                                 | -      | threads they are part of ⁴ | -         | yes ⁴       |
| snapshots, `sleutels.json`                                | -      | -                          | -         | list only ⁵ |
| Gegevenscontrole (every file's state)                     | -      | -                          | -         | yes         |

1. Without the PIN fields (**new**, review M2): `pinHash` and `recoveryCodeHashes` never leave
   the core. A read gives `hasPin: true|false` instead (login screen, Gebruikers).
2. Every student of the vak, not only the own groups: statistics, rapport and profile compare
   with the whole vak (ADR-0006). Other vakken's scores: never.
3. Observaties hold no student data; the Opdrachten tab names the observaties of every vak's
   opdrachten. Where an observatie is used (the Toets/PO lock, the delete guard and the kept
   chips on the Observaties tab) comes from `observatie_usage`: per observatie only the scope of
   each linked test and rubric (jaarlaag, schoolsoorten, sectie, vakken), no titles, ids
   or students; never another vak's exams or rubrics themselves (**new**, decision 217).
4. `berichten::access::may_read`: the teachers linked to the thread's exam (a group of theirs takes
   it: its `groepen`, M3 decision 47), opdracht or rubric,
   who was tagged, the bestuur of the vak, the admin. Never through the generic file commands.
5. Snapshot names and the newest intact copy of a file; restoring is a write (below). Also what the
   migration to 1.3 did, from its state file (`migration_report`: the numbers and notices, M3
   decision 87).
6. `ai_school_allows`: whether the school switched AI off (decision 73), for the user menu. The
   AI commands read the switch themselves.

Eindtermen and leerlijn (M5 decision 50): `eindtermen/<vak>_<soort>.json` and
`leerlijn/<vak>_<soort>_<programma>.json` follow the vak in the name (`Access::reads_eindtermen`;
another spelling of the name is nobody's). Another sectie gets only the names of what an opdracht
links, with `onderwerp_namen`; an opdracht that the login may not open is left out. What the app ships
(`eindtermen_catalogus`) is for every login. `onderwerp_plekken` names the toetsen and opdrachten that use an onderwerp of a list
the login may read; each one by the read rules above, and one it may not open is only counted (M5 decision 141).

A folder read (all exams of a year, all groups, all rubrics, all opdrachten) returns only the
files the session may read; it is never refused as a whole. A single read is refused by the path
alone where that decides (a score file of another vak), else by the content: an exam, group or
rubric, and an `opdracht.json` for a gast, of another vak is `forbidden`, a missing one reads as
nothing, a damaged one gives its error (`corrupt_json`). The `data:changed` events of the file
watcher follow the same rules (a Berichten event: to every login but a gast; the read
state: only one's own; an exam, group or rubric that cannot be read has no vak and reaches only
the admin, a deleted one is judged by its path; so is an `opdracht.json` for a gast;
`Access::may_see_change`). The same holds for
the list of files that do not open (`tampered_files`).

## Changing

| Data                                    | docent                                           | bestuur                                  | beheer    | gast         |
| --------------------------------------- | ------------------------------------------------ | ---------------------------------------- | --------- | ------------ |
| score files                             | the vak, students in own groups ⁷                | the vak, every student                   | all       | -            |
| exams (incl. herkansing family)         | the vak                                          | the vak                                  | all       | -            |
| observaties                             | of the vak, keeping the vak in it ⁸              | as docent                                | all       | -            |
| rubrics                                 | the vak                                          | the vak                                  | all       | -            |
| opdrachten (every file, images, AI)     | of the vak, keeping the vak in it (decision 136) | as docent                                | all       | -            |
| groups                                  | -                                                | of the vak: students and teachers only ⁹ | all       | -            |
| Uitleg and leeradvies per taxonomie     | -                                                | the vak (decision 96)                    | all       | -            |
| own user file                           | preferences and photo ¹⁰                         | as docent                                | all       | -            |
| other user files, new users             | -                                                | -                                        | yes ¹⁰    | -            |
| own photo `afbeeldingen/<own id>.*`     | yes                                              | yes                                      | yes       | -            |
| other photos, school logo and watermerk | -                                                | -                                        | yes       | -            |
| students (`students-<year>.json`)       | -                                                | -                                        | yes       | -            |
| `school.json` (incl. secties, gast)     | -                                                | settings of the own sectie ¹¹            | yes ¹¹    | -            |
| eindtermen and leerlijn (1.5)           | -                                                | of the vakken of the sectie ¹³           | yes ¹³    | -            |
| `instellingen.json`                     | -                                                | -                                        | yes       | -            |
| restore from snapshot, accept a stamp   | -                                                | -                                        | yes       | -            |
| delete printed rapporten                | -                                                | -                                        | yes       | -            |
| Berichten                               | post where they may read; edit and delete own    | as docent                                | as docent | -            |
| own presence, own read state            | yes                                              | yes                                      | yes       | own presence |
| print a copy to `rapporten/`            | yes                                              | yes                                      | yes       | -            |

Nobody, through the UI: `config.json`, `sleutels.json`, `snapshots/**`, `aanwezigheid/*` of
someone else, the PIN fields. The core writes them itself (start-up, snapshots, PIN flows).
Before a login nothing is written, except the PIN flows (first PIN, recovery code) and a key
file restore on the start-up error screen.

7. The score lock (decisions 78-79): the student is in a group of the vak whose `docenten` name
   the teacher, and that group takes the exam (its `groepen`, M3 decision 47). An exam edit's own
   consequences stay open to every teacher of the vak (dropping removed observaties, clearing a
   deleted exam, a PO projectgroep change; ADR-0006 amendment).
8. Decision 219: a docent or bestuur of one of the observatie's vakken changes it but keeps their
   own vak in `subjects`; deleting needs an observatie of the vak alone (a shared one: remove the
   own vak, or the admin deletes it). The gast's "Kopieer naar" shares through its own command,
   as the receiving teacher with their PIN (step 36).
9. ADR-0006: the bestuur changes `student_ids` and `docenten` of the vak's groups; creating,
   deleting and the other fields are the admin's.
10. `rights::ADMIN_USER_FIELDS` (names, vakken, actief, isAdmin, colour, schoolsoort) only by the
    admin; the PIN fields only by the PIN flows.
11. M3 decisions 57 and 61 (1.3): of `school.json` the bestuur changes only
    `secties.<own>.combinaties` and `combinatiesBevestigd`, from 1.5 `onderwerpTelling` (M5
    decision 50), and from 1.6 `taxonomie` (M6 decision 86). A write by anyone, the admin too, that adds a problem to the vakken or secties (`vakken::model::problems`, such as wiskunde A with
    wiskunde D in one combination, a `periodes` that is not 1-5, or an unknown taxonomie) is refused with
    `invalid_argument`. Fewer periodes than the exams of this year need: `edit_locked` (`edit-locks.md` 2.8).

12. M3 decision 90: a change of the combinations that touches toetsnummers goes through
    `renumber_plan` and `renumber_apply`, for the admin and the bestuur of that sectie: the rules of
    ¹¹ for `school.json` and those of exams for each exam it numbers.
13. M5 decision 50: the bestuur of the sectie that has the vak, and the admin (`check_eindtermen_write`).
    Nobody deletes such a file: exams and opdrachten point to its ids. `eindtermen_wijzig` (load,
    copy, remove, split) is a write of the list; copying also needs to read the source.

## PIN and login

- PIN: 5 to 8 digits for a new or changed PIN (**new**, decision 220); an existing 4-digit PIN
  keeps working. Argon2id. The admin also has recovery codes.
- Wrong tries in a row, per user: the next try waits 0, 2, 4, 8, 16, 32, then 60 s (in memory,
  per app instance; ADR-0006).
- The gast logs in without a PIN, only when the admin switched it on for the vak.
- Several admins (M2.1): only an admin adds one (`create_admin`, "Beheerder toevoegen"), with a
  temporary PIN the admin types; resetting another admin's PIN (`reset_pin`) also sets a
  temporary one. A temporary PIN logs nobody in (`mustChange`): the user chooses their own first
  (`change_temporary_pin`, a login command), and an admin then gets new recovery codes.
- A write through `write_json` never adds an admin, deletes one or changes `isAdmin`. No write
  leaves no other active admin with a PIN of their own (`auth::admins::guard_write`, under the
  commit lock of this PC). Across PCs, `maatwerk-cli admin reset-pin <data> --user <id>` is the
  way back in: it also makes that admin active again.

## Commands

Every command is in one of four classes (`every_command_is_classified_for_the_rights` in
`src-tauri/src/lib.rs` fails on a new command until it is placed): read through the read rules
above; write through the write rules (or a core check of its own: PIN flows, Berichten, Kopieer
naar, presence); a session check only (logged in, the login vak, or the admin: Gegevenscontrole,
snapshots, the data folder, the eindtermen, renders and printing of the session's own data, the AI data of the
logged-in user, never of a gast (decision 233)); or no data of the shared folder (the login
itself, start-up screens, this PC's files, dialogs). `migration_check` and `migration_open_folder`
are in the last class: they answer only after a failed migration to 1.3, when the folder is closed
and nobody can log in.

The session-checked class has a table of who may call what, `tests/rights/session-commands.json`
(synthetic data, review 1.0 m13): `logins` (a role, or `none`, to a user id), `files` (the data
folder it needs) and `cases` of `{ command, args, allowed, then? }`. A role that is not in
`allowed` is refused with `forbidden`, a gast also with `read_only`; `then` is the error code an
allowed call ends in in the app (nothing is opened); `$own` stands for the logged-in user's id.
`src-tauri/src/command_tests.rs` runs every case through the IPC and fails when a command of the
class is missing. `ui/src/bridge/mock/mock-session-commands.test.ts` runs the same cases for every
login against the mock backend and fails when a command of the table has no mock method.

The shell handlers hold no rule of their own (review 1.0 m12): they ask the core's `Access`
(`require_login`, `require_admin`, `require_vak`, `require_bestuur_or_admin`, `require_ai`,
`check_opdracht_read`), `rights::check_own_ai_data`, or a core function that takes the session
(`locks::students_with_data_for`, `locks::save_exam_family_as`, `rubrics::usage_for`,
`eindtermen::wijzig`). There is one
admin rule, `Access::require_admin` (`Auth::require_admin` asks it too): the login's role is
`beheer` and the user file still says active and `isAdmin`. Every refusal has code `forbidden`,
except that a write by a gast is `read_only`.

The mock backend of the UI tests (`ui/src/bridge/mock`) has the same rules, in
`mock-rights.ts` (on `ui/src/domain/rights.ts`: `mayReadPath`, `otherWriteRefusal`): the session
checks with the core's codes and texts, the role as it holds at each call (a deactivated user, a
bestuur or beheer role taken away) and the filter on `data:changed`. One difference: before a
login it lets the plain reads and writes through, so tests can seed data. The core refuses those.
The session-checked commands and the events are strict in the mock too: a test that needs them
logs in (`setFirstPin`, `loginGast`).

## Outside the rights

- Anyone who can run Maatwerk as a Windows user of a teacher's PC with the app open has that
  teacher's rights: lock the screen.
- A release exe ignores the WebView2/WebKit debug variables (review B1, decision 215).
- The files are encrypted (ADR-0012); whoever has the shared folder and the key extracted from
  the exe can read everything. Printed rapporten next to the data folder are plain PDFs.

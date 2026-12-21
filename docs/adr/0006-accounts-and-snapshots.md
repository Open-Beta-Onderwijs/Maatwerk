# ADR-0006: PIN login, sectievoorzitter role and snapshots

Status: **accepted** (Step 7b, 2026-10-31). Implements PLAN Step 7b and decision 13; additive to
the v2 format of ADR-0003 (no `schema_version` change).

## Context

Maatwerk runs on shared school PCs and every teacher can open any account by clicking a badge.
The user asked for a PIN per teacher, an admin PIN with recovery codes, a sectievoorzitter role
per vak, admin settings and periodic snapshots of the shared folder (PLAN Step 7b). All data
stays plain JSON in a OneDrive folder that every teacher can write.

## Decision

**PINs (`maatwerk-core::auth`).**

- 4-8 digits (5-8 before 0.3.1, user request 2026-11-02; trade-off: 10,000 instead of 100,000
  four-digit-minimum combinations. Online guessing stays slow through the growing delay; an
  offline attack on a `pinHash` copied from the shared folder was already cheap at 5 digits, and
  anyone with write access can edit the files anyway, so the PIN guards the shared PC, not the
  files), stored as Argon2id PHC strings (`argon2` 0.5.3, default parameters
  m=19 MiB, t=2, p=1, random salt) in `gebruikers/<id>.json` as `pinHash`. The admin's ten
  recovery codes (`ABCD-EFGH`, 40 random bits each) as `recoveryCodeHashes`. Plain PINs and codes
  never reach the disk; codes are shown once.
- Hashing and checking happen in Rust only. The UI calls `verifyPin`, `setFirstPin`,
  `changePin`, `resetPin`, `recoverWithCode`, `renewRecoveryCodes`, `logout`.
- **Who is logged in lives in the Rust process** (`Core.auth`), set by a successful PIN check.
  The admin-only commands (`resetPin`, `restoreFromSnapshot`) re-read that user from disk and
  refuse otherwise, so they do not trust the UI. Ordinary data writes (`writeJson`) are not
  gated: the PIN guards the shared PC, not the files.
- **Throttle:** per user (and per user for recovery codes), after the n-th wrong try in a row the
  next is allowed after 0, 2, 4, 8, 16, 32, 60, 60 … seconds. In memory, per app instance: a
  restart clears it (and takes longer than the first waits). Nothing about failures is written to
  the shared folder, so a stranger cannot lock a teacher out on all PCs.
- First PIN: allowed only while the file has no `pinHash` (checked inside the CAS update, so two
  PCs cannot both set one). The admin gets new codes with the first PIN; a recovery code is used
  up and the others stay valid; "Nieuwe herstelcodes" (PIN required) replaces all.
- Last resort: `maatwerk-cli admin reset-pin <data>` removes every admin's PIN and codes.
- Debug builds compile `argon2` and `blake2` with `opt-level = 3` (workspace `Cargo.toml`):
  unoptimised Argon2 makes tests and `tauri dev` logins take seconds.

**Sectievoorzitter.** `school.json` `secties.<vak>.voorzitter = <userId>`, assigned by the admin
(Gebruikers). Not a separate account: a separate badge on the login screen of that vak, the
teacher's own PIN, `_meta.updatedBy` = the teacher. The role exists only in the UI session
(`Store` `_activeRole`) and allows, for the groups of that vak, changing the students and the
assigned teachers in the existing group modal; the other group fields stay locked and creating or
deleting groups stays admin-only. Like the existing admin/teacher split, these are UI rights.

**Settings and snapshots (`maatwerk-core::snapshots`).**

- `instellingen.json` (entity file with `_meta`): `snapshots.intervalHours/daily/weekly/monthly`;
  the admin tab "Instellingen" edits it.
- At start, on a background thread (never delays the window), if the newest snapshot is older than
  the interval: claim `snapshots/state.json` with compare-and-swap (`claim: { by, atMs }`, stale
  after 30 minutes), zip to `<name>.zip.partial`, read it back, rename, note `last` in the state
  file, prune. Retention keeps the newest snapshot and the newest per day / ISO week / month.
- Contents: all `*.json`, `*.typ` and opdracht images; **not** `fotos/` (until measured on a real
  copy, manual test M-SNAP-4), `rapporten/`, `snapshots/`, temp files. The watcher ignores
  `snapshots/`; `validate-data` already did.
- Restoring one JSON file ("Herstellen uit snapshot" in Gegevenscontrole) takes the newest
  snapshot whose copy has a valid stamp (C19). Restoring the whole folder is a manual runbook
  step.

**UI.** The top-bar badge opens an account modal (PIN wijzigen, nieuwe herstelcodes,
uitloggen) instead of logging out on the first click. Badge photos load through one helper
(`utils/badges.js`) on the login screen, the top bar and Gebruikers.

## Consequences

- A teacher without a PIN can be "claimed" by whoever logs in first on that badge; this matches
  the plan ("sets a PIN at the first login") and is visible to the admin ("Nog geen pincode").
- Anyone with write access to the folder can remove a `pinHash`, which is no worse than today:
  the files themselves were never protected. Anyone who can read the folder can also read the
  hashes: a 5-digit PIN (10^5 candidates) can be brute-forced offline in about an hour on one core.
  The PIN stops a colleague at a shared PC, not someone with the files.
- The snapshot claim is compare-and-swap on the local replica: two PCs that start in the same
  minute can both write a zip before OneDrive syncs `state.json`. Retention thins them out, and
  OneDrive conflict copies of a zip (`... 0815-PCNAAM.zip`) count as snapshots so they are pruned.
- "Herstellen uit snapshot" only overwrites a file whose stamp is still bad, with a fresh `_meta`
  (rev + 1, the admin as `updatedBy`); a user file keeps its PIN and recovery code hashes.
- Snapshots inside OneDrive do not survive deleting the whole folder; the runbook points at
  OneDrive's version history.
- Logout is one click more than before.

## Amendment (step 35): Roles and rights

PLAN-2 decisions 78-81. The session in `maatwerk-core::auth` now carries the role the teacher chose
on the login screen (`maatwerk-core::rights::Role`): `docent`, `bestuur:<vak>` (sectievoorzitter
or sectiesecretaris, decision 80: the same rights) or `beheer`. The login refuses a role the user
does not have; every guarded write checks it against `school.json` again, so an admin's removal
takes effect at once (backlog 7b n4; the role falls back to docent).

| Role                                   | Reads         | Writes                                                                                                                                                                                                        |
| -------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| docent                                 | the whole vak | exams, observaties, opdrachten, rubrics of the vak (as before); **scores only of students in own groups** (`docenten`); a PO projectgroep with an own student, but own bonus/malus lines only of own students |
| bestuur:<vak> (voorzitter, secretaris) | the whole vak | as docent, plus every score of the vak; the groups of the vak (students, teachers) as before                                                                                                                  |
| beheer                                 | everything    | everything the Beheer tabs offer; every score file (the admin has no score screens)                                                                                                                           |
| gast:<vak> (step 36)                   | the whole vak | nothing                                                                                                                                                                                                       |

Enforced in the UI (locked rows) **and** in the core: `write_json` and `delete_file` refuse a
score file write the role does not allow with `forbidden` and a Dutch message. Score changes that
an exam edit brings with it stay open to every teacher of the vak, because exams are: dropping
observaties the exam no longer lists, removing everything of a deleted exam or of a PO the student
left, and moving a student into a projectgroep (taking a staying member's grading, decision 19).
The mock backend has the same rule (`ui/src/domain/rights.ts`) but lets writes without a login
through. Like the PIN, this guards the shared PC, not the files. Every login raises
`minAppVersion` to 0.26.0, so an older app (which would ignore the lock) opens read-only.

## Amendment (step 55a.3): every read and write checked in the core

Security review 1.0 (B1, M1, M2; PLAN-2 decisions 215-220). The commands no longer trust the
webview: `maatwerk-core::rights::access` decides every read (`Access::may_read`) and every write
(`check_json_write`: default deny, one rule per file kind), and each Tauri command checks the
session (`every_command_is_classified_for_the_rights`). The full table is
`docs/reference/rights.md`; in short:

- Before a login only `config.json`, `school.json`, the user records and the photos are read,
  and nothing is written except the PIN flows.
- Roles: `docent:<vak>`, `bestuur:<vak>`, `gast:<vak>`, `beheer`. A login without a vak reads
  only what every login reads and writes nothing. Groups, exams, rubrics, scores and the RTTI
  texts are read for the login vak only (decisions 217, 218); students, observaties and
  opdrachten for every login (a gast: the opdrachten of its vak).
- The user records leave the core without `pinHash` and `recoveryCodeHashes` (`hasPin`
  instead); a write keeps the stored ones. New PINs have 5 to 8 digits (decision 220).
- `instellingen.json`, `school.json`, the students and new groups are the admin's; the bestuur
  changes the teachers and students of the vak's groups.
- A shared observatie is changed by a teacher of one of its vakken, keeping the own vak; only an
  observatie of the vak alone is deleted by a teacher (decision 219).

A release exe ignores the WebView2/WebKit debug variables (B1, decision 215), so the IPC is not
reachable from outside the app. Known limit (review m4): exams are open to every teacher of the
vak, so a teacher can grade a projectgroep with a student they do not teach by putting an own
student in it; the student's teacher sees the change and `_meta.updatedBy`. Like the PIN, all of
this guards the shared PC and the app, not the files: whoever has the folder and the key reads
everything (ADR-0012).

## Amendment (M2.1, 1.2): several admins

`docs/archive/M2/PLAN.md` decisions 29-38. Until 1.1 the core already checked `isAdmin` on the logged-in user
everywhere; only the UI assumed one admin. Now:

- **Separate admin users.** Any number of admins, each a user file of its own (`isAdmin: true`)
  with its own name, PIN and recovery codes; the seeded `admin` has no special status. Only an
  admin adds one (`Auth::create_admin`: `gebr-<ms>`, every vak, an admin-only account). An existing
  user never becomes or stops being an admin: a write through `write_json` that changes `isAdmin`
  is refused, and admin files are not deleted, only deactivated (`actief: false`).
- **Temporary PIN.** A new admin starts with a PIN the creating admin types; resetting another
  admin's PIN also sets one (a teacher's reset still removes the PIN). It is marked by
  `pinTemporary`, a copy of the `pinHash` it marks, so any later PIN write ends the mark, also by
  an app that does not know the field. A login with it only allows choosing an own PIN
  (`change_temporary_pin`), which gives that admin fresh recovery codes. No `minAppVersion` raise:
  a 1.1 app would log a temporary-PIN admin in without the forced change, but only the admin who
  typed that PIN knows it.
- **Admin guard** (`auth::admins::guard_write`): no write may leave no other active admin with a
  PIN of their own (not temporary). It runs under this PC's commit lock, reads every user file, and
  fails closed on one it cannot read. Two PCs can still each deactivate the other before OneDrive
  syncs; the way back in is `maatwerk-cli admin reset-pin <data> --user <id>`, which removes that
  admin's PIN and codes and makes them active again (a repair, outside the guard). Without `--user`
  it still resets every admin. `maatwerk-cli admin list <data>` shows the ids (M2 decision 40).
- **Berichten** to "de beheerder" reach every active admin in one thread, read state per admin.

The procedures for schools are in `docs/admin-procedures.md`. As before, all of this guards the
shared PC and the app, not the files.

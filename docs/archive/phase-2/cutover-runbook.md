# Cutover runbook: from the old app to Maatwerk

> **Live procedures (M2.1, 1.2).** Distributing a new version, PINs and recovery codes (now for
> several admins) and snapshots are kept up to date in
> [`../../admin-procedures.md`](../../admin-procedures.md); sections 4, 6 and 7 below are
> history.

> **History (step 39a, PLAN-2 decision 88; step 54b, decision 201).** Since 1.0 Maatwerk
> converts no folder at all: a folder that 0.47 has not normalised is refused with "Open hem
> eerst met Maatwerk 0.47 om hem bij te werken". `maatwerk-cli migrate` and the start screen
> conversion are gone. This runbook records how the conversions were done (0.29 for v1, 0.47 for
> v2/v3 and the normalise run); keep those exes to convert an old backup.

The one-time switch from the Electron app (v1 data folder) to Maatwerk (format v2,
[`reference/data-files-v2.md`](reference/data-files-v2.md)). Planned after Step 8; the date is the
user's call (PLAN section 9, decision 11). Old and new app never use the same folder at the same
time: once the folder is v2, the old app must not start on it again.

Roles: **the admin** runs the migration; **the teachers** close the old app and start the new one.

## 1. Prepare (a week before)

1. Test the migration on a **copy** of the real folder, outside OneDrive:
   `maatwerk-cli migrate <copy>\data --dry-run --verbose`, then
   `maatwerk-cli migrate <copy>\data --apply --backup-dir C:\Maatwerk-backups`. Read the warnings
   and the check (`Controle: ... fouten`). Fix what blocks (the dry run names the file) in the real
   folder with the old app, or ask the developer. A warning "Vraag-id qN komt 2 keer voor" (quirk
   B24, an exam saved by the old app after deleting and adding a question) does not block, but
   that exam's grades are wrong where the two questions share scores: tell the developer, who
   decides with the teacher how to repair it.
2. Start the new exe on the migrated copy (`MAATWERK_DATA_DIR=<copy>\data`) and click through
   [`manual-test.md`](manual-test.md) (at least M-START, M-TOE, M-OPD, M-RAP).
3. Check that OneDrive's version history is on for the shared folder (it is the last resort if
   everything else fails).
4. Agree on the moment with the teachers (a quiet hour, no report deadline that day).

## 2. Announce (the day before and one hour before)

> Morgen om [tijd] stappen we over op de nieuwe Maatwerk. Sluit vóór [tijd] de oude app en start
> hem daarna niet meer. Je krijgt een bericht zodra je de nieuwe kunt gebruiken.

## 3. Switch (the admin, about 15 minutes)

1. **Everyone closes the old app.** Check the presence files: in `data\users\` every file has
   `"online": false`, or its `heartbeatAt` is more than a few minutes old.
2. Wait until OneDrive shows the folder as synced (green tick) on the admin's PC.
3. **Backup and migrate**, one of:
   - In the new app: put the new `maatwerk.exe` in the shared folder next to `data\` (step 4.1)
     and start it there; only the admin starts it before the migration. It shows "Deze gegevensmap moet
     eenmalig worden omgezet". Tick the box, click **Omzetten**. The backup goes to
     `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\backups\`; the screen shows the path and the
     check. Click **Maatwerk starten**.
   - Or with the CLI: `maatwerk-cli migrate <shared>\data --apply --backup-dir <local folder>`.
     The backup folder must be outside OneDrive and outside the shared folder (the tool refuses
     otherwise). It cannot recognise a SharePoint library synced by OneDrive: choose a plain
     local folder such as `C:\Maatwerk-backups`.
4. **Copy the backup zip** and its report `<backup> verslag.txt` (same folder: migration
   warnings, the check and every change) to a second place (a USB stick or the school network
   drive). Note its name in the log below.
5. Open **Gegevenscontrole** (admin tab). No errors expected; warnings are listed for later.
   A "Vraag-id qN komt 2 keer voor" warning (B24, see section 1) is no reason to roll back.
6. Wait until OneDrive has synced the migrated folder (many files change once: this is expected).

## 4. Distribute the new exe

1. Put the new `maatwerk.exe` in the shared folder, next to `data\` (and `rapporten\`, which the
   migration created next to `data\` if there were printed reports).
2. **Move the old exe away** from the shared folder (to a local `old\` folder of the admin) and
   remove desktop shortcuts to it, so nobody starts it out of habit. The old app does not read
   `schema_version`: on a v2 folder it would write v1 data again.
3. Tell the teachers they can start the new Maatwerk. **The admin logs in first**: Maatwerk asks
   for a new PIN (4-8 digits) and then shows ten recovery codes **once**. Print them or save them
   ("Afdrukken" / "Opslaan als") and keep them outside the shared folder (e.g. in the school
   safe). Each teacher chooses a PIN at their first login.
4. Optional: assign the sectievoorzitters (Gebruikers > Sectievoorzitters) and check the snapshot
   settings (Instellingen; default: one per day, keep 7 daily, 4 weekly, 12 monthly).

## 5. Rollback (only if the new app cannot be used)

1. Everyone closes Maatwerk.
2. Rename the shared `data\` folder to `data-v2-<date>` (keep it: work done in the new app is in
   it).
3. Unzip the backup; its `data\` folder becomes the shared `data\`. Put the old exe back.
4. Tell the teachers to use the old app again. Report what went wrong to the developer. Work done
   in the new app since the switch must be re-entered (or copied over by the developer).

## 6. PINs (after the switch)

- **A teacher forgot the PIN:** the admin opens Gebruikers and clicks "Pincode resetten" on that
  teacher. The teacher chooses a new PIN at the next login.
- **The admin forgot the PIN:** on the login screen, the admin badge, "Pincode vergeten?", one of
  the recovery codes and a new PIN. Each code works once; "Nieuwe herstelcodes" (click the badge
  at the top right) replaces all of them.
- **Pincode beheerder kwijt (PIN and codes lost):** on a PC with the shared folder, with nobody
  logged in as admin:

  ```powershell
  maatwerk-cli admin reset-pin <shared>\data
  ```

  The admin chooses a new PIN at the next login and gets new recovery codes. Note it in the log.

The PIN guards the shared PC, not the files: anyone who can write to the shared folder can change
the files anyway.

## 7. Snapshots and restoring

Maatwerk keeps zips of all data (JSON, `.typ` files and opdracht images; not the photos and not
`rapporten\`) in `data\snapshots\`, named `<YYYY-MM-DD HHmm>.zip`. The first app that starts after
the interval (Instellingen) writes one in the background.

- **One file changed by accident** (Gegevenscontrole shows "Buiten Maatwerk gewijzigd", or from
  format v4 "Gewijzigd buiten Maatwerk" for an afgeschermd file that does not open):
  "Herstellen uit snapshot" puts back the newest intact copy (the dialog names its date). Changes
  to that file made after that snapshot are lost. A user file that does not open gets the PIN
  and recovery codes of the snapshot back: let that teacher change the PIN afterwards.
- From format v4 a snapshot zip holds the files as they are on disk (afgeschermd names and
  contents) and `sleutels.json`; unzipping it as below gives a working v4 folder.
- **The whole folder** (hard to undo, so a manual step for now):
  1. Everyone closes Maatwerk.
  2. Copy the snapshot zip you want out of `data\snapshots\` to a local folder.
  3. Rename the shared `data\` folder to `data-kapot-<date>` (keep it).
  4. Create a new `data\` folder and unzip the snapshot into it. Copy `snapshots\` and
     `afbeeldingen\` (`fotos\` before 0.9) back from `data-kapot-<date>` (the zip has neither).
  5. Start Maatwerk as admin and run Gegevenscontrole.
- **The shared folder itself is gone or damaged** (the snapshots go with it): use OneDrive's
  version history or recycle bin for the folder (OneDrive website, "Vorige versies herstellen"),
  or the migration backup from step 3.4.

## 8. Minimum app version (from 0.6)

`school.json` can name the oldest Maatwerk that may write the data folder:
`"minAppVersion": "0.9.0"`. An older app (0.6 or later) still opens and shows everything, with
the banner "Alleen lezen: deze gegevens zijn bijgewerkt voor Maatwerk 0.9.0 of nieuwer", and
refuses every save ("Niet opgeslagen: deze versie van Maatwerk is te oud ..."). Browsing still
works: a theme, accent or school-year change applies on screen but is not saved. The check runs
on every write, so a running older app becomes read-only (banner included) at its first save
after the field arrives through OneDrive. Apps before 0.6 do not know the field: before the
first data-format change (step 18) every PC must run at least 0.6.

- **Who sets it:** the app that migrates the data to a new format (from step 18), as the
  **first** write of the migration, before any migrated file (otherwise an older app could
  write between them). Never by hand, except to lift it again in a rollback.
- **A new `schema_version`** (in `config.json`) is a different guard: an app that does not know
  the schema stops at the start screen ("niet ondersteund") instead of opening read-only. Step 18
  keeps that: a new schema may move files (v3 renamed `fotos/` and `users/`), so an older app
  must not even read it. Apps 0.6-0.8 could not do otherwise anyway (they are already out).
- **While `school.json` is missing or unreadable** (OneDrive still syncing it) the guard sets no
  limit; the migration must therefore write `school.json` first.
- **A teacher without a PIN** cannot log in on a read-only app: choosing the first PIN is a
  write. They need the new exe.
- **Rollback** after a format change: restore the pre-migration backup (section 5); it has the old
  `school.json` without the higher minimum.
- **A teacher sees the banner:** give them the new exe (section 4). Their unsaved work is not
  lost on screen; it was not written.
- A value that is not a version string (`"next"`, any number such as `0.5`) also makes the app
  read-only; a missing, `null` or empty field sets no limit.

## 9. Format v3 (0.9, step 18)

Maatwerk 0.9 converts the folder from format v2 to v3 (`docs/reference/data-files-v3.md`):
`fotos\` becomes `afbeeldingen\`, `users\` becomes `aanwezigheid\`, every toets gets `kind` and
`diagnostic`, and every inhaal and herkansing gets the observaties of its original toets. After
it, Maatwerk 0.8 and older stop at the start screen ("nieuwere versie"), so:

1. Put the 0.9 exe in the shared folder next to `data\` and announce the moment (section 2).
2. Everyone closes Maatwerk. The admin starts 0.9: the start screen offers "Deze gegevensmap
   moet eenmalig worden omgezet" and first lists the observaties each inhaal and herkansing will
   get (before and after). Same list: `maatwerk-cli migrate <data> --dry-run`.
3. Tick the box, "Omzetten": a backup zip goes to the local app folder first (as in section
   3.4), then the conversion and the check. Read the report (also next to the backup).
4. Colleagues start 0.9. Rollback: section 5 with that backup and the 0.8 exe.

Leftovers that format v3 does not use are listed by Gegevenscontrole / `validate-data`
("Bestand dat Maatwerk niet gebruikt", "Overgebleven uit gegevensversie 2"). Nothing removes
them automatically; remove them by hand after checking, or ask for help.

## 10. Format v4: afgeschermde opslag (0.33, step 41b)

Maatwerk 0.33 stores the data **afgeschermd** (ADR-0012): file names and contents in the shared
folder are encrypted with a key built into the app, so a colleague cannot read or change them in
Notepad or Explorer. Say "afgeschermd", not "beveiligd": whoever runs the app holds the key, and
the school's AVG position does not change. OneDrive permissions remain the real boundary.

- **What stays plain:** `config.json` (the format marker), `sleutels.json` (the school key,
  wrapped; a copy in `snapshots\` and in every snapshot zip), opdracht `.typ` files and images,
  the school logo and watermark in `afbeeldingen\`, snapshot zip names, and `rapporten\`. Folder
  names stay as they are; files get names like `k3vq….mwk`.
- **What it does not prevent:** deleting files, and putting back an older version through
  OneDrive version history (rollback). Snapshots and the OneDrive history are the defence there.
  A changed, truncated or swapped file is never read as data.
- **Key loss = data loss.** Without `sleutels.json` (or one of its copies) and the app's key
  nothing opens; the developer keeps the app key outside GitHub (`docs/release.md` section 0).
- **The conversion** runs by itself at the first start of 0.33 on a v3 folder (a short delay,
  no screen): backup zip in the local app folder, claim `migratie.json`, `minAppVersion` raised,
  every file converted and checked, the first afgeschermde snapshot, old plain snapshots removed,
  `schema_version` 4 last. Interrupted, the next start continues. Procedure:
  1. Everyone closes Maatwerk (an older app still open would write plain files that 0.33
     ignores; Gegevenscontrole lists them). **Do not give anyone the 0.33 exe yet:** two PCs
     that start 0.33 on the online v3 folder at the same time each make their own key (OneDrive
     syncs the claim too slowly to stop the second), and the files of one of them no longer
     open for the others. Only the admin converts, on the offline copy.
  2. The admin makes an up-to-date offline copy of `data\`. Optional, once: give the exams and
     groups that still have an old id (a title slug such as `nat-toets-h1-2025-2026`) the id the
     app makes now: `maatwerk-cli rename-ids <copy> --dry-run` lists them,
     `maatwerk-cli rename-ids <copy> <copy-renamed>` writes a renamed copy and checks it (same
     Gegevenscontrole findings, same numbers for every year and vak); keep its output (old ->
     new per line) with the backup, and go on with the renamed copy. Then start 0.33 on the copy
     **with `MAATWERK_DATA_DIR`**, and run Gegevenscontrole. Never double-click the new exe for
     this: the app takes `MAATWERK_DATA_DIR` first, then the folder chosen on this PC (the older
     app stored the shared folder there), then `data\` beside the exe, so a plain start converts
     the **online** folder at once, before "Andere map kiezen…" can be reached. Put the new exe in
     its own folder, away from the copy, and start it from PowerShell:

     ```powershell
     $env:MAATWERK_DATA_DIR = 'C:\Maatwerk-omzetten\data'
     & 'C:\Maatwerk-omzetten\app\maatwerk.exe'
     ```

     Interrupted, start it the same way again: it continues. The same applies to every later
     version started for the first time on a v3 folder (0.44.0 for a school coming from 0.29.0;
     `docs/release-notes/0.44.0.md` has the steps in Dutch for the admin).

  3. Replace the online `data\` by the converted copy in one go; colleagues start 0.33. Apps
     0.9-0.32 stop at the start screen ("nieuwere versie").
  4. Empty the OneDrive recycle bin of the old plain files if wanted (they stay in the version
     history until purged).
- **"Gewijzigd buiten Maatwerk":** a file that does not open is left out of the lists, cannot be
  saved, and every user gets a notice naming it. The admin restores it in Beheer ›
  Gegevenscontrole (section 7), or from the OneDrive version history. Never repaired silently.
  A photo that does not open is not shown; uploading it again replaces it.
- **Developer tools** (never given to schools): `maatwerk-cli decrypt <data> <out>` writes a
  plain v3 copy, `maatwerk-cli encrypt <data> <out>` the afgeschermde copy of a plain v3 folder;
  the key from `.env` (`MAATWERK_MASTER_KEY`). Only on a copy, never on the shared folder.

## Log

| Date       | Who                         | Backup zip (name and second place) | Check result                                     | Notes                                                                                                                                                                       |
| ---------- | --------------------------- | ---------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-01 | Claude (rehearsal, Step 8b) | `school` fixture copy, local only  | validate-data: only the fixture's known warnings | Steps 1.1, 3.3, 3.5 with the CLI; second apply is a no-op; rollback (5.3): the unzipped backup equals the original byte for byte (5094 files). Not yet: real data (user)    |
| 2026-12-08 | User (admin)                | Not recorded here (user)           | Reported done by the user                        | Real cutover: 0.29.0 (v3, plain) to 0.44.0 (v4, afgeschermd), section 10 with `MAATWERK_DATA_DIR` on an offline copy. Backup name and check details: add them here if kept. |

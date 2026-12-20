<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Admin procedures

What the admins (beheerders) of a school do while Maatwerk is in use: a new version, admins and
PINs, snapshots. Installing and the shared folder are in [`install.md`](install.md). The
one-time switch from the old app is history:
[`archive/phase-2/cutover-runbook.md`](archive/phase-2/cutover-runbook.md).

## 1. A new version

1. Read the release notes (Dutch, on the release page). A version that needs more than the
   steps below says so under "Wat moet je doen?".
2. Everyone closes Maatwerk.
3. **Windows:** put the new `maatwerk.exe` in the shared folder next to `data\`, replacing the
   previous one. Remove old copies and desktop shortcuts to them, so nobody starts an old exe
   out of habit. **macOS and Linux:** every teacher installs the new version
   ([`install.md`](install.md)).
4. Tell the teachers they can start Maatwerk again.

**A teacher sees "Alleen lezen: deze gegevens zijn bijgewerkt voor Maatwerk … of nieuwer":**
that PC runs a version that is too old for the folder. Everything shows, nothing is saved; give
them the new version. Their unsaved work was not written. A teacher without a PIN cannot log in
on such an app (choosing the first PIN is a write).

**Going back** to the previous version: give the previous release's exe back. A release that
changes the data format says in its notes whether that is possible.

## 2. Admins

From 1.2 a school can have any number of admins (beheerders), each with a name, a PIN and
recovery codes of their own. Keep **at least two** active admins: then one can always let the
other in again (section 3).

- **Add an admin:** Beheer › Gebruikers, section "Beheerders", "+ Beheerder toevoegen". Fill in
  the name, afkorting and kleur, and a **temporary PIN** (5-8 digits). Tell the new admin that
  PIN in person. At their first login Maatwerk asks for a PIN of their own and then shows their
  ten recovery codes, once (section 3). Until then the card says "Tijdelijke pincode".
- An admin account is for Beheer only, with every vak. A teacher who is also an admin has two
  accounts: the teacher account and an admin account. An existing teacher cannot be made an
  admin, and an admin cannot be made a teacher.
- **Deactivate an admin:** "Beheerder deactiveren" on that admin's card; "Beheerder activeren"
  brings them back. Admins are never deleted. Maatwerk refuses to deactivate an admin when no
  other active admin with a PIN of their own (not a temporary one) would remain. Deactivating
  yourself logs you out.
- Berichten to "de beheerder" reach every active admin, in one shared thread.
- The admin `admin` that Maatwerk made for a new school has no special status.

## 3. PINs and recovery codes

- **A teacher forgot the PIN:** an admin opens Beheer › Gebruikers and clicks "Pincode
  resetten" on that teacher. The teacher chooses a new PIN at the next login.
- **An admin forgot the PIN:** on the login screen, that admin's tile, "Pincode vergeten?", one
  of their recovery codes and a new PIN. Each code works once; "Nieuwe herstelcodes" (the badge
  at the top right) replaces all of them. Or another admin clicks "Pincode resetten" on their
  card and types a temporary PIN: as with a new admin, the first login asks for a PIN of their
  own and then shows new recovery codes.
- **Keep the recovery codes** outside the shared folder: print them ("Afdrukken") or save them
  ("Opslaan als…") somewhere safe, such as the school safe. They are shown once.

### Pincode beheerder kwijt

When no admin can log in: every admin lost both the PIN and the recovery codes, or no active
admin is left (two PCs that each deactivated the other admin before OneDrive synced). The way
back in is `maatwerk-cli`, which is not in the release downloads: it must be built with the
app's key, so ask the developer. On a PC with the shared folder, with nobody logged in as admin:

```powershell
maatwerk-cli admin reset-pin <shared>\data --user <id>
```

That admin loses PIN and recovery codes and is made active again; at the next login they choose
a new PIN and get new recovery codes. `<id>` is the admin's user id (`admin` for the first admin
of the school); `maatwerk-cli admin list <shared>\data` lists every admin with id, name, active
or not, and PIN state, and changes nothing. Without `--user` every admin loses PIN and codes
(none is made active): each one chooses a new PIN at the next login, so let them all log in
soon. Note what was done and when.

The PIN guards the shared PC, not the files: anyone who can write to the shared folder can
delete files anyway (ADR-0006, ADR-0012).

## 4. Snapshots and restoring

Maatwerk keeps zips of all data (the data files, opdracht `.typ` files and images; not the
photos and not `rapporten\`) in `data\snapshots\`, named `<YYYY-MM-DD HHmm>.zip`. The first app
that starts after the interval writes one in the background (Beheer › Instellingen; default
one a day, keeping 7 daily, 4 weekly and 12 monthly). A snapshot zip holds the files as they are
on disk (afgeschermd) and `sleutels.json`.

- **One file does not open** (Beheer › Gegevenscontrole shows "Gewijzigd buiten Maatwerk"; every
  user gets a notice naming it): "Herstellen uit snapshot" puts back the newest intact copy (the
  dialog names its date). Changes to that file made after that snapshot are lost. A user file
  gets the PIN and recovery codes of the snapshot back: let that user change the PIN afterwards.
  A photo that does not open is not shown; uploading it again replaces it.
- **The whole folder** (hard to undo, so a manual step):
  1. Everyone closes Maatwerk.
  2. Copy the snapshot zip you want out of `data\snapshots\` to a local folder.
  3. Rename the shared `data\` folder to `data-kapot-<date>` (keep it).
  4. Create a new `data\` folder and unzip the snapshot into it. Copy `snapshots\` and
     `afbeeldingen\` back from `data-kapot-<date>` (the zip has neither).
  5. Start Maatwerk as admin and run Gegevenscontrole.
- **The shared folder itself is gone or damaged** (the snapshots go with it): use OneDrive's
  version history or recycle bin for the folder (OneDrive website, "Vorige versies herstellen").
  Keep the version history on.
- **Key loss is data loss:** without `sleutels.json` (or one of its copies in `snapshots\` and
  in every snapshot zip) nothing opens.

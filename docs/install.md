<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Installing and running Maatwerk

How to install Maatwerk on Windows, macOS and Linux, where the data lives, backups and where to
look when something goes wrong. The short version, in Dutch, is in the [README](../README.md).

## Install

On Windows, Maatwerk is one portable exe, no installer. macOS and Linux: below.

### The shared folder on each computer

Maatwerk runs on one shared folder for the whole department, synced to every teacher's
computer, for example a folder in Microsoft Teams or SharePoint (OneDrive). To set it up on a
computer:

1. In Teams, go to the team and channel that hold the Maatwerk folder and open the tab with the
   shared files.
2. In the menu bar above the files (Share, Copy link, Add shortcut, …), choose **Sync**. It is
   often hidden under the "…" menu.
3. Open File Explorer (Windows) or Finder (macOS). The organisation's name now shows in the
   navigation pane on the left; click it.
4. Right-click the Maatwerk folder and choose **Always keep on this device** (OneDrive). All
   files then stay on the computer, so Maatwerk never waits for a download.
5. Open the folder and start Maatwerk with the program in it (Windows; on macOS and Linux, choose
   the folder at the first start, see [The data folder](#the-data-folder)).

### Windows

1. Download `maatwerk.exe` (and `maatwerk.exe.sha256`) from the release, or the CI artifact
   `maatwerk-windows-x64`. Check the checksum:
   `(Get-FileHash maatwerk.exe -Algorithm SHA256).Hash.ToLower()`.
2. Put it in the shared folder of the school, next to the `data\` folder. Without a `data\`
   folder beside it, the first start asks for the data folder ("Kies de gegevensmap"; see
   below).
3. Start it. It needs the Microsoft Edge WebView2 **Evergreen** Runtime (standard on Windows 10
   and 11); without it, Maatwerk says so in a message box. A fixed-version runtime in a folder of
   its own does not work: for safety Maatwerk ignores every `WEBVIEW2_*` environment variable.

### macOS (from 0.7)

Maatwerk for macOS is one universal app (Apple Silicon and Intel, macOS 12 or newer). It is
not signed with an Apple Developer ID yet (the build can sign it once there is a certificate:
`docs/release.md`, "Code signing"), so macOS blocks the first start; it is safe to allow it once:

1. Download `Maatwerk-macos-universal.dmg` from the release (or the CI artifact
   `maatwerk-macos-universal`). Check it in Terminal: `shasum -a 256 Maatwerk-macos-universal.dmg`
   equals the line in `SHA256SUMS.txt`.
2. Open the `.dmg` and drag Maatwerk to Programma's (Applications). Do not start it from the
   `.dmg`.
3. Start Maatwerk. macOS says it cannot check the app: click **Gereed** (Done).
4. Open Systeeminstellingen > Privacy en beveiliging, scroll to Beveiliging and click **Toch
   openen** (Open Anyway) next to "Maatwerk", then **Toch openen** again and log in with your Mac
   password. (macOS 14 and older: right-click Maatwerk in Programma's > Open > Open.)
5. On the first start Maatwerk asks for the data folder ("Kies de gegevensmap"): choose the
   shared folder in OneDrive (Finder > OneDrive). Keep that folder "Altijd behouden op dit
   apparaat" (always keep on this device), so the files are there when Maatwerk reads them.

On a Mac the function keys F1, F2, … (observaties in the score grid) need the fn key, unless
"Gebruik F1, F2 enz. als standaardfunctietoetsen" is on in Systeeminstellingen > Toetsenbord.
Undo and redo are Cmd+Z and Cmd+Shift+Z.

### Linux (from 0.7)

Maatwerk for Linux is an AppImage and a `.deb` for x86-64 PCs with glibc 2.39 or newer (Ubuntu
24.04, Linux Mint 22, Debian 13 or newer). Download them from the release (or the CI artifact
`maatwerk-linux-x86_64`) and check them: `sha256sum -c SHA256SUMS.txt`.

- **`.deb`** (Ubuntu, Mint, Debian): `sudo apt install ./maatwerk-linux-amd64.deb`. Maatwerk
  is then in the app menu; updates are a new `.deb` installed the same way.
- **AppImage** (any distribution): `chmod +x Maatwerk-linux-x86_64.AppImage`, then start it.
  Ubuntu 24.04 and newer first need `sudo apt install libfuse2t64`. Like the Windows exe, an
  AppImage uses a folder `data` beside it if there is one.

On the first start Maatwerk asks for the data folder ("Kies de gegevensmap"): choose the local
copy of the shared folder (below).

#### Linux: the shared folder

OneDrive has no official Linux client. Maatwerk needs a local copy of the shared folder that
stays in sync, not a network mount: it watches the files for colleagues' changes and saves by
writing a new file and renaming it.

1. **Recommended: "OneDrive Client for Linux"** (<https://github.com/abraunegg/onedrive>, open
   source). Sync only the shared folder (`sync_list`) and run it as a service, so it keeps
   syncing while Maatwerk runs (`onedrive --monitor`; its documentation explains the systemd
   service). For a folder another person shared with you, see its "shared folders" guide.
2. **Alternative: rclone bisync** (<https://rclone.org/bisync/>, open source): a two-way sync
   that runs every few minutes from a systemd timer or cron. It is not real-time, so a
   colleague's change reaches you a few minutes later, and while both of you work on the same
   file, the later sync makes a conflict copy.

**Not suitable:** `rclone mount` and OneDrive in GNOME Files (Online Accounts). Both are network
mounts without a local copy. Commercial clients (such as Insync) work like option 1; they have
not been tested with Maatwerk.

Conflict copies of either client are not read by Maatwerk; `maatwerk-cli validate-data` lists
them, as it does OneDrive's.

## The data folder

- The data folder holds everything: school settings, users, groups, students, exams,
  scores, observaties, opdrachten (JSON files and Typst folders, format v3 from 0.9:
  `docs/reference/data-files-v3.md`, on top of `data-files-v2.md`). Printed PDFs go to
  `rapporten\` next to it.
- From 0.33 (format v4) the files are **afgeschermd**: names and contents encrypted with the
  app's key, so they cannot be read or changed outside Maatwerk. Not a security boundary (the
  app holds the key); deleting files and rolling back through OneDrive are not prevented. See
  `docs/archive/phase-2/cutover-runbook.md` section 10.
- Every teacher's app watches the folder and shows colleagues' changes; a save that would
  overwrite a colleague's newer change is refused with a message, never done silently.
- Where it is, in this order: `MAATWERK_DATA_DIR` (tests, a copy), the folder chosen on this PC,
  `data\` next to the exe if that exists. Otherwise the first start asks: choose the shared
  data folder (the one with `config.json`, or the folder that holds `data`), or an empty folder
  for a new school. The choice is stored on this PC only, in `local-config.json` in the app's
  local folder (Windows `%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk`, macOS
  `~/Library/Application Support/nl.openbetaonderwijs.maatwerk`, Linux
  `~/.local/share/nl.openbetaonderwijs.maatwerk`). "Over Maatwerk" shows the folder in use and
  offers "Andere map kiezen…" when it was chosen on this PC or lies beside the program; so does
  the error screen when the folder cannot be opened. A chosen folder that is gone (OneDrive
  signed out, renamed) is never created again: the error screen asks to check it or choose
  another.
- Maatwerk converts no older folder: one that Maatwerk 0.47 has not brought up to date is refused
  at the start, with the advice to open it with 0.47 first. How the folder of the old Electron
  app was converted is in `docs/archive/phase-2/cutover-runbook.md`.

## Backup

- **Snapshots:** the first app that starts after the interval writes
  `data\snapshots\<datum tijd>.zip` (default daily; keeps 7 daily, 4 weekly, 12 monthly;
  Beheer > Instellingen). Single files can be restored in Beheer > Gegevenscontrole; restoring
  the whole folder is in [`admin-procedures.md`](admin-procedures.md) section 4.
- **OneDrive version history** is the last resort; keep it on.

## Admins

A new version, admins, PINs and recovery codes, snapshots and restoring:
[`admin-procedures.md`](admin-procedures.md).

## Problems

"Over Maatwerk" (the title top left) > Probleem melden shows where the log files are
(`%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\logs`, 14 days, technical messages only). Send
the log of that day with a description to the admin or the developer.

## Licence and distribution

Maatwerk is licensed under the GNU Affero General Public License, version 3 or (at your option)
any later version (`AGPL-3.0-or-later`, see [`LICENSE`](../LICENSE)).

- **Source:** https://github.com/Open-Beta-Onderwijs/Maatwerk. Every exe states its version and
  build (the version and the commit, e.g. `v1.3.0-86705b01`) under "Over Maatwerk", so the matching
  source can be found by tag or commit.
- **Third-party components:** an overview is in `THIRD_PARTY_LICENSES.md`; the full licence texts
  of everything inside the exe are in `THIRD_PARTY_NOTICES.txt` (generated by `npm run notices`).
- **Distributing the exe:** give `LICENSE` and `THIRD_PARTY_NOTICES.txt` with it (the CI artifact
  contains both) and keep the source link above valid. If you distribute a modified version, you
  must publish its source under the same licence.
- **In the app:** "Over Maatwerk" (startup screen, or the title in the top bar) shows the licence
  notice, the source link, the licence text and the third-party notices to every user.

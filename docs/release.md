# Release process

Maatwerk ships as one portable Windows exe (`tauri build --no-bundle`), no installer. Versions
follow SemVer below 1.0 with release candidates (PLAN section 9, item 9): `0.3.0-rc.1`, then
`0.3.0` at the cutover.

## 0. The master key

Release builds embed the master key (KEK, ADR-0012 item 4), `MAATWERK_MASTER_KEY`: 64 hex
characters (32 bytes). Rules (`crates/maatwerk-core/src/vault/master_key.rs`, `build.rs`):

- **Only release builds read it.** Debug builds, `cargo test` and `npm run dev` use the public
  test key and never read the key or `.env`.
- **Locally:** `.env` in the workspace root (gitignored, as is `.env.*`; only `.env.example`
  with a placeholder is committed). An environment variable of the same name wins over `.env`.
  Create `.env` without printing the key (a BOM is tolerated, but write UTF-8 without one):

  ```powershell
  $b = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  $hex = -join ($b | ForEach-Object { $_.ToString('x2') })
  [IO.File]::WriteAllText("$PWD\.env", "MAATWERK_MASTER_KEY=$hex`n", (New-Object Text.UTF8Encoding $false))
  ```

- **CI:** the repository secret `MAATWERK_MASTER_KEY` (Settings, Secrets and variables,
  Actions), passed only to the packaging step. Without it (fork PRs) the packaging step builds
  with the public test key (`MAATWERK_RELEASE_TEST_KEY=1`) and no package is uploaded. A last
  step removes the workspace crates' release output from `target/` before the cache is saved.
- **A release build without a key fails**, as does a placeholder, a malformed key or the test
  key. The error names the problem, never the value. `MAATWERK_RELEASE_TEST_KEY=1` builds a
  release with the public test key (cargo prints a warning): never give such an exe to a school.
- **Backup:** the key is kept outside GitHub (the maintainer's password manager). A lost key
  loses every school's data; a leaked key needs a new key and a re-encryption (sub-task 6 tools).
- `target/release` holds the key in its build output: never share or upload `target/`.

## 1. Bump the version

The version lives in two places, kept equal:

- `Cargo.toml` `[workspace.package] version` (app, core, CLI; the exe reports it in "Over
  Maatwerk" and in `problem_info`);
- `ui/package.json` `version`.

Then `npm install` (updates `package-lock.json`), `npm run bindings` if commands changed, and
`npm run notices` if dependencies changed. Commit as `chore(release): vX.Y.Z`.

## 2. Gate

The commands in `CLAUDE.md` (fmt, clippy, tests, lint, typecheck, Vitest, `npm run test:e2e`,
`cargo deny`, `npm run licenses`, SPDX). Plus `npm audit --omit=dev` (must be clean) and the
manual checks the release notes promise (`docs/manual-test.md`).

## 3. Merge, tag, build

1. PR into `main`; CI green; merge with a merge commit.
2. Tag the merge commit: `git tag -a vX.Y.Z -m "Maatwerk X.Y.Z"` and `git push origin vX.Y.Z`
   (version tags are pushed only when the user says so).
3. CI runs on the tag (`.github/workflows/ci.yml`, `tags: ['v*']`) and uploads the artifact
   `maatwerk-windows-x64`: `maatwerk.exe` and `maatwerk.exe.sha256` (under `target/release/`
   in the artifact), `LICENSE`,
   `THIRD_PARTY_NOTICES.txt`. The exe's build string is `git describe` (`vX.Y.Z` on the tag).
   The macOS job uploads `maatwerk-macos-universal`: `Maatwerk-macos-universal.dmg` and `.zip`
   (the `.app`), `SHA256SUMS.txt`, `LICENSE`, `THIRD_PARTY_NOTICES.txt`. The app is universal
   (`lipo` shows `x86_64 arm64`) and ad-hoc signed, not notarised (user decision 2026-11-06):
   README "macOS" has the "Toch openen" steps.
   The Linux job uploads `maatwerk-linux-x86_64`: `Maatwerk-linux-x86_64.AppImage`,
   `maatwerk-linux-amd64.deb`, `SHA256SUMS.txt`, `LICENSE`, `THIRD_PARTY_NOTICES.txt` (built
   on Ubuntu 24.04: glibc 2.39 or newer).

## 4. Publish (manual)

1. Download the artifact; check the checksum:
   `(Get-FileHash maatwerk.exe -Algorithm SHA256).Hash.ToLower()` equals the first word of
   `maatwerk.exe.sha256`.
2. Start it once on a copy of the data (`MAATWERK_DATA_DIR`), check "Over Maatwerk" shows the
   version and build.
   On a Mac: open the `.dmg`, drag the app to Applications, allow it once (README "macOS"),
   check "Over Maatwerk" the same way. On Linux: `sha256sum -c SHA256SUMS.txt`, install the
   `.deb` or start the AppImage (README "Linux"), the same check.
3. Create the GitHub release for the tag with the Windows, macOS and Linux files (rename the two
   `SHA256SUMS.txt` to `SHA256SUMS-macos.txt` and `SHA256SUMS-linux.txt`; notes kept in
   `docs/release-notes/<version>.md`) and short Dutch notes for teachers
   (what changed, anything they must do). AGPL: the source link in the app must point at a
   public commit, so never publish an exe built from unpushed code.
4. Distribute as in `docs/cutover-runbook.md` section 4: the exe in the shared folder next to
   `data\`, replacing the previous one; teachers close the app first.

## Rollback

Give the previous release's exe back. A data format change (schema version) makes an older exe
refuse the folder (`unsupported_schema`); such releases say so in the notes and follow the
runbook's backup steps.

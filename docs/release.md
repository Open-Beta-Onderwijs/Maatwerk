# Release process

Maatwerk ships as a portable Windows exe (`tauri build --no-bundle`, no installer), a universal
macOS app (`.dmg` and `.zip`) and Linux packages (AppImage and `.deb`). Versions follow SemVer; a
release candidate is `X.Y.Z-rc.1`.

**When** (decision 251): a release per milestone, not per step. Each step reaches `main` through
a PR (CI green, the user merges with a merge commit) and is tagged `step-M<n>.<k>`; nothing is
released then. When a milestone ends (`docs/process/milestone-closeout.md`), its minor version
`1.x.0` is released with notes in `docs/release-notes/1.x.0.md`. A fix between milestones is
`1.x.y`, from a step branch like any other.

Windows PCs need the WebView2 **Evergreen** Runtime (standard on Windows 10 and 11). A release
exe ignores every `WEBVIEW2_*` variable (decisions 215 and 239, `src-tauri/src/debug_env.rs`),
also `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`: a school with a fixed-version runtime in its own
folder must install the Evergreen one.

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

### Key custody (to fill in by the maintainer)

The facts below are the maintainer's to decide; the blanks (`<FILL IN: ...>`) stay until they
are filled in. Review them at every release and whenever someone joins or leaves.

- [ ] **Holder:** the key is in `<FILL IN: password manager / vault entry name>`, held by
      `<FILL IN: name of the maintainer>`.
- [ ] **Second copy:** a second person can recover the key if the holder is unavailable:
      `<FILL IN: name of the second key holder>`, kept in `<FILL IN: where>` (for example a
      sealed envelope in a safe, or a shared vault). Checked readable on `<FILL IN: date>`.
- [ ] **Who may build releases:** release packages come only from CI on a version tag (the
      repository secret above). A local release build with the key is allowed only for
      `<FILL IN: names>`, and only on `<FILL IN: which machine(s)>`. Everyone with access to the
      repository secret (repository admins) is listed here: `<FILL IN: names>`.
- [ ] **Rotation** (after a leak, or when a holder leaves), in this order:
  1. Make a new key (the PowerShell snippet above) and store it as the holder and second copy
     above; keep the old key until step 5.
  2. For each school's data folder: a full backup, then `maatwerk-cli decrypt <data> <plain>`
     with the old key and `maatwerk-cli encrypt <plain> <new-data>` with the new key
     (`--env <file>` picks the key file). `validate-data` on the result. `snapshots/` is not
     carried over (the backup keeps it, readable with the old key only). Delete `<plain>`
     securely afterwards: it holds student data unencrypted.
  3. Replace the repository secret `MAATWERK_MASTER_KEY` and the local `.env` files of the
     people allowed to build.
  4. Release a new version (sections 1-4); the school switches exe and data folder at the same
     moment (teachers close the app first): an exe with the new key does not open data under
     the old key, and the other way round.
  5. Delete the old key everywhere once every school runs on the new key. Record the date:
     `<FILL IN: date of the last rotation>`.

## 1. Release notes and version

There is no separate release PR (M3 decision 30): the version and the notes are the last sub-task of
the milestone's last step, and the tag goes on that step's merge commit.

The version lives in two places, kept equal:

- `Cargo.toml` `[workspace.package] version` (app, core, CLI; the exe reports it in "Over
  Maatwerk" and in `problem_info`). The build label in "Over Maatwerk" is this version and the
  commit, `v1.3.0-86705b01` (`ui/vite.config.ts`);
- `ui/package.json` `version`.

Then `npm install` (updates `package-lock.json`), `npm run bindings` if commands changed, and
`npm run notices` if dependencies changed.

Write `docs/release-notes/X.Y.Z.md`: short Dutch notes for teachers (what changed in the
milestone, anything they must do; the SignPath line once Windows is signed). CI puts this file
in the draft release, and the tag build fails without it. Set the date of the version's section in
`ui/src/changelog/wat-is-nieuw.md` ("Nieuw in deze versie") to the real day of the release: it is
part of the app, so it has to be on the branch before the merge that gets the tag. Commit these as
`chore(release): vX.Y.Z` on the milestone's last step branch. A fix `1.x.y` between milestones does the
same on its own step branch.

## 2. Gate

The commands in `CLAUDE.md` (fmt, clippy, tests, lint, typecheck, Vitest, `cargo deny`,
`npm run licenses`, `npm run notices`, SPDX). Plus `npm run test:e2e`, `npm run knip`,
`npm audit --omit=dev` (must be clean; CI runs these too) and the manual checks the release
notes promise (`docs/manual-test.md`).

For a release, `docs/manual-test.md` starts with a short list of at most ten tests that only the
real app on real data can show (numbers, older versions, two PCs). The user answers per id; the
rest is optional.

## 3. Merge, tag, build

1. Before the push that opens the PR, ask the user for the day of the release and set it in
   `wat-is-nieuw.md`. If the day moves after CI is green, ask: a new run, or keep the date.
   PR into `main`; CI green (the required check `CI result`); the user merges with a merge
   commit.
2. Wait until the CI run of `main` on that merge commit is **green**: its packages become the
   release. When a job failed or got no runner, "Re-run failed jobs" on that run is enough.
   Merge nothing else before the tag: a newer push to `main` cancels a run that is still going.
   `node tools/release-packages.mjs vX.Y.Z <merge sha> Open-Beta-Onderwijs/Maatwerk` says beforehand
   whether the tag will take them (read-only; needs `gh`).
3. Before the tag, ask the user for the result per id of the short list of manual tests (section 2).
   "Later" is fine and does not block the release: write it down as "no result reported", never as
   passed, and put the ids in the `ROADMAP.md` intake.
4. Tag the merge commit: `git tag -a vX.Y.Z -m "Maatwerk X.Y.Z"` and `git push origin vX.Y.Z`
   (version tags are pushed only when the user says so).
5. CI runs on the tag (`.github/workflows/ci.yml`, `tags: ['v*']`). The job **Packages of the main
   run** (`tools/release-packages.mjs`, M3 decision 75) first checks that the tag is the version in
   `Cargo.toml`, and fails when it is not. Then it looks for the CI run of the push to `main` on exactly
   this commit:
   - **fully green, with its three packages:** the OS jobs are skipped and the release takes those
     packages;
   - **anything else** (no such run, still running, a red or cancelled job, a package that is gone):
     the three OS jobs build and test in the tag's run, and the notice on the run says why;
   - **signing secrets are set** ("Code signing" below): always the second way, because signing happens
     in the tag's run.

   Packages of a run are kept for 90 days, the repository's setting and GitHub's maximum here.
   Then, once the policy job is green too, the job **Draft release** checks the checksums and
   creates a **draft** GitHub release for the tag (title `Maatwerk X.Y.Z`, notes from
   `docs/release-notes/X.Y.Z.md`, a pre-release for `-rc` versions) with the files below.

   No draft and a red policy job: `cargo deny` and `npm audit` read live advisory lists, so the job can
   fail on a commit that was green on `main`. After a network or runner fault, "Re-run failed jobs"
   is enough. A real advisory needs a fix on `main` and a new version with its own tag.

   | File                                                         | From                                                               |
   | ------------------------------------------------------------ | ------------------------------------------------------------------ |
   | `maatwerk.exe`, `maatwerk.exe.sha256`                        | Windows job (`maatwerk-windows-x64`)                               |
   | `Maatwerk-macos-universal.dmg` and `.zip`                    | macOS job (`maatwerk-macos-universal`), universal (`x86_64 arm64`) |
   | `Maatwerk-linux-x86_64.AppImage`, `maatwerk-linux-amd64.deb` | Linux job (`maatwerk-linux-x86_64`), Ubuntu 24.04: glibc 2.39+     |
   | `SHA256SUMS-macos.txt`, `SHA256SUMS-linux.txt`               | the two jobs' `SHA256SUMS.txt`, renamed                            |
   | `LICENSE`, `THIRD_PARTY_NOTICES.txt`                         | the Windows artifact (the repository's files at the tag)           |

   Without the master key secret no artifacts are uploaded and the draft job fails. The macOS
   app is ad-hoc signed, not notarised (user decision 2026-11-06; `docs/install.md` "macOS" has the "Toch
   openen" steps); with the signing secrets the tag build is signed and notarised instead
   ("Code signing" below), the Windows exe likewise.

What CI runs when (decision 253): a push to a `step/**` branch runs the policy job and the
Windows job without packaging; a PR and `main` run the policy job and all three OS jobs with
packaging; a `v*` tag runs the policy job, and the OS jobs only when there are no packages to take
(item 4 above). A change that touches only documentation (`docs/` except the folders the
app or tests read, and top-level Markdown) skips the build jobs; the job "Changes and docs"
(SPDX, Prettier, links) always runs, and "CI result" sums up the rest for branch protection.

## 4. Publish (manual)

The draft is visible only to maintainers until it is published.

1. Download the files from the draft; check the checksums:
   `(Get-FileHash maatwerk.exe -Algorithm SHA256).Hash.ToLower()` equals the first word of
   `maatwerk.exe.sha256`; on Linux `sha256sum -c SHA256SUMS-linux.txt`.
   Also check that `CI result` of the tag run is green.
2. Start it once on a copy of the data (`MAATWERK_DATA_DIR`), check "Over Maatwerk" shows the
   version and build (`vX.Y.Z-<commit>`, the commit of the tag).
   On a Mac: open the `.dmg`, drag the app to Applications, allow it once (`docs/install.md` "macOS"),
   check "Over Maatwerk" the same way. On Linux: install the `.deb` or start the AppImage
   (`docs/install.md` "Linux"), the same check.
3. Read the notes in the draft once more, then **Publish release**. AGPL: the source link in
   the app must point at a public commit, so never publish an exe built from unpushed code.
4. Distribute as in `docs/admin-procedures.md` section 1: the exe in the shared folder next to
   `data\`, replacing the previous one; teachers close the app first.
5. The online demo needs nothing: `.github/workflows/pages.yml` rebuilds it on every push to
   `main` (the README's "Probeer de demo" link, `/<repo>/demo/` on GitHub Pages). After a
   template change, run `npm run demo:renders` before the merge so its PDFs match; after a UI
   change, `npm run readme:shots`.

## Code signing (decisions 87 and 213)

1.0 ships unsigned on Windows and ad-hoc signed on macOS. The build is signing-ready (step
55a): CI signs and notarises only on a version tag whose run has the secrets below, so turning
signing on is buying, applying and adding secrets, not changing code. Without the secrets the
build is as before. Facts checked 2026-12-12; prices and rules change, so check the linked
pages before paying.

**Chosen (decision 213):** an individual Apple Developer account and Windows route B
(SignPath Foundation). Switching later (to an organisation, or to route A or C) is new secrets
and, for A or C, one more CI step; see "Switching" below.

Two rules for everything below:

- **Secrets go into GitHub** (Settings, Secrets and variables, Actions) **and the password
  manager**, never into chat, the repo, `.env` committed or an issue. The secret names below are
  the proposed ones; the build preparation uses exactly these.
- **Since 1 March 2026 a code signing certificate is valid for at most 460 days** (CA/Browser
  Forum ballot CSC-31), so a Windows certificate is renewed about every year. Apple's Developer
  ID certificate is valid for 5 years.

### macOS (start first: enrolment takes days)

1. **Choose the account type.** _Individual_: only an Apple Account with two-factor
   authentication and an ID check; macOS shows your own name as the developer. _Organisation_
   (for example Open Beta Onderwijs): needs a legal entity (KvK registration) and a D-U-N-S
   number (free from Dun & Bradstreet, can take up to two weeks); macOS shows the organisation
   name. Changing from individual to organisation later is possible but goes through Apple
   support.
2. **Enrol in the Apple Developer Program**: <https://developer.apple.com/programs/enroll/>,
   EUR 99 a year. Wait for the acceptance mail.
3. **Create a Developer ID Application certificate** (only the Account Holder can): on a Mac,
   Keychain Access, Certificate Assistant, "Request a Certificate From a Certificate
   Authority" (saved to disk), then <https://developer.apple.com/account/resources/certificates>,
   "+", **Developer ID Application**, upload the request, download the `.cer` and double-click
   it. Export certificate and private key together from Keychain Access as a `.p12` with a
   strong password. Not "Apple Development", not "Mac App Distribution".
4. **Create an App Store Connect API key for notarisation**: App Store Connect, Users and
   Access, Integrations, App Store Connect API, Team Keys, "+", access **Developer**. Download
   `AuthKey_<KEYID>.p8` (Apple allows this only once) and note the **Key ID** and the
   **Issuer ID** (above the table).
5. **Hand over as GitHub secrets:**

   | Secret                       | Value                                                                 |
   | ---------------------------- | --------------------------------------------------------------------- |
   | `APPLE_CERTIFICATE`          | the `.p12` as base64 (`base64 -i cert.p12 \| pbcopy`)                 |
   | `APPLE_CERTIFICATE_PASSWORD` | the `.p12` password                                                   |
   | `APPLE_SIGNING_IDENTITY`     | the certificate's name, `Developer ID Application: <Name> (<TEAMID>)` |
   | `APPLE_API_KEY`              | the Key ID                                                            |
   | `APPLE_API_ISSUER`           | the Issuer ID                                                         |
   | `APPLE_API_KEY_P8`           | the `.p8` file as base64 (`base64 -i AuthKey_<KEYID>.p8 \| pbcopy`)   |

   What the tag build then does (`.github/workflows/ci.yml`, macOS job): Tauri imports the
   `.p12` into a temporary keychain, signs the app with the hardened runtime and
   `src-tauri/entitlements.plist` (empty on purpose, see its comment), notarises it with the
   API key and staples the ticket; the `.dmg` holds the stapled app. The job fails unless
   `codesign --verify --deep --strict`, the Developer ID authority, the runtime flag,
   `stapler validate` and `spctl --assess` all pass. The "Toch openen" steps in `docs/install.md` go
   away for signed releases.

### Windows (choose a route first)

Maatwerk ships a portable exe, so only `maatwerk.exe` itself is signed (`signtool` with a
timestamp; no installer). No route gives instant SmartScreen reputation any more (EV
certificates lost that in 2024): the first downloads of a newly signed exe can still show
"Windows heeft uw pc beschermd" until reputation builds up. Signing still shows a verified
publisher instead of "Onbekende uitgever" and lets that reputation build.

| Route                                                                                           | Who can use it                                                                                                                              | Cost                                                                            | Publisher shown               | Signs in CI                                                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------ |
| **A. Azure Artifact Signing** (formerly Trusted Signing)                                        | organisations in the EU, UK, US, Canada; **individuals only in the US and Canada**                                                          | Basic about USD 10 a month (5,000 signatures), paid Azure subscription required | the organisation              | yes (GitHub Action, no hardware)                                               |
| **B. SignPath Foundation** (<https://signpath.org>)                                             | open-source projects (OSI licence: AGPL is), public repo, fully automated build, MFA for everyone with access; they must accept the project | free                                                                            | "SignPath Foundation"         | yes (GitHub Action; the release notes carry their attribution line)            |
| **C. OV certificate from a CA**, for example Certum Open Source Code Signing or SSL.com eSigner | individuals and organisations                                                                                                               | from about EUR 70 a year (Certum open source) to a few hundred; renewed yearly  | your name or the organisation | only with a cloud key that has an automatable API (eSigner); else a local step |

Since 2023 an OV private key must live on a hardware token or a cloud HSM, so a `.pfx` file in
a secret is no longer possible.

**What to do per route:**

- **A (if Open Beta Onderwijs is a registered organisation):** create a pay-as-you-go Azure
  subscription; create an Artifact Signing account (region West Europe); request identity
  validation for the organisation (KvK details, takes days); create a certificate profile of
  type **Public Trust**; create an app registration and give it the "Certificate Profile
  Signer" role on the account. Hand over `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`,
  `AZURE_CLIENT_SECRET` (or set up GitHub OIDC federation instead of a secret: preferred),
  `AZURE_SIGNING_ENDPOINT` (for example `https://weu.codesigning.azure.net`),
  `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`.
- **B (chosen):**
  1. Turn on two-factor authentication on GitHub for every account with write access.
  2. Apply at <https://signpath.org> with the repository link and the code signing policy,
     `docs/code-signing-policy.md` (link it from the README when they ask).
  3. Once accepted, in SignPath: connect the GitHub repository as a trusted build system,
     create the project, and give it this artifact configuration (the CI artifact is a zip
     with `maatwerk.exe` at its root):

     ```xml
     <?xml version="1.0" encoding="utf-8"?>
     <artifact-configuration xmlns="http://signpath.io/artifact-configuration/v1">
       <zip-file>
         <pe-file path="maatwerk.exe">
           <authenticode-sign />
         </pe-file>
       </zip-file>
     </artifact-configuration>
     ```

     Use the `release-signing` policy (manual approval by you). Create an API token for a
     CI user that may submit to that policy.

  4. Hand over `SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`,
     `SIGNPATH_SIGNING_POLICY_SLUG`.

  What the tag build then does (Windows job): uploads the unsigned exe as a one-day artifact,
  submits it to SignPath, waits up to an hour for your approval in SignPath, puts the signed
  exe in place, fails unless `Get-AuthenticodeSignature` says Valid with a timestamp, and only
  then computes the checksum. Each release's notes carry the line "Free code signing provided
  by SignPath.io, certificate by SignPath Foundation".

- **C:** buy the certificate, pass the CA's identity check (passport, for an organisation the
  KvK extract), activate the cloud key. With an automatable cloud key, hand over the vendor's
  API credentials; otherwise signing is a manual step on your Windows machine before
  publishing (section 4), which the build preparation documents.

### Switching

- **Apple, individual to organisation:** Apple Developer Support converts the membership
  (KvK registration and D-U-N-S number needed then). Create a new Developer ID Application
  certificate and replace `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` and
  `APPLE_SIGNING_IDENTITY`. No code change; notarised apps already shipped stay valid.
- **Windows, to route A or C:** add a signing step for the route (Azure's
  `azure/artifact-signing-action`, or `signtool` with the vendor's cloud key) under its own
  `WINDOWS_SIGNING` value, add its secrets and remove the SignPath ones. Exes already shipped
  stay valid (timestamped). The publisher name changes and SmartScreen reputation starts again
  for the new certificate.

### Checking a signed release by hand

- Windows (PowerShell): `Get-AuthenticodeSignature .\maatwerk.exe | Format-List` shows
  Status Valid, the signer and the timestamper; Properties, Digital Signatures in Explorer
  shows the same.
- macOS: `codesign --verify --deep --strict --verbose=2 Maatwerk.app`,
  `spctl --assess --type execute --verbose=2 Maatwerk.app` (says "Notarized Developer ID"),
  `xcrun stapler validate Maatwerk.app`.

### Linux

Nothing to buy. The `SHA256SUMS.txt` files stay; a GPG signature over them is optional and
not planned yet.

## Rollback

Give the previous release's exe back. A data format change (schema version) makes an older exe
refuse the folder (`unsupported_schema`); such releases say so in the notes and follow the
runbook's backup steps.

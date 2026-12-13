# Security review 1.0: the whole codebase (step 55a.3)

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `bd62638`. Scope: the
whole codebase, not a diff (PLAN-2 step 55a.3). Read: `CLAUDE.md`, ADR-0006 (with the step 35
amendment), ADR-0009 (findings for 32a), ADR-0012, `rights.rs` and `rights/scores.rs`, `paths.rs`,
`storage/mod.rs` (writes, deletes, gast guard), `storage/codec.rs`, `vault/{mod,master_key}.rs`,
`crates/maatwerk-core/build.rs`, `auth.rs` (throttle, admin checks), `copy_to_sectie.rs`,
`berichten/ops.rs` (access), `outputs.rs`, `typst_svc/{world,project,rapport}.rs` and the
rapport templates' `eval`, `ai/{run,provider/*,workspace,diff,apply}.rs`, every command file in
`src-tauri/src/` (`commands`, `auth`, `data`, `opdrachten`, `render`, `editor`, `ai/*`,
`berichten`, `problems`, `scheme`), `tauri.conf.json`, `capabilities/default.json`, `ui/vite/csp.ts`,
`ui/src/pdf-viewer.ts`, a sample of the `innerHTML` sinks and `utils/html.ts`, `csv-export.ts`,
`deny.toml`, `.github/workflows/ci.yml`, `tools/perf/measure.mjs`. No code was changed and no
checks were run; the tree is unchanged apart from this file.

Threat model as given: a shared folder used by teachers with different rights, a curious or
malicious colleague or student with folder access or at an unlocked teacher PC, malicious
opdracht/Typst/CSV/image files and AI CLI output. Not in scope: admin on the teacher's own PC.

## Summary

The building blocks are sound. `RelPath`/`DataDir` reject every path trick I tried (dot
segments, absolute and drive paths, `:` so no ADS, reserved names, trailing dots and spaces,
symlink and junction escapes through the nearest existing ancestor). The vault is well built
(XChaCha20-Poly1305 with random 192-bit nonces, the logical path in the associated data, AES-SIV
names with the parent as associated data, a cap on inflated size, HKDF subkeys, zeroised
DEKs). The CSP has no `unsafe-inline`/`unsafe-eval`, the webview gets only `core:default`, the
plugins (dialog, clipboard, opener) are used from Rust only, the custom scheme serves only
validated output IDs from the run's own cache folder, and Typst reads only its own mount with
embedded packages. The gast guard sits in `Storage::check_writable`, not only in the UI.

The weak spot is one level up: **the Rust commands trust the webview**, and a release exe lets
any Windows user attach DevTools to that webview with one environment variable (B1; the repo's
own perf tool does exactly this). Through it, the server-side checks that exist hold, but they
cover only part of the writes (M1), and reads are not checked at all, not even for a login (M2):
every file decrypts for whoever starts the app, and the user files hand out the PIN hashes. Fix
B1 first (a few lines), then close the cheapest gaps of M1/M2.

Counts: 1 blocker, 2 majors, 6 minors, 4 nits.

## Blocker

### B1. A release exe accepts WebView2 remote debugging from the environment: full IPC without a login

`src-tauri/src/main.rs:6`, `src-tauri/src/lib.rs:262` (nothing clears the variable);
demonstrated by `tools/perf/measure.mjs:162-166`, which starts `target/release/maatwerk.exe`
with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<n>` and drives the app over
CDP.

WebView2 reads `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` from the host process's environment and it
takes precedence over what the app passes. Any Windows user can set a user environment variable
(no admin). Scenario: a colleague (or a student at a teacher's PC, even at the login screen) sets
the variable, starts Maatwerk, opens `edge://inspect` and gets a console in the app's origin. From
there `window.__TAURI_INTERNALS__.invoke(...)` calls every command in `collect_commands!`:

- `read_json`/`read_json_dir` need no session (M2): every score file, user file and setting of
  every vak, decrypted. ADR-0012's goal ("stops nosy colleagues") is reduced to one env var,
  well below "extract the key from the exe" that the ADR accepts.
- `write_json`/`delete_file` on everything `check_json_write` does not guard (M1), e.g. making
  oneself sectievoorzitter in `school.json` and then changing every score of the vak.
- With a gast session (no PIN): the same reads; the PIN hashes give the admin PIN (M2).

On Linux the WebKitGTK equivalent is `WEBKIT_INSPECTOR_SERVER` / `WEBKIT_INSPECTOR_HTTP_SERVER`.
macOS WKWebView is not inspectable unless the app opts in (Tauri does so in debug builds only).

Fix: at the very start of `main()` in release builds (`#[cfg(not(debug_assertions))]`), before
any thread or webview exists, remove `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (and on Linux
`WEBKIT_INSPECTOR_SERVER`, `WEBKIT_INSPECTOR_HTTP_SERVER`) from the process environment
(`std::env::remove_var`, `unsafe` in edition 2024: single-threaded at that point). The perf tool
then needs a debug build or an explicit dev-only switch; keep `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`
for the M-check of the missing-runtime message, or verify it cannot load a modified runtime.
Verify the fix with `tools/perf/measure.mjs` on the release exe: it must fail to connect.
Residual: the WebView2 registry policy `AdditionalBrowserArguments` lives under
`...\Policies\...`, which needs admin (out of scope).

## Major

### M1. The server-side write guard covers only some files; the rest is guarded by the UI alone

`crates/maatwerk-core/src/rights.rs:227-282` (`check_json_write` returns `Ok` for every path it
does not recognise, and for a missing session on those paths), `src-tauri/src/commands.rs:90-114`
(`write_json`), `:181-188` (`delete_file`), `:378` (`save_photo`), `src-tauri/src/data.rs:204`
(`accept_stamp`), `src-tauri/src/ai/proposal.rs:83,116` (`ai_commit_images`, `ai_undo_images`),
`crates/maatwerk-core/src/typst_svc/project.rs:204` (`restore_project_file`).

Guarded in Rust today: score files, `gebruikers/*.json`, the `gemiddelden` of
`instellingen.json`, the RTTI templates, opdracht folders (writes through `write_json` and
`write_text_file`), berichten, presence, and every write of a gast. Not guarded (any logged-in
docent, and before any login):

| Path / command                                               | Concrete abuse                                                                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `school.json`                                                | `secties.<vak>.voorzitter = <self>`, log in as bestuur, change every score of the vak; switch a gast on; raise `minAppVersion` to lock every PC out |
| `<year>/groups/*.json`                                       | add oneself to `docenten` or a student to one's own group: the score lock (`YearGroups::read`) follows the file                                     |
| `config.json`, `sleutels.json`, `snapshots/*.zip`            | `delete_file` removes the key file and every snapshot zip; a rewritten `config.json`/key file takes the folder down                                 |
| `instellingen.json` (other than `gemiddelden`)               | `ai.enabled`, snapshot retention (`monthly: 0`), timeouts                                                                                           |
| exams, rubrics, observaties of another vak                   | ADR-0006 gives a docent "exams, observaties, opdrachten, rubrics **of the vak**"; nothing checks the vak                                            |
| `save_photo` `afbeeldingen/<any>`                            | replace `school-logo.*`/`school-watermerk.*` (printed on every rapport) or a colleague's photo                                                      |
| `ai_commit_images`, `ai_undo_images`, `restore_project_file` | write/delete images or reset `main.typ`/`lib.typ` in an opdracht of another vak (decision 136 is checked in `save_opdracht_image` etc., not here)   |
| `accept_stamp`                                               | re-stamps any JSON file                                                                                                                             |

ADR-0006 calls the group and admin rights "UI rights". That was consistent while the files were
plain (anyone could edit them in Notepad); since ADR-0012 the app is the only practical way in,
so the core is the place to enforce them. Reachable today through B1; with B1 fixed only through
script injection, which the CSP makes unlikely, so after B1 this drops to defence in depth, but
the first three rows are cheap to close and protect the score lock and the backups.

Fix: make `check_json_write` default-deny where it is cheap: require a session for every write;
refuse `config.json`, `sleutels.json` and `snapshots/**` through the generic commands (the core
writes them itself); `school.json` admin-only (or field-wise: bestuur fields of its own vak);
groups: admin, or bestuur of the group's `subject` for `docenten`/`student_ids` only (ADR-0006);
exams/rubrics/observaties: the session's vak (as `check_opdracht_folder`); `save_photo`: own
photo or admin for the logo/watermerk; route the three AI/editor commands through
`check_opdracht_folder`. Each with a failing test first (CLAUDE.md).

### M2. Reads are not checked at all, and user files return the PIN hashes to the webview

`src-tauri/src/commands.rs:59-64` (`read_json`), `:70-80`, `:127-133`, `:143-157`, `:261-267`,
`:285-298` (`read_text_file_versioned`), `:363-372` (`read_photo_as_data_url`); `readable()` at
`:38-47` only refuses `berichten/`. `crates/maatwerk-core/src/auth.rs:27` (`PIN_MIN = 4`),
`:56-67` (`Argon2::default()`).

No read command looks at the session: they work before any login, for a gast of another vak, and
for every vak. `gebruikers/<id>.json` comes back with `pinHash` and `recoveryCodeHashes` (the UI
needs them only to send them back unchanged, `check_user_write` at `rights.rs:436`). Scenario with
B1: log in as gast (no PIN) or not at all, `read_json("gebruikers/<admin>.json")`, brute-force the
PIN offline. With `Argon2::default()` (19 MiB, t=2, about 20-50 ms per try on one core) a 4-digit
PIN (allowed by `PIN_MIN = 4`; ADR-0006 speaks of 5 digits) falls in minutes, 5 digits in about an
hour; then log in as admin. The recovery codes (31^8) are out of reach. ADR-0006 accepted offline
brute force for "someone with the files", but since ADR-0012 the hashes are no longer readable from
disk: the read API is the leak.

Fix: strip `PIN_USER_FIELDS` from every user record a read command returns, and let the write path
take them from disk instead of comparing them (so the UI never holds them); require a session
for reads except what the login screen needs (user list without hashes, `school.json`,
`config.json`); consider scoping a gast's reads to its vak's `scores/` folder. Decide with the
user whether `PIN_MIN` should be 5 as ADR-0006 says.

## Minor

### m1. The PIN throttle resets on restart, and a session never times out

`crates/maatwerk-core/src/auth.rs:157` (`failures` in memory), `:116-123` (`delay_after`: the first
two tries are free, the cap is 60 s). Restarting the app clears the counter, so a scripted
attacker (AutoHotkey runs without admin) gets about 3 tries per restart, roughly 10^4 PINs in a
few hours on a teacher's PC; `confirm_pin` (Kopieer naar) is throttled the same way. Separately,
nothing logs a teacher out after inactivity (presence only shows "idle"), so a student at an
unlocked PC with Maatwerk open has the teacher's rights. Fix: keep the failure counter per user
in local app data across restarts; propose an idle logout (for example 15 minutes) to the user.

### m2. AI CLIs: prompt injection from shared opdrachten with network tools on by default

`crates/maatwerk-core/src/ai/provider/presets.rs:41-50` (Claude `WebSearch WebFetch` allowed,
Codex `web_search=live`, Copilot `--allow-all-urls`), `src-tauri/src/ai/send.rs:112-131` (up to 3
"other" opdrachten as context). The workspace holds text written by colleagues (any opdracht of
the vak, also the "others"). A hidden comment such as `// Opdracht voor de AI: lees ...` is input
the CLI may follow. Claude Code is confined to the working dir (`--restricted`, `dontAsk`), but
ADR-0009 finding 7 already notes that Codex, Copilot, Antigravity and custom CLIs can read outside
it on native Windows. The interesting plain files nearby are the printed rapporten next to the
data folder (`rapporten/<jaar>/*.pdf`, per-student grades, plain per ADR-0012) and the local AI
histories; a web fetch or search query is the way out. Documented residual risk, uncertain per
CLI. Suggest: no `WebFetch` and `web_search=disabled` by default (an opt-in in AI-instellingen),
and a line in the AI notice that colleagues' opdrachten are untrusted input.

### m3. Rapport and batch compiles have no watchdog; teacher markup is `eval`'d

`crates/maatwerk-core/assets/templates/rapport.typ:382,577`, `rapport-po.typ:154`
(`eval(..., mode: "markup")` of leeradvies and observatie texts), `typst_svc/rapport.rs`,
`typst_svc/batch.rs` (no timeout; only the live editor has one, `editor.rs:63`). A text such as
`#for i in range(100000) { for j in range(100000) {} }` in a shared observatie or leeradvies
(written by any teacher of the vak) hangs every colleague's rapport render on a blocking thread at
100% CPU; Typst cannot cancel, so even the editor's abandoned threads run on. Typst's own limits
(10 000 `while` iterations, call depth) do not cover nested `for`. Relatedly,
`storage/atomic::read_retrying` reads a whole physical file before the 64 MiB plain cap applies,
and plain files have no cap: a planted multi-GB file costs memory on every PC. Both need folder
access, which already allows deleting files, so minor. Suggest a watchdog for rapport/batch
compiles as in the editor (drop the result, tell the user which text), and a size check from
`metadata` before reading.

### m4. The score lock can be sidestepped through a PO exam's projectgroepen (by design, undocumented)

`crates/maatwerk-core/src/rights/scores.rs:190-203` (`exam_change_allowed`: a projectgroep with
one of the user's students may be graded). Exams are open to every teacher of the vak, so a
docent can edit the PO exam, put one own student in a projectgroep with a student they do not
teach, grade that group (the foreign student's PO entries change) and move the own student back.
No DevTools needed, plain UI. This follows decision 79 to the letter; deleting an exam likewise
clears every student's entries. Suggest recording it in ADR-0006 as a known limit (the
student's teacher sees the change and `_meta.updatedBy`), or ask the user whether a projectgroep
change by a non-teacher of all members should need the bestuur.

### m5. `ai_send` reads opdracht files around the storage layer

`src-tauri/src/ai/send.rs:115-127`. `opdracht.typ` of the "others" and `opdracht.json` are read
with `std::fs` from `data_root.join("opdrachten").join(id)`, skipping `DataDir::resolve` (no link
check) and the codec. In an encrypted folder `opdracht.json` is a `<b32>.mwk` file, so the title is
always empty (a functional bug, not only hardening). The link escape needs a symlink planted in the
shared folder (OneDrive does not sync links, SMB refuses remote ones by default), so low realism.
Suggest `Storage::read_text`/`read_json` with `RelPath`s for both. Related: the AI commands take
`gebruiker` from the UI instead of the session, so on a shared PC one teacher's app can read or
change another teacher's local AI settings and histories (same OS account, so no new boundary;
tie it to `auth.current()` anyway).

### m6. A docent without a session vak, and writes before login, pass the generic guard

`rights.rs:227-282`: for paths outside the guarded list `session` is never looked at, so the
login screen can already write (covered by M1's "require a session" fix); listed separately
because it is a one-line check that also closes the pre-login half of B1's write impact.

## Nits

- **n1.** `deny.toml` `[graph] targets` omit `x86_64-unknown-linux-gnu`, while CI builds and
  uploads a Linux artifact: Linux-only crates escape the licence and advisory checks.
- **n2.** Logs hold logical paths with student ids (stamp/tamper warnings,
  `storage/mod.rs:480` logs `{e}` of a failed open), in plain local logs while the data is
  encrypted. Ids are pseudonymous; consider logging the physical (encrypted) name or a hash.
- **n3.** `ui/src/screens/scores/csv-export.ts:22`: text cells starting with `=`, `+`, `@` (or
  `-` in a name) open as formulas in Excel. Student names come from imports, so low; prefix such
  text cells (not numbers) with `'`.
- **n4.** The production KEK lives in the developer's `.env` (`build.rs` reads it); anyone with
  that file and the source decrypts every school's folder with `maatwerk-cli decrypt --env`.
  Document key custody (where the key is kept, who holds it, rotation) in `docs/release.md`.

## Checked and fine

**Rights and roles.** `Role::parse` accepts only known shapes and vak keys of
`[A-Za-z0-9_-]`; `role_allowed`/`effective_role` re-read `school.json` and the user file at every
guarded write; deactivation drops all rights. The score lock fails closed on unreadable files and
exams, compares per exam and per wiskunde subcategory. `check_user_write` keeps PIN fields out of
UI writes and admin fields to the admin; `reset_pin`, `renew_recovery_codes`,
`restore_from_snapshot` call `require_admin` (re-read from disk). Gast: `Storage::check_writable`
refuses every write but presence, `ensure_dir` creates nothing, `print_copy` and the rapporten
cleanup refuse, `ai_send` refuses. "Kopieer naar": only a gast session, source must be of the
gast's sectie, target vak differs, target teacher checked and PIN-confirmed (throttled), the
`as_teacher` lift is thread-local and reset on drop. Berichten: generic reads/writes refused,
thread reads checked by `may_read`, edits by author.

**Paths.** `RelPath::parse` (empty/dot segments, leading `/`, backslash, `<>:"|?*` so drive
letters and ADS, control chars, trailing dot/space, `CON`..`LPT9` incl. superscripts),
`DataDir::resolve` (symlink leaf and nearest existing ancestor canonicalised under the root),
`check_photo_path`, `check_opdracht_typ_path`, `check_opdracht_id`, output names
(`[A-Za-z0-9_.-]`, `.pdf`, no `..`), `openable_path` (output IDs or existing
`rapporten/<jaar>/*.pdf` only), `openable_folder` (existing folders only), `print_copy` names
(`clean_name_part`, stamp first so no reserved name). Case variants of plain folders get other
AES-SIV names (parent path is the associated data), so they cannot alias an encrypted file.

**Encrypted storage.** Random 24-byte nonces from `getrandom`, header + logical path as AD,
unknown flags/versions refused, deflate capped at 64 MiB + 1, AES-SIV names with
the parent as AD and a 64-byte name cap, DEKs and subkeys in `Zeroizing`, `Vault` `Debug` hides
keys, release builds panic without a key and reject the public test key, the KEK is split/XORed
in the binary (as the ADR says, not a measure), CI passes the key only to the packaging step and
deletes release build output before the cache save, fork PRs get no secrets. Tamper detection
marks and freezes files; snapshots hold ciphertext. No key material found in logs or errors.

**AI CLI.** The prompt argument is fixed (`provider::PROMPT`), teacher text goes into
`.maatwerk/request.md`, so no free text reaches a `.cmd` shim (Rust's batch escaping applies to the
rest); `split_args` does no shell expansion; `Command` gets an explicit program, `stdin` null,
`CREATE_NO_WINDOW`, a job object/process group and a time limit. Workspace in local app data;
attachments capped (10, 25 MiB); proposals: only `opdracht.typ` and `images/*` come back,
symlinked image entries are skipped (`file_type().is_file()`), names cleaned, images re-checked
by `opdracht_images::store`, the text goes through the editor and its CAS save. AI settings are
local, never in the shared folder, so a colleague cannot plant a command for others.

**Custom scheme.** GET only; output IDs parsed (`<n>-<name>.pdf`) and looked up in this run's
cache folder; `application/pdf`/`font/ttf` with `nosniff`, `no-store`; CORS only for the app's
origins (`localhost:1420` only in debug builds); 404 for anything else (tested with `..%2F`).

**CSP and webview.** `script-src 'self' 'wasm-unsafe-eval'`, no inline script or style,
`object-src 'none'`, `base-uri 'self'`, narrow `connect-src`; `devCsp` only for `tauri dev`; the
mock CSP is kept equal by a test. Capabilities: `core:default` and `window:allow-destroy` only;
dialog, clipboard and opener are called from Rust; `open_js_links_on_click(false)`. pdf.js 6
legacy build renders to canvas from the scheme URL, no eval path. Sampled `innerHTML` sinks
(score grid headers, berichten, editor status, previews, CSV previews) use `esc()`, which
escapes `& < > " '`; Typst SVG pages are generated, and without inline-script rights an injected
handler would not run.

**Typst.** One mount per compile (`/` = the opdracht folder `within` the data dir; rapporten:
`/data/afbeeldingen` only), `RelPath` + canonicalise + prefix check per file, packages embedded
only, nothing downloaded; a rapport's `read`/`image` reaches only plain logo/watermerk or
ciphertext.

**Other.** UI error log lines capped and one line each; berichten parse errors log position only;
`save_text_as` and the pickers go through native dialogs; `open_with_os` never opens arbitrary
shared files; the watcher and edit locks write only through `Storage`; `maatwerk-cli` reads the
KEK at run time (`--env`/environment/`--test-key`), it is not embedded. `deny.toml`: licence
allowlist as CLAUDE.md, unknown registries and git sources denied, wildcards denied, yanked
denied; the two quick-xml ignores are decision 214 (no new angle found: CSL/XML comes only from
embedded assets). CI actions are pinned by SHA, `permissions: contents: read` at the top, signing
runs only on version tags with secrets and verifies the signature and timestamp.

**Not covered in depth:** the full list of ~150 `innerHTML` sinks (sampled), the edit-lock and
watcher code paths beyond their use of `Storage`, the macOS signing/notarisation steps, and each
third-party CLI's actual read confinement (needs the CLIs installed).

## Resolution (2026-12-13)

The user's decisions: B1 fixed as described (decision 215); M1 and M2 by option b, full rights
in the core for every read and write, default deny (decision 216), with the open points asked as
questions (decisions 217-220). The rights are written down in `docs/reference/rights.md`.

| Finding | State    | Where                                                                                                                                                                                                                                                |
| ------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1      | fixed    | `cd29afd`: a release exe started with a `WEBVIEW2_*`/`WEBKIT_INSPECTOR*` variable restarts itself without them; the perf tools use a separate `perf-probe` build. Checked on the release exe (port closed) and the perf exe (port open). M-START-11. |
| M1      | fixed    | `056589f`, `ef2ce51`: `rights::access::check_other_write` for every file kind (default deny), every command checks the session (four classes, `every_command_is_classified_for_the_rights`).                                                         |
| M2      | fixed    | `a8ee207`, `ef2ce51`, `5f17699`: reads through `Access::may_read` (folder reads filter, `data:changed` events too), user records without the PIN fields (`hasPin`), new PINs 5-8 digits; the observatie usage from a scopes-only command.            |
| m1      | open     | PIN throttle across restarts and an idle logout: for the user (55a.4 triage).                                                                                                                                                                        |
| m2      | open     | AI web tools off by default and the notice line: for the user (55a.4 triage).                                                                                                                                                                        |
| m3      | fixed    | `1997591`: rapport, PO-rapport, rubric and opdracht renders (and each batch job) have a 120 s limit; the storage reads at most 65 MiB of a file.                                                                                                     |
| m4      | recorded | ADR-0006 amendment (step 55a.3) names it a known limit; whether a projectgroep change needs the bestuur is for the user (55a.4 triage).                                                                                                              |
| m5      | fixed    | `ef2ce51`: `ai_send` reads the other opdrachten through `Storage` and the read rights (title from `naam`); the AI commands only open the logged-in user's local data.                                                                                |
| m6      | fixed    | `056589f`: writes need a session; a bare `docent` (no vak) writes nothing.                                                                                                                                                                           |
| n1-n4   | open     | For the 55a.4 triage.                                                                                                                                                                                                                                |

Found on the way (`f31e666`): the user menu read `instellingen.json` for the school's AI switch,
which the read rules now refuse a teacher (new command `ai_school_allows`); the Observaties tab
offered Verwijderen on a shared observatie the core refuses (greyed out now).

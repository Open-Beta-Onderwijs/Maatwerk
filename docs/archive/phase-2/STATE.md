# State

Last updated: 2026-12-18 (step 56a: sub-tasks 0-1 done, waiting for the user)
Branch: `step/56-phase-3` (from `main` `266dd4e`, after tags `step-55` and `v1.0.0`)

## Step 56 (2026-12-18, on `step/56-phase-3`): phase 2 close-out, phase 3 set-up

Plan: `docs/phase-2/step-56-prompt.md` (replaces the step 56 section of `PLAN-2.md`).

- [x] 56a.0 Start: `v1.0.0` tagged, `main` CI green (`6469816`). Baseline gate green (fmt, clippy, cargo test, lint, typecheck, Vitest 2075, node tests 51, SPDX).
      Prompt and decisions 241-262 in `PLAN-2.md` (`789a321`).
- [x] 56a.1 Friction scan (`806b2c5`): `docs/archive/phase-2/friction-scan.md`, 215 transcripts,
      855 failed calls, top 15 patterns. User (2026-12-18): all proposed fixes approved
      (hooks: PowerShell `2>&1` block, commit check for Prettier + BOM/mojibake, cargo in Git
      Bash; `PYTHONUTF8=1` in `settings.json` env; `CLAUDE.md` lines for patterns 4, 6, 7, 11,
      15); the script goes in the repo: `tools/friction-scan.mjs` (`138cd40`).
- [x] 56a.2 Inventory (below), then the moves in one commit.

Inventory (decisions 243, 244, 258). Differences from the prompt's proposal: `business-rules.md`,
`typst-contract.md`, `specs/storage-spec.md` and `perf.md` stay live, because code, tests and
tools cite their sections and row ids (S01-S40, paths A-D, BR sections); `numbers-parity.mjs`
stays (it compares Rust with the mock's mirror, not with `_reference/`). No tool reads
`_reference/`; nothing is deleted. The `_reference/` lines in `.gitignore`/`.prettierignore` stay
until the user has deleted the local folder.

| Path                                                                                                                                                           | Verdict                                                     | Reason                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `README.md`, `LICENSE`, `THIRD_PARTY_*`, `CLAUDE.md`                                                                                                           | live                                                        | product files; `CLAUDE.md` rewritten in 56a.4                                      |
| `docs/adr/`, `docs/architecture.md`, `docs/assignment-format.md`, `docs/ai-context/`, `docs/assignment-examples/`, `docs/schemas/`, `docs/specs/score-grid.md` | live                                                        | describe the app as it is                                                          |
| `docs/specs/storage-spec.md`, `docs/reference/business-rules.md`, `docs/reference/typst-contract.md`                                                           | live                                                        | specs that code and tests cite by row id or section                                |
| `docs/reference/data-files-v3.md`, `edit-locks.md`, `rights.md`                                                                                                | live                                                        | the data format, lock and rights rules                                             |
| `docs/phase-2/step-19-grade-rules.md`                                                                                                                          | live, to `docs/reference/grade-rules.md`                    | the grade rules (`maatwerk-grades`), cited 14 times                                |
| `docs/phase-2/step-41b-storage-layout.md`                                                                                                                      | live, to `docs/reference/storage-layout.md`                 | the encrypted layout (ADR-0012, `vault`)                                           |
| `docs/phase-2/design/README.md`, `mocks/`, `assets/`                                                                                                           | live, to `docs/design/`                                     | the design spec and boards the app follows                                         |
| `docs/perf.md`, `docs/testing.md`, `docs/manual-test.md`, `docs/dev-setup.md`, `docs/release.md`, `docs/release-notes/`, `docs/code-signing-policy.md`         | live                                                        | used by tools/perf and the release; `testing.md` and `release.md` rewritten in 56b |
| `tools/*` (all, incl. `numbers-parity.mjs`, `friction-scan.mjs`)                                                                                               | live                                                        | called by npm scripts, CI or by hand; none reads `_reference/`                     |
| `PLAN.md`                                                                                                                                                      | archive `phase-1/`                                          | phase 1 plan                                                                       |
| `docs/reviews/step-00` … `step-10`, `manual-test-step-06`, `-10`                                                                                               | archive `phase-1/reviews/`                                  | phase 1 reviews (steps 0-11 are `PLAN.md`)                                         |
| `docs/architecture-review.md`, `docs/reference/VERSION.md`, `data-files.md`, `ipc-api.md`, `metrics.md`, `ui-map.md`                                           | archive `phase-1/` (reference docs in `phase-1/reference/`) | step 1 analysis of the Electron app                                                |
| `PLAN-2.md`, `ROADMAP.md`, `docs/STATE.md`, `docs/backlog.md`                                                                                                  | archive `phase-2/`                                          | phase 2 planning; the open backlog goes into the new `ROADMAP.md` (56a.6)          |
| `docs/parity.md`, `docs/cutover-runbook.md`, `docs/reference/quirks.md`, `naming-map.md`, `data-files-v2.md`                                                   | archive `phase-2/` (reference docs in `phase-2/reference/`) | port-only or history (decision 243)                                                |
| `docs/phase-2/*` (other step notes, numbers tables, prompts, inventory)                                                                                        | archive `phase-2/`                                          | step history                                                                       |
| `docs/phase-2/design/implementation-plan.md`, `step-48` … `step-52` notes and prompts, `step-53b/`                                                             | archive `phase-2/design/`                                   | design-round history                                                               |
| `docs/reviews/` (the rest: steps 13-54b, reviews 1.0, security, manual tests)                                                                                  | archive `phase-2/reviews/`                                  | phase 2 reviews                                                                    |

## Step 55 (2026-12-12, on `step/55-release`): signing-ready, dependencies, reviews, 1.0

- [x] 55a.1a Signing to-do list for the user: `docs/release.md` "Code signing" (macOS steps and
      secret names; Windows routes A Azure Artifact Signing (EU: organisations only), B SignPath
      Foundation, C OV certificate; Linux nothing). Facts checked on the web 2026-12-12.
- [x] 55a.1b Build preparation (decision 213: individual Apple account, Windows route B
      SignPath). CI signs only on a `v*` tag with the master key and the route's secrets:
      Windows uploads the unsigned exe, SignPath action (pinned `c92b958`, waits up to 1 h for
      approval), signed exe in place, `Get-AuthenticodeSignature` Valid + timestamp, then the
      checksum; macOS builds with the `.p12`/API-key env and a `--config` identity override,
      then verifies codesign, Developer ID, runtime flag, stapler, spctl.
      `src-tauri/entitlements.plist` (empty, reason in it) wired in `tauri.macos.conf.json`.
      `docs/code-signing-policy.md` for the SignPath application. Not testable without the
      secrets: the first signed tag build is the test (unsigned builds unchanged).
- [x] 55a.2a Toolchain and updates (`0f8b1b9`): Rust 1.93.1 -> 1.100.1 (rust-version 1.100,
      clippy clean), Tauri 2.13.1 (+ tauri-build 2.8.1, dialog 2.9.0, opener 2.7.3, wry 0.58.2,
      CLI/API 2.13), full `cargo update`; npm minor updates, TypeScript 6.0.3, Playwright 1.66.
      Bindings unchanged. Gate: clippy, cargo test (28 binaries), lint, typecheck, Vitest 1670,
      node tests 49.
- [x] 55a.2b X-02 (`e54c682`): pdf.js 4.9.155 -> 6.5.438, legacy build (modern needs
      `Math.sumPrecise`, `Map#getOrInsertComputed`: older WebKit lacks them); `render({canvas})`;
      core-js 3.51.0 notice (version checked against the bundle). Chart.js/annotation plugin
      were already gone. Visual diff (real 22-page rapport, scratchpad `pdfshots/`): WebKit
      identical, Chromium glyph anti-aliasing only. real-pdf e2e Chromium + WebKit green.
      Notices regenerated.
- For the "After 1.0" list (55b): tauri-specta rc.30 / specta rc.29 (every `Option` field
  becomes optional in the bindings, default error mode throws: UI-wide null handling);
  TypeScript 7 (typescript-eslint 8.75 supports < 6.1); cross-spawn 7.0.6 critical advisory,
  dev-only via eslint (`npm audit --omit=dev` clean).
- [x] 55a.2c Decision 214 (user): the two quick-xml ignores stay (After 1.0, re-check at 55b);
      `deny.toml` reason updated. The user OK'd the pdf.js visual diff. Chromium e2e 592 green.
- [x] Full e2e on the updated deps: Chromium 592; WebKit 589 + the 3 known local `dragTo`
      failures (po 272, po 329, po-grading 445; backlog "WebKit on Windows"; they fail on `main`
      with Playwright 1.64 too). Local gate green.
- [x] `main` CI (`8f699b1`) failed on Linux: `driver_reports_external_writes_but_not_own_writes`.
      inotify read (Access) events were passed to the watcher; a read of a file written within
      `SAME_TICK` then counted as a change (the 54b sealed test folders write `config.json` and
      `sleutels.json` just before). Fix `1c5d1ff` (ignore Access except close-after-write, unit
      test), merged into `main` (`9ee1ba5`, pushed) and into this branch.
- [x] Linux CI on this branch: the app's own `rfd` 0.17.2 lost its gtk3 backend when the dialog
      plugin 2.9.0 moved to rfd 0.18; app rfd 0.18.0 (`3a382e2`). CI green on `3a382e2` (all
      four jobs, macOS with the entitlements file) and on `main` `9ee1ba5`.
- [x] 55a.3 Security review `docs/reviews/security-1.0.md` (`3819854`): 1 B, 2 M, 6 m, 4 n.
      User (2026-12-13): fix B1 as described (decision 215); M1/M2 option (b), full rights
      checking in Rust, default deny (decision 216); rules asked as MC: 217 observatie usage
      command, 218 score files of the login vak only, 219 shared observaties, 220 PIN min 5
      for new PINs. The user asked for a rights overview: `docs/reference/rights.md` (the
      spec of 55a.3c-h, then the lookup page).
- [x] 55a.3a B1 (`cd29afd`): `src-tauri/src/debug_env.rs`; a release exe with `WEBVIEW2_*` or
      `WEBKIT_INSPECTOR*` set restarts itself without them (workspace forbids `unsafe`, so no
      `remove_var`); perf build `npm run build:perf` (feature `perf-probe`,
      `target/perf/release/maatwerk.exe`), perf tools default to it. Verified on the release
      exe: port closed, child process started. Inventory of all 108 commands: scratchpad only
      (summary in `rights.md` and below).
- [x] 55a.3b `docs/reference/rights.md` + decisions 217-220.
- [x] 55a.3c Core (`056589f`): `rights::access` (`kind_of`, `Access::may_read`,
      `check_other_write`); `check_json_write` default deny; score files of the login vak
      (decision 218); bare `docent` writes nothing; settings admin-only (was: only
      `gemiddelden`). 15 new tests; old score-lock tests log in as `docent:nat`/`docent:wi`.
- [x] 55a.3d + reads of 55a.3e (`a8ee207`): generic reads through `Access` (folder reads
      filter), user records `hasPin` instead of the PIN fields (reads, `PinCheck.user`,
      `reset_pin`), user writes take them from disk; text commands only opdracht files, photo
      read only `afbeeldingen/`, `save_photo` own/admin, presence only own and logged in; PIN
      min 5 for new PINs (stored 4-digit PINs still log in). UI `hasPin`; mock same (writes
      without login unchanged, for seeding). e2e accounts/gast/login/photo green.
- [x] 55a.3e Commands (`ef2ce51`): admin-only, login-vak, bestuur/admin and logged-in
      commands; filtered `rubric_usage`/`tampered_files`; `save_exam_family` per exam;
      opdracht reads/changes (preview, batch, editor, images, copy-from, AI); silent
      main/lib update only where the session may change (`typst_svc::project_files`); AI data
      only the logged-in user's; `ai_send` through Storage, title from `naam` (m5);
      `data:changed` filtered by the read rules (berichten: logged-in non-gast, own read
      state). `every_command_is_classified_for_the_rights` (4 classes).
- [x] 55a.3f (`5f17699`) `observatie_usage` (scopes only, decision 217); the store combines it
      with the loaded exams/rubrics, fails closed on an error.
- [x] 55a.3g (`f31e666`) Mock parity (`pathKind`, `mayReadPath`, `otherWriteRefusal` in
      `domain/rights.ts`; reads and other writes after a login; settings admin-only). Found and
      fixed: the user menu's AI switch read `instellingen.json` (now `ai_school_allows`);
      Verwijderen on a shared observatie (now greyed out, decision 219). Full chromium e2e: 590
      passed, then the 2 failures fixed (item-cards seeding; po-grading flaky under load, 54/54
      alone).
- [x] 55a.3h m3 (`1997591`): renders outside the editor (rapport, PO-rapport, rubric,
      opdracht, each batch job) give up after 120 s (`compile::within_time_limit`); storage
      reads at most 65 MiB. ADR-0006 amendment, review resolution, decision 217 worded as
      built (`b7ea0aa`). Gate: fmt, clippy, `cargo test --workspace` (core 599), deny, SPDX,
      licences, lint, typecheck, `npm test` 1685, e2e chromium 592/592, webkit 589/592: the 3
      failures (PO projectgroep drag and drop: `po-grading:445`, `po:272`, `po:329`) fail the
      same on the pre-55a.3 UI (`29aa11d`), so WebKit-on-Windows, not this work.
      Open from the review, for the user (55a.4 triage): m1 (throttle across restarts, idle
      logout), m2 (AI web tools default), m4 (projectgroep policy; recorded as known limit),
      n1-n4.
- [x] 55a.3 triage, the user's answers (2026-12-13), fixed together with the 55a.4 findings:
  - m1: the PIN-attempt counter survives an app restart. No idle logout.
  - m2: AI web search and fetch stay on; the AI notice gets one line that colleagues'
    opdrachten are untrusted input.
  - m4: no change, the known limit in ADR-0006 stays.
  - n1-n4 all done: Linux target in `deny.toml`; no student ids in the plain local logs; CSV
    exports guard text cells against Excel formulas (`=`, `+`, `-`, `@`); who holds the
    production encryption key written down.
- [ ] 55a.4 Whole-codebase review, in chunks (resumable). Each chunk is one fresh reviewer
      subagent (Appendix C, extended per PLAN-2 55a.4) on one area, writing
      `docs/reviews/review-1.0/NN-area.md`, committed on its own, then ticked here. A session
      that stops resumes at the first unticked chunk; a chunk cut off mid-way is redone.
      One chunk at a time (user, 2026-12-13): never two reviewers in parallel unless the
      user says so; the main thread only orchestrates. How to run a chunk, with the reviewer
      prompt: `docs/reviews/review-1.0/README.md`.
  - [x] 01 `maatwerk-grades` + `-wasm` + `maatwerk-cli` + `tools/` (~10k lines): 0 B, 1 M,
        11 m, 7 n. M1 (trend arrow ignores the school's average format) is a crate and
        step-47 golden change: needs the user's OK at chunk 13.
  - [x] 02 core: storage, vault, auth, rights, paths, locks, integrity, data_location (~13k):
        0 B, 2 M, 6 m, 7 n. M1: an empty or still-syncing chosen folder gets a new school key
        without asking; M2: `seed_admin` on a new PC before `gebruikers/` synced writes a
        PIN-less admin at the real encrypted name.
  - [x] 03 core: typst_svc, assignment, opdracht_images, pdf_merge, outputs, rapporten (~9k):
        0 B, 0 M, 8 m, 6 n. Notable: m1 the 55a.3h 120 s limit stops the wait but abandoned
        renders keep a thread at full CPU, unbounded; m6 the ADR-0006 amendment does not
        mention the render time limit (checked: true).
  - [x] 04 core: ai, berichten, copy_to_sectie, presence, watcher (~12k): 0 B, 1 M, 10 m,
        10 n. M1: `ai/turn.rs` saves the new Claude Code session UUID before any run, so a
        refused/stopped first turn leaves `--resume` of a session that never existed (fails
        until "Nieuw gesprek").
  - [x] 05 core: validate, numbers, snapshots, versies, rubrics, the rest (~11k): 0 B, 1 M,
        5 m, 8 n. M1: a rubric file that does not decrypt cannot be restored from a snapshot
        (`restore_file` -> `write_json` -> `rubrics::guard_under_lock` reads the old file,
        `Tampered`).
  - [x] 06 `src-tauri` + `ui/src/bridge` + services, store (~17k): 0 B, 2 M, 7 m, 9 n.
        M1: the `data:changed` rights filter (`visible_changes`, `src-tauri/src/lib.rs`) is
        untested rights logic in the shell and lets changes through when it cannot read the
        content; move it to core with tests. M2: the mock skips the session-checked rights
        classes (vak, role, admin, deactivation, filtered reads, emit), so `rights.md`'s
        "same rules after a login" is not true for the mock.
  - [x] 07 ui: domain, utils (~13k): 0 B, 0 M, 5 m, 10 n. Seen outside scope, checked by
        the main session: `rights.rs` `score_file` does `split_at(len - 5)` without a
        char-boundary check, so a UI path like `.../scores/nat/éééé` panics the core
        (treat as a major at chunk 13).
  - [x] 08 ui: screens, overview, shell (~18k): 1 B, 1 M, 7 m, 8 n. B1 (checked by the
        main session): `pin-panel.ts` adds submit/keydown listeners to the reused login
        `<form>` on every user pick; "Andere gebruiker" only empties it, so a later submit runs
        the earlier user's handler too (first PIN set on the wrong teacher, racing logins,
        failed attempts counted on a colleague). M1: closing the window drops unsaved
        Instellingen and modal input without asking (reference parity, not a regression).
  - [x] 09 ui: modals (~16k): 0 B, 3 M, 7 m, 8 n. M1: Groep bewerken (`groep-edit.ts:437-496`)
        rewrites every other group of the jaarlaag from checkboxes drawn at open, undoing a
        colleague's membership change (reference does the same, not in `quirks.md`). M2: most
        `footerHtml` Opslaan buttons have no double-click guard (two opdrachten from one
        double click; self-conflict errors). M3: the exam overview's background refresh
        (`exam-overview/index.ts:218-223`) keeps the old exam, so N-term/maximum changes
        don't show until reopened.
  - [x] 10 ui: components, editor, the remaining top-level files (~16k): 0 B, 3 M, 5 m, 8 n.
        All majors in the editor save path. M1: "Mijn versie bewaren als kopie" sends the
        shown tab's text, not the conflicted file's (`editor/save.ts:194-199`). M2: unsaved /
        failed-save state is per editor, not per file, so a save of one file marks another's
        edits saved and close does not ask. M3: window close skips the editor flush (not
        registered with `quit-guard.ts`), last ~600 ms of typing and kept text are lost.
  - [x] 11 ui: styles and CSS (~17k, lighter pass: dead rules, duplication, tokens): 0 B,
        2 M, 8 m, 5 n. M1: the RTTI colours used as text (toets cards, exam overview headers)
        fail 4.5:1 contrast on the light surface (T2 2.52, T1 3.06, R 3.56, I 4.37; I dark
        3.70). M2: `editor.css`/`pdf-viewer.css` carry ~150 raw hex colours and the editor
        window never sets `data-theme`/`data-accent`, so it is always light/blauw.
  - [x] 12 Cross-cutting, tool-driven: layering (`cargo tree`, imports), files over ~500
        lines, dead code, duplication across chunks, docs drift, test coverage per area.
        Pass 1, run in parallel with 09-11 so it had only 01-08 as input: 0 B, 2 M, 8 m, 5 n.
        M1: licence tooling covers Windows only (`tools/notices/about.toml:10`; notices miss
        102 Linux-only and 25 macOS-only crates; `deny.toml` still has no Linux target, the
        55a.3 n1 fix is not in yet; `about.toml` keeps a second allowlist, BlueOak-1.0.0
        missing). M2: the 55a.3h read cap is per call site (`read_capped` has one production
        caller); ~60 raw `fs::read*` in 27 files; one capped reader plus a clippy
        `disallowed-methods` rule. Clean: no tauri in core/grades/cli, no `invoke` outside
        the bridge, all deps used, SPDX ok.
  - [x] 12b Cross-cutting pass 2 (user, 2026-12-14): input 01-11 and pass 1's
        `12-cross-cutting.md`; only what is new, written to `12b-cross-cutting-pass2.md`:
        0 B, 2 M (M3, M4), 5 m, 4 n, plus a dedup list for chunk 13. M3: no shared save
        helper (double-click guard, recovery, error text per form; merges 09 M2, 08 m3,
        09 m2, 10 n8, part of 08 m1; ~13 raw English error sites): one `runSave` next to
        `setBusy` plus a Dutch `userMessage(error)`. M4: unsaved work guarded in four places,
        window close checks one (merges 08 M1, 10 M2, 10 M3, 09 m3); 08 M1's fix via
        `requestCloseModal` misses `openDialog` dialogs, and pass 1 m1 would delete it: one
        registry in `quit-guard.ts` for close and logout.
  - [x] 13 Merge into `docs/reviews/review-1.0.md` (deduplicated, ranked), then stop and
        report to the user with the fix list (55a.3 triage items included). 208 chunk
        findings -> 151: 1 B, 18 M, 70 m, 62 n; every B/M re-checked at `36b4925`. Open 55a.3
        triage: m1, m2, n1 (in M14), n2, n3; n4 partly (second key holder, who builds,
        rotation). Fix list for 55b and 8 questions (Q1-Q8) in the file.
        Q1-Q8 answered (user, 2026-12-14, MC): option A each, decisions 221-228.
        The user: Apple enrolment (individual) and the SignPath application, then the
        secrets (`docs/release.md` "Code signing").
- **Next action** (2026-12-16; items 16 and 19 are done; one item at a time, user):
  a. Item 28 is done (2026-12-16): see its sub-bullets. Next is b.
  b. M17 is done (2026-12-16): all fixes of 55b.1 are in. Next is c.
  c. Done on `1c8878b` (2026-12-16): fmt, clippy, cargo test 1015, lint, typecheck, npm test,
  licences, notices, deny, npm audit, SPDX, knip, build:ui, chromium e2e 612, local visual 186:
  all green. `visual-ci-chromium` 61 green, 1 red as expected: `modal-rapport` has no baseline
  until CI writes it (M18).
  d. Stopped and reported. The user may run an ultrareview first, in two parts because of its
  size limit: temporary local branches `review/rust` and `review/ui` (bases `-base`), same code
  as `1c8878b`; never merge them, delete them afterwards. Triage the findings with the user.
  Both parts done and fixed (2026-12-16, the user said go); tests with each fix, except the
  text-only ones:
  - Rust: (1) rename of an encrypted file retried about 3 s (`699c85f`); (2) PIN attempt from
    before the PC started is expired (`647e5be`); (3) a cut resit chain names the test the weight
    comes from (`1815a89`); (4) numeric `jaarlagen` in all lock readers (`e8c6b25`); (5)-(7)
    `Access::check_text_read`, AI switch, `is_year_name` (`01ee03b`); (8) Evergreen runtime in
    README and `docs/release.md` (`6416792`).
  - UI: U1-U3 Dutch texts (`94e2df2`); U4 `modals/obs-removal.ts`, retry dialog (`9cc5ebc`); U5
    (`b5ee49f`); U6 (`47a7896`); U7 (`c599901`); U8 `studentsForScreen` (`c5f45cf` and the
    follow-up that keeps the file order within a class).
  - Same fault, fixed along: the rapport, rubric and opdrachten-genereren error texts and
    `saveExamFamily`. Seen, not fixed (raw `e.message` in the UI): `components/settings-menu.ts`,
    `components/berichten/thread.ts`, `components/preview-panel/cache.ts`,
    `screens/instellingen/form.ts`, `utils/csv-example.ts`, the editor's status line
    (`editor/`, `editor-init.ts`) and `pdf-viewer.ts`. After 1.0 (user).
  - Gate before the push: WebKit e2e showed two bugs from 55b.1 (its gate ran Chromium only):
    Shift+F10 in the score grid and the focus return of the diff dialog; fixed. No yanked crates
    (750 checked against the live index). Local WebKit keeps the 3 known drag failures.
  - The local branches `review/rust`, `review/ui` and their `-base` are deleted (2026-12-17).

  e. Done (2026-12-17): CI 49875278131 on `dfc965e` green on all jobs; it wrote only
  `modal-rapport.png` on the three platforms, committed from the `visual-*` artifacts (`f008c92`).
  User: merge into `main`.
  f. User (2026-12-17): the raw `e.message` texts above and the message in the `modal-rapport`
  visual test go to "After 1.0" (`docs/backlog.md`). Push `main` and this branch; local exe for
  the user's manual test on a copy of real data (55b.3).
  g. 55b.3 done (user, 2026-12-17): manual test on real data, everything checked except M-LNX-1 to
  6 and M-AI-12 (`docs/reviews/manual-test-step-55.md`); "ready to launch as 1.0.0".
  h. 55b.2 and 55b.4 prepared (2026-12-17): version 1.0.0, "Nieuw in deze versie",
  `docs/release-notes/1.0.0.md` (for the user to read), After 1.0 list, plan status.
  i. User (2026-12-17): release 0.47.1 too (a school on 0.44.0 needs it before 1.0.0), draft
  GitHub releases for both. `v0.47.1` is tagged on `c3a805e` (its CI 49015375895 was green; the last
  commit that can convert), notes in `docs/release-notes/0.47.1.md`.
  j. Done (2026-12-18): the 0.47.1 tag build (CI 50016226241) was green; its draft release (10
  files, checksums checked) was published by the user. Step 55 merged into `main` (`6469816`,
  same tree as `921d4ad`), tags `step-55` and `v1.0.0` pushed; CI on `main` (50296975865) and
  the tag build (50296976163) green. 1.0.0 published as Latest (user's word, 2026-12-18), same
  10 files, checksums checked, notes from `docs/release-notes/1.0.0.md`. Builds are unsigned
  (no SignPath or Apple secrets). Open: M-LNX-1 to 6 and M-AI-12 (manual test).
  **The user's answers** (all 2026-12-16, MC; decisions 234-238 in `PLAN-2.md`):
  1. M17 (234): light T1 and T2 keep the old colour as text, knowingly under 4.5:1; light R
     #307e3d and I #cc3731, dark I #d96662.
  2. RTTI-verloop (234): the user saw a lighter/darker band and keeps the old one in both themes.
  3. n1 `line_valid` (235): the tolerance stays, 0,50000005 counts as +0,5. No code change.
  4. Loop of resits (236): as now (year 4,0, SE 6,0), Gegevenscontrole reports it.
  5. Diagnostic resit of a normal test (237): as now, the original's flag decides (7,0).
  6. Trend with two decimals (238): `d` stays exact (0,45 is level).

- [x] 55b.1 Fixes per the fix list in `docs/reviews/review-1.0.md` (numbers below = that
      list). Started 2026-12-14. Baseline: no code change since the 55a.3h gate (only docs),
      so that gate is the baseline. Orchestrated: one subagent per item, at most two at a
      time (one Rust-only next to one UI-only; from item 15 on one at a time, user
      2026-12-14); each commits its own files; the main thread
      ticks here after each item.
  - [x] 1. Login form listeners (B1, m52) (`632d53d`): B1 fixed (`AbortController` per form,
        `dispose`; jsdom + e2e test, e2e fails without the fix). m52 needs a Rust change in
        `auth.rs` (busy with item 4): moved to item 4b, `set_first_pin` refuses with the
        existing `conflict` code, the UI shows the Dutch text by code (no new type).
  - [x] 2. First use of a syncing folder (M1, M2, m2) (`e80b11f`): an empty chosen folder
        is stored only after a Dutch confirm ("Lege map", `start_new_data_folder`,
        `newDataDir` in `local-config.json`, re-checked empty); `Core::open` seeds a chosen
        folder only when confirmed; a key fits only when most encrypted names decode;
        seeding writes nothing into a folder with any school content; "Sleutel herstellen"
        only restores a copy that decodes names. Bindings regenerated. Open for the user:
        `data/` beside the exe and `$MAATWERK_DATA_DIR` still seed silently (no choose
        screen); a crash between key file and admin leaves a folder that is not seeded
        again. Seen: e2e `login.spec` "without WebAssembly" failed in the shared tree (not
        from this item; check at the gate).
  - [x] 3. Core crash and restore paths (M3, M4, m1) (`1d7e8f5`): `score_file`
        `split_at_checked`; rubric guard lets a restore replace an undecryptable rubric;
        `restore_file` refuses a file deleted since the check. Tests first; core green.
  - [x] 4. PIN counter across restarts (m4) (`01403e4`): `Auth::persistent` keeps counts and
        last wrong attempt in `pin-pogingen.json` in the app's local config dir (next to
        `session.json`); missing/damaged file starts empty; test.
  - [x] 4b. m52: "PIN set on another PC" as code `conflict`, not a substring (`2ad865d`):
        `set_first_pin_as` -> `Error::Conflict`; pin panel checks `errorCode`, own Dutch
        text; mock same; bindings unchanged. Core, unit and login e2e green.
  - [x] 5. AI notice line (m5) (`3808db3`): one Dutch line, colleagues' opdrachten unchecked;
        e2e asserts it.
  - [x] 6. Linux target, notices for all platforms (M14, m45, n4) (`da77dbe`): `deny.toml`
        has Windows, both macOS and Linux targets and is the only allowlist (`generate.mjs`
        builds the cargo-about config from it, `tools/deny-toml.mjs`); notices regenerated
        for all three platforms; deny and npm licences ok, no new licence.
  - [x] 7. No student ids in plain logs (m7) (`218721e`): `Storage::log_path` (physical
        `.mwk` name, or a short hash before a key exists); listing warning drops the error
        text. Open, not in scope: `src-tauri/src/problems.rs` logs UI error lines verbatim.
  - [x] 8. CSV formula guard (m6) (`21b22b2`): `field()` prefixes `'` to cells starting with
        `=`, `+`, `-`, `@`; number-shaped cells (`-0,5`) unchanged; both exports; unit test.
  - [x] 9. Key custody docs (m8) (`82e52cb`): `docs/release.md` "Key custody" checklist;
        names, places, dates are `<FILL IN: ...>` for the user.
  - [x] 10. Editor save path (M6, M7, m54, m55) (`e92246a`, `e81f9f4`): copy sends the
        conflicted file's text; per-file `saved`/`failed` in `files.ts`, `flushSave` saves
        every dirty file, `hasUnsavedEdits(file?)` exported for item 11; tab switch keeps
        text typed during first load; AI apply rolls back on a refused later file. e2e +
        unit tests (mock gained a `slowReads` test hook).
  - [x] 11. Unsaved-work registry and logout teardown (M8, m9) (`10dc462`, `72f88ed`):
        `quit-guard.ts` is the one registry for close and logout (ask, flush incl. the
        editor via `FLUSH_REQUEST`, dirty dialogs via `hasDirtyDialog()` reading the dialog
        stack); four forms got a `formSnapshot` close guard; `endSession()` tears down store
        user, toasts, presence, leave guard; Rust logout/login close editors, stop AI runs,
        clear picks; `editor_open` replaces only after the rights check (untested). Full
        chromium e2e 605 green.
  - [x] 12. Save helper and Dutch messages (M9, n50-n52) (`2b6f6dc`): `runSave` next to
        `setBusy` (busy guard, restore on refusal, one report), Dutch `userMessage(error)` in
        `bridge/errors.ts`, reporting in `shell/save-errors.ts`; all listed modals on it;
        N-term box restored after a refusal; n50 "Er is niets gekopieerd.", n51 family PO
        only Sluiten, n52 own dialog closes. Full chromium e2e 601 passed (this also fixed
        the "without WebAssembly" login e2e seen at item 2: it was this item's import chain).
  - [x] 13. Stale-snapshot writes and write order (M5, m10, m53) (`1bc8eb6`, `18a7d4f`,
        `58ba8f4`): M5 (decision 225) Groep bewerken saves only changed groups as deltas on
        the groups as on disk (`Store.saveGroupDeltas`, undone if refused half-way);
        Groepen importeren without `force`, writes over the previewed version, skips and
        names groups a colleague changed; quirk B38. m10 observaties widened after the exam
        save; Foto wijzigen restores the old photo (`undoPhoto`) if the user record fails;
        Opdracht toevoegen writes the record first, removes it if the folder fails
        (`Store.createOpdracht`); `opdracht_images.rs` writes the new image before deleting
        the old (mock same). m53 "Deze toets bestaat niet meer." Unit 1798, chromium e2e
        610, workspace green. **For the user:** with deltas, a student a colleague adds to
        a sibling group while this teacher ticks them here ends up in both (B38). Not done:
        the import does not mark removed students that have scores (review 09 m7 part).
  - [x] 14. Exam overview refresh (M10) (`922bead`): `reloadExamOverview` reads the exam
        again from the store; gone -> the deleted notice and close. Unit test.
  - [x] 15. Storage robustness and read cap (M13, m3, m16, m34, m35, n5-n8) (`617166e`,
        `c5a2233`): `storage::atomic::read_retrying` is the one capped reader (key files
        64 KiB, zip entries by real size), `crates/maatwerk-core/clippy.toml` bans raw reads
        (justified `#[allow]`s; core only, `src-tauri` reads not covered); image size limit
        in `opdracht_images::store`; fsync before rename, encrypted files never written in
        place; `observatie_usage` incomplete on a skipped file; exam guard reads scores
        once. 10 tests; workspace green.
  - [x] 16. Rights in the core, mock parity (M11, M12, m11-m14, n36, n41)
    - [x] M11 (`ef5bfc3`): event and `tampered_files` filters in `rights/access.rs`,
          unreadable content reaches only the admin; tests per role and kind.
    - [x] n36 (`13c47ca`): the berichten reads classified under `READ_RULES`.
    - [x] Mock split (`1ee0fdb`): guards in `mock/mock-rights.ts`, behaviour unchanged.
    - [x] m12 core (`2a2d513`): the handlers ask `Access::require_*` or a core function with
          the session; one admin rule (login role, still holding), one code `forbidden`.
    - [x] m14, n41 Rust half (`6bc38e5`): `core/ids.rs`, an id is a text only; the score lock
          takes `7` and `7.0` as equal. No change for a normalised folder.
    - [x] m13 (`eeebe79`): `tests/rights/session-commands.json` (who may call each of the
          29 session-checked commands), run through the IPC in `command_tests.rs`; the mock's
          parity test is to read the same file (shape: `docs/reference/rights.md`).
    - [x] Decision 233 (`5e3ac7e`): every session-checked AI command refuses a gast (shared table too).
    - [x] m14, n41 TS half (`0ad4a47`): ids are texts only in `domain/rights.ts`, test flipped.
    - [x] m11 (`7f3f28e`): a changed file that cannot be read keeps its last known version in
          the store and is read again at the next load (not dropped: the sync getters).
    - [x] M12 (`55489ca`): the core's session checks, role per call and event filter in
          `mock-rights.ts`; `mock-session-commands.test.ts` runs the shared table.
    - Open, needs Rust: a gast's single `read_json` of `opdracht.json` is always refused, also
      of its own vak (`check_path` asks `may_read` without the content). Folder reads work.
    - [x] Intermittent e2e `po-grading.spec.ts:202` (`a58a4dc`): a product bug. The table's
          refresh after the save reset the footer to "Alles opgeslagen", also after a failed
          save; the status now stays. Deterministic tests.
  - [x] 17. AI turn (M15, m21-m28, n15-n19, n22, n31; m22 done in item 31)
        (`1e03b9d`, `a87ee3c`): M15 session id saved only once a run started with it; m21
        missing CLI answers "<cli> is niet gevonden.", later errors save a failed run; m23
        fix round without resume repeats the request; m24 Codex `--` before the prompt
        (ADR-0009 row; not checked against a real Codex); m25 probes as a process tree, pipes
        inside the limit; m27 opdracht folder via `DataDir::resolve`, no links followed; m28
        core fails closed ("De AI-instellingen van de school konden niet gelezen worden.");
        n22 only titel, vakken, schoolsoort, jaarlagen, observaties reach the CLI; n31
        atomic `ai_save_context`, syllabus folder off the runtime; m26, n15-n19 as proposed.
        Workspace tests green. m28 UI (`99cd86f`): user menu AI switch fails closed with the
        same Dutch text, menu opens once the switch is known; mock like core (damaged file
        = error, detect off, send refused; missing file = on); unit + e2e.
  - [x] 18. Typst render limits (m17-m20, n10-n14) (`781ca91`; m20 `6ea53c5` UI, `150526f` Rust): renders given
        up on are counted, a 5th while 4 still run is refused (Dutch "restart" text); one
        helper `compile::run_limited` (`within_time_limit`, `with_time_limit_or` gone, older
        lines above name them); panics re-raised, not a time-out; time-out text says the work
        runs on until restart (two Dutch texts changed); thumbnails max 480 px; NaN/inf
        punten = none; Typst cache cleared once per failing-text search; export temp
        `name.maatwerk-tmp`; plain-mode check once per opdracht in a batch. m20: diff texts
        without "jouw versie" (UI), `Outdated` doc comments fixed (bindings regenerated,
        comments only), `may_update = false` test.
  - [x] 19. Grade crate (M16, m36-m41, n1; decisions 221-223). Answers 3-6 above keep
        today's behaviour. Full e2e not run for this item: at the end of 55b.1.
    - [x] m38 (`59f7d11`): `histogram` takes `BinStep` (0,5 or 1); another step is an error
          reply, no trap.
    - [x] m41 (`d75207f`): `alloc` never returns null (`handle_alloc_error`); `unsafe` denied
          outside `abi.rs`. Checked with clippy on the wasm target; out of memory itself has no
          test.
    - [x] n1 (`dcf4182`), two of three parts: `advice_bracket` of 0 points is none (the rapport
          never asks), dead PO check gone. **Kept (decision 235):** the `line_valid` tolerance,
          since a typed 0,50000005 is stored and counts as +0,5 today; strict would drop it.
    - [x] m39 (`5bbaf49`): no cross-year fallback for the SE weight (7,5 becomes 7,0 in Q3's
          example).
    - [x] m40 (`1c3a7fb`): best attempts and SE average grouped with a map, each grade
          calculated once; same results as the old loops on 400 random histories.
    - [x] m37 (`1c25ae0`): one helper (`attempts::origin`) follows resit chains to the original;
          a self-parent is an original; `families` through the WASM for the mock;
          Gegevenscontrole reports chains (quirk B39). **Kept (decision 236):** a loop of resits counts
          as before. **Left:** the UI's own joins (`resitsOf`, Groepsoverzicht columns) know
          direct resits only.
    - [x] m36 (`ae7b5c8`): a diagnostic test weighs 0 in both averages and the trend (4,5
          becomes 6,0 in Q2's example); Gegevenscontrole warns about an override outside 1-10
          (quirk B40).
    - [x] M16 (`c3c9880`): the trend compares with the shown average; golden: only `trend` in
          the three other formats, a1-a1 the same bytes, four arrows change (k0). `d` is exact,
          so hundredths under two decimals (0,45 is level). Golden and parity tools work again
          (they encrypt their work folder, step 54b).
  - [x] 20. Validate, snapshots, data format (m31-m33, n23, n25-n27) (`6e5ad3a`, `a6214eb`,
        `b141421`): m31 (decision 228) seeding writes `school.json` with only `minAppVersion`
        0.47.0 before the admin; `maatwerk-cli encrypt` raises a lower/missing value; raises
        at or below 0.47 are no-ops (no `school.json` read on save/login); data-files-v3
        updated. m32/m33 Gegevenscontrole warns on bad `n_term` (not 0-3) and `max_points`,
        value shortened. n26 non-Unicode names are strays, bad `gemiddelden`/`snapshots`
        warned. n23 a snapshot claim >1 day ahead no longer blocks. n25 versie letter
        refused when another `opdracht.json` is unreadable. n27 refused rubric save/delete
        names "een PO van een ander vak", no title. **Left:** the UI mock's seeding does
        not write that `school.json` (item 31).
  - [x] 21. CLI (m42-m44) (`f97a80c`, `1d3c2b0`, `5dd377a`): `rubric check` and
        `assignment check` escape control characters; CLI `stats` removed in favour of
        `numbers` (breaking for that dev tool; end-to-end test against the a1-a1 golden;
        older STATE lines still say `stats`); a data folder that is not an existing
        directory is refused before storage opens.
  - [x] 22. Watcher and berichten load (m29, m30, n20, n21, n30): m29, n20, n21
        (`5919956`, watcher refresh on Windows only, attribute events skipped); n30
        (`8397a54`, seen set copied, not locked over the disk walk); m30 partly
        (`74368c3`, a per-listing `Viewer` reads role, admin flag and `school.json` once;
        test). **For the user:** the review's second half, caching decrypted messages per
        thread across listings, is not done: edits/deletes rewrite the same file name, so a
        cache keyed on the folder listing is not clearly safe with OneDrive writes. Every
        listing still decrypts every message.
  - [x] 23. UI domain consistency (m46-m49, n37-n40, n60, n61) (`94a63b0`, `bc815e8`,
        `c2f03fb`, `b71dca6`, `ff43bab`): m46 `studentJaarlaag` (stamklas digits, else
        `student.jaarlaag`; quirk B36); m47 `opdrachtFitsVak` on `vakkenFit`; m48 import key
        folds accents; m49 one Dutch `compareStudents`/`compareNames`; n37-n40 (`opaqueId`,
        `grades.calcResultsWithRubric`, `modals/po-rapport-notice.ts`); n61 one copy of DOM
        helpers, month and vak names (the 48 inline plurals not done). Unit 1776, chromium
        e2e 605/605. **For the user (n60, UI side only):** `parseDecimal` strict, so a typed
        score `0x2` is now kept as text and marked instead of saved as 2 (quirk B37,
        `normalizeScore` golden overridden in its test); `1e1` still accepted (the grade
        crate parses it). Rust copies (CLI, grades crate) not changed. m46 Rust (`60b20fc`,
        test only): `numbers/load.rs` takes `student.jaarlaag` first, the stamklas digits
        only when it is missing. **For the user:** the UI takes the stamklas digits first
        (decision 225 wording); the two differ only when both are set and disagree. Not
        aligned (would change which cards show the SE); ask which order is wanted.
  - [x] 24. Screens (m50, m51, n42-n47) (`db0775f`): filter rules in pure tested modules
        (behaviour unchanged), exam warnings cached per store generation, rubric delete
        blocked when usage fails, PO delete text by noun, cell menu keyboard + Shift+F10,
        maps per render, ResizeObservers disconnected. For the user (not changed): the three
        "eigen" filter rules differ (Toetsen jaarlaag + schoolsoort, Leerlingen membership,
        Groepen docent of the group).
  - [x] 25. Editor window misc (m56-m58, n48, n53-n56) (`6ea53c5`): m56 pdf-viewer jump
        ends after 150 ms idle (WebKit has no `scrollend`), numbered renders, failed render
        logged; m57 `restore()` closes the drawer; m58 `components/focus-trap.ts` (dialog
        Tab code moved there) for the diff dialog and AI review; n48, n53-n56 done (unit
        tests). m20 UI half: diff texts no longer say "jouw versie". Unit 1780, editor e2e
        166 green. (m20 Rust half: see item 18.)
  - [x] 26. Look (M17, M18, m63-m70, n57-n59)
    - [x] m63 (`55596fd`): dead selectors deleted, also three that only exist as an id; local
          visual project (light, dark, geel) identical.
    - [x] n57 (`4277559`): unused `--tree-line`, `--fs-title`, undefined `--presence-ring` and
          masking fallbacks gone.
    - [x] n58 (`9445e7b`): avatar sizes 56, 64 and ring `none` removed from type and CSS.
    - [x] m64 (`a718b60`): split rules merged into the owning file (settings menu and Instellingen
          cards now in `instellingen.css`); a scan finds no repeated selector left; no visual
          change.
    - [x] m65 (`a5b76c9`): size modifiers `.tog-btn--square`, `.tog-btn--control`; the specificity
          `!important` are gone (utilities and reduced-motion ones stay); no visual change.
    - [x] m66 (`6c86d14`): scrim, drawer and AI shadows, login band and tile, PO grade pill on the
          tokens; dark: filter scrim as dark as a dialog's, no light shadow left.
    - [x] m66 rest (`8145472`): white text on the accent takes `--on-accent` (version badge,
          Docent/Leerling switch, AI check mark, level bars, heat map): readable with geel;
          blauw unchanged.
    - [x] m67 (`31d21ce`): rapport and AI spinners slow down, the notice does not slide with
          reduced motion.
    - [x] m68 (`d45d20a`): keyboard focus ring on the rows of the editor's Vragen table, e2e
          check.
    - [x] n59 (`c9322e6`): dark leerling chip border `#6b4d30` (1.6:1 on its fill, as the vraag
          chip).
    - [x] m69 (`1125dcc`): `--z-*` layers in `tokens.css`; menus and open selects now under the
          busy overlay (were at 9999, with the toasts).
    - [x] m70 (`a368cc5`): eight light accent text shades 1-4% darker, all 21 at least 4.5:1 on
          `--bg` and `--surface`; `ui/tests/theme.test.ts` computes it from `tokens.css`. Blauw
          differs by 1/255, so no CI baseline changes.
    - [x] M18 step 1 (`f60c918`): `editor.css`, `editor-cm.css`, `pdf-viewer.css` and the AI
          monograms on tokens; new `--paper`, `--provider-*`. CI baseline `modal-rapport.png`
          dropped for all three platforms (PDF viewer toolbar now light): needs a CI run.
    - [x] M18 step 2 (`95a6935`): both frames take theme and accent from the main window, also
          live (`utils/frame-look.ts`); preview pages stay white; unit and e2e check. No Rust
          change.
    - [x] M17 (`8f46cd6`): `--rtti-*-text` tokens for letters and percentages (decision 234), the
          rapport has its own unchanged colour list, the cijfergroep colours come from the grade
          gradient (three shades shift slightly, user OK).
  - [x] 27. Shell/store small (n28, n29, n32-n35) (`0e62d21`): error-code doc and test;
        start-error log folder/advice per platform; `write_text_file` refuses a write without
        `expectedHash` (mock same; "kopie" reads the copy's hash first; an editor save of a
        never-loaded file is now refused: check new-file paths at the gate); `serialize`
        queue cleanup; session/filter saves serialised; doc comments moved. Bindings
        regenerated (doc comments only).
  - [x] 28. Policy, dead code, docs (m59, m60, m62, n2, n3)
    - [x] Item 16 leftover (`fa19e3e`): a gast reads one `opdracht.json` of its own vak (was
          always refused); judged by its content as an exam is, a delete by its path.
    - [x] n2 (`300c3fc`): golden built in a temp folder, replaced only after a full run;
          `tools/build-cli.mjs` asks cargo for the target folder; a run changes no byte.
    - [x] n3 (`15ceaf1`): comment on the previous year's students says what they share.
    - [x] m59 commands (`f06d772`): `ensure_dir`, `read_text_file`, `ai_presets` removed everywhere;
          tests use `read_text_file_versioned`.
    - [x] m59 core (`b665f98`, `f90e5c7`): 5 modules and 200 items `pub(crate)`,
          `#![warn(unreachable_pub)]`; `check_schema` gone, test helpers `cfg(test)`;
          `KeyFile::rotate` kept (planned). Clippy failed on `build.rs` in a clean build: fixed.
    - [x] m59 UI (`62ef6ef`, `5580106`): dead exports deleted (`requestCloseModal` too), 200 no
          longer exported; `npm run knip` (`knip.jsonc`) in the CI policy job; root dev
          dependencies `pdf-lib`, `pdfjs-dist` had no user and are gone.
    - [x] m62 (`13c177e`): tauri check on all four crates, `npm audit --omit=dev` in CI, SPDX also in
          `.hbs`, `.ps1`, `.py`, `.jsonc`, `.xml`, `.plist`, ESLint import rules for
          `@tauri-apps`, `components/`, `editor/`. Not enforced (would need a refactor): shell,
          screens and modals import each other; three components import the shell.
    - [x] m60 (`ce574cd`): docs sweep (README, architecture, release, licence list, ADR-0002 with the
          120 s render limit, ADR-0009, manual test list, module docs); no behaviour change.
  - [x] 29. Tests that depend on time (m61) (`3d25a69`, `031e315`, `7072ae8`, `09905f7`,
        `3da6528`): fake timers in quit-guard/one-at-a-time tests; gated compile in the
        editor close test; `render_time_limit()` (120 s outside tests, `with_render_limit` in
        tests) with looping-Typst timeout tests; watcher tests wait on signals; the 7
        `waitForTimeout` in the CI e2e specs replaced by real conditions (each changed spec
        3x green, `visual-ci-chromium` 186/186; `visual-ci-webkit` only checkable in CI).
  - [x] 30. Points rounding (n49, decision 224) (`df63534`): comments at the three punten
        sites, one sentence in CLAUDE.md; no behaviour change.
  - [x] 31. Follow-ups from the user's answers (2026-12-15, decisions 229-232):
        m46/230 (`c765a2f`) UI `studentJaarlaag` = `student.jaarlaag` first, quirk B36
        updated; m31 (`785a25d`) mock seeding of an empty folder writes `school.json`
        `minAppVersion` 0.47.0; m22/229 (`6ba4664`) image backups in
        `work/<opdracht>/<key>.undo`, cleared on the next apply and "Nieuw gesprek", the
        applied line keeps "Ongedaan maken" (core, panel, mock, e2e; bindings comment).
        Chromium e2e 606. n60, m30: nothing to do. Empty/non-digit `jaarlaag` falls back to
        the stamklas in core numbers (`82e72d5`, `student_jaarlaag` as the UI; no golden
        changed) and the mock numbers. Not changed: `sortStudents` orders the shared students file by
        stamklas digits (changing it would reorder the file).

## Step 54 (2026-12-12, on `step/54-normalise`): normalise data, migration code removed

Baseline: `cargo test --workspace` green (21 test binaries). Scope asked as MC questions at the
start (user's request); decisions 196-209 in `PLAN-2.md` section 1.

- [x] 54.1 Inventory: `docs/phase-2/step-54-normalise.md` (rules N1-N19, what is kept, what 54b
      removes). **Approved by the user (2026-12-12)**, with the proposals for the open points
      and decisions 207-208 (N20 resit observaties to the original, N21 PNG watermark cleared) and 209 (marker
      `genormaliseerd`, not `schema_version` 5).
- [x] Read-only banner fix (decision 201, `1bcc27b`): the sticky `.screen-head` (margin -24 px,
      opaque) covered the banner's bottom; banner margin 24 px; e2e `shell.spec.ts` "drawn whole".
- [x] 54.2a Normalise run (`22a0b9b`): `migrate/normalise/` (`mod.rs` entry, in-memory folder,
      CAS write past the guards via `locks::unlocked`, report `<zip>.normalise.txt`; `rules.rs`
      N7-N13, N15-N17, N21; `exams.rs` N4-N6, N11, N14, N20); waits for the three datafix
      markers; hooked in `state.rs` after them. 14 fixture tests.
- [x] 54.2b N17 app side (`2a11c4c`): `berichten-gelezen/<id>.json` `{ gelezen }` in core
      (`READ_DIR`, `read_state_path`; the generic file commands refuse the folder) and mock;
      Gegevenscontrole knows it; the user-file rev bump and `Store.refreshOwnUser` (review 48 m2)
      are gone; `data-files-v3.md`. `maatwerk-cli normalise (--dry-run | --apply --backup-dir)`
      (`46f71df`), end-to-end test. Version 0.47.0, Nieuw in deze versie (`d44b843`).
- [x] Gate on `d44b843`: fmt, clippy, cargo test (29 binaries), deny, lint, typecheck, unit 1674,
      licences, SPDX, notices unchanged, chromium e2e 592. Visual (local, gitignored win32
      baselines): 69 diffs = the 33 of 53e + the 12 views 53e changed afterwards x 3 themes;
      none from 54a.
- [x] Review of 54a (`docs/reviews/step-54a.md`): 0 B, 4 M, 8 m, 6 n. M3, M4, m8 decided by
      the user (decisions 210-212); all fixed but n6 (backlog); resolution in the file. 23
      normalise tests. Gate green again: clippy, cargo test (29 binaries), deny, lint,
      typecheck, unit 1675, SPDX, chromium e2e 592.
- [x] Pushed `fb30c15` for CI (full local suite green first); release exe and maatwerk-cli
      0.47.0 built. The user ran normalise on the real data: works.
- [x] 0.47.1 (user's list): Berichten opened from the menu (Scores invoeren on top, panel at
      once) built its context before the grid, from `session.activeObs` (empty): observatie tags
      struck through, `#` without observaties. `scoreThreadContext` reads the exam's observaties
      from the Store (Vitest `scores/berichten.test.ts`, e2e menu test); PO scores the same
      (`be09eba`). Berichten panel: the dialog animates its width (220 ms) with the content
      pinned, so no grid layout per frame (034); focus after the animation; grow measure waits
      (`b2dbe33`). Opdrachten/Rubrics: the filter sidebar moves 60 px and fades with the
      preview's curves; closing anchors the preview and plays it backwards. Version 0.47.1.
- [x] Found by the 0.47.1 bump (normalise test M1/M4): the run's N2 call of the wiskunde fix
      raised `minAppVersion` to the running app's version (0.47.1), against decision 209. User
      (MC): fix in normalise only; `fill_wis_subs_again` takes the version, the run passes
      `NORMALISE_MIN_APP_VERSION`; the standalone start-up fixes keep `APP_VERSION`.
- [x] 54.3 The user ran normalise on the real folder (0.47.0/0.47.1) and confirmed that no older
      Maatwerk copies are in use (user, 2026-12-12). 54a is not merged into `main` yet (ask at
      the end of 54b, or merge 54 whole).

### 54b: removal (baseline `c3a805e`: `cargo test --workspace` green, 29 binaries)

Sub-tasks, each green on its own commit:

- [x] 54b.1 Seal path (`17f7935`): `maatwerk-core::devtools` (out of `migrate`): `seal_folder`
      (`maatwerk-cli encrypt`) and `seal_in_place` (test folders) seal a plain folder of the
      current shape under a KEK, `schema_version` 4 + `genormaliseerd`; `walk_all` and
      `NORMALISED_MARKER` in `storage`. Tests on a hand-built plain folder.
- [x] 54b.2 Tests and CI on sealed folders (`61b9f8b`): `Storage::create_with_lock_dir`
      (`init_encrypted` + open; `init_encrypted` writes the marker too) in every test setup that
      opened an empty folder; raw test writes seal at the physical path; numbers golden sealed
      per case; CI seals the school fixture with `encrypt --test-key`. Found with a temporary
      probe (plain open refused): 250 tests, now 0 outside the migration, refusal
      (`schema_version_c1`, `review_18_m1`) and validate tests, which go with 54b.3/54b.4.
- [x] 54b.3 Refusal + removal (`0b94010`): `storage::check_folder` (Storage::open and
      validate): only `schema_version` 4 + `genormaliseerd`, an encrypted folder whose
      config.json has not synced, or a new empty folder; else `UnsupportedFolder` (replaces
      `needs_migration`/`migration_blocked`; decision 201 text in `storage::OLDER_FOLDER` and the
      start screen). `migrate` gone; Tauri `auto_migrate`, datafixes, `migrate_data_folder`;
      UI migration screen (+ dead `issueTable`); CLI `migrate`, `rename-ids`, `normalise`;
      validate v2 leftover (N18). The v3 data fixture is now `tests/fixtures/folder` (plain,
      sealed per validate test). Gate so far: clippy, cargo test (28 binaries), lint,
      typecheck, unit 1672, chromium e2e 592.
- [x] 54b.4 No plain codec (`12ec89d`): `Codec::new_folder` (no key yet: only plain-kept
      files map, others refused `key_file`); `Codec::for_folder` runs `check_folder` (the CLI
      `stats` read a plain folder as empty before); snapshots always Stored. Watcher engine
      tests on `Codec::test_encrypted`. cargo test 28 binaries green.
- [x] 54b.5 Tolerances N1-N21 (`2708a01`, `c46a8f4`, `2d34b12`, `d6fd800`). Kept on purpose:
      `withExamDefaults` (save-side only), UI `studentId` number case (the Store's callers pass
      numbers), a numeric jaarlaag (never normalised), a rubric's single `subject` (current
      shape), `examStructureMode` reads `roman` for an exam without one (a PO). Golden
      `ids.json` `fullName` updated (N12). All checks green, e2e chromium 592.
- [x] 54b.6 Docs (`9bbaef7`). Gate on `9bbaef7` green: fmt, clippy, cargo test, deny, lint,
      typecheck, unit 1670, licences, notices (unchanged), SPDX, e2e chromium 592. Not run:
      webkit, visual. Review `docs/reviews/step-54b.md`: 0 blockers, 0 majors, 6 minors, 6 nits.
      Fixed: m2 (N20 single-exam path), m3 (single `subject` in mock/Store), m5 (stale docs),
      m6 (CLI `numbers` refusal test); checks green again, e2e 592. m1 and m4 fixed too (user
      2026-12-12): a snapshot without the 0.47 marker is no restore source; `encrypt` seals only
      a marked folder (the generator writes the marker). All checks green, e2e 592.

**Next action:** merged into `main`, tagged `step-54`. Push when the user asks.

## Step 53e (2026-12-11, on `step/53e-onvoldoende`): onvoldoende counts, card warning

User's list; decisions 191-195 below.

- [x] Cards (`0b36837`): Groepen (group and jaarlaag cards) and Toetsen cards say "2 onvoldoende
      (9%)" instead of "9% onvoldoende". Count: `failCount` (the crate's averages histogram left
      of the pass line, the same students as its %) or `isFail` per exam grade.
- [x] Group overview and jaarlaag overview: `failsSummary` (`group-overview/model.ts`) after
      "N leerlingen" in the subtitle (the "klik een naam" hint is gone) and in each jaarlaag class
      row; with an SE column "R: … · SE: …".
- [x] Toetsen card "ongeldige score" (first attempt in `0b36837` blamed a stored N: wrong, the
      Store decodes "N" to null; review M1). Cause: "2,0" typed or pasted over the question's
      max was stored as text; after the max was raised the grid read the comma (2 points), the
      crate did not (0 points, card warning). Fixed per decision 192: crate `ScoreValue::of`
      reads the first comma (crate test, reference golden `string-numbers` exception in Rust and
      TS); `normalizeScore` stores any finite number as a number (golden `normalizeScore`
      exceptions in the test); grid row status, grid toast and card use one rule
      (`isInvalidScore` = the crate's `scorePoints` on the value); start-up datafix
      `migrate/score_numbers.rs` (claim, backup, `minAppVersion`, marker `scoresAlsGetal`). The
      card names the vragen: "ongeldige score (vraag III3)". e2e G14 (stored 9), G14d.
- [x] Version 0.46.5, Nieuw in deze versie entry.
- [x] Review (2.3): `docs/reviews/step-53e.md`, 0 blockers, 1 major, 2 minors, 4 nits; fixes
      above, resolution in the file.
- [x] "Wat is nieuw" renamed "Nieuw in deze versie" (decision 193): dialog title, user menu,
      Over Maatwerk, changelog heading; ids, file names and the preference stay.
- [x] Second review of the grade-touching code (user): 0 blockers, 0 majors, 2 minors, 2 nits
      in `docs/reviews/step-53e.md`; m2-1, m2-2, n2-2 fixed (decision 194), n2-1 left.
- [x] Gate on the final tree: fmt, clippy, cargo test (28 binaries), deny, notices, lint,
      typecheck, unit 1670, SPDX, licences, chromium e2e 591, school fixture validate/migrate.
      Visual (local): 33 diffs = 24 known + screen-groepen, admin-groepen,
      modal-groep-leerlingen x 3 themes. CI baselines of the 11 changed light views dropped (user,
      MC): CI writes new ones as artifacts for review.
- [x] Pushed `f8232ae`; exe built.
- [x] User remarks: plural on Toetsen, onvoldoendes in the exam overviews (decision 195). CI
      baselines of the six modal-overzicht-* views and modal-po-overzicht-cijferverdeling dropped.
- [x] Gate green; third review (decision 195): 0 B, 0 M, 2 m, 4 n; m3-1, m3-2, n3-1 fixed, n3-4
      for the user. CI `f8232ae`: WebKit e2e race in two tests, fixed (`5ef9de0`).
- [x] Pushed `231314c`.
- [x] User: PO overview subtitle and klas headers get the fails too (decision 195,
      `examFailsText`); the Cijferverdeling cards already had the new text. CI baselines of the
      other five modal-po-overzicht-* views dropped.
- [x] Pushed `ac7bb58`: CI 48767326390 green on all jobs; it wrote the 23 dropped views per
      platform (the same 23 on all three), committed from the `visual-*` artifacts (`7fec83f`,
      user OK 2026-12-11).
- [x] User (2026-12-11): merge. `step/53e-onvoldoende` (contains 53c and 53d) merged into
      `main`; tags `step-53c` (`26058c8`), `step-53d` (`11c858b`), `step-53e` (merge commit).

**Decision 192 (user, 2026-12-11, MC, review 53e M1):** a score text that is a number is a
number. The app stores a typed or pasted number as a number, also over the max (red, warned); a
one-time datafix at start converts the existing numeric texts; and the crate reads a decimal
comma in a stored score as well, so grid and crate can never differ again. Numbers change only
for students with such a text (0 points before, its value now); the fixtures have none.

**Decision 193 (user, 2026-12-11):** "Wat is nieuw" is called "Nieuw in deze versie".

**Decision 194 (user, 2026-12-11, MC, second review m2-1, n2-2):** only scores valid under the
question's current max lock that max (Toets bewerken); a score over the max no longer blocks a
change. The score number fix raises `minAppVersion` only when it converts a file.

**Decision 195 (user, 2026-12-11):** Groepen says "onvoldoende" (short for "N leerlingen
onvoldoende"); the Toetsen tab says "onvoldoendes" (exam results): cards, the exam and
verzameloverzicht (summary line on every tab, each class header in Resultaten, the
Cijferverdeling cards) and the PO overview's Cijferverdeling. One is "1 onvoldoende", as Scores
invoeren already did. `examFailCountText` next to `failCountText`.

**Decision 191 (user, 2026-12-11, MC):** the new texts say "onvoldoende" for any count ("2
onvoldoende (9%)"); Scores invoeren keeps "5 onvoldoendes (20%)". An overview with an SE column
(upper school, or a PTA test) shows both, labelled: "R: 2 onvoldoende (9%) · SE: 1 onvoldoende
(5%)"; else only the year average's.

## Step 53d (2026-12-10, on `step/53d-multi-subcategory`): several wiskunde subcategories

Decision 188 below (in the 0.46.3 section). Branch name the user's (53d, not 54).

- [x] Core (`0db60d7`): `exam_wis_subs` / `exam_wi_variants` (rights/scores.rs), rights,
      `byVariant`, Berichten badge, Gegevenscontrole, locks (`guard_wis_subs`, `subcategories`
      a family field, PO scope without subcategory, observatie links by variant), schema.
- [x] UI (`118d1c3`): `domain/wis-subs.ts`, `wis-renumber.ts`; Nieuwe toets and PO form
      multi-select; Toets bewerken, PO bewerken and Verzamelkaart bewerken edit them (family:
      Verzamelkaart only) with the renumber note (`modals/wis-sub-field.ts`); save asks about
      observaties that miss a subcategory (`modals/obs-variants.ts`); opdrachten and offered
      observaties by variant; rapport leeradvies per student (`studentAdviesVariant`); the RTTI
      uitleg of a multi-subcategory rapport stays one block (first variant file, then `wi`):
      per student would need a Typst template change. Mock locks and numbers mirrored.
- [x] Tests: core 611, UI unit 1645 (+12), chromium e2e 588 (2 new, 3 updated), visual: only
      the 18 known 0.46.3 diffs.
- [x] Review (2.3): `docs/reviews/step-53d.md`, 0 blockers, 2 majors, 4 minors, 4 nits.
- [x] Fixes (decision 189 below): start-up fix `migrate/wis_subs.rs`, write rule
      (`wis_sub_problem`, mock `wisSubProblem`), M2 advice fallback, m3 tests, m4; fixture
      generator (school hash), e2e `obs-opd` onderbouw. Resolution in the review file.
- [x] Typst template: optional `student.uitleg_rtti` (`rapport.typ`, markup check names the
      student, `buildRapportData` sends it for a multi-subcategory test; typst-contract.md).
- [x] Score grid header: in an exam that mixes lone vragen and opgaven with several, a lone
      vraag's fourth line is a non-breaking space (`screens/scores/cells.ts`), e2e
      `score-grid.spec.ts` "lines up".
- [x] "Wat is nieuw" (decision 190; since 0.46.5 "Nieuw in deze versie", decision 193):
      `ui/src/changelog/wat-is-nieuw.md` (entries 0.46.3 and 0.46.4: the user reviews them), `domain/changelog.ts`, `modals/wat-is-nieuw.ts`
      (after login in `showUserBadge`; preference `lastSeenVersion`; a gast's in the local
      session `lastSeenByUser`), user menu item, Over Maatwerk button. The mock build shows the
      automatic dialog only with `window.__maatwerkWatIsNieuw` (e2e `wat-is-nieuw.spec.ts`). A
      unit test demands a dated section for the package version: write it with every bump.
- [x] Version 0.46.4 (`614f470`). Full suite: fmt, clippy, cargo test (28 binaries), lint,
      typecheck, unit 1658, SPDX, licences, chromium e2e 590 green. Visual: 24 diffs = the 18
      known 0.46.3 ones + user-menu-teacher/admin x 3 themes ("Wat is nieuw" item), intended.
- [ ] `npm run build:exe` (user), then report. Open: user OK on the 53c numbers, the visual
      baselines, the Wat-is-nieuw texts; then merge 53c and 53d into main, tag, push for CI.

**Decision 190 (user, 2026-12-10, MC): "Wat is nieuw", now "Nieuw in deze versie" (backlog
"Changelog after an update").**
The last-seen version is a field in the gebruiker's file (shared: once per teacher, any PC). The
changelog is a Dutch Markdown file in the repo, one `## <versie> (<datum>)` section per version
with bullets for teachers, bundled at build time; Claude writes the entries per release, the
user reviews them. First time (no last-seen version): only the current version's entries, then
stored. After login on a newer version the dialog shows every version since the last-seen one,
however old. Reopen from the user menu and from Over Maatwerk; there a version older than 3
months (by its date) is no longer shown. A gast sees the automatic dialog too.

**Decision 189 (user, 2026-12-10, MC, review 53d M1/M2):** no wiskunde test or PO without a
subcategory after this version. A one-time datafix at start (as the stamklas fix: claim, backup
zip, `minAppVersion` raised to this version, marker in `config.json`) gives every wiskunde exam
without one: jaarlaag 1-3 `onderbouw`; 4-6 the subcategories of the groups of the students with
data in its family, all four when it has none or when a scored student is in no group of a known
subcategory. The core then refuses writing a wiskunde exam without one (4-6: at least one of
A-D; 1-3: `onderbouw`, set by the app, never chosen). PO's follow the test rule (add always,
remove while no data). M2: a student's leeradvies is their own subcategory's file, else
`wi_<jaar>`, else the defaults; never another subcategory's.

## 0.46.3 fixes (2026-12-10, on `step/53c-fixes`)

User's list of bugs and one feature, decisions 182-187 (MC answers in the session).

- [x] Opdrachten genereren (182, `ff3594c`): the koppelingen column scrolls (a shrinking flex
      child clipped it), 50/50 in a 1320 px modal, sideways scroll below 400 px a column, a long
      title ends in "…", a student row per opdracht (`pairKey`, unit tests).
- [x] Scores invoeren: the modal shrinks back when Berichten closes after growing for a wide
      table (`83bffb0`, failing e2e first); "5 onvoldoendes (20%)" in the status line (183,
      `3dc8c5c`).
- [x] Wiskunde variant overview (184, `2c7fc6e`): core `byVariant` (no crate change; the core
      reads the subcategory at load as it does `diagnostic`), mock mirror, overview columns
      filtered by `groupFitsExam`. Number goldens and parity unchanged (no variants in the
      fixtures). **Numbers change for wiskunde variant classes: user OK needed before the
      merge** (PLAN-2 2, Numbers).
- [x] Badges `4A01` (185, `8175734`): `examNumber` everywhere a number shows, core Berichten
      badge too; per-variant numbering; backlog item for step 54 (renumber).
- [x] Toetsen filters (186, `6ff49b5`): Periode, Subvak / Jaarlaag.
- [x] CSV export (187, `2faace8`): `csv-export.ts` (pure), `csv-save.ts`, `grid-data.ts` (row
      builder out of `build.ts`), `poCsvRows`; `save_text_as` picks the CSV filter for `.csv`.
- [x] Version 0.46.3 (`ebefc11`).
- [x] Full local suite (2026-12-10): cargo fmt/clippy/test, npm lint/typecheck/test, SPDX, all
      chromium e2e green after `3394007` (a gast cannot export; tests list the new item and
      the Periode group). Visual: 18 diffs (6 views x 3 themes: splash (version), screen-toetsen,
      screen-toetsen-po (Periode group), modal-scores (onvoldoendes), modal-opdrachten-genereren,
      exam-menu), all intended; diffs in `ui/test-results/visual-*`.
- [ ] Visual baselines: update after the user's OK.
- [ ] User OK on the wiskunde numbers; merge into main, tag, push for CI.

**Decision 188 (user, 2026-12-10, MC): a wiskunde test or PO for several subcategories.** Not
built yet. Bovenbouw: at least one of A-D required, several allowed (onderbouw stays
`onderbouw`). Data format: one subcategory stays `"subcategory": "wisa"`; several are written as
`"subcategories": ["wisa", "wisc"]` without `subcategory` (older versions then show the test for
every group). A group fits when its subcategory is in the set (`groupFitsExam`, core
`rights::scores`, locks, Berichten access, overview `byVariant`, Toetsen filter): the score
dialog lists the groups of every chosen subcategory and each group overview shows the test.
Number: letters joined, shared count, `5AC03` = max sequence over A and C + 1, and it counts for
each of them (next A-only is `5A04`). Leeradvies: per student, the file of the student's own
group's subcategory (`wisa_<jaar>`, fallback `wi_<jaar>`). Editing with scores: a subcategory can
always be added and removed only while no student of it has scores; a change renumbers (5A03 +
C, with 5C03 present, becomes 5AC04) and the dialog says so before saving. Herkansing/inhaal:
inherit the parent's subcategories, fixed, and follow the parent's changes.

**Decision 188, matching (user, 2026-12-10, MC, after asking about overviews and opdrachten):**
observaties and opdrachten match a wiskunde test or PO by subcategory: an item fits when its
vakken name one of the test's subcategories (WisA-D); an onderbouw test fits only Wis OB; a test
without a subcategory (older data) fits every wiskunde item, as before. Rubrics have no
subcategory: PO rubric links stay as they are. Test editor: on Opslaan, when a linked
observatie misses one of the test's subcategories, one dialog lists them with the user's text
"Deze observaties zijn niet gekoppeld aan alle subcategorieën van deze toets. Met het opslaan
van deze toets worden de observaties automatisch ook gekoppeld aan de subcategorieën van deze
toets waaraan ze nog niet waren gekoppeld."; OK saves the observaties (vakken + the missing
variants) and then the test; Annuleren saves nothing (no link that does not fit). Existing
links that no longer fit: Gegevenscontrole lists them, the write guard only refuses what a
write newly breaks (as now). Group overviews: no extra decision (columns by `groupFitsExam`,
numbers by `byVariant`, an A+C test counts in A and in C).

**User (2026-12-09), decision 157:** step 52's CI is skipped and there is no 0.45.0 release:
step 53 holds all of step 52's code, so step 53 is pushed for CI and released as 0.46.0. No
renumbering. `minAppVersion` 0.45.0 stays (0.46.0 meets it).

**CI run 48272625778 (step 53) failed; fixed and pushed again (user, 2026-12-09):** cargo deny
advisories (serde 1.0.229 yanked; `Cargo.lock` to 1.0.230); WebKit e2e G65 (a scripted focus is
not keyboard focus in WebKit: the test asks `focusVisible`); versies "Versie B" and "counts
once" (WebKit reported the import cut off by the second navigation: wait for the first page to
settle). The macOS flake in `editor.spec.ts:131` was a crashed WebKit, passed on retry.

**CI run 48287607256 (step 53):** all three builds green; only "Third-party notices up to date"
failed (the serde bump: `THIRD_PARTY_NOTICES.txt` regenerated). The 17 CI baselines per
platform it wrote are committed from the artifacts (all new files, no existing one changed;
spot-checked). Windows flake `platforms.spec.ts:29` (first-run region not found), passed on
retry. **CI run 48301999038 on `ca97e3f`: all four jobs green.**

## Step 53b (2026-12-09, on `step/53b-visual-workflow`): Visual and workflow optimizations

Plan: `PLAN-2.md` step 53b, task text `docs/phase-2/step-53b-prompt.md`, decisions 158-172.
Step 53 merged into main by the user's request (merge `98e1137`, tag `step-53`).

- [x] 53b.1 Design files committed (mocks `R1*`, screenshots `design/step-53b/`, prompt, README
      row 100-109 and section 4.19).
- [x] 53b.0 Screen catalogue (`npm run catalogue -w ui`, `maatwerk-cli render-serve`; made
      before the design round on the old branch `step/53b-visual-backlog`, cherry-picked; see
      `docs/testing.md`). It made the screenshots in `design/step-53b/`.
- [x] 53b.1b Conflict list for the user, answered (decisions 173-179).

Conflict list answered by the user (2026-12-09): decisions 173-179 in PLAN-2.md section 1
(verzamelkaart per schoolsoort; unknown wiskunde variant after A-D without a card; presence
writes; animation on Rubrics and Opdrachten only; header bar only for single-render PDFs; the
ranking lines stay without the histogram; sectie Instellingen in the same layout). Found in the
code, no question: tags store the gebruiker id (034 is rendering only, no migration); a score
file's `_meta.updatedBy` plus the sync event's before/after give the cell (no format change);
crate `stats`/`boxplot`/histogram over all students covers the jaarlaag numbers (SD over all
students together); grenswaarden defaults are already 40/70; placeholders start with
"Bijvoorbeeld: " (stripped when filling); one deep link (`shell/notices.ts` -> `gegevens`) maps
to Onderhoud.

- [x] 53b.2 Login spacing 003 (`e568fd7`), filter separator 010 (`7b43376`), scrollbar gutter
      (`73a71c1`; a dialog turns the page gutter off, else the backdrop left the strip uncovered).
      Visual baselines not updated (after the user's OK). Scratch screenshots: a local
      `ui/playwright.scratch.config.ts` + `ui/e2e/zz-scratch*.spec.ts` (in `.git/info/exclude`)
      against `npm run dev:mock -w ui -- --port 1430`.

- [x] 53b.3 Presence 021 (`e62cb14`: 60 s heartbeat, 150 s offline/aanwezig, writes per
      decision 175, a colleague's synced score marks them aanwezig and moves their cursor, status
      dot 26/32 px); Berichten tag names 034 (`467fd50`: rendering only, core preview too).

- [x] 53b.4 Rapport checkbox 035 (`028fd52`): `exam_info.show_histogram` (default true, goldens
      unchanged), ranking lines stay; `Dialog.setLoading` = the shared 3 px header bar.

- [x] 53b.5 Opdrachten genereren B 036-038 (`2921391`): two columns, rows table, students per
      class with search, shared footer (`arrangeFooter` takes any `data-align="start"`), real
      progress bar + `Dialog.setProgress`; header bar in Afdrukken/rubric/rapport; fix: a ticked
      checkbox counted as typing (`isEditing`). CSS in `styles/opdrachten-genereren.css`.

- [x] 53b.6 Filter and preview animation 062/068 (`7936f35`): cards measured before the sidebar
      changes and re-pinned in place (no grid jump), 240 ms together, Filters button after 120 ms,
      reduced motion 150 ms crossfade.

- [x] 53b.6b The tabs scroll `#scroller` under the top bar (`450e758`, user after the visual
      diffs): the top bar, splash and editor span the window; the gutter only on `#scroller`.
      Local WebKit: `po-grading.spec.ts:431` (drag and drop) fails with and without this change;
      check at the gate.

- [x] Visual baselines (user OK 2026-12-09 on the diffs): local `visual` updated (195/195 pass);
      the 45 changed light views removed from `ui/e2e/visual-baselines/` on all three platforms
      (135 files), so the next CI run writes them: copy each platform's folder from the artifacts
      and commit (docs/testing.md). Not pushed yet.

- [x] 53b.7 Verzamelkaart and jaarlaag overview 015-020 (decisions 161, 162, 173, 174):
      `domain/cohorts.ts` (cohort = jaarlaag x vak x schoolsoort set x wiskunde variant; two or
      more classes; counts every class of the year; card before the first shown class; an
      unknown bovenbouw wiskunde variant sorts last without a card). Card numbers: crate
      `statsOfAverages`/`histogramOfAverages` over the distinct students' shown averages (no
      crate change, no STOP). Modal: `openJaarlaagOverview` = the group overview over all
      students (`openOverview(scope)`), `group-overview/jaarlaag.ts` adds the class rows
      (Resultaten), boxplot blocks (collapsed, Alles uitklappen) and Observaties per groep
      (Alle toetsen = at least once; one exam = that exam). Choices without the user: the
      schoolsoort is in the title only when the jaarlaag has several ("Jaarlaag 4 · Havo"); a
      class's schoolsoort set is its key ("Havo, Vwo" is one cohort); a student in two classes
      of a cohort is listed under the first. e2e: `overviews.spec.ts` jaarlaag test;
      `.g-card` locators narrowed to `[data-group-card]`. Visual: the Groepen view changes.
- [x] 53b.8 Instellingen rebuilt (decisions 170-172, 179): `components/settings-menu.ts` holds
      the save bar (`#settings-save`), the orange dot, "Wijzigingen opslaan?"
      (`saveChangesDialog`, also on another page, another tab and logout via the async
      `setLeaveGuard`), page intros and `aliases` for old ids (`gegevens`, `rapporten` ->
      `onderhoud`; `snapshot-list` -> `snapshots`; `editor`, `ai` -> `programma`). A page
      returns a `SettingsPage` handle; any `input`/`change` outside `[data-no-dirty]` marks it
      dirty (switches and the gemiddelden segments now emit `change`). Pages:
      `screens/instellingen/card.ts` (card head, 200 px form rows); School plain inputs,
      schoolsoorten and images staged; Secties one table, staged, one person one role;
      instellingen.json pages save only their own fields (`instellingenPart`); RTTI-uitleg
      three cards, "Standaardtekst invullen" (empty fields only) and "Standaardwaarden
      herstellen" (`defaultTabData`, 40/70); Onderhoud = Gegevenscontrole + Afgedrukte
      rapporten cards. CSS `styles/instellingen.css`. Not built from board 109 (no API):
      snapshot size and a per-snapshot Herstellen. e2e updated (beheer, accounts, rights,
      gast, quirks, views); new e2e for the save bar and the fill buttons. Visual: every
      Instellingen view changes; view names now per page.
- [x] 53b.9 Performance, measured (numbers in the commits): 070 (`fd9cd7f`) the icon buttons
      used a button's own font (Arial), so each of 224 icons went through the system font
      fallback on the first open, and they skipped the embedded emoji font (T2 drift in the
      picker): now `font-family: var(--font-ui)`, grid filled one frame after the form; first
      open 194-212 ms -> modal 24-32 ms, icons 60-72 ms (1x CPU). 034 (`b615396`) the panel
      toggles the dialog width at once (inline transition off), slides in with a transform;
      closing no longer re-renders every grid. Stutter at 4x CPU: open 538-690 -> 196-486 ms,
      close 640-821 -> 279-312 ms. Scratch perf specs `ui/e2e/zz-scratch-*.spec.ts` (excluded,
      local) against `npx vite preview --outDir dist-mock --port 4174`.
- [x] 53b.10 Bug 086 (`3119fc9`): the editor's avatar posts `editor-user-menu`; the menu opens
      over the editor (z 900 > overlay 500) and closes when the window loses focus to the frame;
      Uitloggen first sends `maatwerk-close-request` (the editor saves and closes). Test first.
- [x] 53b.11 `aanwezigheid/` cleans itself (decision 180): core `presence::tidy` at start (next
      to `prune_stale`, `src-tauri/src/state.rs`) and `presence::tidy_report` in
      `validate_data_folder`; the mock the same. Tests first (core 3, mock 1).
- [x] 53b.12 The invalid-score toast closes itself (decision 181): `persistentError(msg, key)` and
      `closePersistent(key)`; the grid keys it by student and vraag and closes it when the cell
      gets a valid value or is cleared (undo and redo too). e2e G14b written first.
- [x] 53b.12b Modal width (user, 2026-12-09): cause: decision 122 names Scores invoeren and the
      PO scores, but step 48a (`8904704`) turned `grow` on only for the overviews and the profile;
      Scores invoeren kept `min(100%, 1320px)` (half of a 2560 px screen) and the PO scores
      1320 px, so a wider grid scrolled inside. Not a timing problem. Also, `grow` measured
      only `body.scrollWidth`, which never sees Scores invoeren's grid: it scrolls in
      `#sc-grid-container` under a body with `overflow: hidden`. Fix: `grow` takes the
      scroller's selector, adds what it hides sideways, re-measures on size changes
      (ResizeObserver); both score modals grow, without a width animation (034). e2e G14c
      (2400 px window, 40 questions) written first: 976 px hidden before.

- [x] 53b.13 Gate and review (2026-12-09): cargo fmt, clippy, test, cargo deny, SPDX, lint,
      typecheck, unit tests (1600) and chromium e2e (584) green; local WebKit 579 passed, 3
      failed, all three drag and drop (`dragTo`: po.spec 267, 324, po-grading 445), the known
      local WebKit drag problem (see 53b.6b); CI decides. Review `docs/reviews/step-53b.md`:
      0 blockers, 3 majors (M1 pages of one file conflicting, M2 presence cleanup in an
      encrypted folder, M3 Secties overwriting other vakken) all fixed with tests; m2, m4, m5,
      m7, n1-n3, n5 fixed; m1, m3, m6, n4, n6-n8 to the backlog. After the fixes: clippy,
      unit tests (1600), chromium e2e (583) green. Open: the user's OK on the visual diffs, then
      baselines, merge, tag, CI, release number (0.46.1 proposed). Visual: 14 views x 3 themes differ (Groepen x2,
      Instellingen x7 of which `onderhoud`/`programma` are new names, modal-scores,
      modal-po-scores, modal-observatie-edit/new, modal-groep-leerlingen: only a hover on the
      Boxplot tab, the test's click lands elsewhere now). Baselines wait for the user's OK.

- [x] 53b.14 After the report (user, 2026-12-10): OK on the visual diffs (local baselines
      updated, 186 pass; the CI baselines of Observatie bewerken/nieuw and the PO scores removed,
      the next CI run writes every missing view: copy them from the artifacts and commit);
      release number agreed as 0.46.1, then two small additions, so the version is **0.46.2**.
      (a) A lone vraag in an alpha opgave reads "4", not "4a" (`3846dd5`): display only, the
      saved number keeps its letter; `loneQuestionIds`/`questionLabels`/`examQuestionLabels` in
      `domain/question-structure.ts`, used by the grid header, Toets bewerken, rapport, the
      Toetsoverzicht chart, opdracht names, berichten (now "II2", was "II.2") and the toast.
      (b) The PO score table takes the light tokens in dark mode like `.score-grid`
      (`610d64b`); the Claude Design dark mode run is on the backlog. No separate gate or review
      (user). Unit tests 1602, chromium e2e 583 green. `main` (step 53) and tag `step-53` pushed.
      CI run 48507472904 failed: `ui/tests/theme.test.ts` finds the token rules by their exact
      selector (fixed in `test(theme)`, run 48508590683). Full local suite after the fix, on the
      pushed commit: fmt, clippy, cargo test, cargo deny, SPDX, licences, lint, typecheck,
      `npm test`, chromium e2e 583, visual 186 (splash shows the version: local snapshots
      updated) green; WebKit 580 passed, 3 failed (the known local drag and drop: po-grading 445,
      po 267, po 324). Release exe 0.46.2 built for the user's test on a data copy.

- [x] 53b.15 CI run 48508590683 green on all jobs. The 45 views per platform it wrote are
      committed from `visual-macos`, `visual-windows`, `visual-linux` (62 per platform; the 17
      kept ones identical to the artifacts). Backlog: "Changelog after an update" (user,
      2026-12-10). Merged into `main` (merge commit, tag `step-53b`) and pushed (user).

**Next action:** none in step 53b; next step per `PLAN-2.md` after the user's word.

**53b-a done (2026-12-09).** Not yet done in 53b-a: visual baselines (after the user's OK, item
11). The scratch screenshot setup is local only (see 53b.2).

**Next action (53b-b, next session):** item 7, verzamelkaart and jaarlaag overview (015-020,
decisions 161, 162, 173, 174): find the group -> variant mapping (`groupWisSub` in
`ui/src/domain/rights.ts`: the `subcategory` field, else the name), one card per jaarlaag x
schoolsoort (wiskunde: x variant), classes with an unknown variant after A-D without a card;
numbers from the crate functions over all students (`stats`, `boxplot`, histogram; STOP if one is
missing). Then items 8 (Instellingen 170-172, 179), 9 (performance 034, 070, measured), 10 (bug
086, failing test first), 11 (`aanwezigheid/` cleans itself, decision 180: startup deletes
every file that is not a readable `<userId>.json`, next to `presence::prune_stale`;
Gegevenscontrole deletes problem files there silently, read-only folder: only hides them), 12
(the invalid-score toast closes itself once the cell is valid, decision 181; failing test
first), 13 (gate, review, report; the CI baselines of the changed views come from the next CI
run; ask the release number, 0.46.1 proposed). Visual diffs: user OK, local baselines updated.

## Step 53 (2026-12-08, on `step/53-backlog`): Backlog

Plan: `PLAN-2.md` step 53. **User (2026-12-08):** "work out a logical order for the backlog, then
work it until every item is handled, then gate and review"; at the session limit save STATE and
stop (no automatic continue). Baseline green (cargo, node). Triage of `docs/backlog.md` against
the code by two read-only subagents (about 120 open items; done/obsolete ones are struck in 53.0).

**User (2026-12-08), decisions:** (48 m2) `mark_read` bumps `_meta.rev` and updates the user
cache now; a separate `berichten-gelezen/<id>.json` goes on the step 54 inventory. (48 m5)
"Herstellen uit snapshot" refuses `berichten/` files, the delete confirm says snapshots keep the
text until they expire, `data-files-v3.md` notes it. (48 m6) "Getagd" and "@ jij" in the menu are
a thread property (ever tagged by someone else); the card's "@" stays unread-only. (48 m3) grace
window: messages by others up to 10 minutes before the last-read time that this PC has not seen
count as unread; the limit goes to `quirks.md`.

Order (one commit per sub-task; ✓ = done). Not in 53: X-02/deps, quick-xml, emoji font, 29c n5,
M-SYNC and manual re-checks (step 55); 8b "jumps after an error" (After 1.0, L).

- [x] 53.0 Backlog bookkeeping: strike done/obsolete/by-design items, move the deferred ones.
- [x] 53.1 Core writes and rights: 35-36 m4/m6/n2, 37 m4, 50 m1/m2/n2 + 52 n4, 52 m4/m5/m6/n6/m8,
      41b m4. Done: score-write check fails closed on an unreadable file (m6); PO grading checks
      own lines of every member before the first write (m4; the core already normalises); presence
      only through `update_presence`, a gast only its own file (n2, core + mock); gast copies and
      shares only its own sectie's items, before the PIN (50 m1, 52 n4); rubric copy drops and
      counts missing links, unique id per ms (50 m2); "Versie toevoegen" one at a time per PC
      (m4), source joins last with rollback (m5), tests (m8); Kopiëren naar mijn vak claims the
      id first and rolls back (m6, in the store, not a new command). Closed: 37 m4 (the scan runs
      only for a locked-field or scope change: rare), 50 n2 (category ids are per rubric), 52 n6
      (the guard's reads, accepted), 41b m4 to step 54 (goes with the migration code).
- [x] 53.2 Core small: 39 n1-n3, 37 n3/n5, 38 n1/n5, 19 n6/n7, 41 m7/n4/n7/n8/n11, 9 n6, 7a m2;
      splits `rights.rs` (+ `rights/scores.rs`), `ai/workspace.rs` (+ `workspace/context.rs`, 40
      n6). Done: 39 n1 documented, n2 merger reads before changing state; 37 n3 names the data
      folder, n5 Reference kind; 38 n1 doc; 19 n6 non-finite weging, numeric ids, diag wording;
      19 n7 CSP comment + ADR-0011 line; 41 m7 injectable wall clock in the watcher, n4 wrapped,
      n7 refusals name the student (core + mock), n8 `shutdown` once, n11 normalised vakken; 9 n6
      unreadable = clash, temp + rename; 7a m2 `stamp_issues` command removed (bindings).
      Closed: 39 n3 (the next edit's update clears it; a status-only update is not worth a new
      event), 38 n5 (core has no specta; the UI types `VakNumbers`), 41 n11 second half (one
      extra read). 48 n1/n3/n5/n9 moved to 53.3.
- [x] 53.3 Berichten: 48 m2-m8, n1-n9, 49 M1 rest. Done: m2 `mark_read` stamps `_meta` (new rev)
      and the main window reads the own user file again after a read (`Store.refreshOwnUser`);
      m3 grace window (`berichten/seen.rs`, per-PC `berichten-gezien.json` next to the session
      file, `ThreadView.unreadIds` for the divider; quirk B35); m4 open guards in the side panel,
      preview drawer and menu button, the 8 s timer clears only its own request; m5 restore
      refuses `berichten/` (core + mock), confirm text and `data-files-v3.md`; m6
      `ThreadSummary.taggedEver` for Getagd and "@ jij"; m7 e2e conflict copy and teacher taken
      off the groups; m8 the loaded thread's `linked` drives the `@` list (`onLinked`); n1 serde
      errors without the value, warned once per path; n2 `berichten.css` split in four (same
      order); n3 `pub(crate)`/`cfg(test)`; n4 tabpanel + listitems; n6 mock checks a full
      message; n7 doc line; n8 footer "Getagde leerlingen staan hier als &leerling." (visible
      text: tell the user). Closed: n5 (raise before the write, as every guard), n9 (obsolete
      since decision 126: every attempt has its own thread), 49 M1 rest (a rename shows after
      reopening; rare). Step 54 inventory: a separate `berichten-gelezen/<id>.json` (user).
- [x] 53.4 Numbers: 38 m2 rest/m5/n3/n4/n7, 33 m4 (observatie rule), 19 m9, 29c m7, 38 m4 measure.
      Done: 38 m2 `decimalen: 2.0` is 2 in core (`whole_decimalen`, not the crate), mock settings
      guard compares as `Value` (key order, missing vs null), mock vak limit in bytes; 38 n7
      golden cases a2/k1 and k2/a0 (additions only, no existing number changed); 38 m5 the group
      overview reads cells and r/SE of `group.subject`; 38 n3 an older generation keeps the
      cache; 38 n4 Toetsen cards use the core's stats and histogram; 33 m4 one TS helper
      `domain/summary-obs.ts` for the exam overview and the mock (the golden holds the mock to
      Rust); 19 m9 / 29c m7 Vitest for `yearComparisons` (B16 peers) and `cellTip`. Moved to
      step 55 (M-PERF-1 on the release exe): 38 m4 and 35-36 m5 measurements. Left as noted: 29c
      m7 rest (rttiTests, stale render) covered by the overview e2e.
- [x] 53.5 Store and sync: 37 m2/n6, 41 m1/m2 rest/n5/n9/n10, 44 n6, 52 m7, 50 m5/n3/n4/n6, 34
      (colleague's `opdracht.typ`), 51 `minAppVersion` watch and flaky vak-scope, 26-28 m2/n4/n5.
      Done: 37 m2 `loadObsUsage` per year, `obsUsageIncomplete` makes the delete guard and the
      Observatie bewerken locks fail closed (`lockAll`); n6 rubrics read once; 41 m1 an empty
      jaarlagen/schoolsoort list starts with the used values (`withUsedValues`; both are
      required on save anyway); m2 mock mirrors the toetstype rule (family rule accepted,
      header says why); n5 `changedAt` bounded; n9 + 44 n6 the core's `details.updatedBy` reaches
      the conflict text; n10 the question lock reads the whole score folder; 44 n6 `saving` before
      the duplicate check; 52 m7 + 53.1 mirror: the mock's gast copy raises minAppVersion, checks
      the own sectie, drops missing rubric links; 50 m5 shared observaties reload, n3 older
      `subject`, n4 renamed options redraw, n6 look saves report failures; 34 a colleague's
      `.typ` change re-renders the preview; 51 a `school.json` change checks the read-only status
      at once (e2e); 51 flaky vak-scope: the cause was the card menu closing on any scroll (the
      chip row shifts the page right after the click): the menu now follows its button and closes
      when it leaves the view (60/60 under load, the e2e workaround removed), plus a stale-render
      guard in `renderOpdrachten`; 26-28 m2 a removed photo's file is deleted, n4 one cache
      write, n5 a removed watermark leaves the screen. Vitest 1535, Chromium e2e 563.
- [x] 53.6 UI keyboard and small: 34 n7, 13/14 n6 `setBusy`, 26-28 n2/n3, 33 n3/n5/n8, 50 m3/n1,
      51 n2/n3/n5, 52 n2/n3, 49 n2/n3, 37 n1, 14 m3. Done: 34 n7 card menus by keyboard (first
      item focused, arrows/Home/End, e2e); 13/14 n6 `setBusy` keeps the button's nodes, used in
      Instellingen and Gegevenscontrole (migration screen goes in step 54); 26-28 n2 first vak
      tile focused, n3 sideways scroll does not zoom, group role; 33 n3 resits grouped once, n5
      stack label falls back to the title; 50 m3 focus stays in the chip row / goes to the title
      / into the sidebar, n1 commented; 51 n2 class removed, n3 settled in 52 (unused icon
      removed), n5 write actions disabled in a read-only session (`writeAction`); 52 n2 hint per
      path, n3 "+ Versie" disabled after Z; 49 n2 one initials rule (`domain/initials.ts`; the
      login keeps its capitals, user 2026-12-07), n3 the gap read from CSS; 37 n1 done in 53.1;
      14 m3 unused `.dlg-sticky` rules removed (the skeleton itself is not asserted: it shows
      too briefly to test without a race). Closed: 33 n8 (an outline fade between stacks:
      cosmetic, no design asks for it). Visible: menus by keyboard, disabled items when
      read-only, the version hint text, "+ Versie" after Z (tell the user).
- [x] 53.7 Splits: `screens/opdrachten.ts`, `preview-panel/panel.ts` (+ `pv-*`, 51 n6),
      `shell/filter-bar.ts` (50 m6), `toets-edit.ts`, `groep-edit.ts`, AI `panel.ts`/`composer.ts`/
      `editor-ai.css`, `berichten.css` (48 n2). Done: `opdrachten/menu.ts` (opdrachten.ts 573 ->
      501), `shell/filter-groups.ts` (filter-bar.ts 640 -> 540), `toets-edit-row.ts` (555 ->
      501), `editor-ai.css` in four files in the old order (1701 -> 558 + 373 + 330 + 450),
      `berichten.css` in 53.3. Moved to step 55's whole-codebase review (its checklist has "files
      over ~500 lines"): AI `panel.ts` (819, the run state machine) and `composer.ts` (657), the
      `pv-*` rename of the shared preview panel (51 n6; touches CSS, e2e and baselines),
      `groep-edit.ts` (505, at the limit), `rights.rs` done in 53.2.
- [x] 53.8 AI: 40 m7/m9 rest/n1/n4/n5. Done: n5 `DISABLE_AUTOUPDATER=1` for every CLI run; m7
      the Unix limit documented in ADR-0009 "Consequences"; n1 a failed save's rollback keeps the
      history "applied" (`keepHistory` through command, bridge, editor protocol; bindings); n4
      one helper `assignment::with_time_limit_or` behind `Guard::wait`; m9 the privacy test walks
      the run folder too (and says what the PDF search proves), a `detached` fake-CLI child and a
      Windows test that the job ends it, Vitest for two providers' pending images.
- [x] 53.9 Visible (user's eye): 47 "2 · Vragen" sentences, 50 m4 spec details, afkorting
      required, `u-*` cleanup (3a, 3a m7, 14), 33 n6/n7/n9 spec notes. Done: 33 n6/n7/n9 in the
      design README (current behaviour); afkorting: Gegevenscontrole warns about an active user
      without one (core test); 47 three sentences beside Puntentotaal / Bonuspunten / Diag.
      punten in Toets bewerken (`TOTAL_EXPLAINED`); 50 m4: counts "10 opdrachten van 24" /
      "16 leerlingen van 24" / "3 rubrics van 5" (`countOfText`; Observaties keeps "N
      observaties" as the spec says), empty states "Geen X bij deze filters." with a "Wis
      filters" link on Toetsen, Leerlingen, Rubrics, Observaties, Opdrachten
      (`emptyByFiltersHtml`, one document click handler in the filter bar), the sidebar slides out
      / in over 250 ms when a preview opens / closes (a still copy animates out; reduced motion
      fades), the narrow Leerlingen search 240 px. Moved to After 1.0: the `u-*` cleanup
      (pixel-identical refactor, no user gain). Visible: tell the user (screenshots).
- [x] 53.9b Berichten button (top right) in Rubric bewerken and in the PO beoordelen modal
      (sliders per category). **User (2026-12-09)**, new item. Done: Rubric bewerken opens the
      rubric's thread (as the preview; `rubric-editor-berichten.ts`; not for a new rubric or a
      copy, not for the gast; a `#` chip scrolls to the card; the fields row wraps with the panel
      open); PO beoordelen opens the PO's thread (as the PO scores modal: that modal shows the
      PO's thread, not the rubric's; told the user), a `#` chip marks the categorie card,
      Vorige / Volgende / a reload keep the panel open (`GradingOptions.reopened`); the PO
      placeholder says "# categorie". e2e for both.
- [x] 53.9c Rights bug, wiskunde (user 2026-12-09): T1 teaches 4wisD1 and 4wisB1, T2 4wisB2; S1
      is in 4wisD1 and 4wisB2. In a 4wisB exam T1 may edit S1's scores (because T1 teaches S1 in
      4wisD1); S1 must be locked for T1 there (only T2's 4wisB2). T1 keeps S1 in 4wisD exams.
      Failing test first (core rights + mock). **User (2026-12-09), answers:** a wiskunde
      bovenbouw exam (subcategory wisa-wisd) lists only the groups of that subcategory in Scores
      invoeren (and what uses the same list); the lock counts only those groups; lenient: an exam
      without such a subcategory, or a group whose subcategory is unknown (field, else the name),
      keeps today's rule (any own wiskunde group counts; such a group fits only such an exam).
      Done: core `rights/scores.rs` checks per changed exam (`YearGroups::teaches` takes the
      exam; group subcategory from the field else the name); TS mirror `groupFitsExam` /
      `ownStudentIds(.., exam)` for the mock and the UI lock (`scoreLock(vak, year, exam)`);
      `examGroups`, PO `matchingClasses` and the PO lock tooltip list only fitting groups. Rust
      test and Vitest with the user's example.
- [x] 53.9d Search bar on Groepen, Toetsen, Rubrics, Observaties, Opdrachten, in every way as the
      Leerlingen search at the top of the filters (user 2026-12-09). Done: one input per tab in
      the title row (`SEARCH_HOSTS`), the filter bar moves it to the sidebar's first group ("Zoek
      groep" / toets / rubric / observatie / opdracht; narrow: 240 px in the title row);
      `screens/cards/search.ts` (redraw 120 ms after typing settles, empty state "Geen X
      gevonden voor deze zoekopdracht."). Matches: groep name or teacher, toets title or number
      (a resit by its original), rubric name or categorie, observatie name or uitleg, opdracht
      name (a version group shows when any version matches). e2e. `opdrachten.ts` (512) and
      `toetsen.ts` (510) are just over 500 lines: to step 55's split list. Visual baselines
      change (the sidebar's first group): after the user's OK.
- [x] 53.10 Tests: 44 m4, 37 m5/n7, 25 m3/m6, 49 m4, 50 m7, 48 m7, 13 flaky e2e. Done: 50 m7 (share/copy ids must be one segment, `InvalidPath`; traversal
      and missing-observatie core tests; CAS test renamed; jsdom tests for the filter bar's
      login / Wis filters / logout rules; the rubric-copy-to-wiskunde e2e not added: the
      variants path is the observatie share's, which has a core test); 37 n7 + m5 (the close
      handler's catch moved into `createTauriApi`, Vitest with a fake backend; the real-exe
      close check stays a step 55 manual check); 44 m4 (e2e: duplicate leerlingnummer refused,
      file unchanged; School field double Enter saves once without a conflict; groep-edit's
      sorted copy not tested: internal, no visible effect); 25 m3 part (e2e: footer failed
      save -> count -> retry -> "Alles opgeslagen"). The m3 conflict branch: score cells never
      get code `conflict` (`update` retries; after five it is `save_failed`), but a test with
      five colleague writes showed no toast and "Alles opgeslagen": kept as `test.fixme` and a
      backlog item (From Step 53). 48 m7 was done in 53.3. Then: 25 m3 help popover e2e (G65 now e2e); 25 m6: the decision's
      tiny-fixture example as an e2e, units for override only / no graded rows / O = 0 RTTI, e2e
      Ctrl+X over Totaal and RTTI. **Found:** the decision 29 text said Cijfer 5,0; the grid
      shows 5,4 (one student's override 8,8 counts, as the override rule says; the code is as in
      step 25). The example in `step-19-grade-rules.md` corrected, no behaviour change: tell the
      user. 49 m4: e2e at 1024 x 700 and 900 x 600 (↑ ↓ in a wrapped line, Escape and "Andere
      gebruiker" keep the Tab stop), Vitest `login/keys.test.ts`, `login/scroll.test.ts`. 13
      flaky: the emptied text compiled to a page " 1"; the test adds to the text (10/10 under
      8 workers).
- [x] 53.11 Gate, review `docs/reviews/step-53.md`, fixes, report. Version 0.46.0. Review: 0
      blockers, 2 majors, 8 minors, 6 nits. M1 fixed (a colleague's file without the cell
      cleared an unsaved score and its mark; the toast did show); M2 fixed, **user (2026-12-09):
      lenient** (an unknown wiskunde subcategory fits every exam); m1 (unreadable exam fails
      closed), m2 (refusal "voor deze toets"), m3 ("Wis filters" only with a chip filter), m5
      (`Presence::update_as`), m6 (logout empties the searches), m8 part, n1/n2/n5/n6 fixed; m4
      rejected with a reason (empty `jaarlagen` is not "all" here); m7, m8 rest, n4 to the
      backlog. New e2e made stable under the full suite (idle-built grids, login animation).

**User (2026-12-09):** PO beoordelen keeps the PO's thread; baselines OK for every step 53
change. The local `visual` snapshots are updated; the 17 changed CI baselines are deleted in all
three platform folders (`docs/testing.md`: CI writes them on the next push; copy them from the
artifacts and commit after a look).

**Next action:** report to the user and stop. Waiting for: the user's OK to merge (step 52 is
not merged yet: it waits for the user's real-data check, so step 53 merges after it, tag
`step-53`); the push for CI (17 CI baselines are written there); the visible changes to tell:
"Wis filters" hidden when only Eigen/search hide the list, the refusal text "voor deze toets",
the decision 29 example corrected (Cijfer 5,4).

## Step 52 (2026-12-08, on `step/52-opdracht-versions`): Opdracht versions

Plan: `PLAN-2.md` step 52 (F-44, decision 132).

- Baseline green: cargo (28 suites), node 49.
- **User (2026-12-08), answers to 52a.1:** "Versie toevoegen" makes a full copy (Typst source,
  images, observaties, metadata); exams keep linking one specific version (by opdracht id, as
  today; the group is only how cards are shown, pickers list each version); Kopieer naar… offers
  a checkbox per version; one Berichten thread per version (`opdracht_<id>`); filters and search
  show a group when any version matches (counts once, opened: matches marked, others dimmed);
  model: `versie` plus a shared `versieGroep` id on every version (deleting any version, A too,
  leaves the others; never re-lettered). The preview panel's version switch and the narrow card
  area (panel open) are left to Claude Design.
- 52a.1: the Claude Design prompt is `docs/phase-2/design/step-52-prompt.md` (boards from 88,
  page "versies"; attach `screen-opdrachten` and `screen-toetsen` from
  `ui/e2e/visual-baselines/visual-ci-chromium-win32/`).

- 52a.1 done: the design round result (spec `docs/phase-2/design/step-52-versies.md`, boards
  88-99 in `docs/phase-2/design/mocks/Versie*`/`Voorbeeld*`, README board row and 4.17 pointer).
  **User (2026-12-08):** group as the exam stack with a letter badge (B); preview open: groups
  do not open, the switch A | B | C and "+ Versie" in the preview's top bar; ⋮ "Versie toevoegen"
  after Kopiëren; filters pill "1 van 3 versies voldoet aan filters"; Kopieer naar… with a
  checkbox per version; the shared preview panel (Opdrachten and Rubrics) gets the two-row header
  and a loading state. Recorded as decisions 146-150; the preview header and loading state are
  sub-task 52b.0 (before the version UI).

- 52a.2 pre-code check done. **User (2026-12-08):** every recommendation taken, recorded as
  decisions 151-156 and spec section 11: page title "<naam> · Versie B" everywhere (Typst title,
  goldens unchanged); next letter = highest + 1 (other vakken's letters count, the delete dialog
  computes it, disabled after Z); a lone opdracht keeps an existing letter; plain Kopiëren drops
  `versie`/`versieGroep`, a new version keeps its name; out-of-scope versions hidden but their
  letters taken; "+ Versie" only where the user may edit; delete keeps the thread on disk (dialog
  text without "met de Berichten erbij"); `versie` A-Z, `versieGroep` = first opdracht's id, core
  refuses duplicates/bad values, Gegevenscontrole reports them, first saved `versie` raises
  `minAppVersion` to 0.45.0; 52b's copy to another sectie takes a list of ids, one PIN check, one
  new group and ids unique within a call.

- 52a.2 model done: `maatwerk-core::versies` (`versie` A-Z, `versieGroep`; `versie_problem`,
  `next_letter`, `group_letters`, `add_version`); the write guard (`rubrics::guard_write`)
  refuses a bad value or a taken letter (other vakken's versions included) and raises
  `minAppVersion` to 0.45.0 on the first `versie`, so the app version moved to 0.45.0 now (an exe
  built before this commit becomes read-only on data with a version). `add_version`: rights as
  the session's own write, a lone source joins a group named after its id (keeps its letter or
  becomes A), full folder copy, name unchanged, refused after Z, a fresh `opdracht_<ms>` id
  claimed with `Expect::Missing` (next ms on a clash). Kopieer naar… of one opdracht drops
  `versieGroep` and keeps the letter until 52b copies groups. Gegevenscontrole: a bad value and
  a duplicate letter are errors (test on the migrated fixture). Documented in
  `docs/reference/data-files-v3.md`. No Tauri command yet (52b). Tests: cargo `versies` 9,
  validate 1, copy_to_sectie 1; clippy and the workspace green.

- **User (2026-12-08): the data format is OK**; continue with 52b.

- 52b.0 done (`0a86049`): `components/preview-panel` header in two rows (`.pv-actions` top bar:
  buttons, Berichten, optional version part, spacer, ✕; `.opd-preview-titles` name row under
  it), the loading state (3 px bar under the top bar, page shape with "Voorbeeld wordt
  gemaakt…" / "Versie B wordt gemaakt…", both only after 150 ms via a CSS animation delay, body
  `aria-busy`, reduced motion: bar still at 35 % opacity). `PreviewConfig.versions` /
  `versionShown` (switch as a radio group with arrow keys, "+ Versie" runs `add-version`); no
  screen passes it yet. Split: `header.ts` (pure HTML, unit tests), `cache.ts` (render cache).
  e2e `preview-panel.spec.ts` on both screens.

  Gate for the sub-task: lint, typecheck, Vitest 1485, Chromium e2e 549 + the new 6 (the one
  failure, `shell.spec.ts:34`, was the mock still reporting 0.44.0: fixed in `f7a8bd3`). No
  visual baseline shows the panel; screenshots (both screens, light/dark, loaded/loading) in the
  scratchpad `shots-52b0/` for the user.

- **User (2026-12-08): the 52b.0 screenshots look good**; continue.
- 52b.3a (`64934ef`): Tauri `add_opdracht_version` (core `versies::add_version`; a write in the
  gast-guard list), bridge/store `addOpdrachtVersion`; `domain/versies.ts` mirrors the core rules
  (letter, group, next letter, duplicate, delete-dialog texts, `groupVersions`); the mock's write
  guard refuses a bad/taken letter and raises minAppVersion to 0.45.0. A plain Kopiëren drops
  `versie`/`versieGroep` (decision 154).
- 52b.3 UI (`f2886e0`): badge, group stack (box-shadow layers, pill), tray after the stack
  (`grid-auto-flow: row dense`, exam stack geometry from `toetsen/stack-layout.ts` and the
  `.ttray*` classes; `screens/opdrachten/versions.ts`, one tray open at a time), ⋮ "Versie
  toevoegen" (menu items got a `hint` line), the preview's switch and "+ Versie" (the face
  follows the switch, `data-versions` lets Escape focus the group's card; `PreviewConfig.closed`
  restores the lowest letter), page title "<naam> · Versie B" in the preview, the version delete
  dialog, the Versie field in Opdracht bewerken (its save now keeps `versie`/`versieGroep`;
  before, the modal rebuilt `opdracht.json` and would have dropped them). Groups count once;
  out-of-scope versions hidden. `#opdracht-list` got 10 px top padding (the sticky head hid the
  tray outline's top edge). Tests: Vitest 1504, Chromium e2e 554 (all green; new
  `versies.spec.ts` 4), item-cards and preview-panel specs updated. Choices made without the user (tell them): the tray stays open
  after a delete or an add (remembered for the session, like exam stacks); a delete
  dialog's suggestion counts the version's own letter as free.
- Visual: `splash` (0.45.0), `screen-opdrachten` (10 px), `modal-opdracht-edit` (Versie field)
  differ in all three themes; actuals and diffs in the scratchpad `visual-52b3/`, feature
  screenshots in `shots-52b3/`. Baselines not updated.

- **User (2026-12-08): button order** (spec section 12): opdracht ⋮ Openen in de editor,
  Bewerken, Kopiëren, Afdrukken, Versie toevoegen, Verwijderen; the opdracht top bar Openen in
  editor (`</>` icon), Bewerken (new), Kopiëren, Afdrukken, | A B C, + Versie; rubric top bar
  Bewerken, Dupliceren, Afdrukken; in both bars Berichten on the right next to ✕. Done; Vitest
  1504, Chromium e2e 554 green. Screenshots in the scratchpad `shots-order/`.

- **User (2026-12-08): visuals of 52b.3 OK.** Local `visual` baselines updated (not
  committed). CI baselines to replace at the gate: `splash`, `screen-opdrachten`,
  `modal-opdracht-edit`.
- **User (2026-12-08): after 52b step 4 continue without stopping through the gate and review.**
  Right before the gate, a hotfix (so the review sees it): in a Bericht, the colleague tag list
  shows the full name ("Jan de Vries", not "J. de Vries"), typing the first name matches, and
  colleagues that are "niet gekoppeld" show in a lighter grey.
- 52b.4 plan: (1) core `copy_opdracht_to_sectie` takes a list of ids (one PIN check, 2+ must
  be versions of one group and become a new group named after the first copy, lowest letter
  first, all or nothing), Tauri/bridge/mock; (2) Kopieer naar… and Kopiëren naar mijn vak with
  a checkbox per version; (3) "· Versie B" in Opdrachten genereren pickers and PDFs, Afdrukken,
  Berichten names, the editor's title; (4) filters: tray marks, chips, pill text; e2e per path.

- 52b.4 done: (1+2) `02e981c` core `copy_opdracht_to_sectie(from_ids)` (list checked before the
  PIN, lowest letter first, all or nothing, ids via `versies::free_id`), Tauri/bridge/mock
  (`CopiedTo.opdrachten`), `modals/version-pick.ts` (the "Versies" fieldset) in Kopieer naar…
  and in Kopiëren naar mijn vak (`pickOwnVakCopy` replaces `pickWiskundeVarianten`; it now
  also opens for a group; store `copyOpdrachtVersions`: one version keeps its letter, two or
  more a new group, names get " (kopie)" as before); (3) `f9227d0` `versionName` in Afdrukken,
  Opdrachten genereren (pickers, chips, PDF headers, answer keys), the editor (title, preview
  render), the Berichten thread title (core `access.rs` and mock), linked opdrachten on an
  observatie card; (4) filter marks: `fitOf`/`trayTitle` in `opdrachten/card.ts`, chips and
  2 px accent / dashed 50 % (children only, so the face's pill keeps contrast) while the group
  is open. e2e: gast/vak-scope copies, versies names and filters (`MAATWERK_SHOTS=<dir>`
  writes screenshots, in the scratchpad `shots-52b4/`). Vitest 1511, Chromium e2e 558, cargo
  green. Choice made without the user (tell them): "Kopiëren naar mijn vak" names stay
  "<naam> (kopie)" as before, also for versions; Kopieer naar… (gast) keeps the name.

- Hotfix done (`a43a162`): the @ list shows the full name ("Jan de Vries"), the afkorting in
  the sub line ("VRI · docent"), matches the first name (`Suggestion.name`), and a colleague
  "niet gekoppeld" is lighter (`Suggestion.dim`, name in `--muted`). The chip keeps the short
  label "J. de Vries (VRI)" (saved messages unchanged). Choice made without the user (tell
  them). Screenshot `shots-52b4/6-collega-list.png`.
- Gate (local): fmt, clippy, cargo test, lint, typecheck, Vitest 1514, node 49, Chromium e2e
  559, licences, cargo deny, SPDX all green. `data-files-v3.md` names the copy of a list.

- Review done (`docs/reviews/step-52.md`): no blockers, 2 majors (M1 stale tray after the
  preview closed on a later version; M2 contrast of the dimmed @ sub line), 8 minors, 7 nits.
  Fixed: M1 (failing e2e first), M2, m1, m2, m3, n1, n5; the rest in `docs/backlog.md` ("From
  Step 52"). Gate rerun green: fmt, clippy, cargo (28 suites), lint, typecheck, Vitest 1515,
  Chromium e2e 560, SPDX.

**Next action:** report to the user and stop. Waiting for: the user's look at the screenshots
(scratchpad `shots-52b4/`), the manual check on a copy of real data (versions are a data-format
addition; minAppVersion 0.45.0), then merge into `main`, tag `step-52`, the CI visual baselines
(`splash`, `screen-opdrachten`, `modal-opdracht-edit` and the new filter/dialog looks if a view
shows them), release 0.45.0.

## Step 51 (2026-12-07, on `step/51-rubric-cards`): Rubric cards, Afdrukken, preview panel

Plan: `PLAN-2.md` step 51 (F-42, decision 129, backlog "Preview top bar icons").

- Baseline green: cargo (all suites), Vitest, node 48.
- **User (2026-12-07), start-of-step answers:** the rubric thread `rubric_<id>` has the access of
  an opdracht thread (teachers of the rubric's vak + admin read and write; a Gast is refused);
  the printout carries the rubric name, the school logo with vak/jaarlaag (rapport header) and
  each category's max points, no Naam line; every card button goes into the ⋮ menu (Bewerken,
  Dupliceren, Afdrukken, Kopieer naar… for a Gast, Verwijderen disabled while in use), clicking
  the card opens the preview (51b).

- 51a.1 done (`a28982c`): `screens/rubrics/card.ts` (the shared `.icard` layout: name and ⋮,
  category chips, "schoolsoort · vak · punten", jaarlagen boxes, "n PO's" with the lock tooltip
  or "nog niet gebruikt"); Bewerken, Dupliceren, Verwijderen (disabled with a tooltip while in
  use) in the ⋮ menu; a count "n rubrics" in the filter row; the old card CSS removed.
- 51a.2 done (`a7ff38f`): the empty rubric. `rapport-po.typ`: `_category(c, blank: true)` (the
  maximum "max. 8 punten" on the right, no score, comment or observaties) and `render_rubric`
  (the PO rapport's heading "Beoordeling <vak> <naam>", "<schoolsoort> · jaarlaag …", then the
  categories part); entry `rapport-rubric-main.typ`; core `rubric_print_world` /
  `render_rubric_pdf`; Tauri `render_rubric_pdf`; bridge/mock `renderRubricPdf`;
  `domain/rubric-print.ts`; `modals/rubric-print.ts` (PDF viewer; its Afdrukken saves
  `rapporten/<jaar>/<stamp> Rubric <vak> <naam>.pdf`, a gast only opens it). New golden
  `rubric-blank` (data = `buildRubricPrintData` on the PO rapport fixture's rubric), blessed for
  the user's check; `rapport-po` golden unchanged. Tests: cargo `typst_rubric_print` (5), Vitest
  1470, Chromium e2e `rubrics.spec.ts` 16. Choices made without the user (tell them): the
  "school logo" is the rapport's watermark (the rapport has no logo header); no footer or page
  numbers; the categories' linked observaties are not printed; a gast's ⋮ also has Afdrukken
  (opens the PDF, no copy, as for opdrachten); a click on the card opens Bewerken until 51b.
- Checkpoint 51a reported to the user: the PDF (`MAATWERK_RUBRIC_PDF=<file> cargo test -p
maatwerk-core --test typst_rubric_print` writes it) and the card's visual diff. Visual
  baselines not updated.

- **User (2026-12-07):** the PDF is OK, with page numbers. Done (`909ab05`): the rapport footer
  ("n / m", vak and name) with the real page count (`student_start(..., even: false)`); the
  rapport goldens unchanged, `rubric-blank` re-blessed. Card screenshots for the user in the
  scratchpad (`test-results/` is cleared by every Playwright run).

- **User (2026-12-07):** the card visuals are OK; continue with 51b, then gate and review.
- 51b.4 core (`b5ba31c`): `ThreadId::Rubric` (`rubric_<id>`), access as an opdracht thread,
  tags `collega` and `categorie` only, Gegevenscontrole places and checks rubric threads,
  `render_rubric_svg`. **minAppVersion decided:** the first rubric message raises it to 0.44.0
  (a 0.41-0.43 app skips the folder and calls it a stray), so the version moved to 0.44.0 now
  (as step 48 did): an exe built before this commit becomes read-only on data with a rubric
  message.
- 51b.3-4 UI (`dc48aa3`): `components/preview-panel/` (`PreviewPanel` with a per-screen config;
  layout and Berichten drawer moved from `screens/opdrachten/`); icon top bar on both panels
  (backlog item done); rubric preview (`screens/rubrics/preview.ts`): Dupliceren / Kopieer
  naar…, Afdrukken, Bewerken, Berichten; card click opens it; markers next to ⋮; the message
  menu's rubric rows (icon, "Rubric …") and click-through; mock rules; `rubric` thread kind in
  the thread view. Folding the filter sidebar is per screen now. Format doc updated (`9f9aa54`).
  Choices made without the user (tell them): Bewerken leaves the card click (the card opens the
  preview, Bewerken is in ⋮ and the panel); the panel's copy button is Dupliceren for a teacher;
  Afdrukken is new in the opdracht panel too (backlog item); the rubric thread's audience line
  is "Docenten <vak> en wie getagd is".

- Gate (2026-12-07): fmt, clippy, cargo test (28 suites), lint, typecheck, Vitest 1477, node
  49, cargo deny, SPDX, Chromium e2e 542: all green.
- Review done (`docs/reviews/step-51.md`): 0 blockers, 1 major, 4 minors, 7 nits. M1 (one
  Berichten drawer shared by both preview screens) fixed with a failing e2e first; m1, m2, m4
  (core edge-case and Typst-character tests, Gast e2e), n1, n4, n7 fixed; n2, n3, n5, n6 to
  `docs/backlog.md` ("From Step 51").
- **Release order (review m3):** step 50 must be merged and released as 0.43.0 first, then step
  51 as 0.44.0. The version is already 0.44.0 on this branch (the rubric thread's minAppVersion).
- After the fixes: cargo (28 suites) green; Chromium e2e 543 passed, 1 failed:
  `vak-scope.spec.ts:47`, flaky before this step too (6 of 30 on step 50's code). The test now
  reopens the menu until it stays (30 of 30); the second render is in the backlog.
- Visual: only `screen-rubrics` (the approved cards) and `splash` (version 0.44.0) differ; the
  preview panels have no visual view, screenshots for the user in the scratchpad. Baselines not
  updated yet.

- CI run 47923889420 (2026-12-08) red on all three: the 17 CI baselines step 50 dropped (51
  files) were not rewritten, because the visual step only used `--update-snapshots=all` when a
  platform's whole folder was missing. Fixed in `ci.yml`: every platform runs
  `--update-snapshots=missing` (existing baselines compared, missing ones written) and warns with
  the list of new files. Linux failed earlier on `puntentotaal.spec.ts:256` (WebKit "Importing a
  module script failed": `seedTotalExam` let the login navigate away mid-import); fixed by
  waiting for the start screen, as `po-seed.ts`. The macOS and Windows actuals of that run are in
  the scratchpad (`ci-47923889420/review/`) for the user's OK; Linux has none yet.

- **User (2026-12-08): all visuals OK** (the preview panel screenshots, the local baselines, the
  CI actuals). Local baselines were already current (the 17 views, 2026-12-07); the macOS and
  Windows CI baselines of the 17 views committed from run 47923889420. Linux gets them from the
  next run (missing, so written): commit them from its `visual-linux` artifact.
- **User (2026-12-08): step 50 is not merged on its own.** Step 51 contains all of it (branched
  from `e4a4d6d`), so `step/51-rubric-cards` goes to `main` alone; there is no 0.43.0 release
  (this replaces the release order of review m3 above). Tag `step-50` on `e4a4d6d` when merging.

- CI 48013643963 (`efb7962`) green on all jobs; the Linux run wrote the 17 views (its other 48
  identical), committed from `visual-linux`. Backlog: watch `school.json` for a raised
  `minAppVersion` (user, 2026-12-08).
- **User (2026-12-08):** merge into `main` now, tag `v0.44.0` with it (CI runs on `main` and on
  the tag). Merged with tags `step-50` (`e4a4d6d`), `step-51` and `v0.44.0` on the merge commit.

- CI green on `main` (48020956755) and `v0.44.0` (48020956013); the tag build's checksums
  verified (exe, dmg/zip, AppImage/deb). Release notes (Dutch, everything since 0.29.0, the last
  release teachers got) in `docs/release-notes/0.44.0.md` with the exe checksum. The admin's
  conversion starts 0.44 with `MAATWERK_DATA_DIR` on an offline copy (a folder chosen on the PC
  wins over `data` beside the exe, so a plain start would convert the shared folder); runbook
  section 10 step 2 says so too.
- **User (2026-12-08):** the 0.44.0 exe tested on a copy of the data, works. **Draft GitHub
  release** `v0.44.0` created (not published) with the notes and the ten files of 0.29.0's set
  (`SHA256SUMS.txt` renamed `-macos`/`-linux`).

- **User (2026-12-08):** Berichten on rubrics checked on a copy of real data, works. Step 51's
  manual checks are done.

- **0.44.0 published** by the user (2026-12-08, GitHub release "Latest").

- **Cutover done** by the user (2026-12-08): the school's data runs on 0.44.0 (v4, afgeschermd);
  row in the runbook's Log table. Open backlog items stay for later steps (user).

**Next action:** start step 52 (`PLAN-2.md`) in a fresh session: branch `step/52-...` from
`main`, and push `main` first (the docs commits after `5610822` are not pushed yet, on purpose:
no extra CI run).

## Step 50 (2026-12-07, on `step/50-filter-sidebar`): Filters in a sidebar

Plan: `PLAN-2.md` step 50 (F-41, decision 128).

- Baseline green: cargo (all suites), Vitest 1402, node 48.
- Sub-task 1 (inventory) done: `docs/phase-2/design/step-50-inventory.md`. Found on the way:
  Gebruikers is filtered by the admin's vak with nothing on screen; the toetstype chip is not
  reset at logout; the popovers lack `aria-expanded`/`aria-pressed`/Escape.
- Sub-task 2: note on common practice and questions sent to the user. **User (2026-12-07):**
  drawer "Filters (n)" + active chips below ~1200 px; the sidebar uses the empty band (content
  need not stay centred; advised: sidebar + results one centred container, max 1400 + sidebar);
  with the preview panel open the sidebar folds into the drawer; no counts; groups always open
  (Observatie list gets a search box); the Leerlingen search, Schooljaar, Toetstype and Eigen go
  into the sidebar; Gebruikers gets the sidebar with Vak only; remembered as today, toetstype
  resets at logout. Prompt written: `docs/phase-2/design/step-50-prompt.md` (boards from 81, page
  "filters").

- Design round done (user, 2026-12-07): spec `docs/phase-2/design/step-50-filters.md`, boards
  81-87 (`mocks/Filter*.dc.html`, chosen 87), README rows and pointers. Plan amended the same
  day with the vak scoping and sharing (decisions 136-142, sub-tasks 50.0 and 50c). The user's
  choices recorded as decisions 143 (sidebar design A, drawer, Gebruikers Vak only), 144
  ("Wis filters" = everything on) and 145 ("Compacte weergave", in scope for 50.3). Code prompt:
  `docs/phase-2/design/step-50-code-prompt.md`.

- Spec vs today checked (code prompt step 2). **User (2026-12-07):** "Wis filters" sets a
  teacher's Vak back to "Mijn vak"; "Compacte weergave" saved as `preferences.compact` in the
  user file (additive, like `editorSplit`); "Zonder observatie" pinned above the search, in
  Alles/Niets only with an empty search; the Observatie all-off chip is "Observatie: geen".
  Recorded in `step-50-filters.md` 2.3/2.4/2.6. Choices made without the user (tell them):
  Toetstype chips "Alleen toetsen" / "Alleen PO"; "Niets" keeps today's logic (items without
  schoolsoort/jaarlagen still pass); the admin's disabled Vak chip on Leerlingen goes; the
  admin Vak stays shared by Groepen, Opdrachten and Gebruikers (decision 141).

- 50.0 (vak scoping) done (`7dd9402`, `786c1de`, this commit): the login sends `docent:<vak>`
  (`Role::Docent(Option<vak>)`, `Session::vak()`); `rights::check_opdracht_folder` refuses
  writing/deleting/adding files to another vak's opdracht or one without a vak (admin excepted)
  in `check_json_write`, `write_text_file`, the image, copy-folder and delete-folder commands,
  mirrored in the mock. UI: teacher toggle "Mijn vak / Alle vakken" on today's filter bar
  (Opdrachten only, reset at login), another vak's card/preview read-only with "Kopiëren naar
  mijn vak" (`ownVakCopy`), no-vak opdrachten admin only, observatie options follow the scope,
  "Zonder observatie" option, wiskunde variants match the vak codes on Opdrachten and
  Observaties (`matchesWiskunde`), genereren keeps the vak check (`vakOk`), Gegevenscontrole
  warns about an opdracht without a vak, the gast's "Kopieer naar…" offers only secties the
  opdracht is not in. Quirk T35. Tests: cargo core 552, Vitest 1416, Chromium e2e 522 + new
  `vak-scope.spec.ts` (3, also WebKit). Choices made without the user (tell them): the copy's
  vakken for a wi teacher is `['wi']` (as the gast's copy); in genereren an opdracht with only
  `wi` still does not fit a wiskunde exam (unchanged, noted in T35); the mock fixture's wi
  teacher is inactive, so the e2e seeds an active one.

- 50.0 reported. **User (2026-12-07), follow-ups (50.0b, failing tests first):**
  - Wiskunde copies: "Kopiëren naar mijn vak" and the gast's "Kopieer naar…" to a wiskunde
    sectie ask for the variant(s) (Wis OB / WisA-D chips, at least one), so `['wi']` is never
    written. Genereren keeps matching `wis*` codes only (an existing `['wi']` opdracht stays
    out; T35 to be amended).
  - Genereren never offers an opdracht without a vak (today: empty `vakken` fits every exam,
    `opdrachtFitsVak` in `domain/opdrachten.ts`); same as the tab, Gegevenscontrole lists it.
  - The inactive fixture wi teacher stays; `vak-scope.spec.ts` keeps seeding an active one.

- 50.0b done: `opdrachtFitsVak` gives no vak to an opdracht without vakken (genereren and its
  default coupling; golden matrix test adapted, T35); core `copy_opdracht_to_sectie` takes
  `variants` (`copy_vakken`: wiskunde at least one `wis*` code, other vakken none; checked before
  the PIN), mirrored in the mock (`sectieCopyVakken`); UI `modals/wiskunde-varianten.ts` (chips
  in "Kopieer naar…" when the sectie is wiskunde; dialog for a wi teacher's "Kopiëren naar mijn
  vak"). Tests: cargo `kopieer_naar_wiskunde_names_the_variants`, Vitest 1422, e2e
  `vak-scope.spec.ts` (variants) and `gast.spec.ts` (wiskunde copy; `seed()` takes extra PINs),
  also WebKit. Found on the way: the app test `an_image_is_stored_…` failed since 50.0 (image
  commands need a session of the opdracht's vak; only core tests were run then); the rig now
  logs in a nat teacher. Gate: fmt, clippy, cargo test (all), lint, typecheck, Vitest green.

- 50.3 + 50b done together (`8ed325a`; the user asked to run step 50 to the end in one go, so
  the pilot was not shown separately): sidebar on every tab (`shell/filter-model.ts`,
  `components/filter-sidebar.ts`, `shell/filter-bar.ts`), chips + "Wis filters", drawer below
  1200 px and on Opdrachten with the preview open, Toetstype group (resets at logout), Gebruikers
  Vak group, "Compacte weergave" (`preferences.compact`). Choices made without the user (tell
  them): the sidebar starts under the chip row (both are in the sticky head); the Toetsen type
  legend stays right in the chip row; Eigen's legend is "Eigen"; three e2e Toetsen tests run at
  1920 px (2 columns at 1280 per spec 2.1). Tests: Vitest 1446, Chromium e2e 532. Visual
  baselines not updated.

- 50c done (`ad3a7e4`): core `copy_to_sectie::share` (`copy_rubric_to_sectie`,
  `share_observatie_with_sectie`, shared checks in `authorize`), Tauri commands, bindings,
  mock (`mock-share.ts`), the generalised "Kopieer naar…" dialog, the gast's ⋮ on Rubrics and
  Observaties cards. Tests: cargo share tests (8), Vitest 1451, e2e `sharing.spec.ts` (3).
  Not done (needs the user): the manual check on a copy of real data (several vakken writing
  one observatie file), the visual baselines, release 0.43.
- Gate (2026-12-07): fmt, clippy, cargo test (all), lint, typecheck, Vitest, Chromium e2e
  green; quirk T36; spec 7 lists the choices made while building.

- Review done (`docs/reviews/step-50.md`): 1 blocker, 1 major, 7 minors, 7 nits. B1 ("Wis
  filters" switched a wiskunde teacher to Klas 1-6 and saved it) and M1 (Toetsen stacks built
  for 3 columns while the grid had 2 at 1200-1319 px) fixed with tests. WebKit e2e on the
  changed specs: 119 passed. Visual: 48 baselines differ (every tab with the sidebar, the user
  menu's new row, modals over a tab); not updated.

- **User (2026-12-07):** visual diffs OK (local baselines updated; the 51 CI baselines of the
  17 changed views dropped, CI writes them); the review's minors and nits go to
  `docs/backlog.md` ("From Step 50"); pushed for CI.

**Next action:** CI run on `step/50-filter-sidebar` (CI baselines from that run); the user's
test of the exe and the manual check of 50c on a copy of real data; then merge, release 0.43.

Step 49 CI (2026-12-07): run 47793210618 failed on the missing baselines (expected), two new
serde_json advisories (cargo deny) and the login keyboard test on macOS WebKit (Tab skips plain
buttons there). Fixed on `step/49-login-colours`: serde_json 1.0.157 (`71613cd`), Option+Tab on
macOS WebKit (`29004e0`), Windows and Linux baselines from that run (`e901cd0`); step 50 rebased
on top. Rerun 47799899088: Windows and Linux green; macOS failed only on its 4 missing baselines
(written as expected), and the notices check failed (`THIRD_PARTY_NOTICES.txt` still listed
serde_json 1.0.154). Fixed in `b8dc167` (macOS baselines from that run, notices regenerated);
step 50 rebased on top, pushed for a new run.

**Step 49 merged** into `main` (`8f8cf60`), tag `step-49` pushed; tag `v0.42.0` (annotated, on
`8f8cf60`) pushed 2026-12-07 on the user's request. `v0.41.0` (step 48) is not tagged; the user
chose to leave it.

## Step 49 (2026-12-06, on `step/49-login-colours`): Login categories, Gebruikers colours

Plan: `PLAN-2.md` step 49 (F-43, V-13, decisions 130-131).

- Baseline: cargo 27 suites green. CI run 47632904051 (step 48 head `da297f4`) was still running
  at the start; the earlier 47632863672 was cancelled by that push.
- Sub-task 1 (V-13) done (`3251554`): `.ring-swatches` `justify-content: flex-start`; e2e in
  `photo.spec.ts` checks the first swatch lines up with the Kleur label (failed on the old build).
  **Visual:** `modal-gebruiker` x 3 looks differ (only those); images in the session scratchpad
  `v13/`; baselines wait for the user's look.
- **User (2026-12-06):** V-13 OK; local baselines updated, the 3 CI `modal-gebruiker` baselines
  dropped (`f84e312`), CI writes them.
- Sub-task 2: survey of today's login page done (groups DOCENTEN, SECTIEVOORZITTER,
  SECTIESECRETARIS, GAST, BEHEER in `domain/login.ts` `loginGroups()`; file order, no sort; 45 ms
  stagger per tile; two tiles for a teaching voorzitter; no narrow-window rules; app min window
  900 x 600). **User's answers:** Docenten line first; two tiles kept; teachers sorted
  alphabetically, stagger capped, afkorting under the name. Prompt written:
  `docs/phase-2/design/step-49-prompt.md` (boards from 74, page "login"; attach the
  `login-start` and `startup` baselines).

- **Step 48 merged** into `main` (`1720cee`, CI run 47632904051 green), tag `step-48` pushed.
- Backlog (user, 2026-12-06): "Preview top bar icons" for step 51 (`e343ee8`).
- Design round done (`4b2f248`): Claude Design wrote `step-49-login.md` and boards 74-80 (SPDX
  headers added to the mocks). **User's answers (2026-12-06):** one Tab stop per line (roving
  tabindex); a teacher without an afkorting gets an empty caption; the dark ring lift applies to
  every avatar. Esc in the PIN block already returned to the source tile.
- Sub-task 3 built (`57ce059`): `domain/login.ts` (alphabetical vak tiles, `LoginGroup` with
  `key`/`tiles`, `tileCaption`, `tileName`, `loginInitials`), `screens/login/` (`keys.ts` roving
  tabindex, `scroll.ts` band and track), `login.css`, `avatar.ts` `ringForDark` (also
  photo-crop). e2e: 4 new tests in `login.spec.ts` (categories, two-role teacher, keyboard, band,
  dark ring); heading texts updated in accounts/gast/rights; U7 now checks the caption.
  Chromium e2e green, WebKit green for the touched specs, Vitest 1398 green.
- **Choice made without the user (tell them):** in the band mode the Docenten area keeps at least
  one row; below the app's minimum window the whole panel scrolls (the 320 px tall e2e windows).
- **Visual:** only `login-start` and `startup` x 3 looks differ; images in the session scratchpad
  `v49/`. Baselines wait for the user's look.

- **User (2026-12-07), login tiles and admin name (replaces the initials choice):**
  - The login avatar shows the afkorting (initials only when there is none; backlog: make the
    afkorting required). The caption under the name is the title: Docent, Voorzitter,
    Secretaris, Gast, Beheerder (also in the PIN block).
  - The admin account gets an edit button in Gebruikers: voornaam, tussenvoegsel, achternaam,
    afkorting, kleur, foto and its own PIN change. Vakken stay all, never deactivated. Same
    afkorting as a teacher allowed. No link to a teacher account. No data-format change (the
    fields exist). Existing and new folders keep "Administrator"/"ADM" until edited.
  - The admin's name shows everywhere its name shows today; as a Bericht author it reads
    "Matthias Kortleven (Beheerder)".

- Sub-task 4 built: `loginInitials` = afkorting (else initials), `tileCaption` = `roleLabel`
  (also the PIN block), admin card in Gebruikers gets "Pincode wijzigen" (the session's own
  `changePinFlow`) and the edit button (form without Schoolsoort/Vakken), `authorName` in
  Berichten (thread and menu). `views.ts` `modal-gebruiker` now opens edit button 2 (the admin
  card has one now; same teacher as before). e2e: new admin test in `accounts.spec.ts`; Chromium
  522 green, WebKit green for the touched specs, Vitest 1401 green. **Visual:** `login-start`,
  `startup` (sub-task 3) and now `admin-gebruikers` x 3 looks differ. Login panel images in the
  session scratchpad `v49b/`.

- **User (2026-12-07):** login and Gebruikers OK. Local baselines updated (visual 195 green),
  CI `login-start`/`startup`/`admin-gebruikers` baselines dropped (`7625d5a`).
- Gate (local): fmt, clippy, cargo test (31 suites), lint, typecheck, Vitest 1401, node 48,
  licences, SPDX, cargo deny all green.
- Review (`docs/reviews/step-49.md`): 0 blockers, 2 majors, 5 minors, 6 nits. **User
  (2026-12-07), M2:** the Gebruikers CSV import never matches the admin. Fixed M1, M2, m1-m3,
  m5, n1, n4-n6; m4, n2, n3 and the rest of M1 to the backlog. Chromium e2e 522, visual 195,
  WebKit touched specs, Vitest 1402 green.

- Review fixes committed (`460d4f6`); version 0.42.0 (`a4fa9e7`, `minAppVersion` stays
  0.41.0). Gate rerun green.

**Next action:** with the user's OK: merge `step/49-login-colours` into `main` (merge commit),
push, wait for CI (it writes the 9 dropped baselines), tag `step-49`.

## Plan change (2026-12-06)

The user added the last steps before 1.0 (`PLAN-2.md` decisions 127-135, ROADMAP F-41..F-44,
V-13, X-13, X-14): 49 login categories and Gebruikers colours, 50 filters in a sidebar, 51 rubric
cards with Afdrukken and preview panel, 52 opdracht versions, 53 backlog. The old 49 (normalise)
is now 54, the old 50 (1.0) is 55; 56 closes phase 2 and sets up phase 3 (after `v1.0.0`). The
README and the GitHub Pages demo are phase 3. Steps 49, 50 and 52 start with questions and a
Claude Design prompt; 51, 53 and 56 start with questions. Older notes below that say "step 49" or
"step 50" mean 54 and 55.

## Step 48 (2026-12-05, on `step/48-berichten`): Berichten

Plan: `PLAN-2.md` step 48 (F-38, decisions 100-102, 118-123). Design:
`docs/phase-2/design/step-48-berichten.md`, boards 64-73 (`mocks/Ber*.dc.html`, chosen 73).

- Step 47 merged into `main` (`6c2bcb6`, CI run 47362706464 green), tag `step-47` pushed. Tag
  `v0.40.0` not made yet (waits for the user).
- Sub-task 1 (design round, user) done: spec, mocks, canvas, README 3.3/4.10/4.18, decisions
  119-123 committed.

- Baseline green (cargo 27 suites, Vitest, node 48).
- **User (2026-12-05), decisions 124-125:** a #vraag tag keeps its stored label plus max points
  and RTTI, "gewijzigd" marker when the question at that id no longer matches; message file shape,
  thread ids, read state and the 0.41.0 `minAppVersion` raise as proposed.

- Sub-task 2a (core): `maatwerk_core::berichten` (ids, access per decision 100, post / edit /
  delete / mark_read / read_thread / list_threads, 15 tests); `rights::check_json_write` refuses
  `berichten/`. Version **0.41.0** now (the first message raises `minAppVersion` to it, as step 47
  did). Format in `docs/reference/data-files-v3.md` "Berichten".
- **Choices made without the user (tell them):** a thread whose exam or opdracht is gone is
  hidden (files stay); the voorzitter/secretaris and admin read exam threads whatever role they
  logged in with.
- **User (2026-12-05):** the admin reads and writes every thread, opdracht threads too (decision
  100 amended; core + test).

- Sub-task 2b: Tauri commands `berichten_*` (six) and the generic reads refuse `berichten/`
  (command test); bridge + bindings; mock mirror `mock-berichten.ts` (Vitest). Watcher already
  reported `berichten/` (test added); UI change type `bericht` (no read). Snapshots include it
  (test). Gegevenscontrole: `validate/messages.rs` (placement, shape, author, quote, tag marks,
  gone thread).

- Sub-task 3 split: **3a** thread component, **3b** score modal (side panel, column marking,
  decision 122 width), **3c** opdracht drawer and editor tab, **3d** e2e.
- 3a done: `domain/berichten.ts` (ids, parts, labels, triggers, suggestions; Vitest),
  `components/berichten/composer.ts` (contenteditable with inline chips: the stored text keeps
  tag positions, so not the mock's chip-box + textarea) and `thread.ts` (list, Nieuw divider,
  quotes, ⋮ menu via card-menu, Bewerken, Verwijderen without a confirm as the design says,
  live reload on the `bericht` change), `styles/berichten.css`; jsdom tests.

- 3b (exam score modal) done: `screens/scores/berichten.ts`: header button "Berichten" with
  the pill (after N-term), 380 px side panel beside the grids; the modal grows to at most
  1700 px when the window has room (1920: yes, 1280: the grids narrow). Suggestions: colleagues
  ("niet gekoppeld, leest mee na tag"), questions (label as the grid heading, points, RTTI),
  observaties, students of the exam's groups. Removed/changed tags (decision 124). `#` chips
  mark the column through the grid's `decorate` hook (`session.berMarkCol`), footer
  "Gemarkeerd: vraag … ✕". Fix found by e2e: Shift+Enter uses `insertLineBreak` (a manual
  text node lost the caret in Chromium). e2e `berichten.spec.ts` (2, Chromium and WebKit).
- **Visual baselines:** the score modal header has a new button; the visual run (and the user's
  look) is still to do at the gate.
- Not done yet in 3b: the PO score modal (categorieën), the full decision-122 width rule for the
  other data modals (overviews, profile).

- 3b2 (PO scores) done: shared `components/berichten/side-panel.ts` (button, pill, open/close,
  sync, cleanup) and `people.ts` (linked teachers, roles, `@`/`&` suggestions, removed tags);
  `modals/po-scores-berichten.ts`: `#` = categorieën and observaties, a categorie chip marks
  its column; the dialog becomes a grid with the panel beside the scrolling body; a refresh
  (prefetched data) keeps the panel open. e2e (3 in `berichten.spec.ts`, Chromium + WebKit).

- 3c part 1 (preview drawer) done: `screens/opdrachten/preview-berichten.ts`: button with the
  pill between "Openen in editor" and ✕ (none for a Gast), 400 px drawer over the pages under
  the header; Escape closes the drawer before the preview; closes when the panel switches or
  closes. Shared `components/berichten/opdracht.ts` (context: vak teachers and admins linked,
  `#` = the opdracht's observaties). e2e (Chromium + WebKit).

- 3c part 2 (editor) done: the iframe has no bridge, so `maatwerk-berichten` requests
  (`editor/protocol.ts`) are answered by `modals/editor-berichten.ts` for the open opdracht's
  thread only (the iframe cannot name another); the context comes as data (trimmed users: no PIN
  hash; suggestion lists; role lines; observatie ids); changes are forwarded as
  `maatwerk-berichten-changed`. `editor/berichten.ts`: "BERICHT" section under the AI rail
  (shared `#side-rail` column), `#ber-panel` column with tabs AI-assistent | Berichten (the
  chat stays behind its tab), thread without its own header. `thread.ts` no longer imports
  `sync` (a `subscribe` in the context). `.exam-menu` rules moved to `styles/menu.css` (the
  editor needs them). Fix found by WebKit: the AI composer resized its input inside its own
  ResizeObserver callback (a loop notice when the chat came back); now in the next frame.
  e2e (5 in `berichten.spec.ts`; Chromium full suite 505 green; editor/AI specs on WebKit).

- Decision 122 for the other data modals: `DialogOptions.grow` (`components/dialog.ts`): group,
  exam and PO overviews and the profile treat xl as the minimum and grow to their content (never
  shrink while open, measured again on a window resize; 300 ms). No visual diff at the test size.
- Full Chromium e2e 505 green; Vitest 1380; Berichten e2e on WebKit green.
- **Visual (not updated, for the user):** 4 views x 3 looks: `modal-scores`, `modal-po-scores`
  (the Berichten button), `editor` (BERICHT rail), `splash` (version 0.41.0). Images: session
  scratchpad `berichten-48/visual/`; the open panels: `berichten-48/1-4*.png`
  (`BERICHTEN_SHOTS=<dir>` on `berichten.spec.ts`).
- **48a done** (sub-tasks 1-3). 3d (removed tags, two writers, Kopieer naar e2e) moves into 48b
  sub-task 5 (edge cases, e2e per path).

- **User (2026-12-05), 48a look:** Scores invoeren header order "?, undo, redo, . → N | N-term,
  Toets bewerken | Berichten"; PO scores: separators after "?" and after "PO bewerken";
  Verwijderen asks first (confirm, danger; in the editor through the main window). Hidden gone
  threads and the bestuur/admin reading exam threads in any role: OK. Done; visual images
  refreshed in the scratchpad (same 12 views), baselines still not updated.

- **User (2026-12-05):** visuals OK; tag `v0.40.0` (annotated, on `6c2bcb6`) pushed. Local
  baselines of the 12 views updated (visual 195 green); their CI baselines dropped on all three
  platforms (`d965ee7`), CI writes them.

- 48b sub-task 4 split: **4a** core badge fields (`e31ec18`: `ThreadSummary.code`, `examType`,
  `diagnostic`), **4b** button + menu + navigation (`8bfea8e`), **4c** card markers B, **4d** the
  button in the editor header (iframe: protocol messages).
- 4b done: `shell/berichten-button.ts` (pill over all threads; refresh on Sync `bericht`,
  `gebruikers` and reads here via `components/berichten/signals.ts`), `components/berichten/menu.ts`
  (design 4), `screens/berichten-nav.ts` (row -> Toetsen, overview, Scores invoeren with the
  panel open through `requestThreadOpen`; opdracht -> preview + drawer), `nav.screenReady()`.
  e2e 3 new (Chromium + WebKit green).
- **Choices made without the user (tell them):** a thread the screens cannot show opens in a
  dialog of its own: an exam of another vak than the login's (a tagged colleague; the screens
  list one vak), or an opdracht the filters hide. In that dialog an exam thread offers `@` only
  (no `#`/`&`: the questions and groups are not at hand). The admin (no Toetsen tab) gets the
  overview and Scores invoeren over the current screen. Menu author: "A. Bakker" (initial +
  achternaam), the full name when there is no achternaam.
- **Visual:** every view with the top bar gets the button: baselines change (user's look at the
  gate).

- 4c done (`99cc5d9`): `components/berichten/card-markers.ts` on the Toetsen and Opdrachten cards
  (red pill left of ⋮, "@ 1" when tagged, only when unread; click opens the thread). Screens open
  threads through `signals.setThreadOpener` (no import cycle).
- 4d done (`359c60e`): `#editor-ber-btn` in the editor header (36 px, count of every thread via
  `unreadAll` + `maatwerk-berichten-any`); a click saves, closes the editor and opens the main
  menu (like the avatar; the board shows no menu in the editor). **Tell the user.**
- e2e: Chromium full suite 511 green; `berichten.spec.ts` 13 (WebKit green up to 4c).

- Sub-task 5 done: core `de82179` (two PCs at once, conflict copy skipped and reported as
  conflictkopie, colleague off the group / tagged of another vak / deactivated, Kopieer naar
  leaves the thread); e2e `bb9799d` (Gast, tagged colleague of another vak in the thread dialog,
  removed tags, two writers, Kopieer naar in `gast.spec.ts`). The thread dialog offers `@` only
  (`ThreadContext.onlyColleagues`). No core code change was needed.

- Gate (local, 2026-12-05): fmt, clippy, cargo test 850 (one run had a timing flake in
  `typst_svc::editor::tests::the_fresh_session_after_a_timeout_keeps_every_buffer` under load;
  green alone and on the rerun), cargo deny, lint, typecheck, Vitest 1390, node 48, licences,
  SPDX, e2e Chromium 514 green.
- **Visual (for the user, baselines not updated):** 72 diffs = 24 views x 3 looks (every view with
  the top bar or the editor header gets the message button). Images: session scratchpad
  `ber48b/visual/`; open panels and menu `ber48b/1-6*.png`.
- Review `docs/reviews/step-48.md`: 0 blockers, 4 majors, 8 minors, 9 nits. Fixed (`5f033a4`):
  M2 (a corrupt target hides only its thread), M3 (the editor's hidden thread view marked new
  messages read), M4 (one shared thread list per change: `components/berichten/threads.ts`),
  m1 (a self-tag kept access). m2-m8 and the nits are in `docs/backlog.md` "From Step 48".
  After the fixes: cargo 851, Vitest 1394, node 48, e2e Chromium 515 (+1 M3), WebKit berichten
  and gast 18 green.
- **User (2026-12-05):** visuals (72 diffs) OK; the choices made without asking OK (thread
  dialog with `@` only, the editor button, the admin's modals over the current screen, "A.
  Bakker"). **M1, decision 126:** a resit gets its own thread (`toets_<year>_<exam id>`, one
  per attempt; audience still the family's; badge = the attempt's code, `302-H`). A closed
  stack's Verzamelkaart sums its attempts' unread messages (tooltip: expand the attempts; a
  click opens the stack); open, the attempt cards show their own and the Verzamelkaart's pill is
  hidden. Core, mock, UI, e2e; review resolution updated.
- **User (2026-12-05):** a message menu row opens the Toetsen tab, opens a resit's stack and the
  modals on top (`revealAttempt`, `openStack`; e2e). Visuals OK again: local baselines updated
  (visual 195 green); the CI baselines of the 24 changed views dropped on all three platforms
  (69 files) and pushed so CI writes them; commit what the run writes after looking at it.
  Exe rebuilt for the manual check on real data with two machines.

- **2026-12-06:** CI-written baselines committed: Windows/macOS from run 47545612061 (d6c28e2),
  Linux from run 47548565157 (its only failures were the 27 missing Linux snapshots). Run
  47632863672 should be all green.

**Next action:** confirm run 47632863672 is green, the user's manual check with the exe; then
merge, tag `step-48`, release 0.41.0.

## Step 47 (2026-12-04, on `step/47-puntentotaal`): "Alleen puntentotaal" exams

Plan: `PLAN-2.md` step 47 (F-37, decision 99). Baseline green (cargo, Vitest 1308, node 47).
Tags `step-46` and `v0.39.0` are on the step 46 merge.

- **Checklist** (subagent sweep of every question/RTTI reader): `docs/phase-2/step-47-checklist.md`,
  ticked off there per sub-task. Settled by decision 99: `structureMode` is not a family field
  (a herkansing picks freely); opdrachten genereren for a total exam = observaties only.
- **Reading of decision 99:** "regular toetsen" = not a PO (PTA and diagnostic tests may be
  total). Question ids `P`, `B`, `D` with kinds normal/bonus/diag and `rtti: ""`.
- Sub-task 1 (model): core `total_exam` (shape check, `TOTAL_EXAM_MIN_APP_VERSION` 0.40.0);
  `rubrics::guard_write` refuses a malformed total exam and raises `minAppVersion`;
  `locks::guard_exam` keeps the mode once the exam has data (both ways, also with the same ids);
  `validate-data`: no RTTI warning for a total exam, a shape warning. Test: a total exam grades
  as the same three questions today (Rust and TS; no crate change). Mock mirror
  (`domain/total-exam.ts`, `mock-api`, `mock-locks`; `MOCK_APP_VERSION` 0.33 -> 0.40 so the
  mock is not read-only after the raise). `Question.rtti` may be `''`. Docs: data-files-v3,
  exam schema. Version **0.40.0** now (as step 22 did), so this build is not locked out by its
  own raise.

- **User (2026-12-04):** a resit's structure select starts on the original's structure (a total
  original: total, else its numbering); Toets bewerken gets no mode switch (chosen only at
  creation).
- Sub-task 2 (modals): "Alleen puntentotaal (geen losse opgaven en vragen)" is the last
  structure option; Nieuwe toets and Nieuwe poging swap "Aantal vragen" for "Puntentotaal"
  (whole points, 1-999). The editor shows Puntentotaal, Bonuspunten, Diag. punten steppers in
  one row (`modals/toets-edit-total.ts`) instead of the table; a stepper stops at the highest
  score entered (tooltip with the decision 11 text) and a changed maximum after scores asks
  first. Footer: "28 punten (+4 bonus) · 5 diagnostisch". e2e `puntentotaal.spec.ts` (4);
  screenshots for the user: scratchpad `puntentotaal-47/` (`PUNTENTOTAAL_SHOTS=<dir>`).

- Sub-task 3 (score modal): headers "28p / P", "4p / B", "0p / D" (no RTTI line); no spacer or
  R%…I% columns (the row data keeps them, NVT); error text names P/B/D. **User OK
  (2026-12-04):** a total exam's row (and the card's "onvolledig") is complete once P
  is entered; B and D may stay empty (an ordinary exam still wants every question). Vitest
  (row/group status, recompute), e2e (headers, typing, arrows, paste, completeness).
- **47a done** (sub-tasks 1-3). Screens for the user's design check: scratchpad
  `puntentotaal-47/` (1 Nieuwe toets, 2 Vragen, 3 Nieuwe poging, 4 Scores).

- **User (2026-12-04):** 47a visuals OK. Tag `v0.39.0` made on the step 46 merge (`ecafd10`)
  and pushed. Backlog "From Step 47": sentences explaining P, B and D between the steppers of
  "2 · Vragen". User OK on "complete once P is entered" (sub-task 3).
- **Stopped at the 47a checkpoint (user).**

- **CI (2026-12-04):** the v0.39.0 tag run failed on macOS: WebKit flake in `dialog.spec.ts`
  (step 39 wheel test; the wheel right after closing a modal is latched to the removed dialog
  body). Test fix on `fix/webkit-wheel-latch` (move + wheel again inside the poll; 10/10 WebKit
  locally); failed job re-run.
- Sub-task 4 (exam overview): Vraaganalyse and RTTI-analyse greyed with the reason as tooltip
  (`overviewTabs`; for the verzameloverzicht of a total original too: the tab state follows the
  original); Resultaten without RTTI columns; RTTI-verloop skips total exams. Vitest, e2e
  `puntentotaal.spec.ts`.

- Sub-task 5 (rest of the app), done so far: exam card without RTTI line; profile Analyse and
  Groep RTTI-analyse leave total tests out with a note (as PO); Opdrachten genereren without
  question cards ("Cijfer onder …" cards stay, the exam has a grade: my reading of
  "observaties only", to confirm with the user). Rapport: `examInfo.total` (no RTTI column,
  uitleg page or charts; rows P, B, D by id without a 0-point B/D; leeradvies only from
  observaties, left out without rows); core skips the uitleg markup check for it. New Typst
  golden `rapport-total` (blessed, **pending the user's look**; PDF in the session scratchpad
  `puntentotaal-47/5-rapport-total.pdf`). Existing rapport goldens unchanged.
- **User (2026-12-04):** fixture item: a scored total exam with its own PRNG. Done:
  `nat-puntentoets-2025-2026` (P 40, B 4, D 6, volgnummer 352) in `tiny` and `school`, after the
  resit chain, `prng(seed + 47)`; a regenerate differs only in that exam and its score entries.
  Manifest updated; numbers golden regenerated, before/after table in
  `docs/phase-2/step-47-numbers.md` (only the 8 takers and the three nat groups move; **for the
  user's OK**). e2e: `cards.spec.ts` values follow the table; `shell.spec.ts` expected 0.33.0
  (stale since 47a's mock version bump, now 0.40.0). Chromium e2e 500 green.
- **Visual (not updated, for the user):** 12 views x 3 looks change: the fixture exam
  (`screen-toetsen`, `screen-toetsen-po`, `exam-menu`, `screen-leerlingen`, `screen-groepen`,
  `admin-groepen`, `screen-observaties`, `modal-groep-leerlingen`, `modal-profiel-*`,
  `user-menu-teacher`) and `splash` (version 0.40.0 from 47a). Images: session scratchpad
  `puntentotaal-47/visual/`.

- **User (2026-12-04):** rapport, numbers table and visuals OK; "Cijfer onder …" cards stay and a
  0-point B/D row is left out (both confirmed). Change asked: the Scoretabel header (both rapports,
  shared `scale_track`) shows every point up to 10, then multiples of 2 (above 10), 5 (above 20),
  10 (above 100), both ends always (23: 0, 5, 10, 15, 20, 23); rows unchanged. Done, only
  `rapport-total` re-blessed (max 28: 0, 5, ..., 25, 28).

- Local visual baselines updated (195 green); the CI baselines of the 12 views deleted on all
  three platforms (`057c7c1`), CI writes them. Gate (local): fmt, clippy, cargo test, cargo deny,
  lint, typecheck, Vitest 1331, node 48, licences, SPDX, e2e chromium 500 green.
- Review `docs/reviews/step-47.md`: 0 blockers, 1 major, 3 minors, 7 nits. **User
  (2026-12-04):** M1 drop the header multiple that would touch the max (41: ..., 35, 41); m2
  RTTI per counted attempt in a mixed family, the note names the students left out (both in
  decision 99). M1, m1-m3, n1-n6 fixed (resolution in the review); n7 = CI baselines below.
  After the fixes: Vitest 1339, node 48, e2e chromium 500, local visual 195 green.
- Branch pushed for CI.
- CI run 47354492629 failed only on the visual steps (the 12 missing baselines x 3 platforms,
  written as expected). Baselines from its artifacts committed after a look; pushed for a rerun.
- Step 48 prep: Claude Design prompt in `docs/phase-2/design/step-48-prompt.md` (user runs the
  round). **User (2026-12-04), decision 118:** an opdracht's thread is in the preview panel and
  the editor; card markers are left to the design variants.
- Step 48 design round done (2026-12-05). **User, decisions 119-123:** score modals side panel
  (A), opdracht preview drawer (B1), editor shares the AI column (A), message button A with the
  filters of D, card marker B, `&` for students; opdracht threads only @ and #observatie; data
  modals grow with their content (README 3.3). Spec `docs/phase-2/design/step-48-berichten.md`,
  mocks `docs/phase-2/design/mocks/Ber*.dc.html`, chosen board 73. Committed on step 48's branch.
- CI rerun green; merged into `main` with the user's OK (2026-12-05), tag `step-47`.

## Step 46 (2026-12-03, on `step/46-groepen-opdrachten`): Groepen cards, opdrachten toggles

Plan: `PLAN-2.md` step 46 (F-35, F-36, decisions 97, 98). Baseline green (cargo, Vitest, node).

- **User (2026-12-03), group distribution:** option B: new crate fn `histogram_of_averages`
  (bins of `histogram(_, 1)`, a student placed by the shown value in hundredths so the bars
  agree with % onvoldoende; afkappen 2: 5,47 sits in bar 5, not 6). Documented in
  `docs/phase-2/step-19-grade-rules.md`.
- Sub-task 1a `582b127`: crate fn + tests, WASM `histogramOfAverages`, core `GroupNumbers`
  `yearHistogram`/`seHistogram`, MockApi mirror; numbers golden regenerated (only the two
  added fields; no existing number moved, so no before/after table).
- Sub-task 1b `a1b1e0d` (F-35): card like the exam card (head: name, pill, actions; names +
  mini histogram top right; meta + mean ± SD / % onv. bottom right). Upper school fades R and
  SE (each its own histogram and % onv.) on the shared clock: `swap-clock.ts` ticks every
  2,25 s, student side flips every 2 ticks, group side every 3 (`GROUP_SWAP_FACTOR` 1.5).
  Reduced motion and screen readers: the still layer (variant B line + R histogram). Vitest
  (markup, clock) and e2e (layout, seeded upper group "5x nat": the fade and reduced motion).
- **Visual for the user:** `screen-groepen`, `admin-groepen` x 3 looks change (baselines not
  updated). Images: session scratchpad `groepen-46/` (upper-school phases a, b, reduced motion).

- Sub-task 2 `2f8ee58` (F-36): "Negeer jaarlaag & schoolsoort" (was "Toon alle opdrachten")
  and "Negeer observatie" (unlinked opdrachten under an observatie only when on; a ticked one
  always shows). Saved as the additive exam field `opdrachtenFilter` (only switches that are
  on; both off removes the key) by `setExamOpdrachten`. **No `minAppVersion` raise:** an older
  app ignores the key, and its saves keep it (setExamOpdrachten edits only its fields, Toets
  bewerken spreads the exam, core `save_exam_family` works on JSON values); at worst the
  switches read off. Pure filter `domain/opdrachten-filter.ts` (Vitest), e2e reopen-remembers.
  **Behaviour change to tell the user (release note):** under an observatie, opdrachten not
  linked to it no longer show by default; "Negeer observatie" brings them back.
- Gate (local): fmt, clippy, cargo test 815, cargo deny, lint, typecheck, Vitest 1304, node 47,
  licences, SPDX, e2e chromium 492 green. Visual: 186 same, 9 changed = the 3 expected views x 3
  looks (`screen-groepen`, `admin-groepen`, `modal-opdrachten-genereren`), baselines not updated.
- Review `docs/reviews/step-46.md`: 0 blockers, 1 major, 5 minors, 6 nits; M1, m1-m5, n1-n3
  fixed (resolution in the review), n4-n6 left. Numbers golden now has an upper group "5x nat"
  (SE paths covered); only SE values moved, because the golden's nat tests are now PTA.
- **Real-data check (data rule) before the release:** open Opdrachten genereren on a copy of the
  real data, switch both on, close, reopen (remembered), switch off (key gone).
- **Open for the user:** the visual diffs (scratchpad `groepen-46/`), the release note above,
  n4 (screen readers and reduced motion get the R side and the variant-B line only).

- Version **0.39.0**.
- **Stopped and reported (end of step).**
- **User (2026-12-03):** the fade is right (the combined line is only reduced motion, an OS
  setting); the n4 trade-off is OK. The admin's (and the sectiebestuur's) group actions go in a
  ⋮ menu as on the Opdrachten cards: Bewerken, Verwijderen (disabled with the reason while the
  group has students; admin only). e2e moved to the menu; `admin-groepen` changes again
  (scratchpad `groepen-46/admin-menu.png`).

- **User (2026-12-03):** visuals OK. Local baselines updated (`screen-groepen`, `admin-groepen`,
  `modal-opdrachten-genereren`, `splash` x 3 looks; local visual 195 green); their CI baselines
  deleted on all three platforms so CI writes them. Branch pushed for CI.

**Next action:** CI on the branch (commit the baselines it writes after a look); real-data check
of the Opdrachten genereren switches; then merge, tags `step-46`, `v0.39.0`. Then step 47.

## Step 45 (2026-12-02, on `step/45-instellingen-menu`): Instellingen menu

Plan: `PLAN-2.md` step 45 (decisions 95, 96, 114-117). Note: `main` (step 44 merged and tagged)
still says 0.35.0; the 0.36 bump was not made. Hotfix ships with 0.38 (user).

- **User (2026-12-02):** admin menu also gets Sectiebestuur (from Gebruikers) and
  Gegevenscontrole (Gegevens tab goes); Snapshots and Aanwezige snapshots are two items; teacher
  settings stay in the user menu; sectie tab gets RTTI uitleg + a read-only Sectie item; the
  AI-editor diff hotfix (scrolling diff panel, draggable separator, preview zoom) is a commit in
  this step (decisions 114-117).

- Sub-task 1 design check (user, 2026-12-02): admin list grouped under headings SCHOOL (School,
  Secties, Cijfergemiddelden, RTTI uitleg), GEGEVENS (Snapshots, Aanwezige snapshots,
  Gegevenscontrole, Afgedrukte rapporten), PROGRAMMA (Editor, AI-assistent). Below ~900 px the
  list becomes a select above the content. RTTI uitleg pane has its own vak select (starts on
  the topbar vak). School stays one item. Sectie tab: RTTI uitleg, then Sectie (read-only).
  Selected item remembered for the session.

- Sub-task 2 `68f07ae`: `components/settings-menu.ts` (list with group headings, pane = title +
  body built once and kept, CustomSelect below 900 px, arrows/Home/End, one tab stop, remembered
  per key for the session, `rememberSettingsItem` for deep links) + 6 jsdom units.
- Sub-task 3 (admin): `screens/instellingen.ts` is the menu; panes in `screens/instellingen/`
  (`form.ts` = the instellingen.json cards + Aanwezige snapshots, `secties.ts` from Gebruikers,
  `school.ts`, `gegevens.ts`, `gemiddelden.ts`, `rapporten.ts` moved in). Card titles that
  repeated the pane title dropped. "Opslaan" shows only on Snapshots, Cijfergemiddelden, Editor,
  AI-assistent (one save for all four). School and Gegevens tabs gone; texts say "Instellingen ›
  Gegevenscontrole". e2e helpers `openSettings`/`settingsItem`; visual views
  `admin-instellingen-<item>` replace `admin-school`, `admin-gegevens`, `admin-instellingen`.
  Note: e2e runs on `dist-mock`: `npm run build:mock` first.

- Sub-task 4 (sectie): `modals/rtti-uitleg.ts` -> `screens/instellingen/rtti-uitleg.ts` as a pane
  (jaarlaag tabs, own Opslaan; the admin has a vak select starting on the topbar vak, asks
  before dropping unsaved text; the sectie gets its own vak fixed). New `nav.setLeaveGuard`: a
  tab click with unsaved RTTI text asks first. Admin item "RTTI uitleg" under SCHOOL; sectie
  menu `RTTI uitleg`, `Sectie` (read-only `renderSectieOverview`). Tab shown for a bestuur
  login, not for a teacher or gast. Toetsen button gone. Core `rights::check_rtti_write`
  (`templates/rtti/<key>_<jaar>.json`, wisa..wisd = wi): admin or bestuur of the vak; gast
  GuestReadOnly; others Forbidden (+2 tests), mirrored in the mock (`domain/rights.ts`
  `rttiTemplateVak` + Vitest). dialog.spec's dirty-modal tests use Observatie bewerken now.
  **Behaviour change to tell the user:** teachers could edit the RTTI uitleg before; now only
  the sectiebestuur and the admin (as decision 96 says).

- Sub-task 5 (hotfix, decision 117): cause of the squeezed diffs: `.ai-hunk` has `overflow:
hidden`, so in the flex column of `.ai-review-hunks` its min-height is 0 and every hunk shrank
  to fit (the column never scrolled). Children of the left list, the hunks and the pages keep
  their height (`flex-shrink: 0`). New `editor/ai/review-layout.ts`: separator "Breedte
  voorbeeld" between hunks and preview (drag, arrows 20 px, Home/End, double click = 380 px;
  the hunks keep 360 px), zoom buttons Uitzoomen / level (click = 100%) / Inzoomen and Ctrl +
  wheel (50-300 %), horizontal scroll when zoomed. Width and zoom are kept while the editor is
  open (not saved per user: would need a new host message; ask the user). e2e "a long proposal
  scrolls" failed before the fix (scrollHeight = clientHeight), passes now; 2 Vitest units.
  Screens: scratchpad `ai-review-hotfix/`.

- Gate (local, 2026-12-02): fmt, clippy, cargo test 813 (2 ignored), cargo deny, lint,
  typecheck, Vitest 1291 + node 47, licences, SPDX, e2e chromium 489 green. Layout bug found in
  the visual views (CustomSelect host's display rule kept the narrow picker in the wide grid),
  fixed `73f8551` with an e2e position check.
- Review `docs/reviews/step-45.md`: 0 blockers, 2 majors, 6 minors, 8 nits; all fixed in
  `1f7698d` except m5's sectie/narrow visual views and a leave-guard unit (resolution in the
  review). Version **0.38.0** (0.36/0.37 were never bumped: steps 44 and 44c have no own
  version commit).
- **Visual for the user** (local baselines written for the new views, nothing tracked updated):
  new `admin-instellingen-<item>` (10 items x 3 looks), changed `admin-gebruikers` (no
  Sectiebestuur), `screen-toetsen`, `screen-toetsen-po`, `exam-menu` (no RTTI button),
  `user-menu-admin` (five tabs), `splash` (version). Images: session scratchpad
  `instellingen-45/` (before/after) and `ai-review-hotfix/`.
- **Stopped and reported (end of step).**
- **User (2026-12-02):** RTTI uitleg write rights (sectiebestuur + admin only) are correct and go
  in the release notes; AI preview width/zoom per session is fine (no per-user save); 0.35 ->
  0.38 is fine; visuals OK. Release note (Dutch, for the v0.38.0 release): "Alleen het
  sectiebestuur en de beheerder kunnen de RTTI-uitleg nog aanpassen (via Instellingen › RTTI
  uitleg); docenten zien hem alleen."
- Local baselines updated: the 8 changed views x 3 looks (also `admin-groepen` and
  `admin-leerlingen`: only the five-tab bar differs, same change as `user-menu-admin`); local
  visual 195 green. CI baselines of those 8 views deleted on all three platforms (new
  `admin-instellingen-*` have none yet), so CI writes them.

- CI: `pin-project-lite` 0.2.17 yanked (cargo deny), bumped to 0.2.19 + notices. Run
  46935487683: Windows failed on `editor.spec.ts` "new errors show after a pause" (also 44c's
  run): the edit reaches the mock by postMessage in real time, the test ran the paused fake
  clock before it arrived, so the compile timer never ran. Test now waits for the mock to hold
  the typed text (`setTextSent`). Never failed locally; after the fix 15/15 repeats pass.

- Run 46935487683: Linux and macOS e2e 488 green; their 18 baselines (10 new + 8 changed)
  committed after a look. Windows skipped the visual step (e2e failure above): it writes its
  18 in the next run.

- Run 46941536084: Windows e2e 488 green (editor test fixed); its 18 baselines committed.

- Run 46947223065 (`db9800e`): all four jobs green (Windows, Linux, macOS, policy).
  Release exe 0.38.0 built locally for the user (`target/release/maatwerk.exe`).

- **User (2026-12-02):** 44c answers: m4 and m5 stay as they are, the rest OK; real-data check
  with the 0.38.0 exe (stamklas fix and imports) works. 44c merged into main (`c8563f4`, tag
  `step-44c`), main merged into this branch, this branch merged into main, tags `step-45` and
  `v0.38.0` (no separate 0.36/0.37 release).

**Next action:** main CI on the merge; the `v0.38.0` tag run builds the release files;
publishing stays manual (`docs/release.md` section 4, release note above). Then step 46.
Last tags: `step-45`, `v0.38.0` (merge into main, user's OK after CI run 46947223065 green),
`step-44c` (merge `c8563f4`), `step-44` (merge `8cd9b26`), `step-43` (merge `f09a276`, user's OK after CI run 46641906427 green), `step-42` (merge `9071894`, main CI run 46284717143 green), `step-41b` (merge `9374793`, user's OK after CI run 46252435318 green), `step-41` (merge `4f9b29b`), `step-40` (merge `3f4a3d7`), `step-39` (merge `df87d83`), `step-38` (merge `0459ac2`), `step-37` (merge `c9677c0`), `step-35`, `step-36` (merge `82e7c92`), `step-34` (merge `49ad3d4`), `step-33b`, `step-33`, `step-32` (merges `18cf902`, `aa04a67`, `a6a9357`), `step-31`,
`step-30`, `v0.19.0` (merge `a32e7fc`), `step-28` (`5a832ca`), `step-27` (`33188e8`), `step-26`
(`d8c741c`), `v0.16.0`, `step-25`

## Step 44c (2026-12-02, on `step/44c-csv-imports`): CSV imports

Plan: `PLAN-2.md` step 44c (decisions 104-113). Branched from the step 44 head while step 44's
CI reruns (user, 2026-12-02); when 44 is merged, merge main into this branch. Baseline: cargo
test green (all suites), Vitest green, node tests 47.

- Sub-task 1 `bed97b2`: `domain/csv-import.ts` (vak aliases replace `CSV_VAKKEN`,
  `stripTussenvoegsel`, `geslachtFromCsv`, `normalStamklas`, `matchDocenten`; active non-admin
  gebruikers only) + 75 Vitest cases. `csvExampleHtml` shows the example as a table, then the
  raw text (visible in the three import modals; no visual baseline covers them, the visual
  views stop at the school-year question).
- Sub-task 2 UI `037ea91`: `studentImportRows` (Stamklas upper, Geslacht M/V/X with unknown
  values empty + reported, opt-in strip with the CSV's Achternaam kept for the preview); the
  modal previews every student (scroll box, changed cells amber, unknown Geslacht red, counts),
  Leerling bewerken uppercases. csv golden test maps the reference's `3a` to `3A` (decision
  108). e2e `beheer.spec.ts` "44c: the student import ...".
- **User (2026-12-02), stamklas migration:** a data fix, **no schema bump**: at start on a v4
  folder, claim file + backup zip, each students file rewritten through Storage (encrypted,
  CAS), marker `stamklasUpper` in `config.json` (additive) written last, so it runs once and
  resumes. **`minAppVersion` rises to 0.37** (older apps read-only afterwards). Removed in 49b.
- Sub-task 2 core `9a83602`: `migrate::uppercase_stamklassen` (`stamklas.rs`; claim via
  `v4::claim`, backup only when something changes, `minAppVersion` = `APP_VERSION`, CAS
  writes, marker last) called in `Core::open` after seeding, before the watcher, encrypted
  folders only; failure is a warning. 5 tests (`stamklas_tests.rs`) + the app start-up test.
  `data-files-v3.md` documents the marker. **STOP: the run on a copy of real data waits for
  the user** (at the end of the step, with the imports).

- Sub-task 3 `2574825`, `ad64242`: `groupsFromCsvRows` returns `rows` (vak raw, docent
  matches); preview "na → Natuurkunde", docenten ok / unknown, ambiguous (red, left out) /
  other vak (amber, linked), counts above. Group example gets `5v wisb;Vwo;wisb;5;JV, KO`,
  student example upper-case stamklassen. Vitest 1257, e2e beheer 44c + D34 green.
  Screens for the user (light, dark): session scratchpad `imports-44c/`. **44c-a done.**

- Sub-task 4 `6059103`, `0750de5`: core `rights::check_user_write` (only the admin creates or
  deletes a gebruiker or changes `ADMIN_USER_FIELDS`: names, afkorting, schoolsoort, vakken,
  actief, isAdmin, kleur; own preferences/photo open as before), mirrored in the mock.
  `domain/gebruikers-import.ts` `planUserImport` (+7 Vitest), `domain/gebruikers.ts`
  (`RING_COLOURS` moved, `ADMIN_USER_FIELDS`). Modal `modals/gebruiker-import.ts`, button on the
  Gebruikers tab. Choices: every row sharing a duplicate CSV afkorting is skipped; the admin's
  afkorting is skipped; an empty Voornaam is skipped (the app requires one); a skipped row's
  afkorting still keeps that gebruiker out of "niet opnieuw"; new ids `gebr-<ms>` (one ms per
  new gebruiker); next ring colour = palette index by the count of non-admin gebruikers.
  e2e start-of-year run green. Vitest 1269.
- **Visual:** `admin-gebruikers` (3 looks) differs by the new header button; before/after and
  the modal screens in the session scratchpad `imports-44c/`. Baselines NOT updated yet.

- Gate (local, 2026-12-02): fmt, clippy (one needless borrow fixed, `1f872f8`), cargo test all
  suites, Vitest 1269, node 47, licences, cargo deny, SPDX, e2e chromium 480 green.
- Review `docs/reviews/step-44c.md`: 0 blockers, 2 majors, 6 minors, 8 nits. Fixed: M1 (the
  Gebruikers import refuses missing columns, reads any header case, offers deactivation only
  after a match), M2 (no write changes `pinHash`/`recoveryCodeHashes`; a non-admin writes only
  their own gebruiker file; pre-existing gap), m2, m3. For the user: m1 (`minAppVersion` =
  running version), m4 (gebruikers without afkorting never match), m5 (afkorting upper case,
  any length). After the fixes: cargo test, clippy, Vitest 1272, e2e chromium 481 green.
- **Stopped and reported (end of step).**

**Done (2026-12-02):** merged into main and tagged `step-44c`; the user's answers are in the
step 45 section. Was: the user's answers: visual diff `admin-gebruikers` (scratchpad
`imports-44c/`), the import modals' look, m1/m4/m5, the real-data check (stamklas fix and the
imports, with the release exe). Then: update the baselines, step 44 merged into main and main
into this branch, release 0.37, push, CI, merge, tag `step-44c`.

## Step 44 (2026-12-01, on `step/44-typescript`): TypeScript complete, compat layer removed

Plan: `PLAN-2.md` step 44. Branched from the step 43 head because step 43 waits for CI and the
user's merge OK; when 43 is merged, merge main into this branch.
Baseline: cargo test green (all suites), Vitest 1080 (the 3 `store.test.ts` tests timed out once
on a cold transform cache, green on the rerun; fixed in 44a by warming the import).

- Step 43 follow-up: `6eb794e` the three CI baselines of `modal-groep-leerlingen` (written by CI
  run 46511259176, checked by eye) pushed; CI run 46641906427 running (Windows, Linux green).
- **User (2026-12-01):** good code over a one-to-one copy: ask when old JS is strange, with a
  recommendation. Answers for store.js: trim the Store to data access (pure helpers from
  `domain/` directly, unused members removed), fix `deleteOpdracht` ignoring a refused delete,
  typed cache maps instead of the Proxy, `preload()` reads the year list once.
- 44a sub-task 1 `f537b1d`: `store.js` -> `src/store/` (cache, session, io, users, groups,
  exams, scores, catalog, opdrachten, years, external, index; all under 350 lines). Vitest 1095,
  e2e chromium 476, visual 174 + the 3 splash views (version digits only, as before).
  `saveInstellingen` stays (used through the injected store in `screens/instellingen.ts`);
  `setActiveSubject` stays (golden tests). The `window.Store` legacy global stays until the
  JS files that use it are converted (app.js, groep-edit, leerling-edit, school, filter-bar,
  sync).

- 44a sub-task 2 `c39d609`: `sync.ts` (events typed per change type: `ExternalChange<'scores'>`
  etc.; `onModalSync` handlers infer them; `studentChange()` replaces three copies),
  `presence.ts` (status tick only while logged in), `custom-select.ts` (document listeners only
  while the list is open, `CustomSelect.of(host)` instead of the `_csel` expando; U12 e2e opens
  the list first), `utils/icons.ts`; `utils/csv.js` removed (callers import `domain/csv`;
  `askSchoolYear` -> `modals/school-year.ts`). jsdom units for CustomSelect and studentChange.
  Vitest 1103, e2e chromium 476, visual 174 + splash (version digits).
- Step 43 CI run 46641906427: Windows, Linux green; macOS tests green, app bundle building.
- **44a done.** JS left: `app.js` 724, `editor-init.js` 2.112, `modals/groep-edit.js` 681,
  `shell/filter-bar.js` 527, `screens/school.js` 347, `pdf-viewer.js` 291,
  `modals/leerling-edit.js` 262.
- **User (2026-12-01):** CustomSelect keyboard support (arrow keys, Enter, Escape, type-ahead,
  focusable options) goes into the 13 m3/m4 restyle sub-task. 44b answers: `app.js` is split
  into `shell/` modules and every caller imports from the real source (app.ts re-exports
  nothing, screens register with the navigation instead of app importing them in a loop);
  "Leerling toevoegen" with an existing leerlingnummer is refused with a toast naming the
  student (was a silent overwrite); the School logo hint names all five types ("PNG, JPG, GIF,
  SVG of WebP", visible text change).
- 44b sub-task 1 (see git log): `app.js` -> `app.ts` (start-up only, exports nothing) plus
  `shell/` `nav` (screens register, `onNavigate`, `invalidateViews`), `toast`, `year-selects`
  (`yearSelects()`, `groupsYear()`), `user-badge`, `notices` (one unhandled-rejection handler),
  `screen-refresh`, `watermerk`; `changedByName` in `sync.ts`. `filter-bar.js` -> `.ts` (one
  multi-select popover helper; labels and the jaarlaag match in `filter-labels.ts` + units).
  All callers import from the real modules; the `openModalJs`/`SEL as unknown` casts are gone,
  which surfaced type gaps (PIN/photo callbacks, `loadInstellingen`, the year getters). Vitest
  1120, e2e chromium 476.
- 44b sub-task 2: `school.ts` (logo hint names all five types; Enter twice no longer saves
  twice), `leerling-edit.ts` (existing leerlingnummer refused; delete falls back to the active
  year) + `leerling-import.ts`, `groep-edit.ts` (sorts a copy, the Store's cached students list
  was sorted in place) + `groep-import.ts` (one shared import modal), `pdf-viewer.ts` (print
  message to the own origin; `utils/pdf-frame.ts` `isPrintRequest` checks the origin in the
  three receivers). `legacy/globals.ts` removed (no module uses `window.Store` any more),
  `legacy/style-data.ts` -> `utils/style-data.ts`. JS left: `editor-init.js` only.
  Flake seen once under full-suite load: e2e `editor.spec.ts:82` (error delay), 30/30 alone.
  Visual: only `admin-school` (3 views, the hint line) and `splash` (version digits) differ;
  before/after PNGs in the session scratchpad `school-hint/`. Baselines NOT updated yet (the
  user sees the diff first).
- **Step 43 merged** (user's OK 2026-12-01): `f09a276`, tag `step-43`, pushed; main merged into
  this branch (`81f8cce`).
- **User (2026-12-01):** the editor's "cursor in math" check follows the highlighter's rules
  (skips `\$`, comments, strings, raw blocks; was: every `$` from the start of the file).
- 44b sub-task 3: `editor-init.js` (2.112 lines) -> `editor-init.ts` (entry, ~230) + `editor/`
  `bridge` (typed `ask` over protocol.ts, messages to the own origin both ways), `files`
  (shared state, tabs), `layout-files` (banner, diff, restore), `preview`, `save`, `ai-host`,
  `typst-language` (+ `inMathAt`, units; `\$` is an escape in the colouring too),
  `wrap-indent`, `context-menu` (Knippen only removes what reached the clipboard),
  `toolbar/` (`symbols`, `insert` + units, `popups`, `figures`, `index`). `allowJs` off, the
  JS lint block and its globals gone, CI policy job fails on `.js` under `ui/src`.

- **User (2026-12-01):** the School hint line visual diff is OK. Local `admin-school` baselines
  updated (3 views, gitignored); the tracked CI baselines (`visual-ci-*`) of that view are
  replaced from CI's own run after the push, as in earlier steps.
- 44b sub-task 4 `7b0bd37`: compat layer removed. Every bridge method resolves to its data and
  rejects with `BackendError` (`bridge/errors.ts`: `backendError`, `errorCode`, `orFallback`,
  `refusalReason`); typed results `ImageStored`, `RenderedPdf/Svg/Batch`; writes resolve to the
  hash. Lenient callers say so (store `readOrNull`, `orFallback` for years/session/clipboard/
  rapport advice, `components/avatar` `readPhoto` for the ten photo readers); the editor iframe
  gets `code` over postMessage (conflict bar). Mock throws the core's codes. `error.rs` had no
  mapping left (doc comment only). Also fixed HEAD: `tsconfig.node.json` `allowJs` (the `.mjs`
  test helpers; broken since `allowJs` left the base config), `eslint.config.js` formatted.
  Vitest 1147, e2e chromium 476, visual 174 unchanged + splash (version digits).
  Not done (noted): `bridge/mock/mock-api.ts` is ~1.770 lines (test double, not split).

- 44b sub-task 5 `c505653`: 29 n3, `overview.css` split into contiguous slices imported in the
  same order (shared, charts, tables, group, exam, po, profile). Visual unchanged.
- 44b sub-task 6 `5b4618c`: 13 m3/m4 + CustomSelect keyboard (arrows, Home/End, Enter/Space,
  Escape, Tab, type-ahead; focusable options). Visible, keyboard only: trigger `:focus-visible`
  ring per spec 3.2, focused option outline. Before/after PNGs (light, dark) in the session
  scratchpad `csel-diff/`; **waiting for the user's OK** on that look. The rest of m3/m4 was
  already on spec; the dead `.questions-table` input rule went (zero pixel diff).

- Gate (local, 2026-12-01): fmt, clippy, cargo test, lint, typecheck, Vitest, node tests,
  licences, cargo deny, SPDX, e2e chromium 477 all green.
- Review `docs/reviews/step-44.md`: 0 blockers, 0 majors, 4 minors, 7 nits. Fixed in
  `22da0ca`: m1 (a save onto a tampered file fails as "onleesbaar" again, as at step-43), m2
  (Shift+Tab closes the select), m3 (error helper and saveWithImages units), n1-n5, n7.
  Deferred to 44c (backlog): m4 tests, n6 leftovers. Vitest 1173, e2e chromium 477.
- **Stopped and reported (end of step).**

**Next action:** wait for the user's OK on the CustomSelect focus ring (scratchpad
`csel-diff/`). Then: push, CI (replace the `admin-school` CI baselines from CI's own run),
release 0.36, merge into main, tag `step-44`. Then step 44c.

## Plan update (2026-11-29): features before 1.0

The user added pre-1.0 features; `PLAN-2.md` now runs to step 50 (decisions 94-103, ROADMAP
F-33..F-38, X-12). New steps after 44: 45 Instellingen menu (admin, sectie, RTTI uitleg moves
there), 46 Groepen cards and opdrachten-genereren toggles, 47 "Alleen puntentotaal" exams, 48
Berichten (starts with a Claude Design round), 49 normalise migration (last 0.x) then all
migration code removed. The old step 45 (signing, reviews, 1.0) is now step 50.

## Plan update (2026-11-30): step 44c, CSV imports

The user added step 44c "CSV imports" after step 44 (decisions 104-113, ROADMAP F-39, F-40;
`PLAN-2.md` step 44c). Named 44c because 44a/44b are step 44's sessions. Leerlingen import:
"Tussenvoegsel uit Achternaam halen" (removes the row's own Tussenvoegsel value from the start or
end of the Achternaam), Geslacht Man/Vrouw, Stamklas uppercase (existing data migrated in 44c).
Groepen import: vak aliases, several docenten by name or afkorting, matches shown. Every import
shows its example as a table plus the raw text. New admin button "Gebruikers importeren,
heractiveren en deactiveren" (match by afkorting, opt-in deactivation of the ones not in the CSV).
Releases of steps 45-49 move up one minor (0.38-0.42). Still next: the step 42 merge follow-up and
step 43.

## Step 43 (2026-11-30, on `step/43-backlog`): remaining backlog

Plan: `PLAN-2.md` step 43. Step 42 merged into main 2026-11-29 (`9071894`, tag `step-42`);
main CI run 46284717143 green. Baseline: cargo test 803 (2 ignored), Vitest 1037.

- User's answers (2026-11-30): **U18** add thin 1px lines between the periodes and before
  Gemiddelde in the group students modal's top header row too (today an 8px gap,
  `overview.css` `th.gl-th`); visible change, diff to the user first. **U15**: yes, Vitest units
  for `dialog.ts` under jsdom (replaced modal's `onClose`), with sub-task 1.
- **29 m1** needs no question: already decided and done (user 2026-11-15; students without a
  score are not counted in the Observaties tab, `exam-overview/data.ts` comment); struck.

- Sub-task 1 (Dialog and async) done:
  - `445eaa6` 14 m2 + U15: the modal stack moved to `ui/src/shell/modals.ts` (TS, re-exported
    by `app.js`). A refresh whose modal was closed or covered during its load no longer opens
    (`Dialog.discarded`); a covered one refreshes once on top; scroll goes to `replacedBy`. First
    jsdom units (`dialog.test.ts`, `shell/modals.test.ts`; the m2 tests fail without the fix).
    `po-beoordelen` closes its own dialog after a failed reload.
  - `0bcec2b` 19 m8: a failed start-up (WebAssembly) shows a message on the splash; e2e blocks
    `WebAssembly.instantiate`. Oldest-WebKit check added as M-MAC-7. 14 n2 closed as obsolete
    (skeleton panes since step 29).
  - `8db8cf1` 33 m3: Tab from an open stack's toggle goes through its attempts, then on in the
    row (`stackTabKey`; e2e fails without it).
  - `d484f11` 20 m5: `components/pressed.ts` mirrors `selected` to `aria-pressed`, groups named.
- Flake seen once: `store.test.ts` "reads a single file again when it changed while the read
  was in flight" timed out (5.9 s) in a full Vitest run; 0.5 s alone, green on the rerun.

- Sub-task 2 (shared helpers) done: `fec995a` 15 n5 (eight escapes -> `utils/html.ts`), 9 n9
  (`utils/dom.ts` `el()`), 15 n4 (TS version compare -> `bridge/mock/mock-version.ts`; 21 n8 was
  done in step 37); `9f87b04` 29 m6 (histogram card and step click in `overview/histogram.ts`;
  `NOTE_ICON`, `heatTint`, `signed` in `overview/common.ts`; `byObsName` everywhere);
  `3da0daf` 25 n2 (`scores/grid-keys.ts` with Vitest units). Vitest 1067, touched e2e green.

- Sub-task 3 (styling) so far:
  - `4a0069e` 29 n1, n2: 81 unused `u-*` rules and 15 orphaned classes removed (an orphan
    scan of all CSS classes against the sources; `cm-*`, `dlg-sticky*` and runtime-built names
    kept), dead overview exports. Visual: 174 views unchanged.
  - `8ed3fdf` 29 n4 (tooltip disposers on the dialog: needed since 14 m2 can drop a refresh),
    n6 (`rttiCardHtml` className, 'nl' sort).
  - `2c90fb6` 13 n5, 14 n4: component colours as tokens in `tokens.css`, same values per theme
    (pixel-identical, visual suite green).
  - `b9fd3d7` U18: 1px lines before every periode but the first and before JAAR, all rows;
    dead `gradePillHtml`/`gradeStatHtml`/`gradeDotHtml` and their CSS removed (3a pill sizes
    moot). **Visual diff for the user** (3 views `modal-groep-leerlingen`, light/dark/geel):
    before/after PNGs in the session scratchpad `u18-diff/`. Baselines NOT updated yet.
  - The 3 `splash` visual views fail locally on the version number only (baseline from before
    0.34.0); refreshed with the release as usual.
  - Not done: RTTI colours of the **rapport PDF** (`domain/rapport.ts` `RTTI_COLORS`, old
    `#5cb85c/#5bc0de/#f0ad4e/#d9534f`; the UI uses the spec 2.6 colours): a visible PDF change,
    question for the user. 3a utility consolidation: 22 `u-*` utilities left (all used).

- Loose items: `0f43aa0` 20 quirks B32-B34; `805a16e` 13 n8 (dev menu in the capture phase,
  AltGr), 14 n5 on the checklists, 14 n6 obsolete; `87214a6` 42 m6 (`packageDir` Vitest), n1
  (BlueOak into `deny.toml`); `49f044b` 8b CSP report checked (real typing logs the style
  report, nothing shown; pinned by e2e), 8b m6 already done; `ebd19c2` 22 closed (e2e).

- `98a4b84` 34 m2 (cards in `.opd-cards`, the preview survives a re-render), m4 (keyboard open
  focuses ✕, region named with the opdracht); `4464a23` 34 m6 (`opdrachten/filter.ts` + units),
  nits n1-n3, n5 (n4 kept on purpose), n7 open (card-menu arrow keys).
- **User's answers (2026-11-30):** U18 diff OK, update the 3 baselines. Rapport PDF: switch the
  RTTI colours to the app's spec 2.6 colours (regenerate the rapport goldens, reason in the
  commit). 29 n7: Vorige/Volgende follows the table's display order (unplaced included). Moved:
  13 m3/m4 and 29 n3 to step 44, 29 n5 to step 50.

- `44192b1` U18: local baselines updated, the three CI baselines of `modal-groep-leerlingen`
  deleted (the next CI run writes them; commit them after a look).
- `85e2f2e` rapport RTTI colours = spec 2.6 (rapport.ts, rapport.typ); goldens updated on
  purpose: logic `rapport.json`, five Typst case inputs, `rapport-one-student` and
  `rapport-valid` blessed (only the RTTI pages). Before/after PNGs in the session scratchpad
  `rapport-rtti/`. Needs the user's OK before the merge (rapport output change).
- `2cd6a79` 29 n7 (`peersInView`); `6008626` plan: 13 m3/m4, 29 n3 to step 44, 29 n5 to 50.

- Gate (local, 2026-11-30): fmt, clippy, cargo test 803 (2 ignored), lint, typecheck, Vitest
  1079 (+ 47 node tests), licences, SPDX, `npm audit --omit=dev` clean, cargo deny ok. Full
  e2e chromium and the reviewer subagent running.

- E2e chromium 474/475 at first: the group card test still expected board 45's 8px gap; updated
  to the U18 lines (`dfd0803`).
- Review `docs/reviews/step-43.md`: 0 blockers, 2 majors, 5 minors, 8 nits. M1 (a refresh took
  over the teacher's own open of the same modal during its load) and M2 (Tab stuck on the last
  card) fixed in `69476a2`, with m1, m3-m5, n1-n4; resolution in the review file.
- Gate after the fixes: fmt, clippy, cargo test 803 (2 ignored), lint, typecheck, Vitest 1080,
  e2e chromium 476, visual 177 (local), licences, SPDX, audit, cargo deny ok.
- `bc22414` v0.35.0. Branch pushed for CI.

**Next action:** CI on `step/43-backlog` writes the three `modal-groep-leerlingen` CI baselines
(the visual job fails once): copy them from the artifacts, look, commit, rerun CI green. Then
the user's merge OK (the rapport colour change: OK given 2026-11-30; before/after PNGs in the scratchpad
`rapport-rtti/`): merge into main (merge commit), tag `step-43`, start step 44.

## Step 42 (2026-11-29, on `step/42-test-hygiene`): tests and CI hygiene

Plan: `PLAN-2.md` step 42. User 2026-11-29: also find and remove tests that no longer test
anything (made obsolete by later features or restrictions) and report what was found.
Baseline: cargo test 799 (2 ignored), Vitest 1014, e2e chromium green.

- Audit: three read-only subagents (e2e, Vitest, Rust); findings and what was done with each go
  in `docs/reviews/step-42-test-audit.md` (written at the end of the step).
- 42.1 `0b896d1`: fixed waits and click retries replaced by signals (editor error delay on a
  paused fake clock, checked to fail with the delay at 0; one exam-menu opener instead of nine
  toPass click loops; CSP walkthrough waits for no visible skeleton; `flushTasks`;
  `MockEditor.idle()`). Flaky suspects: Rust watcher/snapshots/presence 20/20 green (logs
  kept in the session scratchpad), e2e "compile over the time limit" 20/20 green with 8
  workers under load; neither reproduced, cause not found.
- `dca14b2` (e2e audit): U7, card search reads, removed secretaris through the grid, the
  read-only year change, footer primary list, rights/stack/label guards, gast write list.
- `4f9fe2e` (Vitest audit): tests of dead code removed with the code (pointsLine,
  testKindToken, cssToken, rubricLine, pctBarColor, rttiPctCellColor, TS poGrade,
  Store.studentYearAverage, TS meanOfAverages); Vitest 1014 -> 1008.
- 42.4 `a68d496` CI: actions by SHA + Dependabot, no double PR runs, no Windows target on
  Linux/macOS. `537d764`: one licence allowlist (deny.toml), bundle guard, verbatim LICENSE.
- `88645ff` (Rust audit): sandbox tests pin the reason (10 n7), `afbeeldingen/` in snapshot and
  watcher tests, dead `greeting` removed, `#[ignore]` reason.
- 42.2 `47e767b`: command-level tests on Tauri's mock runtime (5 tests).
- 41b CI: Windows splash baseline `48eed49` pushed on the 41b branch, merged here.

- Test gaps (part of 42.3): `f4810c3` (Ctrl+X over observatie/Cijfer, paste/cut on a locked
  row with data, next user on the PC), `editableStudents` test, CLI reset-pin on an encrypted
  folder (`087c96e`). Audit report `docs/reviews/step-42-test-audit.md`; backlog items struck.
- Local check at the end of 42a: fmt, clippy, cargo test 802 (2 ignored), lint, typecheck,
  Vitest 1008, e2e chromium 452, all green.
- **Split** (PLAN-2 step 42 note): 42a done; 42b = rest of sub-task 3, 6b m3, gate, review,
  release 0.34. Questions for the user in the audit report: grades-crate dead code (`po_points`,
  `GRADE_GROUP_LABELS`, WASM entries), `Role::as_string`/`read_baseline`/`KeyFile::rotate`,
  plain-v3-only Rust tests, the v1 bare-array tolerance, `display.json`.

- **User's answers to the audit questions (2026-11-29):**
  1. Grades crate (OK given): delete `po_points`/`PoPoints` and WASM `poPoints`, and the WASM
     entries `poGrade`, `meanOfAverages`, `classQuestion`. Keep Rust `po_grade` (used by
     `grade.rs`), `class_question` (used by `class_questions`), `mean_of_averages`. Export
     `GRADE_GROUP_LABELS` through WASM and drop the TS copy in `ui/src/utils/grades.ts`.
     (`po_points` was step 21a's helper; step 21b's `grade.rs` PO path superseded it.)
  2. Delete `Role::as_string` and `ai::workspace::read_baseline` (no restart recovery planned).
     Keep `KeyFile::rotate` (key rotation planned).
  3. Keep the plain-v3-only Rust tests while the CLI reads v3.
  4. Remove the v1 bare-array students tolerance (data-format change, user's OK).
  5. Connect `tests/golden/logic/display.json` to the format functions in a test.

**42b (2026-11-29):**

- Baseline: cargo test 802 (2 ignored), Vitest 1008.
- `140dab2` dev profile for disk space (user: target/ was 451 GB; `cargo clean` freed 492 GiB):
  no incremental, line tables only, no dependency debug info. Cause of the growth: every
  release bumps the workspace version, so each step left a new set of test binaries and PDBs
  (836 exes in `target/debug/deps`). Release exe size check at the end of the step.
- Follow-up (user, 2026-11-29): incremental caches back on in the dev profile; every release
  build script (`build:exe`, `build:mac`, `build:linux`) starts with `npm run sweep`
  (`tools/sweep.mjs` -> `cargo sweep --time 7`, skipped when `CI` is set; needs
  `cargo install cargo-sweep`). `jsdom` 29.1.1 added as a ui dev dependency (not used yet).
- Audit answers 1, 2, 4, 5 done: `d252ce2` (grades dead code, `gradeGroupLabels` via WASM),
  `a6effca` (`Role::as_string`, `read_baseline` and the `baseline.json` write), `06a5026` (v1
  bare-array students refused, UI and numbers loader), `3db3d47` (display golden test).
- `d3b2d79` CI 42a fixes: command tests used the Windows app origin on macOS/Linux (ACL refused
  them as remote); t23 parallel batch asserted job 0 but a job starting after another failed is
  skipped (doc corrected); thumbnail decode counter raced with a parallel test (now per thread).
- 41b merged into main and tagged `step-41b`; main and the step branch pushed, CI running
  (runs 46271710729 main, 46271710415 step 42).

- Sub-task 3 so far: `68c3ca1` 15 `is_err()` pinned (all the intended refusals) and 13 n9
  (neutrals, dark zwart); `59de076` 35-36 n4 (mock reads ids and the presence folder as the
  core; tests failed first); `ec56aa5` 33 m4 `gridHtml` and 29 m7 (Resultaten footer,
  Observaties denominators); `30a0c26`, `247486c` 33 m4 e2e (one open stack per row, two tray
  rows; the PO Verzamelkaart item is obsolete since step 37) and 20 m6 (all five); `8c224ee`,
  `dd08d7a` 14 m4 (footer left group, U12). Open for the user: jsdom for Vitest of `dialog.ts`
  and U15 (no e2e path shows a replaced modal's `onClose`).

- Rest of sub-task 3: `aa64808`, `6a59fcd` 26-28 m8 (CSV rows in `domain/groups.ts`,
  upper-school card, Escape in the flight); `634ba8f` 34 m6; `4bcde4c` 7c m5; `bd631ab` 19 m9
  (goldens pin decided values); `ef3d885` 6b m3 (real PDF through the scheme URL). Audit report
  section 8, backlog struck. Left: jsdom question (U15, `dialog.ts` units), 34 m6 filter
  predicates refactor (43).

- Gate (local): fmt, clippy, cargo test 803 (2 ignored), cargo deny, lint, typecheck, Vitest
  1037, licences, SPDX, `npm audit --omit=dev` clean, e2e chromium 467/468 (the 468th was the
  7c m5 test's own bug, fixed in `6d13ff6`), touched specs on WebKit locally green.
- CI 42b: run 46276383890 failed on the sandbox test's Unix message (fixed `6d13ff6`), the
  WebKit idle stub (review B1) and the audit report's Prettier; all fixed, run 46278509672 at
  `69c881a` in progress.
- Review `docs/reviews/step-42.md`: 1 blocker, 1 major, 7 minor, 8 nits; B1, M1, m1-m5, n2-n6
  fixed in `29e3602`; open m6, n1 (43), n7 (44), n8: the dev profile has no local-variable
  debug info (breakpoints show no locals; set `debug = true` locally if needed).
- `c449e6f` v0.34.0. Release exe built locally: 19.7 min (with the review and tests running
  alongside), 75.8 MB. `target/` after it: 8.4 GB (debug 6.0, release 2.4), was 451 GB.
- Open questions for the user: jsdom for Vitest (U15, `dialog.ts` units).

**Next action (done 2026-11-29: merged, tagged):** wait for CI run 46278509672 green and the user's OK, then merge
`step/42-test-hygiene` into main (merge commit), tag `step-42`, start step 43.

## Step 41b (2026-11-28, on `step/41b-encrypted-storage`): encrypted storage (ADR-0012)

Plan: `PLAN-2.md` step 41b (41b-a: sub-tasks 1-3, 41b-b: 4-7). Baseline: cargo test 735 green
(27 suites).

- Step 41 merged into `main` (`4f9b29b`, tag `step-41`) with the user's OK 2026-11-28. Version
  tag `v0.32.0` and the GitHub release not made: only when the user says so.
- Sub-task 1: `docs/phase-2/step-41b-storage-layout.md` written from the code (inventory with
  file:line refs) and the `school` fixture. Questions Q1-Q7 in its section 9 (marker =
  `schema_version: 4`; names rule; real path lengths; deflate; key file copies; conflict copies
  skipped; old plain snapshots deleted). Findings beyond the ADR: temp names and snapshot zips
  expose plain names; name order feeds float sums (sort by logical name); exam/group slugs have
  no length limit (long-name rule proposed); conflict copies of data files are read as records
  today.

- User 2026-11-28: `afbeeldingen/`: only the gebruiker photos encrypted, logo and watermark and the folder name plain (replaces "all of it", `7051187`; report + ADR item 5); Q1, Q2,
  Q4-Q7 answered as recommended (report section 9). Q3 open: the user measures the real folder.

- Q3 numbers (user): root 87, maxrel 63, maxstem 42, over40 1 -> deepest path 209 after
  encryption; no long-name rule, logical file names capped at 64 bytes (report section 8).
  Report approved, **ADR-0012 accepted** with a "Settled by the layout report" section.
  Sub-task 1 done.

- User 2026-11-28: `afbeeldingen/` plain again except the gebruiker photos (`ef40eb0`).
- Sub-task 2 done: `maatwerk_core::vault` (pure, no I/O): `mod.rs` (format `MWK1` | version |
  flags | key id | nonce | ct+tag, AD = header + logical path; deflate flag with a 64 MB
  inflate cap; AES-256-SIV names, AD = parent path, base32 + `.mwk`, 64-byte cap, conflict
  suffix split at the first non-base32 char), `keys.rs` (`Kek` with id, public test KEK,
  `KeyFile` = `sleutels.json` with `kek`/`names`/`current`/wrapped entries, rotation keeps the
  name key, `TestKey`/`WrongKek`), `base32.rs` (canonical only). 20 tests: KATs (XChaCha draft
  A.3.1, Wycheproof AES-SIV-512 tc 302/303, RFC 5297 A.1, RFC 4648 base32), pinned format and
  name, round trips, every byte flipped, every truncation, swap, rotation, bomb cap, names,
  conflict copies, key file tampering. New deps chacha20poly1305 0.11, aes-siv 0.8, hkdf 0.13,
  getrandom 0.4, zeroize, flate2 (all MIT/Apache; deny ok; notices regenerated). cargo test 755.

- User 2026-11-28: the key is in the local `.env`, the repository secret
  `MAATWERK_MASTER_KEY` is set, and the backup outside GitHub is done. Format: 64 hex chars.
- Sub-task 3 done: `vault/master_key.rs` (std only, also compiled into `build.rs` via
  `#[path]`): parse (64 hex, quotes/whitespace ok; placeholder, `+`, test key refused), `.env`
  line reader, `release_key` (env wins over `.env`, empty env = unset, else fail unless
  `MAATWERK_RELEASE_TEST_KEY=1`), `split`/`join` (fixed splitmix mask, reproducible).
  `build.rs` writes `kek.rs` (`RELEASE_KEK: Option<[[u8;32];2]>`); only `PROFILE=release`
  reads the key. `Kek::builtin()` joins it at run time behind `black_box`, else `Kek::test()`.
  No message prints the value (test). `.gitignore` also `.env.*`, `!.env.example`. CI: key
  only in the three packaging steps; `HAS_MASTER_KEY` boolean gates the package uploads (fork
  PRs: test key, no upload); a last `if: always()` step deletes `target/**release**/*maatwerk*`
  before the rust-cache save. `docs/release.md` section 0. Checked: a bad env key fails the
  release build without echoing it; `npm run build:exe` with `.env` embeds the key (kek.rs
  `Some`), and neither the raw bytes nor the hex are in `maatwerk.exe` (check printed booleans
  only). cargo test 761. **41b-a done.**

- Sub-task 4 split: 4a `Storage` mapping, 4b watcher, 4c snapshots, presence and the direct
  `std::fs` readers (layout report section 10 list).
- 4a done: `storage/codec.rs` (`Codec` plain/encrypted, `encrypts(rel)` = the report's plain
  list, `physical`, `entry` -> `File`/`Conflict`/`Foreign`, `logical_of`, `seal`/`open`;
  only the last segment maps, folder names plain). `Storage` holds a codec: plain unless
  `config.json` `schema_version` = `ENCRYPTED_VERSION` (4, now in `SUPPORTED_SCHEMA_VERSIONS`;
  `CURRENT_VERSION` stays 3 until sub-task 5), then `sleutels.json` opened with
  `Kek::builtin()` (never created on open). `read_bytes`/`physical_path`, listings by logical
  name (conflict copies and foreign files skipped, a tampered file skipped with a warning),
  writes seal, an unchanged encrypted write is skipped, `delete` physical. `init_encrypted`
  (key file then config marker; sub-task 5 seeding). New errors `Tampered` (`tampered`) and
  `KeyFile` (`key_file`), bindings regenerated. 9 tests in `storage/encrypted_tests.rs`.
  **Deviation from report section 10 ("CAS on the ciphertext"):** the CAS token stays the
  SHA-1 of the plain content (the UI, the watcher's own-write hashes and the no-op skip all
  compare plain content; equal plain content under a new nonce is no conflict). To mention in
  the report to the user. Note: logical names are case-sensitive in an encrypted folder (AES-SIV
  over the exact name); the app always writes the same case.

- 4b done: `Engine` holds the `Codec`; paths inside stay logical. Events map physical ->
  logical (conflict copies, temp and foreign files dropped), scans walk physical files and keep
  the relevant logical ones, stats and reads go to the physical file, reads decrypt (a file that
  does not open counts as unreadable: not reported). `Watcher::start(dir, codec, ..)`; the app
  passes `storage.codec()`. Test `an_encrypted_folder_is_watched_by_logical_path` (colleague
  change with plain `_meta`, conflict copy ignored, own write not reported, poll add).

- 4c done: snapshots (`contents(root, codec)` picks by logical name, returns physical paths;
  encrypted zips stored without deflate, key file included; `read_entry` maps and decrypts),
  presence mtime on the physical file, `Codec::for_folder(root)` (Storage uses it too),
  Gegevenscontrole on logical files (conflict copies / foreign files by physical name, a file
  that does not open = "Gewijzigd buiten Maatwerk"; the golden v3 folder encrypted gives the
  same findings), CLI `stats` through a codec-aware reader (same report plain vs encrypted).
  Checked and unchanged: `rubric check` (Storage), `data_location` (probes plain files), the AI
  workspace (fixed list of plain files), the rapport Typst mount (watermark only), the name
  parsers (locks, rights, rubrics, numbers: logical names from listings). Migration planner:
  sub-task 5. cargo test 774. **Sub-task 4 done.**

- User 2026-11-28: the CAS token stays the hash of the plain content (4a deviation approved).
- Sub-task 5 (code done, STOP before a real run): `migrate/v4.rs`, `CURRENT_VERSION` 4.
  Order: survey (blocked: names > 64 bytes, `minAppVersion` newer) -> claim `migratie.json`
  (another PC's claim < 1 h blocks) -> plain `school.json`: `minAppVersion` = this app's
  version (never lowered), logo/watermark under another name copied to `school-logo.<ext>` /
  `school-watermerk.<ext>` -> key file reused if present, else `create_key_file` (+ copy in
  `snapshots/`) -> each file sealed, read back, plain removed (`school.json` last) -> verify
  -> first encrypted snapshot (`snapshots::write_zip_of`), plain zips removed -> marker
  `schema_version` 4 last -> claim removed. `migrate()` chains v2 -> v3 -> v4 (`migrate_to`
  for the v3-only tests). **Design choice:** `Storage` still opens a plain v3 folder (plain
  codec, `SUPPORTED_SCHEMA_VERSIONS` = [3, 4]); the app migrates a v3 folder in `Core::open`
  before opening it (`auto_migrate`: backup zip in `%LOCALAPPDATA%\..\backups`, check,
  report), so the CLI tools still read an unmigrated copy. New folders: `seed_initial_data`
  (`&mut self`) creates them encrypted, and runs before the watcher starts. `Codec::for_folder`
  is encrypted also when `config.json` is missing but `sleutels.json` exists (not synced yet).
  `machine.rs` (PC name, moved from the app). CI migrates the school fixture and validates it.
  Tests: 7 `v4_*` (full run reads back identical + same Gegevenscontrole findings, resume with
  the same key, claims, long name, logo rename, dry run, v2 -> v4), app
  `a_v3_folder_is_encrypted_at_start`, new folder encrypted. School fixture (5130 files): 79 s
  debug build, validates with 0 errors. cargo test 782.
  Open for the user: (1) an old app still open on the folder becomes writable again once
  `school.json` is encrypted (it no longer finds `minAppVersion`); its writes land as plain
  foreign files that the new app ignores and Gegevenscontrole lists. Option: keep a plain
  `school.json` stub with only `minAppVersion` (ADR item 5's stub, dropped by the report).
  (2) No progress screen during the automatic migration at start. (3) The check with the
  0.27 exe on migrated data and the run on the user's offline copy.

- User 2026-11-29: no migration screen needed (a short delay at start is fine); continue with
  sub-tasks 6 and 7 and finish the step; build a release exe at the end. Open point (1) (an old
  app still open writes plain foreign files) left as is: the runbook says everyone closes
  Maatwerk, Gegevenscontrole lists such files.
- Sub-task 6 done: `Storage` remembers encrypted files that do not open (`tampered_files`,
  forgotten when read fine or written); every write to one is refused with `tampered` (read-only
  item, ADR item 7), except the restore (`Expect::Unreadable`, only while it still does not
  open) and a photo upload (photos are not in the snapshots). `find_intact_copy` also takes an
  unstamped copy in an encrypted folder (the encryption authenticates it); `restore_file` over a
  file that does not open: rev = snapshot rev + 1, a user file loses PIN and recovery codes
  (= admin PIN reset; the confirm says so). Gegevenscontrole kind `tampered` ("Gewijzigd buiten
  Maatwerk", only "Herstellen uit snapshot"). UI: command `tampered_files`, notice for every
  user 2 s after login / a background change / a refused read (`domain/tampered.ts`), a refused
  save reads "Niet opgeslagen: dit bestand is gewijzigd buiten Maatwerk ...". CLI `decrypt` /
  `encrypt` (`migrate::devtools`; key from env, `.env` or `--env`, `--test-key`; decrypt gives a
  plain v3 copy without key file and snapshots, conflict copies get their suffix back, files
  that do not open are listed; encrypt = copy + the app's v4 migration under that KEK). Docs:
  runbook section 10 (afgeschermd, not prevented, procedure, tools), README, architecture.
  cargo test 788, Vitest 1013, e2e beheer + shell 25.

- Gate prep: the approved layout report Q5 ("all four" key file copies, "Sleutel herstellen")
  was not built yet: `storage::key_copies` (`cache_key_file` after every open of an encrypted
  folder into `<app_local_data>/sleutels/<schoolId>.json`, `key_file_copy`, `restore_key_file`:
  only while `sleutels.json` is missing or does not open; candidates snapshots copy -> PC cache
  -> snapshot zips newest first; a candidate must open with the KEK and open a sample file of
  the folder, so another school's key never fits). Commands `key_file_copy`,
  `restore_key_file`; start screen error `key_file` advice + "Sleutel herstellen". ADR-0012
  "Settled in the implementation". cargo test 792; e2e quirks + beheer 33.

- Sub-task 7: gate local green (fmt, clippy, cargo test 793, lint, typecheck, Vitest 1014, e2e
  beheer/quirks/shell, licences, deny, SPDX). Review `docs/reviews/step-41b.md` (0 B, 3 M, 6 m,
  6 n) triaged there: M1 fixed (`4e30836`), M2 runbook guard, M3 fixed (`b2b2ca0`), m1 fixed
  (snapshot PIN kept), m6 rejected, m2-m4 + a flaky thumbnail test to the backlog. Version
  0.33.0 (`a9c55b9`, CI splash baselines dropped as for 0.32.0). Release exe built with `.env`.
  Not merged, not tagged, no GitHub release: waiting for the user.
- Open for the user: the manual check on a copy of real data (runbook section 10 steps 1-3),
  the check with the 0.27 exe on a migrated copy (should stop at "nieuwere versie"), CI on push,
  merge + tag `step-41b`, release 0.33.

- User 2026-11-29: the 0.33 exe tested, works; an older version refuses the folder. Open point
  (1) settled: everyone closes Maatwerk before the update. Pushed for CI (`0380244`).
- User 2026-11-29 asked for a one-off tool for the legacy (v1 title slug) exam and group ids
  before the real cutover: `maatwerk-cli rename-ids <data> (<out> | --dry-run)`
  (`migrate::legacy_ids`). Plain v3 only, writes a new folder: file names, `id`, `parent_id`,
  score keys (`scores`/`observations`/`overrides`/`po`, in place, order kept); conflict copies
  of renamed files follow (`<new>-PC.json`); stamp state kept (valid renewed, missing/wrong kept);
  then checks the copy: Gegevenscontrole kind counts equal, `vak_numbers` equal for every
  year/vak with new ids mapped back. School fixture: 40 exams + 200 groups, 8 year/vak pairs
  equal, no old id left, encrypts and validates (0 errors; the 5165 -> 5163 warnings come from
  the v4 step, the unrenamed original gives the same). Runbook section 10 step 2. cargo test 799.
- CI 46246442775 (`cf76585`): Linux, macOS only the dropped `splash` baselines (committed from
  the artifacts, 0.33.0 checked); Windows stopped at prettier on the runbook (code span across
  a line, reflowed). `9a22dd7` pushed; the Windows `splash` baseline comes from that run.

**Next action:** report to the user; after their OK: merge, tag `step-41b`, release 0.33.

## Step 41 (2026-11-27, on `step/41-data-robustness`): data robustness, `rapporten/`, edit locks

Plan: `PLAN-2.md` step 41 (now L, items 1-6). Edit locks: `docs/reference/edit-locks.md`, the
user's decisions in its section 5 (incl. `save_exam_family` and Gegevenscontrole checks).
Baseline: cargo test green.

- Sub-task 1 (X-06, decision 85) done: `maatwerk_core::rapporten` (`usage`, `cleanup`: only
  `*.pdf` directly in `rapporten/<schooljaar>/`, links not followed, emptied year folders
  removed; refused for a gast and a read-only folder), commands `rapporten_usage` /
  `rapporten_cleanup` (admin only; sizes in whole kB as u32), card "Afgedrukte rapporten" in
  Beheer › Instellingen (custom select "Ouder dan schooljaar", least preselected, confirm with
  count and size). `formatSize` moved to `domain/format.ts`. Tests: core 5 (+1 unix), Vitest
  3, e2e beheer 8/8. **Visual `admin-instellingen` (3 themes) changed (new card, empty state):
  user OK 2026-11-27: local updated, CI copies dropped (`4bac3d1`); commit them from the next
  CI run's artifacts.**

- Sub-task 2 done: `2ba0d6f` storage (4a m6 read retry, n4/4b n4 lock errors name the data
  file, n6 idle update queues dropped, n7 lossy folder reads = quirk D37, n10 `write_json`
  refuses `cas: false`, n12 long/non-ASCII path test; n9, n11 closed with reasons);
  `55cc0f7` watcher 5a m4 (recent mtime + unchanged stat + event = change); `412c059` store
  7c (external change during a read) and 3b n4 (colleague value clears "not saved"). 10 m6
  moved to sub-task 5 (edit locks).

- Sub-task 3 done (`b4db77c`): snapshot claim released on quit during the settle wait (10
  m3, `Outcome::Stopped`, `Core::stopping`); `CoreSlot::set_closing` and `Core::broken` (n1);
  error reporter waits for the startup's `app.js` (n2); `Sync.refresh` after "Herstellen uit
  snapshot" (7b); `list_snapshots` returns kinds from `snapshots::kinds` (26-28 m6;
  `domain/snapshot-settings.ts`, mock copy in `mock-snapshots.ts`).
- CI 45990525762: only the missing `admin-instellingen` baselines failed (macOS, Windows);
  Linux failed installing apt packages (infrastructure). macOS and Windows baselines taken from
  its artifacts; Linux from the next run.

- `76eff64`: CI `admin-instellingen` baselines for macOS and Windows (run 45990525762).
- Sub-task 4 done: `d94aacb` images (6b n10 import cap 25 MB in core, 6a m4 decode limits +
  thumbnail cache, 6a n7 message, 6b n9 per-field types, 18 m4 photo read cap 5 MB);
  `c2b2e9c` CLI/messages (18 n1 `plain`, 5b n6 `args_os` + `.partial`, 18 n4 `brief`, 18 n5
  prune reads only old files); `6706964` 7a (n8 students keys, n6 toggle copy, n4 conflict copy
  needs the original's id, n3 closed); `aef610a` 4a m4 (unreadable RTTI template: "Overschrijven"
  against the bytes' hash, `corrupt_json` `details.found`). 7a n5 moved to 45b. **9 n6 (SPDX
  headers in toml/yml, copyright line): ask the user.**

- CI 45992954516: macOS, Windows green; Linux only the missing baseline, committed from its
  artifact. All three `admin-instellingen` CI baselines now in.
- Sub-task 5 (edit locks, plan in `edit-locks.md` section 6), parts 1-5 done: `95e192d`
  `locks::has_data` ("N" counts) + commands `exam_has_data`, `students_with_data` (UI uses them;
  TS copy `domain/has-data.ts` for cached records); `0752ca0` guard hook in `Storage` (under the
  commit lock), students and groups, `locks::unlocked` for "Herstellen uit snapshot";
  `08ebaab` exams (delete, questions with data; 10 m6), PO scope after data (decision 8), family
  rule + `locks::save_exam_family`; `7383bb0` UI uses `save_exam_family` (verzamelkaart, test
  editor), refusals shown as "Niet opgeslagen: <reden>" (app.js handler). New error code
  `edit_locked`. Mock: family save done; mock guards for students/groups/exams still TODO.

- Part 6 done (`4cc0c84`): rubric keeps the jaarlaag/schoolsoort its PO's have (core +
  editor chips, `RubricUse` has `jaarlaag`, `schoolsoort`). Part 7 core done (observatie
  delete/scope guards, `locks.rs` `guard_obs*`); full cargo test green.

- 2026-11-27 session 2: `fe0e651` 9 n6 (user took the recommendation: SPDX in own TOML/YAML,
  `check-spdx.sh` covers them; no per-file copyright lines, the README line stays).
  `277245a` part 7 UI: observatie chips a linked test/rubric uses are locked
  (`domain/obs-locks.ts`, `Store.obsLinkScopes`), delete blocked on opdrachten; core fix: a `wi`
  test fits any wiskunde variant (`fits_vak`, was never locked). e2e obs-opd +2.
- Part 8 done: `940c718` PO form scope lock after scores (keeps the saved subcategory);
  `bfeff5e` question max/soort asks once, max below an entered score disabled
  (`domain/question-locks.ts`, `Store.highestEnteredScores`); `02ce863` group membership confirm
  (`domain/group-membership.ts`, Groep bewerken save; CSV import already asked). e2e +3.
- Part 9 done (`fb678f3`): Gegevenscontrole warnings for a PO whose rubric does not fit, an
  observatie on a test the editor would not offer it to, scores for a removed question (the
  offer rules, so normal use reports nothing; rules in `edit-locks.md` part 9). Core: no
  jaarlagen on an observatie = all. Golden v3: the inhaal's own wisb observatie now warns.
  `school` fixture 64 warnings (generator), `tiny` 0.
- `e5314bd` mock guards: `bridge/mock/mock-locks.ts` (students, groups, exams, observaties;
  not the single-write family rule). The full e2e run found the D34 CSV import (replaces a
  group with students and fields) refused since part 3: core and mock now let a write that
  empties the group change its fields (tell the user).
- **Gate (local) at `e5314bd`:** fmt, clippy, cargo test (732, 27 suites), deny, SPDX (now
  TOML/YAML too), lint, typecheck, Vitest 1007 + node 47, licences, e2e chromium 444/444 (after
  the D34 fix), visual 171/177: `modal-toets-edit` (max buttons below an entered score faded)
  and `modal-observatie-edit` (Havo, Vwo, Natuurkunde locked by the rubric) in 3 themes,
  intended, **baselines not updated: wait for the user's OK**.
- **Review** `docs/reviews/step-41.md`: 0 blockers, 3 majors, 7 minors, 11 nits. `1a2c33b`
  fixed M1 (locked top fields rebuilt from defaults: older exams without `weging_se` could not
  save any attempt), M2 (half-failed family save: Store re-reads the family), M3 (refused
  deletes shown as done), m3 (scored test keeps its vak), m4, m5 (non-ASCII panic), n1-n3, n6,
  part of m2; each major with an e2e test that fails without the fix. Open in backlog "From
  Step 41". Also fixed: the B24 validate message had runs of spaces (old heredoc edit).
- `1074cd5` version **0.32.0** (local splash updated, version digits only; CI copies dropped).
- Gate after the fixes: fmt, clippy, cargo test 735, lint, typecheck, Vitest 1007 + node 47,
  e2e chromium 446/447 (`po-grading` "footer follows the grading save" failed once under load,
  3/3 alone; not touched this step). Visual: the 6 `modal-toets-edit` / `modal-observatie-edit`
  diffs still wait for the user's OK. Release notes draft (Dutch) in the step report.

- 2026-11-28: user OK on the 6 visual diffs; local baselines updated (gitignored; visual
  177/177). Their CI copies need no change: in CI run 46029336839 they passed with the old
  baselines (macOS, Windows). `aec569d`: CI `splash` baselines macOS + Windows from that run
  (checked: 0.32.0). Linux WebKit e2e failed there (decision 11 test, 3/3 locally too): the test
  re-navigated while app.js was still importing (WebKit "Importing a module script failed");
  `6118158` waits for the subject cards first (test only). Pushed.

- CI 46129697015: Windows green; Linux only the missing `splash` baseline (committed from its
  artifact, checked 0.32.0); macOS cargo test: `import_file_names_a_file_name_it_cannot_read`
  could not create its non-UTF-8 file name (APFS, EILSEQ): skipped on macOS when the file
  system refuses the name, Linux keeps it. Pushed, CI rerun.

- CI 46135418711 on `7d257b3`: green on all jobs (Linux, macOS, Windows, licences).

**Next action:** merge on the user's OK
(tag `step-41`). Tell the user: the emptying group write rule (D34), the offer rules in
Gegevenscontrole, empty jaarlagen = all, the wiskunde vak fix.

Old next-action list (all done): part 8 (PO form locks jaarlaag/schoolsoort/subcategorie after scores; question
max/soort confirm, max below an entered score refused; group membership confirm), part 9
(Gegevenscontrole checks), mock guards for students/groups/exams/observaties; then sub-task 6
(gate, review, release 0.32). Ask the user about 9 n6 (SPDX in toml/yml) at the report.

## Step 40 (2026-11-26, on `step/40-ai-followups`): AI assistant follow-ups

Started while the step 39 CI runs (user). Baseline: cargo test green.

**User's answers (2026-11-26):**

- No vendor logos: letter buttons. Monograms **CC** (Claude Code), **GPT** (Codex/ChatGPT),
  **V** (Vibe), **G** (Gemini), **AG** (Antigravity), **CP** (Copilot); colours stay as board
  59; three letters get a smaller font.
- Manual check this step: **Claude Code and Mistral Vibe** only (the user logs in to Vibe).
  The other four keep the "bèta" tag (decision 89).
- 32 m4: images **wait until the save** of the text (not a footer note).
- 32 m8: **login check before the first run** of a conversation where the CLI has one.

**Progress:**

- 40.1 (m3, m4, m5, n2, n3, n8): `ai_apply` is text-only (checks the images, writes only the
  history, so the panel retries when the teacher typed meanwhile; `applyText` takes the base
  text). New `ai_commit_images`: the panel's `saveWithImages` stores pending images just before
  `opdracht.typ` is written and takes them out again when the write fails; Toepassen saves at
  once. Undo before the save only drops them. Image proposals carry `placeholder` (stem of a
  placeholder, any case/extension): not in Toepassen's default, unchecked and labelled in
  Voorstel bekijken. One proposal per clean stem (others "(dubbele naam)"). Workspace path no
  longer shown. History "applied" only when something was taken. Tests: core diff/apply, e2e
  (m3 test fails on the old panel).
- 40.2a `0183905` (m6, m7, n4): Windows job object via **process-wrap 11** (Apache-2.0 OR MIT,
  Windows-only dependency; licences, notices updated), killed after the run and 3 s after the
  CLI exited with a grandchild holding the pipes; Unix: SIGKILL to the group then. Test: the
  grandchild is gone (failed before). `ai::guard::Guard`: context compiles and Maatwerk's
  checks give up on Stop/deadline; turn ends Stopped/TimedOut, keeps nothing.
- 40.2b `2c8a137` (m8-m10, n1, n5-n7): login status before the first run that worked (in the
  turn, so every entry point); `ai_login_check` removed. Main window's own metadata in send.
  `--version` cached per path. Random picker tokens (AI tokens kept for Opnieuw proberen).
  `ai_send` refuses before the notice (backend only; MockAi does not mirror it).
- Step 39 CI (run on `57fa6d0`): green on every job (2026-11-26). Merge waits for the user.
- 40.3a `22f3b9f`: letter buttons and "bèta" (`provider::VERIFIED` = Claude Code; Vibe joins
  after its manual check). Visual `editor` baselines (3 themes, C -> CC) **not updated: wait
  for the user's OK**. Screens shown to the user.
- 40.4 started: `provider.rs` split (presets/args/settings/tests). Still to split: `panel.ts`,
  `src-tauri/src/ai.rs`, `workspace.rs`, `events.rs` (and `editor-ai.css`, `composer.ts`).
- `046b92e`: `editor` baselines (C -> CC) updated with the user's OK; CI copies dropped (the
  next CI run writes them: check and commit from its artifacts).
- `e12e564`: Vibe `effect` entries are transcript steps; real check (ai_real_cli) of Claude
  Code 2.1.328 and Mistral Vibe 3.0.4 (user's free account) passed: proposal, resumed second
  turn, clean checks. Vibe in `VERIFIED`. ADR-0009 "Real-CLI check (step 40)", manual tests
  M-AI-6/7/10.
- m11 (`ffdaa16`, `3d43ef0` events/workspace, app `ai/send.rs` + `ai/proposal.rs`, `e862c04`
  `editor/ai/applier.ts`): pure moves. `panel.ts` 816 lines, `editor-ai.css`, `composer.ts`
  left (backlog).
- `27b5623` m12: workspace privacy test, `workspace::syllabus_file` + test, MockAi
  `untilStopped` (Stop e2e without a race).
- v0.29.0 tag run: macOS failed only on the artifact upload (ENOTFOUND); the user reran it.
- **Gate (local) green** after `27b5623`: fmt, clippy, cargo test (690), deny, SPDX, lint,
  typecheck, Vitest 963, node 47, licences, e2e chromium 433/433, visual 177/177, WebKit AI
  20/20.
- **Review** `docs/reviews/step-40.md`: 0 blockers, 2 majors, 9 minors, 8 nits. M1 (a wrong
  "not logged in" locked the CLI out) and M2 (pending images could be stored without their
  text after "Hun versie laden") fixed, with m1-m6, m8, n2, n3, n8 (n7 already pinned). Open in
  backlog "From Step 40": m7, m9 rest, n1, n4, n5, n6.
- Version **0.31.0** (splash CI baselines dropped; local updated).
- **Gate after the fixes** green: fmt, clippy, cargo test (693), deny, SPDX, lint, typecheck,
  Vitest 963, node 47, licences, e2e chromium 434/434, visual 177/177. Pushed; CI pending.

- CI run 45804318054: only the dropped `editor`/`splash` baselines failed (Linux, Windows);
  their baselines committed from the artifacts (`CC`, version 0.31.0 checked). Run
  45807358650: Linux, Windows, licences green; macOS got no runner (GitHub busy), cancelled;
  the user reruns it in the morning (2026-11-27).

- 2026-11-26: `main` merged into `step/40-ai-followups` (no file changes). v0.29.0 tag run
  45784769264 green; its 10 files attached to the published release `v0.29.0` after checking
  checksums (exe SHA-256 `24551d83…88cc`, now in the notes instead of the TODO).

- 2026-11-26: **step 39 merged into `main`** (`df87d83`, merge commit, tree identical to
  `57fa6d0`, CI green there) and tagged `step-39` (user's OK). `v0.30.0` not tagged.

- 2026-11-27: run 45819157915 (after the `main` merge): Linux, Windows, licences green; macOS
  failed only on the missing `visual-ci-webkit-darwin` `editor`/`splash` baselines (2 e2e
  WebKit `Target crashed` flakes passed on retry). `58e1196`: both committed from its
  `visual-macos` artifact (checked: CC badge, versie 0.31.0). CI run 45973949416 green on all
  platforms. **Step 40 merged into `main`** (user's OK) and tagged `step-40`; `v0.31.0` not
  tagged.
- 2026-11-27: edit-lock analysis for step 41 in `docs/reference/edit-locks.md` (user's request),
  user's decisions in its section 5; added as step 41 item 5 in `PLAN-2.md`. Open: a core
  `save_exam_family` command (else family locks stay UI-only) and Gegevenscontrole checks for
  lock violations from another PC (edit-locks.md, answer pending).

Step 40 done (merged and tagged 2026-11-27).

## Step 39 (2026-11-25, on `step/39-v1-removal-typst`): user's small fixes first

Branched from `step/38-grade-numbers` before its merge (user's request); after step 38 merges,
merge `main` into this branch. The plan's step 39 work (v1 removal, Typst upgrade) not started.

- `22101a1`: the group/exam/PO overview tables' sticky head and foot flush with the dialog
  body's edges (rows showed in its 20/24 px padding); the other sticky parts were checked and
  already clean. The page behind an open dialog no longer scrolls (`html.dlg-open`).
- `40f9515`: Cijfergemiddelden example 6,666... (differs afronden/afkappen at 2 decimals). CI
  baselines of `admin-instellingen` dropped on 3 platforms: the first step 39 CI run writes
  them; look and commit from the artifacts.
- Checks: lint, typecheck, Vitest 958, node 128, e2e chromium 431/431, visual 177/177 (after the
  local `admin-instellingen` update), the new tests also on WebKit.

- Step 38 merged (`0459ac2`, tag `step-38`) after `e280675`: the macOS CI failed the numbers
  golden by one ulp in a raw average; folder listings came in directory order (APFS/ext4 are not
  sorted, NTFS is) and the float sum depends on order. `json_files` and `list_dir` now sort by
  name. `main` merged here.

- `9f6740e`: CI baselines of `admin-instellingen` (3 platforms) from run 45585125318, checked.

### 39a progress (v1 removal, session 1)

- `dc5f6b7` 39a.1: v1 -> v2 migration removed (core `migrate/plan.rs` -> `planner.rs`, the
  shared planner of the v3 step). A v1 folder is refused (`MigrationBlocked`, `V1_REFUSED`:
  "Zet de map eerst om met Maatwerk 0.29"); the startup screen shows that text for
  `needs_migration` with `found: '1'` instead of the migration offer. An empty folder still just
  gets a version. Fixture `tests/fixtures/migrate/v1` deleted; v2 is the migration input, the v3
  golden unchanged. CI: "Validate the school fixture" (generate + `to-current.mjs` +
  validate-data) replaces the v1 migrate step.
- `b9fab11` 39a.2: `TypstProject::opdracht_v1`, `v1_opdracht_id` and `Mount::file` removed
  (7a n1). Rust opdracht fixture in folder layout (export-opdrachten.mjs writes it from the
  current-format tiny). 5b n5 closed (junction test, Windows). **Kept:** `render_assignment_svg`
  (id-based since step 7; the step 34b preview and the AI preview use it), tell the user.
- 5b n7 closes with the v1 migration: `_preview_*.typ` only existed in v1 folders, which the
  0.29 migration cleans; nothing writes them.

- `f476689` 39a.3: reference harness (`tests/reference-harness`), reference shims
  (`tools/reference-shims`, storage spec tests), `golden:regen/check/typst` and acorn removed.
  Kept in `tests/support/`: golden codec, environment, scenario builder. Goldens stay
  (decision 9); `tests/golden/*.test.mjs` check structure only. Node tests 128 -> 48.
- 39a.4 (docs): `parity.md`, `cutover-runbook.md` marked history; `testing.md`,
  `manual-test.md` (new M-MIG-6: a v1 folder is refused) updated; backlog 2 m3/m4/m6/m7, 2a n4,
  5b n5/n7, 7a m6/n1, M-START-3 struck. `npm run data:dev` now also runs `to-current.mjs` (the
  app refuses v1).

**Choices made without the user (tell at the end of step 39):**

- 8b "Jumps after an error" (a "consider" item): not done. Mapping clicks through the last good
  source needs that source kept and its offsets mapped onto the edited text; jumps work again
  after the next good compile, as designed in 8a n7.
- 8b n1 needed `maatwerk-lib 3` (a state in `opgave()`): unmodified copies update silently on
  open, as for lib 2; a vraag after an opgave now has opgave 0 in the answer key too.
- `render_assignment_svg` stays (id-based, used by the step 34b preview and the AI preview);
  the plan listed it under v1 removal.
- (Withdrawn: `to-current.mjs` was kept at first; the user then OK'd the one-time golden
  conversion, see `7512337` below.)
- A v1 folder gets the startup error screen with "Zet de map eerst om met Maatwerk 0.29" (no
  migration offer); the CLI `migrate` refuses with the same text.

- 39a gate (local) green at `30cc471`: fmt, clippy, cargo test (662), deny, SPDX, licences, lint,
  typecheck, Vitest 959, node 48, e2e chromium 431/431. CI: Windows green; Linux failed on its
  own copy of the v1 migrate step, fixed in `97e30bb` (CI rerun pending).

### 39b progress (Typst upgrade, started in session 1)

- `55d0da2`: 5b n4 done (user: also ignore trailing whitespace / final newline).
- `7512337` (user's OK, 2026-11-25): logic goldens' `data` cases and score-writes files converted
  once to the current format; `generate.mjs` writes the current format directly (byte-identical
  to the old generate + toCurrent; manifest tiny 70, school 5130 files); `scenario.mjs` too;
  `to-current.mjs` and its test deleted (CI, `data:dev`, mock plugin, numbers tools). Grade
  reference tests, Vitest 959, node 47, cargo core/grades green. 7a m6 is moot.
- `c719844` 5a m3: a failed rapport names the teacher text that breaks it (hint "de fout zit in
  het leeradvies bij T1 voor <naam>", toets and PO rapport). `4978181` 5a n8: Typst's fonts
  before system fonts. `e8d18d2` 6a: editor warnings outside the open file in the status pill
  (the modals had them since F-04).
- `fe62a6b` 5b n2: batch PDFs merged in job order as jobs finish (`PdfMerger`, same bytes).
  `9271647` 8a n2/n6: the editor preview changes only after its pages rendered; stale check
  between pages. `1867c7d` 8b m5: given-up help queries are skipped. `a16bad5` + `790526c` 8b
  n1: string punten, "(zonder tekst)", **`maatwerk-lib 3`** (a vraag after an opgave is outside
  it; release row 3, lib 2 fixture; Typst goldens unchanged). `838282d`/`1dd3b86` 8b n8: line
  diff trims shared lines, capped table.
- `2a39c3f`: **Typst 0.15.1** (X-01). Port: `typst-layout` direct dependency (`PagedDocument`),
  typst-kit features `scan-fonts`/`embedded-fonts` with our `FontStore` on top of typst-kit's,
  `FileId` from `RootedPath` (`world::project_id`, `package_of`), `today(Duration)`,
  `DiagSpan`/spanned hints with `WorldExt::range`, `pages()`/`introspector()`, `SvgOptions`,
  `PagedPosition` click jumps, `RenderOptions` + tiny-skia 0.12 in tests. Typst refuses `..`
  above the root itself ("would escape the project root"); trace frames say "while calling `x`";
  the "project sandbox" hint is filtered. **All Typst goldens regenerated** after the user's
  visual check (2026-11-25): visible only the later page break in `opdracht-lib-features` p3;
  17 m2 closed. Tests 664 green, golden structure checks green.
- **quick-xml:** the two `deny.toml` ignores cannot go: citationberg 0.7.0 (newest, via hayagriva
  0.10.1 from typst-library 0.15.1) still needs quick-xml ^0.38. Conflicts with decision 84:
  told the user; re-check in 45a.
- Package `compiler` minimums (cetz 0.13, zero 0.12) fine; emoji goldens pass (COLRv1 ok).

- `ff50783` 8b n6 (`abandoned` in editor updates, pill text), `f2a0a74` 8a m2 (batch evicts
  every 8 jobs), `fa44298` 8a n5, `486f1af` 8a m6 tests, 9 m3 struck (done in step 32).
  `typst-ide` checked: already 0.15.1, same API; `typst-html` comes with `typst` itself.
  `b039aa4`: fixture manifest for lib 3.
- **39b gate (local) green at `b039aa4`:** fmt, clippy, cargo test (core 396), deny, SPDX,
  licences, lint, typecheck, Vitest 961, node 47, e2e chromium 431/431, visual 177/177. Pushed;
  CI pending.

- **Review** `docs/reviews/step-39.md`: 0 blockers, 1 major, 4 minors, 7 nits. M1 (lib 3
  changed printed letters/answer keys through the silent update) fixed in `a3b453b`: lib 3
  prints as lib 2, `in_opgave` feeds only the editor check (test: identical SVG). Minors m1-m4
  and n4-n6 fixed (`16d7bdc`); n1-n3 and "Jumps after an error" in backlog "From Step 39".
- `53bd1ce`: version 0.30.0 (splash baselines: version digits only; CI copies dropped). Gate
  after the fixes: core 397, Vitest 961, node 47, e2e 431/431, visual 177/177, deny, audit clean.

- CI run 45611932264 on `53bd1ce`: only the dropped `splash` baselines failed (Linux, Windows;
  macOS cancelled, the user reruns it 2026-11-26 morning). Linux and Windows splash baselines
  committed from its artifacts (checked: version text 0.30.0, layout unchanged).

- 2026-11-26: macOS job of run 45611932264 rerun; again only `splash` failed (430 e2e, 58 visual
  passed). macOS splash baseline committed from its artifact (checked: version text 0.30.0,
  layout unchanged). Draft GitHub release `v0.29.0` (Dutch notes, 0.16.0..0.29.0, last version
  with v1 migration) on `0459ac2`, no assets yet: the tag `v0.29.0` (CI build) waits for the
  user's OK.

**Next action:** CI green on all jobs with the three splash baselines. Then on the user's OK: merge into `main` (merge commit), tag `step-39`, version tag
`v0.30.0` only when the user says so, GitHub release with Dutch notes (draft in the step 39
report; name T34, backslash paths).

## Step 38 (2026-11-24, on `step/38-grade-numbers`, session 1 of 2): 38.1-38.6 done

**Fresh context, start here.** The user asked for 38.1-38.6 in session 1; session 2 does **38.7
(measure) and 38.8 (gate, review, release 0.29)** of `PLAN-2.md` step 38. Version is still
0.28.0 (raise to 0.29.0 at the release).

What step 38 built (details in the commits and `docs/phase-2/step-38-numbers.md`):

- **Crate** (`97a546d`, `1d85745`): `AverageFormat` / `shown_average` / `is_fail_shown`,
  `mean_of_averages` / `stats_of_averages(…, fmt)`; user answers A, B, D as `pct`,
  `shown_difference`, `score_points`. `tests/shown_averages.rs`: all six formats, 0 differences.
  WASM: `shownAverage`, `isFailShown`, `pct`, `shownDifference`, `scorePoints`, optional format;
  arguments parsed once (`24e10ad`).
- **Core** `maatwerk_core::numbers` (`load`, `compute`, `format`, `vak_numbers`): per year and
  vak the list screens' numbers under the school's format (`instellingen.json` `gemiddelden`);
  SE for upper-school students, members of upper-school groups and every student of a year
  with a PTA test. Guard: only the admin changes `gemiddelden` (`rights::check_json_write`).
  CLI `maatwerk-cli numbers`. Tauri command `vak_numbers` (spawn_blocking, Gast no-write list).
- **UI**: `services/vak-numbers.ts` (cache per data generation); Leerlingen, Groepen, Toetsen
  cards, Groepsoverzicht, Profiel and `examStats` use it; shown r/SE with the format's
  decimals, fail colour from the core, hover texts of decision 93. MockApi mirror
  `bridge/mock/mock-numbers.ts`. Inventory rows #8-#20 through the crate (point totals, `pct`,
  `scorePoints`, PO maxima, PO Categorieën rule B). Old JS card path removed. Beheer ›
  Instellingen › Cijfergemiddelden (`9db0101`, board 64 approved by the user).
- **38.6** (`24e10ad`, `bae4004`): WASM parse once, history map, `yieldSlice`, topbar fit in the
  next frame, 7c m4/n2 (n5 already fixed), 29 m4/m5, 19 m6 closed; backlog updated.
- **Parity:** `node tools/numbers-parity.mjs <tiny|school> [r se]` (PowerShell) compares Rust
  with the MockApi mirror; before the switch also with the old screen path: 0 differences on
  tiny and school at a1/a1, k0/a2, a0/k2, k1/k0.

Checks at `bae4004`: cargo test/clippy green (grades, wasm, core, cli, app), Vitest 950, node
128 + goldens unchanged, e2e chromium 426/426, visual 171/177.

**Session 2 (2026-11-24):**

- User approved the two visual diffs: local baselines of `modal-po-overzicht-categorieen` and
  `admin-instellingen` updated, CI copies dropped (`143e0de`). User's manual test of step 32
  tracked (`4c0bd3e`).
- 38.7 done: `docs/perf.md` "Grade numbers in Rust" (0.28.0 exe vs this branch, 4x twice, 1x
  once): Groepen stats 2,9 s -> 5 ms (cache hit, the cost moved to `leerlingen:grades`, 3,2 ->
  0,9 s), Toetsen stats 1,2 -> 0,2-0,4 s, long tasks 5,5 -> 2,7 s at 4x. **User: disk cache
  stays After 1.0.** M-PERF-1 on the real copy: the user runs it.
- 38.8: before/after tables in `docs/phase-2/step-38-numbers.md` (parity 0 differences: tiny,
  school, k0/a2, a0/k2, k1/k0). Review `docs/reviews/step-38.md`: 0 blockers, 2 majors (fixed
  `e037d67`, `b92f58b`: committed numbers golden for Rust and the mirror), 5 minors (m1 and m2
  in part fixed `ed56e9e`, `5f114b7`; rest backlog "From Step 38"), 7 nits (n6 fixed). Version
  0.29.0 (`74e8128`, splash baseline: version digit only).
- Gate at `74e8128` + typecheck fix: fmt, clippy, cargo test (27 suites), deny, SPDX, npm
  licences, lint, typecheck, Vitest 957, node 128, e2e chromium 426/426, visual 177/177. WebKit
  locally 422/426: three drag-and-drop tests fail on Windows WebKit on `main` too, one timing
  flake (backlog "From Step 38").

**Next action:** CI on the pushed branch writes the dropped CI baselines (`admin-instellingen`,
`modal-po-overzicht-categorieen`, `modal-profiel-cijferverloop`, `splash`, 3 platforms): look
at them and commit them from the artifacts (review 38 m3), CI green, then merge on the user's
OK (tag `step-38`). The user runs M-PERF-1 on the real copy.

Open choices to tell the user at the end of the step:

- No `minAppVersion` raise for `gemiddelden` (as the AI switch): an older app shows afronden 1.
- The trend arrow keeps decision 12 at afronden 1, whatever the r format.
- Card bar order: volgnummer, then id by byte order (was `localeCompare`; ids are generated).
- `maatwerk-cli stats` keeps its own record-based selection (no student list needed); every
  number in it is a crate function, so it does not break the rule. Not moved onto `numbers`.
- Question editor footer RTTI % is now of the RTTI points (crate `rapportTotals.share`); differs
  only while a normal question has no RTTI category. PO maxima are the rubric rules' whole maxima.

## Step 37 (2026-11-22, on `step/37-po-completion`, from `step/35-rights` at `9168c0e`)

Started while steps 35-36 wait for the user's manual check (not merged yet). The user's design
answer replaces the "design check" of 37.1: the PO verzameloverzicht is the exam one in almost
every way, the best attempt per student with the circled I/H in Resultaten (both views), every
tab on (shared rubric and observaties).

Done:

1. `bdae808` the exam verzameloverzicht keeps the Observaties tab (user, separate commit).
2. `0475956` PO verzameloverzicht (F-32): `buildPoModel({ summary })`, the Verzamelkaart's click
   and ⋮ "Overzicht openen"; a resit's projectgroepen are named "<naam> · Herkansing (poging 2)".

3. `ff9a3fd` the grade tooltip stays on screen (`placeTip`: under, above, beside; two columns
   when taller than the window).
4. `d60cd41` PO score modal: white sticky cover at the top (full width), head 144 px, long
   category names end in "…"; exam score modal: a section keeps its grid's width (`build.ts`),
   so the white bar covers the grid when it scrolls sideways.

5. User approved the taller head: local `modal-po-scores` baselines updated, CI baselines dropped
   (`f88b421`).
6. `344dd30` (user, 2026-11-22) slider labels at the thumb positions (`tickLeft`); visual
   `modal-po-grade` (three looks) differs only in the label positions: not updated, show the user.

7. 37.2 PO rapport: `236e1b2` m7 (tall blocks break), `0f98efd` n3 (dash in an unscored dot;
   golden blessed, p5), `27d2f08` m3, m4, m6, m8, n1, n5, `d74fdb6` m5 (user chose rule B: an
   empty normal or bonus category is 0 in the averages; golden blessed, p1 and p5 Originaliteit
   2 -> 1,5).

Steps 35-36: CI run 45015305309 green on all four jobs (`ebfdaa1`, all baselines); waiting for
the user's manual check before the merge.

8. 37.3 PO grading: `340fc97` quit guard (bridge `onCloseRequested`, capability
   `core:window:allow-destroy`, busy overlay "Gegevens opslaan, dan afsluiten…" (user)),
   `oneAtATime` (n1), live table footer (n3), m1/m9 tests; `2c970d2` close handler never throws.
   **Check in the real exe (passed, user 2026-11-24):** closing the window right after a grading edit saves it, and the
   window still closes (the mock cannot show Tauri's close path).

9. 37.4 rubric guards: `cbe8a84` m2/m3 (core), `1c4ce5c` n9, `b5676d0` n7, `2bf0f12` n8,
   `59e6b68` m6, validate-data warnings 22 n5, 22, 23 n4; m1 closed (obsolete since step 35).

10. 37.5 `7045331` profile observaties: a PO's rubric and category observaties count (user OK on
    the before/after: fixtures unchanged, e2e seed +1 Netjes gewerkt, +1 Bronnen ontbreken).

User 2026-11-22: `modal-po-grade` diff and the PO rapport golden approved; steps 35-36 merged
into `main` (`82e7c92`, tags `step-35`, `step-36`, pushed), `main` merged into this branch.

Gate (2026-11-22): cargo fmt, clippy, test, deny, SPDX, npm licences, lint (only the user's
untracked file), typecheck, golden check, 931 Vitest + 127 node tests, Chromium e2e 425/425 (one
unnamed failure in the first run before the fixes, green on rerun), visual 177/177 after the
user-approved updates. `bindings.ts` was stale since 37.4 (`0247f18`).

Version 0.28.0 (`422afba`): local baselines of `splash` and `modal-po-grade` updated, their CI
baselines dropped on all three platforms.

Review `docs/reviews/step-37.md`: 0 blockers, 1 major (M1 a failed save on quitting closed
silently: fixed `ee3d955`, the app asks "Toch afsluiten?"), 5 minors (m1 in part, m3 fixed
`2884204`; m2, m4, m5 backlog "From Step 37"), 7 nits (n2 fixed; rest backlog).

CI run `45039040176` wrote the dropped baselines (`splash`, `modal-po-scores`, `modal-po-grade`,
3 platforms): committed `876c137`, pushed; that push's CI run is the check.

Step 38 re-planned with the user (2026-11-23): decisions 90-93, CLAUDE.md rule "grade numbers:
one source of truth, `maatwerk-grades`", spec "Shown averages" in
`docs/phase-2/step-19-grade-rules.md`; step 38 is now L (two sessions) and adds the
Cijfergemiddelden setting.

Test set for the shown averages made ahead of step 38 (user's request): `crates/maatwerk-grades/tests/data/shown_averages.json` from `tools/fixtures/shown-averages.mjs`; `tests/shown_averages.rs` pins `a1` (today's rule) on all 7221 cases and 200 groups, green.

CI run `45136605945` (`393521f`) green on all four jobs, with two flaky tests: webkit
`po-grading.spec.ts` "stored lines survive…" (it read the record before the fire-and-forget
close save landed; now polls) and a macOS WebKit "Target crashed" during login (runner, not code).

User 2026-11-24: real-exe check with the 0.28.0 exe passed (closing right after a grading edit
saves and closes; a failed save asks).

CI run `45363022595` (`c53d3d8`, cookie 0.18.3 for RUSTSEC-2026-0594) green on all four jobs, no
flaky tests. Merged into `main` (`c9677c0`), tag `step-37`, pushed (2026-11-24).

**Next action:** step 38 (Cijfergemiddelden), see `PLAN-2.md`.

## Steps 35 and 36 in one go (2026-11-21, user's request)

The user approved step 34 and asked for steps 35 and 36 together, one gate at the end of 36.
Answer at the start of 36 (asked early): a Gast may **preview only**, never print into
`rapporten/`. Added to 35 by the user: the app starts on the vak tiles with the last vak
highlighted, not chosen.

Step 34 merge: version 0.25.0 (`87ad870`), the CI baselines of
`screen-observaties`, `screen-opdrachten` and `splash` dropped; CI run 44921940112 wrote them (the
only failures); committed as `b90d91b` and pushed; CI run 44923939530 checks it. **Then:** merge `step/34-obs-opd-cards` into `main` with a
merge commit, tag `step-34`, merge `main` into `step/35-rights`.

### Step 35 (on `step/35-rights`, version 0.26.0)

Done:

1. `964163c` core: `maatwerk-core::rights` (Role `docent` / `bestuur:<vak>` / `beheer`, Session,
   `check_json_write`), `Auth` keeps a Session (`verify_pin_as`, `set_first_pin_as`; the old
   calls log in with the default role), `write_json` / `delete_file` refuse with the new
   `forbidden` code; every login raises `minAppVersion` to 0.26.0; version 0.26.0. TS mirror
   `domain/rights.ts` (mock: same rule, but writes without a login pass).
2. `b3274ba` data: `secties.<vak>.secretaris`, `validate-data` checks, school schema, data format
   doc, ADR-0006 amendment "Roles and rights" (the rights table).
3. `420e9c3` UI: Gebruikers voorzitter + secretaris dropdowns; SECTIESECRETARIS login group, the
   role sent to the backend; `Store.isSectiebestuurActive`; start on the tiles (user); backend
   logout after queued score saves (3b); photo put back on a refused save (26-28 m2).
4. `b6e25ac` UI lock: score grid rows, lock in the group heading (tooltip), PO beoordelen
   read-only / own lines locked (`services/score-lock.ts`).
5. e2e `rights.spec.ts` (5 tests) + fix: `ownLines: []` = none.

Not done in 35: the manual check on a copy of real data (decision 8, user's), the lock look is
new (stop and ask before the visual baselines: show the user at the end of 36).

Choices made without a spec line (tell the user):

- Fixtures: the generator is unchanged (its groups feed many visual baselines); the e2e seeds a
  second teacher, the secretaris and B's group instead.
- Score changes an exam edit brings stay open to every teacher of the vak (dropping observaties
  the exam no longer lists, removing a deleted exam's or a left PO's entries, a projectgroep move
  that copies a staying member's grading).
- The admin may write every score file (no score screens, but restores and imports).
- The mock lets score writes without a login through (unit tests write without logging in).

### Step 36 (same branch, version stays 0.26.0 until the release decision)

Done:

1. `69115b5` core: `Role::Gast`, `Auth::login_gast` (no PIN, `secties.<vak>.gast`),
   `Storage::set_guest` / `refuse_guest` (every write refused with `GuestReadOnly`, code
   `read_only`, presence excepted), `print_copy` refused (preview only, user), `ai_send` refused,
   `copy_to_sectie` (Kopieer naar: target teacher's PIN, written as that teacher via a
   thread-local `as_teacher`, `vakken` = target, observaties dropped); a test classifies every
   Tauri command for the gast guard.
2. `ef1c84c` UI: Gastaccount checkbox (Gebruikers), GAST login group without PIN, "Alleen lezen
   (gast)" pill, `html[data-gast]` hides every `data-write` control, exam menu reads only,
   score grid / PO read-only, print opens the PDF, user menu without PIN/photo/AI, presence
   "Gast (<vak>)", Kopieer naar… dialog (⋮ menu and preview panel). Mock mirrors it. 15 n6.
3. `5c0925e` hide Toets bewerken / Projectgroepen / PO bewerken from a gast. `eb4b2b5` flaky
   `ai_fake_cli` test fixed (stderr may come first; it failed step 34's macOS CI once).

Gate (2026-11-21, 35 + 36): cargo fmt, clippy, test (all suites), deny, SPDX, npm licences,
typecheck, 893 Vitest + 127 node tests, Chromium e2e 411/411. Lint: only the user's untracked
`docs/reviews/manual-test-step-32.md`. Visual (local): 6 diffs = `splash` (0.26.0) and
`admin-gebruikers` (secretaris dropdown, Gastaccount) in three looks; baselines not updated. The
lock look is not in a visual view (the fixture locks nothing); screenshots for the user.

Choices made without a spec line (36):

- The editor is not opened read-only for a gast: "Openen in editor" is hidden (the preview panel
  shows the PDF). The plan said "the editor opens read-only".
- A gast may change the look and year on screen (not saved), and keeps its filters (local).
- Opdrachten genereren is off for a gast (it links opdrachten to the test, a write).
- Kopieer naar keeps the opdracht's name (no "(kopie)"): it lands in another sectie.

Review `docs/reviews/step-35-36.md`: 0 blockers, 3 majors (all fixed), 7 minors (m1-m3, m7
fixed; m4, m5, m6 backlog "From Steps 35-36"), 6 nits (n3, n5 fixed; rest backlog). Fixes
`a4230fc`. M1 was a mistake of this session: the user's untracked
`docs/reviews/manual-test-step-32.md` had been committed in `69115b5`; untracked again (file on
disk unchanged).

User 2026-11-22: lock look approved, both visual diffs approved, release as **0.27.0** (skip
0.26 so the version matches the plan; `minAppVersion` stays 0.26.0, the gast flag is additive).
Version 0.27.0, local baselines of `splash` and `admin-gebruikers` updated (visual 177/177), CI
baselines of both dropped on all three platforms; exe rebuilt for the user's manual check.

User 2026-11-22 (planning, no code): encrypted storage designed in chat and recorded as
`docs/adr/0012-encrypted-storage.md` (proposed) and a new step 41b in `PLAN-2.md` (release 0.33;
42-44 shift to 0.34-0.36). Its first sub-task is the storage layout report the user asked for
(which names and contents get encrypted, decided up front), then a STOP.

**Next action:** the user: manual check on a copy of real data with the 0.27.0 exe (decision 8).
Then: push (CI writes the dropped baselines), commit them, merge, tags `step-35`, `step-36`.
Step 34 is merged (`49ad3d4`, tag `step-34`, CI run 44923939530 green after a rerun of the
flaky macOS test) and `main` is merged into `step/35-rights`; that branch is not pushed yet.

## Steps 32, 33, 33b merged (2026-11-21)

CI run 44763575121 on `step/33b-perf` (`7a345f3`, with the CI baselines of the 19 changed views)
green on all four jobs; merged into `main` with merge commits and tagged `step-32`, `step-33`,
`step-33b` (the branch head `334cc77` adds only the plan to 1.0). Not done: the releases 0.23,
0.24 and 0.24.1 (the user's), and the local `splash` baselines (version text 0.24.1, user's
check).

## Step 34: Observaties and Opdrachten as cards (2026-11-21, on `step/34-obs-opd-cards`)

Branched from `step/33b-perf` (`334cc77`) while its CI run 44763575121 finished; `main` (with
32, 33, 33b) merged in afterwards.

Gate (2026-11-21): cargo fmt, clippy, test (25 suites), deny, SPDX, npm lint (only the user's
untracked `docs/reviews/manual-test-step-32.md`), typecheck, 879 Vitest + 127 node tests,
Chromium e2e 403/403. Visual (local): 9 diffs = `screen-observaties` and `screen-opdrachten` in
three looks (intended) and `splash` (version text 0.24.1, from 33b); baselines not updated. The
visual check found the Observatie footer overflowing at 1280 px (fixed, `8905357`).

Review `docs/reviews/step-34.md` (`aca9027`): 0 blockers, 1 major (M1 stale preview after an
editor session: fixed), 6 minors (m1, m3, m5 fixed, m4 in part; m2, m6 backlog "From Step 34"),
7 nits (backlog). Fixes `bcffd2d`.

User 2026-11-21: the Observatie card follows the Opdracht card: "<schoolsoort> · <vakken>" above
the footer (the observatie's `subjects`), the Toets/PO pills move into the footer before the
jaarlagen (the schoolsoort pill is gone). At 1280 px with Toets + PO and both counts, the
opdrachten count is cut with an ellipsis (its tooltip names them).

User approved step 34 (2026-11-21): version 0.25.0, local baselines of the two views and
`splash` updated (visual 177/177), CI baselines of `screen-observaties`, `screen-opdrachten` and
`splash` dropped on all three platforms; branch pushed for CI, which writes them.

**Next action (superseded):** the user: look at the 6 Observaties/Opdrachten visual diffs (and `splash`) and
the preview in the real app (render of a real opdracht, the animation); then update the local
baselines, drop the CI baselines of the two views on all three platforms (as step 33), version
0.25.0, push, merge with tag `step-34`. The branch is not pushed yet (its CI would fail on the two
views until their CI baselines are dropped).

34a done (`7c4fe50`): `components/card-menu.ts` (the ⋮ menu, taken out of
`screens/exam-menu.ts`, which now uses it); `screens/cards/item-card.ts` (jaarlagen boxes, the
count at the end of the filter row); `screens/observaties.ts` + `observaties/card.ts`,
`observaties/filter.ts` (R-05, replaces `observaties.js`); `screens/opdrachten.ts` +
`opdrachten/card.ts` (replaces `opdrachten.js`); `domain/vakken.ts` (`VAK_CHIPS`, pure);
`styles/item-cards.css`, token `--accent-tint`. e2e `item-cards.spec.ts`, `cardMenu` helper.

34b done (next commit): `opdrachten/preview.ts` (pin the grid's cards, move them to two columns
in the left half, panel sticky under the screen head, switch in place, close by the same card,
✕ or Escape; render on demand, cached per opdracht by `_meta.rev`, dropped when the editor opens
it; page placeholder; error in the panel; reduced motion) and `preview-layout.ts` (slots, tested
against board 58's numbers). `render_assignment_svg` without `previewContent` now compiles the
saved `opdracht.typ` (was: an empty buffer; no caller passed none); bindings regenerated. e2e:
3 preview tests, `openOpdrachtEditor` helper (the card title now opens the preview).

Choices made without a spec line (tell the user):

- "<n> toetsen" counts the tests of the active school year that link the observatie; a resit
  counts with its original (it carries the original's observaties), a PO only through its own
  `obs_ids` (rubric observaties are not counted). The delete rule is unchanged (any test in the
  cache, or a rubric).
- Opdrachten ⋮ keeps **Afdrukken** (the 0.23.1 print) between Kopiëren and Verwijderen; board 58
  predates it.
- The preview cache does not notice a colleague changing only `opdracht.typ` (no `_meta.rev`
  change) until the app restarts or the opdracht is opened in the editor here.

## Plan to 1.0 extended (2026-11-21, user's request)

`PLAN-2.md` now runs to step 45: the old step 35 is replaced by steps 35-45 (rights: own groups,
Sectiesecretaris, Gastaccount; PO completion; grade numbers in Rust; v1 removal and Typst; AI
follow-ups; data robustness and `rapporten/`; tests and CI; remaining backlog; TypeScript and
compat layer; signing-ready, reviews, 1.0). Decisions 78-89 in `PLAN-2.md` section 1, roadmap
items F-29..F-32 and X-09..X-11, and the backlog's step map at the top of `docs/backlog.md`. The
next action below is unchanged; step 34 comes next after the merges.

## Perf hotfix 0.24.1 (step 33b, 2026-11-20, user's call)

User report: the first visit of some tabs, Toetsen most of all, is slow. Measured and fixed;
numbers and causes in `docs/perf.md` "Perf hotfix 0.24.1".

Done: `c5785e6` perf harness works again (login/dialog selectors, `first` column); `8d0837c`
Toetsen paints first and fills in slices, empty records skip the grade rules,
`examResultsMany`/`bestAttemptMany` in `maatwerk-grades-wasm` (no rule changed); `24be8d7`
version 0.24.1; `1d3ac46` one clock for the "laatste / SE" card swap (`cards/swap-clock.ts`,
replaces the per-card `getAnimations` sync that cost seconds), Groepen fills in slices
(`utils/idle.ts` `yieldSlice`), mock app version 0.24.1. Backlog: "Grade cache" item with the
findings (user's request).

Result (school fixture, release exe): at 1x long tasks 13 s -> 0.3 s (longest 4,6 s -> 79 ms),
first Toetsen visit 367 -> 74 ms; at 4x 49 s -> 12 s (longest 7,4 s -> 0,7 s), Toetsen 1,9 s ->
266 ms.

Gate (2026-11-20): cargo fmt, clippy, test, deny, SPDX, npm licences; typecheck, 841 Vitest,
Chromium e2e 396/396. Lint: only the untracked `docs/reviews/manual-test-step-32.md` (user's
file, not touched). Visual (local): 3 diffs, `splash` in three looks, the version text 0.24.1 only;
baselines not updated (user's check first). CI: the splash baselines that CI run 44732760483
wrote show 0.24.0, so the next CI run on 0.24.1 differs again on `splash`.

Choice made without a spec line (tell the user): the swap now cross-fades by a CSS transition on a
shared clock instead of a keyframe animation per card; timing as before (4,5 s per value incl.
0,7 s fade, 9 s cycle).

Review `docs/reviews/step-33b.md` (`a214cfa`): 0 blockers, 0 majors, 5 minors, 5 nits; all fixed
(`cf23b60`, and `yieldSlice` through a MessageChannel instead of `scheduler.yield()`, which held
the app's own timers back: `docs/perf.md` "After the review fixes"). New pure module
`screens/toetsen/block-numbers.ts` (tested equal to the old one-by-one path). Rerun: cargo fmt,
clippy, test, SPDX; typecheck, lint, 851 Vitest, Chromium e2e 396/396; measured again (1x: no
task over ~90 ms; 4x: none over ~270 ms).

**Next action (done 2026-11-21: merged):** the user: check a years 4-6 student card's "laatste /
SE" swap in the real app and the local `splash` baselines (version text); release 0.24.1.

## Hotfix 0.23.1 (2026-11-19, on `step/32-ai`, user's call)

Print button on the Opdrachten tab (between Kopiëren and Verwijderen): one copy of the opdracht
without the student block, in the PDF viewer (`modals/opdracht-print.ts`). Decisions with the
user: `maatwerk-main 3` adds `mode: "plain"` (data-format change OK'd; unchanged v2 copies update
silently, also right before a plain print; a teacher-changed old copy gets a warning naming
"Herstel standaardversie"); a "Met antwoorden" checkbox in the dialog header (default off);
"Openen in PDF-viewer" opens the rendered output, no copy in `rapporten/`; version 0.23.1 on this
branch, no separate release branch (first bumped to 0.19.1; the user corrected it to the AI
release, step 32 = 0.23, so 0.23.1). Migration goldens: the four `main.typ` copies follow the
template. Open: the tracked CI baselines of `screen-opdrachten` (3 platforms) are stale (the new
button); drop or regenerate them with the user's OK, as for step 32's views. Manual check: print
one opdracht in the real app, with and without answers.

## AI panel remarks (2026-11-20, user's manual test, on `step/32-ai`)

Done: resizable panel (backlog item; 380 px minimum, `preferences.aiPanelWidth`, `5a8ce1d`),
long transcript titles cut off with a tooltip, chat follows its bottom so a follow-up's status
card shows at once (cause: the previous proposal's diff card fills in after an await and
pushed the card out of view), input grows to 7 lines (`5a8ce1d`); answers rendered as Markdown
(`markdown.ts`, own small parser, no dependency, `1b125c0`). e2e `ai-panel.spec.ts` +3.
Remark 6 done with the user's answers (status lines for older proposals, no applying of
replaced ones, applied card keeps files + read-only Bekijken, Ongedaan maken clears the
history's flag). e2e `ai-panel.spec.ts` 8 tests. Manual check in the real app: a follow-up's
status card (the mock loads proposals instantly, so the bug did not show there).

## Step 33: Toetsen as cards (2026-11-20, on `step/33-toetsen-cards`)

Baseline: cargo test had one failure, `bindings_are_up_to_date` (a doc comment of `ai_undo_images`
changed after the last regeneration); regenerated (`f1f7805`).

Done (`646100e`): sub-tasks 1-4 of the step. `screens/toetsen/cards.ts` (card, grid per jaarlaag,
periode labels and dividers, stacks and their trays), `card-model.ts` (line 1, RTTI line, mini
histogram with the step-1 bins of `maatwerk-grades`, top three observaties, average block; tested),
`stack-layout.ts` (positions, tray height, the outline path; tested against the mock's numbers),
`stack.ts` (phases 0/1/2 with the 200/220 ms steps, session memory, ResizeObserver relayout,
reduced motion), `toetsen.ts` (one pass over the score files per test for all its cards; delegated
clicks), ⋮ "Overzicht openen" (`ICONS.overview`). Old `screens/exam-cards.ts` removed.

Choices made without a spec line (tell the user):

- **One open stack per row:** opening a second stack in the same row closes the first (two trays
  under one row would cross each other's outline).
- Exams sort by jaarlaag, **periode**, volgnummer (was jaarlaag, volgnummer) so the periodes run
  in reading order; an exam without periode comes last as "Zonder periode".
- The attempts in a tray keep the app's attempt order (Origineel, then by `attempt`), not by date.
- An attempt card shows the original's title (its own label pill says Inhaal/Herkansing).
- Line 1 shows bonus points as "16 punten + 2 bonus"; the tooltip of line 1 keeps the old meta
  line (schoolsoort, periode, N-term, wegingen; a PO also its rubric and projectgroepen).
- The presence badges and the score warning ⚠ stay in the card header (not in the mock).
- A PO's Verzamelkaart is not clickable (no PO verzameloverzicht yet, backlog); its ⋮ item
  "Overzicht openen" is disabled with that reason.
- Without grades: "0 leerlingen", "—" and "nog geen cijfers".

Gate (2026-11-20): cargo fmt, clippy, test (all ok after the bindings fix), deny, SPDX, npm
licences; lint, typecheck, 826 Vitest, Chromium e2e 395/395. Visual: 42 diffs = 14 views × 3
looks, all intended: `screen-toetsen`, `screen-toetsen-po`, `exam-menu` (new item), the ten
Toetsen modals (the screen behind the backdrop), and `splash` (version text 0.23.1 of the
hotfix). Baselines not updated (user's check first). Screenshots of a stack: `TOETSEN_SHOTS=<dir>`
on `e2e/toetsen.spec.ts`.

Review `docs/reviews/step-33.md`: 0 blockers, 1 major (fixed: the Verzamelkaart shows its
attempts' warnings and colleagues), 5 minors (m1, m2, m5 fixed, m3 in part; rest in
`docs/backlog.md` "From Step 33"), 9 nits. Rerun: 826 Vitest, Chromium e2e 395/395.

User 2026-11-20: choices 1-4 above OK; baselines updated (local `visual` 177/177; the 42 CI
baselines of the 14 changed views removed on all three platforms, so the next CI run writes them:
commit what it writes after a look, `docs/testing.md`); version 0.24.0; exe rebuilt.

**Next action:** the user: merge step 32 and step 33, push, commit the CI-written baselines,
release 0.24.

## Current step (step 32)

**Step 32 (AI assistant, L+, 32a-32c):** decisions taken with the user 2026-11-18 (`PLAN-2.md`
decisions 48-61, ADR-0009 "Amendment (step 32)"); the step section is rewritten as a design round
plus CLI research, then 32a bridge, 32b editor UI, 32c settings/entry points/gate. No code yet.

**Design round done (user OK 2026-11-18):** design round 15, boards 59-63 (mocks `AIChat`,
`AIContext`, `AIDiff`, `AIInstellingen`, `AIStart`), `PLAN-2.md` decisions 62-75 with the answers to its three questions (school switch in `instellingen.json`, syllabus folder fixed next to the app, CLI details from the research), spec 4.8.1 and 4.9 (the school switch is on Beheer › Instellingen).

**CLI research done (2026-11-18):** ADR-0009 "CLI research": a table per CLI (non-interactive,
streaming, resume, permissions, web search, images, detection, not logged in, install, default
args) with sources. Installed here: Claude Code 2.1.327, Mistral Vibe 3.0.4 (Codex, Gemini,
Copilot not installed; nothing logged in, no prompt sent). Answer 3 settled: presets and install
commands from the ADR replace board 62's. Vibe and Copilot qualify (decision 49). Notable: Gemini
CLI was replaced by Antigravity CLI for free/Google One users (2026-06-18), Antigravity not in the
launch set (user's call); prompts go via `.maatwerk/request.md`, not argv (`.cmd` shims); macOS/
Linux detection must read the login shell PATH; Gemini needs a stable temp dir path per
conversation. _verify_ rows go into the 32c manual check.

**After the report (user 2026-11-18):** decision 76 adds Antigravity CLI (researched, ADR table;
check on Maatwerk's side because it has no per-run permission rules), decision 77 adds "Eigen
CLI" (teacher-defined command and arguments, plain-text output; board 62 gets its card in 32c).
ADR finding 2 now spells out the macOS/Linux PATH handling (login-shell PATH, default folders,
also passed to the child).

**Next action:** step 32 is done (gate, review, fixes); waiting for the user: visual check of the 12 diffs, M-AI manual checks, merge. Releases 0.20-0.23 wait for the user.

## Step 32c progress (settings, switches, entry points, gate)

Plan: (1) school switch: `ai.enabled` in `instellingen.json` (core reader, `ai_detect` and
`ai_send` honour it, validate-data, mock), "AI-assistent" card on Beheer › Instellingen;
(2) AI-instellingen dialog in the main window (show switch, CLI cards, Eigen CLI, time limit,
syllabus folder, install help), from the editor gear and the user menu ("Uitgeschakeld door je
school"); (3) first-use notice (decision 70) and the "?" install help panel in the editor;
(4) Opdracht toevoegen "met AI" (board 63); (5) "Laat AI dit oplossen" after a failed
Opdrachten genereren; (6) provider logos (brand rules); (7) real-CLI manual check (Claude Code,
Vibe are installed here); (8) gate, review, report.

Baseline 2026-11-19 on `7a223b9`: cargo test all ok (the doctest run raced an edit; rerun ok).

1. **Done (`8980ec6`):** school switch `ai.enabled` (`maatwerk_core::ai::school`, `ai_detect`
   reports `school`, `ai_send` refuses, mock, no rail), Beheer › Instellingen "AI-assistent"
   card, `components/switch.ts`, data-files-v3 section. No `minAppVersion` raise and no
   validate-data check (no older app has an AI; instellingen fields were never validated).
2. and 3. **Done (`552a1b2`):** `modals/ai-settings/` (model tested; dialog per board 62: show
   switch, CLI accordion cards with Opdracht/Argumenten/Vervolgbericht, Standaard herstellen,
   Eigen CLI cards, Installatiehulp, Opnieuw zoeken, time limit, syllabus folder read-only),
   `modals/ai-notice.ts` (decision 70, before the first conversation; Escape = no chat),
   `editor/ai/install.ts` + `styles/ai-install.css` (install help shared with the editor), the
   editor's "?" panel (board 62: Opnieuw zoeken, AI-assistent verbergen), the gear and the
   time-out card's button, user menu "AI-instellingen…" ("Uitgeschakeld door je school",
   aria-disabled). Protocol methods `openSettings`, `notice`, `hideAssistant`.
3. and 5. **Done (`3952ef2`):** editor start request (`AiStart` in `info`, `openEditor(o,
start)`, `Composer.prefill`, `AiPanel.begin`). Opdracht toevoegen "met AI"
   (`modals/opdracht-ai.ts`, board 63, sent at once). A failed Opdrachten genereren shows one
   card per opdracht (`opdrachten-genereren/failures.ts` parses T23's text against the jobs;
   student count only) with "Laat AI dit oplossen" (filled, error attached as `Foutmelding
genereren.txt`, not sent), "Openen in editor", "Melding kopiëren". Mock `batchFailures`.
   e2e `ai-settings.spec.ts` (9). 783 Vitest, Chromium e2e 385/385.

4. **Logos (user 2026-11-19): monograms stay.** OpenAI, Anthropic, Google need written
   permission, GitHub Brand Studio approval; noted in `THIRD_PARTY_LICENSES.md` (`703f716`).
5. **Real-CLI check (user OK to use the accounts, 2026-11-19):** `tests/ai_real_cli.rs`
   (opt-in), manual checks M-AI-1..12 (`559644d`). Claude Code 2.1.328: proposal + resume +
   check OK; fix `d82e08e` (request tells Claude Code to run the check with Bash; it tried a
   denied PowerShell call first on Windows). Vibe 3.0.4 is not logged in here: its
   not-logged-in text verified (ADR-0009 "Real-CLI check"); a logged-in Vibe run is M-AI-6.
6. **Gate (2026-11-19):** cargo fmt, clippy, test, deny, SPDX, npm licences green; notices
   regenerated (`4afc8b8`); 783 Vitest; Chromium e2e 385/385. Visual: 12 diffs in 4 views × 3
   looks, all intended: `editor` (the AI rail of 32b; the baseline predates it),
   `admin-instellingen` (AI-assistent card), `user-menu-teacher`, `user-menu-admin`
   ("AI-instellingen…"). Baselines not updated (user's check first).
7. **Review** `docs/reviews/step-32.md`: 0 blockers, 4 majors (all fixed), 12 minors (m1, m2
   fixed; m3-m12 in `docs/backlog.md` "From Step 32"), 8 nits. M1: Gemini, Vibe, Copilot no
   longer run the check (shell denied, Maatwerk checks; `maatwerk_core::ai::apply` etc.); M2:
   header values scrubbed from the "Laat AI dit oplossen" attachment; M3: closing the editor
   stops its run; M4: image apply/undo in core with tests, first backup kept. Vibe (user logged
   in 2026-11-19): real turns OK before and after M1 (17 s instead of 76 s for turn 2). Gate
   rerun green: fmt, clippy, cargo test, 784 Vitest, Chromium e2e 386/386.

**32c done; step 32 done except the user's part:** visual check of the 12 diffs (then
baselines, CI), manual checks M-AI-1..12, merge and tags, releases 0.20-0.23.

Chrome extension was not connected this session: the visual checks used Playwright
screenshots (`AI_SHOTS=<dir>` on `ai-settings.spec.ts` and `ai-panel.spec.ts`).

## Step 32b progress (editor UI)

Baseline 2026-11-18 on `fd327f1`: cargo test all ok.

Plan: (1) iframe <-> main window AI protocol, (2) pure UI helpers (chips, attachments, status,
diff summary), (3) rail + panel + conversation + starters (board 59), (4) composer: chips,
syllabus listbox, Andere opdrachten popover, attachments (board 60), (5) running: status line,
transcript, Stop, editor bar, pill, error cards, (6) diff card, Toepassen as one undo step,
Ongedaan maken, (7) Voorstel bekijken dialog with PDF preview (board 61).

1. **Done (`1b65eda`):** `editor/ai-protocol.ts` (`maatwerk-ai` requests with a method
   allowlist, events as `maatwerk-ai-event` per run id), `modals/editor-ai.ts` (main window adds
   teacher and opdracht, `info` = opdrachtgegevens + other opdrachten, `preview` via
   `renderAssignmentSvg`), `editor/ai/client.ts` (iframe client). New command
   `ai_pick_attachments` + `ai.pickAttachments()`.

2. **Done (`4968beb`):** `editor/ai/model.ts` (pure, tested): chips and what is remembered,
   syllabus preselection, attachment limits, transcript from events, status/summary/diff texts,
   starters, `applyHunks` (the dialog's preview).
3. **Done (`a80295a`, sub-tasks 3-7 in one commit):** `editor/ai/panel.ts` (rail, panel,
   conversation, run flow, apply/undo), `composer.ts` (chips, syllabus listbox, Andere
   opdrachten, attachments: paperclip/drop/paste), `cards.ts` (status card, transcript, summary
   row, end-state cards, diff card), `review.ts` (Voorstel bekijken), `dom.ts`,
   `styles/editor-ai.css`; wired in `editor-init.js` (`initAi`: buffers, minimal-diff apply as
   one undo step, copy bar, `setAiBusy` pill). `no-file-drop` lets `[data-file-drop]` take
   drops. e2e `ai-panel.spec.ts` (4 tests); editor/CSP/quirks e2e still pass (97).

**32b done.** Checks: lint, typecheck, 763 Vitest, cargo clippy/fmt, bindings test.
Known gaps (for 32c or later, tell the user):

- Gear (AI-instellingen) and the timed-out card's "AI-instellingen" button only appear once
  32c passes `openSettings`; the "?" button shows a short text, not board 63's install help.
- First-use notice (decision 70) and the school/teacher switches are 32c.
- Voorstel bekijken's preview renders `opdracht.typ` only: new images from the proposal are
  not in it until applied (the note says so), and new parts are not outlined (board 61).
- Skipped `main.typ`/`lib.typ` are listed struck through without "Toon voorstel" (the
  proposal does not carry their text).
- Ongedaan maken refuses after the teacher typed since Toepassen (points to Ctrl+Z).
- `editor-init.js` (~2.050 lines, JS) is not converted or split (R-05); the AI code is new TS
  modules next to it.
- Real-CLI manual check not done (32c).

## Step 32a progress (bridge, no UI)

Baseline 2026-11-18 on `64d5b54`: cargo test all ok.

1. **Done (`f9e4411`):** `maatwerk_core::ai`: `provider` (six presets per ADR-0009, custom
   CLIs, per-teacher `AiSettings` in local app data, `split_args`, placeholders `{prompt}`
   `{request}` `{workdir}` `{session}` `{check}` `{images}` `{run}` `{secs}`; two argument
   strings per CLI: first message and later messages), `detect` (PATH + login-shell PATH +
   installer folders, `--version`), `events` (per-format parsers into `AiEvent`, `Collected`
   with session, answer, error, auth failure), `run` (thread runner, time limit, Stop, tree
   kill via `taskkill /T` or process group). Fake CLI `src/bin/maatwerk-fake-ai.rs`, tests in
   `tests/ai_fake_cli.rs`.
2. **Done (`88ed2b7`):** bundled check: `maatwerk --ai-check <dir>` (app `main.rs`,
   `ai::check`), JSON report, exit 0/1/2/3, editor time limit; `assignment::with_time_limit`;
   `maatwerk-cli assignment check|render --timeout` (default 30 s, exit 3) closes Step 9 m3.
3. **Done (`601a94d`):** `ai::workspace`: `Layout` (`<local app data>/ai/<gebruiker>/`:
   `settings.json`, `opdrachten/<id>/<provider>.json` history, `context.json` chips,
   `work/<id>/<provider>/` workspace with a stable path, `<provider>.run/` per turn), `prepare`
   (buffers or saved files, grey same-size placeholder images unless the Afbeeldingen chip,
   context per chip, attachments with limits, `.maatwerk/check` + `check.cmd`, Vibe
   `.vibe/config.toml`, Gemini policy, `request.md` in English with the Dutch-answer rule),
   `Baseline` for the diff.
4. **Done (`6feea68`):** `ai::history` (conversation per provider per opdracht, transcript per
   run), `ai::diff` (proposal restricted to `opdracht.typ` + `images/`, `main.typ`/`lib.typ`
   skipped, hunks via `similar`, `rebase` onto the current buffer with conflicts, `apply` of
   selected hunks), `ai::turn` (`run_turn`: prepare, run with resume, Maatwerk-side check with
   up to 3 fix rounds for CLIs that cannot run it, outcomes Proposal/NoChanges/NotLoggedIn/
   CliError/TimedOut/Stopped/NotFound, nothing kept on stop/time-out/failure, history saved,
   `proposal.json` in the run folder). Tests `tests/ai_turn.rs`. New crates `similar`
   (Apache-2.0) and `uuid` in `THIRD_PARTY_LICENSES.md`; `npm run notices` still to run at the
   gate.
5. **Done (`78904ed`):** app `src-tauri/src/ai.rs` (17 `ai_*` commands: detect, settings, login
   check, send with events over a `Channel` and one run per opdracht, stop, conversations,
   new conversation, proposal with rebased statuses, apply with image backups and undo,
   proposal image, context chips without Afbeeldingen, syllabus list and folder (`syllabus/`
   next to the exe on Windows, local app data elsewhere), presets). JSON payloads typed in
   `ui/src/bridge/ai-api.ts` (`window.maatwerk.ai`), Tauri impl in `tauri-api.ts`, scripted
   `mock/mock-ai.ts` with a test. Checks: clippy, cargo test (25 suites), typecheck, lint, 733
   Vitest.

**32a done.** Left for 32c: the real-CLI manual check (ADR-0009 _verify_ rows), the entry
points, settings dialog and school switch.

## Previous step (30-31)

**Steps 30 and 31 in one go (user, 2026-11-17):** step 30 (Observaties and opdrachten, 0.21) on
`step/30-observaties`, then step 31 (Opdrachten-editor, 0.22) on `step/31-editor`; one gate and
one review at the end of step 31.

Baseline 2026-11-17 on `e89ad1d`: cargo test all ok, `npm test` ok.

## Step 30 progress

1. **Done (`eac10c3`):** T23: the batch goes on after a failure, skips the failed opdracht's
   other jobs (counted in the progress) and reports every failed opdracht once
   (`BatchError::Failed`, `BatchJob.opdracht`).
2. **Done (`0462e91`):** F-14: question cards in Opdrachten genereren (`opdrachtenVraag`);
   domain `vraagScoreMatches`, `opdrachtVraagCards`, `vraagCardReason`; R-05: the modal in TS
   (`modals/opdrachten-genereren/`). e2e `rapport.spec` +1.
3. **Done (`a122f3d`):** Observatie bewerken (spec 4.12, board 15) with the icon picker (F-15:
   224 emoji, `domain/obs-icons.ts`, Dutch search words) and Opdracht bewerken (emoji chips,
   "Inhoud bewerken in de editor"); `modals/observatie-edit.ts`, `modals/opdracht-edit.ts`,
   shared `modals/obs-opd-fields.ts`, `styles/obs-opd.css`. e2e `obs-opd.spec` (4). Visual:
   `modal-observatie-new`, `modal-opdracht-edit`, `modal-opdrachten-genereren` differ (× 3
   looks), expected; baselines wait for the user's check.
4. Step 30 complete except the gate (shared with step 31). Version not bumped: 0.20 (step 29)
   is not released yet either ("release when the user asks").

## Step 31 progress (Opdrachten-editor, 0.22; branch `step/31-editor` from step 30)

1. **Done (`56dfb56`):** spec 4.8, board 10: header (V-07: "Terug naar opdrachten", title,
   subtitle `domain/editor-header.ts`), status pill (F-05, `editor/status.ts`), toolbar on top of
   the editor pane with Wiskunde/Symbolen/Opmaak menus and block swatches, file tabs below it,
   divider (F-16, `editor/divider.ts`, saved as `preferences.editorSplit`), smooth preview
   sync (V-03), U10 (typed proxy `modals/editor.ts`, `editor/protocol.ts`; files not paths).
   e2e `editor-shell.spec` (5); mock `MockEditor.compileDelayMs`. Visual: `editor` (× 3
   looks) differs, expected.
2. **Gate (2026-11-17):** cargo fmt, clippy, test, deny, SPDX, npm licences green; 725 Vitest;
   Chromium e2e 369/369. Visual: `editor`, `modal-observatie-new`, `modal-opdracht-edit`,
   `modal-opdrachten-genereren` differ (× 3 looks), all intended; baselines not updated.
3. **Review** `docs/reviews/step-30-31.md`: 0 blockers, 1 major (M1, fixed), 8 minors (m1, m2
   fixed, m6 partly; the rest in the review's backlog list), 12 nits.

**Emoji font in the window (user 2026-11-17, branch `fix/ui-emoji-font` on `step/31-editor`):** the
window draws emoji with the embedded Noto Color Emoji, the one copy in the binary served by the
`maatwerk-out` scheme (`EMOJI_FONT_PATH`), registered by `utils/emoji-font.ts` for emoji code
points only and only where the webview draws COLRv1 (WebView2); macOS keeps Apple's emoji. The
mock build copies the font (`ui/vite/emoji-font.ts`). The picker stays at Emoji 12.0 (user: it
must work on macOS 12). Checks: clippy, cargo scheme tests, 726 Vitest, Chromium e2e 371/371.
Visual: 69 diffs in 23 views (the step 30/31 views plus every view with an emoji), all emoji
glyphs or the intended step 30/31 changes.

**Visual baselines and merge (user approved the diffs 2026-11-17):** local `visual` baselines
updated (177/177). CI baselines of 23 views dropped (`e296fcb` and before) and pushed on
`step/31-editor` (which now includes `fix/ui-emoji-font`). The first run found a WebKit bug: the
editor dropped every answer (U10 checked `event.source`); fixed by an origin check (`e296fcb`).
Run 44158096575: Windows and Linux wrote their 23 files (no real diffs), checked and committed
(`5cd76c1`). macOS: no hosted runner on 2026-11-17. 2026-11-18 rerun: macOS WebKit failed
`emoji-font.spec.ts` (no COLRv1 there, so no font registered, as designed; the test now follows
`CSS.supports`, `baf706b`) and skipped the visual step. Run 44265647594 wrote the 23 macOS
files (checked, committed). **Run 44273623560: green on all targets.**

**Merged (2026-11-18, user OK):** `step/30-observaties` and `step/31-editor` into `main` (merge
commits), tags `step-30`, `step-31`, pushed.

**Next action:** releases 0.20-0.22 when the user asks. Then step 32.

**Choices made without asking (step 31):** "Opmaak ▾" holds the formula formatting (Formaat,
Lettertypevarianten, Tekstoperator), "Wiskunde ▾" the structures (Breuk, Wortel, …), "Symbolen ▾"
the four symbol panels (a panel opens under the Symbolen button); the ⋯ text options stay; the
spinner appears only after 200 ms (no flicker); "Opgeslagen" and an empty message both show
"Opgeslagen · PDF bijgewerkt"; while a render error shows, typing keeps it (not "Niet
opgeslagen…") until the next good compile; the divider saves 0,5 s after the last key press;
Home/End jump to 25%/75%; the editor stays in the light look (it has no theme yet, as before).

**Not done in step 31 (for the report):** R-05 for `editor-init.js` (1950 lines, JS): the new
parts are TS modules (`editor/`), the rest stays for step 35 ("the remaining R-05 files"). The AI
rail is step 32. T19/T20 kept (ROADMAP 4.6).

**Not done in step 30 (for the report):** R-05 for `screens/observaties.js` and
`screens/opdrachten.js`: only their modals moved to TS; the lists become cards in step 34, which
converts them (PLAN-2 step 34). T19/T20 stay (ROADMAP 4.6: keep).

**Choices made without asking (for the report):** a vraag card's default is the first question,
below half its points rounded up (at least 1); the limit may be fractional (two decimals); the
reason icon is 🔢; a PO has no question cards (no questions); a score kept as typed that is not
a number never matches. T23: the failed opdracht's other jobs are skipped (they would fail the
same way); several failures are separated by a line under "N opdrachten bevatten een fout.".
F-15: icons only up to Emoji 12.0 and no ZWJ sequences (the window uses the system emoji font,
Windows 10 too); an observatie whose icon is not in the list shows it in a "Huidig" group;
category filters are pressed buttons, not tabs; Vakken keeps the eight vak codes (wiskunde
variants), so it gets its own row. Opdracht bewerken: "Inhoud bewerken in de editor" saves
first (a new opdracht needs its folder), a missing field keeps the modal open; observaties
hidden by the chosen fields are dropped on save (as before).

## Step 29 (done)

**Step 29 (Overviews and profile, 0.20):** 29a and 29b done (user OK on the visual check and the
numbers table, 2026-11-15); 29c (PO overview, profile) on `step/29-overviews`, then the step-29
gate, review and release 0.20.

Still open from steps 26-28 (merged, PR #17): the GitHub release 0.19.0 (`docs/release.md`
section 4) when the user asks.

Baseline 2026-11-14 on `455fc90`: cargo test all ok, 629 Vitest.

## Step 29 progress

1. **Done (`7f5cb2c`):** shared overview parts in `ui/src/overview/` (spec 3.10): histogram
   (core bins, counts, 5,5 line, Stapgrootte toggle), boxplot with dots, RTTI-verloop (labels
   14 px apart), RTTI card, observatie bars, grade tooltip, resit dot, section rows with mean and
   SD; `styles/overview.css`; style data `data-left`/`data-top`; `--foot` token. Tested.
2. **Done (`7606a13`):** RTTI names (`domain/rtti-names.ts`, decision 33): "Toepassen 1/2" in
   the RTTI uitleg placeholders replaced; names as tooltips on the RTTI buttons.
3. **Done (`b7ba18f`):** group overview (spec 4.5, board 45) in TS:
   `modals/group-overview/` (model, resultaten, charts, observaties, index); R-05
   `groep-leerlingen.js` removed. e2e `overviews.spec.ts` (4); `cards.spec` and `quirks.spec`
   U8 follow the new header gap and the dot title.
4. **Done (`40ffc6d`, tag `step-29a`):** numbers table `docs/phase-2/step-29-numbers.md`
   sections 1-3 (**STOP: the user's OK before the merge**). Gate run: 669 Vitest, Chromium e2e
   331/331.
5. **Done (`1a3ab76`):** exam overview (spec 4.6, board 46) in TS: `modals/exam-overview/`
   (data = the old loader typed, resultaten, charts, rtti-obs, index); R-05
   `toets-overzicht.js` removed (no Chart.js there any more). e2e `overviews.spec.ts` +4.
   Numbers: section 4 of the numbers doc (`eb243f9`). B-05 checked: the verzameloverzicht reads
   the observaties of the attempt that counts (`toetsen.spec` B-05 tests green).
6. Checks on `eb243f9`: 676 Vitest, Chromium e2e 334/335 (G53 in `score-grid.spec` failed once
   under load, 3/3 alone; not touched), lint, typecheck, SPDX green. Visual baselines not
   updated (the user's check first).
7. **User OK (2026-11-15):** visual check and numbers table of 29a/29b.
8. **Done (`de6bf8e`):** PO overview (spec 4.14, board 43): `modals/po-overview/` (model,
   resultaten, charts, index); "Overzicht openen" and the title on a PO card open it (each attempt
   its own; the PO verzamelkaart's button stays disabled: backlog). e2e `overviews.spec` +2.
9. **Done (`ca1dc5c`):** profile (spec 4.15, board 44) in TS: `modals/profile/` (data,
   cijferverloop, analyse, index); R-05 `profiel.js` removed. B15/B16 checked, kept
   (`quirks.md`). e2e `overviews.spec` +2; views `modal-po-overzicht-*` (6) added.
10. **Done (`d5b526d`):** Chart.js and its annotation plugin removed (no canvas chart left);
    licences and notices updated.
11. Numbers doc sections 5 (PO overview) and 6 (profile). Checks: 695 Vitest, lint, typecheck;
    Chromium e2e overviews/dialog/cards/po 100% green.

12. **Gate (2026-11-15):** cargo fmt, clippy, test, deny, SPDX green; 696 Vitest; Chromium e2e
    356/357 (topbar narrow test raced a resize: now polled, `f3486a4`, 32/32). Visual: 51 diffs,
    all expected (8 approved 29a/29b views, 6 new PO overview views, 2 profile views,
    `screen-toetsen-po` with the enabled button; × 3 looks). Review `docs/reviews/step-29.md`: 0
    blockers, 0 majors; m2, m3 fixed (`d65c7c0`), the rest in the backlog.

13. **User (2026-11-15):** numbers OK (sections 5-6); m1: count only students with a score.
    Visual feedback on 29a-c, done: RTTI per cijfergroep back (exam overview, layout of the
    observaties per cijfergroep, 2×2 cards); group Observaties drop the percentages when the table
    does not fit, then scroll sideways; a grade with observaties gets a triangle in the pill's
    corner instead of the dotted line; RTTI-verloop has room left and right; the profile's
    comparison text without the SD and with space before the difference; the PO table has no
    category columns (scores in the tooltips of Punten, Bonus / malus and Cijfer, also in the
    profile's PO bar tooltip); an overwritten grade in the exam overview is a blue pill with a
    thicker border, blue text and the triangle; the resit dot is centred on the pill.
    Second round (same day): the exam overview's and PO overview's tables are as wide as their
    contents (not the window), more room after the name, between Cijfer and the observaties and
    between the observaties and R; RTTI per cijfergroep as four cards on one line (two below
    900 px). The group Observaties' compact view keeps the PO's (the earlier shots used the
    seed without a PO). Third round: the observatie triangle sits inside the pill's square
    corner (flush, no overhang; 9px with the border after the fourth round); more column
    padding (10px) in both tables; fourth round: the name column at least 360px (as the group
    overview's); in a narrower pane `overview/fit-name.ts` gives it the room left beside the
    other columns (never below the names), so the table fills the pane (e2e test at 1280/800;
    the exam table at 900, Linux WebKit's fonts need it).

14. **User (2026-11-15): baselines and merge.** Local `visual` baselines updated (13 views × 3
    looks, all intended: overviews, profile, RTTI names F-26). CI baselines of those views
    dropped and rewritten by CI (runs 43738672588: Windows, macOS; 43740662685: Linux), 17
    files per platform (with the four new PO overview views), reviewed and committed. Merged
    into `main`, tagged `step-29`.

**Design rounds 12-14 (2026-11-17, branch `design/toetsen-cards`):** Toetsen as cards, decisions
41-45 in `PLAN-2.md`, spec 4.7 rewritten, mocks of boards 47-56 (final: 55, 56); new step 33
(Toetsen as cards) and step 34 (Observaties and Opdrachten as cards, design pending, boards
57-58); hardening and 1.0 move to step 35. ROADMAP F-27, F-28. Round 14 (same branch):
Observaties and Opdrachten as cards with the preview panel, decisions 46-47, spec 4.16 and 4.17,
mocks of boards 57-58; step 34 written out (34a, 34b).

**Next action (then):** release 0.20 when the user asks; `design/toetsen-cards` is merged through step 30; step 30 done (see above).

**Choices made without asking (for the report):** SE column when the group is upper school
(jaarlaag 4-6, as the cards) or any column test is PTA; the resit dot's tooltip says "<Inhaal |
Herkansing | own word> (poging N)" and the cell tooltip adds ", origineel X,X"; RTTI per test in
the group overview pools the attempts that count; the Observaties rows are the observaties linked
to a column (a PO: the rubric's too) or given in one; tests without a periode go under "GEEN
PERIODE"; the tooltip is fixed on the modal backdrop (it may leave the dialog box). 29b: the
exam overview's names open the profile (board 46 shows them as links); the per-group charts keep
one group per student (`studentGroup`) while the Resultaten sections are the exam's groups (as
before); the "Observaties, alle leerlingen" percentage is of the students with a score; the
RTTI-verloop has the originals of the jaarlaag only (no resits, no PO's); the chart "RTTI per
cijfergroep" is gone (not on board 46); a resit's overview highlights its original in the
verloop; group colours are accent shades (board 46) instead of the old 8-colour palette. 29c:
the PO overview's klas is the first matching class (as the PO score table), so a student in two
classes is in one section; category means are over the students with a score in
that category; observaties rows are the linked and the given ones; a cell's dotted underline only
when it has observaties; the profile's "Ten opzichte van het toetsgemiddelde" lists every graded
attempt of the year (as the old chart), the bars only the attempts that count; the year rows add
an "Examendossier (SE)" row (the old chart's SE bar); the profile header shows "<id> · jaarlaag N ·
schoolsoort · vak"; Chart.js removed.

## Step 28 progress (Beheer screens, 0.19)

1. **Done (`c4d838d`):** Gebruikers (52 px avatars, amber pill, action order, sectievoorzitters
   card) and Gebruiker bewerken (`modals/gebruiker-edit.ts`: 12 swatches as a radio group, the
   crop of step 26, D28); School (logo panel, watermark text and buttons; D29); Gegevenscontrole
   (`issueCards`, clean card, "Map openen" via `openPath`); Instellingen (unit fields, Opslaan top
   right, `snapshotKinds`, "Map openen"); F-02 (`utils/csv-example.ts` in the three CSV imports).
   R-05: `gebruikers.js` -> TS. e2e `beheer.spec.ts` (5), two in `photo.spec.ts`; views
   `admin-gegevens` (fixed clock), `admin-instellingen`.
2. **Done:** version 0.19.0; D28 and D29 closed in `quirks.md`; manual checks M-CARD-1..2 and
   M-BEH-1..4.

**Not done (for the report):** X-06 (`rapporten/` retention) has no decision, so it is not in this
step. "Vergelijken" (a OneDrive conflict copy) and "Toets openen" (a broken reference) of board 12
have no feature behind them yet; those findings get "Map openen". R-05 for `screens/school.js`
(touched for the logo panel, the watermark and D29) is left as JS.

**Choices made without asking (for the report):** a user colour that is none of the 12 swatches
stays as an extra first swatch "Huidige kleur"; the new-user default colour is the first swatch
(blauw, was `#4a90d9`); the sectievoorzitter rows follow the login order (nat, bio, schk, wi);
the snapshot kinds are computed in the UI with the core's keep rule (display only); the check
time says "vandaag om HH:MM" (it is always today: the check runs when the screen opens).

## Step 27 progress (Leerlingen and Groepen cards, 0.18)

1. **Done (`b406765`):** `domain/cards.ts` (card numbers from the core's `yearAverage`,
   `seAverage`, `trend`, `statsOfAverages`; tested), `screens/cards/card-html.ts` (markup, trend
   arrow; tested), `screens/cards/student-grades.ts` (fills the grades after the cards, batched,
   swaps in sync via `startTime = 0`), `screens/leerlingen.ts` and `screens/groepen.ts` (R-05,
   from JS), `styles/cards.css`. V-02: separators in the group overview header (quirk U18
   closed). e2e `cards.spec.ts` (4). Before/after on the fixture:
   `docs/phase-2/step-27-card-numbers.md` (**STOP: the user's OK before the merge**).
2. **Done:** version 0.18.0.

**Choices made without asking (for the report):** a bar per test is its best attempt, in
volgnummer order, a diagnostic test as a grey bar; "Nog geen cijfers" when there is no counted
grade (also when only a diagnostic test has one); the onvoldoende line of an upper-school group
counts the year averages (board 1 variant B); a group without a docent says "Geen docent";
the admin also gets group cards with numbers (spec 4.9: only the students are a plain list); the
student card shows the number, not the gender any more; cards are 66 px high (fixed, so the grades
filling in later never move the list); the swap runs on all cards from time 0 (in sync).

## Step 26 progress (Login and splash, 0.17)

Baseline 2026-11-13 on `95ac545`: cargo test all ok, 567 Vitest, 127 node.

1. **Done (`aff852f`):** splash (F-06, spec 4.1): inline SVG in `index.html`, CSS in
   `styles/splash.css` (part of the stylesheet in `<head>`, CSP stays strict), status line,
   version via a Vite `transformIndexHtml`, `shell/splash.ts` removes it once the first screen is
   there; window `backgroundColor` in `tauri.conf.json`. Login (V-04, spec 4.2):
   `screens/login/login.ts` (stages start/vak/user, FLIP flight with the Web Animations API and its
   reverse, stagger, keyboard, reduced motion = fades), `screens/login/pin-panel.ts` (inline PIN,
   one or two fields, 168 px reserved), `domain/login.ts` (tiles, groups; tested). `pin.ts` keeps
   only the dialogs (recovery, codes, change, renew); the recovery button is `#pin-recover-ok`.
   R-05: `startup.js` removed. e2e `login.spec.ts` (6) and `chooseVak` helper; visual views
   `splash`, `login-start`, `login-pin`.
2. **Done (`c5acc2e`):** F-19: `components/photo-crop.ts` (board 12 field, shared with step 28),
   `domain/crop.ts` (tested), `modals/foto-wijzigen.ts`, `Store.saveOwnPhoto` (merge, no rev);
   "Foto wijzigen" in the user menu enabled; e2e `photo.spec.ts` (3); view `modal-foto-wijzigen`.
3. **Done:** version 0.17.0; manual checks M-LOG-1..4 in `docs/manual-test.md`.

**Choices made without asking (for the report):** the role line says "Beheerder" (board 5 says
"Administrator"; spec 4.9 and the user menu say Beheerder); a vak tile is disabled only when it
has no teachers while another vak has some (a fresh install keeps every tile, so the admin gets
in); the remembered vak opens already chosen without animation; clicking a chosen tile goes back
(spec), so the e2e helpers choose a vak only when it is not chosen; the splash fades out in
0.25 s; the photo is saved as a square JPEG of at most 512 px named `<user id>.jpg` (an old
`.png` stays as an unused file); `--brand` (light ink in the dark theme) is the accent on the
login screen; splash and login use the light look before login as before (dev menu aside).

**Step 25 done and merged (2026-11-12):** user OK on the visual check (after the observatie
count fix `b958b00`); PR #16 merged into `main` (`d066a6d`), PR CI `43225418533` green on all
three OSes. CI baselines of `modal-scores`: macOS and Linux from run `43217796315`, Windows from
`43220392381`. Local visual baselines updated. Tags `step-25` (`0e76028`), `v0.16.0` (merge
commit, as `docs/release.md`), pushed.

**Release 0.16.0:** GitHub release "Maatwerk 0.16.0" (tag `v0.16.0`) with Dutch notes covering
everything since 0.3.2 (user). Published 2026-11-13.

**Release files (2026-11-12):** tag CI run `43233388996`: Windows and Linux green, macOS got no
runner (rerun started; the user: leave it for now). Attached to the draft after checking
checksums: `maatwerk.exe` (SHA-256 `7fc476df…2159`, in the notes), `maatwerk.exe.sha256`,
`LICENSE`, `THIRD_PARTY_NOTICES.txt`, the AppImage, the `.deb` and `SHA256SUMS-linux.txt`
(renamed: macOS has its own `SHA256SUMS.txt`).

**macOS files (2026-11-13):** the tag run's macOS job stayed cancelled; per the user, taken from
the green `main` run `43240489678` (`fe88ea0`, differs from the tag only in STATE/PLAN-2).
Checksums verified, attached: `Maatwerk-macos-universal.dmg` (SHA-256 `71b551a6…4c40`), the
`.zip` (`728458ff…7761`) and `SHA256SUMS-macos.txt`. The draft is complete (10 files).

**Published (2026-11-13):** 0.16.0 is public and marked Latest (user).

Manual checks M-POR-1..4 (0.15) are still the user's.

## Step 25 progress (Score entry, 0.16)

Baseline 2026-11-12 on `2bdac21`: cargo test all ok, 127 node; Vitest 558 and Chromium e2e 296
after sub-task 3.

**User decisions (2026-11-12):** GEMIDDELDE row as board 13: per question the rapport's class
average, per observatie the ticked count, per RTTI the mean percentage (decision 29 in
`step-19-grade-rules.md`, with the fixture example); merge PR #15 when green (done).

1. **Done (`a4d68cf`):** F-03 Ctrl+X: copy, then empty as Delete (one undo step); Chromium and
   WebKit fire `cut` on the grid's focus. e2e `F-03 Ctrl+X ...`.
2. **Done (`64ebdfd`):** decision 29 in `domain/scoregrid.ts` `recomputeSummaryRow`; tests
   "score grid decision 29"; golden cases overlay only the new cells.
3. **Done (`938ab9b`):** R-05: `screens/scores.js` -> `screens/scores/` (session, roster, build,
   group-grid, cells, cell-menu, modal), behaviour unchanged.
4. **Done (`77c23d7`):** restyle after board 13: one header row (title + badge + name; ?,
   undo, redo, . → N, Toets bewerken, N-term), the ? popover (hover, focus, click), sticky group
   heading with "<n> leerlingen · <status>" (`groupStatus`), sticky column headings and # / Naam,
   tints, row bars, summary rows, footer legend + save status. `styles/scores.css` (modal) and
   `styles/score-grid.css` (grid); old score CSS removed from `style.css`. Grid stays light in
   the dark theme, as the PO table.
5. **Done:** version 0.16.0 (`7a18015`). Gate green on `7a18015`: fmt, clippy, cargo test, 560
   Vitest, 127 node, 298 Chromium e2e, licences, cargo deny, SPDX; WebKit score-grid/shell/dialog
   137/138 (one PO dialog flake, passed on rerun). Review `docs/reviews/step-25.md` (0/1/7/5);
   fixes `bb3a907` (M1, m1, m2, m4, m5, m7, parts of m3, m6, nits; rest in `docs/backlog.md`
   "From Step 25"). After the fixes: 567 Vitest, 299 Chromium e2e, WebKit score-grid 43/43;
   local visual: only `modal-scores` (3 looks) differs, 138 unchanged.

**Choices made without asking (for the report):** the grid stays light in the dark theme (as
the PO score table); row status is a bar before the number instead of coloured # / Naam cells
(an invalid row's name red); the SD row is grey (no colour scale) as on the board, with "±";
bonus/diag cells are tinted by score too, italic; the status line counts "nog niet compleet"
and "met een ongeldige score"; N-term stays the app's stepper; Naam is bold, not a link; cut
leaves observaties as Delete does.

## Step 24 progress (PO d: PO rapport, 0.15)

Baseline 2026-11-12 on `step/24-po-rapport` `62b608d`: cargo test all ok, 537 Vitest, 125 node
(`npm ci` was needed first).

1. **Done (24a, `3228af4`):** `rapport-po.typ` + `rapport-po-main.typ` (variant A, boards 19 and
   20). Shared helpers factored out of `rapport.typ` (`section_label`, `zebra_stroke`/`_fill`,
   `student_start`/`student_end`); toets goldens pixel-exact. Core `po_rapport_world`,
   `render_po_rapport_pdf`, `PoRapportData` (shared private `world()`). UI
   `domain/po-rapport.ts` (`buildPoRapportData`; numbers via wasm `calcResults`,
   `classQuestions`, `mean`). Fixture `ui/tests/domain/po-rapport.fixture.ts` (Valtoren of 3 over
   5A/5B with group −0,5 and own +0,3/−0,5 lines, a projectgroep of one, a placed ungraded and an
   unplaced student; rubric with bonus, diagnostic, overlapping levels, 5 levels, no titles, two
   category pages). Golden `tests/golden/typst/rapport-po` (Sem + Fleur, 6 pages, 50 ppi),
   **blessed as a draft: needs the user's visual check (STOP)**; `po-rapport.test.ts` keeps its
   data equal to the builder's (`MAATWERK_WRITE_PO_CASE=1` rewrites it). Rust
   `tests/typst_po_rapport.rs` (7 + ignored `preview` writing 110-ppi PNGs to
   `target/tmp/po-preview/`). `typst.test.mjs`/`regen-typst.mjs` accept Maatwerk-only goldens.
2. **Done (24b, `b72cdd6`):** command `render_po_rapport_pdf`, bridge `renderPoRapportPdf`
   (Tauri, mock; not in `PORTED_METHODS`), `services/rapport.ts` `compilePoRapport`; ⋮ Rapport
   genereren enabled on a PO attempt. R-05: `modals/rapport.js` -> `modals/rapport.ts` +
   `modals/rtti-uitleg.ts`. e2e `po-rapport.spec.ts` (2). Docs: manual checks M-POR-1..4,
   typst-contract note.
3. **Done:** version 0.15.0 (`afdaed1`; `bindings.ts` back to the generator's output after a
   stray Prettier run). Gate green: fmt, clippy, cargo test, lint, typecheck, 550 Vitest, 127
   node, 295 Chromium e2e, visual 141 unchanged, licences, cargo deny, SPDX. Review
   `docs/reviews/step-24.md` (0/0/8/5): m1 (category scores and maxima now from the core) and m2
   (no lines on an overwritten grade) fixed; the rest in `docs/backlog.md` "From Step 24".
4. **User (2026-11-12):** wording of the sentence (vs board 19) and >100% with bonus are OK.
   Changes asked: no Totaal row in the Scoretabel (data field `total` removed too), more space
   between categories (14pt -> 24pt; spacing inside a block unchanged). Then: 5pt instead of 2pt
   between a category title and its line (Fleur's rapport now 3 pages + 1 empty, 8 in all). Done, golden reblessed
   ("visual check OK by the user"); the user confirms the new pages before the push.
5. **Was STOP (user):** check the golden PNGs `tests/golden/typst/rapport-po/p1..p6.png` (50 ppi) or
   the 110-ppi preview (`cargo test -p maatwerk-core --test typst_po_rapport -- --ignored` writes
   `target/tmp/po-preview/`), and a real PDF from the exe. On OK: change the golden's
   `port.blessed` text (rebless), push, CI, merge, tags `step-24`, `v0.15.0`, manual M-POR-1..4.

**Choices made without asking (for the report):** "per student, per class, batch, as for a test"
read as the toets rapport does it: one PDF of all graded students of the PO (attempt), sorted by
class then achternaam; the data is built in the UI like the toets rapport's (numbers from
`maatwerk-grades` via wasm), not by a new Rust loader; a projectgroep of one has no projectgroep
line and "Je hebt …" wording; the sentence names group and/or personal bonus/malus as present;
dots coloured as on the toets rapport (`scoreDotColor`); category averages over the graded
students who have that category scored (as `class_questions`: empty left out); an invalid
category score counts 0; positive lines green, negative red; the B / D footnote lists only what
the rubric has; an overwritten grade without scores gets page 1 with the grade only.

**Step 23 (PO c: PO beoordelen, 0.14), started 2026-11-11.** Steps 20-22 and the top bar are
merged (user, 2026-11-11: macOS CI rerun green): PR #12 (`bf1821a`) and PR #13 (`3062568`, steps
21, 22 and `fix/topbar` in one merge); push CI on `main` green (run `42962807480`). Tags on the
remote: `step-20`/`v0.11.0` `bf1821a`, `step-21`/`v0.12.0` `472cbf2`, `step-22`/`v0.13.0`
`81e9c63`. Merged local branches deleted.

**User (2026-11-11):** visual diff of `modal-po-scores` and `modal-po-grade` OK (local images
are the baselines); local exe 0.14.0 built for the test on real data.

**User (2026-11-11):** before/after table OK ("works like I expect"); go on to CI and the merge.

Then: pushed for CI, CI baselines, merged, tagged (see above).

## Step 23 progress (PO c: PO beoordelen, 0.14)

Baseline 2026-11-11 on `main` `3062568`: cargo test all ok, 520 Vitest, 125 node.

**User decisions (2026-11-11, grade rules, `step-19-grade-rules.md` decision 28):** student grade
= R + group lines + own lines, held 1,0..10,0 once at the end; lines one decimal, −9,0..+9,0, not
0; a PO is gradeable as a test (one scored category; lines alone give no grade).

Plan: (1) core: decision 17/28 in `maatwerk-grades` (lines from `po[examId]` of the score
record), wasm, `validate-data` for `po`, guard `minAppVersion` 0.14.0 on the first score file with
a `po` entry, docs, version 0.14.0; (2) 23a UI: PO score table (`modals/po-scores.ts`), ⋮ Scores
enabled for a PO; (3) 23b UI: grading modal, autosave (10 s, on close; CAS per member file),
Vorige/Volgende; (4) 23b: regrouping copies the new group's data (decision 19), PO grades on
cards/overviews checked, opdrachten genereren with category observaties; (5) before/after table
of averages (STOP: user), gate, review, report.

1. **Done**, core: `maatwerk_grades` `PoGrading`/`PoLine` (`ScoreRecord.po`, tolerant),
   `calc_results_with(exam, scores, over, po)`, `exam_results` passes `rec.po[examId]`,
   `HistoryEntry.po`, `Results.rubricGrade` (PO only), `rubric::{line_valid, lines_sum,
with_lines}`; wasm `calcResults` takes an optional 4th arg, new `poLineValid`, `poLinesSum`,
   `poWithLines`. Core guard `PO_GRADING_MIN_APP_VERSION` 0.14.0 (score file with non-empty `po`;
   mock too). `validate-data` checks `po`. UI: types `PoGrading`/`PoLine`, `recordFor` carries
   `po`, history/best attempt/profile pass it. Docs `data-files-v3.md` "PO grading". Version
   0.14.0. Tests: 6 grade, 1 wasm, 2 core, 1 Vitest.
2. and 3. **Done** (one commit; they share `loadPoContext`): `domain/po-grading.ts` (group
   grading in a record: read, write keeping own lines, clear, status, `groupSource` with a
   fallback for unstamped scores, line parse/format); dialog option `headerActionsHtml`;
   `modals/po-scores.ts` (table, sticky `thead` + group headings, unplaced last, header ?,
   Projectgroepen, PO bewerken, refresh on focus back / sync); `modals/po-beoordelen.ts`
   (levels highlighted, slider + Wissen, category obs + comment, overall comment, group and own
   lines with validation, general obs, live grades, Vorige/Volgende, autosave 10 s + on close,
   every member file checked fresh before any write: a conflict writes nothing and offers a
   reload); ⋮ Scores invoeren enabled for a PO; `styles/po-scores.css`, `po-grade.css`.
   Store exports `updateStudentScores`. Fix (step 22 bug, found by the e2e): Projectgroepen
   counted a group stored in another order than by achternaam as a change (Escape asked).
   `e2e/po-grading.spec.ts` (5), seed option `grading`; visual views `modal-po-scores`,
   `modal-po-grade` (local images written, not yet seen by the user).
3. **Done:** regrouping (decision 19, `po-groepen.ts` `takeNewGroupGrading`): a moved student
   takes the grading of a member who stayed in the new group (else the group fields are
   cleared), own lines kept; opdrachten genereren for a PO (`opdrachten.ts` `examObsIds`: the
   rubric's general + category observaties; a student's general + category ones), ⋮ item
   enabled when there are any; rapport.ts passes `po` (PO rapport is step 24). Cards, overviews,
   profile already go through `examResults`/averages (with `po` since sub-task 1). Manual checks
   M-POB-1..6. e2e 7 in `po-grading.spec.ts`.

4. **Done:** gate green: fmt, clippy, cargo test, lint, typecheck, 537 Vitest, 125 node, 293
   Chromium e2e, local visual 141 (6 new PO images written, not yet seen by the user; the other
   135 unchanged), licences, cargo deny, `npm audit --omit=dev` 0, SPDX. WebKit (po-grading, po,
   shell, dialog): all pass except the 3 drag-and-drop tests, which fail on local Windows WebKit
   also on `main` (backlog; CI runs WebKit on Linux/macOS). Review `docs/reviews/step-23.md`
   (0/2/9/4), triage at its end: M1, M2, m2, m3, m5-m8, n2 fixed; m1, m4, m9 in part; rest in
   `docs/backlog.md` "From Step 23". New files `po-grade-view.ts`, `po-regroup.ts`.

**Choices made without asking (for the report):** status Beoordeeld = every normal category
scored (bonus/diagnostic may stay empty); an unscored category shows "—" until its slider is
used, "Wissen" empties it; lines without a valid value stay in the dialog only (marked red);
general observaties offered = the rubric's + the PO's own; a member graded in another group is
tagged "andere groep" in the table; the first grading raises `minAppVersion` to 0.14.0; the
`?` in the table header opens a short explanation.

**Before/after (STOP, for the user):** the synthetic v3 fixture plus a PO (weging 2, PTA, Valtoren
1001 + 1002, 15/17 = 8,8; group line −0,5, own line +0,3 for 1002), CLI `stats` (script
`po-before-after.mjs` in the session scratchpad): PO mean 8,8 -> 8,5 (sd 0,0 -> 0,2); 1001 year
8,4 -> 8,0, SE 8,8 -> 8,3; 1002 year 6,9 -> 6,8, SE 8,8 -> 8,6; the test unchanged. No change on
the fixtures without a PO, nor on data without `po` entries (no app wrote them before 0.14).

## Step 22 and the merge (history)

**User (2026-11-10):** M2 option b (a student who leaves every projectgroep loses the PO's
scores, after a confirm) and a wiskunde PO gets A/B/C/D from jaarlaag 4: both done. Local exe
0.13.0 built for the user's test on real data.

**User (2026-11-10, later):** visual diff OK, local baselines updated (139 images). Manual test
`docs/reviews/manual-test-step-22.md`: M-PO-1, 2, 4 pass; M-PO-3 partial: an empty projectgroep
needs a delete button, and members sorted by achternaam: both done (the unplaced list too).
`modal-po-groepen` changes again (the trash button on the empty group): show the user.
Top bar fixes on `fix/topbar` (from `step/22-po`): `body` `min-height` instead of `height` (the
sticky bar scrolled away after one window of a long list); `shell/topbar-fit.ts` hides the
wordmark when the tabs do not fit (measured). Probe: teacher fits at 900 px without wordmark;
admin needs 874 px of tabs and overflows below ~1010 px even then.

**User (2026-11-10, evening):** `modal-po-groepen` OK (local baselines updated); icon-only step
approved and done on `fix/topbar`: when the tabs still overflow without the wordmark,
`topbar--icons` shows inactive tabs as icon only (name visually hidden, so still the accessible
name, and a `title` tooltip); the active tab keeps its name. `e2e/topbar.spec.ts` (4). Chromium
e2e 278, WebKit topbar+shell 19, 520 Vitest, local visual unchanged.

**Was the next action (done 2026-11-11):** push for CI and merge in order 20 -> 21 -> 22 -> `fix/topbar` (user: "start CI
and merging"), CI baselines of changed views from CI's own run, tags. Started 2026-11-10 17:32:
rerun of step 20's failed PR job (run `42796057189`); `step/21-rubrics` pushed (run
`42866062460`, expected to fail visual on the changed views: take their baselines from it).
Result: step 20 macOS got no runner (capacity); step 21 Linux visual 6 views (baselines committed,
`f21427e`, with Prettier on `manual-test-step-21.md`, which failed Windows lint); run
`42868926174`. **User (2026-11-10 evening):** macOS gets no runner now; go on with Windows and
Linux for steps 21, 22, `fix/topbar`; the user reruns macOS tomorrow morning. Merges into `main`
wait for macOS green (main stays green). **User decision:** merge step 20 (PR #12) alone; then
21, 22 and the top bar in **one** merge of `fix/topbar` into `main`. macOS baselines of all their
views from one macOS run on `fix/topbar` (it stops at the visual step), then a second macOS run to
confirm. Tags `step-21`/`v0.12.0` on the head of `step/21-rubrics`, `step-22`/`v0.13.0` on the
head of `step/22-po`. Step 22 run `42872007833`; step 21 Windows baselines `472cbf2` (run
`42871975947`).
**Done 2026-11-10 evening:** Windows + Linux green on `step/21-rubrics` (`472cbf2`, run
`42871975947`), `step/22-po` (`81e9c63`, 3 new PO views' baselines, run `42876302305`) and PR #13
(`fix/topbar` -> `main`, run `42880268851`; push CI runs only for `main`/`step/**`, so the PR
runs it). Exe and CLI 0.13.0 rebuilt from `fix/topbar`. **Tomorrow:** user reruns macOS of PR #12
(`gh run rerun 42796057189 --failed`), merges it, tag `step-20`/`v0.11.0`; then a macOS run on PR
#13 (rerun its macOS job), commit the macOS baselines of the failed views from its
`visual-macos` artifact on `fix/topbar`, push, confirm green, merge, tags. Visual
views get an optional `seed` (`ui/e2e/views.ts`, `e2e/po-seed.ts`): the shared mock fixture has
no PO, because the step 21 rubric e2e tests count rubric uses.

## Step 22 progress (PO b: PO in Toetsen and projectgroepen, 0.13)

Plan: (1) 22a core/data; (2) 22a UI: PO toevoegen step 1, PO card, PO bewerken, menu; (3) 22b UI:
Projectgroepen step (click/drag, Willekeurig indelen, empty groups dropped), regrouping warning,
PO herkansing; (4) gate, review, report.

1. **Done**, 22a core/data: `maatwerk_grades` `Exam.rubric` (attached by the caller, never in
   a file) and `calc_results` for a PO (categories as questions, whole points, decision 16,
   round1, no RTTI/N-term; no rubric: no grade); `exam_scores` reads category ids. Tests incl.
   year average and PO herkansing. CLI `stats` attaches `rubrics/<id>.json`. Core guard: the
   first `kind: "po"` exam raises `minAppVersion` to **0.13.0** (`PO_EXAM_MIN_APP_VERSION`);
   `usage` names exams by `title` (was `naam`, which exams lack). `validate-data`: PO without
   rubric / with questions (warn), `projectgroepen` shape, a student in two groups (error),
   unknown members. Docs `data-files-v3.md` "PO exams". UI: `domain/po.ts` (matching rubrics
   and classes, unplaced, random groups, save/copy/moved, `forGrading` + `setRubricLookup`
   registered by Store; used by `grades.ts`, `statistics.ts`), mock guard 0.13.0, version
   0.13.0. (`e858b22`)
2. 22a UI (with 3 in one go, written): "+ PO toevoegen" (`modals/po-gegevens.ts`: step 1 and PO
   bewerken; rubric list follows schoolsoort + jaarlaag, preview chips + formula; rubric locked
   once the PO or its family has scores; a family's fields locked as for tests), PO card
   (`exam-cards.ts`: rubric line, "n projectgroepen", no N-term; title and Overzicht openen not
   clickable for a PO), ⋮ menu (`exam-menu.ts`: Scores/Rapport/Opdrachten disabled with a
   reason, Herkansing toevoegen, Projectgroepen, PO bewerken, PO verwijderen), `styles/po.css`.
3. 22b UI (written): `modals/po-groepen.ts`: Projectgroepen (new step 2, the PO's own dialog,
   herkansing): unplaced students of the matching classes with class filter and class tag,
   click adds to the active group, drag and drop both ways, × removes, names, "+ Projectgroep",
   "Willekeurig indelen…" (size n, over the visible unplaced, as even as possible), empty
   groups dropped on save, "← Gegevens" keeps everything; regrouping a student of a PO with
   scores asks first (decision 19; the score copy itself comes with grading, step 23). PO
   herkansing: same rubric, groups copied with new ids, editable before saving. (`6c202ac`)
4. Gate green: fmt, clippy, cargo test, lint, typecheck, 517 Vitest, 125 node, 273 Chromium e2e,
   WebKit (po/rubrics/shell 34), licences, cargo deny, `npm audit --omit=dev` 0, SPDX. Review
   `docs/reviews/step-22.md` (0/2/4/6), triage at its end: M1 (best attempt of a PO family
   ungraded) fixed with a failing test first; m1-m4, n2-n4, n6 fixed; n5 backlog; **M2 for the
   user**. Local visual: the 30 step 21 images still differ (local baselines predate step 21)
   plus the 9 new PO images.

Choices made without asking (for the report): a PO's title and "Overzicht openen" are not
clickable until a PO overview exists; Scores/Rapport/Opdrachten in a PO's menu are disabled with
a reason; "Projectgroepen" is its own ⋮ item (the score table gets it in step 23); PO bewerken
locks the rubric once the PO or its herkansing has scores, and a family's fields as for tests;
the class tag is the student's matching Groep name (first by name); random groups go over the
visible (filtered) unplaced students, as even as possible; no wiskunde subcategory for a PO;
the grade of a PO is round1(10 × punten ÷ max) like a test's.

Step 21 (for the record): the user's manual test passed (`docs/reviews/manual-test-step-21.md`,
M-OBS-2, M-RUB-1..5). Still to do there: push for CI, CI baselines, merge, tags.

## Step 21 (waiting for CI and merge)

Next there: push `step/21-rubrics` for CI (after step 20's macOS rerun ends, or the push cancels
it), replace the CI baselines of the changed views from CI's own run, local baselines, merge, tag
`step-21`, `v0.12.0`.

## Step 21 progress (PO a: rubrics, observatie toetstype, 0.12)

1. **Done** (`a89e910`), 21a data and core: `maatwerk-grades::rubric` (rules, totals, lock,
   PO grade; wasm), `maatwerk-core::rubrics` (usage over all years; guard in `write_json` /
   `delete`; `minAppVersion` 0.12.0 on the first rubric or PO observatie), migration writes
   `toetstypes`, `validate-data`, CLI `rubric check`, command `rubric_usage`, mock guard, mock
   fixture (3 rubrics, 4 PO observaties in `to-current.mjs` only), docs
   `data-files-v3.md`. Version 0.12.0 already (the guard raises to 0.12.0). Chromium e2e 240.
2. **Done** (`f540e71`), 21b UI: Rubrics tab + cards, rubric editor (`modals/rubric-editor.ts`,
   `rubric-levels.ts`), Dupliceren, delete guard; Observatie toetstype field + filter chip
   (`screens/observatie-toetstype.ts`, `components/choice-chip.ts`); toets-edit offers only
   `toets` observaties. `e2e/rubrics.spec.ts` (13); Chromium e2e 261. New views
   `screen-rubrics`, `modal-rubric-edit`, `modal-rubric-new` (local images written, not yet
   seen by the user).
3. Gate + review: local visual: 30 images differ (10 views × 3 looks): every teacher page
   (`screen-leerlingen/groepen/toetsen/observaties/opdrachten`, `exam-menu`, `user-menu-teacher`:
   the Rubrics tab), `modal-observatie-edit/new` (Toetstype), `modal-opdracht-edit` (lists the 4
   new PO observaties of the mock fixture). CI baselines of those views and of the 3 new ones
   must be replaced from CI's own run, as in step 20. Gate green: fmt, clippy, cargo test,
   lint, typecheck, 498 Vitest, 125 node, 261 Chromium e2e, WebKit (rubrics/shell/dialog 102),
   licences, cargo deny, `npm audit --omit=dev` 0, SPDX.
4. **Done:** review `docs/reviews/step-21.md` (0/1/8/9), triage at its end: M1 (gaps from the
   intervals; a huge max no longer freezes the editor), m1 (CAS checked before raising
   `minAppVersion`), m4, m5, n6, n8 partly, n9 fixed with tests; m2, m3, m6 and the rest in
   `docs/backlog.md` "From Step 21". Manual checks M-OBS-2, M-RUB-1..5.

Choices made without asking (for the report): a locked rubric also locks adding/removing
categories (they change the max); category names stay editable when locked (decision 20; board
16 disables them); `uitleg` of a level is required; a rubric needs one `normaal` category; an
observatie used in a test keeps toetstype Toets (so the score grid needs no filter).

**User confirmed (2026-11-10)** the choices made without asking: a rubric in use also locks
adding/removing categories, names stay editable (decision 20 over board 16); every level needs an
uitleg; a rubric needs one Normaal category; an observatie a test uses keeps Toets, one a rubric
uses keeps PO; the editor's vak is the active vak; the rubric module in `maatwerk-grades`.

**User decisions (2026-11-10):** a category's max is 1 to 100 (`MAX_POINTS`; the display numbers
every fifth score above 40 boxes); the card chips keep "· bonus" / "· diag". macOS baselines of
step 20 committed (`0ddc7c8`, from run `42636690859`) and pushed; CI run `42796049482`; merged into
this branch. A local exe 0.12.0 was built for the user's manual test on real data.

**Step 20 (waiting):** PR #12 (`step/20-toetsen`), head `0ddc7c8` (macOS baselines). Push run
`42796049482` fully green, visual included on all three OSes. PR run `42796057189`: macOS failed
one WebKit test (`quirks.spec.ts:141` D34, `Target crashed` at its first click: the browser died,
the same test passed in the push run). The user reruns it later: `gh run rerun 42796057189
--failed`. Then the user merges; sync `main`, tag `step-20`, `v0.11.0`.

**CI retry (user 2026-11-10):** `ui/playwright.config.ts` has `retries: process.env.CI ? 1 : 0`
on this branch, so one browser crash no longer fails a run (a pass on retry is reported flaky).

## Step 20 progress (Toetsen, 0.11)

Both parts in one session, so no `step-20a` tag.

1. **Done** (`caa9d63`): pure functions and tests: `domain/test-type.ts` (diagnostic, PO), `domain/exam-info.ts`, `domain/question-structure.ts`.
2. **Done** (`9d30b69`): 20a list (`screens/toetsen.ts`, `exam-cards.ts`, `exam-menu.ts`), Nieuwe toets (`modals/toets-nieuw.ts`), Toets bewerken (`modals/toets-edit.ts`), shared `modals/exam-fields.ts`, `styles/toetsen.css`, dialog option `leadHtml`. 20b Nieuwe poging and Verzamelkaart with D (`modals/herkansing.ts`), locked observaties, propagation to attempts, B-05 (`toets-overzicht.js`). `e2e/toetsen.spec.ts` (16). Quirk T33.
3. **Done:** version 0.11.0; gate green on Chromium.
4. **Done:** review `docs/reviews/step-20.md` (0/2/6/10), triage at its end. M1 (validator warned about `weging_se` on every diagnostic test) and M2 (a refused save had already removed indications) fixed, failing tests first; also m1, m3, n1, n2, n4-n7. m5 and the rest of m6 in the backlog.

5. **Done, user (2026-11-09):** visual diff OK with one text change (lock block: "Observaties worden overgenomen van het origineel."); tested on a copy of the real data: everything works; review m4: diagnostic tests leave the profile's year RTTI Gem. (decision 27, `rttiGemHistory`; grade crate unchanged). Local baselines updated.

Choices made without asking, for the report: an attempt keeps observaties only it has (`resitObsIds`); percentages in the footer are of the normal points, bonus shown apart (the mock's example counted a bonus question in its total); the D note shows a `D` badge (the test has no number yet); summary overview columns are the union of all attempts' observaties.

**Not touched:** grade rules, data format. Local visual baselines: 18 images differ (6 views × 3 looks: `screen-toetsen`, `exam-menu`, `modal-toets-new`, `modal-toets-edit`, `modal-herkansing`, `modal-verzamelkaart`); not updated, the user first.

## Step 19 progress (Domain logic, 0.10)

User instruction (2026-11-08): run everything about grades, averages and scores by the user, with
formulae, examples and a recommendation, as a multiple-choice question; assume nothing. The 23
decisions: `docs/phase-2/step-19-grade-rules.md` section 6. **Never change a number or rule in step
19 without asking.**

1. **Done** (`8427148`): analysis, the user's decisions, ADR-0011 (WebAssembly instead of Tauri
   commands: synchronous, and one implementation also in the mock).
2. **Done** (`202c84e`): `crates/maatwerk-grades`: 71 tests from the approved tables, 10 against the
   reference goldens (every difference names its decision).
3. **Done:** `maatwerk_core::grades`, CLI `stats` (read-only; student numbers only);
   `crates/maatwerk-grades-wasm` (JSON `dispatch`, tiny `abi.rs`, no new dependencies);
   `ui/vite/grades-wasm.ts` (cargo build once per Vite run, inlined as a base64 module);
   `ui/src/domain/core.ts` (top-level await, then synchronous `coreCall`, `round1`, ...); CSP
   `'wasm-unsafe-eval'`; wasm target in `rust-toolchain.toml`. Run npm from PowerShell: Vite now
   runs cargo (Git Bash's `link` breaks build scripts).

4. **Done** (`7e4241d` and later): every screen, the score grid and the rapport on the core; the JS copies are gone. Gegevenscontrole warns about values the rules read past (decisions 18, 22, 23). D4, D16, D17 checked, unchanged (`quirks.md`). Grid speed: 0,07 ms per 40-question row, no batch call needed. Version 0.10.0. Golden `rapport-valid` p12, p14 re-blessed, pending the user's check.
5. **Done:** review `docs/reviews/step-19.md` (0/8/10/8), triage at its end: all majors fixed. Two were the user's call: decisions 24 and 25.

6. **Done:** user OK (2026-11-09) after testing the local exe 0.10.0 on the real data. Local visual baselines updated (30 images: 10 views, 3 looks; not committed). CI baselines of those 10 views replaced on all three platforms from CI's own run; the other 29 views passed unchanged.

**Pending, needs the user:** merge.

**User (2026-11-08):** the migration ran fine on a copy of the real data (local exe 0.9.0).
Leeradvies score column 3 cm -> 2,5 cm (`16439a2`, goldens re-blessed; scores up to
"99,5 / 99 (100%)" fit). Steps 17 and 18 merged into local `main`, tagged `step-17`,
`v0.8.0`, `step-18`, `v0.9.0` (local); pushed as `release/v0.9.0` with a PR.

**User answers (2026-11-07):** golden check 17 approved (padding page with footer and
watermark is fine). T9 moved to step 19b, T23 to step 30 (PLAN-2, ROADMAP 4.6; renumbered 2026-11-08). F-14:
`opdrachtenVraag` stays on the exam (ADR-0010 item 7); `onder: 2` matches 0, 1 and `N`, not an
empty score (step 30 implements the matching).

**User instruction (2026-11-07):** do steps 17 and 18 in one go, as separate branches and
commits; the gate, code review and security review only once, after step 18. Step 16: CI green
(user), version 0.7.0, merged into local `main`, tagged `step-16b`, `step-16`, `v0.7.0`.

## Step 17 progress (Rapport fixes, 0.8)

Scope as PLAN-2 step 17: B-06, B-07, F-13, F-04, T4, T7, T8, T10, T25; plus T6 (the rapport's
numbers, same lines as T7). T9 (histogram/ranking texts) moved to step 19b and T23 (batch
reports only the first failure) to step 30 (user 2026-11-07; renumbered 2026-11-08).

1. **Done** (`f26d77f`): template fixes, failing tests first (`tests/typst_rapport.rs`, 9 new):
   T4 watermark only when `fotos/school-watermerk.svg` exists (any case; `data.json` field
   `watermark`); T6/T7 `_num` (decimal comma, no truncation); T8 footer total = the student's
   own pages (metadata `<rapport-student-end>`); F-13 `pagebreak(to: "odd")` between students,
   the last student padded via its end marker; T10 zero/fractional maxima, missing
   `grenswaarden` (TS, `buildLeeradviesRows`); T25 `lang: "nl"`; B-06 score column 3 cm (2,5 cm since 2026-11-08); B-07
   dots 5.5 pt when any score or maximum has a fraction. Goldens `rapport-one-student`,
   `rapport-valid` blessed (`MAATWERK_BLESS="<why>" MAATWERK_BLESS_IDS=<ids> cargo test`, new in `tests/support`; case
   field `port.blessed`): page 1 of each student changes, page 2 not. User approved the
   before/after PNGs (2026-11-07).
2. **Done** (`8010810`): F-04 `components/render-warnings.ts`: folded panel above the PDF in the
   rapport and opdrachten dialogs; bridge returns `warnings`; batch warnings name the opdracht,
   once per opdracht; mock `useRenderWarnings`; e2e `e2e/rapport.spec.ts` (3).
3. **Done** (`9ea3bd9`): version 0.8.0.

## Step 18 progress (Data format v3, 0.9)

Branch `step/18-data-v3` on top of `step/17-rapport-fixes` (17 is not merged: its golden check is
pending). Spec: `docs/reference/data-files-v3.md`; runbook section 9.

1. **Done:** core. `migrate::v3` (new): `school.json` first (`minAppVersion` 0.9.0 when absent or
   lower; logo/watermerk paths), `fotos/` -> `afbeeldingen/` (any case), `users/` removed (stale
   presence), `gebruikers` foto paths, every exam `kind: "toets"`/`diagnostic: false` when
   absent, resits `obs_ids` = original's + own (warning) and `obs_from_parent: true`, with a
   before/after `notes` line per resit (decision 13). Changed entities: rev + 1, `updatedBy`
   null. `migrate` chains v1 -> v2 -> v3 after one backup (`migrate_to` for tests; a v1 dry run
   lists v2 only and says v3 follows). `CURRENT_VERSION` 3; v2 is `needs_migration`. Storage
   `IMAGES_DIR`/`PRESENCE_DIR`; rapport mount `/data/afbeeldingen`; watcher/snapshots skip
   `afbeeldingen/`. D20: `presence::prune_stale` (30 days) at every start. `validate-data`:
   v3 exam fields, `opdrachtenVraag` (F-14 data part), leftover `fotos/`/`users/` named.
   Fixtures: v1 fixture got two resits; `tests/fixtures/migrate/v2` regenerated (only those two
   added); new golden `v3`. 11 new Rust tests.
2. **Done:** app + UI. `migrate_data_folder(dryRun)`, `MigrationResult.notes`; the start screen
   shows the resit list before the confirm; CLI prints it. UI paths (`afbeeldingen/`,
   `aanwezigheid/`), `withExamDefaults` in `Store.upsertExam`, new resits copy the original's
   observaties (F-12 data part; locking in the edit screen is step 20). `tools/fixtures/to-v2.mjs`
   -> `to-current.mjs` (`filesToV3`, mock only; Store goldens stay on v2). Mock app version 0.9.0.
   Version 0.9.0.
3. **Done:** gate after step 18 (user: one gate for 17 and 18): fmt, clippy, all Rust tests,
   420 Vitest, 123 node tests (incl. the Typst reference-freshness check), 220 Chromium e2e,
   117 local visual views unchanged, lint, typecheck, SPDX, licences, cargo deny,
   `npm audit --omit=dev` 0. Reviews (fresh context): `docs/reviews/step-17.md` (0/1/5/5),
   `step-18.md` (0/1/8/6), `step-17-18-security.md` (0/1/5/5); both majors and most minors
   fixed (`ee4b0ea` on step 17, merged into 18; `1b522c4`), rest in `docs/backlog.md`. Nothing
   pushed; WebKit e2e and macOS/Linux CI not run for 17/18.
4. **Not done, needs the user (STOP gates):** the `validate-data` list from a copy of the real
   data (PLAN-2 "before the step"); running the migration on that copy; deleting leftovers. No
   automatic leftover removal was built: the list decides (runbook section 9).

## Step 16 (done, tags `step-16b`, `step-16`)

Plan: (1) CI job `linux` + packages; (2) case-sensitive path tests (Windows-made data folder in
mixed case: path helpers, migration, `validate-data`); (3) backlog: lock dir, snapshot `who`,
early log dir; (4) README Linux section + sync advice (STOP); (5) visual tests per platform in
CI; (6) gate, review of step 16, report.

1. **Done** (`7540d21`), CI result pending: `src-tauri/tauri.linux.conf.json` (appimage + deb, Education), `npm run
build:linux`, CI job `linux` on ubuntu-24.04 (glibc 2.39+): npm test, WebKit e2e, clippy
   (the only lint of `cfg(not(windows))` code), cargo test, fixture migrate + validate,
   real-pdf, AppImage + .deb artifact `maatwerk-linux-x86_64`. `data_location::program_path`:
   `$APPIMAGE` counts as the program, so `data/` beside the AppImage works like beside the exe.

2. **Done** (local, not pushed while CI run `42213080719` runs): case-sensitive paths (quirk
   T32). Typst World: a missing mounted file is looked up ignoring case
   (`world::find_ignoring_case`; ambiguous -> not found). Migration rewrites `images/<id>/` in
   any ASCII case. `validate-data`: a case-only mismatch is a warning with the real name. The
   whole workspace suite also passes with `TMP` in a case-sensitive folder on Windows (`fsutil
file setCaseSensitiveInfo`). Login lists `gebruikers/` (ids keep their case); image import
   already refuses case-only clashes.

3. **Done** (local): the 16a backlog. `default_lock_dir` is per user everywhere (a shared
   `/tmp/maatwerk-locks` made by one Linux user blocked the next user's saves): Linux
   `$XDG_RUNTIME_DIR`, else `~/.cache`; macOS `~/Library/Caches`. Snapshot `who`:
   `machine_name()` (COMPUTERNAME / `scutil --get ComputerName` / `/proc/sys/kernel/hostname`).
   `early_log_dir` mirrors Tauri's `app_log_dir` on macOS and Linux too.

4. **Done** (local): README "Linux (from 0.7)" (`.deb`, AppImage + `libfuse2t64`, `data/` beside
   the AppImage) and "Linux: the shared folder". **User decision (2026-11-06, STOP gate):**
   OneDrive Client for Linux (abraunegg, `--monitor`) recommended, rclone bisync on a timer as
   the alternative; `rclone mount` and GNOME Files' OneDrive marked unsuitable. validate test:
   the clients' conflict copies are listed. `docs/release.md` Linux artifact, manual checks
   M-LNX-1..6.

5. **Done** (local), baselines pending: visual tests in CI. **User decision (2026-11-06):** the
   light look only, baselines per CI platform committed (`ui/e2e/visual-baselines/<project>-
<platform>/`, ~2.5 MB each; local WebKit run: 39 views, ~50 s, stable). Projects
   `visual-ci-chromium` (Windows job) and `visual-ci-webkit` (macOS, Linux), tolerance
   `maxDiffPixelRatio: 0.002`. A platform without a folder writes its baselines (warning) and
   uploads artifact `visual-<os>`; next: commit those from the first run (docs/testing.md
   "Visual baselines in CI").
6. Run `42225808814` (`3056ce4`): Linux and macOS green and wrote their baselines (39 each;
   3.6 MB Linux, 4.6 MB macOS; checked by eye: DejaVu on Linux, SF on macOS, charts fine),
   committed. Windows failed twice on Chromium e2e flakes, each a different test: csp
   screen-groepen (`ERR_CONNECTION_REFUSED` once), accounts `#traag` (30 s timeout), dialog
   "opens at the fixed top" (measured mid-animation; now polled). Watch the first two; no CI
   retries added.
7. Run `42230950159`: all green; macOS and Linux compared against the
   committed baselines; Windows wrote its 39 (2.7 MB, Segoe UI; checked by eye), committed.
   Run `42235274073`: Windows and Linux compared against the committed baselines (no new ones);
   macOS got no runner ("not acquired", GitHub capacity), reruns with the next push.
8. Review `docs/reviews/step-16.md` (fresh context): 0 blockers, 3 majors, 7 minors, 6 nits;
   triage at its end. **M1** a missing chosen folder no longer becomes a new school
   (`state::open_located`); **M2** (user decision 2026-11-06: keep the order) "Over Maatwerk"
   shows the data folder with "Andere map kiezen…"; **M3** the dialog trap leaves a handled Tab
   and `tabindex=-1` alone (G45 extended). Also m5 (lock folder `~/.cache` only), m6, n1-n3, n6
   (`local-config.json` in the local, not roaming, app folder). Backlog: m1-m3, m7. Local: all
   Rust tests, 434 e2e (Chromium + WebKit), lint, typecheck.

9. Run `42242653611` failed on Linux: the n3 fix had written a literal backslash-n into the apt line
   (fixed, `ci: real line continuations…`). Run `42246523588`: Windows and Linux green, visual
   39/39 on both; macOS had no runner for the third time (GitHub capacity), only the macOS job
   rerun. **Paused here (2026-11-06, user).** Resume: `gh run view 42246523588` (macOS job:
   e2e, first comparison against the committed macOS baselines). Green: tag `step-16b`, stop and
   report (merge to `main` and the 0.7 release only with the user). This STATE commit is local
   (a push would cancel the rerun); push it with the tag.

## Step 16a (done, tag `step-16a`)

**Step 16a** (Platforms: macOS; L, 16a/16b). Item X-04. User decisions (2026-11-06): **unsigned
macOS build + "Open anyway" instructions** (no Apple Developer account; ad-hoc signed for Apple
Silicon); pushing `step/16-platforms` for CI runs is fine (no tags, no merge without the user).

1. **Done** (`c91d467`): first-run "choose data folder". `maatwerk-core::data_location`
   (`locate`: env > dev > chosen in `local-config.json` > `data/` beside the program if it
   exists, never inside a `.app`; `check_chosen`: data folder, `<picked>/data`, or empty, else
   refused in Dutch; `LocalConfig` keeps unknown fields). `paths::data_dir_location` removed.
   App: `ErrorCode::NoDataFolder`, `DataFolderStatus.source`, command `choose_data_folder`
   (folder dialog, `save_choice`, UI restarts). UI: `screens/choose-folder.ts` ("Kies de
   gegevensmap"), "Andere map kiezen…" on the startup error screen for `chosen`/`besideApp`.
   Tests: 4 core, 1 app, 4 Vitest, 3 e2e (`e2e/platforms.spec.ts`); manual M-START-8/9.
   Behaviour change: a Windows exe without `data/` beside it asks instead of creating one.
2. **Done** (`f1a62f2`): font stacks fall back to system fonts (`system-ui`, `ui-monospace`,
   Menlo, DejaVu Sans Mono); Windows keeps Segoe UI/Consolas first (no visual change). Emoji in
   the UI: the OS font (Apple Color Emoji); Typst uses the bundled Noto as before.
3. **Done** (`9a6a6e1`): Playwright project `webkit` (`npm run test:e2e:webkit`, runs on
   Windows too after `npx playwright install webkit`): 215/215 locally (one timing flake per
   full parallel run, a different test each time; editor preview tests under load). WebKit
   findings, all test-side: native `<select>` -> CSP `style-src-attr` report (ignored on WebKit
   in `watchErrors`), no clipboard permissions (`pasteText`/`copySelection`), Chromium-only
   `shadowRoot.getSelection`, per-glyph SVG hit test, Playwright scroll vs `content-visibility`,
   aborted module import on a second navigation. App fix: Cmd+Z / Cmd+Shift+Z / Cmd+Y undo.
4. **Done** (`e800328`): CI job `macos` and `src-tauri/tauri.macos.conf.json` (app + dmg, ad-hoc
   `-`, macOS 12+), `npm run build:mac`; README "macOS" ("Toch openen"), release.md. Branch
   pushed; **CI result pending** (first run).
5. Local gate green on `56f13f2`+ (fmt, clippy, cargo test, 412 Vitest, 122 node tests, deny,
   licences, SPDX; e2e 215 Chromium, 215 WebKit). Also `docs/testing.md` "WebKit (step 16a)",
   manual checks M-MAC-1..6.
6. First CI run with the macOS job (`42193879918`): 10 WebKit e2e failures on the macOS runner,
   none on Windows. Two causes: the specs pressed `Control+A` / `Control+End` / Ctrl+click, which
   are other actions on a Mac (now `ControlOrMeta`); and a real bug: WebKit on macOS skips
   buttons on Tab, so the dialog focus trap never saw its last button focused and focus left the
   dialog. The trap now moves focus itself (`ui/src/components/dialog.ts`).
7. Second run (`42205393394`): 2 editor e2e failures on macOS. setText's Delete + insert are two
   edits and the slower runner compiled the empty text in between, so "the preview stays on
   errors" kept an empty preview. Those steps now add ` #fout` / ` #traag` at the end (one edit).
8. **Done.** Third run `42209047813` on `6d65139`: all three jobs green; macOS 214 WebKit e2e,
   cargo test, real-pdf; `Maatwerk.app` universal (`lipo`: x86_64 arm64), `codesign --verify`
   ok; artifact `maatwerk-macos-universal` (.zip + .dmg, ~114 MB). Tagged `step-16a` (local).
   Next: step 16b (Linux). The step 16 review and the 0.7 release come after 16b.

Backlog candidates (done in 16b item 3): the snapshot's `who` uses `COMPUTERNAME` (unset on macOS ->
"onbekend"); `default_lock_dir` falls back to `temp_dir()` off Windows (per user on macOS,
shared `/tmp` on Linux: 16b); `early_log_dir` is Windows-only.

## Step 15 progress

1. **Done:** minimum app version (decision 5). `maatwerk-core::app_version` (parse, compare,
   `required_version`); `Storage::read_only()` reads `school.json` `minAppVersion` on every call
   and every file write or delete is refused with `Error::ReadOnly` (`read_only`; details.found =
   the minimum); presence skips its writes when read-only. `dataFolderStatus` has `appVersion` and
   `readOnly`. UI: `services/read-only.ts` (texts, version compare for the mock),
   `components/read-only-banner.ts` (banner at the top of `#app`), Store throws `{code:
'read_only'}`, app.js shows "Niet opgeslagen: deze versie van Maatwerk is te oud ..." (not the
   "onverwacht" text), PIN dialogs too. Mock backend: `MOCK_APP_VERSION = '0.6.0'`, refuses
   writes like the backend. Tests: 5 storage tests on the v2 fixture, 3 unit, 4 Vitest, 3 e2e
   (`e2e/shell.spec.ts`). Runbook section 8.
2. **Done:** tab bar (spec 3.5, V-05, V-12). Header 56 px on `--surface` with a `--border` line
   (`--topbar-h`; the `--header-*` tokens are gone); brand button (`#btn-about`) with icon +
   wordmark from `ui/src/assets/brand/` (copies of the design assets without the C2PA metadata;
   light/dark variants via `.theme-light-only`/`.theme-dark-only`); tab icons are the design
   boards' own paths (Lucide style; THIRD_PARTY_LICENSES.md notes it); active tab: 600, icon in
   `--accent-text`, 3 px underline, `aria-current="page"`. Admin: Leerlingen, Groepen,
   Opdrachten, Gebruikers, School, Gegevenscontrole, Instellingen. Sticky screen headers sit at
   `--topbar-h`. e2e: 2 tab-bar tests; the sticky test measures the bar. **Visual diff pending**
   (every screen's top bar changes).
3. **Done (before 3, the menu needs it):** one avatar helper (B-04, B-08):
   `components/avatar.ts` (`avatarHtml`, `renderAvatar`, `loadAvatarPhotos`, initials = afkorting
   or first letters of first and last name; round, square for admin / sectievoorzitter; ring =
   user colour, accent (top bar 38, editor 30) or none; photo as `<img>` over the initials, read
   through a 30 s cache) + `styles/avatar.css` (also imported by `editor.css`). Used by the
   login badges and Gebruikers (56), the top bar (38, accent ring), presence (30, with photo),
   the "nieuwe toets" notice (30) and the editor (B-08: the editor asks the main window
   `maatwerk-user-avatar` for the user and photo). `utils/badges.js` and the `.badge-initials` /
   `.user-badge-mini` CSS are gone. e2e: 2 avatar tests.
4. **Done** (`0b1d334`): user menu (F-17, spec 3.6), `components/user-menu.ts`: dropdown (280
   px, not a dialog) under the avatar; name + "Docent · <vak>" / "Sectievoorzitter <vak>" /
   "Beheerder"; Thema Licht/Donker; 21 accent swatches (7x3); Foto wijzigen (disabled, F-19
   later); Pincode wijzigen; Nieuwe herstelcodes (admin); Uitloggen (danger). Escape, a click
   outside or Tab out close it; focus back to the avatar. The account modal is gone (`pin.ts`
   `changePinFlow`, `renewCodesFlow`); ids `#acc-pin`, `#acc-codes`, `#acc-logout` kept. Visual
   views `user-menu-teacher`, `user-menu-admin`.
5. **Done** (`0b1d334`): look and active year per user (decisions 3 and 15, F-18, F-21, D7).
   Additive field `preferences: { theme, accent, activeYear }` in `gebruikers/<id>.json`
   (`domain/preferences.ts`); `Store.savePreferences` merges into the latest file (no rev check,
   so no conflict with an admin edit); `getConfigSync().activeYear` is the logged-in user's year,
   else config.json's, else the current school year; choosing a year on any screen sets all
   three selects and saves it; logout clears the selects and returns to the base look. The look
   is applied at login before `initSubject` and the main screen (`theme.ts` `applyUserLook`;
   `baseLook` = default, or the dev menu's choice in dev/mock builds). `Store.setActiveYear`
   (shared config.json, never called) removed. 0.3.x keeps unknown user fields (the Gebruikers
   form spreads the record, PIN commands edit the JSON object): Rust test
   `pin_writes_keep_preferences_and_unknown_fields`. Tests: Vitest preferences + store merge; 5
   e2e (menu, persist across logout, second PC with a seeded user file incl. active year, admin
   edit kept, admin menu).
6. **Done:** U11 fixed (`onclick` per Alles/Niets button; e2e fails without the fix), U13 and U16
   checked: superseded (quirks.md).
7. **Done:** R-05 for the shell, partly: the filter bar (~470 lines) moved verbatim from `app.js`
   to `shell/filter-bar.js` (app.js 1209 lines on `main` -> 789); app.js re-exports its getters. Both stay
   JS until Store is typed (backlog "From Step 15").
8. **Done:** version 0.6.0 (`22023dc`); gate green (`npm audit` with dev: the known
   eslint -> minimatch advisory, dev-only, `--omit=dev` 0; see `docs/testing.md`).
9. **Done:** review (`docs/reviews/step-15.md`): 0 blockers, 2 majors (read-only messages and
   banner while running; read-only browsing), both fixed with tests; most minors and nits fixed,
   rest in `docs/backlog.md` "From Step 15".
10. **Done:** user decisions (2026-11-05): no login without a PIN on a read-only app (fine, rare);
    a newer schema stops older apps at the start screen (fine, rare); tab icons are our own
    drawings (checked against Lucide, THIRD_PARTY_LICENSES.md updated). Visual diff OK; local
    baselines updated (117 views). Merged into `main`, tagged `step-15` and `v0.6.0`.

## Step 14a progress

1. **Done** (`5538f85`): `ui/src/components/dialog.ts` + `styles/dialog.css`: one dialog
   component (fixed top 64 px, centred, max height `100vh - 96px`, `fixedHeight`; sticky header
   with title/badge/subtitle/close/tabs; scrolling body; footer: right-aligned, primary last,
   `align: 'start'` for a navigational action; busy state on async buttons; per-dialog close
   guard and cleanups; stacking with one backdrop each; Escape on `window` in the bubble phase,
   skipped when a control inside called `preventDefault()`). `app.js` `showModal`/`closeModal`/
   `guardModalClose`/`onModalSync`/`onModalCleanup`/`modalRefresher`/`pushModalChart` act on the
   current modal (top of the modals opened through `showModal`/`openModal`; confirms do not
   count). `showModal` = legacy form (key `legacy`: replaces a legacy modal, stacks on a
   structured one; keeps ids `modal-box`/`modal-content`/`modal-close`). `confirmDialog`,
   `alertDialog`, `showReloadNotice` on the component. U15 (replaced modal runs its onClose),
   U14 (RTTI uitleg uses the shared guard; its inline confirm bar is gone), U12 (closing a dialog
   destroys its CustomSelects; `host._csel`), n8 (dev menu Escape). New behaviour: **Escape
   closes modals** (through the guard); before, only ✕ and the backdrop did.
2. **Done** (`a77cd39`): exam overview, rapport and group edit on `openModal` (structured header,
   tabs via `onTab`, `fixedHeight`, group edit footer). `openModal({ key })` replaces a modal
   with the same key (refresh in place). Skeleton helpers `components/skeleton.ts` +
   `styles/skeleton.css` (not used yet; areas use them, V-09 "14 + areas"). Sticky `.screen-head`
   (title row + filter row) on the five teacher tabs. `e2e/dialog.spec.ts` (34 tests).
   R-05 call: the three ported modal files stay JS (only their open call changed; their area
   steps 20/23/25 convert them), as with m7 in step 13.
3. **Done:** user OK on the 14a visual diff (2026-11-05); local baselines updated.

## Step 14b progress

1. **Done** (`fa77dd1`): every modal on `openModal` (title/subtitle in the header,
   `footerHtml` keeps the buttons' ids and listeners and arranges them; `onShow` gets the
   whole dialog element). `showModal`, the legacy ids (`modal-box`/`modal-content`/
   `modal-close`) and `dlg--legacy` are gone. Keys: `exam-edit` (new test step 1/2, inhaal ->
   editor), `student-edit`, `group-edit`, `group-overview`, `profile`, `exam-overview`,
   `rapport`, `opdrachten-genereren`. **Behaviour changes:** the profile stacks on the group
   overview (closing returns there; `backFn` removed, Vorige/Volgende in the footer); the
   account modal stays under "Pincode wijzigen"/"Nieuwe herstelcodes" (stacked);
   `modalRefresher` waits while its modal is covered. PIN submit buttons use `setBusy` (n6).
   Rule I applied: a danger/delete action is not in any footer yet (none of the forms has one).
2. **Done** (`6728884`): `components/form.ts` (`field`, `formRow`, `tickBox`, `toggleTick`) +
   `styles/forms.css`; form rows align on labels; PTA tick boxes; m4 (CustomSelect trigger and
   inline selects/textareas on the 3.2 look, now 36 px; question table dense 26 px); m3 (school
   field input on the base). 16 dead u-* removed (103 left: the rest live in the big modal
   files and go with their area steps 20-25, as R-05/m7). Form markup is not rewritten to
   `field()` everywhere: the CSS rule aligns every `.form-row`; the helper is used for the new
   tick-box fields. Steppers lining up across rows (board 14) is step 20.
3. **Done:** gate green (cargo fmt/clippy/test, lint, typecheck, 391 Vitest, licences, cargo
   deny, SPDX, `npm audit --omit=dev` 0); version **0.5.0** (`4797c2d`).
4. **Done:** review `docs/reviews/step-14.md`: 0 blockers, 3 majors (M1 covered modal got the
   wrong reload notice, M2 focus stayed on the opener, M3 tabs not keyboard-reachable), all fixed
   with tests (`914fa57`); m1, m5, m6, n1, n7 fixed; rest in `docs/backlog.md` "From Step 14".
   Every modal now has a `key`. Empty footers hidden (`69cdf07`, seen in the visual diff).
   e2e: 193 tests green.
5. **Done:** user OK on the 14b visual diff (2026-11-05) with two remarks, both fixed: the exam
   badge of Scores invoeren sits before the exam name in the subtitle line (`subtitleHtml` dialog
   option), and an unticked tick box shows a faint tick (`--border`; `--border-strong` on hover).
   Local baselines updated (111 views). Merged into `main`, tagged `step-14` and `v0.5.0`.

E2E: the editor test "a compile over the time limit" flaked once more under the full suite
(backlog).

## Fix 0.4.1 (2026-11-05, user report)

"Openen in PDF-viewer" in Opdrachten genereren / Rapport genereren wrote the PDF but Windows said
it could not find `\\?\...\data\rapporten\...pdf` (user's screenshot, not committed: it shows a local path).
Two causes: `print_pdf` resolved the copy's path against the data folder although the copy is
written next to it since step 7a (C18), and the canonical `\\?\` prefix went to ShellExecute.
`outputs::print_copy` now returns `PrintedCopy { rel, path }` (path in OS form,
`paths::os_path`); `openable_path` and `open_with_os` strip the prefix too. Regression test
`outputs::tests::printed_copy_path_is_the_written_file_in_os_form` (fails without the fix).

## Step 13 result

Phase 2 plan merged into `main` (`90e02a5`, pushed 2026-11-05). Sub-tasks per `PLAN-2.md` step 13:

1. **Done:** tokens (`ui/src/styles/tokens.css`: neutrals light/dark, 21 accents, grade, RTTI,
   type, radii, shadows, control sizes); `ui/src/domain/look.ts` + `ui/src/theme.ts` (dev/mock
   only menu, Ctrl+Alt+T, `localStorage` `maatwerk.dev.look`); `style.css` colours mapped to
   tokens (legacy `--primary`/`--radius`/`--shadow`/`--success` gone); `controls.css`
   (segmented control, accent swatch). Visual spec runs every view in light/blauw, dark and
   geel (`--dark`/`--geel` suffix). Pre-change baselines: 37/37 equal to `main`, copied to the
   session scratchpad.
2. **Done:** `ui/src/domain/format.ts` (`formatGrade`, `formatFixed`, `formatNumber`,
   `formatCompact`, `parseDecimal`, `parseDecimalLoose`) and `ui/src/domain/grade-colors.ts`
   (spec 2.3: text colours as theme-token mixes, bar colours hex, score-grid cell fills) replace
   the copies in ~15 files; `utils/grades.js` -> `utils/grades.ts`; `utils/colors.js` keeps only
   `examTypeColor` until sub-task 4. Rounding paths unchanged (B8 note in `quirks.md`). The
   score grid stays light in dark mode (token island) until step 25 (renumbered 2026-11-08).
3. **Done:** `ui/src/styles/buttons.css` (`.btn` + `--primary/--secondary/--text/--danger/
--icon/--icon-danger/--sm`, focus ring, disabled, `aria-busy` spinner) and
   `components/button.ts` `setBusy`. All ~100 buttons converted (PIN dialogs included);
   `.btn-primary/-secondary/-sm/-danger/-link/-sm-icon` CSS removed. Dialog footer order
   (primary last) waits for the dialog component (step 14).
4. **Done:** `controls.css`: inputs/selects/textareas as a zero-specificity (`:where`) base
   (36 px, `--border-strong`, accent focus ring), search field 220 px with magnifier, stepper
   (`.num-spinner`), toggle buttons (`.tog-btn`), filter chips (`.filter-btn`, active state),
   test-type badge (`.test-badge`, `domain/test-type.ts`: toets = accent, SE = anti; PO and
   diagnostic classes ready for step 20). `utils/colors.js` removed; `utils/spinners.js` ->
   `.ts`; `theme.ts` `cssToken` for chart colours. Question-editor table keeps dense controls (26 px).
5. **Done:** 9 unused `u-*` utilities removed (`u-w-32`, `u-h-32`, `u-mr-0`, `u-bg-dark` freed
   by this step; `u-align-bottom`, `u-border-b`, `u-p-3-6`, `u-text-left`, `u-tracking` already
   dead). 119 remain for later steps.
6. **Done:** user OK on the visual diff; local baselines updated (111 views: light/blauw, dark,
   geel). Gate green (cargo fmt/clippy/test, lint, typecheck, 385 Vitest, 124 e2e, 111 visual,
   cargo deny, npm licences, SPDX, `npm audit --omit=dev` 0).
7. Review `docs/reviews/step-13.md`: 0 blockers; M1 (charts in dark) fixed; m1, m2, m5, m6 and
   n1, n2, n4, n7 fixed; m3/m4 partly; rest in `docs/backlog.md` "From Step 13". R-05 rule
   (user-visible decision recorded here): JS files touched only for class renames or imports
   stay JS until their area step.
8. Version 0.4.0.

User decisions (2026-11-05): zwart accent in dark theme keeps the light fill (`#E7EAF0`, dark
text); B8 rounding unification stays in step 19. `editor.css`/`pdf-viewer.css` (own windows)
keep their colours until step 31 (renumbered 2026-11-08).

User review of the visual diff (2026-11-05), fixed: groep-edit Schoolsoort on one line; text in
inputs had no left padding (the `* { padding: 0 }` reset beat the zero-specificity base; base is
now element-level); toets-new and herkansing steppers aligned (108 px, no `u-w-90`); verzamelkaart
labels aligned (toggle groups and PTA box 36 px). Then (user): every control in a form row is 36 px (toggles,
jaarlaag/periode/subcategorie squares, schoolsoort/vak/docent toggles); question-editor table
stays dense (26 px toggles and selects). New `modal-md` (760 px) for Nieuwe toets,
verzamelkaart and Leerling bewerken.

## Phase 2 intake (earlier)

**Phase 2 (`PLAN-2.md`).** Cutover done by the user (2026-11). Intake in `ROADMAP.md` section 4;
design pass done (`docs/phase-2/design/`, rounds 1-5); step plan `PLAN-2.md` (steps 12-33).
Step 12 (triage) done 2026-11-04: decisions in `PLAN-2.md` section 1 and ADR-0010, triage in
`ROADMAP.md` 4.6. Step 13 done 2026-11-05. Before step 18 the user runs `validate-data`
on a copy of the real data folder.

Earlier: **Step 10 "Cutover readiness" done**, merged into `main` and tagged `step-10`. Waiting for the
user: the open questions below and the manual checks before the cutover. Phase 2 per
`ROADMAP.md` when the user says so.

## After the Step 10 manual test (2026-11-03, PR #6 merged, `v0.3.2`)

1. The user's results: `docs/reviews/manual-test-step-10.md`, all pass except **M-OPD-9**.
2. **M-OPD-9 fixed:** the editor's questions ("Herstel standaardversie", "Toch sluiten?" after a
   failed save) used `window.confirm`, which `tauri-plugin-dialog` makes async, so they never
   stopped anything. They now use the app's `confirmDialog` through `maatwerk-confirm`; ESLint
   forbids native `alert/confirm/prompt`; e2e tests emulate the async confirm. "Bekijk
   verschillen" shows for every existing `main.typ`/`lib.typ` ("Geen verschillen" when equal).
3. Remarks: new ROADMAP items F-05 (compile indicator), V-03 (smooth preview scroll), B-04
   (photo re-check). The M-LEER-3/M-GRP-3/M-TOE-6/M-ADM-1 comments repeat Step 6 (F-02, C18 done
   in 7a, photos in 7b): re-check M-TOE-6 and M-ADM-1 against the current checklist.
4. **No school year selected after a restart** (user, after retesting): `config.json` written
   by the migration/first-run setup has no `activeYear`; the reference's fallback to the current
   school year only covered a missing file. `Store.getConfigSync/getConfig` now fill it in
   (`ui/tests/store/active-year.test.ts`, e2e in `quirks.spec.ts`). No data change.
5. Version **0.3.2**. Gate green (cargo fmt/clippy/test, lint, typecheck, Vitest, 124 e2e,
   `cargo deny`, licences, SPDX, `npm audit`).

## Step 10 result

1. Robustness: watcher panic restarts with backoff, close waits at most 2 s (4b n6); batch job
   panic -> `BatchError::Panic` (5b n1); core opened off the main thread via `CoreSlot` (6b m6);
   snapshot claim re-checked after a 45 s settle, only our own claim released (7b m1).
2. Quirk B24: `nextQuestionId` (never reuses an id the exam had when the editor opened);
   Gegevenscontrole reports repeated question ids as a **warning**; saved exams not repaired.
3. Unexpected failures: panic hook (thread, location; backtrace with RUST_BACKTRACE), `internal`
   errors logged, UI errors logged (student file names redacted, one line each), Over Maatwerk >
   Probleem melden (log folder + open).
4. Security: U8 fixed and `innerHTML` audit; path fuzzing; Typst sandbox tests; `cargo deny` ok;
   `npm audit --omit=dev` 0; CSP unchanged; `/security-review` no findings
   (`docs/testing.md`).
5. Perf (`docs/perf.md`): 200-PDF batch 1.9 s / 171 MiB; `school` fixture 1x within budget, **4x
   2-3x slower than Step 7c** (unexplained, backlog).
6. Docs: README, `docs/architecture.md`, `docs/release.md`; CI uploads `maatwerk.exe.sha256` and
   builds on `v*` tags; runbook B24 note; ADR-0002 section 13 (drift check).
7. Review `docs/reviews/step-10.md`: 0 blockers; M1 (evidence) recorded, M2 fixed; m1-m5, n3-n5
   fixed; m3 rest, m6, n1, n2, n7 in `docs/backlog.md` "From Step 10"; n6 rejected.

## After Step 9 (user decisions 2026-11-03, PR #4 merged 2026-11-03)

1. **Published 0.3.1 as its own PR** (#4, `release/v0.3.1` -> `main`; CI green on `097cf31`).
2. **Quirk T31 fixed:** `main.typ` 2 applies `setup_extra(body)` as a show rule; the old
   `setup_extra()` form keeps its old behaviour (detected by a regex on `opdracht.typ`, files are
   not rewritten). New starter template, examples and AI context use `setup_extra(body) = body`.
   Unmodified `main.typ` 1 copies update silently (ProjectFile release row 2). Migration fixture
   `tests/fixtures/migrate/v2` updated (it holds the bundled main.typ and starter file).
   `main.typ` 2 also drops the leftover cursor-marker code (review 8b n4, user 2026-11-03):
   no `cursor` in `OpdrachtInputs`; `svg-preview-many-pages` golden tolerance 1 grey level.
3. **ADR-0009 accepted: option D**, an in-app assistant that runs the teacher's own AI CLI
   (Claude Code, Codex, Gemini, ...; detected on PATH, presets plus per-teacher override) in a
   temp copy of the opdracht folder, diff/accept in the editor. Every teacher, provider of their
   choice, no API keys, all four tasks, images per request with a warning. To be implemented in a
   later step (not scheduled yet).

## Before Step 9 (user requests 2026-11-02, on `release/v0.3.0-rc.1`, pushed to PR #3)

1. CI fix: `THIRD_PARTY_NOTICES.txt` lacked `@codemirror/autocomplete` and `@codemirror/lint`
   (Step 8b). PR #3 CI is green since.
2. Migration report: the migration screen lists every migration warning and every check issue
   (read-only Gegevenscontrole table, errors first), and `<backup> verslag.txt` next to the backup
   zip holds the same plus every change (`migrate::save_report`; app and `maatwerk-cli migrate
--apply`). Before, only the counts were shown (user's dry run: "0 fouten, 3 waarschuwingen").
3. PIN 4-8 digits (was 5-8).

## Step 9 result

Commits 6da2ddf..HEAD on `step/09-ai-seams`, gate green:

1. `maatwerk-core::assignment` (`Assignment::open` only on an opdracht folder, `check`,
   `render_pdf`, `export_lib`); `maatwerk-cli assignment check [--json] | render --pdf |
export-lib`. JSON schema `docs/schemas/assignment-check.schema.json` (+ generated sample).
2. `docs/assignment-format.md`, `docs/ai-context/assignment-authoring.md` (~2.5k tokens),
   `docs/assignment-examples/01..05` (a test checks they compile clean, plus the inline example).
3. `docs/adr/0009-ai-integration.md`: options A/B/C, constraints, seven questions. Nothing decided.
4. Review `docs/reviews/step-09.md`: 0 blockers; M1 (quirk T31, docs fixed), M2 (sandbox root),
   m1, m2, m4, m5, m6, m8 and most nits fixed; m3, m7, n6, n9 in `docs/backlog.md`.
5. Version 0.3.1 (Cargo workspace, `ui/package.json`).

## After Step 8 (user decisions 2026-11-01)

- Version `0.3.0-rc.1` (PLAN section 9 item 9: SemVer below 1.0 with release candidates, `0.3.0` at
  the cutover). Branch `release/v0.3.0-rc.1` with a PR into `main` for Steps 7 and 8 (CI).
- No compile debounce; new errors after 500 ms without typing; a save no longer hides a compile
  error. Keystroke -> preview 61 ms median (`docs/perf.md`).

## Step 8b result

Commits b98ac1d..HEAD on `step/08-editor`, gate green (291 cargo tests, 321 Vitest, 117 e2e,
cargo deny, npm licences, SPDX):

1. Core `LiveEditor`: coordinator + compile thread, **watchdog** (time limit from
   `instellingen.json` `editor.compileTimeoutSeconds`, 2-300 s, default 30; at most two abandoned
   compiles; the fresh session keeps the client's preview), `query`, `unset_file`,
   `current_document` (n7), `__maatwerk/` not editable (n4).
2. `typst-ide` 0.14.2: autocomplete, hover, definition, jumps from click/cursor (UTF-16), query
   text never stays in the buffer.
3. `lib.typ` v2 (`punten` in the vraag marker, output unchanged; migrate golden regenerated);
   `typst_svc::vragen`; `check_project_files` (silent update of unchanged old copies, CAS) and
   `restore_project_file`.
4. App: `src-tauri/src/editor.rs` (14 commands, `editor:update` event, one session at a time).
   Bridge + `MockEditor`.
5. UI: editor on the session (lint, autocomplete, hover, Ctrl+click/F12, preview <-> source,
   page patches, vragen panel, tabs `main.typ`/`lib.typ` with banner, Bekijk verschillen,
   Herstel standaardversie, BOM strip n8). Deps `@codemirror/autocomplete`, `@codemirror/lint`.
6. Instellingen: compile time limit.
7. `ui/e2e/editor.spec.ts` (7) + Instellingen e2e; `tools/perf/editor.mjs` on the release exe
   (182 ms keystroke -> preview median, compile 1-2 ms, memory flat over 300 edits;
   `docs/perf.md`); runbook rehearsal on the `school` fixture (log in the runbook).
8. Review `docs/reviews/step-08b.md`: 0 blockers; M1, m1-m4, m7, n2, n3, n5, n7 fixed; m5, m6,
   n1, n4, n6, n8 in `docs/backlog.md` "From Step 8b"; n9 not changed (reason in the review).

## Step 8a so far

1. `typst_svc::EditorSession` (commit 4376cc4): one long-lived `MaatwerkWorld` per open
   opdracht; `set_file` (buffer in memory, incremental reparse via `Source::replace`), `reset`
   before each compile (mount folders re-resolved, disk files re-checked by mtime + length,
   missing files looked up again); `compile(generation, stale)` returns `EditorUpdate`
   (`ok`, diagnostics, `preview_generation`, `page_count`, only changed `pages` as SVG + hash,
   `compile_ms`, `render_ms`); last good document kept; `resend_all`. `LiveEditor`: worker
   thread, debounce (`DEFAULT_DEBOUNCE` 150 ms, generation 0 at once), latest generation wins
   (stale result dropped before the SVG render), panics reported as an error update, drop stops
   the thread. `Location.range_utf16` for CodeMirror. Tests: 15 in `editor::tests`, parity test
   `editor_session_patches_equal_the_one_shot_render`.
2. `examples/editor_latency.rs`, `docs/perf.md` section, parity section, ADR-0002 section 12
   (cancellation deviation: open question).
3. Review `docs/reviews/step-08a.md`: 0 blockers; M1 (cursor marker) decided in ADR-0002
   section 12 (no marker in the live session; 8b uses typst-ide jumps); m1 (sink panic), m3
   (`refresh` / `reload_disk_files`), m4, m5, m6 partly, n1 fixed; m2, m6 rest, n2-n8 in
   `docs/backlog.md` "From Step 8a".

## Step 7a result

User decisions (2026-10-30): C10 = opaque ids for _new_ exams/groups only, existing ids kept;
C9 = `"N"` instead of `null`, invalid input stays the typed string. Format spec:
`docs/reference/data-files-v2.md`; ADR-0003 has C16-C19.

Done on the branch (`step/07-data-v2`, one commit each):

1. ADR-0003 C16-C19 + C9/C10 shapes; `docs/reference/data-files-v2.md`.
2. `maatwerk-core::integrity` (C19 stamp: SHA-256 of canonical JSON without `_meta.hash`).
3. `maatwerk-core::migrate` (plan -> verified backup zip outside shared/OneDrive folder -> apply
   -> `schema_version: 2` last; resumable; blocks on unmigrated legacy data / corrupt JSON).
   Golden fixture `crates/maatwerk-core/tests/fixtures/migrate/{v1,v2}`
   (`MAATWERK_UPDATE_GOLDEN=1` regenerates v2). Error codes `needs_migration`,
   `migration_blocked`. zip 9.1.3 + sha2 0.11 (cargo deny ok, notices regenerated).
4. `maatwerk-core::validate` (validate-data: version, corrupt, stamps, placement, conflict
   copies/strays, references, images, opdracht folders; Dutch messages).
5. CLI `validate-data`, `migrate --dry-run | --apply --backup-dir`; CI migrates the generated
   `school` fixture and validates it.
6. Storage/app on v2: v1 -> `needs_migration`; stamp on write, check on read (`stamp_issues`,
   `accept_stamp`); trailing newline; v2 seed; opdracht folders (`TypstProject::opdracht`,
   create/copy/delete folder, `read_opdrachten`); text CAS (C17); `rapporten/` next to `data/`
   (C18); commands `migrate_data_folder`, `validate_data_folder`.
7. UI on v2: `domain/v2.ts` codec at the Store boundary (in memory still `null` = N and a plain
   student array, so grades/reports unchanged); users per file + school rev check (C16); opaque
   ids (C10) with CSV group match by name; editor conflict bar (C17); migration screen at start;
   admin tab Gegevenscontrole + check at admin login. `tools/fixtures/to-v2.mjs` converts the
   mock fixture and the golden scenarios. All golden differences were format-only.
8. e2e updated (94 pass); `docs/cutover-runbook.md`; manual tests M-MIG-1..5, M-SYNC-5/6,
   M-START-3, M-TOE-6, M-OPD-1 updated; quirks B9/B21/B25/B26; parity rows.

## Step 6b summary

- Startup error screen (4b m5): commands `data_folder_status`, `restart_app`; UI
  `screens/startup-error.ts` (Dutch reason, folder, "Opnieuw proberen" = restart); quirks.spec.
- Start failure (no WebView2): main-thread panic hook + `build()` error -> Dutch `rfd` message
  box (`src-tauri/src/start_error.rs`); checked by hand with `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER`
  set to a missing folder (Tauri panics "Could not find the webview runtime" in the event loop).
- School logo input: six image types, Dutch toast otherwise (6a M1).
- `ui/e2e/real-pdf.spec.ts`: real rapport PDF (written by `typst_rapport`) in pdf.js under the
  CSP; CI step after `cargo test`.
- CI already built and uploaded the portable exe (since Step 0); new CI checks: no MockApi in the
  app bundle, real-PDF spec after `cargo test`.
- Docs: `docs/manual-test.md` (click-through, ids `M-…`), `docs/parity.md` complete (all 32
  handlers; manual ids linked), backlog "From Step 6b" (compat layer stays until Step 10).
- Review `docs/reviews/step-06.md`: 0 blockers, M1 (Tauri's English WebView2 box came first in
  release builds -> `wry::webview_version()` pre-check before Tauri, logging before Tauri) and
  m1-m5, n1-n9 fixed; m6, n10 in the backlog; drift notes in ADR-0002 section 11.
  `/security-review`: no findings. Release exe checked without WebView2: one Dutch box.

## Step 6a so far

- Core: `opdracht_images` (list with 48 px PNG thumbs, store/overwrite, copy, delete with
  background folder retry, empty-folder cleanup at start, clipboard RGBA -> PNG; quirk T30) and
  `outputs` (`OutputStore` in the OS cache dir under output IDs `<n>-<name>.pdf`, emptied at
  start; `print_copy` to `rapporten/<schooljaar>/<YYYY-MM-DD HHmm> <soort> <vak> <groep>
<toets>.pdf` with ` (2)` on a clash). `create_v1_opdracht_file`, `storage.write_bytes/list_dir`.
- App: commands `create_assignment_typ_file`, 7 image commands, `render_rapport_pdf`,
  `render_assignment_svg`, `render_assignment_batch` (+ `assignment:progress` event),
  `open_path` (output ID or data-relative path), `print_pdf`, `set_watch_year` (C7). Plugins
  dialog/clipboard/opener used from Rust only (no capability grants). URI scheme `maatwerk-out`
  (`scheme.rs`, CORS for the app origins). Error code `typst`. Presence offline on window
  destroy.
- UI: TauriApi complete (no stubs); `printPdf` + `setWatchYear` added to the bridge (mock too);
  print listeners use `printOutput` with `domain/print.ts` names; CSP `connect-src` has the
  scheme; pdf.js `isEvalSupported: false`; `setWatchYear` at `initSubject` and year selectors.
- Kept the current app icon (already the Maatwerk icon from the reference, step 0) instead of
  the older `_reference/build/icon.ico`; window config was already right; no splash.

## Fix between steps: bundled emoji font (`fix/emoji-font`)

- First CI run on `main` failed: `rapport_valid_matches_the_golden` p14, 1 pixel in 🥈 (the
  runner's Segoe UI Emoji differs from this machine's). User decided: bundle Noto Color Emoji now
  (PLAN section 9 decision 2) and regenerate the goldens with it.
- `assets::FONTS` + `NotoColorEmoji-COLRv1.ttf` (5 MB, OFL, `THIRD_PARTY_LICENSES.md`).
  `FontStore` drops its code points from system fonts' fallback coverage (`without_emoji`), since
  Typst's fallback preferred "Segoe UI Emoji" (shorter name). Checked: PDF (Type3 colour glyphs,
  Poppler render), SVG facts, PNG goldens with and without system fonts.
- Harness: temp `include/fonts` is a copy + Noto (junctions for the rest), PNGs with
  `--ignore-system-fonts`. Goldens regenerated: only PNG hashes/bytes changed. Tests use
  `support::fonts()` (no system fonts); tofu test uses a Tibetan icon (U+0F00).

## Step 5b summary

- `TypstProject` (`folder` for the CLI, `opdracht_v1` = virtual project: bundled `main.typ` and
  `lib.typ`, `opdracht.typ`, own `images/<id>/` only); `opdracht-main.typ` replaces the generated
  wrapper, data via `sys.inputs` `maatwerk-data` (`OpdrachtInputs`; placeholder only for preview).
- `render_assignment_pdf`, `render_assignment_svg_pages` (in memory), `render_assignment_batch`
  (workers `max(2, min(4, cpus-1))`, monotonic progress, first failure stops), `pdf_merge`
  (lopdf 0.46, duplex padding), tofu warning, `maatwerk-cli typst compile`, version lines +
  released hashes (`assets::ProjectFile`), cursor marker `__maatwerk_cursor`/`maatwerk-cursor:`.
- Parity: all opdracht/SVG/batch goldens (`tests/typst_opdracht.rs`, 24 tests); JPEG within 3
  levels; quirks T28 (1-based columns) and T29 (sandbox, v1 details). `docs/perf.md`: 30-student
  batch ~118 MiB. **Step 6 must** map Tauri args to `OpdrachtInputs`/`BatchJob` (label fallback
  `label ?? typFile`), run them in `spawn_blocking`, and call `normaliseForTypst` for the rapport.

## Step 5a summary

- `maatwerk-core::assets`: embedded `rapport.typ` (= `rtti_export.typ`, SPDX header, input
  guards), `rapport-main.typ` (entry, reads `data.json`), `lib.typ` (markers `__maatwerk_*`,
  counters `maatwerk-vraag*`), `base_assignment.typ` (unchanged); fonts Source Serif 4 (12) +
  STIX Two Math; packages zero/cetz/oxifmt/unify embedded by `build.rs` (`PACKAGE_FILES`).
- `maatwerk-core::typst_svc`: `MaatwerkWorld` (virtual files + `Mount`s behind
  canonicalise/prefix check, embedded packages only, injectable clock for `today()` and the PDF
  date), `FontStore` (template fonts, system fonts searched once via `FontStore::shared()`, then
  Typst's), `Diagnostic`/`Location`/`TraceFrame` + `to_text` (CLI-like, virtual paths only),
  `compile_document`, `compile_pdf`, `render_rapport_pdf(fonts, &RapportData, &DataDir, now)`.
- Parity: `tests/typst_rapport.rs` (12 tests) matches `rapport-one-student` and `rapport-valid`
  **pixel for pixel** (30 ppi) plus page count/sizes/text; no-watermark gives the same error.
- Quirks fixed template side: T26 (non-colour colours, non-number scores), T11/T27 (`$` guard on
  `uitleg_rtti` and leeradvies; only unescaped `$` count, review M2, also in the UI's
  `sanitizeTypstMarkup`). `rapport-markup` and `rapport-tiny` data now compile.
- Review M1: `normaliseForTypst` (UI) restores the `toTypst` values (`undefined` -> `null`,
  non-finite -> `0`) for the JSON payload. **Step 6 must call it** in `TauriApi.renderRapportPdf`.
- `deny.toml`: RUSTSEC-2026-0194/0195 (quick-xml via typst 0.14.2) ignored with reason; backlog.
- Watcher test `m1_a_failed_own_write_releases_the_file` was flaky (same-size content); test fixed,
  product edge case in the backlog.

## In progress

Nothing.

## Step 7c result

Commits 269a203..88b299f, gate green (109 e2e, 309 Vitest, cargo, deny, licences, SPDX):

1. `mw:*` spans (`ui/src/utils/perf.ts`), `tools/perf/measure.mjs` (release exe over the WebView2
   DevTools port, `--cpu 4`, `--admin 1`), baseline and results in `docs/perf.md`.
2. Kept list screens: `Store.generation()` + view key in `navigateTo`; score-modal close redraws
   the exam list only after a save.
3. Leerlingen: 60 cards at once, rest via `utils/idle.ts`, delegated clicks, delete checks
   admin-only, `content-visibility: auto` on cards.
4. `read_json_dir` command: `Store.preloadScores` reads a score folder in one call.
5. Memoised `Store.examResults`.
6. Score modal: first group at once, rest in idle; prebuild of the first group when the exam
   menu opens (no presence before the modal opens).
7. Docs: parity "Perceived speed", manual `M-PERF-1/2`, backlog "From Step 7c".

Result (4x CPU, school fixture): modal 209 -> 48 ms median, tabs within budget at the median,
first visit after login still above 100 ms p90 (backlog). 1x: everything < 25 ms.

Review `docs/reviews/step-07c.md`: 0 blockers; M1 (scroll on refresh), M2 (generation on every
colleague change), M3 (folder re-reads), m1-m4, n1, n3, n4, n6 fixed; m4/m5 rest, n2, n5 in
`docs/backlog.md` "From Step 7c".

## Step 7b result

- Nothing. **Step 7b done** and tagged `step-07b` on `step/07-data-v2` (not merged: the step branch
  merges into `main` at the end of Step 7). Review `docs/reviews/step-07b.md`: 0 blockers; M1
  (snapshot names), M2 (restore as CAS with fresh `_meta`), m2-m5, m6 (tests), n1-n3, n6, n7 fixed;
  m1 partly, n4, n5 in `docs/backlog.md`. Gate green (102 e2e). What 7b contains (ADR-0006):

- core `auth` (Argon2id `pinHash`, admin `recoveryCodeHashes`, throttle, login session in Rust),
  core `snapshots` (`instellingen.json`, CAS claim on `snapshots/state.json`, retention,
  single-file restore), CLI `admin reset-pin`, app commands + bridge (Tauri + mock), background
  snapshot at start.
- UI: PIN dialogs (`screens/pin.ts`, texts in `domain/accounts.ts`), account modal on the
  top-bar badge, Gebruikers (photos, "Pincode resetten", sectievoorzitters), sectievoorzitter
  badge and group rights, tab Instellingen, Gegevenscontrole "Herstellen uit snapshot", badge
  photos everywhere (`utils/badges.js`).
- Tests: Rust `auth::tests` (13), `snapshots::tests` (8), validate, CLI; Vitest; e2e
  `accounts.spec.ts` (8), all 102 e2e pass. Local visual baselines updated (badge photo,
  Gebruikers).
- Docs: data-files-v2, runbook sections 6-7, manual tests M-PIN/M-VZ/M-SNAP, parity, ADR-0006.

## Phase 2 planning (2026-11-03, PR #5 merged into `main`)

- `ROADMAP.md`: draft skeleton for after the cutover (rules without parity, intake list with
  F/B/V/R/X IDs, areas, step proposal, open decisions). `docs/phase-2/inventory.md`: quirks
  without a recorded fix, open backlog by theme, UI size and duplication.
- `PLAN.md` Step 10 rescoped to "Cutover readiness"; Step 11 (macOS) moved to the roadmap (X-04).
- Next: the user's triage session (ROADMAP P0) with their feature and visual lists.

## Next action (concrete, resumable)

0. Done: 0.3.2 merged (PR #6) and tagged locally; M-OPD-9 and the school-year fix re-checked by
   the user. Open: push `v0.3.2` (CI builds the release exe on the tag); re-check M-TOE-6 and
   M-ADM-1 with the current checklist wording.
1. User: the manual checks before the cutover: `docs/manual-test.md` M-OPD-2..11 in the real
   app, M-MIG-1..5, M-PIN/M-VZ/M-SNAP and M-PERF-1/2 on a copy of real data, M-SYNC-1..4 on two
   machines, and the runbook rehearsal on a copy of real data. Run `maatwerk-cli validate-data`
   on the migrated copy to see whether B24 duplicates exist.
2. User: decide the open questions below; then a release (`docs/release.md`) and the cutover
   (`docs/cutover-runbook.md`) when the user says so.
3. Phase 2 triage session (`ROADMAP.md` P0) in parallel.

## Open questions for the user

- When to schedule the ADR-0009 option D step (AI CLI assistant), relative to Step 10 and the
  cutover.
- Snapshot contents: photos (`fotos/`) are left out until M-SNAP-4 is measured on a real copy.
- Tag `v0.3.0-rc.1` (PR #3 merged 2026-11-01; not tagged yet).
- Push version tags (`v0.2.0-parity`, `v0.3.1`) to GitHub? So far only `step-*` tags are there.
- None blocking. Section 9 items still open: versioning policy (9), domain logic location
  (Step 10), macOS.
- **B24 repair (Step 10):** the user expects no duplicates in the real data (2026-11-03); no
  repair planned.
- **Perf at 4x (Step 10):** investigated 2026-11-03: the `step-07c` exe is as slow as `step-10`
  on battery, so likely the power state, not the code (`docs/perf.md`). User to decide after an
  optional re-run on mains power; then bump to `0.3.2` (user, 2026-11-03).
- **Release version:** `0.3.2` merged and tagged `v0.3.2` on `9c856d7` (local; pushing the tag
  waits for the user).

## How to resume

Perf measurement: `node tools/fixtures/generate.mjs school <dir>/shared/data`,
`target/debug/maatwerk-cli.exe migrate --apply --backup-dir <dir>/backups <dir>/shared/data`,
`npm run build:exe`, then `node tools/perf/measure.mjs --data <dir>/shared/data --cpu 4`.
Commit messages: from Git Bash (`git commit -F - <<'EOF'`); PowerShell `Out-File` adds a BOM.

After the folder move, release builds also needed `cargo clean --release -p maatwerk-core -p
maatwerk-app -p maatwerk-cli` (stale build-script path). PowerShell for npm/cargo (Git Bash's
`link` shadows MSVC's), but edit files with the editor or
Python, never `Get-Content`/`Set-Content` (they re-encode UTF-8). In PowerShell 5.1, commit with
`git commit -F <file>` (inline messages with quotes get split into pathspecs). `npm ci; npm run
build:ui`, then the gate commands in `CLAUDE.md`, plus `npm run test:e2e` (needs `npx playwright
install chromium` in `ui/`). Rapport parity: `cargo test -p maatwerk-core --test typst_rapport` / `--test typst_opdracht`
(machine-independent, no system fonts; failing pages are written to
`target/tmp/golden/<case>/`). Goldens: `npm run golden:check` (needs `_reference/` at `0e30a70` and
the Typst packages in `%LOCALAPPDATA%\typst\packages`). `cargo-deny` 0.20.2 and cargo-about 0.9.3 (`--features cli`) are installed.

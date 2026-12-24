<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Roadmap (phase 3)

Maatwerk 1.0.0 shipped on 2026-12-18: the port of the Electron app (phase 1) and the redesign
up to 1.0 (phase 2) are done; their plans, decisions 1-262 and backlog are in `docs/archive/`.
Phase 3 works in milestones: a minor version with a theme, planned in Claude desktop, built
step by step (`PLAN.md`), released when the milestone ends. This file lives on: the milestone
table and the intake list. How work runs: `docs/process/README.md`.

## Milestones

| Milestone | Version | Theme                                         | Status                                                 |
| --------- | ------- | --------------------------------------------- | ------------------------------------------------------ |
| M1        | 1.1     | README and demo                               | done: 1.1.0 on 2026-12-20 (archive `docs/archive/M1/`) |
| M2        | 1.2     | Second admin login                            | done: 1.2.0 on 2026-12-20 (archive `docs/archive/M2/`) |
| M3        | 1.3     | Vakken (with the layout of M4)                | current: planned and checked 2026-12-21, M3.1 done     |
| M4        | -       | Layout of Leerlingen, Groepen and Toetsen     | merged into M3 (2026-12-20, M3 decision 31)            |
| M5        | 1.5     | Eindtermen and Doorlopende leerlijn           | to plan                                                |
| M6        | 1.6     | Beoordeling: taxonomies and grading schemes   | to plan                                                |
| M7        | 1.7     | Exam composer                                 | to plan                                                |
| M8        | 1.8     | Exam versions, answer sheets and scan grading | to plan                                                |

Order set in the intake chat of 2026-12-19 (`docs/archive/M1/PLAN.md` decision 20). Each
milestone's details are worked out in its own planning chat; the scopes below are the user's
starting points.

### Milestone scopes (M2-M8)

- **M2 Second admin login (1.2):** a second admin with exactly the same rights as the first.
  A second login for the same admin account may be enough. Small; early because one admin is
  a single point of failure. Planned 2026-12-20: separate admin users, temporary PINs,
  deactivate only (`docs/archive/M2/PLAN.md` decisions 28-40, step M2.1).
- **M3 Vakken (1.3):** the admin selects the school's vakken. Vakken can have subcategories
  and combined vakken group them (Grieks and Latijn form Klassieke talen, as wiskunde does
  with A, B, C and D). M4, M5 and M6 build on this vak model. The user also looks at (noted
  2026-12-19, from the M1 demo): the Leerlingen card of a student with several subcategories
  (for example `wisb` and `wisd`), exam volgnummers, and the sorting of groups in a vak with
  subcategories. Planned 2026-12-20/21 (`PLAN.md` M3 decisions 31-56, intake check 57-81, steps M3.1-M3.7): vakcodes from Bijlage VI,
  secties with vakken, combinations set per sectie, categories on Leerlingen, Groepen and Toetsen,
  groups per exam; includes M4.
- **M4 Layout of Leerlingen, Groepen and Toetsen (1.4):** today everything sorts by jaarlaag
  only. Sort by subcategory as well, and consider a separation by schoolsoort. Merged into M3
  on 2026-12-20 (M3 decision 31).
- **M5 Eindtermen and Doorlopende leerlijn (1.5):** from the examenprogramma, eindtermen and
  syllabus of each vak. Two new Instellingen menus, editable by the sectievoorzitter and
  secretaris only; docenten can see but not change them. **Eindtermen:** domeinen,
  subdomeinen and onderwerpen, which can be linked to opdrachten. **Doorlopende leerlijn:**
  which onderwerpen and domeinen are taught in which period and year, so opdrachten are
  indirectly linked to periods too. Onderwerpen can be linked to exam questions in the
  grading part, to show where students' learning opportunities lie. Specifics in its
  planning chat.
- **M6 Beoordeling (1.6):** other taxonomies next to RTTI (for example OBIT and Bloom), and
  other grading schemes next to the N-term (for example cesuur, goed per punt, fout per punt,
  and two marks per student for mixed havo/vwo classes). Changes numbers: `/numbers-diff`
  throughout. Before the composer, so questions can carry any taxonomy.
- **M7 Exam composer (1.7):** compose exam questions and whole exams with the existing editor.
  Questions carry metadata (points, taxonomy level, onderwerp from M5, and more), so an exam
  is imported into the grading part automatically. Design in its planning chat.
- **M8 Exam versions, answer sheets and scan grading (1.8):** multiple-choice questions
  shuffled into versions; an answer sheet printed per student by name; students answer on
  paper; the scanned PDF is graded by Maatwerk. Open questions stay graded by hand. Makes
  diagnostic exams (multiple choice only) possible, for students' insight into where they
  stand. Design in its planning chat.

## Intake

Open items with their phase 2 ids. Sources: the "After 1.0" and "User requests" lists of
`docs/archive/phase-2/backlog.md` (curated in step 55), the reviews of steps 53, 53b and 1.0,
and the old roadmap (`docs/archive/phase-2/ROADMAP.md` section 4). The intake chat triages them
into milestones. M2 close-out triage (user, 2026-12-21): everything stays open for later, two
items are candidates for a milestone's planning chat (marked).

### Features and requests

- **Dark mode design run (user, 2026-12-10):** a Claude Design run for the score modals
  (Scores invoeren for toetsen and PO's) in dark mode.
- **26-28 m7:** "Vergelijken" (OneDrive conflict copy) and "Toets openen" behind board 12 need
  features behind them.
- **D11 (P3):** image changes in an opdracht folder are not watched (`deleteImages` sends no
  change event).

### Platform, release and dependencies

- **Fewer CI runs per release (built in M3.7, M3 decisions 30, 75; the first real use is the tag of
  1.3.0):** releasing 1.2 took five
  full three-OS runs (about 40 minutes each) of which only two tested a new tree. (1) No
  `release/1.x.0` PR: the version bump and release notes are the last sub-task of the
  milestone's last step, and the tag goes on its merge commit (`docs/release.md`, the close-out
  doc). (2) A `v*` tag builds nothing when a green `main` run exists for the same commit: the
  build jobs skip and `Draft release` downloads that run's packages (check that the `main` run
  uploads packages built with the master key). A one-step milestone then needs two full runs,
  not five. Not done: skipping the `main` run after a merge, because it keeps the caches warm
  that every PR restores.
- **X-03 Tauri 3** once 3.0 and its plugins are stable.
- **X-11 rest: installer and updater**, and signing itself once the user has the certificates
  (CI is signing-ready since 55a).
- **Dependencies (55a.2):** tauri-specta rc.30 / specta rc.29 (every `Option` field becomes
  optional in the bindings: UI-wide null handling); TypeScript 7 once typescript-eslint supports
  it; the two quick-xml advisories ignored in `deny.toml` (decision 214); cross-spawn 7.0.6
  (dev-only, via eslint; see the next item). _Candidate for a small maintenance step._
- **cross-spawn update (M3.3, user 2026-12-23):** development-only, 7.0.0-7.1.0 has
  GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f; a fix is available through
  `npm audit fix`.
- **Manual tests not run:** for 1.0, Linux M-LNX-1 to 6 and M-AI-12 (AI CLIs started from
  Finder or the Linux desktop); for 1.2, M-PIN-8 and M-SYNC-7 (two admins on two PCs).
- **32 real CLIs:** Codex, Gemini CLI, Antigravity and Copilot CLI are untested against the real
  programs (ADR-0009 _verify_ rows); they carry the "bèta" tag.
- **WebKit on Windows (38, 23):** three projectgroepen drag-and-drop tests fail locally under
  `--project webkit` (Playwright `dragTo`); CI runs WebKit on Linux and macOS.

### Robustness and performance

- **Raw error text in the UI (55b.1, taken into M3.3, M3 decision 71):** these places can show `e.message` as is; use the Dutch
  `userMessage(error)` (`bridge/errors.ts`): `components/settings-menu.ts`,
  `components/berichten/thread.ts`, `components/preview-panel/cache.ts`,
  `screens/instellingen/form.ts`, `utils/csv-example.ts`, the editor's status line and
  `pdf-viewer.ts`.
- **54a n6:** Gegevenscontrole does not mention a `berichten-gelezen/<id>.json` whose gebruiker
  was removed (an orphan read-state file).
- **8b "jumps after an error":** preview clicks and cursor sync do nothing while the last compile
  failed; needs the last good source kept and its offsets mapped onto the edited text (L).
- **M3.2 n5:** a gast's list of opdrachten reads `school.json` once per opdracht
  (`rights/access.rs` `may_read`); read it once per list.
- **M3.3 m4:** a change of vakken or combinations reads every year's files three times (the list, saving
  it, and the check under the commit lock). Measure on a large folder; act if it shows.
- **M3.3 n1:** `renumber::school_year` uses UTC, the UI local time: on 1 August between 0:00 and 2:00
  they name different school years.
- **M3.4 M2 (done in M3.5; M3 decisions 102, 105):** the class numbers
  in the rapport (class result per question, "beste 10%/20%", histogram) counted every student of the
  jaarlaag with a score; since M3.5 only those of the exam's groups, as the card and the overview do.
  Numbers approved by the user on 2026-12-23: `docs/notes/M3.5-rapport-numbers.md`.
- **M3.5 M1 and m1 (done in M3.6; M3 decisions 108, 110):** the class results in the rapport follow the
  exam's groups, whatever the student's own jaarlaag, and such a student gets a rapport; the group name and
  the leeradvies come from the exam's own groups first.
- **Demo groups (user, 2026-12-23; answered in M3.7, M3 decision 118):** the groups were right; 1.2 showed every
  group that shared one schoolsoort, 1.3 no longer does.
- **Logo and watermark (M3.7, M3 decision 120):** the school's logo is shown only in Instellingen › School, on no
  rapport; the watermark is in the app, on the rapport and the rubric PDF, not on opdrachten. Since 1.3.0 the text
  there says so. Later choice: the logo on the rapport, the watermark on opdrachten (a template change, new goldens).
- **M3.7 n1:** the job "Draft release" does not wait for the policy job, so a tag run with a red licence or advisory
  check still makes a draft (`CI result` is red then). Adding `policy` to its `needs` closes it.
- **Badge cut off in Scores invoeren (M3.7):** in a window of about 1000 pixels wide (the smallest is 900) a
  longer badge such as HV101 is partly behind the "?" button.
- **Flaky watcher test on macOS (M1 close-out):**
  `watcher::tests::driver_reports_external_writes_but_not_own_writes` failed once on the macOS
  CI job of PR #20 (an extra `config.json` event) and passed on a rerun; the event timing on
  macOS (FSEvents) is the likely cause.
- **4b `ReadDirectoryChangesW` overflow:** revisit if colleagues report missed changes.
- **Disk grade cache (33b parts 2-4):** not needed after step 38's measurement; reopen if
  M-PERF-1 on a real copy is slow.
- **Review 1.0 n9:** each score save decrypts the year's groups of every vak
  (`rights/scores.rs`); milliseconds on a local copy, act only if it shows.
- **`maatwerk-cli`:** `typst compile` has no time limit; `render-serve` drops warnings in batch
  answers (developer tools only).

### Code health

- **M1.1 n4:** the demo hides Instellingen items by their Dutch group label (`'Gegevens'`); a
  flag on the item would survive a rename. **M1.1 n6:** the README PNGs are not optimised
  (1.2 MB for seven shots; no PNG tool in the project). **M1.1 n7:** `npm test` generates the
  `demo` fixture twice (`generate.test.mjs` and `demo.test.mjs`); a shared temp tree halves it.
- **M1.1 m1 rest:** the demo's PO rapport has no pre-render and shows the mock's placeholder
  PDF.
- **`u-*` utilities cleanup:** consolidate the `!important` one-declaration utilities into
  component classes.
- **Review 1.0 n62:** 144 Rust lines and about 320 TS lines over 100 columns.
- **53 m7:** files over ~500 lines, named in the review. **53 m8 rest:** search match rules untested. **53 n4:** the search redraw timer runs
  after leaving the tab.
- **53b m1:** Uitloggen over the editor waits up to 30 s for it to close. **53b m3:** the
  jaarlaag overview does not notice its cohort changing shape. **53b m6:** any score file that
  arrives through sync marks its author aanwezig, also an old one. **53b n4, n6, n7:** Instellingen
  usable while Opslaan runs; quitting drops unsaved Instellingen; tab scrolling keys in WebView2
  and WebKitGTK.
- **Older review minors (phase 1 and steps 13-52):** the backlog sections not struck through in
  `docs/archive/phase-2/backlog.md`. Step 53 worked through that list (archived STATE, step 53)
  without striking every item, so most are done. Re-check in the intake chat; carry over only
  what is still true.

Closed by step 56: the pixel-baseline items (decision 241 replaces them with ARIA snapshots).
Closed by M2.1: 56 m6 (the live procedures are in `docs/admin-procedures.md`).

## Decision log

Phase 3 decisions are in `PLAN.md` section 1 (archived with it at each close-out). Phase 1-2
decisions: `docs/archive/phase-1/PLAN.md` section 1 and `docs/archive/phase-2/PLAN-2.md`
section 1 (1-262).

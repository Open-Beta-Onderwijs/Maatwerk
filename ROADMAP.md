<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Roadmap (phase 3)

Maatwerk 1.0.0 shipped on 2026-12-18: the port of the Electron app (phase 1) and the redesign
up to 1.0 (phase 2) are done; their plans, decisions 1-262 and backlog are in `docs/archive/`.
Phase 3 works in milestones: a minor version with a theme, planned in Claude desktop, built
step by step (`PLAN.md`), released when the milestone ends. This file lives on: the milestone
table and the intake list. How work runs: `docs/process/README.md`.

## Milestones

| Milestone | Version | Theme                                         | Status                                                    |
| --------- | ------- | --------------------------------------------- | --------------------------------------------------------- |
| M1        | 1.1     | README and demo                               | done: 1.1.0 on 2026-12-20 (archive `docs/archive/M1/`)    |
| M2        | 1.2     | Second admin login                            | done: 1.2.0 on 2026-12-20 (archive `docs/archive/M2/`)    |
| M3        | 1.3     | Vakken (with the layout of M4)                | done: 1.3.0 on 2026-12-24 (archive `docs/archive/M3/`)    |
| M4        | -       | Layout of Leerlingen, Groepen and Toetsen     | merged into M3 (2026-12-20, M3 decision 31)               |
| M5        | 1.5     | Eindtermen and Doorlopende leerlijn           | current: planned 2026-12-25, steps M5.1-M5.11 (`PLAN.md`) |
| M6        | 1.6     | Beoordeling: taxonomies and grading schemes   | to plan                                                   |
| M7        | 1.7     | Exam composer                                 | to plan                                                   |
| M8        | 1.8     | Exam versions, answer sheets and scan grading | to plan                                                   |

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
  subcategories. Planned 2026-12-20/21 (`docs/archive/M3/PLAN.md` decisions 31-81, steps M3.1-M3.7): vakcodes from Bijlage VI,
  secties with vakken, combinations set per sectie, categories on Leerlingen, Groepen and Toetsen,
  groups per exam; includes M4.
- **M4 Layout of Leerlingen, Groepen and Toetsen (1.4):** today everything sorts by jaarlaag
  only. Sort by subcategory as well, and consider a separation by schoolsoort. Merged into M3
  on 2026-12-20 (M3 decision 31).
- **M5 Eindtermen and Doorlopende leerlijn (1.5):** two new Instellingen menus, changed by the
  sectievoorzitter and secretaris, read by docenten. **Eindtermen:** the domeinen and subdomeinen of
  the examenprogramma ship with the app; the sectie adds onderwerpen (suggestions from the syllabi)
  and own domeinen. **Doorlopende leerlijn:** which onderwerpen, per hoofdstuk, in which jaarlaag and
  periode. Both link to opdrachten and exam questions, with results per onderwerp in the
  Toetsoverzicht, the leerlingprofiel and the rapport. Also a new layout of Toets bewerken and Nieuwe
  toets with a Type per question (open, MC), and a yearly update list. Planned 2026-12-24/25
  (`PLAN.md` decisions 35-88). Later: onderwerpen on observaties and rubrics, opdracht suggestions per
  onderwerp, suggested onderwerpen for other vakken, the new examenprogramma's (first cohorts 2027 and
  2029).
- **M6 Beoordeling (1.6):** other taxonomies next to RTTI (for example OBIT and Bloom), and
  other grading schemes next to the N-term (for example cesuur, goed per punt, fout per punt,
  and two marks per student for mixed havo/vwo classes). Changes numbers: `/numbers-diff`
  throughout. Before the composer, so questions can carry any taxonomy. M5 leaves
  greyed places for OBIT, Bloom, Geen and Cesuur in Nieuwe toets and Toets bewerken (M5 decisions 61, 138).
  Nieuwe poging ("Poging toevoegen") gets an option for another cijferbepaling, such as Cesuur, for that poging;
  the taxonomie is the same for all pogingen of an exam (user, 2026-12-26).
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
into milestones. M3 close-out triage (user, 2026-12-24): the four items marked _Step M5.1_ go into
that maintenance step; everything else stays open for later.

### Features and requests

- **Splitting a shared list of vmbo-gl and vmbo-tl (M5.5; proposed by Claude, not decided):** the core can do it (M5
  decisions 109, 121), but no screen offers it.
- **An onderwerp or own domein back from the archive (M5.5; proposed by Claude, not decided):** no screen shows the
  archive. Now only loading the suggestion or copying again brings one back.
- **New wiskunde vmbo in the catalogue (user, 2026-12-25; M5 decision 81):** vakcode 1156, Staatscourant
  2026, 33642, first exams in 2029. The first update of the examenprogramma catalogue after M5.2;
  **must ship before August 2027**. SLO keeps the new programmes in `slonl/curriculum-fo`, in another
  format than the current ones, so the generator needs a second reader.
- **Scoretabel of the rapport: "—" for a vraag nobody has a score for (user, 2026-12-27; M5 decision 170):** now it says
  "0,0 / 4 (0%)". The block Onderwerpen says "—" already. Changes a number that exists and the goldens that show it, so a
  separate change.
- **The rapporten of a whole jaarlaag at once (review M5.10 m1):** the block Onderwerpen calculates the averages of the class again for
  every student, in the window itself. A class takes 0,05 s, 180 students 0,6 s, 600 students 9 s. One call for all students in
  `maatwerk-grades`, without another number; needs the user's OK for the function.
- **Three archived onderwerpen with one name in a list (review M5.10 m2):** at three places in the list and none still offered, they stay three
  lines, although the name decides (M5 decision 158). Joining them changes a number in that rare case, so the user decides.
- **The speed of the tab Onderwerpen on a large folder (review M5.10 m4):** first `maatwerk-cli encrypt` has to write the version of the data
  folder into `config.json` (it writes 4) and `tools/perf/measure.mjs` has to look for `.login-group[data-group]`.
- **Dark mode design run (user, 2026-12-10):** a Claude Design run for the score modals
  (Scores invoeren for toetsen and PO's) in dark mode.
- **26-28 m7:** "Vergelijken" (OneDrive conflict copy) and "Toets openen" behind board 12 need
  features behind them.
- **D11 (P3):** image changes in an opdracht folder are not watched (`deleteImages` sends no
  change event).

### Platform, release and dependencies

- **X-03 Tauri 3** once 3.0 and its plugins are stable.
- **X-11 rest: installer and updater**, and signing itself once the user has the certificates
  (CI is signing-ready since 55a).
- **Dependencies (55a.2):** tauri-specta rc.30 / specta rc.29 (every `Option` field becomes
  optional in the bindings: UI-wide null handling); TypeScript 7 once typescript-eslint supports
  it; the two quick-xml advisories ignored in `deny.toml` (decision 214); the zbus advisory
  ignored there until tauri-plugin-opener asks for zbus 6.9.0 (M5 decision 157); cross-spawn 7.0.6
  (dev-only, via eslint; see the next item). _Candidate for a small maintenance step._
- _Step M5.1._ **cross-spawn update (M3.3, user 2026-12-23):** development-only, 7.0.0-7.1.0 has
  GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh and GHSA-w3gc-668g-rf8f; a fix is available through
  `npm audit fix`.
- **Manual tests not run:** for 1.0, Linux M-LNX-1 to 6 and M-AI-12 (AI CLIs started from
  Finder or the Linux desktop); for 1.2, M-PIN-8 and M-SYNC-7 (two admins on two PCs).
- **32 real CLIs:** Codex, Gemini CLI, Antigravity and Copilot CLI are untested against the real
  programs (ADR-0009 _verify_ rows); they carry the "bèta" tag.
- **WebKit on Windows (38, 23):** three projectgroepen drag-and-drop tests fail locally under
  `--project webkit` (Playwright `dragTo`); CI runs WebKit on Linux and macOS. Under load one to three tests in a full run time out: the browser gives
  the page no animation frames until the next input (M5.8, `docs/archive/M5/state/M5.8.md`, Gotchas). Look again after a Playwright update.

### Robustness and performance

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
- _Step M5.1._ **M3.7 n1:** the job "Draft release" does not wait for the policy job, so a tag run with a red licence or advisory
  check still makes a draft (`CI result` is red then). Adding `policy` to its `needs` closes it.
- _Step M5.1._ **Badge cut off in Scores invoeren (M3.7):** in a window of about 1000 pixels wide (the smallest is 900) a
  longer badge such as HV101 is partly behind the "?" button.
- _Step M5.1._ **Flaky watcher test on macOS (M1 close-out):**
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
- **M5.7 m4 rest:** `showExamEditor` (`ui/src/modals/toets-edit.ts`) is one function of about 400 lines for three windows; what a
  save writes is out of it (`exam-edit.ts`). **M5.7 n4:** a question with `type: "mc"` and no valid `opties` shows as Open vraag and
  cannot be put right by choosing that; an exam with more than 20 runs of questions gets the last label more than once at a change.
- **M5.8 m3 (with the first examenprogramma that replaces another):** a linked subdomein of the old programme shows on an opdracht as "van een
  andere sectie", without ✕. Decide that by the vak of the id. **M5.8 n1:** a click on an onderwerp in Instellingen › Eindtermen reads the exams
  twice. **M5.8 n2:** when a list does not open, the filter Periode counts its opdrachten as "Zonder periode" and does not say so.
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
Closed by M3: 55b.1 (raw error text in the UI), fewer CI runs per release (first used by the tag
`v1.3.0`), M3.4 M2 and M3.5 M1 and m1 (the class results in the rapport), the demo groups.
Dropped at the M3 close-out (user, 2026-12-24): the logo on the rapport and the watermark on
opdrachten; they stay where they are (M3 decision 120).

## Decision log

Phase 3 decisions are in `PLAN.md` section 1 (archived with it at each close-out). Phase 1-2
decisions: `docs/archive/phase-1/PLAN.md` section 1 and `docs/archive/phase-2/PLAN-2.md`
section 1 (1-262).

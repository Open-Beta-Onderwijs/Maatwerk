<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Roadmap (phase 3)

Maatwerk 1.0.0 shipped on 2026-12-18: the port of the Electron app (phase 1) and the redesign
up to 1.0 (phase 2) are done; their plans, decisions 1-262 and backlog are in `docs/archive/`.
Phase 3 works in milestones: a minor version with a theme, planned in Claude desktop, built
step by step (`PLAN.md`), released when the milestone ends. This file lives on: the milestone
table and the intake list. How work runs: `docs/process/README.md`.

## Milestones

| Milestone | Version | Theme                                                       | Status                                                 |
| --------- | ------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| M1        | 1.1     | README and demo                                             | done: 1.1.0 on 2026-12-20 (archive `docs/archive/M1/`) |
| M2        | 1.2     | Second admin login                                          | done: 1.2.0 on 2026-12-20 (archive `docs/archive/M2/`) |
| M3        | 1.3     | Vakken (with the layout of M4)                              | done: 1.3.0 on 2026-12-24 (archive `docs/archive/M3/`) |
| M4        | -       | Layout of Leerlingen, Groepen and Toetsen                   | merged into M3 (2026-12-20, M3 decision 31)            |
| M5        | 1.5     | Eindtermen and Doorlopende leerlijn                         | done: 1.5.0 on 2026-12-28 (archive `docs/archive/M5/`) |
| M6        | 1.6     | Beoordeling: taxonomies and grading schemes                 | done: 1.6.0 on 2027-01-02 (archive `docs/archive/M6/`) |
| M7        | 1.7     | Observaties and Onderwerpen together                        | current: `PLAN.md`, M7.1 is next                       |
| M8        | 1.8     | Opmerkingen on questions and exams                          | planned: `FUTURE_PLAN.md`, until M7 is closed out      |
| M9        | 1.9     | Across vakken: leerlijn, Andere vakken, profielkeuzerapport | planned: `FUTURE_PLAN.md`, until M8 is closed out      |
| M10       | 1.10    | Periode- and jaarrapporten                                  | to plan                                                |
| M11       | 1.11    | Jaarovergang, new school and help                           | to plan; ships before 2027-08-01                       |
| M12       | 1.12    | Opdrachten editor                                           | to plan                                                |
| M13       | 1.13    | Exam composer (was M7)                                      | to plan                                                |
| M14       | 1.14    | Exam versions, answer sheets and scan grading (was M8)      | to plan                                                |
| M15       | 1.15    | Data dashboard over all secties                             | to plan                                                |

Order set in the intake chat of 2026-12-19 (`docs/archive/M1/PLAN.md` decision 20). M7-M12 and M15 were
added on 2026-12-28 and the old M7 and M8 became M13 and M14 (M5 decision 177); older documents use the old numbers. Each
milestone's details are worked out in its own planning chat; the scopes below are the user's
starting points.

### Milestone scopes (M2-M15)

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
  (`docs/archive/M5/PLAN.md` decisions 35-205, steps M5.1-M5.12). Later: onderwerpen on observaties and opdrachten by
  onderwerp score (M7), onderwerpen on rubrics, suggested onderwerpen for other vakken, the new examenprogramma's (first cohorts 2027 and
  2029).
- **M6 Beoordeling (1.6):** other taxonomies next to RTTI (for example OBIT and Bloom), and
  other grading schemes next to the N-term (for example cesuur, goed per punt, fout per punt,
  and two marks per student for mixed havo/vwo classes). Changes numbers: `/numbers-diff`
  throughout. Before the composer, so questions can carry any taxonomy. M5 leaves
  greyed places for OBIT, Bloom, Geen and Cesuur in Nieuwe toets and Toets bewerken (M5 decisions 61, 138).
  Nieuwe poging ("Poging toevoegen") gets an option for another cijferbepaling, such as Cesuur, for that poging;
  the taxonomie is the same for all pogingen of an exam (user, 2026-12-26).
  The RTTI tabs and graphs everywhere follow the taxonomy of the toets (user, 2026-12-28). A sectie will usually
  choose one for all its toetsen. Where toetsen with different taxonomies meet: never one average over two
  taxonomies; a view shows one at a time, with a switch when there are more. Which one shows first is for the planning.
  Done 2027-01-02 (`docs/archive/M6/PLAN.md` decisions 33-103, steps M6.1-M6.5).
- **M7 Observaties and Onderwerpen together (1.7):** with onderwerpen in place, an observatie is about a skill that does
  not belong to one onderwerp. Changes the data format. Planned 2026-12-29 (`PLAN.md`, steps M7.1-M7.4); where the plan
  differs from the points below, the plan wins.
  - Every observatie gets one of four categories: Gedragsobservaties (homework, attitude in class), Basisvaardigheden
    (lezen, schrijven, rekenen), Metacognitieve vaardigheden (not checking whether the question is answered, not seeing
    that 1000 km/h is too fast for a runner) and Vakspecifieke overkoepelende vaardigheden (significantie,
    rekenfouten). What happens to the existing observaties is for the planning.
  - An optional link from an observatie to an onderwerp, for example significantie to the Vaardigheden of natuurkunde.
  - The demo: once opdrachten can be assigned by onderwerp score, replace the few observaties about an onderwerp that it still has by
    onderwerpen, and link their opdrachten to the onderwerp (M5 decision 184).
  - Archiving: an observatie in use cannot be deleted, but can go to the archive. The archive is an extra filter.
  - Scores invoeren shows the emoji and the name, slanted like the rubric categories of a PO; now only the emoji.
  - The tabs Onderwerpen and Observaties of the overviews become one, also showing observaties with a linked
    onderwerp. The groepsoverzicht has no tab Onderwerpen yet, so its results are new numbers.
  - Opdrachten assigned by result: "Onderwerp onder … %" next to "Cijfer onder …".
- **M8 Opmerkingen on questions and exams (1.8):** a teacher writes a remark or note about one student: on the exam as a
  whole, or on a specific question. It is a note for the teacher, or from the teacher to the student: a checkbox decides
  whether the student sees it, on the rapport. Berichten stay what they are, communication between teachers about exams
  and PO's (user, 2026-12-28, M5 decision 180). A PO gets one per leerling, and every teacher of the vak can read a note that
  is not shown to the student. Changes the data format and the rapport. Planned 2026-12-30 (`FUTURE_PLAN.md`, steps M8.1-M8.3).
- **M9 Across vakken (1.9):** planned 2026-12-30 (`FUTURE_PLAN.md`, steps M9.1-M9.5; the design round is done). Where the plan differs from the points
  below, the plan wins: the profielkeuzerapport is built on an advice per vak, by criteria of the sectie.
  - **Leerlijn between secties:** a preferred order between onderwerpen of different vakken: Differentiëren (wiskunde B)
    after Snelheid bepalen met raaklijn (natuurkunde), Krachten (natuurkunde) after Goniometrische functies (wiskunde B).
    How is open; a sectie reads only its own lists now.
  - **Leerling overview, tab Andere vakken:** graphs of the averages of the current year per vak, which open to the
    exam results (grades), never points; also onderwerpen, observaties and shared observaties (user, 2026-12-28).
    The admin gets a switch for it. This changes a privacy rule: a teacher never reads the scores of another vak
    (`docs/reference/rights.md`, ADR-0006). The core has to give out only these results, not the score files, and the
    school may have to approve, so ask early.
  - **Profielkeuzerapport:** a report per student for the choice of a profiel, over the vakken (user, 2026-12-28, M5
    decision 181). For the planning: what is in it, for which jaarlagen and schoolsoorten, who makes it, and whether it
    follows the same limits as Andere vakken (averages and exam results, no points).
- **M10 Periode- and jaarrapporten (1.10):** the sectievoorzitter or secretaris makes a report over a periode or a year,
  with chosen graphs and own text. After M6 and M7, so it shows their results.
- **M11 Jaarovergang, new school and help (1.11):** wizards Jaarovergang and Opzetten nieuwe school for the admins, a
  Rondleiding for new users, and FAQ / Help in the user menu. With the new wiskunde vmbo and the window "Nieuw examenprogramma" from the intake. **Ships before
  2027-08-01,** the start of the next school year; if it gets late, it moves forward in the order.
  The wizard Jaarovergang follows the rule of M6 decisions 52 and 92: a new mixed klas is refused outside the allowed mixes, also when last year had one (M6.3 e).
- **M12 Opdrachten editor (1.12):** right before the composer, which uses the same editor.
  - `lib.typ`: a few more standard Typst modules, three more styles for the existing blocks (a sectie chooses), Goed-,
    Fout- and Deels-blokken, and an own module for simple plots of functions (wiskunde). An opdracht with a changed
    copy of `lib.typ` does not get these by itself (ADR-0002).
  - A mode that swaps the code editor for a simple WYSIWYG editor; the PDF view stays. After the blocks, which it has
    to know. The riskiest item: start with a trial, and keep Typst code it cannot show intact as a code block.
- **M13 Exam composer (1.13):** compose exam questions and whole exams with the existing editor.
  Questions carry metadata (points, taxonomy level, onderwerp from M5, and more), so an exam
  is imported into the grading part automatically. Design in its planning chat.
- **M14 Exam versions, answer sheets and scan grading (1.14):** multiple-choice questions
  shuffled into versions; an answer sheet printed per student by name; students answer on
  paper; the scanned PDF is graded by Maatwerk. Open questions stay graded by hand. Makes
  diagnostic exams (multiple choice only) possible, for students' insight into where they
  stand. Design in its planning chat.
- **M15 Data dashboard (1.15):** data analysis over all secties and vakken, probably with its own login. Builds on the
  rights of M9.

## Intake

Open items with their phase 2 ids. Sources: the "After 1.0" and "User requests" lists of
`docs/archive/phase-2/backlog.md` (curated in step 55), the reviews of steps 53, 53b and 1.0,
the old roadmap (`docs/archive/phase-2/ROADMAP.md` section 4), and the steps since. The user went through the
list on 2026-12-29 (M5 close-out) and again on 2027-01-02 (M6 close-out). An id in front of an item (_M7.1._, _M12._) says where it goes; an item without one is
for later, without a milestone.

### Features and requests

- _M7.2._ **An onderwerp or own domein back from the archive (M5.5):** no screen shows the archive. Now only loading the suggestion or
  copying again brings one back.
- _M11._ **New wiskunde vmbo in the catalogue (user, 2026-12-25; M5 decision 81):** vakcode 1156, Staatscourant
  2026, 33642, first exams in 2029. The first update of the examenprogramma catalogue after M5.2;
  **must ship before August 2027**, so its work starts early, before the rest of M11. SLO keeps the new programmes in
  `slonl/curriculum-fo`, in another format than the current ones, so the generator needs a second reader.
- _M11._ **A window "Nieuw examenprogramma" (user, 2026-12-30):** a new programme starts without onderwerpen and with an
  empty leerlijn, and "Kopieer onderwerpen van…" refuses the own list (`eindtermen/wijzig.rs`). The window shows which subdomeinen are added, changed and removed, and
  carries the onderwerpen and the leerlijn over, while the old cohorts keep theirs. First needed for wiskunde vmbo (1156). With it M5.8 m3 (below).
- _M7.1._ **A change inside a shipped programme is silent (found 2026-12-30):** a subdomein that is added or changed under the same programme id gives no badge and holds for every
  cohort at once; one that is removed (confirmed in `VERDWENEN`) turns links to it into "Onbekend onderwerp", also in old years. So a real change needs a new programme with `vanaf` and `tm`;
  `docs/process/yearly-update.md` should say so.
- _M12._ **D11 (P3):** image changes in an opdracht folder are not watched (`deleteImages` sends no
  change event).
- _M12._ **8b "jumps after an error":** preview clicks and cursor sync do nothing while the last compile
  failed; needs the last good source kept and its offsets mapped onto the edited text (L).
- **Splitting a shared list of vmbo-gl and vmbo-tl (M5.5):** the core can do it (M5
  decisions 109, 121), but no screen offers it.
- **The place of three archived onderwerpen with one name (review M5.11 m1; M5 decision 190):** when the first two have the same place, the one line stands there and
  not at the place of the last one (M5 decision 186), so its points count in another subdomein. The first loop of `voegGelijke`
  (`ui/src/domain/onderwerp-keuze.ts`); the cases are in `docs/archive/M5/notes/M5.11-numbers.md`.
- _M7.1._ **Overlapping badges under the RTTI-verloop (user, 2026-12-31):** with many toetsen (seen with 18) the badges under the graph overlap
  (`ui/src/overview/rtti-line.ts`, Toetsoverzicht and groepsoverzicht). The user's solution: stack them vertically when it is so crowded that they overlap.
- **Dark mode design run (user, 2026-12-10):** a Claude Design run for the score modals
  (Scores invoeren for toetsen and PO's) in dark mode.
- **26-28 m7:** "Vergelijken" (OneDrive conflict copy) and "Toets openen" behind board 12 need
  features behind them.
- _M7.1._ **Which taxonomie still has texts (review M6.5 m4):** an own vak with uitleg or leeradvies keeps its code, and the message names only the klas ("klas 1"). Since 1.6 the
  texts can be of RTTI, OBIT or Bloom; say "OBIT klas 1". `uitleg` of `VakUse` in `locks/school.rs`, the mock and `vak-catalogue.ts`.
- _M7.4._ **The rapport of a PO (seen on 2027-01-02, M6.5 d):** a projectgroep without a name gives the heading "Projectgroep Projectgroep 3", and a category
  name of two lines touches the next row of the Scoretabel. Both are of before 1.6; a fix changes the PO goldens.
- _M7.1._ **The explanation at "Puntentotaal" names only the N-term (M6.3, known):** "… waaruit het cijfer berekend wordt, met de N-term", also when the toets has another
  cijferbepaling (`ui/src/modals/toets-edit-total.ts`).
- _M7.4._ **"1 / 1 punten" on the rapport (review M6.1 n3):** `crates/maatwerk-core/assets/templates/rapport.typ`, for a toets of one point in all.

### Platform, release and dependencies

- **Dependencies (55a.2),** looked at on 2026-12-31 (M6.1 h); look again at the next maintenance step:
  - tauri-specta stays at rc.26 (newest rc.30, specta rc.29, still no stable release): every `Option` field becomes optional in the
    bindings, so null handling changes all over the UI. Wait for 2.0.0.
  - TypeScript stays at 6.0 (newest 7.1.2): typescript-eslint 8.79 supports it only below 6.1.
  - The two quick-xml advisories stay ignored in `deny.toml` (decision 214): typst 0.15.1, hayagriva 0.10.1 and citationberg 0.7.0 are the newest and
    still ask for quick-xml 0.38. Look at every typst update.
- **X-03 Tauri 3** once 3.0 and its plugins are stable.
- **X-11 rest: installer and updater**, and signing itself once the user has the certificates
  (CI is signing-ready since 55a).
- **Manual tests not run:** for 1.0, Linux M-LNX-1 to 6 and M-AI-12 (AI CLIs started from
  Finder or the Linux desktop); for 1.2, M-PIN-8 and M-SYNC-7 (two admins on two PCs); for 1.5, M-DEMO-1 and 2 (after the release),
  M-SYNC-8 and 9 (two PCs), M-TOE-16 and M-OPD-13 (1.3 next to 1.5) (user, 2026-12-31). The user's "Tests are OK" covers the other
  tests of M5 (M5 decision 203).
- **Manual tests of 1.6, no result reported** (the user said on 2027-01-02, before the release, that they would run them later): of M6.1 M-TOE-29 to 32 and
  M-BEH-5; of M6.2 M-TOE-33; of M6.3 M-TOE-34 to 37 and M-GRP-7; of M6.4 M-TOE-38 to 41, M-GRP-8, M-LLN-12 and M-CARD-6; of M6.5 M-TOE-42 to 45, M-TAX-1
  to 3, M-DEMO-3 and M-SYNC-10. The ten that matter most are at the top of `docs/manual-test.md`.
- **32 real CLIs:** Codex, Gemini CLI, Antigravity and Copilot CLI are untested against the real
  programs (ADR-0009 _verify_ rows); they carry the "bèta" tag.
- **WebKit on Windows (38, 23):** three projectgroepen drag-and-drop tests fail locally under
  `--project webkit` (Playwright `dragTo`); CI runs WebKit on Linux and macOS. Under load one to three tests in a full run time out: the browser gives
  the page no animation frames until the next input (M5.8, `docs/archive/M5/state/M5.8.md`, Gotchas). Look again after a Playwright update.

### Robustness and performance

- _M7.3._ **`createGroupGrid` is one function of more than 500 lines (M6.3 n3):** `ui/src/screens/scores/group-grid.ts` holds saving, the changes of colleagues, cursors,
  overwriting and the menu. Split it when it changes again.
- **One damaged mark of two (M6.3 m2):** the windows show the whole norm as damaged, and choosing again starts both levels anew. The grade rules do keep the good
  one. Only for a file that was damaged outside the app.
- _M7.3._ **The CSV of a toets with a student in two groepen (M6.3):** the rows "Alle groepen" count that student twice, as before.
- **The first visit of Opdrachten and Instellingen (measured 2026-12-31, M6.1 j):** on a large folder 118 to 153 ms for Opdrachten (133 opdrachten with
  onderwerpen) and about 0,5 s for Instellingen as the admin; the budget is 100 ms. Later visits of Opdrachten are within it. Neither is profiled (`docs/perf.md`,
  "Onderwerpen and combinations").

- **The average of a student with two vakken of one sectie at different levels (review M6.2 M1, the rest):** `StudentNumbers.average` and the trend over
  both vakken together take one level for every toets, because `year_average_at` and `trend_at` (`maatwerk-grades`) take one. Each toets, the bars and
  the average per vak (`byVak`) have the right mark. Rare; accepted for now (M6 decision 93).

### Code health

- _M7.1._ **Two tests read a note of M6 (M6 close-out):** `taxonomie.test.ts` and `norm-keuze.test.ts` in `ui/tests/domain/` take their expected texts and grades from
  `docs/notes/M6-tooltips.md`, so that note could not go to the archive. Give the tests their own table, name the note by its file name in `taxonomie.ts` and
  `norm-voorbeeld.ts`, and move it to `docs/archive/M6/notes/`.
- **The short words in an older Safari (review M6.4 m1):** fixed, but never tried in a Safari before 17.4 (M-MAC-7): "onv." in a narrow card and the level under a bar of the
  Cijferverloop.
- _M7.1, only if it changes this code._ **M6.2 n1:** `compute()` in `crates/maatwerk-core/src/numbers/compute.rs` is some 340 lines; split it in students, per vak and groups.
- _M7.1._ **An edit while Taxonomieën saves for another vak (found by reading, M6.1):** `andereVak` in `ui/src/screens/instellingen/taxonomieen.ts` saves and
  then loads the other vak; what is typed in between is lost. Make the fields inert there too, as `settings-menu.ts` does since M6.1.
- _M11._ **M5.8 m3 (with the first examenprogramma that replaces another):** a linked subdomein of the old programme shows on an opdracht as "van een
  andere sectie", without ✕. Decide that by the vak of the id.
- _M7.2._ **M5.8 n1:** a click on an onderwerp in Instellingen › Eindtermen reads the exams twice.
- **M5.8 n2:** when a list does not open, the filter Periode counts its opdrachten as "Zonder periode" and does not say so.
- **53b m1:** Uitloggen over the editor waits up to 30 s for it to close. **53b m3:** the
  jaarlaag overview does not notice its cohort changing shape. **53b m6:** any score file that
  arrives through sync marks its author aanwezig, also an old one. **53b n7:** tab scrolling keys in WebView2
  and WebKitGTK.

### Closed and dropped

Closed by step 56: the pixel-baseline items (decision 241 replaces them with ARIA snapshots).
Closed by M2.1: 56 m6 (the live procedures are in `docs/admin-procedures.md`).
Closed by M3: 55b.1 (raw error text in the UI), fewer CI runs per release (first used by the tag
`v1.3.0`), M3.4 M2 and M3.5 M1 and m1 (the class results in the rapport), the demo groups.
Closed by M5: M5.1 did the cross-spawn update, M3.7 n1 (the draft release waits for the policy job), the badge in Scores invoeren and the
flaky watcher test on macOS; M5.11 did the "—" in the Scoretabel, the rapporten of a whole jaarlaag (review M5.10 m1) and the archived
onderwerpen with one name (review M5.10 m2, except the case of review M5.11 m1).
Closed by M6: M6.1 did the dashed lines of the RTTI-verloop and "1 punt" (M5 decision 200), the tooltip of an overwritten grade in the
Toetsoverzicht and by keyboard (review M5.12 n3 and m1), the error toast over Opslaan, M3.2 n5, M3.3 n1, 53b n4 and n6 (checked in the app), M1.1 n4
and the comments that name the notes of M5; the advisories of zbus (the exception in `deny.toml` is gone); `maatwerk-cli encrypt` and the measuring tools; the time of the tab Onderwerpen; the older review minors
of phases 1 and 2 (the list: `docs/archive/M6/notes/M6.1-old-minors.md`). M6.5 did M1.1 m1 (a sample rapport for a PO in the demo) and n7 (the node tests
make the `demo` fixture once; the Vitest test of its results makes its own). M6.3 did M5.7 m4 (`showExamEditor` is split) and M5.7 n4 (a meerkeuzevraag without
valid opties, more than 20 opgaven). M6.2 did 54a n6 (`berichten-gelezen` of a removed gebruiker).
Dropped at the M3 close-out (user, 2026-12-24): the logo on the rapport and the watermark on
opdrachten; they stay where they are (M3 decision 120).

## Parked notes

Small points that are not worth a step of their own (user, 2026-12-29). **The rule:** when a milestone or step is planned, go through
this list. A note whose code the milestone changes anyway is done with it; the others stay parked. Each note starts
with the code it touches; take a note out once it is done.

- `crates/maatwerk-core/src/watcher/`: **4b `ReadDirectoryChangesW` overflow:** changes are missed when the watch buffer of Windows
  overflows. Also look when colleagues report missed changes.
- `crates/maatwerk-core/src/numbers/`, `ui/src/store/`: **33b parts 2-4, a grade cache on disk:** not needed after step 38's
  measurement. Reopen if M-PERF-1 on a real copy is slow.
- `crates/maatwerk-core/src/renumber.rs`, `locks/school.rs`: **M3.3 m4:** a change of vakken or combinations reads every year's files three
  times. Measured in M6.1: 0,2 s for the list and 0,4 s for saving, with three school years (`docs/perf.md`).
- `crates/maatwerk-core/src/rights/scores.rs`: **review 1.0 n9:** each score save decrypts the year's groups of every vak; milliseconds on a
  local copy.
- `crates/maatwerk-cli/`: `typst compile` has no time limit, and `render-serve` drops warnings in batch answers (developer tools only).
- `ui/e2e/readme-shots.spec.ts` and its images: **M1.1 n6:** the README PNGs are not optimised (there is no PNG tool in the project).
- Any Rust or TS file: **review 1.0 n62:** lines over 100 columns (144 in Rust and about 320 in TS at 1.0).
- `crates/maatwerk-core/assets/fonts/`: **5a emoji font:** Noto Color Emoji is still the first version we bundled. A newer one adds emoji and can change how
  the icons of observaties look, in the app and in the rapport.
- `ui/src/components/dialog.ts` (`growWithContent`), `ui/src/styles/berichten-placement.css`: **53b n8:** Scores invoeren stays wider after its
  Berichten panel closes.
- `ui/src/styles/`: **`u-*` utilities:** move the `!important` one-declaration utilities into component classes.
- Any file over about 500 lines: **53 m7:** split it when it is worked on; the review of step 53 names the first ones.
- _M7.2._ The search of the tabs (`ui/src/screens/cards/search.ts`, `ui/src/shell/filter-bar.ts`): **53 m8 rest:** the match rules are not all
  tested. **53 n4:** the redraw timer still runs after leaving the tab.

## Decision log

Phase 3 decisions are in `PLAN.md` section 1 (archived with it at each close-out). Phase 1-2
decisions: `docs/archive/phase-1/PLAN.md` section 1 and `docs/archive/phase-2/PLAN-2.md`
section 1 (1-262).

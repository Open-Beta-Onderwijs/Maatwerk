<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-31 (M6.2, stop 2 open)
Branch: `step/M6.2-rules-and-data`

Phases 1-2, M1, M2, M3 and M5 are history: `docs/archive/` (`README.md` says what is where).

Current step: M6.2. M6.1 is done ([its STATE](archive/M6/state/M6.1.md), [review](reviews/M6.1.md)), PR 51 is merged (c31ab228, tag `step-M6.1`). M5 is released (1.5.0, 2026-12-28) and closed out (tag `closeout-M5`).

M7, M8 and M9 are planned ahead (2026-12-29 and 30) in `FUTURE_PLAN.md`. Do not start them: the M6 close-out moves M7 into `PLAN.md`, the M7 close-out M8,
the M8 close-out M9. The design round of M9 is done.

## M6.2 Rules and data

Plan: `PLAN.md`, "M6.2 Rules and data". `origin/main` with M6.1 is merged into the branch (870283fa).

**Baseline** (2026-12-31): the full local gate passed at `0b5c8f32`, the last commit with code of M6.1.

**Done**

- A subagent does not wait for CI any more (user, 2026-12-31): `docs/process/remote-session.md`.
- Stop 1, the note [M6.2-rules.md](notes/M6.2-rules.md): the open rules with examples and the exact data format. The approved table of `PLAN.md` came out the
  same. **Approved by the user, 2026-12-31:** answer a on all 18 questions (M6 decisions 71 to 88).

- **A student in two groepen of one toets, for M6.3** (user, 2026-12-31, corrected): the app does not refuse it. The rows always show and use the same
  scores and overwritten grades, or one is greyed out with a message (M6 decision 90; `PLAN.md`, M6.3 g).
- **After "Halfway"** (user, 2026-12-31): the second half (d to g, step-finish, opening the PR) follows straight away, without an OK. Stop 2 stays: the
  user's explicit OK on `docs/notes/M6.2-numbers.md` before the merge.

- **a. The data format** (b52236bb version 1.6.0, d512ca71): taxonomie, `niveau`, `norm`, two marks and the two fields of decision 88, read and checked;
  schemas, `types.ts`, mock, `data-files-v3.md`, `rights.md`. The guard is in `maatwerk-core/src/beoordeling.rs`. New fixture `beoordeling`
  (`tools/fixtures/beoordeling.mjs`); the three existing ones are unchanged.
- **b. Gegevenscontrole** (9b7f0b60): `validate/beoordeling.rs`, with note 54a n6.
- **c. Levels as a list:** first the rebuild with RTTI (`niveaus.rs`), then OBIT, Bloom and Geen and the pooling per taxonomie
  (`crates/maatwerk-grades/tests/niveaus.rs`). No golden changed. The old and the new WebAssembly gave the same text on 61321 calls over the
  synthetic fixtures, except that a PO now also has an empty `niveaus`.

- **d. The cijferbepaling** (72382fef split of `grade.rs`, 762f01a7): `calc_grade` takes a `Norm`; `norm_info` ("Voldoende vanaf", the points of a
  percentage, the lowest and highest cijfer) and `norm_graph` for M6.3. Tests: `crates/maatwerk-grades/tests/cijferbepaling.rs`.
- **e. Two marks:** `Results.cijfers`, `grade_at`, and `_at` forms of the best poging, the average and the trend; the levels of a student in
  `groups.rs`. Every example of the note is a test in `crates/maatwerk-grades/tests/twee_cijfers.rs`, with the same numbers.

- **f. The numbers of the lists** (03c64c8e): `numbers/niveaus.rs` gives the averages and statistics per level (`perNiveau`), only in a year with a toets with
  two marks; WebAssembly, the UI types (`ui/src/domain/cijfer-niveaus.ts`) and the mock follow. New golden `numbers-beoordeling`; the existing ones did
  not change. Speed: `docs/perf.md`, no clear difference.
- **g. The rules on paper:** `grade-rules.md` rules 39 to 46, and M-TOE-33 in `docs/manual-test.md` (8a25b9d3).
- **Small vakken** (user, 2026-12-31, M6 decision 92): Groep bewerken refuses a new mixed havo/vwo class in klas 4 and higher, small vakken too; an existing
  class stays and keeps its warning (M6.3 e).
- **Stop 2, the note** [M6.2-numbers.md](notes/M6.2-numbers.md): written; the choices below that decide a number are in its part 3. **Waits for the user's OK, before the merge.**

**Provisional choices by Claude in d to g** (to confirm by the user; Claude recommends to keep them all)

1. **The ordinary fields hold the mark of the lower level** (of a student: their first level); `perNiveau` holds both.
2. **The SE average stays one number.** A SE-toets with two marks counts there with the lower mark that the student has, by the classes of that school year
   (M6 decision 80).
3. **A class whose schoolsoort has no known level** (an own schoolsoort): the student's own schoolsoort decides.
4. **A student without any level** gets averages for the levels of the toetsen with two marks, at most the two highest.
5. **The observaties of the Verzamelkaart** come from the highest level that has a cijfer.
6. **The graph of the tooltip:** a point per half punt, at most 400 steps, not rounded; the lowest and highest cijfer are without bonus.
7. **A student's overwritten grade that has both `apart` and `cijfer`** in the file: `apart` counts.
8. **A student with two vakken of one sectie at different levels:** the average over both vakken together takes one level for all toetsen; each toets and
   the average per vak have the right one (review M6.2 M1; `ROADMAP.md` intake).

**Choices by Claude in a to c, approved by the user (2026-12-31, M6 decision 91)**

- **The changelog has a section 1.6.0** dated 31 december 2026, because a test asks for one; text and date are settled in M6.5.
- **Mixes (decision 52):** any vmbo level with havo is vmbo/havo, allowed up to klas 2; mixes within vmbo are allowed in every klas; three levels never.
- **A value finer than its field** (a cesuur that is not whole, more than one decimal) is a warning "buiten de grenzen"; it still counts.
- **Unknown taxonomie or level is a warning, a damaged norm an error.** The core does not refuse to write a damaged norm; Gegevenscontrole reports it.
- **`voor` in "Cijfer onder" on a toets with one mark** gives no warning yet (M6.5 c).
- **A `school.json` that lost its version:** a toets that cannot be read then counts as one that needs 1.6.0, the safe side.
- **The taxonomie of a sectie** follows a vak whose code is renamed and goes with a removed vak.
- **"heeft nog RTTI-uitleg"** is also said for OBIT and Bloom texts of an own vak, until M6.4 renames the page.
- **The RTTI calls of the screens** (`pooledRtti`, `rttiByGradeGroup`, `rapportTotals`) take RTTI toetsen only; a toets with another taxonomie shows NVT there
  until M6.4. The new calls give a list per taxonomie, and leave out a taxonomie in which nothing was measured.

**Gotchas**

- The JSON of a result has `niveaus` only without RTTI: `ui/tests/domain/grades.test.ts` compares whole results with the goldens. Read levels with
  `niveausOf` (`ui/src/domain/grades.ts`).
- `Niveau` (vmbo, havo, vwo) is the level of a mark; `niveaus.rs` and `Question.niveau` are the levels of a taxonomie.
- `tools/check-spdx.sh` takes more than two minutes: run it in the background.

**Next action:** the user's OK on `docs/notes/M6.2-numbers.md` (stop 2), then the user merges the PR; then `/next-step` for M6.3.

## Open questions

- **Manual tests not run** (user, 2026-12-31): M-SYNC-8, M-SYNC-9, M-TOE-16, M-OPD-13, M-DEMO-1 and M-DEMO-2 (`docs/manual-test.md`). They stay open; the
  list is in the `ROADMAP.md` intake, "Manual tests not run".

## Still to tell the user

- **The planning of M7:** `FUTURE_PLAN.md`, decisions F7, F18 and the parts of F3, F11 and F15 marked "tell the user".
- **The planning of M8:** `FUTURE_PLAN.md`, decisions G4, G7, G16, G19, G21 and the parts of G9, G14, G20 and G22 marked "tell the user".
- **The planning of M9:** `FUTURE_PLAN.md`, decisions H3, H4, H6, H8, H9, H16, H19 to H25, the parts of H15 and H18 marked "tell the user".

Choices by Claude in M5 that the user saw only in part. All are built and released; a "no" becomes an intake item.

- **M5.9, the graphs of a groep:** [M5.9-numbers.md, part 1](archive/M5/notes/M5.9-numbers.md#choices-by-claude-tell-the-user), points 1 to 4.
- **M5.9, the tab Onderwerpen of the Toetsoverzicht:** the same file, part 2, "Choices by Claude"; and the measures of the slanted headings (M5
  decision 153: columns of 52 px and the height of the head).
- **M5.10, the leerlingprofiel and the rapport:** [M5.10-results-per-onderwerp.md, section 4](archive/M5/notes/M5.10-results-per-onderwerp.md#4-small-choices-by-claude-they-stand-after-rest-fine),
  and [M5.10-numbers.md](archive/M5/notes/M5.10-numbers.md), sections 4, 8, 11 and 12.
- **M5.12, the demo and the README:** [M5.12.md](archive/M5/state/M5.12.md), "Choices by Claude".

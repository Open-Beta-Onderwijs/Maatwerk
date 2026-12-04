# Step 47: "Alleen puntentotaal" checklist

Every place that reads an exam's questions, its RTTI or per-question analysis, from the sweep at
the start of step 47 (2026-12-04). A total exam is a regular toets with `structureMode: 'total'`
and exactly three questions `P` (normal), `B` (bonus), `D` (diag), all with an empty `rtti`
(decision 99). The grades crate does not change: an empty `rtti` counts in no category
(decision 18), bonus and diag follow the grade rules.

Labels: **SKIP** hide or grey for a total exam; **ADAPT** needs P/B/D handling; **NONE** works
as is (listed so the review can see it was looked at). Tick a line when it is done.

## Settled by decision 99

- `structureMode` is **not** a family field: a herkansing chooses freely (default total).
- Opdrachten genereren for a total exam: observaties only (no vraag cards).
- Grades, averages, SE, best attempt: unchanged (no crate change).

## 47a.1: model (core, mock, types)

- [x] `ui/src/domain/types.ts`: `Question.rtti` may be `''`; document `structureMode: 'total'`.
- [x] `crates/maatwerk-core/src/locks.rs` `guard_exam`: a total exam has exactly P, B, D (kinds
      normal, bonus, diag, no `rtti`), refused otherwise; `structureMode` total <-> other only
      while the exam has no data.
- [x] `ui/src/bridge/mock/mock-locks.ts` `guardExam`: the same.
- [x] `crates/maatwerk-core/src/rubrics.rs` `guard_write`: a total exam raises `minAppVersion` to
      0.40.0; mock `mock-api.ts` `raisesPoVersion` the same.
- [x] `crates/maatwerk-core/src/validate.rs` `check_grade_inputs`: no "onbekende RTTI-categorie"
      warning for a total exam; a malformed total exam is reported.
- [x] Test: a total exam's grade equals today's grade of the same three questions.
- [x] `docs/schemas/exam.schema.json` (enum, `rtti` may be empty), `docs/reference/data-files.md`.
- NONE: `locks.rs` `has_data`, `exam_has_data`, `save_exam_family`, `FAMILY_FIELDS`;
  `validate.rs` `check_exam_v3`, `check_question_ids`, `check_removed_questions`; `numbers/`;
  migrations; `src-tauri` (pass-through); CLI `stats.rs`, `rename.rs`.

## 47a.2: Nieuwe toets, toets bewerken, herkansing

- [x] `domain/question-structure.ts`: `total` in `STRUCTURE_OPTIONS` ("Alleen puntentotaal (geen
      losse opgaven en vragen)"), a P/B/D builder, labels P, B, D (`questionLabel`).
- [x] `modals/toets-nieuw.ts`: the option (regular toetsen only); "Aantal vragen" becomes
      "Puntentotaal"; save builds P/B/D.
- [x] `modals/toets-edit.ts`: "2. Vragen" shows Puntentotaal, Bonuspunten, Diag. punten in one
      row; top row and "Observaties bij deze toets" stay; no add/delete/RTTI. No mode switch in
      Toets bewerken (user, 2026-12-04): chosen at creation; the core refuses a switch with data.
- [x] `modals/herkansing.ts`: free choice, starts on the original's structure (user,
      2026-12-04); a total resit starts with the original's P, B, D maxima.
- [x] `domain/exam-info.ts` `questionSummary`: no RTTI parts.
- NONE: `modals/exam-fields.ts`, `domain/question-locks.ts`, `domain/has-data.ts`,
  `modals/kopieer-naar.ts` (copies opdrachten only), CSV (no exam CSV).

## 47a.3: score modal

- [x] `screens/scores/cells.ts` `qHeader`: "28p \ **P**", "4p \ **B**", "0p \ **D**"; no RTTI
      header row; `gridColumns` without the RTTI % columns.
- [x] `domain/scoregrid.ts` `recomputeRow`, `recomputeSummaryRow`: no RTTI columns.
- [x] `screens/scores/group-grid.ts:264` error label: P/B/D.
- [x] e2e: entry, keyboard, paste, locks.
- [x] `domain/scoregrid.ts` `computeRowStatus`, `groupStatus`, `screens/toetsen.ts` fill check:
      a total exam's row is complete with P (B and D may stay empty); only B is incomplete.
- [x] e2e: entry, keyboard, paste (`puntentotaal.spec.ts`). Score locks (rights) do not depend
      on the structure: unchanged, covered by `rights.spec.ts`.
- NONE: `screens/scores/build.ts`; `domain/attempts.ts`; the R%…I% cells stay in the row data
  (NVT), only not shown.

## 47b.4: exam overview (`modals/exam-overview/`)

- [x] `index.ts`: Vraaganalyse and RTTI-analyse greyed with a tooltip (also in the
      verzameloverzicht of a total original; `overviewTabs`).
- [x] `resultaten.ts`: no RTTI columns or footer means (and no empty `colspan="0"` filler).
- [x] `rtti-obs.ts` `verloopPoints`: leave total exams out (as PO).
- NONE: `data.ts`, `rtti-obs.ts` `observatiesHtml`.

## 47b.5: rest of the app

- [x] `screens/toetsen/card-model.ts` `cardRtti`: null for total.
- [x] `modals/profile/analyse.ts` `rttiCardsHtml`: leave total out, with a note (as PO).
- [x] `modals/group-overview/model.ts` `columnsOf`/`rttiColumns`, `charts.ts` `rttiNote`
      (`Column.total`, from the original).
- [x] Rapport: `domain/rapport.ts` (`assembleVragen`, `buildLeeradviesRows`,
      `rttiExplFileCandidates`, `buildRapportData`), `services/rapport.ts`, `modals/rapport.ts`,
      `assets/templates/rapport.typ` (a `total` flag like `grade_only`: no RTTI column, pages or
      uitleg; P/B/D in the lollipop); `typst_svc/rapport.rs` `rapport_eval_fields`; Typst golden
      `rapport-total` (user's visual check). Done: `examInfo.total`, rows P/B/D by id without a
      0-point B or D, leeradvies from observaties only (left out without rows); the advice file
      is still read (harmless). Golden blessed, **pending the user's look**.
- [x] Opdrachten genereren: `modals/opdrachten-genereren/index.ts` `hasQuestions` false for
      total; `domain/opdrachten.ts` `opdrachtVraagCards` [] for total. "Cijfer onder …" cards stay
      (the exam has a grade); the menu item stays off without observaties, as for any toets.
- [ ] Fixtures: a total exam in `tools/fixtures/generate.mjs` (numbers golden moves: only the new
      exam's values), `tests/support/scenario.mjs`, logic goldens.
- NONE: `domain/statistics.ts` (callers decide), `domain/grades.ts`, `store/*`,
  `screens/exam-menu.ts`, `domain/rtti-names.ts`, `overview/rtti-*`, `profile/cijferverloop.ts`,
  AI assistant (no toets data), Instellingen RTTI uitleg, PO modules, `maatwerk-grades` (no
  change).

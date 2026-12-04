# Review: step 47, "Alleen puntentotaal" exams

Reviewer: fresh-context subagent, 2026-12-04. Scope: `git diff step-46..HEAD` on
`step/47-puntentotaal`. I left out the merged `fix/webkit-wheel-latch` change to `dialog.spec.ts`
because it does not touch this feature. I checked the code against decision 99 (PLAN-2 line
169), PLAN-2 step 47 and the checklist `docs/phase-2/step-47-checklist.md`, not against the
commit messages. I ran:

- `cargo test -p maatwerk-core --lib total_exam` and `--lib total_mode`, and
  `--test typst_rapport total`: 11 tests, all green.
- The step's Vitest files: `total-exam`, `mock-total-exam`, `exam-overview`, `rapport-total`,
  `scoregrid`, `profile`, `group-overview/model`, `exam-info`. 8 files, 68 tests, all green.

I ran no e2e or visual tests. The tree is unchanged apart from this file.

## Summary

The model is sound and the core and the mock agree.

- **Shape check.** `total_exam_problem` (`crates/maatwerk-core/src/total_exam.rs:27`) and
  `totalExamProblem` (`ui/src/domain/total-exam.ts:62`) accept the same shapes:
  - P, B, D in this order, kinds normal/bonus/diag. A missing or null `kind` counts as normal.
  - `rtti` missing, null or `""`.
  - A finite `max_points` >= 0.
  - Never a PO.
- **Version raise.** `rubrics::guard_write` (`rubrics.rs:234`) refuses a malformed total exam
  before anything is written or raised. A good one raises `minAppVersion` to 0.40.0 after the
  CAS check. The mock does the same in `rubricGuard` / `raisesPoVersion`. The workspace and UI
  versions are 0.40.0, so this build is not locked out by its own raise.
- **Mode lock.** `locks::guard_exam` (`locks.rs:478`) refuses a change of mode in either
  direction once the exam has data, even when the question ids stay the same. The Rust test
  covers both directions. `mock-locks.ts:140` mirrors it.
- **Grades.** No grade number is computed outside the grades crate. A total exam is three
  ordinary questions to the crate (`Question.rtti` defaults to `""`, which counts in no
  category). The new UI code only:
  - formats crate results;
  - sums question maxima for the footer (`pointTotals`, as before);
  - takes `Math.ceil` of an entered score for the stepper minimum (a raw-points bound under
    decision 11, not a grade).

  The Rust and TS equality tests compare grade, scored, maxima and NVT against the same three
  questions with P tagged T1.

- **Completeness.** A total exam's row is complete once P is entered (user OK 2026-12-04). The
  same rule is applied in `computeRowStatus`, `groupStatus` and the card's `computeExamWarnings`.

My own sweep (`structureMode`, `.rtti`, `.section`, `isPo(`, RTTI pooling callers, core and CLI
`rtti`) found no reader of questions or RTTI that the checklist missed. What I found:

- **Core:** `numbers/compute.rs`, `typst_svc/vragen.rs` and the CLI do not depend on RTTI tags.
- **Pooled RTTI:** `pooledRtti`, `rttiByGradeGroup` and `rttiGemHistory` are crate calls. A
  total attempt adds 0 to every category there, so the profile's "Gemiddeld" is unaffected.
- **Exam overview:** `exam-overview/charts.ts` (Vraaganalyse) builds labels from section/number.
  It is unreachable for a total exam because the tab is greyed.
- **Escaping:** the new notes are escaped (`esc(parts.join(' '))` in profile Analyse and in the
  group `rttiNote`).

The fixture exam draws from its own PRNG (`prng(seed + 47)`). The numbers golden moves only for
its 8 takers and the three nat groups, with a before/after table and the user's OK in STATE. The
new Typst golden `rapport-total` comes from `buildRapportData`'s output and a Vitest checks it
against `case.json`. SPDX headers are on every new source file. UI text is Dutch. The fixtures
are synthetic.

There is one major: the new scoretabel header still puts the last two labels on top of each
other for many realistic maxima (31, 36, 41, 46, ...). The change was made to stop exactly
that, and total exams make such maxima common.

Counts: 0 blocker, 1 major, 3 minor, 7 nit.

## Major

### M1. The scoretabel header overlaps its last two ticks for many common maxima

`crates/maatwerk-core/assets/templates/rapport.typ:248-258` (`scale_track`), radii at
`rapport.typ:151-152,166`.

- **Evidence:** the track is `TRACK_W = 8.0` cm. A tick circle has radius `R_STU = 0.141` cm, or
  `R_STU_HALF = 0.194` cm when the exam has half points. Two ticks `d` points apart are
  `8 * d / gm` cm apart, and their circles overlap below `2r` (0,282 cm, or 0,388 cm with half
  points). The rule pushes `gm` after the last multiple of `step` whenever
  `rem(gm, step) != 0`, so the last gap can be 1 point:

  | max (gm)        | last ticks | gap      | overlaps?                |
  | --------------- | ---------- | -------- | ------------------------ |
  | 28 (the golden) | 25, 28     | 0,857 cm | no                       |
  | 21              | 20, 21     | 0,381 cm | with half points (0,388) |
  | 31              | 30, 31     | 0,258 cm | yes                      |
  | 41              | 40, 41     | 0,195 cm | yes                      |
  | 46              | 45, 46     | 0,174 cm | yes                      |
  | 62              | 60, 62     | 0,258 cm | yes                      |
  | 96              | 95, 96     | 0,083 cm | yes                      |
  | 101             | 100, 101   | 0,079 cm | yes                      |

  More generally, the last two ticks overlap whenever `gm ≡ 1 (mod 5)` above 28, `≡ 2` above
  56, `≡ 3` above 85, and `≡ 1, 2` above 100. The two-digit labels ("40", "41") overlap too.

- **Why it matters:** the template comment says the thinning is there "so the circles do not
  overlap". A total exam's single P question is the whole test, so a maximum of 31 to 60 points
  is the normal case, not an edge case. The golden (max 28) does not hit it.
- **Fix (needs the user's OK; the user gave "both ends always shown" literally):** keep the max,
  and drop the last regular multiple when it is too close to it. For example, skip `v` when
  `v != gm and (gm - v) * TRACK_W / gm < 2 * dots.r + 0.05`. That gives 41: 0, 5, …, 35, 41 and
  keeps 23: 0, 5, 10, 15, 20, 23 (gap 3 points = 1,04 cm). Pass `dots` into the check, since
  half points use the larger radius.
- **Tests to add:** a Typst test that renders a scale for, say, 41 and 101 and asserts on the
  extracted label text that "40" (or "100") is absent and the max is present. Or a second small
  golden with max 41.

## Minor

### m1. Toets bewerken can raise a total exam's maximum without the teacher asking

`ui/src/modals/toets-edit-total.ts:24-26,38`, `ui/src/modals/toets-edit.ts:457-462`.

- **Evidence:**
  - Each stepper starts at `Math.max(min, max[i])`, where `min` is `ceil(highest entered)`, and
    for P at least 1. `highestEntered` (`domain/question-locks.ts:12`) takes every numeric score,
    including one above the maximum.
  - Such a score can be in a record: reference/v2 data where the Electron app allowed lowering a
    maximum, a hand edit, or a P maximum of 0 written by another path. The core accepts P max 0.
  - In that case the editor opens with a higher maximum than the exam has. `totalMaximaChanged`
    is then true for any save, even a title-only one, so the decision 11 question appears.
  - Answering "no" makes the exam impossible to save. Answering "yes" writes the higher maximum
    and changes grades.
  - The ordinary editor keeps the current maximum in that case. It only disables the buttons
    below the highest score.
- **Fix:** start each stepper at the exam's own maximum. Set the minimum to
  `min(current max, lowest(...))` so a maximum is never raised implicitly. Lowering below a
  valid entered score stays refused.
- **Test:** Vitest on `totalPointsHtml` with `highest = { P: 30 }` and P max 28: the value stays 28.

### m2. Mixed families follow the original's mode only, without a recorded rule

`ui/src/modals/group-overview/model.ts:128,229`, `ui/src/modals/exam-overview/resultaten.ts:59-61`,
`ui/src/modals/exam-overview/rtti-obs.ts:128`.

- **Evidence:** decision 99 lets a resit choose its mode freely, so an ordinary original can
  have a total resit and the other way round. The views decide by the original's mode:
  - **Total original, ordinary resits:** the group overview's RTTI column is skipped, and
    `rttiNote` says the test "heeft geen RTTI-verdeling". The verzameloverzicht Resultaten hides
    the RTTI columns. So the ordinary resits' RTTI is not shown anywhere at group or exam level.
  - **Ordinary original, total resit:** when a student's counted attempt is the total resit, it
    adds 0 to every category of the pooled column. That student silently drops out of the
    column's RTTI, with no note.
- **Fix:** either record this as the rule in decision 99 (or `docs/reference/quirks.md`) with
  the user's OK, or decide per counted attempt (skip only total attempts and name them in the
  note). Either way, add a Vitest for a mixed family in `group-overview/model.test.ts`.

### m3. Decision 99 still says "default points-only" for a resit

`PLAN-2.md:169` (decision 99) and `PLAN-2.md:1061` (step 47.2, "Herkansing: free choice, default
points-only").

- **Evidence:** `modals/herkansing.ts:139` starts the resit on the original's structure. The
  user decided this on 2026-12-04, but it is recorded only in STATE. The same applies to "no mode
  switch in Toets bewerken" and "complete once P is entered".
- **Fix:** amend the decision 99 row (and the step text) so the decision table, not STATE, is
  the source.

## Nit

- **n1.** `ui/src/domain/scoregrid.ts:86-88` and `:280-283`: the doc comments of
  `computeRowStatus` ("'partial' (some questions entered)") and `groupStatus` ("complete when
  every question has an entry") predate the P-only rule. Update them.
- **n2.** The completeness rule is now written out three times, with the same `any`/`filled`/
  `required` loop: `scoregrid.ts:97-112`, `scoregrid.ts:296-305` and `screens/toetsen.ts:93-108`.
  Extract one helper (for example `entryState(exam, valueOf)`) so the three cannot drift.
- **n3.** `ui/src/screens/scores/group-grid.ts:265` now calls `questionLabel(q, exam.structureMode ?? '')`.
  This replaces `${q.section ?? ''}${q.number ?? ''}`. `questionLabel` (`question-structure.ts:116`)
  has no `?? ''`, so an exam without `structureMode` and without `section` prints "undefined3".
  Keep the guard in `questionLabel`.
- **n4.** UI text in the decimal comma (pre-existing; total exams avoid it only because the
  steppers give whole points):
  - `ui/src/screens/scores/cells.ts:128` renders `String(q.max_points)` and `group-grid.ts:265`
    renders `(max ${q.max_points})`. A fractional maximum shows a dot.
  - Use `formatNumber` in both places.
- **n5.** Parity tests between the mock and the core are narrower than the Rust tests:
  - `mock-total-exam.test.ts` does not try ordinary -> total with data.
  - `total-exam.test.ts` has no "P without `kind`/`rtti` is accepted" case.

  A shared table of shapes, read by both the Rust and the TS tests, would keep them in step.

- **n6.** `crates/maatwerk-core/tests/typst_rapport.rs` `a_total_exam_does_not_check_the_rtti_uitleg_it_does_not_show`
  also writes `golden/rapport-total.pdf` into the target tmpdir "for a look". That is a side
  effect in a test about something else. Move it behind an env var, as `PUNTENTOTAAL_SHOTS` does.
- **n7.** Commit `057c7c1` deletes the CI visual baselines of 12 views on all three platforms.
  Until the CI-written baselines are committed, CI does not check those views. STATE has it as
  the next action. Make sure they are back before the merge to `main`.

## Resolution (implementer, 2026-12-04)

- **M1** fixed with the user's OK: a header multiple whose circle would touch the maximum's is
  left out (41: 0, 5, ..., 35, 41; 23 and 28 unchanged), the half-point radius included. Test
  `the_scoretabel_header_thins_out_and_keeps_both_ends` (14, 23, 41, 101). Goldens unchanged.
- **m1** fixed: the steppers start at the exam's own maximum, never above it; Vitest
  `toets-edit-total.test.ts` (failing first).
- **m2** fixed, the user chose "per counted attempt": the group overview pools only the counted
  attempts with RTTI and the note names how many students it leaves out; the verzameloverzicht
  Resultaten shows RTTI columns when an attempt that counts has RTTI (a total row reads NVT). The
  RTTI-verloop reads originals only and the RTTI-analyse tab is greyed in the verzameloverzicht,
  so neither changes. Recorded in decision 99. Vitest for both mixed directions.
- **m3** fixed: decision 99 and step 47.2 record the resit default, no mode switch in Toets
  bewerken and "complete once P is entered".
- **n1, n2** fixed: one helper `entryState` (`domain/total-exam.ts`) for the row status, the
  group line and the exam card; doc comments name the P-only rule.
- **n3, n4** fixed: `questionLabel` keeps the `?? ''` guard; header and error text use
  `formatNumber`.
- **n5** fixed: mock tests for ordinary -> total with data and a P without `kind`/`rtti`.
- **n6** fixed: the PDF is written only with `MAATWERK_RAPPORT_TOTAL_PDF=<file>`.
- **n7** open by design: CI writes the 12 baselines on this push; they are committed after a look,
  before the merge.

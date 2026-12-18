# Review 1.0, chunk 09: UI modals

Reviewer: fresh-context subagent, 2026-12-14, branch `step/55-release` at `d7a439a`.

Scope: `ui/src/modals/` (82 files, about 16 000 lines with tests): the exam, PO, rubric, group,
student, user, observatie and opdracht forms, the imports, Kopieer naar, the Typst editor
overlay's main-window side, Opdrachten genereren, the rapport, and the four overview modals.

Read: `CLAUDE.md`; the finding titles of `docs/reviews/security-1.0.md` (and its resolution
table) and of chunks 06, 07 and 08; `docs/reference/quirks.md` (headings, B17, U-section);
`ui/src/components/dialog.ts` and `ui/src/shell/modals.ts` (the modal stack, close guards,
refresher); the store write path (`store/io.ts` `update`/`saveEntity`, `store/exams.ts`,
`store/groups.ts` `upsertGroup`, `store/opdrachten.ts` `upsertOpdracht`, `catalog.ts`
`upsertObservation`) and the unhandled-rejection handlers (`shell/notices.ts`,
`services/problems.ts`) where a save path led there. In full: `toets-edit.ts`, `toets-nieuw.ts`,
`herkansing.ts`, `po-beoordelen.ts`, `po-groepen.ts`, `po-gegevens.ts`, `po-regroup.ts`,
`po-scores.ts`, `po-scores-berichten.ts`, `rubric-editor.ts`, `groep-edit.ts`, `groep-import.ts`,
`leerling-edit.ts`, `observatie-edit.ts` (form part), `opdracht-edit.ts`, `kopieer-naar.ts`,
`foto-wijzigen.ts`, `obs-variants.ts`, `wis-sub-field.ts`, `editor.ts`, `rapport.ts` (render
part), `exam-overview/data.ts` and `index.ts`, `opdrachten-genereren/index.ts` and `generate.ts`.
Skimmed: the save paths of `gebruiker-edit.ts`, `gebruiker-import.ts`, `leerling-import.ts`,
`ai-settings/index.ts`, `editor-ai.ts`, `editor-berichten.ts`, `profile/index.ts`,
`group-overview/index.ts` and `po-overview/index.ts`; the overview models only for numbers computed
outside the grades WASM. A script listed exported modal symbols without a user outside their own
file. Reference (`_reference/renderer/modals/groep-edit.js`, `toets-edit.js`) only where parity
was in doubt. No code was changed and no checks were run.

## Summary

The modal layer is in decent shape. Every grade, average, SD, percentage and histogram bucket in
the modals comes from the grades WASM (`domain/grades.ts`, `domain/statistics.ts`,
`utils/grades.ts` are thin `coreCall` wrappers); the only UI-side rounding is of two input
thresholds in Opdrachten genereren (n3). The shared dialog gives every modal Escape, a focus trap,
a close guard and cleanup-on-close, and `onModalSync`/`modalRefresher` stop background handlers
when a modal closes, so I found no listener pile-up of chunk 08's B1 kind. PO beoordelen's
autosave (check every member file, then CAS per file, one save at a time, save on close and on
quit) is careful.

I found no blocker. Three majors: (M1) Groep bewerken writes every sibling group of the jaarlaag
from checkboxes drawn when the dialog opened, so a colleague's membership change to another
group is silently undone; (M2) most "Opslaan" buttons have no in-flight guard, and a double click
on "Toevoegen" in Opdracht toevoegen creates two opdrachten (elsewhere it reports a conflict with
the teacher's own save); (M3) the exam overview's background refresh keeps the exam as it was at
open, so after a colleague changes N-term or maxima the "refreshed" overview shows grades
computed with the old exam. The minors are partial-write orders, inconsistent close guards, a
crash on a deleted exam and dead exports.

## Findings

### Blockers

None.

### Majors

**M1. Groep bewerken overwrites a colleague's change to another group of the same jaarlaag.**
`ui/src/modals/groep-edit.ts:199-204` takes `groupsInJaarlaag` once when the dialog opens and
draws one checkbox column per group (`studentsSectionHtml`, `:83-124`). On save,
`saveMembership` (`:437-496`) reads the **current** cached groups (`:451`), builds `newIds` per
group from the checkboxes (`:447-450`), and writes every group whose current `student_ids`
differ from those checkboxes (`:477-494`), with the current `_meta.rev` (`existing` is the fresh
cache entry, so `saveEntity`'s CAS in `store/io.ts:177-182` passes). Only the edited group is
watched (`onModalSync('group', ...)` with `ev.id !== id` return, `:286-302`). Scenario: teacher A
opens Groep bewerken for 4nat1; meanwhile teacher B adds student X to 4nat2 (the cache updates
through `data:changed`); A ticks one box in 4nat1 and saves. For 4nat2 the checkboxes still lack
X, `idsChanged` is true, and 4nat2 is written without X, although A never touched that column.
The same happens for a student added to the year after the dialog opened (no row, so removed
from any sibling group), and a student B removed comes back. The "student with scores leaves a
group" question (`:454-475`) compares against the current state too, so it may ask about
removals A did not make, or (for a student without data) say nothing. The pattern is inherited
from the reference (`_reference/renderer/modals/groep-edit.js:355-391`) and not in
`quirks.md`. Why it matters: lost update of class membership, which decides who sees which
scores; nobody is told. Fix: keep the membership per group as drawn at open, write only the
groups whose column the teacher changed, and apply the teacher's delta (added and removed ids)
to the current `student_ids` instead of replacing them; or watch every group of
`groupsInJaarlaag` with `onModalSync` and show the reload notice. Add a unit test for
`saveMembership` with a changed sibling group.

**M2. Save buttons without an in-flight guard: a double click creates a second opdracht, or
reports a conflict with the teacher's own save.** The dialog's own footer buttons
(`components/dialog.ts:262-277`) set busy while their promise runs, but most forms use
`footerHtml` with their own listener and no guard: `toets-edit.ts:422` (`#f-esave`),
`herkansing.ts:249` (`#f-sum-save`), `po-gegevens.ts:442` (`#po-save`), `po-groepen.ts:383`
(`#po-groups-save`), `observatie-edit.ts:242` (`#f-osave`), `opdracht-edit.ts:248` and `:269`
(`#f-opsave`, `#f-opeditor`). (Guarded: `leerling-edit`, `gebruiker-edit`, `foto-wijzigen`,
`rubric-editor`, `groep-edit`, the imports, `kopieer-naar`.) Two outcomes:

- `opdracht-edit.ts:215`: a new opdracht's id is `opdracht_${Date.now()}`, computed inside
  `save()`, so each click gets its own id: two `createOpdrachtFolder` calls (`:217`) and two
  `upsertOpdracht` writes, i.e. two opdrachten with the same name and two folders. The first
  click's `closeModal()` closes the dialog, the second's runs `onSaved()` again.
- Everywhere else both clicks save over the same `_meta.rev`; the second is refused by
  `saveEntity` (`store/io.ts:178-180`) and `shell/notices.ts:105-107` shows the persistent error
  "Niet opgeslagen: dit is intussen door <eigen naam> gewijzigd. Sluit het venster en open het
  opnieuw." after a save that worked and a dialog that already closed.

Why it matters: a double click on a slow save (folder creation, a family save) is ordinary
teacher behaviour; the first case leaves duplicate data, the second a false alarm that tells the
teacher to redo work. Fix: one helper for footer-HTML save buttons (`setBusy` plus an early
return while busy, as `leerling-edit.ts:177-189` does), or move these footers to `footer:
DialogButton[]`. For opdrachten also take the id once per dialog (or from the store's `freshId`,
`store/opdrachten.ts:58-63`) so a repeated save is a CAS refusal instead of a second record.

**M3. The exam overview's background refresh keeps the exam as it was when the overview
opened.** `ui/src/modals/exam-overview/index.ts:102-103` takes `exam` from `prefetched?.exam` or
the store once. The refresher (`:218-223`) calls `loadExamOverview(exam, year, null, isSummary)`
with that same object, and `loadExamOverview` returns it as `data.exam`
(`exam-overview/data.ts:196-197`), which the reopened modal takes as its `exam` again (`:102`).
`loadExamOverview` computes every grade from it (`calcResults(evalExam, qs, override)`,
`data.ts:143-166`). The store replaces a changed exam with a new object
(`store/exams.ts:52-59`), so the closure never sees it. The `exam` handler (`:229-233`) treats
`ev.after` as "refresh", which therefore reloads the scores but not the exam. Scenario: a
colleague changes the N-term from 1,0 to 1,5 or a question's maximum while the overview is
open; the overview refreshes silently and keeps showing every grade, the mean, the SD and the
histogram under the old N-term, until it is closed and opened again. The other overviews reload
their exam (`po-overview/index.ts:173-175` via `loadPoContext`, `group-overview/index.ts:284-287`,
`profile/index.ts:61`). Why it matters: wrong grade numbers on a screen that claims to follow
background changes. Fix: in the refresher read the exam again (`Store.getExams(year)` and find
`examId`; close with the existing notice when it is gone) and pass that to `loadExamOverview`;
add a test with a changed `n_term` to `exam-overview.test.ts`.

### Minors

**m1. Saving widens linked observaties before the exam save, which may then be refused.**
`toets-edit.ts:474` and `herkansing.ts:271` call `addMissingVariants`, which writes each
observatie (`obs-variants.ts:41-42`) before `upsertExam`/`saveExamFamily` (`toets-edit.ts:480-493`,
`herkansing.ts:277-287`). A conflict, an edit lock or a core refusal of the exam then leaves the
observaties with the added wiskunde subcategories, although the module comment says "Annuleren
saves nothing". The observatie is shared across vakken, so the change is visible beyond this
exam. Fix: write the observaties after the exam save succeeded (the core accepts the exam's
links either way), or say in the confirm that the observaties are changed at once.

**m2. Projectgroepen: data removal and grading copy run after the groups are saved, with
different error handling.** `po-groepen.ts:415-426`: `upsertExam` first, then
`removeStudentExamData` per leaving student, then `takeNewGroupGrading`. A failure in the removal
loop is an unhandled rejection (the generic "Er ging iets onverwachts mis"), and the dialog stays
open with the groups already saved. A second Opslaan cannot finish the job: `po` still carries
the `_meta.rev` of the open dialog, so `upsertExam` is refused as a conflict before the removal
loop runs; the teacher has to reopen Projectgroepen, where the students are no longer "leaving"
and their data stays. Only the grading copy has the explanatory `persistentError` (review 23
m6). Fix: wrap the removal like the grading copy, with a message that names the students whose
data stayed (and offer the removal again).

**m3. Four form modals close without the unsaved-changes question.** No `guardModalClose` in
`leerling-edit.ts` (Leerling toevoegen/bewerken), `gebruiker-edit.ts`, `groep-edit.ts` (which
also has the membership table) and `herkansing.ts` (Verzamelkaart bewerken and Nieuwe poging
step 1); ✕, Escape or a backdrop click drop the input. Toets, PO, rubric, observatie and
opdracht forms do ask. This is reference parity (the reference guarded only `toets-edit.js` and
the observaties screen) but the port added the guard to the others, so the behaviour now differs
per form. Not chunk 08 M1 (closing the window). Fix: `formSnapshot` plus `guardModalClose` as in
`po-gegevens.ts:440-441`.

**m4. Toets bewerken on an exam that is gone throws.** `toets-edit.ts:84-85`:
`JSON.parse(JSON.stringify(all.find(...)))` with no match is `JSON.parse(undefined)`, a
`SyntaxError`; the click (a card's Bewerken after a colleague deleted the exam, before the list
redrew) ends in the generic unexpected-error message and an error log line. `openResitModal`,
`openSummaryEditModal`, `openPoEditModal` return quietly in the same case. Fix: `if (!found)
return` (or a toast) before the clone; use `structuredClone`.

**m5. Foto wijzigen keeps a new photo when the user record is not saved.** `foto-wijzigen.ts:64-79`
writes `afbeeldingen/<id>.jpg` and then `Store.saveOwnPhoto`; when the second fails (read-only, a
refused write) the toast says "Foto opslaan mislukt" but the file already holds the new photo, and
since the name is the same as the old one, a user who had a photo now shows the new one anyway.
Gebruiker bewerken undoes exactly this (`gebruiker-edit.ts:228-234`, `undoPhoto`, review 26-28
m2). Fix: reuse `undoPhoto` here.

**m6. Opdracht toevoegen creates the folder before the record claims the id.**
`opdracht-edit.ts:215-230`: `createOpdrachtFolder(id)` then `upsertOpdracht`. A refused or failed
record save leaves an `opdrachten/<id>/` folder with the template files and no `opdracht.json`
(an orphan nobody lists or cleans up). The copy path in the store does it the other way round
on purpose ("a fresh opdracht.json first, which claims the id", `store/opdrachten.ts:65-69`).
Fix: write the record first and the folder second (delete the record if the folder fails), as
`copyOne` does.

**m7. Groepen importeren overwrites with `force` after a confirm that can be stale.**
`groep-import.ts:244-265`: the overwrite diff is computed from the groups as they are when
Importeren is clicked, then the confirm waits for the teacher, then `upsertGroups` writes with
`force: true` (`store/groups.ts:123-125`). A colleague's change to one of those groups while the
confirm is open is overwritten without a word, and the diff the teacher approved no longer
describes what is written. The import also does not mark which removed students have scores,
unlike Groep bewerken's question (`groep-edit.ts:453-475`, edit-locks.md 2.2). Fix: pass each
group's `_meta.rev` from the diff as the base instead of `force`, and reuse
`removedWithData`/`removeWithDataText` for the red rows.

### Nits

**n1.** Exported but used only in their own file: `userPlanHtml` (`gebruiker-import.ts`),
`rubricObsIds` (`kopieer-naar.ts:251`), `studentPreviewHtml` (`leerling-import.ts`),
`obsFitsSelection` (`opdracht-edit.ts:43`), `plainJob` (`opdracht-print.ts`), `catScores` and
`levelsOf` (`po-overview/model.ts`), `categoryRows` (`po-overview/resultaten.ts`), `rttiTests`
(`profile/analyse.ts`), `THUMB_HALF` (`po-grade-view.ts`), `OBS_VARIANTS_TEXT`
(`obs-variants.ts:12`), `ringChoices` (`gebruiker-edit.ts:42`), `failsExtra`
(`exam-overview/resultaten.ts`), `rttiGradeGroupsHtml`, `GRADE_GROUP_COLORS`
(`exam-overview/rtti-obs.ts`), `PTA_TITLE`, `DIAG_TITLE` (`exam-fields.ts`), `PLACEHOLDERS`
(`ai-settings/model.ts`). Exported for tests only: `columnsOf`, `obsFits`
(`group-overview/model.ts`), `heatPct` (`group-overview/observaties.ts`), `versieFieldProblem`,
`tickLeft`, `levelColor`, `obsCounts`, `FAILURE_SEPARATOR`, `overviewTabs`, `aiEditorInfo`.
Several more exported interfaces and types have no outside user. Drop `export` where no test
needs it.

**n2.** `opdracht-edit.ts:16` and `:21` import `openEditor` twice, once as `openEditorWith`; the
two names are used for the same function (`:261`, `:272`, `:279`).

**n3.** Opdrachten genereren rounds two inputs in the UI: the question threshold
`Math.round(n * 100) / 100` (`opdrachten-genereren/index.ts:241`) and the new card's default
`Math.ceil(q.max_points / 2)` (`:169`). They are points thresholds, not grades, so outside the
letter of the grade-numbers rule, but the "Cijfer onder" card next to them uses the crate's
`round1` (`:218`). Consider a crate helper or a comment that says why these stay in the UI.

**n4.** A third decimal parser: `rubric-editor.ts:69-74` (`parseNum`, replaces only the first
comma) beside `domain/format.ts` `parseDecimal` (used at `opdrachten-genereren/index.ts:212`)
and the spinners. Chunk 07 n7 covers what `parseDecimal` accepts; this one differs again
(`"1,5,3"` is null here).

**n5.** Kopieer naar: an `ok` PIN outcome with nothing copied (`done: false`,
`kopieer-naar.ts:161-165`) clears the PIN, focuses it and shows an empty message
(`pinCheckMessage` returns `''` for `ok`), so the teacher sees nothing happen. Show a text such as
"Er is niets gekopieerd." for that case.

**n6.** PO bewerken for a family (an original with a herkansing, or the herkansing) disables every
field including the rubric (`po-gegevens.ts:105-112`, `:208-211`) but still offers Opslaan, which
writes the unchanged PO (`:332`, `:442-449`) and toasts "PO opgeslagen.". Hide Opslaan or show
only Sluiten in that case.

**n7.** Code after an `await` that closes "the current modal" instead of its own dialog, against
`shell/modals.ts:3-6`: `leerling-edit.ts:216`, `herkansing.ts:289`, `po-gegevens.ts:446`,
`po-groepen.ts:427`, `observatie-edit.ts:264`, `opdracht-edit.ts:257`/`:277`, `toets-edit.ts:502`,
`kopieer-naar.ts:167`, `generate.ts:173`/`:191`. Today nothing stacks on these forms during the
save, so it works; `groep-edit.ts:427` (`dialog.close()`) shows the safer form.

**n8.** `group-overview/index.ts:237`: a `ResizeObserver` per Observaties render that is never
disconnected (like chunk 08 n8); it dies with the modal's DOM, so this is tidiness only.

## Checked and fine

**Grade numbers.** Every grade, average, SD, fail count, percentage, histogram bucket and PO
line sum in the modals goes through the WASM (`calcResults`, `examResults`, `stats`,
`statsOfAverages`, `gradeGroup`, `poLinesSum`, `poWithLines`, `round1`); formatting only through
`domain/format.ts`. The "Cijfer onder" check `n <= 1` matches quirk B17 (kept).

**Dialog mechanics.** One Escape handler (window, bubble phase, respects `defaultPrevented`, so
the rubric's observatie popover and CustomSelects close first); Tab trap; confirm dialogs stop
key propagation; the reload notice is not dismissible; `requestClose` refuses while a guard
question is open and when not on top. `onModalSync` holds events for a covered modal and drops
them on close; `modalRefresher` loads first and opens in the same task. Listeners are attached
to elements created per open; window `message` listeners in `rapport.ts`, `rubric-print.ts`,
`opdracht-print.ts`, Opdrachten genereren and `editor.ts` are removed on close or replaced.

**PO beoordelen.** Every member file is read and checked before the first write, each write is a
CAS update that checks the member again, `oneAtATime` serialises saves, a refused member is
reported with a reload, the PO's deletion or member change stops saving, and close, Vorige,
Volgende and quit all save first. Read-only and own-line locks are applied again after each
redraw.

**Security follow-ups in scope.** Gebruiker bewerken spreads the listed user (`hasPin`, no PIN
fields) and the core drops `hasPin` on write (`rights.rs:419`, `command_tests.rs:505`). The
editor bridge checks the message source, allowlists methods and pins file paths to the opened
opdracht.

## Seen outside scope

- `ui/src/store/io.ts:171-183` (`saveEntity`) gives no way to tell "this was my own save" from a
  colleague's: the conflict text in `shell/notices.ts:74-79` then names the teacher themselves
  (the visible half of M2).

## Test coverage

Unit tests exist for the pure parts: `group-overview` (model, fail summary, cell tip),
`exam-overview` (tabs, data), `po-overview`, `profile` (data, year comparisons),
`opdrachten-genereren` (state, batch failures), `ai-settings/model`, `editor-ai`,
`opdracht-edit` (`versieFieldProblem`), `toets-edit-total`, `version-pick`, `po-grade-view`. The
e2e suite (`ui/e2e/`, mock backend) drives Toetsen, PO grading, rubrics, overviews, sharing and
the editor. Missing: any test of `groep-edit.ts` `saveMembership` (only a screenshot in
`catalogue.spec.ts`; M1); a double-click test of a save button (M2); a refresh of the exam
overview after an exam change (M3); `addMissingVariants` followed by a refused exam save (m1);
the Projectgroepen save with a leaving student whose removal fails (m2); `openExamModal` with a
missing id (m4); `foto-wijzigen` with a refused record save (m5). Nothing time-dependent seen in
the modal tests; `po-beoordelen`'s 10 s autosave is driven through the e2e mock.

## Files over ~500 lines

- `po-beoordelen.ts`: 588. Worth a split: the `save` function and the conflict/reload handling
  (about 140 lines) would sit well in a `po-grading-save.ts` next to `po-regroup.ts`; the event
  wiring in `onShow` (about 270 lines) is one long closure.
- `toets-edit.ts`: 537. Optional: `deleteExam` (20 lines) belongs with the Toetsen screen's
  actions, and the save handler (85 lines) could become a named function; the rest is one form.
- `rubric-editor.ts`: 512. No split needed; the sections are marked and the markup helpers are
  already in `rubric-levels.ts`.
- `groep-edit.ts`: 505. Worth splitting the membership table and `saveMembership` into their own
  module when M1 is fixed, so they can be unit-tested.
- `po-groepen.ts`: 501. Optional: the drag-and-drop and click wiring is about 130 lines of one
  `onShow`; `openRandomDialog` and the open functions could move out.
- Near the limit: `ai-settings/index.ts` 484, `po-gegevens.ts` 452.

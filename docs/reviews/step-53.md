# Review: step 53, Backlog

Reviewer: fresh-context subagent, 2026-12-09. Scope: `git diff 2d52c19..HEAD` on
`step/53-backlog` (23 commits, `6ec29d5`..`28c60eb`, 238 files). I checked the code against
PLAN-2 step 53, the sub-task list in `docs/STATE.md` (53.0-53.10), the review files each item
names, `docs/backlog.md`, the step 50 filter spec and `CLAUDE.md`. I did not rely on the commit
messages or STATE. I read the Rust changes first (`rights/`, `berichten/`, `versies`,
`copy_to_sectie`, `locks`, `snapshots`, `validate`, `numbers/format`, `assignment`, the command
handlers), then the TS mirrors (`domain/rights.ts`, `bridge/mock/*`), then the new UI (search,
filter bar, rubric-editor and PO beoordelen Berichten, card menu). I ran no test suites (they run
separately); only `git` and `grep`. The tree is unchanged apart from this file.

## Summary

The step does what it lists, and the fixes I traced match the findings they name.

- **53.9c, the user's example, holds.** `rights/scores.rs` now checks per changed exam:
  `YearGroups::teaches(student, Some(exam))` counts only the user's groups whose subcategory (the
  `subcategory` field, else `wisa`-`wisd` read from the name) equals the exam's `wisa`-`wisd`.
  With T1 on 4wisD1 (field) and 4wisB1 (name), T2 on 4wisB2, S1 in 4wisD1 and 4wisB2: a wisB
  exam's change to S1 is refused for T1 and allowed for T2; a wisD exam's change is allowed for
  T1 and refused for T2; a mixed write (wisD and wisB at once) is refused; a wisB PO projectgroep
  of S1 and S3 is T2's only. An exam without a bovenbouw subcategory counts every own group, as
  before. The core test `wiskunde_the_lock_follows_the_exams_subcategory` and the Vitest case in
  `rights.test.ts` use exactly that example, and the TS rule (`groupWisSub`, `examWisSub`,
  `groupFitsExam`) is the same rule (lower-cased field first, the same name order `wisd` >
  `wisc` > `wisb` > `wisa`). The UI lock (`scoreLock(vak, year, exam)`), the Scores invoeren
  roster (`examGroups`), the PO class list (`matchingClasses`), the PO lock tooltip and the mock's
  write guard all take the exam. Resits copy the parent's `subcategory` (`herkansing.ts`,
  `po-groepen.ts` spread the parent), so they are covered. The one thing that is not "lenient" is
  a group whose subcategory is unknown: see M2.
- **Core writes (53.1).** The score check now fails closed on an unreadable score file. A gast's
  copy and share check the own sectie before the PIN, in core and mock. The rubric copy drops and
  counts links to missing observaties and claims a unique id per millisecond with
  `Expect::Missing`. "Versie toevoegen" is serialised per PC and the source joins the group last,
  with the copy removed on failure. "Kopiëren naar mijn vak" writes the json first (claiming the
  id through the rev check) and rolls back. Presence writes go only through `update_presence`,
  and a gast only its own file.
- **Berichten (53.3).** `mark_read` stamps `_meta` (new rev) and the main window re-reads the own
  user file. The grace window (`berichten/seen.rs`) keeps the shown ids per user in local app data
  only, with message ids and no text, pruned after 30 days. Restore from a snapshot refuses
  `berichten/`. Serde errors are logged without the value, once per path.
- **UI.** The new HTML is safe: `emptyBySearchHtml` and `emptyByFiltersHtml` interpolate only
  fixed nouns (the query is never echoed), the menu rows still go through `esc()`, the sidebar's
  slide-out ghost drops every `id` and is `inert` and `aria-hidden`. The search fields get their
  labels from `SEARCH_LEGENDS`. `maatwerk-core` still has no `tauri` dependency, every new
  command body runs in `blocking`, and no grade number is computed outside the crate (the
  `decimalen: 2.0` fix only reads the format; `summaryObservaties` picks observaties, not
  numbers). New source files carry SPDX headers. The two golden additions (`a2-k1`, `k2-a0`) are
  new cases only; no existing expected file changed.

The two majors are a known silent score loss that was parked instead of fixed, and the 53.9c
fallback for groups without a known subcategory, which is strict where the commit message and the
brief say lenient.

## Major

### M1. A score lost to repeated conflicts shows "Alles opgeslagen"; parked as `test.fixme`

`ui/e2e/score-grid.spec.ts:719-737`; `docs/backlog.md:976-985` ("From Step 53");
`ui/src/store/io.ts:37-62` (`update`).

- **Evidence:** 53.10 wrote the failing test for review 25 m3's conflict branch and found a real
  bug: with five colleague writes during one save (mock `beforeWrite` + `externalWrite`),
  `update` gives up after five attempts and throws `saveFailed(relPath, 'conflict')`, the score
  is not on disk, yet no toast shows and the footer says "● Alles opgeslagen". The test is kept
  as `test.fixme` and the item is moved to step 55 "check first". This is the one outcome the
  save design must never have: a teacher's entered score is lost while the screen says it is
  saved. Five writes to one student's file within one save is rare, but a busy PO grading or a
  sync burst from OneDrive (several queued colleague writes arriving at once) can produce it. The
  CLAUDE.md rule is "bugs: failing test first", then the fix, not a fixme across a release
  (0.46).
- **Fix:** find where the error is lost before the gate. Likely places, from the code: each
  `externalWrite` emits `data:changed`, and the grid's refresh of that student's row re-reads the
  file and may clear the pending/unsaved state of the cell before `saveCell`'s catch runs; or a
  row updater swallows the rejected promise. Make a `save_failed` from `update` always reach the
  cell (unsaved mark, footer count, persistent toast), independent of a refresh that arrives
  meanwhile, and un-fixme the test. If it cannot be fixed in 53, say so to the user explicitly as
  a known data-loss risk in the release notes, not only in the backlog.

### M2. 53.9c: a wiskunde group with an unknown subcategory drops out of every bovenbouw exam

`crates/maatwerk-core/src/rights/scores.rs:300-319,345-351`; `ui/src/domain/rights.ts:50-66`;
`ui/src/screens/scores/roster.ts:22`; `ui/src/domain/po.ts` (`matchingClasses`); commit
`e7e836f`; `docs/reference/data-files-v3.md` (score lock paragraph).

- **Evidence:** `teaches` and `groupFitsExam` require `group_sub == exam_sub` when the exam has
  `wisa`-`wisd`. A group whose subcategory is unknown (`None`/`null`) therefore never fits such an
  exam. The test asserts this on purpose ("A group whose subcategory is unknown fits only such an
  exam": `4awi`'s S4 is refused for T2 in the wisB exam). Such groups exist: the groepsindeling
  CSV import (`domain/groups.ts:176`) stores `parseGroupName(...).subcategory ?? undefined` and
  accepts a name like "4awi" (the parser's own comment: "4awi/5bwi are not recognised"); only the
  Groep bewerken form refuses it. For such a group, in every wisA-D exam of its jaarlaag:
  - Scores invoeren, the exam overview, the Berichten people list and the PO class list no longer
    list the group (`examGroups`, `matchingClasses`), so its students and their existing scores
    vanish from the grid without any message;
  - its own teacher can no longer write those students' scores for that exam (core and UI lock).

  Before this step the group was listed and editable. The commit message says "Exams or groups
  without a subcategory keep the old rule", the brief for this review says "lenient fallback when
  an exam or group has no known subcategory", but STATE records the user's answer as "such a
  group fits only such an exam". The three disagree, and `data-files-v3.md` does not mention the
  group case at all.

- **Fix:** confirm with the user which reading is meant, with the "4awi" example and its visible
  effect. If lenient (my reading of "lenient"): an unknown group fits every exam
  (`want.is_none() || sub.is_none() || *sub == want`, the same in `groupFitsExam`), which keeps
  today's behaviour for such groups and still fixes the user's 4wisD1/4wisB2 case. If strict as
  coded: add a Gegevenscontrole warning for a bovenbouw `wi` group without a recognised
  subcategory, a warning row in the CSV import, and the sentence in `data-files-v3.md`; and fix
  the commit-message claim in STATE. Either way, add the chosen case to both tests.

## Minor

### m1. 53.9c fails open when the exam file cannot be read

`crates/maatwerk-core/src/rights/scores.rs:52-57`; mock `ui/src/bridge/mock/mock-api.ts:1355-1357`.

- **Evidence:** `storage.read_json(&rel).ok().flatten()` turns a read error (a file OneDrive holds
  locked, a damaged json) into `None`, and `teaches(student, None)` counts every own group. So
  while the wisB exam file is unreadable, T1 may write S1's wisB scores, exactly the case 53.9c
  closes. The same function fails closed on an unreadable score file (review 35-36 m6, line 40);
  the exam read should match.
- **Fix:** distinguish "not found" (the exam is gone: today's rule, `nothing_for`) from a read
  error (return the error, or treat the exam as "no own group fits"). Add a core test with an
  unreadable exam file.

### m2. The refusal text is wrong for the 53.9c case

`crates/maatwerk-core/src/rights/scores.rs:70-74`; `ui/src/domain/rights.ts:288` (`lockTitle`).

- **Evidence:** T1 changing S1's wisB score gets "die leerling zit niet in een van je groepen", yet
  S1 is in T1's 4wisD1. A teacher who sees S1 in their own group will report it as a bug.
- **Fix:** when the student is in an own group that does not fit the exam, say so: "… zit niet in
  een van je groepen van wiskunde B" (subcategory label from the exam). The same for the lock
  tooltip in the grid.

### m3. "Wis filters" in an empty result is a dead end when only Eigen hides everything

`ui/src/screens/toetsen.ts:411`, `ui/src/screens/leerlingen.ts:184`,
`ui/src/screens/observaties.ts:152`; `ui/src/shell/filter-bar.ts:244` (`clearFilters`).

- **Evidence:** the empty state picks "Geen toetsen bij deze filters. Wis filters" whenever the
  year has exams (`all.length`). Per spec 2.4 (`step-50-filters.md:93-94`) "Wis filters" leaves
  Eigen and the search alone, so a teacher with "Eigen toetsen" on and no own exams (a new
  teacher, a new year) gets a link that changes nothing. Same on Leerlingen and Observaties.
- **Fix:** show the link only when a chip filter is active (the filter bar knows: "Filters (n)" >
  0); otherwise say what hides the list ("Geen eigen toetsen in 2025-2026."). Add a jsdom case.

### m4. Observatie bewerken narrows an "all" scope on any save

`ui/src/modals/observatie-edit.ts:108-114`; `ui/src/domain/obs-locks.ts` (`withUsedValues`).

- **Evidence:** for an older observatie saved without jaarlagen or schoolsoort (meaning "all"),
  the form now preselects only the values a linked test or rubric uses and writes them back into
  `obs`. A teacher who opens it to fix a typo and saves narrows it from every jaarlaag to, say,
  only 4, and it leaves the pickers and filters of the other jaarlagen. Before, the form made the
  teacher pick explicitly, so the narrowing was a choice.
- **Fix:** preselect every option (the meaning of "all"); the used values then lock as usual and
  nothing narrows unless the teacher unticks. Vitest for `withUsedValues` with that expectation.

### m5. Rights logic in a command handler

`src-tauri/src/commands.rs:341-349` (`update_presence`).

- **Evidence:** the "a gast writes only its own presence file" rule (review 35-36 n2) is
  implemented in the Tauri handler. CLAUDE.md: command handlers parse args, call core and map
  errors, no business logic. The CLI or another caller of `Presence::update` does not get the
  rule, and the core has no test of it.
- **Fix:** move the check into `maatwerk_core::presence` (pass the session to `update`, or add
  `update_as(session, …)`), test it there, keep the handler a call.

### m6. The search text survives a logout and the next user's login

`ui/src/screens/cards/search.ts:12-24`; `ui/src/screens/leerlingen.ts:65-70`.

- **Evidence:** the five new fields keep their text "in the field itself", and nothing clears
  them (or `leerlingenState.search`) at logout. On a shared PC or the digibord, the next teacher
  or the gast opens Opdrachten or Leerlingen with the previous user's search applied (possibly a
  student's name) and a list that looks incomplete. The filters are per user; the search is not.
- **Fix:** clear every `SEARCH_HOSTS` field and `leerlingenState.search` in the filter bar's
  logout path (`initFilterBar` or the logout handler). Add it to the jsdom logout test of 53.10.

### m7. Files over ~500 lines grew back

- `ui/src/shell/filter-bar.ts` is 603 lines (53.7 split it to 540; 53.9 and 53.9d added the
  slide, search hosts and the clear-click handler). Others now over the limit:
  `ui/src/modals/po-beoordelen.ts` 588, `ui/src/bridge/mock/mock-berichten.ts` 523,
  `crates/maatwerk-core/src/berichten/ops.rs` 522, `ui/src/screens/opdrachten.ts` 512,
  `ui/src/modals/rubric-editor.ts` 512, `ui/src/screens/toetsen.ts` 510. Only `opdrachten.ts` and
  `toetsen.ts` are on step 55's list.
- **Fix:** add the others to the step 55 split list; for `filter-bar.ts`, the search slots and the
  sidebar slide can go to `shell/filter-slots.ts`.

### m8. Test gaps

- Search (53.9d): the e2e checks the empty state per tab and one Opdrachten name, but none of the
  other match rules (a groep by teacher name, a toets by number, a resit by its original's title,
  a rubric by categorie, an observatie by uitleg, a version group shown when another version
  matches). The count assertion accepts both forms (`/^\d+ opdrachten? van \d+$|^\d+ opdrachten?$/`),
  so it cannot fail. A Vitest per screen filter (or one e2e per rule) and a fixed expected count.
- 53.9c: no test for the unknown-group case in the roster (M2), none for an unreadable exam (m1),
  and no e2e of the user's example in Scores invoeren (S1 locked for T1 in a wisB exam, editable
  in a wisD exam).
- M1's fixme.

## Nits

- **n1** `ui/src/bridge/mock/mock-api.ts:103`: the doc comment "The app version the mock backend
  reports…" now sits above `vakCodes` (the new helpers were inserted between it and
  `MOCK_APP_VERSION` on line 125).
- **n2** `ui/src/bridge/mock/mock-api.ts:250-252`: `stamps` and the doc line "What
  `validateDataFolder` and `stampIssues` report" are left after `stampIssues` was removed (7a m2).
- **n3** `docs/phase-2/step-19-grade-rules.md:245-248`: 53.10 changed the example inside the
  section of recorded user answers (decision 29: Cijfer 5,0 -> 5,4). The note says why, but it is
  the user's answer text: make sure the report to the user names it (STATE says "tell the user").
- **n4** `ui/src/screens/cards/search.ts:18-21`: the redraw timer runs even when the user has left
  the tab in those 120 ms; harmless, but the hidden tab re-reads its files. Check that the input's
  screen is still the active one before `rerender`.
- **n5** `ui/src/store/scores.ts:238-245`: `highestEnteredScores` now reads every score file of
  the vak on each call (review 41 n10). Fine at school sizes; a comment that it is called once per
  Toets bewerken open would keep it from being used in a loop.
- **n6** `ui/src/modals/rubric-editor.ts:183,195`: the button condition
  (`rubricHasBerichten(existing) && !isNew`) and the wiring condition (`existing && !isNew`)
  differ for the gast; it works because `wireRubricBerichten` finds no button, but one boolean
  would be clearer.

## Triage

Implementer, 2026-12-09. Gate re-run after the fixes (see STATE).

- **M1 fixed** (`a88075c`): the root cause was not a lost error. The persistent toast did show;
  the colleague's next `data:changed` replaced the unsaved input with "" (their file has no value
  for that cell) and cleared its mark, so the footer said "Alles opgeslagen" and the typed score
  vanished from the screen. `applyRemoteRecord` now replaces an unsaved cell only with a value the
  colleague's file has for it (3b n4 still holds). The `test.fixme` is a test again and retries.
- **M2 fixed** (`7451d01`): **user (2026-12-09): lenient.** A group whose subcategory is unknown
  fits every exam (core, TS mirror, mock); tests updated; `data-files-v3.md` says so.
- **m1 fixed:** an unreadable exam file refuses the score write (core test); a missing exam
  keeps "any own group". The mock has no locked files; its corrupt-exam case stays lenient.
- **m2 fixed:** "… zit niet in een van je groepen voor deze toets" when the student is in an own
  group that does not fit (core, mock, tests). The grid's lock tooltip already names the teachers
  who may edit, so it is right as is.
- **m3 fixed:** "Wis filters" shows only when a chip filter is on (`hasClearableFilters`).
  Not tested for the Eigen-only case (no fixture state gives an empty Eigen list): backlog.
- **m4 rejected:** an empty `jaarlagen` is not "all" in this app: Toets bewerken's picker
  (`toets-edit.ts:151`) and the Observaties filter (`observaties/filter.ts:53`) already leave
  such an observatie out. Preselecting the used values therefore narrows nothing that was
  visible; preselecting every option would widen it. No change.
- **m5 fixed:** `Presence::update_as` in core with a test; the handler only calls it.
- **m6 fixed:** a logout empties every tab search field (jsdom test); Leerlingen reads its field.
- **m7:** to step 55's split list (backlog).
- **m8 in part:** the count assertion now requires "N van M" with N < M. The per-rule search tests
  and an e2e of the wiskunde example in Scores invoeren go to the backlog; the 53.9c edge cases
  (unknown group, unreadable exam) have core and Vitest cases now; M1's fixme is resolved.
- **n1, n2, n5, n6 fixed** (`df6a30b`). **n3:** the user is told in the step report. **n4:** to the
  backlog (the filter bar moves the field out of its screen, so "still active" needs the screen
  name, not the DOM; one extra redraw).

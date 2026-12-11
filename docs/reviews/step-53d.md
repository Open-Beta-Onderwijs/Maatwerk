# Review: step 53d, several wiskunde subcategories (decision 188)

Reviewer: fresh-context subagent, 2026-12-10. Scope: `git diff 26058c8..step/53d-multi-subcategory`
(4 commits: `17cc3a0`, `0db60d7`, `118d1c3`, `dd88328`; 40 files). I checked the code against
decision 188 (both paragraphs in `docs/STATE.md`), the step 53d section of STATE, `CLAUDE.md` and
PLAN.md section 2 / Appendix C. I did not rely on the commit messages or STATE: each claim below was
read in the code. Checks run: `cargo test -p maatwerk-core --lib` (611 pass), `npx vitest run` on
`wis-subs.test.ts` and `mock-locks.test.ts` (18 pass). The tree is unchanged apart from this file.

## Summary

The core of the step is sound and the rules match between Rust and the UI/mock:

- **Reading.** `exam_wis_subs` (core) and `examWisSubs` (UI) agree: list first when it names a
  known variant, else `subcategory`, lower-cased, filtered to A-D, A-D order. `exam_wi_variants` /
  `examWiVariants` agree (onderbouw -> `wisob`, none -> any). Mixed case (`WisB`) is handled
  everywhere it is read (rights, numbers, badge, filter, Gegevenscontrole, which is now
  case-insensitive where it was not).
- **Rosters, rights, numbers.** `YearGroups::teaches` and `groupFitsExam` are the same rule
  (empty set or unknown group subcategory: fits; else membership). `byVariant` in `compute.rs` and
  `mock-numbers.ts` count an exam in each of its variants; no new grade formula: the numbers are
  the existing crate-driven computation over a filtered exam list (CLAUDE.md grade rule kept).
- **Number.** `exam_number` (Berichten badge) and `examNumber` give `5AC03`; `nextVolgnummer`
  counts over any overlapping variant; `renumberFor` excludes the family and gives the decision's
  example (`5A03` + C with `5C03` -> `5AC04`). The family shares the number through the
  Verzamelkaart (`shared.volgnummer`); toets-edit locks the field when there are attempts.
- **Store merge.** `withWisSubs` sets the other field to an own `undefined`, which wins in
  `{ ...old, ...updated }` (`upsertExam`, `saveExamFamily`, the Verzamelkaart's
  `{ ...resit, ...shared }`) and is dropped by JSON on the way to the core. `prepared` /
  `withExamDefaults` keep the key. I found no path that leaves both fields set.
- **Locks.** `subcategories` is a family field (dedup of the shared label works because the two
  entries are adjacent); `guard_wis_subs` runs for every member of a family save with the whole
  family's data; the mock mirrors it in the same order (before the PO scope rule). The obs guard
  (`fits_test_vak`, `vak_misfit`) and the mock / `obsLockedValues` "keep the last fitting chip"
  rule agree on what a write newly breaks.
- SPDX headers on every new file, Dutch UI text, English code; `src-tauri` untouched.

Two problems need fixing before the merge (M1, M2); the rest are small.

## Major

### M1. A legacy bovenbouw exam without a subcategory is narrowed without any lock, and the UI forces that narrowing on every save

`crates/maatwerk-core/src/locks.rs:483-499` (`guard_wis_subs`), `locks.rs:388` (`PO_SCOPE_FIELDS`
lost `subcategory`); `ui/src/modals/toets-edit.ts:468-475`; `ui/src/modals/po-gegevens.ts:254`,
`:319-326`; `ui/src/modals/herkansing.ts:260-265`; mirror `ui/src/bridge/mock/mock-locks.ts:124-170`.

Evidence: `guard_wis_subs` computes `removed = exam_wis_subs(old) - exam_wis_subs(new)`. For an
exam that had no subcategory (older data, which Gegevenscontrole warns about in
`validate.rs:1273`, so it exists), `exam_wis_subs(old)` is empty, so nothing is "removed" and the
write is free (the doc comment says so on purpose). But "no subcategory" means _every_ group fits:
choosing `wisa` takes away B, C and D. Before this step:

- a **PO** with data could not change `subcategory` at all (decision 8, `PO_SCOPE_FIELDS`); that
  lock is gone and nothing replaces it for this case, and the comment "a PO's jaarlaag lock covers
  its scope" does not hold (same jaarlaag, narrower set);
- a **toets** had no Subcategorie field in Toets bewerken, so it could not be narrowed from the UI.

Now `hasWisSubField` shows A-D for every wiskunde 4-6 exam, nothing is selected for a legacy exam,
and Opslaan refuses with "Selecteer minstens één subcategorie" (toets-edit 472, po-gegevens 324,
herkansing 263; PO edit no longer exempts a PO with data since `subsLocked = locks.family`). So
fixing a typo in the title of a scored legacy test forces the teacher to pick, say, A; the core
accepts it; the scores of the B/C/D students stay on disk but leave the score roster, the group
overviews, `byVariant`, the Toetsen filter and their teachers' write rights (`teaches`). The data
is not lost, but it disappears from every view, which is what the removal rule of decision 188
exists to prevent.

Suggested fix: in `guard_wis_subs` (and `guardWisSubs`), treat an old empty set on a wiskunde
bovenbouw exam as all of A-D: `removed = (old empty ? WIS_SUBS : old) - new` (only when the
exam's subject is `wi` and jaarlaag >= 4, so other vakken stay free). Failing core test first:
a legacy `wi`/jaarlaag 5 exam without subcategory, a 5wisB student with scores, a write with
`subcategory: "wisa"` must be refused. In the three forms, let an exam that has no subcategory be
saved with none chosen (keep it as it is), or at least only require a choice when the field was
touched.

### M2. Rapport: a student whose subcategory has no advice file gets another subcategory's leeradvies, not `wi_<jaar>`

`ui/src/services/rapport.ts:60-72` (`loadAdviesByVariant`), `:95`; `ui/src/domain/rapport.ts:388`.

Evidence: decision 188 says the leeradvies is "the file of the student's own group's subcategory
(`wisa_<jaar>`, fallback `wi_<jaar>`)". `adviesData` is `loadAdviesData(exam)`, which tries
`rttiExplFileCandidates(exam)` = `wisa_5`, `wisc_5`, ..., `wi_5` for an A+C exam, so it is the
**wisA** file whenever that exists. `loadAdviesByVariant` reads only `[rttiExplFilePath(v, jaar)]`
per variant; when `wisc_5.json` is missing, `adviesByVariant.wisc` is absent and
`advies: (variant && adviesByVariant[variant]) || adviesData` gives the wisC student the wisA
leeradvies (and wisA grenswaarden). The helper `rttiExplFileCandidates(exam, 'wisc')` that would
give `wisc_5` -> `wi_5` exists and is tested (`wis-subs.test.ts:146-156`) but is not used. This is
text a student receives on paper.

Suggested fix: in `loadAdviesByVariant` use `findAdviesData(rttiExplFileCandidates(exam, v), api)`
so every variant of the exam gets its own file or `wi_<jaar>` (and `defaultTabData()` when neither
exists), and keep `adviesData` only for the uitleg and for students without a variant. Add a test
of `compileRapport` / `buildRapportData` with an A+C exam, a `wisa_5` file and a `wi_5` file only:
the C student's leeradvies rows come from `wi_5`.

## Minor

### m1. The observaties are saved before the test, so a refused test save leaves them widened

`ui/src/modals/obs-variants.ts:42-43`; `ui/src/modals/toets-edit.ts:478-496`;
`ui/src/modals/herkansing.ts:268-285`.

The order follows the decision ("OK saves the observaties ... and then the test"), but the test
save can still be refused after the observaties are written: `guard_wis_subs` (remove C with C
scores and add B in the same edit: the observatie gets WisB, the test keeps C and not B), a CAS
conflict, a family mismatch. Also a second observatie can fail after the first was saved. Nothing
is lost (the observatie only gains a variant), but the teacher sees an error and a changed
observatie. Cheap mitigation: check the removal rule before asking (the UI knows the family and
the scores: `Store.examHasScores` / a dry-run), or say in the error toast that the observaties were
already linked. Otherwise record it in `docs/backlog.md`.

### m2. A save is blocked whenever a linked observatie cannot be widened

`ui/src/modals/obs-variants.ts:23-44`, `ui/src/modals/toets-edit.ts:478`.

The check runs on every Opslaan of a wiskunde test, also when the subcategories did not change.
An older link that already misses a variant (e.g. an onderbouw test whose observatie names only
WisA: before this step it fitted, now it needs Wis OB) makes every later save of the test ask, and
Annuleren blocks the save entirely. If the observatie cannot be written (read-only folder, a
conflict, an observatie of another sectie the teacher may not edit), the test can no longer be
saved at all. Consider asking only for observaties newly linked or when the subcategories changed,
and leave pre-existing misfits to Gegevenscontrole, as the decision does for the write guard.

### m3. Missing tests for the mock and the UI flows of the rules

- `ui/src/bridge/mock/mock-locks.test.ts` is unchanged: `guardWisSubs` and the new variant branch
  of `guardObs` (`mock-locks.ts:279-292`) have no unit test, so parity with the core rests on the
  e2e only.
- `addMissingVariants` (`obs-variants.ts`) has no unit test (cancel -> nothing saved; OK -> the
  right variants appended once; legacy `subject` field).
- `buildRapportData` choosing `adviesByVariant[variant]` per student is not tested (only
  `studentAdviesVariant`; see M2).
- No core test for a student in an A group and a C group when C is removed (refused because of
  their A-legit data; see n1) and none for the legacy narrowing of M1.

### m4. The Verzamelkaart now always writes the parent's `volgnummer` into every attempt

`ui/src/modals/herkansing.ts:267`, `:276-280`.

`shared` gets `volgnummer: wisSubs.volgnummer()` for every wiskunde 4-6 family, also when the
subcategories did not change, and is spread over each resit. Attempts are created with the
parent's number (`...parent`, line 160), so for normal data nothing changes; older data where an
attempt has its own number would silently be renumbered by an unrelated edit (periode, weging).
Set `volgnummer` only when `renumberFor(...).before !== .after`.

## Nit

### n1. Removing a subcategory is refused because of a student who also sits in a group that stays

`crates/maatwerk-core/src/locks.rs:500-515` (mock `mock-locks.ts:146-163`). A student in 5wisA1
and 5wisC1 with scores blocks removing C from an A+C test although their data still fits through
A. Conservative and identical in core and mock, so harmless; document it in the decision or
exclude students who are also in a group of a subcategory that remains.

### n2. Order-sensitive family comparison of `subcategories`

`locks.rs:318-325` (`same`) compares arrays by order. The UI always writes A-D order
(`withWisSubs`), so only hand-edited or older-tool data can trip "De pogingen verschillen in
subcategorie". Comparing `exam_wis_subs` of both sides for this field would be more robust.

### n3. Variant letters and labels are built in four places

`ui/src/modals/wis-sub-field.ts:12` (`LETTERS`), `ui/src/modals/po-gegevens.ts:84`
(`SUBCATEGORIES`) and its own copy of the renumber note (`po-gegevens.ts:263-270`, same text as
`wis-sub-field.ts:57-60`), `mock-locks.ts:290` (inline label instead of `variantLabel`). Use
`wisLetters` / `variantLabel` and let the PO form use `wireWisSubs`, so the note text and the
letters have one source.

### n4. Schema says `minItems: 2`, readers accept one

`docs/schemas/exam.schema.json:25-31`. `exam_wis_subs` / `examWisSubs` accept a one-element list
(fine, lenient); the schema description could say the writer never writes fewer than two but a
reader accepts it.

## Resolution (2026-12-10)

- **M1** fixed with the user's decision 189 (MC): a one-time start-up fix
  (`migrate/wis_subs.rs`, as the stamklas fix: claim, backup zip, `minAppVersion`, marker
  `wiskundeSubcategorieen`) gives every wiskunde exam without a subcategory one: 1-3
  `onderbouw`; 4-6 the subcategories of the groups of the students with data in its family, all
  four without data or when a scored student is in no group of a known subcategory. The core
  (`wis_sub_problem` in `guard_exam`) and the mock then refuse a wiskunde exam without one. A
  4-6 exam that had none counts as A-D for the remove rule (`wis_subs_in_effect`). The PO rule
  stays the test rule (user). The fixture generator writes what the fix gives (school fixture
  hash changed; tiny and the numbers golden unchanged; numbers parity on school passes). Failing
  test first: `an_older_wiskunde_exam_without_a_subcategory_counts_as_all_four`.
- **M2** fixed: a student's advice is their own subcategory's file, else `wi_<jaar>`, else the
  defaults (user); a multi-subcategory exam's own advice is `wi_<jaar>` only. Tests for
  `loadAdviesByVariant` and `buildRapportData`.
- **m1** kept: the user's text says the observaties are linked "met het opslaan", and a widened
  observatie (one more subcategory, confirmed by the user) is harmless; the other order could
  leave a test linked to an observatie that does not fit it.
- **m2** kept by design (decision 188: every link fits every subcategory of the test); a gast
  cannot edit tests, and a docent may write observaties of the vak.
- **m3** fixed: mock lock tests (remove rule with the family, the write rule, the observatie
  variant chips), rapport tests; `addMissingVariants` is covered by the two e2e tests.
- **m4** fixed: the Verzamelkaart writes the number only when the subcategories change.
- **n1** kept (strict, as the user's "no student of it has scores"); **n2** the UI and the fix
  always write A-D order; **n3**, **n4** left (small, and one reader per side).

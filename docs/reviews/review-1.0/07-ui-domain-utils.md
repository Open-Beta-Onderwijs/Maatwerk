# Review 1.0, chunk 07: UI domain and utils

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at 93773c3.

Scope: `ui/src/domain/` (97 files) and `ui/src/utils/` (19 files).

Read: `CLAUDE.md`, ADR-0011, `docs/reviews/security-1.0.md` (findings and n3),
`docs/reviews/review-1.0/06-tauri-bridge-store.md` (M2), the override and decision-29 parts of
`docs/phase-2/step-19-grade-rules.md`; every non-test source file of both folders, the rights
tests (`rights.test.ts`, `rights-access.test.ts`) and the list of the other tests by name. For
parity: `crates/maatwerk-core/src/rights.rs` (`score_file`, `rtti_template_vak`, `vakken_fit`,
`check_user_write`), `rights/access.rs` (whole), `rights/scores.rs` (whole), `total_exam.rs`,
`snapshots.rs` (`Settings::from_json`), `numbers/format.rs`, `maatwerk-grades` `stats.rs`, and
the reference `store.js` / `modals/rapport.js` where a port was in doubt. A script listed every
export with no user outside its own file and the tests. No code was changed, no checks were run.

## Summary

The domain layer keeps to the grade-number rule well. Every grade, mean, SD, percentage, best
attempt, average format and histogram goes through `coreCall` into the WebAssembly build; the
TypeScript only formats (`format.ts`), compares with crate results (`isFail`, `round1`) or counts
(fail counts, bins). I found no formula of its own for a grade number; the remaining
`toFixed` and range checks are formatting or input checks (n1, n2).

`domain/rights.ts` after 55a.3g agrees with `rights/access.rs` on every path kind, every read rule
and every refusal text I traced, including the gast's opdracht rule, the observatie rule of
decision 219 and the bestuur group rule. The one real disagreement is older: the TypeScript still
reads numeric student, docent and observatie ids as text, the core since 0.47 does not, and a test
pins the old behaviour (m1).

No blocker and no major. The minors are a rapport that drops students whose stamklas does not
start with a digit (reference behaviour, not recorded as a quirk), two different "opdracht belongs
to vak" rules, a group import that merges group names that differ only in non-ASCII characters,
and student sorting that depends on the OS locale. No file is over 500 lines.

## Findings

### Blockers

None.

### Majors

None.

### Minors

**m1. `rights.ts` reads numeric ids as text; the core does not (mock and UI disagree with the
rule).** `ui/src/domain/rights.ts:110-113` (`strList` keeps numbers as `String(x)`), `:81-82`
(`ownStudentIds`: `String(d)`, `String(s)`), `:222-223` (comment "As the core's `str_list`:
numbers count as their text (review 35-36 n4)"). The core changed in 0.47:
`crates/maatwerk-core/src/rights/scores.rs:170-173` `id_string` is `v.as_str()` only
("strings; 0.47 turned older numbers into text"), and `YearGroups::read` uses the same
`str_list` for `docenten` and `student_ids`. Concrete case, pinned by
`ui/src/domain/rights.test.ts:138-141`: an exam with `obs_ids: [7]` and a non-own student whose
observations go from `["7"]` to `[]`. The
TypeScript says refused (7 is listed); the core lists nothing and allows it. The same holds for a
group with a numeric student or docent id: the UI unlocks the cells (`editableStudents`), the core
refuses the save with "zit niet in een van je groepen". Why it matters: the mock no longer
behaves as the core for these files, the comment is stale, and a test asserts the old rule. Data
from before 0.47 is the only source, so the impact is small. Fix: make `strList` (and the
`String(...)` in `ownStudentIds`) take strings only, flip the assertion in `rights.test.ts:141`,
and drop the stale comment; or, if numeric ids must still work, change the core instead (user's
call).

**m2. The toets rapport leaves out every student whose stamklas does not start with a digit.**
`ui/src/domain/rapport.ts:367-369` filters by
`jaarlaagFromStamklas(s.stamklas) === String(exam.jaarlaag)`, and `ids.ts:33-36` reads only
leading digits. A school that names classes "H4a" or "V5b" gets an empty rapport for every exam,
without a message, although `Student.jaarlaag` (imported from the CSV `Jaarlaag` column,
`csv.ts:125`) holds the year. This is the reference's behaviour (`_reference/renderer/modals/
rapport.js:190`), so the port is faithful, but it is not in `docs/reference/quirks.md` (B10 is
about N-only students). The profile modal (`modals/profile/data.ts:105,146`) and Groep bewerken
use the same rule. Fix: record it as a quirk and ask the user whether to fall back to
`student.jaarlaag` when the stamklas has no leading digits (that changes rapport output, so it is
a stop-and-ask item).

**m3. Two rules for "this opdracht belongs to vak X".** `ui/src/domain/opdrachten.ts:44-48`
(`opdrachtFitsVak`): case-sensitive (`v === subject`, `WI_VARIANTS.has(v)`) and the bare `wi`
fits nothing. `ui/src/domain/vakken.ts:38-44` (`vakkenFit`, the core's `vakken_fit`):
case-insensitive and `wi` fits `wi`. The Opdrachten tab (`screens/opdrachten/filter.ts:54`,
`screens/opdrachten.ts:92`) and the gast read rule use `vakkenFit`; Opdrachten genereren
(`modals/opdrachten-genereren/lists.ts:47`) and the default coupling (`opdrachtMatchesExam`) use
`opdrachtFitsVak`. An opdracht with `vakken: ["NAT"]` or `["wi"]` (hand-edited, or written by an
older version) shows on the Opdrachten tab of its sectie and may be edited there, but is never
offered or coupled to a test of that vak. `opdrachtMatchesExam` itself lowercases for the
wiskunde variants (`:64`) but not for other vakken. Also `WI_VARIANTS` (`opdrachten.ts:37`)
duplicates `WI_VARIANT_CODES` (`vakken.ts:16`). Fix: build `opdrachtFitsVak` on `vakkenFit`, with
the bare-`wi` exclusion as an explicit extra check if that is still wanted (step 50.0b), and keep
one variant list.

**m4. The group import merges names that differ only in non-ASCII characters.**
`ui/src/domain/groups.ts:270-274` `nameKey` lowercases and replaces every run of characters
outside `[a-z0-9]` by `-`. "3é nat" and "3è nat" both become `3-nat`; a name of only non-ASCII
letters becomes the empty key, so all such names share one id. `withImportIds` (`:281-294`) then
gives two different groups one id: within one file the later row overwrites the earlier group, and
against existing groups a re-import replaces a different group (D34 overwrite, with its student
list shown as removed in the overview). The rule is the v1 slug on purpose (review 7a m7), and
Dutch group names are mostly ASCII, so this is rare. Fix: fold diacritics before the slug
(`normalize('NFD')` and strip marks, as `berichten.ts:247-251` does) and keep non-Latin letters
(`\p{L}` with the `u` flag); a name whose key is empty gets a fresh id.

**m5. Student order depends on the OS locale and differs per screen.** `ui/src/domain/ids.ts:43-47`
(`sortStudents`, applied to the shared `students-<year>.json` on every write via
`store/groups.ts:31`) and `cohorts.ts:92-99,134` (`compareGroups`, cohort members) call
`localeCompare` without a locale, so the webview's default locale decides: two PCs with different
Windows display languages sort the shared students file differently and each save reorders it.
Elsewhere the order is Dutch (`'nl'`) but not the same rule: `po.ts:110-122` achternaam, voornaam,
id; `rapport.ts:412-416` group, achternaam only; `opdrachten.ts:282-291` group, achternaam,
voornaam, full name. Two students with the same achternaam therefore swap places between the
rapport and the PO screens. Fix: one `compareStudents` with `'nl'` for every list, and `'nl'`
(numeric) in `sortStudents` and `compareGroups`.

### Nits

**n1. Formatting with `toFixed` instead of the crate's rounding.** `po-grading.ts:219-222`
(`signedPoints`: `Math.abs(n).toFixed(1)`) and `format.ts:46` (`formatFixed` with 2 or more
decimals: `x.toFixed(digits)`). The values are one-decimal line sums and spinner values, so the
result is the same today, but `formatFixed(n, 1)` (crate `round1`) is the one rule; use it in
`signedPoints`.

**n2. The override range is checked before rounding, in the UI.** `scoregrid.ts:60-64`
(`parseGradeInput`) refuses 0,96 and 10,04, which the crate would show as 1,0 and 10,0. The range
is not in the grade rules (`step-19-grade-rules.md` "Override"). Either check the rounded value or
add the range to the crate.

**n3. Dead or test-only exports.** No user at all: `BackendRole` (`rights.ts:11`), `sameId`
(`types.ts:218`). Only tests: `GRADE_GROUP_MIDPOINTS` (`utils/grades.ts:10`, also a hard-coded
copy of the crate's grade groups), `studentsFromCsvRows` (`csv.ts:144`), `resetSlice`,
`resetGutterSupport` (test hooks, fine). About 100 further exports are used only inside their
own module (most of `rapport.ts`'s helpers, `SEC_ROMAN`, `nextLetter`, the `PoRapport*` types);
dropping `export` would shrink the public surface.

**n4. Orphaned doc comment.** `rapport.ts:163-168` documents `sanitizeTypstMarkup` but sits above
`normaliseForTypst` (two JSDoc blocks in a row); the function at `:185` has none.

**n5. `cascadeStructure` clamps to 14 for 10-entry tables.** `question-structure.ts:91,94`:
`SEC_ROMAN[Math.min(currentSec - 1, 14)]` gives `undefined` for sections 11-15. Clamp to
`SEC_ROMAN.length - 1`.

**n6. Two id generators without randomness.** `rubric.ts:168-172` (`makeId`, rubric and
category ids, also the rubric's file name) and `po.ts:139-144` (`newGroupId`) use
`Date.now()` plus a per-window counter starting at 1; two PCs creating a rubric in the same
millisecond get the same id. `v2.ts:316-327` (`opaqueId`) already adds random characters; use it.

**n7. Number parsing accepts more than a teacher types.** `format.ts:86-88` (`parseDecimal`) and
`v2.ts:260-263` (`normalStudentId`) use `Number()`, which takes `0x1F`, `1e1` and (for the id)
`Infinity`, `-5`, `1.5`. A score typed as `0x2` is stored as 2. Low risk; a decimal regex as in
`po-grading.ts:224-229` (`parseLineValue`) would be stricter.

**n8. Vak names in six tables that disagree.** `editor-header.ts:100-109` ("Wiskunde OB"),
`rapport.ts:126-139` ("Wiskunde" for `wisob`), `vakken.ts:5-14` and `wis-subs.ts:90-92` ("Wis
OB"), `csv-import.ts:159-164`, `cohorts.ts:42-47` ("wiskunde A"). Some differences are deliberate
(chips vs rapport), but one table with named variants would keep them in step.

**n9. Layering.** `po-rapport.ts` calls `coreCall('calcResults', ...)` directly in three places
(`:111`, `:160`, `:195`) instead of `grades.calcResults`, and builds HTML (`skippedNoticeHtml`,
importing `utils/html`); the rest of `domain/` returns data and leaves markup to screens.
`changelog.ts:221-225` has its own copy of `esc`.

**n10. Small edge cases.** `berichten.ts:139-146`: a message stamped a little in the future (a
colleague's clock ahead) gives `diff` -1 and a full date instead of "vandaag"; an unparsable ISO
gives "undefined NaN undefined". `idle.ts:101-109`: if `run` throws, `done` never resolves.
`rights.ts:343-344`: `afbeeldingen/.png` has stem `.png`, the core's `rsplit_once` gives `""`
(harmless: neither is a user id). `rights.ts:429-436` compares nested group fields by
`JSON.stringify` (key order counts), the core by value; group files have no nested objects
besides `_meta`, which is excluded.

## Checked and fine

`core.ts` (memory handling of the ABI: reads after the call, frees all three buffers);
`grades.ts`, `attempts.ts`, `statistics.ts`, `numbers.ts`, `cards.ts`, `cohorts.ts`
(`cohortCardNumbers` uses `statsOfAverages`/`histogramOfAverages` on raw values) only type and
forward crate results. `readFormat` matches `numbers/format.rs` (`one`, `whole_decimalen`) on
missing, null and bad values. `total-exam.ts` matches `total_exam.rs` field by field.
`snapshot-settings.ts` limits match `Settings::from_json`. `gebruikers.ts` field lists match
`ADMIN_USER_FIELDS`/`PIN_USER_FIELDS` and `public_user`. `rights.ts` `pathKind` matches
`kind_of` for every arm (berichten first, case-insensitive folders, `json_stem` length rule,
opdracht `json` flag, score and RTTI paths); `mayReadPath` and `otherWriteRefusal` match
`may_read` and `check_other_write`, texts included; `teacherMayWrite` matches
`check_score_write` for teachers apart from m1. `v2.ts` refuses a students file that is not
`{ students: [...] }` and keeps its other keys on write. `po-grading.ts` keeps stored own lines
untouched. `scoregrid.ts` summary rows re-read the grid's own formatted cells; the round trip is
exact because the cells hold crate-rounded values. SPDX headers: present in all 116 files. No
TODO/FIXME.

## Test coverage

Most modules have a colocated `*.test.ts` or a golden test under `ui/tests/domain/`; grade
modules are covered through the WASM parity tests and the goldens. Gaps:

- `rights.test.ts:138-141` asserts the pre-0.47 numeric-id rule (m1); there is no shared case
  list with `rights/tests.rs`, so drift between mock and core is found only by reading.
- `snapshot-settings.ts` (limits copied from Rust) and `utils/spinners.ts` (snapping and decimals)
  have no unit test.
- No test for the stamklas filter of `buildRapportData` with a non-numeric stamklas (m2), for
  `opdrachtFitsVak` with upper-case or bare `wi` vakken (m3), or for `withImportIds` with
  non-ASCII names (m4).
- `berichten.ts` date labels take `now` as a parameter, so they are testable; no test covers a
  timestamp after `now`.

No flaky or clock-dependent unit tests found: date-dependent functions take `now` as an argument.

## Files over ~500 lines

None in scope. Largest: `domain/rights.ts` 496 (two halves: score writes and the 55a.3 read/write
rules; a split into `rights-scores.ts` and `rights-access.ts` would mirror the Rust modules and is
worth doing when it next grows), `domain/rapport.ts` 470 (no split needed), `domain/scoregrid.ts`
341, `domain/berichten.ts` 339, `domain/po-rapport.ts` 331, `domain/po.test.ts` 317.

## Seen outside scope

- `crates/maatwerk-core/src/rights.rs:221`: `score_file` calls `file.split_at(file.len() - 5)`
  without a char-boundary check; a path such as `2025-2026/scores/nat/éééé` (8 bytes, split at
  byte 3, inside a character) panics. `kind_of` calls it for every read and write path from the
  UI. `json_stem` and `rtti_template_vak` already check `is_char_boundary`; do the same here.
- `crates/maatwerk-core/src/rights/scores.rs` compares entries with `serde_json::Value` equality,
  where `7` and `7.0` differ; the TypeScript rule treats them as equal. A record holding `7.0`
  (hand-edited) that the UI re-saves as `7` reads as a change to that exam. Only relevant for a
  teacher writing a non-own student; worth a Rust test.
- `ui/src/screens/scores/csv-export.ts:22`: the Excel formula guard (security review n3) is not
  in yet; STATE lists it for the 55a.4 fix round, so this is a reminder, not a regression.

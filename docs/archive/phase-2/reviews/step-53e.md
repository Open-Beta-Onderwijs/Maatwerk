# Review: step 53e, onvoldoende counts and the card's score warning (decision 191)

Reviewer: fresh-context subagent, 2026-12-11. Scope: `git diff 11c858b..step/53e-onvoldoende`
(2 commits: `0b36837`, `7d5a53e`; 25 files). I checked the code against the user's four requests
and decision 191 in `docs/STATE.md`, `CLAUDE.md` and PLAN.md section 2 / Appendix C, and read
the crate functions involved (`stats`, `histogram`, `stats_of_averages`, `histogram_of_averages`,
`is_fail`, `is_fail_shown`, `ScoreValue::of`, `score_points`). Checks run: `npx vitest run` on
the four touched unit test files (32 pass). E2e not run. The tree is unchanged apart from this
file.

## Summary

The counts are sound and stay inside the grade-number rule:

- **Groepen cards** (group and jaarlaag): `failCount` sums `histogramOfAverages` left of
  `passBin`. `histogram_of_averages` places a value by its shown value in hundredths and
  `pass_bin` is 5 (bins 0-4 hold shown values below 5,50); `stats_of_averages` fails on
  `is_fail_shown(shown) < 5,5`. `AverageFormat::new` refuses more than 2 decimals, so the two
  always agree, also for afkappen 2 (5,47) and afronden 2 (5,45); the crate test
  `histogram_of_averages_agrees_with_the_fails` pins this. Core (`compute.rs:427-428`),
  `cohorts.ts:184-185` and the mock build stats and histogram from the same `raws` and format, R
  and SE alike.
- **Toetsen cards**: `isFail` (WASM `is_fail`) over `numbers.grades`, the same list the core's
  `stats(&grades)` counted with the same `is_fail`. Count and percentage agree (Verzamelkaart:
  best attempt per student on both sides).
- **Overviews**: `failsSummary` counts `Shown.fails` (core `is_fail_shown`, or `shownOf` in unit
  tests) and takes the percentage from `statsOfAverages` over the same rows' `raw`, under the
  part's own format, as the GEMIDDELDE row does. The jaarlaag rows are de-duplicated (a student in
  two classes is a row under the first class only), so the subtitle counts each student once; the
  class rows use the same `sec.rows` as the class's own means and "n leerlingen".
- **Subtitle flow** (`group-overview/index.ts`): `model` is declared before `openModal` calls
  `subtitle()`, the users promise and the model build both call `showSubtitle()` and either order
  gives the full text; a refresh reopens a new dialog (new element, new closures; `openModal`
  replaces by key); a failed load leaves the subtitle without a count. Text goes in through
  `textContent`; the class row escapes it.
- Dutch UI text, "onvoldoende" without plural as decided, SPDX headers on both new files.

One real problem: the score-warning fix silences a case where the card was right (M1), and the
tests that are meant to pin the fix pass without it (m1).

## Major

### M1. The card no longer warns for a stored comma string that the crate grades as 0 points, and the diagnosis "stored N" does not hold

`ui/src/domain/scoregrid.ts:102-123` (`isInvalidScore`, `invalidScoreIds`),
`ui/src/screens/toetsen.ts:112-120`, `ui/src/domain/scoregrid-invalid.test.ts:19`.

**Stored N is not what the card saw.** The commit and STATE say that the old check
(`Number(v)`) flagged a stored `"N"` (format v2). But every score record the card reads comes
through the Store, and the Store decodes files with `v2.decode` (`store/cache.ts:130`,
`store/io.ts:45`, `store/scores.ts:192`), which maps `"N"` to `null` (`domain/v2.ts:58`). The old
check skipped `null` (`if (v === undefined || v === null) return false`). So a typed N never
reached `Number("N")`, and the old card did not warn for it.

**A comma string is a real problem.** The old check did flag a stored string such as `"2,0"`.
The grid and the crate disagree about that value:

- Grid: `grid-data.ts:38` shows it as `2,0`. `scoreTint` and `computeRowStatus` parse it with
  `parseDecimal` (comma accepted), so the cell and row look fine. `rowQuestionScores`
  (`scoregrid.ts:141-142`) sends the number 2 to the crate, so the grid's Cijfer uses 2 points.
- Crate: everywhere else the stored record goes to the crate as it is (core numbers, cards,
  overviews, rapport, statistics). `ScoreValue::of` → `number_of` → `parse_number` uses
  `str::parse::<f64>`, which refuses `"2,0"`. The value is `Invalid` and earns 0 points
  (`model.rs:225-249`; decisions 4, 5).

Such a string is not only hypothetical. `normalizeScore` keeps an out-of-range input as typed
(`{ cell: raw, value: raw }`, `scoregrid.ts:82`). Pasting `2,0` from Excel into a 1-point
question stores the string `"2,0"` (shown red at that moment). Raising that question's maximum
later is allowed: `maxRefusal` only blocks lowering, and `highestEntered` skips strings. After
that the grid shows the cell as a normal score, while the stored record still counts it as 0.
That matches the user's report exactly: a pasted "2,0" from Excel, the card warning, and a score
modal where everything looks fine. The new `isInvalidScore` reads the stored value as the grid
does, so the warning goes away but the 0 points stay in every grade outside the grid. The unit
test pins `q1: '2,0'` as valid.

Suggested fix (the data side needs the user's decision; a crate change needs their OK anyway):

1. For stored values, the card should use the crate's reading, not the grid's text parsing:
   valid when the value is `null`/`undefined`/`"N"`, otherwise invalid when
   `scorePoints(rawStoredValue, max) === null` (pass the stored value itself, not
   `parseDecimal(v)`). Keep the vraag label. Failing test first: a record `{ q1: "2,0" }` with
   max 2 must give `['q1']`.
2. Ask the user how the grid and the crate should agree on such strings, with worked examples.
   Example: question max 2 (after a raise from 1), stored `"2,0"`, other questions 6 of 8
   points.
   - (a) Crate accepts a decimal comma in stored strings: the stored grade uses 8 of 10 points,
     as the grid already shows.
   - (b) The grid marks a stored non-number string as invalid (tint and row status), so the
     teacher retypes it: the grid then shows 6 of 10, as the crate counts it.
   - (c) Normalise the stored string to a number when the maximum changes or the grid loads:
     this is a data write, a STOP-gate item.

   Record the case in `docs/reference/quirks.md` if the reference behaves the same way
   (`_reference/renderer/screens/scores.js:677-683` stores the raw string too).

3. Correct the STATE entry and the Wat is nieuw line ("bijvoorbeeld bij een N") once the cause
   is settled.

## Minor

### m1. The tests that pin the warning fix pass without it

`ui/e2e/score-grid.spec.ts` G14d, `ui/src/domain/scoregrid-invalid.test.ts`.

- G14d's first half types N and pastes `2,0`. The grid stores `"N"` and the number 2 (as the
  test itself asserts), and the card reads `null` and 2. The old check also gave no warning for
  that, so `toHaveCount(0)` would pass on `11c858b`. The second half (9 in a 4-point question)
  was flagged before too; it only pins the new "(vraag III3)" text.
- The "failing test first" unit test feeds `"N"` straight to `invalidScoreIds`. The card never
  sees that value (M1).

After M1: seed a score file with `"2,0"` on a question whose max is 2 (`seedFiles`), and assert
that the card names that vraag. That test fails before the fix and passes after it.

### m2. The group overview's plain subtitle has no e2e test

The user's main example ("22 leerlingen · 2 onvoldoende (9%)", a group without an SE column) is
covered only by the unit test of `failsSummary`. Both e2e cases (3a nat with a PTA test, the
jaarlaag) take the "R: … · SE: …" branch. Add one assertion for a lower-school group without a
PTA test, and compare it with that group's card, as the jaarlaag test already does.

## Nit

### n1. A misplaced doc comment in `format.ts`

`ui/src/domain/format.ts:22-29`. `failCountText` was inserted between `formatFixed` and its doc
comment ("A statistic … with a fixed number of decimals"). That comment now sits above
`failCountText`'s own comment. Move `failCountText` above it.

### n2. An unreachable fallback with the old text

`ui/src/screens/cards/card-html.ts:110`. `l.hist ? … : \`${s.fails}% onvoldoende\``: the core,
`cohorts.ts`and the mock always send a histogram with the stats. The fallback can never show,
and if it ever did it would show the old wording. Drop it, or make`hist`non-null in`GroupLayer`.

### n3. The jaarlaag class rows can differ from the class's own card

A student in two classes of the cohort is counted only under the first class (decision 162). So
a class row's "n leerlingen · x onvoldoende (y%)" can differ from that class's Groepen card and
group overview. This is consistent with the existing count and means of the row, so it is not a
bug. Mention it if the user asks why the two differ.

### n4. `examQuestionLabels` per invalid student

`ui/src/screens/toetsen.ts:117`: the labels are built again for every student who has an
invalid score. Build them once per exam, before the loop.

## Second review (grade-touching code)

Reviewer: fresh-context subagent, 2026-12-11, at the user's request. Scope: `git diff
7d5a53e..3bbbab9` (decision 192) and how it meets `0b36837`; `9cc9b06` (the rename) only checked
for breakage (none). Checks run: `cargo test -p maatwerk-grades` (all pass, including
`score_points_read_a_decimal_comma` and the `string-numbers` exception), `cargo test -p
maatwerk-core --lib score_numbers` (2 pass), `npx vitest run` on `tests/domain/grades.test.ts`,
`tests/domain/scoregrid.test.ts`, `src/domain/scoregrid-invalid.test.ts`,
`src/domain/question-locks.test.ts` (70 pass). E2e not run. No source edits.

What holds, with evidence:

- **`ScoreValue::of`** (`crates/maatwerk-grades/src/model.rs:226-236`). Only the `String` arm
  changed; `number_of`/`parse_number` (`model.rs:18-29`) are untouched, so wegingen
  (`opt_weight`), n-terms and the other `opt_number` fields still read no comma, and `Override`
  still takes only JSON numbers (`opt_json_number`). `replacen(',', ".", 1)` before
  `parse_number`'s `trim` matches the UI's `parseDecimal` (`format.ts:74-75`: trim, then the
  first comma). Worked through: `"1,5,0"` -> `"1.5,0"` invalid; `"1.234,5"` -> `"1.234.5"`
  invalid; `""` and `"  "` invalid; `" n "` N (the N arm comes first); `"-0"` -> -0.0, valid
  (`(0.0..=max).contains(&-0.0)` is true), 0 points; `"inf"`, `"NaN"`, `"1e400"` -> non-finite,
  filtered, invalid; `"1e0"`, `"1E+1"`, `".5"`, `"5."`, `"+5"` read as in JS. Every crate reader
  of a stored score goes through `ScoreValue::of` (`grade.rs:172`, `grade.rs:262` for PO
  categories, `rapport.rs:28`, `rapport.rs:81`; `score_points` for the WASM `scorePoints`).
- **Number versus text over the max, in the crate.** `"9"` already parsed to `Points(9)` before
  this change; only the comma was new. So storing an over-max or negative value as a number
  instead of text changes nothing in the crate: both give `Points(p)`, `valid_points` `None`, 0
  points, not gradeable (`grade.rs:172-176`). `has_data` (`locks.rs:20-33`), `entryState`
  (`toetsen.ts:116`), Gegevenscontrole (`validate.rs:1345-1356`, number-or-string only) and
  `vraagScoreMatches` (`opdrachten.ts:149-157`, same result for `-1`/`"-1"`) are type-agnostic.
  The one reader that is not is `highestEntered` (m2-1).
- **Goldens.** `string-numbers`: q1 `"1.5"` 1,5 (R 75), q2 `"1,5"` now 1,5 (T1 75, was 0), q3
  `" 2 "` 2 (T2 100), q4 `""` invalid (I 0): scored 5 of 8, grade 9 x 5/8 + 1 = 6,625, the
  values set in `reference_goldens.rs:107-113` and `grades.test.ts:73-78`; the other keys are
  compared unchanged. `DECISION_192` (`scoregrid.test.ts:265-270`): with max 2, `-1`, `2,25` and
  `3` were the only inputs kept as text in the `normalizeScore` golden; `0,5` the only one in
  `normalizeScore-max-0`. All other entries (`"1,5,0"`, `"abc"`, `"½"`, `"-0"`, `"0x1"`) still
  compare to the golden, and the map is keyed by `String(input)`, so the numbers `1.5`/`0.1`
  cannot hit it. The exceptions hide nothing else.
- **`normalizeScore`** (`scoregrid.ts:75-86`): `Number.isFinite` keeps `Infinity` (`"1e400"`,
  `"Infinity"`) as text, so nothing is stored as JSON `null` (= N). `-0` gives cell `"0"` and
  is written as `0`.
- **Grid toast and row status** (`group-grid.ts:266-289`, `scoregrid.ts:93-113`):
  `isInvalidScore` runs the crate on the cell text, which is `scoreCellText(num)` for every
  number (`"4,5"`, `"1e+21"`, `"1,5e-7"`), and the crate reads each of these as the number the
  grid stored, so toast, row status and stored value agree.
- **Data fix** (`migrate/score_numbers.rs`): same shape and order as `wis_subs.rs` (read-only
  and marker check, missing `config.json`, plan, claim, backup only when a file changes,
  `minAppVersion`, per-file work, marker, claim removal). Called after `fill_wis_subs`, only on
  an encrypted folder, before the watcher (`src-tauri/src/state.rs:239-247`), with the start-up
  test extended (`state.rs:653-654`). Score paths are `Kind::Other` for `locks::guard_write`
  and only raise `minAppVersion` in `rubrics::guard_write` (PO grading), so no guard refuses
  the write. The CAS loop re-reads and re-converts on `Conflict`, returns 0 when a colleague
  already fixed the file, and gives up after 5 tries without failing the others. Integer
  output: whole and `< 2^53` -> `i64` (`-0.0 as i64` is 0), else `Number::from_f64` (finite,
  since `parse_number` filters). A file the plan cannot read is skipped; one that fails in
  `apply` is logged and the marker is still set, which is safe because the crate reads the
  text the same way. Converting `"-1"` or `"9"` matches decision 192 ("any numeric text"). The
  read of every score file happens on each start only until the marker is set (or while
  another PC holds the claim); after that it is one `config.json` read.
- **Mock**: it hands stored records to the same WASM crate (`mock-numbers.ts:124-127`) and has
  none of the other start-up fixes either; nothing needs to change.

### Minor

#### m2-1. An over-max score now blocks every max below it, also a raise

`ui/src/domain/question-locks.ts:12-21` (`highestEntered`), `ui/src/modals/toets-edit-row.ts:33`,
`ui/src/modals/toets-edit.ts:96-98`.

`highestEntered` counts only `typeof v === 'number'`. Before decision 192 an over-max entry was
text and was skipped; now it is a number (typed, pasted, or converted by the start-up fix from an
old text). So a typo `15` (meant `1,5`) in a 2-point question makes `maxRefusal` refuse every
points button 0-10 except the saved 2: raising the max to 3 is refused with "Er is al een score
van 15 ingevoerd voor deze vraag: het maximum kan niet lager.", which is wrong for a raise. In a
total exam the stepper's floor becomes `ceil(15)` (`toets-edit-total.ts:31-33`). The decision's
own case still works (`"2,0"` in a 1-point question: raising to 2 is allowed, 2 >= 2), and the
teacher can unblock by fixing the red cell, so this is not a data or number bug. But the existing
data fix turns old over-max texts into numbers, so teachers with such a typo will meet the lock
right after updating.

Suggested fix (needs the user's choice; no grade numbers involved): (a) count only valid
entries, `scorePoints(v, q.max_points) !== null` (an already-invalid score cannot be made
invalid by lowering, so it need not lock); or (b) keep counting them, but word the refusal for a
raise ("Er staat een score van 15 voor deze vraag; dat is meer dan het maximum. Herstel die
score eerst."). Test first: `highestEntered` over `{ q1: 15 }` with max 2, then `maxRefusal` for 3.

#### m2-2. The e2e test does not show the "counts everywhere" part, and the new unit line passes without the change

`ui/e2e/score-grid.spec.ts` G14d, `ui/src/domain/scoregrid-invalid.test.ts:27-28`.

- G14d seeds `"2,0"` and checks that the card shows no warning and that the grid's Totaal is
  `9 / 14`. Both were already true on `7d5a53e`: the card's check then parsed with
  `parseDecimal` (2, valid), and the grid's `rowQuestionScores` sent the number 2 to the crate.
  The crate change (the part that fixes the user's report: 0 points in cards, overviews and
  rapport) is pinned only by the crate test and the goldens, not end to end.
- The added `invalidScoreIds` line (`{ q1: 3, q2: '3,5', q3: '1,5,0' }`) gives the same ids
  with the old `isInvalidScore` (JS parse, then `scorePoints` on 3, 3,5 and NaN).

Suggested fix: in G14d, after the seed, assert a crate number outside the grid for that student
or exam (the Toetsen card's mean/score line, or the exam overview's Cijfer for that row) against
the grid's Cijfer; on `7d5a53e` it would show the grade for 7 of 14 points. The unit line can
stay as documentation; it is not a regression test.

### Nit

#### n2-1. The grid still reads a cell with JS `Number`, the crate with Rust `parse`

`ui/src/domain/scoregrid.ts:132-145` (`rowQuestionScores`), `ui/src/screens/scores/cells.ts:83-89`
(`scoreTint`), `ui/src/domain/opdrachten.ts:149-157` (`vraagScoreMatches`).

They agree on every decimal form, but not on `0x10`/`0b1`/`0o7` (JS: a number; Rust: invalid),
a leading U+FEFF (JS trims it, Rust does not), or `1e400` (JS `Infinity`, sent to WASM as JSON
`null`, so the grid's crate call sees N and calls the row gradeable, where the stored text is
invalid and not gradeable). Such a cell can only come from an older stored text (a typed one is
normalised to a number first), and the data fix leaves it (the crate does not read it), so after
a max raise the grid would count `0x10` as 16 with a normal tint and a red row, and the crate 0.
Very unlikely in practice. Fix, if wanted: `rowQuestionScores` can pass the cell text to the
crate as it is (the crate now reads the comma), and `scoreTint` can use `scorePoints`, so the
grid has one reader.

#### n2-2. `minAppVersion` rises on every folder, also when nothing was converted

`crates/maatwerk-core/src/migrate/score_numbers.rs:176`. As in `wis_subs.rs`, the raise is
unconditional, so every colleague on 0.46.4 is read-only until they update, even on a folder
without a single numeric text. There is a reason (0.46.4 still writes over-max texts that its
own crate reads as 0), but decision 192 does not mention it and the changelog line does not
say colleagues must update. Confirm with the user, or raise only when `files` is non-empty.

### Verdict

No blockers or majors. The crate change is narrow (only stored score texts), the numbers in
the golden exceptions are right, the data fix follows the established pattern and cannot make a
grade differ from what the crate reads. Fix or decide m2-1 before release (teachers will meet it
right after the data fix); m2-2 is a test gap.

## Third review (decision 195)

Scope: `0e7dbc0` (plural on the Toetsen tab, onvoldoendes in the exam overviews). Checked:
`ui/src` grep for `onvoldoende` outside tests, the exam overview (`index.ts`, `resultaten.ts`,
`charts.ts`, `data.ts`), `overview/common.ts`, `overview/histogram.ts`, the callers of
`meanLineHtml`/`histCardHtml`, the Toetsen card, the changelog. Ran `npx vitest run` on the
exam-overview, group-overview, cards, card-model and scoregrid-fails tests (62 passed), `tsc
--noEmit` (clean), and `overviews.spec.ts` + `toetsen.spec.ts` on chromium against a fresh
`build:mock` (55 passed).

What holds:

- Coverage. The summary line lives in `.xo-summary-host` outside the tab panes
  (`modals/exam-overview/index.ts:185`, filled at `:241-245`), so it shows on all six tabs, and
  the verzamelkaart opens the same modal (`screens/toetsen.ts:320`, `screens/exam-menu.ts:166` ->
  `modals/herkansing.ts:194`, `isSummary = true`). Class headers: `resultaten.ts:163-166`.
  Cijferverdeling cards (all students and per class) and the PO overview's Cijferverdeling go
  through `histCardHtml` -> `meanLineHtml(grades, examFailCountText)` (`overview/histogram.ts:101`).
  Toetsen cards: `screens/toetsen/card-model.ts:139-141`; Scores invoeren: `domain/scoregrid.ts:304`.
  No "% onvoldoende" text is left on the Toetsen side; the only one left in `ui/src` is the
  Groepen card fallback (`screens/cards/card-html.ts:110`, unreachable, n2 above). The Groepen
  side stays singular: `failCountText` in `group-overview/charts.ts:27`, `model.ts`,
  `jaarlaag.ts`, `card-html.ts`.
- Count vs percentage. Both use the crate's rule: `isFail` is `round1(g) < 5,5`
  (`crates/maatwerk-grades/src/round.rs:170`) and `stats().fails` counts with the same `is_fail`
  (`crates/maatwerk-grades/src/stats.rs:34`), so a 5,45 shown as 5,5 passes in both and a 5,44
  fails in both. Every place feeds both from one list: summary `data.grades`; class header the
  section's rows with `grade !== null` (`resultaten.ts:107-110`, the same filter as the GEMIDDELDE
  footer at `:72`); `grade` is the override when there is one and in the verzameloverzicht
  `best.grade`, the attempt that counts (`data.ts:167`); Cijferverdeling cards `g.grades`.
- `meanLineHtml`: the three callers changed (two via `histCardHtml`, one in the group overview);
  the wording is escaped (`overview/common.ts:78`); `summaryHtml` does not escape but the text
  is digits only.

### Minor

#### m3-1. The e2e tests do not pin the new texts where they matter

`ui/e2e/overviews.spec.ts:173-181`. The class header regex makes the fail part optional
(`( · \d+ onvoldoendes? \(\d+%\))?`), so it passes with the fails missing. The summary is only
checked on Resultaten of an individual exam; nothing checks it on another tab, in the
verzameloverzicht, or the Cijferverdeling cards' `.ov-meanline`. Suggested fix: assert the
header of a section that has grades without the `?`; click Cijferverdeling and assert
`.xo-summary` is still visible with `/\d+ onvoldoendes? \(\d+%\)$/` and a `.ov-meanline` with
the same; in `toetsen.spec.ts`'s B-05 block (verzameloverzicht) assert `.xo-summary` too.

#### m3-2. No unit test for `meanLineHtml`'s wording, so Groepen singular is unpinned

`ui/src/overview/common.ts:72-80`, `ui/src/modals/group-overview/charts.ts:27`. The group
overview stays singular only because its caller passes `failCountText`; swapping it for
`examFailCountText` breaks no test (the Groepen tests cover the subtitle, jaarlaag rows and
cards, not the Cijferverdeling card line). Suggested fix: a test of `meanLineHtml([4, 5, 7],
failCountText)` -> `… · 2 onvoldoende (67%)`, `examFailCountText` -> `… · 2 onvoldoendes
(67%)`, `[4, 7]` -> `1 onvoldoende (50%)` with both, `[]` -> `Nog geen cijfers`; and one of the
group overview's `verdelingHtml` containing "onvoldoende (" but not "onvoldoendes".

### Nit

#### n3-1. Stale comments

`ui/src/screens/toetsen/card-model.ts:138` still says `"2 onvoldoende (9%)" (user,
2026-12-11)` above the plural call; `ui/e2e/toetsen.spec.ts:110` says "% onvoldoende". Update
to decision 195.

#### n3-2. Resultaten headers and Cijferverdeling cards can disagree for the same class

The Resultaten sections list every fitting group's members (`examGroups` + `groupStudentsOf`,
`index.ts:132-135`, a student in two groups counts in both); the Cijferverdeling cards put
each student in one group (`studentGroup`, `data.ts:96`). With cluster groups "Groep 3A · 7
onvoldoendes" and the 3A card can now show different counts. Pre-existing for the student count
and the mean; mention it to the user if cluster groups are common, otherwise leave.

#### n3-3. The header's percentage is over the graded students, not the "XX leerlingen"

`resultaten.ts:163-166`: "22 leerlingen · 7 onvoldoendes (35%)" when 20 are graded; a reader
dividing 7/22 expects 32% (the commit message's own example, 7/22 = 32%, reads that way). The
summary line has no such gap (its count is `data.grades.length`). Correct by the crate's rule;
only worth a word if the user asks.

#### n3-4. The PO overview is only partly converted

`modals/po-overview/index.ts:50` (subtitle) and `po-overview/resultaten.ts:142` (klas headers)
have no onvoldoende count, while its Cijferverdeling now has the plural line. The request names
the exam overview only, so this is a question for the user, not a defect.

The changelog (`ui/src/changelog/wat-is-nieuw.md`) is accurate: Groepen singular, Toetsen
plural with the example, and the overviews "in elk tabblad bovenaan en per klas achter het
aantal leerlingen" match the code (the PO Cijferverdeling is not mentioned; fine).

### Verdict

No blockers or majors. The request is covered on every tab, in the individual exam and the
verzameloverzicht, and count and percentage come from the same list and the same crate rule
everywhere. m3-1 and m3-2 are test gaps worth closing before the push; the nits are optional.

## Resolution

- **M1: fixed, decision 192 (user MC, 2026-12-11).** The diagnosis was wrong (confirmed:
  `v2.decode` maps "N" to null). The user chose all of: store a typed number as a number, also
  over the max (`normalizeScore`); a one-time start-up datafix turning numeric score texts into
  numbers (`migrate/score_numbers.rs`, claim, backup zip, `minAppVersion`, marker
  `scoresAlsGetal`, two core tests, wired in `src-tauri/src/state.rs` with a start-up test); and,
  as a safety net, the crate reads a decimal comma in a stored score (`ScoreValue::of`, crate
  test first; the reference golden `string-numbers` now differs by decision, in the Rust and TS
  golden tests). The grid's row status, its toast and the card share `isInvalidScore`: the
  crate's `scorePoints` on the value itself. STATE and the changelog line are corrected; quirk
  T37 records the reference behaviour. The fixtures hold no numeric score text, so the number
  goldens and parity are unchanged.
- **m1: fixed.** e2e G14d now seeds a stored `"2,0"` (the card shows no warning, the grid counts
  it: 9 / 14) and pastes `4,5` into a 4-point question (stored as 4.5, red, the card names
  "vraag III3"). The unit test pins stored over-max numbers and texts as invalid. G14 asserts
  the stored number 9.
- **m2: not done.** The fixture groups the e2e tests open (3a nat, jaarlaag 3) have an SE
  column; a plain-subtitle e2e needs another or a seeded group. The unit test
  `fails-summary.test.ts` covers the branch.
- **n1: fixed.** **n4: fixed** (labels once per exam, when needed).
- **n2: kept.** `GroupLayer.hist` is nullable by type; the fallback is defensive.
- **n3: no change** (decision 162, as the reviewer says).

### Second review

- **m2-1: fixed, decision 194 (user MC).** `highestEntered` counts only scores valid under the
  question's current max, as the crate reads them (`scorePoints`): a typo over the max no
  longer locks it, and a valid comma text does. Test first (`question-locks.test.ts`);
  `highestEnteredScores` and Toets bewerken pass the exam's questions.
- **m2-2: fixed.** G14d compares the card's mean (the crate's grade of the stored record) with
  the grid's Cijfer; with the old crate they differ (7 / 14 against 9 / 14).
- **n2-1: not done.** The grid still parses cell text with JS `Number`; it differs from the
  crate only for hex, a BOM or `1e400` in an old stored text. Noted for step 54 (normalise data).
- **n2-2: fixed, decision 194.** `minAppVersion` rises only when the fix converts a file; a test
  checks that it stays otherwise.

### Third review

- **m3-1: fixed.** The class header must carry the fails; the summary is checked on
  Cijferverdeling too, with the card's mean line, and in the verzameloverzicht (summary and
  class header).
- **m3-2: fixed.** `meanLineHtml` singular and plural, the exam histogram card plural and the
  Groepen Cijferverdeling (`verdelingHtml`) singular are unit-tested.
- **n3-1: fixed** (comments). **n3-2: no change** (as the count and mean already were).
  **n3-3: no change**; the percentage is over the graded rows, as everywhere.
- **n3-4: for the user.** The PO overview's subtitle and klas headers have no fail count yet;
  only its Cijferverdeling cards (shared code) do.

CI run 48759019545 (`f8232ae`): Windows green; macOS and Linux WebKit failed two tests on a
navigation race ("Importing a module script failed."), test-only, fixed in `5ef9de0`.

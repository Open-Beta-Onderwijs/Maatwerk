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

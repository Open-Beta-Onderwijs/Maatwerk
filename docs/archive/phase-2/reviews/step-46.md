# Review: step 46, Groepen cards and the Opdrachten genereren switches

Reviewer: fresh-context subagent, 2026-12-03. Scope: `git diff step-45..HEAD` on
`step/46-groepen-opdrachten` (commits `582b127`, `a1b1e0d`, `4f159ad`, `2f8ee58`). I read the code
itself, not the commit messages, against decisions 97 and 98, PLAN-2 step 46 and the data and
numbers rules of PLAN-2 section 2. I ran `cargo test -p maatwerk-grades` (all green) and the
Vitest files of this step (`src/screens/cards/*`, `src/domain/opdrachten-filter.test.ts`,
`src/bridge/mock/mock-numbers.test.ts`, `tests/numbers-golden.test.ts`: 7 files, 38 tests, all
green). No e2e or visual run (the gate ran separately). The tree is unchanged apart from this file.

## Summary

The numbers side is sound. `histogram_of_averages` places each student by the shown value in
hundredths. `AverageFormat::new` caps decimals at 2, so `round(shown * 100)` is an exact integer.
Bin index < `pass_bin` (5) holds exactly when hundredths < 550, which is `is_fail_shown`. So the
bars always agree with `stats_of_averages`' % onvoldoende, and the user's worked example is a
test. Negative and over-10 values clamp to the first and last bar, as `histogram` does. The WASM
entry, core `GroupNumbers`, the MockApi mirror (which calls the same WASM function, so it cannot
compute differently) and the golden are wired consistently. The UI only formats crate results.
No existing number moved, so a before/after table is rightly not needed.

The swap clock keeps the student cards at exactly 4,5 s (2 ticks of 2,25 s) and fades the group
cards at 6,75 s (3 ticks) on one timer. A hidden window pauses the shared tick counter, so the two
attributes keep their phase. The reduced-motion rules come later in the file and are as specific
(0,2,0) as the rules they override, so they win. User text in the new markup is escaped (`esc` on
names, labels, bar titles).

F-36 is clean. The filter is a small pure function with good Vitest coverage. It is saved through
`updateExamFields` (latest version on disk), and both switches off removes the key. The
reopen-remembers e2e test checks the file on disk. I agree with no `minAppVersion` raise:

- An older app ignores `opdrachtenFilter`.
- The older app's `setExamOpdrachten` edits the on-disk object and keeps unknown keys.
- Toets bewerken spreads `...exam`, and `upsertExam` merges over the cache.
- The core's `save_exam_family` works on `serde_json::Value`, so it keeps unknown keys too.

At worst an older app shows its old list (all fitting opdrachten, with the unlinked ones tagged).
No data is lost.

Parity / release note: every existing exam has no key, so both switches read off. Under an
observatie, opdrachten not linked to it now disappear, where before they showed (tagged) unless
ticked. That is what decision 98 asks for, but the 0.39 release notes should say it.

One major: the new histogram and fade layers are positioned elements painted above the name
button's card-wide `::after`. That makes part of every group card no longer clickable.

Counts: 0 blocker, 1 major, 5 minor, 6 nit.

## Major

### M1. The distribution (every card) and the stats (upper school) no longer open the group

`ui/src/styles/toetsen.css:238` (`.tcard-hist { position: relative }`),
`ui/src/styles/cards.css:333` (`.g-swap { position: relative }`), `ui/src/screens/groepen.ts:196`.

- **Evidence:** the whole-card click works through `.g-card__open::after { position: absolute;
inset: 0 }` (cards.css, "the whole card is the button"). Positioned descendants with
  `z-index: auto` paint, and are hit-tested, in tree order. The `.tcard-hist` span (top right,
  104 x 46 px, on every card with numbers) and both `.g-swap` wrappers (top right and bottom right
  on upper-school cards) come after the button, so they sit above its `::after` and receive the
  click.
- **Why nothing happens:** the handler only acts on
  `closest('button[data-action]')`, so a click on the histogram or on an upper-school card's
  mean/% onvoldoende does nothing.
- **Why the tests miss it:** the e2e "Anywhere on the card" check
  (`ui/e2e/cards.spec.ts`, after line 114) clicks 30 px from the right, 12 px from the bottom, of a
  _lower-school_ card. There `.g-card__grades` has no positioned child.
- **Fix:** either `pointer-events: none` on `.g-card__dist` and `.g-card__grades` (the bar
  tooltips go, see m1), or in the click handler fall back to
  `closest('[data-group-card]')` -> open-group, unless the open button is disabled (admin).
- **Tests to add:** e2e clicks on the histogram of a lower-school card, and on the stats of the
  seeded "5x nat" card.

## Minor

### m1. The bar tooltips come from the invisible layer

`ui/src/screens/cards/card-html.ts:154-161`, `ui/src/styles/cards.css:338-357`.

- **Evidence:** both histogram layers share grid area 1/1. `.g-swap-b` is later in the DOM, and
  `opacity: 0` does not stop hit-testing. So while Rapport shows (phase a), hovering a bar shows
  the `title` of the SE bar ("≥5,5 en <6,5: n" with SE counts).
- **Fix:** `pointer-events: none` on the layer that is faded out, for example
  `.g-swap-b, :root[data-group-swap='b'] .g-swap-a { pointer-events: none }` with the reverse for
  phase b. This is moot if M1 is fixed with `pointer-events: none` on the whole area.

### m2. `GROUP_SWAP_FACTOR` is "the one constant" but only works for multiples of 0,5

`ui/src/screens/cards/swap-clock.ts:17,26,28,52`.

- **Evidence:** `TICK_MS = SWAP_HALF_MS / 2` is fixed. A factor of 1.4 (or 1.25) gives
  `GROUP_TICKS` 2.8 (2.5), `ticks % 2.8 === 0` is never true, and the group cards silently stop
  fading. The Vitest only asserts the value 6750.
- **Fix:** derive the tick from the factor, or at least add
  `if (!Number.isInteger(GROUP_TICKS)) throw ...` at module load, plus a test.

### m3. The numbers golden does not exercise the new paths that matter

`crates/maatwerk-core/tests/fixtures/numbers/expected/*/2025-2026-nat.json`, `tools/numbers-golden.mjs`.

- **Evidence:** the `tiny` fixture has no upper-school group (`"upper": true` occurs 0 times), so
  `seHistogram` is `null` in both cases.
- **Consequence:** the only two-decimals format in the golden is the SE format of `k0-a2`. The
  hundredths binning, which is the reason for the new crate function, is therefore never compared
  between Rust and the MockApi (nor the group SE stats, a gap from before this step). The crate and
  WASM unit tests cover the function itself, and the mock calls the same WASM, so the risk is
  wiring only.
- **Fix:** give the golden fixture one upper-school group, or add a case with `r` at two decimals
  (for example `k2-a2`).

### m4. STATE.md not updated after sub-task 2

`docs/STATE.md:26` still says "**Next action:** sub-task 2 (F-36 opdrachten genereren toggles)".
Commit `2f8ee58` came after the last STATE commit. The F-36 decisions are not recorded there: no
`minAppVersion` raise and why, and the behaviour change for existing exams. CLAUDE.md asks for a
STATE update after every sub-task. **Fix:** add the sub-task 2 entry and the next action
(gate/review/release 0.39).

### m5. No fixture test for the additive exam field

`ui/src/store/exams.ts:170-188`. PLAN-2 section 2 (data rule) and step 46.2 ask for "additive
field, fixture test". There are:

- a Vitest of the pure read and write helpers;
- an e2e test on the MockApi file.

Nothing shows that a stored exam carrying `opdrachtenFilter` passes the core's validation and
Gegevenscontrole without an issue. Nothing shows that `setExamOpdrachten` keeps every other field
and removes only its own key. **Fix:** a store-level Vitest for `setExamOpdrachten` (other fields,
including unknown ones, survive; both off deletes the key), and a core validate test with a
fixture exam that has the key.

## Nit

- **n1.** `ui/src/screens/cards/card-html.ts:161`: the class `g-card__hist` has no CSS rule and no
  test or e2e uses it. Drop it, or use it as the test hook instead of `.tcard-hist`.
- **n2.** `ui/src/screens/cards/card-html.ts:28-29`: the shared cards module now imports from the
  Toetsen screen (`../toetsen/cards`, `../toetsen/card-model`). Move `miniHistHtml` and
  `miniBars` to a shared `components/` or `screens/cards/` module.
- **n3.** `ui/src/screens/groepen.ts:236-249` with `card-html.ts:186`: a failed `vakNumbers` call
  (caught to `null`) now shows "nog geen cijfers", which reads as "no grades yet" rather than
  "could not load". Before, the area stayed empty. Consider an empty area or a neutral dash on a
  failed call.
- **n4.** `card-html.ts:177-191`: screen readers (always) and reduced motion get the year's
  % onvoldoende and the Rapport histogram only. The SE % onvoldoende and the SE distribution are
  never available to them. This is the documented variant-B trade-off. An `aria-label` that also
  names the SE % onvoldoende would close the gap cheaply.
- **n5.** `ui/src/modals/herkansing.ts:147`: a new resit spreads `...parent`, so it inherits
  `opdrachtenFilter` along with `opdrachten`, `opdrachtenCijfer` and `opdrachtenVraag`. This is
  harmless and consistent with the coupling, and decision 98's "per exam" holds from then on.
  Noted so it is a known choice.
- **n6.** `crates/maatwerk-grades/src/averages.rs:88`: a NaN raw average gives `NaN as i64 == 0`,
  so it lands in bar 1. `is_fail_shown(NaN)` is false, though, so in that case the bars and
  % onvoldoende would disagree. Core never produces a NaN average, so this is theoretical. A
  `filter(|a| a.is_finite())` or a doc line would settle it.

## Verdict

Fix M1 (and m1 with it), and record step 46.2 in STATE (m4), before the merge. The rest can follow
or go to the backlog. The numbers and the data change are sound.

## Resolution (implementer, 2026-12-03)

- **M1** fixed: a click without a button target inside a group card falls back to the card's
  "open-group" button (the distribution and the numbers keep their tooltips). e2e clicks the
  distribution and the mean.
- **m1** fixed: only the shown fade layer takes pointer events (`cards.css`); e2e checks it.
- **m2** fixed: `TICK_MS` is the gcd of both halves, so any factor works; unit test pins 2250 ms.
- **m3** fixed: `tools/numbers-golden.mjs` adds an upper-school group "5x nat" (the students of
  3a nat) and makes the regular nat tests PTA; the golden now holds SE averages, SE stats and
  `seHistogram` at a1 and a2, checked by Rust and the MockApi. Year averages, exam numbers and
  the old groups did not change; the students' SE values changed because more tests are PTA.
- **m4** fixed: STATE records sub-task 2 and the `minAppVersion` reasoning.
- **m5** fixed: `ui/src/store/exams.test.ts` (setExamOpdrachten keeps unknown fields, both off
  drops only its key) and core `validate` test `step_46_the_opdrachten_filter_is_a_valid_exam_field`.
- **n1** fixed (class dropped). **n2** fixed: `screens/cards/mini-hist.ts` holds `MiniBar`,
  `MINI_HIST_H`, `miniBars`, `miniHistHtml`; the Toetsen modules re-export. **n3** fixed: a failed
  numbers call leaves the area empty.
- **n4, n5, n6** left as they are: n4 is the documented variant-B choice (reported to the user),
  n5 is consistent with the other opdrachten fields, n6 cannot happen (core has no NaN averages).

# Review: step 43, remaining backlog

Reviewer: fresh-context subagent, 2026-11-30. Scope: `git diff step-42..HEAD` on
`step/43-backlog` (30 commits up to `9d4fe6e`). I checked the code itself, not the commit
messages, STATE or backlog. Runs: `npm test` (Vitest 1079 passed; one unnamed failure in the
first of 11 runs, see n7), `npm run typecheck`, `npm run lint` (eslint and prettier clean),
`cargo test -p maatwerk-core` (all pass, including the Typst goldens), `bash tools/check-spdx.sh`
(clean). I checked the modal races with a throwaway Vitest file next to `shell/modals.test.ts`
and deleted it afterwards. The tree is unchanged apart from this file.

## Summary

Most of the step holds up. The refactors give the same output: `esc` is used only in HTML
sinks, so the new `&#39;` renders the same. `el()`, the histogram and the common overview parts,
`grid-keys.ts` and `opdrachten/filter.ts` all match the code they replace. A sample of about 100
class names from the removed CSS rules has no users in `ui/src`, the HTML entry points or
runtime-built names. The only hits were false positives (`u-my-8-4` is kept, `.ov-table` is
still in use, only `.po-ov-diag` went). The token move gives each theme the same values: the
`.score-grid` light scope does not redefine any of the new tokens, and `--surface` is only
redefined at `html` level, so `--segment-pressed: var(--surface)` resolves as before.
Normalising the four colours shows that the rapport goldens changed only in `rtti_color`, the
PNG hashes and the `blessed` note. No grade number changed, and no new code computes a grade
number. The WebAssembly splash works: `domain/core.ts` is not in `main.ts`'s static import
graph, so the failure reaches the `try`.

There are no blockers. There are two majors. The new modal-refresh guard tells the refresh's
open apart from other opens by the modal **key** alone. A user's own open of the same modal
during the refresh's load is therefore taken for the refresh: it is dropped, or overwritten by
the stale refresh. I reproduced both, and it is the race 14 m2 meant to close. Also, the new
Tab handler on the Toetsen list swallows Tab at the end of the list.

Counts: 0 blockers, 2 majors, 5 minors, 8 nits.

## Major

### M1. A user's own open of the same modal during a refresh load is dropped or overwritten

`ui/src/shell/modals.ts:57-67` (openModal) with `:205-215` (modalRefresher). While a refresh
loads, `refreshing` maps the **key** to the old dialog. The first `openModal` with that key
counts as "the refresh's open", whoever calls it. Repro (Vitest, jsdom, fake timers; the
refresh's reopen awaits a gate and then opens key `profile`):

```
R1 profile A open, refresh starts; user clicks Volgende (B's load is quicker):
   openModal({key:'profile', title:'B'}) -> takes the refresh slot, B shows;
   refresh load ends -> openModal({key:'profile', title:'A'}) replaces B.
   Result: {"bOpen":false,"titles":["A"]}   (the user is back on A)
R2 profile A open, refresh starts; user closes A and opens profile C:
   openModal for C -> target is the closed A -> Dialog.discarded: nothing opens;
   refresh load ends -> opens the stale A.
   Result: {"cShown":false,"titles":["A"]}
```

In the app: `openProfielModal` (Vorige/Volgende in `modals/profile/index.ts`, and a click on
another name in an overview after closing a profile) and `openExamOverviewModal` /
`openGroupStudentsModal` (closing an overview and opening another exam or group card). Both
paths await a load before `openModal`, so the windows overlap. The refresh fires on every
colleague `scores`/`exam` event, so a teacher browsing profiles during a colleague's score entry
will hit R1. R2 is worse than before this step: the old code at least showed C and then
replaced it, and now the user's click silently does nothing. The modalRefresher docstring
("does nothing if the modal has been closed or replaced in the meantime, also while `reopen`
loads") does not hold. The tests cover only "closed" and "covered by another key".

Fix: do not guess the refresh's open from the key. Split the refresh into a load and a
synchronous open, `modalRefresher(load, open)`. After `await load()` the refresher checks
`d.isOpen && currentModal() === d && !reload-notice`, then calls `open(data)` synchronously, or
defers. The exam and group overviews already have this shape (`prefetched`); the profile, PO
overview, PO scores and PO beoordelen need their open function split the same way. That removes
`refreshing`, `deferred` and `Dialog.discarded` from the user's path entirely. Alternatively,
pass an explicit token: `reopen(token)` forwards `refreshOf: token` to `openModal`, and only
that open is checked. Add R1 and R2 as tests in `shell/modals.test.ts`.

### M2. Tab on the last element of the Toetsen list does nothing

`ui/src/screens/toetsen/stack.ts:248-256` (`stackTabKey`, "past the end"). `tabbables(document)`
filters only `[inert]` and `[hidden]`, not elements that are not rendered. In `ui/index.html:514-525`
the next tabbable after `#exam-list` in document order is `#btn-add-rubric` in
`#screen-rubrics`. That screen is `display: none` (`.screen` without `.active`,
`style.css:182`), not `[hidden]`. The handler calls `preventDefault()` and then `focus()` on an
element that cannot take focus. Focus stays where it is, so Tab from the last card (or the last
attempt of an open stack in the last row) stops working. Before this step the browser moved
focus on. Shift+Tab still works, so this is not a strict trap, but it is a keyboard regression
on a main screen. The e2e test (`ui/e2e/toetsen.spec.ts:236-287`) checks the "next" element only
inside the list and skips the end.

Fix: in the past-the-end case, do not `preventDefault()`. Return and let the browser move on: the
only reason to step in was a tray at the end, so you can just as well focus the next element
after the list's own `order`. If you keep it, filter `tabbables(document)` on rendered elements
(`el.getClientRects().length > 0` or `checkVisibility()`) and fall back to the browser when
`next` is not focusable. Add an e2e test: focus the last card and press Tab, and focus must leave
the card. The asymmetric path needs the same attention: Shift+Tab into the list from after it
lands on the last tabbable in DOM order, which can be an attempt in the last row's tray rather
than the end of `stackTabOrder`.

## Minor

### m1. A refresh still opens over a reload notice or confirm that appeared during its load

`ui/src/shell/modals.ts:63`. The cover check compares with `currentModal()`, which ignores
confirms and notices. `modalRefresher` checks `#reload-notice` only before the load. If a
notice opens during the load (e.g. the 'group' or 'students' handlers in
`modals/group-overview/index.ts:182-200`), the refresh replaces the modal under the notice. The
new dialog mounts with the same z-index as the notice (`1000 + stack.length*10` after the old
one leaves the stack) and later in the DOM, so it covers the non-dismissible notice. This
happened before the step too, but it is the same race family this step addresses. Fix: in the
open path, use `topDialog()` from `components/dialog.ts` (or check `#reload-notice` again) and
defer as for a covering modal.

### m2. `modal-groep-leerlingen` CI baselines removed; the CI visual job fails until they are back

`44192b1` deletes the three CI baselines for U18. The CI script (`.github/workflows/*.yml`, the
"Visual comparison" steps) only writes baselines when the whole platform folder is missing. With
the folder present, one missing snapshot fails `toHaveScreenshot`. Make sure the new baselines
from a CI artifact are committed before the merge, so `main` stays green (CLAUDE.md).

### m3. The refresh tests do not cover a user open during the load, a throwing reopen, or two refreshes

`ui/src/shell/modals.test.ts:113-194`. The four tests cover closed, covered, the happy path, and
a reopen that opens nothing. The test at `:182` is named "a refresh whose load fails", but its
reopen resolves without opening; nothing throws. Missing: R1/R2 from M1, a reopen that rejects
(`finally` cleans `refreshing`, but the rejection is unhandled and reaches the problem reporter;
`openProfielModal` -> `loadProfile` can throw), and two refreshes in flight. For the last case my
repro shows the scroll position going to `d.replacedBy`, which is already closed (A1 replaced
by A2); follow the `replacedBy` chain to the open one. That last case is theoretical today, since
every modal has one refresher. Rename the `:182` test and add the missing cases together with
the M1 fix.

### m4. Observaties delete reason reads as "also in another year" even for this year

`ui/src/screens/observaties/card.ts:61`: "Deze observatie is gekoppeld aan een toets (ook in een
ander schooljaar) en kan dus niet worden verwijderd." The same text shows when the toets is in
the current year, where "ook" reads oddly. Suggest "… gekoppeld aan een toets (in dit of een
ander schooljaar) …" or "(mogelijk in een ander schooljaar)".

### m5. `aria-pressed` only in the two exam forms

`ui/src/components/pressed.ts` is installed in `toets-edit.ts` and `toets-nieuw.ts` only.
`.tog-btn` toggles with the same `selected`-only state are also in `gebruiker-edit.ts`,
`groep-edit.js`, `leerling-edit.js`, `observatie-edit.ts`, `opdracht-edit.ts`, `obs-opd-fields.ts`
and `po-gegevens.ts`. The item (20 m5) was scoped to the exam form, so this is not a regression.
Since the mirror is generic and cheap (a class-attribute observer on one dialog), install it once
in `openModal` (or `openDialog`), or record the rest in the backlog.

## Nit

- n1. `ui/src/modals/po-overview/resultaten.ts:34`: an orphaned doc comment (`"+0,3" / "−0,5" …`)
  is left where `signed` used to be.
- n2. `ui/src/overview/common.ts:101`: the `signed()` doc says `"0" for none`, but it returns
  `formatFixed(0)`, which is `"0,0"` (as the old comment said).
- n3. `ui/src/domain/rapport.ts:37-42`: `RTTI_COLORS` repeats `RTTI_HEX` (`domain/rtti-names.ts:21`)
  in lower case instead of deriving from it. Two sources for the same spec 2.6 colours can drift
  apart again. Derive it (`toLowerCase()` keeps the goldens unchanged).
- n4. `ui/src/shell/modals.ts:189-218`: a refresher on a modal without a `key` stacks a fresh copy
  on top (no replacement, no `refreshing` entry). The doc says a key is needed. A dev-time
  `console.warn` or an assertion would catch a future caller.
- n5. `ui/src/screens/toetsen/stack.ts:223-256`: `stackTabOrder` runs two `querySelectorAll`
  passes over the list (and on past-the-end over the whole document) on every Tab. That is fine
  at today's sizes; worth a comment if the list grows.
- n6. `ui/src/components/pressed.ts:16-24`: the group name is copied into `aria-label` from the
  preceding `<label>`. `aria-labelledby` with an id would stay in sync if the label text changes
  (it does not today).
- n7. The first `npm test` run (started while cargo was also building) reported
  `1 failed | 1078 passed`; 10 later runs, three of them in parallel, all passed, and the name of
  the failing test was lost in the tail of the output. Possibly a timing-sensitive test under load.
  Not necessarily from this step, but worth a `--reporter=verbose` run under load before the gate.
- n8. `ui/e2e/editor.spec.ts:322`: `for (const e of errors) expect(e).toMatch(…)` passes
  without a check when no CSP report is logged (WebKit). That is intended per the comment, but
  `expect(errors.every(…)).toBe(true)` together with an explicit note on the empty case would make
  the intent clearer.

## Checked and fine

- `Dialog.discarded` (`components/dialog.ts:137-141`): it builds the DOM but never mounts it,
  never calls `onClose`, and runs cleanups at once. All callers handle a discarded return:
  exam-overview checks `dialog.isOpen` after its load; po-overview `render` and the profile's
  renderers are guarded by `root`, which stays null without `onShow`; po-scores and profile ignore
  the return; po-beoordelen's `reopenFresh` now closes its own dialog.
- Held sync: `onModalSync` and `onModalCleanup` take an explicit dialog, the defaults match the
  old `currentModal()` behaviour, and the flush runs after a replacement (a microtask after
  `onShow`).
- `afterLast` replaces the `_screenRefreshPending` check one to one (`app.js` `setAfterLastModal`).
- Tooltip disposers in po-overview and profile are registered on the dialog. `installGradeTips`
  returns the disposer.
- `peersInView`: the exam and PO panes have `role="tabpanel"`, hidden panes are filtered by
  `.hidden`, and the action names are constants.
- Opdracht preview: the panel is a sibling of `.opd-cards`, and no other code writes
  `#opdracht-list`'s `innerHTML`. The keyboard detection (`detail === 0`) is acceptable.
- Theme dev menu: capture phase plus `stopPropagation` on Escape only while the menu is open. AltGr
  is excluded through `getModifierState('AltGraph')`.
- Splash: `startFailureText` and `showSplashError` are tested; the e2e blocks
  `WebAssembly.instantiate` and checks the alert.
- The rapport: the Typst fills and `RTTI_COLORS` were changed together; no reference colours are
  left in code (`grep` over `crates`, `ui/src`, `src-tauri`, `tools`).
- Licences: BlueOak-1.0.0 moved into `deny.toml` (`unused-allowed-license = "allow"`), and the npm
  check reads that single list. SPDX headers are on every new file. No Cargo or dependency changes.
- Dutch UI text is correct apart from m4. No student data in the new fixtures or tests.

## Resolution (implementer, 2026-11-30)

- **M1 fixed:** `modalRefresher` now takes a `load` that returns a synchronous opener; the
  refresher checks, in the same task as the open, that its modal is still open and on top. The
  open functions take prefetched data and await nothing before `openModal` when given it
  (exam, group, PO overview, PO scores, profile; PO beoordelen opens synchronously already).
  The key-based `refreshing`/`deferred` bookkeeping and `Dialog.discarded` are gone. Units for
  both repro cases (Volgende during the load; close and reopen during the load), a failing and
  an empty load.
- **M2 fixed:** past the end of the list only rendered elements count; e2e "Tab on the last
  element of the list moves on".
- m1 fixed with M1 (the notice is checked after the load too). m2: the CI baselines come from the
  next CI run, committed before the merge. m3 fixed (see M1). m4: "(in dit of een ander
  schooljaar)". m5: the mirror is installed once in `openModal`, for every modal.
- n1-n4 fixed (`RTTI_COLORS` derived from `RTTI_HEX`; a warning for a refresher without a key).
  n5, n6, n8 left as they are (fine at today's sizes / intended). n7: the known `store.test.ts`
  timing flake under load (STATE).
- Gate after the fixes: typecheck, lint, Vitest 1080, e2e chromium 476, visual 177 (local).

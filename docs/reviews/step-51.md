# Review: step 51, Rubric cards, Afdrukken, preview panel

Reviewer: fresh-context subagent, 2026-12-07. Scope: `git diff e4a4d6d..HEAD` on
`step/51-rubric-cards` (51a.1 `a28982c`, 51a.2 `a7ff38f` and `909ab05`, 51b core `b5ba31c`, 51b UI
`dc48aa3`, the docs). I checked the code against PLAN-2 step 51, decision 129, the backlog item
"Preview top bar icons", the user's answers under "## Step 51" in `docs/STATE.md` and `CLAUDE.md`.
I did not rely on the commit messages. I ran `cargo test -p maatwerk-core --test
typst_rubric_print` (7 green), `cargo test -p maatwerk-core --lib berichten` (28 green) and the
new and changed Vitest files (`src/screens/rubrics`, `tests/domain/rubric-print.test.ts`,
`src/domain/berichten.test.ts`, `src/components/preview-panel`: 29 green). I ran no e2e and no
full gate. The tree is unchanged apart from this file.

## Summary

The step does what the plan and the user's answers ask, and most of it is solid.

- **Cards (51a.1).** `screens/rubrics/card.ts` uses the shared `.icard` layout. Every text goes
  through `esc()`: the name, the chips, the meta line, the lock tooltip and the ids. All actions
  are in ⋮. Verwijderen is `aria-disabled` with a tooltip while a PO uses the rubric. A Gast gets
  Kopieer naar… and Afdrukken. The old `.rubric-card-*`, `.rubric-summary` and
  `.rubric-lock-pill` CSS is gone. `.rubric-chips` and `.rubric-chip--*` stay because the PO
  dialog uses them (`po-gegevens.ts:212`).
- **Empty rubric (51a.2).** `_category(c, blank: true)` reuses the rapport code (no copy).
  `render_rubric` passes `even: false` to `student_start`, and the footer reads `f.at("even",
default: true)`, so the rapport and PO rapport goldens are unchanged (no diff under
  `tests/golden/typst/rapport*`). Every rubric text reaches Typst as a string in content
  (`#info.name`, `#l.title`, `l.text`) and is never passed to `eval`, so level texts cannot inject
  markup. The Tauri commands are thin and run in `blocking` (spawn_blocking). `render_rubric_*`
  sits in the gast's `NO_DATA_WRITE` list. `print_pdf` refuses a gast and cleans the name parts,
  so non-ASCII and reserved names are safe. The modal escapes its title (`openModal` -> `esc`).
- **Preview panel (51b.3).** The move to `components/preview-panel/` is clean: `PreviewPanel` is
  configured per screen, and the opdracht preview shrank to 94 lines. The top bar has icon
  buttons with `title` and `aria-label`, and Afdrukken was added to the opdracht panel too, as
  the backlog item asks. The filter fold is per screen now (`previewFolded: Set`). A rubric that
  is deleted or filtered away closes its preview in `restore()`, and `deleteRubric` closes it
  first.
- **Thread (51b.4).** `ThreadId::Rubric` parses through `is_segment`, and the target reads
  `rubrics/{id}.json` through `RelPath::parse`, so `..` and `/` are refused (tested). Access
  follows the user's answer: the active teachers of `subject`, the admin and tagged colleagues;
  no sectiebestuur rule; a Gast never. Tags are `collega` and `categorie` only. The first rubric
  message raises `minAppVersion` to 0.44.0, after the access check and before the write. The
  mock (`mock-berichten.ts`) mirrors every rule: parse, target, mayRead, tags and the raise.
  Gegevenscontrole places `rubric_*` folders (they are not strays) and warns when the rubric is
  gone. The format doc is updated.
- **No grade numbers** are computed by the new code. The meta line reuses the existing
  `totalsText(checkRubric(r).totals)` (step 21). The Typst `_max_str` only formats a stored
  maximum with `_num`.
- No `tauri` in core. SPDX headers are on the new sources.

Counts: 0 blocker, 1 major, 4 minor, 7 nit.

## Major

### M1. The two preview panels share one Berichten drawer, so Escape and the drawer cross screens

`ui/src/components/preview-panel/berichten.ts:22-23` (module-level `drawer`, `offSync`), `:33-46`,
`:49-50`, `:82-85`; `ui/src/components/preview-panel/panel.ts:341`, `:385`, `:449`.

- **Evidence:** the drawer state is a module singleton, but there are now two `PreviewPanel`
  instances, Opdrachten and Rubrics. A panel stays open when you leave its tab (nothing closes it
  on navigation). So:
  1. Open an opdracht preview and its drawer, go to Rubrics and click a rubric card. `show()`
     calls `closePreviewBerichten()`, which destroys the opdracht's drawer and its `offSync`. The
     opdracht panel's button keeps `aria-expanded="true"` and `is-pressed` (only the per-panel
     `close` resets them), and its unread pill stops following `bericht` events.
  2. Open the rubric drawer, go back to Opdrachten and click the stale Berichten button. Its
     handler sees the global `drawer` (the rubric's) and runs its own `close()`, which destroys
     the rubric drawer instead of opening the opdracht thread. A second click is needed.
  3. Leave an opdracht drawer open, go to Rubrics where a rubric preview is open without a
     drawer, and press Escape. The rubric panel's `key()` calls `escapePreviewBerichten()`. That
     closes the hidden opdracht drawer and returns true, so the rubric preview stays open and a
     second Escape is needed. The plan asks that "Escape and switching behave as in Opdrachten",
     and the step brief names "Escape handling with two preview screens".
- **Fix:** keep the drawer per panel. For example, make `berichten.ts` a small class (or a
  factory) owned by each `PreviewPanel`, so `escape`, `close` and `wire` act on that panel's
  drawer only. The simpler alternative is to close a screen's preview when you navigate away
  from it. Add an e2e test: drawer open on Opdrachten, switch to Rubrics, Escape closes the
  rubric preview in one press, and going back shows a working Berichten button.

## Minor

### m1. The thread dialog of a rubric from another vak shows every categorie tag as removed

`ui/src/screens/berichten-nav.ts:129-135`; `ui/src/components/berichten/rubric.ts:58-63`.

- **Evidence:** `openThreadDialog` looks the rubric up in `Store.getRubricsSync()`, which holds
  only the active vak's rubrics (`store/catalog.ts:92`). Readers who land in the dialog are the
  admin (no Rubrics tab) and a colleague tagged from another vak. For them the rubric is often
  not cached, and the fallback `{ id, naam, subject }` has no `categories`. `tagState` then
  returns `removed: 'Deze categorie staat niet meer in de rubric'` for every `#` tag in the
  thread, which is false, and `#` offers nothing. The opdracht dialog has the same pattern, but
  `getOpdrachtenSync` is not limited to one vak.
- **Fix:** load the rubric of `row.vak` (`Store.getRubrics(row.vak)`, or read
  `rubrics/<id>.json`). Otherwise, when the rubric is not at hand, return `{}` from `tagState` so
  stored tags show as they were written, as the dialog's doc comment promises ("Existing tags show
  as they were stored").

### m2. A preview left open at logout keeps the previous user's Berichten wiring

`ui/src/components/preview-panel/panel.ts:471-493` (`restore`),
`ui/src/components/preview-panel/berichten.ts:52`; `ui/src/shell/user-badge.ts:114` (`logOut`).

- **Evidence:** `logOut()` closes neither preview. After the next login, the screen re-renders
  and `restore()` keeps the panel without redrawing it when the item and its `_meta.rev` are
  unchanged. The Berichten closure captured `me` (the previous user) at wire time, and the top bar
  was built for the previous role. So a colleague of the same vak gets a drawer whose "me" is
  someone else: own-message actions on the wrong messages, which the core then refuses. A Gast
  who logs in after a teacher gets a Berichten button and Bewerken/Dupliceren instead of Kopieer
  naar…. The fold state in `previewFolded` also survives. This pattern has existed for Opdrachten
  since step 48; step 51 doubles it.
- **Fix:** call `closePreview()` and `closeRubricPreview()` in `logOut()` (with no animation),
  or have `restore()` redraw the panel when the active user or role changed.

### m3. The version jumps from 0.42.0 to 0.44.0 while step 50 (release 0.43) waits for its merge

`Cargo.toml:7`, `ui/src/bridge/mock/mock-api.ts:96`,
`crates/maatwerk-core/src/berichten/mod.rs:41`.

- **Evidence:** step 50's head (`e4a4d6d`) is still at 0.42.0, and the plan has step 50 release
  0.43. This branch, built on step 50, goes straight to 0.44.0, and `RUBRIC_BERICHTEN_MIN_APP_VERSION`
  is pinned to 0.44.0. The raise is right: a 0.41-0.43 app does not know the thread kind. But if
  step 50 is released after this bump, or bumped to 0.43 on `main` and merged here, the version
  history and the 0.44 lock-out rule could drift. For example, a "0.43" exe built from `main`
  after the merge would hold rubric-thread code and still be locked out.
- **Fix:** record the release order in STATE: step 50 is tagged and released as 0.43.0 from its
  own head before step 51 merges, and 0.44.0 is the first build with rubric threads. Check that
  `RUBRIC_BERICHTEN_MIN_APP_VERSION` still equals the release that ships step 51.

### m4. Test gaps

- No e2e test for a Gast on Rubrics: the ⋮ menu (Kopieer naar…, Afdrukken opens the PDF only),
  and the preview with Kopieer naar…, no Bewerken and no Berichten. `sharing.spec.ts` covers only
  the copy.
- No Typst test for a rubric with no categories, for a category with `niveaus: []`, or for a
  level with `min`/`max` null (the `—` range). The template guards all of these
  (`c.levels.len() > 0`, `_level`); a test would lock that in.
- No test that Typst-special characters in the name, category or level texts (`#`, `$`, `*`,
  `[`, `<`, `\`) come out literally. That is the claim in `render_rubric_pdf`'s doc comment ("the
  levels are plain text").
- No test for two preview screens open at once (see M1).

## Nits

- **n1** `ui/src/components/berichten/rubric.ts:26`: a category without a maximum shows "0 pt" in
  the `#` suggestions (`formatNumber(c.max ?? 0)`). Leave `sub` empty when `max` is null, as the
  card chip and the Typst `_max_str` do.
- **n2** `ui/index.html:344`: the class `rubric-list` on `#rubric-list` has no CSS any more (the
  grid rules were removed). Drop it, or note that it is only a hook.
- **n3** `ui/src/screens/opdrachten.ts:168` vs `ui/src/screens/opdrachten/preview.ts`: "Openen in
  de editor" has the code-brackets icon (`ICONS.editor`) in ⋮ but the box-with-arrow icon
  (`ICONS.external`) in the panel. One action, two icons.
- **n4** `ui/src/screens/rubrics.ts:193`: `deleteRubric` closes the preview before
  `Store.deleteRubric`. If the delete fails (read-only, conflict), the preview is closed for
  nothing. Close it after the delete succeeds.
- **n5** The rubric ⋮ menu shows Bewerken, Dupliceren and Verwijderen in a read-only session
  (minAppVersion banner). The old card buttons had `data-write` and were hidden. The store still
  refuses the write, and the opdracht ⋮ menu behaves the same, so this is consistent but a step
  back for rubrics. A `write` flag on `MenuAction` would fix both menus.
- **n6** `ui/src/components/preview-panel/panel.ts` is 494 lines, at the ~500 limit. The shared
  panel still uses opdracht names (`.opd-preview*`, `--opd-preview-h`, `--opd-sticky-top`,
  `.opd-ber-drawer`). Rename them when the file is next split.
- **n7** `Store.getRubricsSync() as Rubric[]` (`berichten-nav.ts:129`, `rubrics.ts:147`): the
  function already returns `Rubric[]`, so the casts can go.

## Fixes (implementer, 2026-12-07)

- **M1 fixed:** the drawer is a `PreviewDrawer` instance per `PreviewPanel`
  (`components/preview-panel/berichten.ts`), so each screen keeps its own drawer, button state,
  pill and Escape. Failing test first: e2e "review 51 M1: each preview screen keeps its own
  Berichten drawer" (`berichten.spec.ts`).
- **m1 fixed:** the thread dialog loads the rubrics of `row.vak` (`Store.getRubrics`).
- **m2 fixed:** `logOut()` closes both previews.
- **m3:** recorded in STATE (release order: step 50 as 0.43.0 first, then step 51 as 0.44.0).
- **m4 fixed (partly):** core tests for a rubric without categories, a category without levels,
  a level without bounds, and Typst characters in names and texts; e2e for a Gast on Rubrics
  (`sharing.spec.ts`); the two-screen case is the M1 test.
- **n1, n4, n7 fixed.** n2, n3, n5, n6 go to `docs/backlog.md` ("From Step 51").

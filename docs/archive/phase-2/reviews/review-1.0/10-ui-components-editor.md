# Review 1.0, chunk 10: UI components, editor, top-level UI modules

Reviewer: fresh-context subagent, 2026-12-14, branch `step/55-release` at `d7a439a`.

Scope: `ui/src/components/` (with `berichten/`, `preview-panel/`, `score-grid/`),
`ui/src/editor/` (with `ai/` and `toolbar/`), the top-level TS files in `ui/src/` (`app.ts`,
`main.ts`, `build-info.d.ts`, `custom-select.ts`, `editor-init.ts`, `editor-live.ts`,
`pdf-viewer.ts`, `presence.ts`, `sync.ts`, `theme.ts` and their tests), `ui/src/changelog/` and
`ui/src/assets/`. CSS is chunk 11.

Read: `CLAUDE.md`; the finding titles of `docs/reviews/security-1.0.md` and of review-1.0
chunks 06, 07 and 08 (08 M1 in full, because M3 below is close to it). In full: `editor-init.ts`,
`editor-live.ts`, `editor/save.ts`, `files.ts`, `bridge.ts`, `protocol.ts`, `status.ts`,
`preview.ts`, `layout-files.ts`, `ai-host.ts`, `ai/applier.ts`, `ai/client.ts`, `presence.ts`,
`sync.ts`, `app.ts`, `main.ts`, `theme.ts`, `pdf-viewer.ts`, `custom-select.ts`,
`components/dialog.ts`, `components/avatar.ts`, `score-grid/score-grid.ts`. In part: the AI
panel (`ai/panel.ts` init, run and proposal parts, `ai/review.ts` open/close), the context menu,
`editor/berichten.ts`, `preview-panel/panel.ts` and `berichten.ts`, `berichten/thread.ts`
(construction and load), `berichten/side-panel.ts` (open/cleanup), `settings-menu.ts`,
`photo-crop.ts`, `card-menu.ts`. Traced outside the scope where the editor's data paths lead:
`ui/src/modals/editor.ts` (the iframe's message handler, `closeEditorForLogout`, `closeEditor`),
`ui/src/services/quit-guard.ts`, `ui/src/store/external.ts` (presence events), the C17 e2e test
in `ui/e2e/quirks.spec.ts`. Every listener, timer and observer in the scope was listed with grep
and checked for removal. No code was changed and no checks were run.

## Summary

The components are in good shape. The dialog stack, CustomSelect, the score grid and the card
menus remove their document listeners when they close; the B1 pattern of chunk 08 (listeners
added again on a reused element) does not occur here: every listener on a long-lived element is
wired once, and the per-render ones sit on elements made by that render. No grade numbers are
computed in the scope (the editor's vragen panel rounds sums of punten to hundredths for display,
which is not a grade). SPDX headers are present on every TS file and on the brand SVGs.

The findings concentrate on the editor's save path, which is the one place in this chunk that
can lose a teacher's text. The save state (dirty, last save failed, the conflict) is kept per
editor, not per file, while the editor edits three files: a conflict on `opdracht.typ` while
`main.typ` is shown stores the wrong text as "Mijn versie" (M1), and edits in one file are marked
saved by a save of another (M2). And closing the window skips the editor's own flush, so the
last 600 ms of typing, or any text a failed save kept, is dropped without a question (M3). The
minors are smaller races (a tab switch, a multi-file AI apply, the PDF viewer) and one leaked
subscription.

## Findings

### Blockers

None.

### Majors

**M1. "Mijn versie bewaren als kopie" stores the text of the tab shown, not of the file in
conflict.** `ui/src/editor/save.ts:194-199`: the copy button sends
`content: editor.view?.state.doc.toString()`, the text of the file the view shows now. The
conflict belongs to `conflictFile` (`:52-58`), and the button is shown whenever that file is
`opdracht.typ` (`:57`), whatever tab is open. A conflict on `opdracht.typ` is found
asynchronously by its save, which `savePendingNow` starts right before a tab switch
(`editor-init.ts:155`, `files.ts:103`) or which the autosave started just before. Scenario: the
teacher edits `opdracht.typ` while a colleague saved it, clicks the `main.typ` tab within the
600 ms, the conflict bar appears over `main.typ`, they click "Mijn versie bewaren als kopie".
`modals/editor.ts:266-271` creates the copy and writes the `main.typ` text as the copy's
`opdracht.typ`; `loadTheirs` (`save.ts:171-185`) then replaces the teacher's `opdracht.typ`
with the colleague's version, and the status says "Jouw versie staat in ... (kopie)". The
teacher's text survives only in the undo history of a buffer they were told is safe; the copy
holds a layout file and does not compile as an opdracht. The e2e test
(`ui/e2e/quirks.spec.ts:286-318`) covers only a conflict on the file shown. Fix: send
`textOf(conflictFile ?? editor.current)`; add a case with the conflict raised while another tab
is shown.

**M2. Dirty and "last save failed" are per editor, so a save of one file clears the unsaved
state of another, and closing does not ask.** `ui/src/editor/status.ts:41` (one `dirty`) and
`save.ts:20` (one `lastSaveFailed`); `saveNow` sets `setDirty(false)` and
`lastSaveFailed = false` after any successful write (`save.ts:79-81`), and `flushSave`
(`:122-129`) retries only `editor.current`. Two paths lose text on close:

- A save of `main.typ` fails (the file is locked by OneDrive or a virus scanner, a network share
  hiccup): "Fout bij opslaan". The teacher switches to `opdracht.typ` and types; that save
  succeeds and clears both flags. `closeAfterSave` (`:144-156`) then closes without the "Toch
  sluiten?" question, and the `main.typ` edits are gone.
- A conflict on `opdracht.typ` while the teacher edits `main.typ`: the `main.typ` autosaves are
  refused (`:65-67`, every file is blocked by `inConflict`). "Hun versie laden" calls
  `setDirty(false)` and `lastSaveFailed = false` (`:181-183`) and switches to `opdracht.typ`;
  the `main.typ` edits are never written, nothing shows them as unsaved, and a close does not
  ask.

Why it matters: the U9 promise ("closing the editor loses nothing") and the "Niet opgeslagen"
pill hold only while one file is edited. Fix: keep `lastWritten` text (or a dirty and failed flag)
per `FileEntry`; the pill shows dirty when any file differs from what was last written;
`flushSave` saves every such file; block only the conflicting file's saves, not all three.

**M3. Closing the window skips the editor's flush: the last autosave and any text a failed save
kept are dropped without a question.** `ui/src/services/quit-guard.ts:78-84` runs the
`beforeQuit` tasks, and only `scores/session.ts:111` and `modals/po-beoordelen.ts:470` register
one. The editor's flush (`flushSave`/`closeAfterSave`, `save.ts:122-156`) is reached from the
back button, the message button and `CLOSE_REQUEST` (logout, `modals/editor.ts:133-149`), never
from the window's close. Scenarios: the teacher types and closes the window within the 600 ms
autosave delay; or a save failed (M2's locked file, or a conflict) and the pill says so, and the
teacher closes the window: the iframe dies with the text, and pending AI images
(`ai/applier.ts:132-168`) are dropped too. Chunk 08 M1 reports the same gap for Instellingen and
form modals; the editor is a separate case because it already has the flush and the confirm,
only not on this path. Fix: while the editor is open, `modals/editor.ts` registers a
`beforeQuit` task that sends a flush request to the iframe (a variant of `CLOSE_REQUEST` that
answers with `flushSave()`'s result) and resolves `false` when the save failed, so the quit
guard asks.

### Minors

**m1. Text typed while a tab loads for the first time is lost.** `ui/src/editor/files.ts:100-115`:
`switchTo` stores the outgoing state (`:104`) before `await loadFile(file)` (`:107`, an IPC round
trip the first time `main.typ` or `lib.typ` is opened), then `view.setState(state)` (`:113`)
replaces the view. Keystrokes in the old file during the await go into `view.state` only and are
dropped; their autosave timer later fires for `editor.current`, by then the new file. Fix: store
`entry(previous).state = view.state` after the await, just before `setState`, and run
`beforeSwitch` there as well (or flush the pending save of the previous file explicitly).

**m2. An AI apply over two files can stop half-way and leave the first file changed.**
`ui/src/editor/ai/applier.ts:89-96`: the files are applied one by one; when `applyText` refuses
the second (the teacher typed in it), the error is thrown after the first file's text was already
replaced and autosaved. The catch (`:116-120`) marks the history as not applied and shows "Je
typte tijdens het toepassen. Probeer het nog een keer."; trying again applies against a text that
already holds half of the hunks. Fix: check every file against `base` before changing any (the
check at `:82-83` runs before the loop, but `applyText` switches tabs between files), or roll the
applied files back with `applyText(file, base[file])` in the catch.

**m3. The PDF viewer relies on `scrollend` and renders the same canvas twice on a quick zoom.**
`ui/src/pdf-viewer.ts:161-177`: after a Prev/Next/page-number jump `isNavigating` stays true
until `scrollend`. WebKit (macOS, and WebKitGTK on Linux, which the legacy pdf.js build is chosen
for, `:7-8`) has not shipped `scrollend`, so there the page counter stops following manual
scrolling after the first button jump, and Prev/Next then step from a stale page. Separately,
`renderPage` (`:91-121`) cancels the previous task before `await pdf.getPage`, so two calls for
one page within that await (zoom while the observer fires) both render into the same canvas;
pdf.js rejects the second, and the rejection is unhandled (`void renderPage(...)`, `:130`). Fix:
end `isNavigating` on a timer as well (or compare the scroll position each frame); keep a
per-page sequence number and check it after the await.

**m4. The preview's Berichten drawer is not closed when the list redraw removes the panel.**
`ui/src/components/preview-panel/panel.ts:519-527`: `restore()` removes the panel when its item
is gone (deleted, filtered out) but does not call `this.drawer.close()`, unlike `close()`
(`:467`) and `show()` (`:313`). The drawer's `Sync.on('bericht')` subscription
(`preview-panel/berichten.ts:70`) and an open thread view's own subscription stay alive; each
later message in that thread calls `threadList()` for a button that is gone. Fix: call
`this.drawer.close()` in that branch.

**m5. Presence: a logout during start-up fills the colleague list again, and a failed read is
unhandled.** `ui/src/presence.ts:84-94`: `start` awaits `readAllJson('aanwezigheid')` after
starting the timers. A `stop()` (logout) during that await clears `remote`, then the loop
`receive`s every file anyway (`me` is null, so no own entry is skipped either) and `notify`s; the
list stays until the next login. A rejected read is an unhandled rejection
(`shell/user-badge.ts:117` calls `void Presence.start(...)`), which `installErrorReporting` turns
into a persistent "Probleem melden" error toast. Fix: remember the user id before the await and
return when `me` changed; catch the read and start with an empty list.

### Nits

**n1.** `ui/src/editor/status.ts:129-130` writes `s.text` into `innerHTML`; for the busy state
that is `"<naam> is bezig"` with the AI provider's name (`editor/ai-host.ts:54`). The name comes
from the backend's provider list today, so nothing is injectable, but the rest of the file uses
`textContent`; build the `<span>` with `textContent`.

**n2.** Exports without any user: `toggleTick` (`components/form.ts:77`), `skelPill`
(`components/skeleton.ts:14`), `isUserMenuOpen` (`components/user-menu.ts:56`). Used only by
tests: `halfWidth` (`preview-panel/layout.ts`), `rememberedSettingsItem` (`settings-menu.ts`),
`shortName` (`berichten/menu.ts`). Exported but used only in their own file: `READ_ONLY_ACTION`
(`card-menu.ts:25`), `VERSIONS_FULL` (`preview-panel/header.ts:36`), `CARD_H` and `ROW_GAP`
(`preview-panel/layout.ts`), `markerText`, `markerAria`, `FAMILY_TITLE`, `drawMarkers`
(`berichten/card-markers.ts`), `opdrachtAudience` (`berichten/opdracht.ts`), `linkedIds`
(`berichten/people.ts`), `categorieSuggestions` and `rubricAudience` (`berichten/rubric.ts`),
`cmDiagnostics` and `toCompletion` (`editor-live.ts`), `AI_METHODS` (`editor/ai-protocol.ts`),
`FOOTER_TEXT` (`editor/ai/composer.ts`), `MAKER` (`editor/ai/install.ts`).

**n3.** `ui/src/editor/ai/review.ts:37`: `openReview` removes a previous dialog with
`openDialog?.remove()` instead of its `close()`, so that dialog's capture-phase `keydown`
listener (`:557`) and its split handle stay. The page `<img>` blob URLs (`:439`) are revoked on
the next preview (`:426`) but not on close.

**n4.** `ui/src/editor/ai/applier.ts:136`: an image counts as used when the text contains its stem
anywhere, so a pending `grafiek-1.png` is stored when the text names only `grafiek-10`. Harmless
(an unused image in `images/`), but a word-boundary match is as cheap.

**n5.** `ui/src/components/berichten/thread.ts:164-197`: `load()` runs on every `bericht` sync
event without a sequence check; two quick changes can resolve out of order and the older view
is rendered last (until the next change).

**n6.** `ui/src/custom-select.ts:87-93`: the trigger's `stopPropagation` keeps an already open
CustomSelect's document click handler from firing, so opening a second select leaves both lists
open.

**n7.** `ui/src/main.ts:17`: "Dev and mock builds get the theme menu (Ctrl+Alt+T) until step 15."
The menu is still installed in dev and mock builds at step 55; the "until" is stale.

**n8.** `ui/src/components/settings-menu.ts:248-264` and `:301`: `save()` has no catch, so a
page's `handle.save()` that throws becomes an unhandled rejection (`void save(current)`) rather
than a message on the save bar. The current pages catch their own errors; the menu should not
rely on that.

## Test coverage

**Components.** Unit tests for the dialog (guard, stacking, button rule), CustomSelect
(keyboard, type-ahead, destroy), the score grid's clipboard parsing, the filter sidebar, the
settings menu (dirty, leave, remembered item), `pressed`, render warnings, the berichten people
and thread logic, and the preview panel's header and layout helpers. The score grid's
interaction (selection, editor, paste tiling) is covered by `e2e/score-grid.spec.ts` only.
`avatar.ts`, `card-menu.ts`, `photo-crop.ts` (the crop math is in `domain/crop.ts`, tested
there) and `user-menu.ts` have e2e coverage only.

**Editor.** Unit tests exist for the Typst language, the toolbar's insert helpers and the AI
parts (applier, markdown, model, review layout). The save and conflict logic (`save.ts`,
`files.ts`), which carries the data-safety guarantees, has no unit test; the e2e suite covers a
conflict on the file shown (`quirks.spec.ts` C17), a failed save in the pill
(`editor-shell.spec.ts`) and the layout-file restore (`editor.spec.ts`). Missing: a conflict
raised while another tab is shown (M1), a failed save of one file followed by a good save of
another (M2), a window close with a pending autosave (M3), and typing during a first tab load
(m1). The pure functions of `editor-live.ts` (`cmDiagnostics`, `unmarkedWarnings`,
`diagnosticsText`, `patchPages`, `vragenSummary`) have no unit tests; e2e covers them.

**Top-level.** `presence.test.ts` covers statuses, the score "cheat" and `changedCell`;
not the start/stop race (m5). `sync.test.ts` covers ordering and `studentChange`.
`pdf-viewer.ts` has no unit test (`e2e/real-pdf.spec.ts` opens it in Chromium only, so m3's
WebKit path is not exercised).

## Files over ~500 lines

- `ui/src/editor/ai/panel.ts`: 819. The panel class holds rail, conversation, run, proposal
  card and drop handling. Worth a split: the run (`run`, `stop`, the status card timer) and the
  drop zone can move out the way `applier.ts` and `review.ts` already did.
- `ui/src/components/dialog.ts`: 747. One class plus `confirmDialog`, `saveChangesDialog`,
  `alertDialog`. Optional: move the three helper dialogs (about 150 lines, with a duplicated
  Tab-trap handler) to `dialog-confirm.ts`.
- `ui/src/editor/ai/composer.ts`: 657. Input, chips, attachments and the syllabus picker. A split
  of the syllabus and other-chips popovers (`:492` on) would help; not urgent.
- `ui/src/components/score-grid/score-grid.ts`: 624. One closure by design (ADR-0004), clearly
  sectioned. No split needed.
- `ui/src/editor/ai/review.ts`: 561. One `openReview` function of about 520 lines that builds the
  whole dialog. Worth splitting into the hunk list, the preview column and the header.
- `ui/src/components/preview-panel/panel.ts`: 538. One class with layout animation; already split
  into cache, header, layout and berichten. No further split needed.
- `ui/src/editor/ai/cards.ts`: 513. Independent card builders; no split needed.

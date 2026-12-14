# Review 1.0, chunk 12 pass 2: cross-cutting, with chunks 09-11

Reviewer: fresh-context subagent, 2026-12-14, branch `step/55-release` at 547ce12.

Scope: what pass 1 (`12-cross-cutting.md`) could not see because chunks 09 (`ui/src/modals`), 10
(`ui/src/components`, `ui/src/editor`, top-level UI files) and 11 (CSS) were not done yet:
patterns that recur across chunks once those are included, the pass-1 checks those areas were
skipped for, deltas to the two tables, and contradictions and duplicates between the chunk
reports. Pass 1 is treated as done; its findings, tool runs and tables are not repeated. The code
is unchanged since `d7a439a` (the commits since then touch only `docs/reviews/`).

Input: the chunk reports `01` to `11` (findings in full for 08-11, titles and test/size sections
for 01-07) and pass 1 in full. Findings below cite them as `09 M2` and so on.

Read: `CLAUDE.md`; at every cited place the code; in full `services/quit-guard.ts`,
`shell/modals.ts` (stack, guards), `store/io.ts` `saveEntity`, `store/groups.ts` (students and
groups), `store/users.ts` (`updateSchool`, `saveInstellingen`, `savePreferences`),
`store/session.ts`, `services/problems.ts`, `utils/spinners.ts`, `utils/dom.ts`,
`domain/grade-colors.ts`, `domain/rtti-names.ts`, `ui/eslint.config.js`; the save handlers of
every modal that writes (`grep Store.(upsert|save|delete|remove|set)`), `groep-edit.ts`
`saveMembership`, the three CSV import modals, `editor/layout-files.ts`, `editor/ai/review.ts`
(open/close), `shell/user-badge.ts` (`logOut`), `.github/workflows/ci.yml` (e2e and real-pdf
jobs), `ui/playwright.config.ts`.

Ran (read-only): greps over `ui/src` for `footerHtml`, async `click`/`submit` handlers,
`setBusy`, `guardModalClose`/`setGuard`/`beforeQuit`/`confirmLeave`, `openDialog(`, `force`,
`_meta`, `onModalSync`, hex and `rgb(a)` colours in `.ts`, `Date.now()`, comma parsers,
`localeCompare`, `.message` shown to the teacher, `new ResizeObserver`/`MutationObserver` with
their `disconnect`, `export function (mount|wire|install|bind)*` and their call sites, `role`
`dialog`/`aria-modal`, imports from `components/` and `editor/` into other layers; `git grep -w`
for each pass-1 dead export; `wc -l` over tracked UI files. No cargo run was needed (no Rust
question was new). Nothing was installed or changed except this file.

## Summary

Chunks 09-11 confirm pass 1's picture and add three themes that only show across chunks. The
first is the save action: a modal's "Opslaan" is a hand-written listener, so the in-flight
guard (`09 M2`), the restore of the screen after a refusal (`08 m3`, `09 m2`, `10 n8`) and the
Dutch message (`08 m1`) are each solved or missed per file. The second is unsaved work: four
separate guards (Instellingen's leave guard, modal close guards, the editor's flush, the
`beforeQuit` tasks), of which the window close consults only the last (`08 M1`, `10 M3`), and
the proposed fixes would still miss dialogs outside the modal stack. The third is writes from a
dialog's snapshot: three import modals with three overwrite policies, sibling groups written
from stale checkboxes (`09 M1`, `09 m7`), and multi-file writes with no common order or undo.

No new instance of the listener pile-up of `08 B1` was found: every `wire*`/`mount*` helper
that adds listeners to a long-lived element is called once per element (`wireLoginKeys`,
`wireLoginScroll` per login render on a fresh container; `wireBoxBlocks` and `wireObsClasses`
behind a per-tab `rendered` set; `keepNameColumnFitted` behind a `WeakSet`). The
grade-number rule holds in the three areas: the only UI-side roundings are points, not grades
(see the conflicts list). Two chunk statements are wrong (`10` test coverage on WebKit, a
`09 M2` line citation).

Counts: 0 blockers, 2 majors, 5 minors, 4 nits.

## Findings

### Blockers

None.

### Majors

**M3. A save button has no shared helper, so its guard, its error handling and its message
are decided per file.** Five chunk findings are one gap:

- No in-flight guard on footer-HTML save buttons (`09 M2`; verified:
  `modals/toets-edit.ts:422`, `herkansing.ts:249`, `po-gegevens.ts:442`, `po-groepen.ts:383`,
  `observatie-edit.ts:242`, `opdracht-edit.ts:248`). Each guarded form does it differently:
  a `saving` flag (`leerling-edit.ts:177-189`), `importBtn.disabled` (`leerling-import.ts:107`),
  `setBusy` (`rubric-editor.ts:489`, `settings-menu.ts:251`). Only `components/dialog.ts`
  footer buttons (`:332-343`) are guarded by construction.
- A refusal is left to the global `unhandledrejection` handler on purpose
  (`services/problems.ts:53-60` skips `conflict`, `read_only`, `edit_locked`, `save_failed`,
  `tampered` so `shell/notices.ts` shows them), but the caller's own state is then never
  restored: the N-term box keeps the refused value (`08 m3`), Projectgroepen stays open with
  half the job done (`09 m2`), the settings menu's save bar never hears of a throw (`10 n8`).
- A conflict after a double click names the teacher themselves (`09` "Seen outside scope":
  `saveEntity` cannot tell an own save, `store/io.ts:171-183`).
- Raw backend text reaches the teacher (`08 m1` lists screens only). The same pattern in the
  areas of 09 and 10: `modals/opdrachten-genereren/index.ts:159`, `rubric-editor.ts:494-495`,
  `ai-settings/index.ts:454`, `po-beoordelen.ts:581`, `gebruiker-import.ts:265`,
  `po-groepen.ts:423`, `editor/save.ts:88`, `:190`, `:202`, `editor/files.ts:109`,
  `components/photo-crop.ts:205`, `modals/editor.ts:194`, `:253` (about 40 sites in
  `modals/`, `components/`, `editor/` by grep; some are Typst diagnostics, which are wanted).

Why it matters: the double click on a slow save is ordinary use and today either duplicates an
opdracht or produces a false "changed by you" conflict; each new form copies whichever save
handler its author looked at. Fix, in one place: `runSave(button, action, { onRefused })` in
`components/button.ts` next to `setBusy`: returns early while busy, sets busy, awaits, on a
refusal calls `onRefused` (restore the form) and then reports through one
`userMessage(error)` (the Dutch-per-code mapper `08 m1` proposes, in `bridge/errors.ts` next to
`refusalReason`); move the forms of `09 M2` to it or to `footer: DialogButton[]`. Chunk 13 can
then close `09 M2`, `08 m3`, `09 m2`, `10 n8` and the screen half of `08 m1` as one item.

**M4. Unsaved work is guarded in four places, and the window close asks only one of them.**
`services/quit-guard.ts:78-84` runs the `beforeQuit` tasks (registered only by
`screens/scores/session.ts:111` and `modals/po-beoordelen.ts:470`). The other three guards are
separate mechanisms: the Instellingen leave guard (`shell/nav.ts:139-151`, asked on tab change,
Berichten and logout), the per-dialog close guard (`components/dialog.ts` `setGuard`, through
`shell/modals.ts:90-96` `guardModalClose`), and the editor's flush and "Toch sluiten?"
(`editor/save.ts:122-156`, reached from back, messages and logout). The chunks report the
pieces: `08 M1` (Instellingen and form modals on window close), `10 M3` (the editor on window
close), `10 M2` (the editor's dirty state is per editor, not per file), `09 m3` (four forms
without a close guard). Not yet reported:

- `08 M1`'s fix calls `requestCloseModal()` (`shell/modals.ts:80-82`), which acts only on
  dialogs opened through `openModal`. `modals/ai-settings/index.ts:461` opens its dialog with
  `openDialog` and guards it with `dialog.setGuard(() => dirty)` (`:472`); like the other
  `openDialog` callers (`ai-notice.ts:47`, `po-groepen.ts:439`, `wiskunde-varianten.ts:57`) it is
  not on the modal stack, so the fix as proposed would close AI-instellingen without asking.
- Pass 1 `m1` proposes deleting `requestCloseModal` as unused, which this fix needs (see the
  conflicts list).
- Dirty detection is written four ways: `formSnapshot` (`shell/modals.ts:104`), a JSON string
  of the draft (`rubric-editor.ts:508`), a `dirty` flag set on input (`ai-settings/index.ts:66`),
  the settings menu's `dirty` set, plus the editor's single flag (`10 M2`).

Why it matters: "asks before unsaved input is dropped" is a 1.0 promise, and each fix in its own
chunk would leave the others open. Fix: one registry in `services/quit-guard.ts` with two kinds
of entry: _flush_ (score saves, PO beoordelen, the editor through a flush request to the iframe
as `10 M3` proposes) and _ask_ (anything with a dirty predicate). `Dialog` registers its guard
there itself while open (so `openModal` and `openDialog` are both covered),
`setLeaveGuard` registers the Instellingen guard, and the editor registers per-file dirtiness
once `10 M2` is fixed. Window close and logout both run flushes, then ask once if any _ask_
entry is dirty. Keep `requestCloseModal` only if the stack-based variant is chosen.

### Minors

**m9. Writes from a dialog's snapshot follow three different overwrite rules.** `09 M1` (Groep
bewerken writes sibling groups from checkboxes drawn at open, with the fresh `_meta.rev`, so CAS
never fires) and `09 m7` (Groepen importeren writes with `force: true` after a confirm that may
be stale) are two cases of one missing rule. The three CSV imports show all three rules side by
side: `gebruiker-import.ts:271-282` passes each record's `_meta.rev` from the plan and reports a
conflict per user (the safe one); `groep-import.ts:265` uses `Store.upsertGroups`, which is
`force: true` for every group (`store/groups.ts:123-125`); `leerling-import.ts:110` merges every
field of every row into the fresh `students.json` (`store/groups.ts:57-62`, `mergeStudent`
`:48-50`), which is the intended "import updates" but is not said in the preview. Single-record
edits are fine: `leerling-edit.ts:105-123` watches the student and reloads, `gebruiker-edit.ts:243`
passes the rev, `updateSchool`/`saveInstellingen` take a `baseRev`, and the field updates
(`setExamNTerm`, `setExamOpdrachten`) apply a function to the fresh file. Why it matters: lost
updates of class membership are silent. Fix: one rule in `store/io.ts`'s doc and the imports:
a write that covers records the teacher did not open carries the rev the teacher saw (as
`gebruiker-import` does) and applies a delta; `force` is removed from `upsertGroups`.

**m10. Multi-step writes have no common order or undo.** Chunks found five cases and judged each
alone: observaties widened before the exam save (`09 m1`), data removed after the groups save
(`09 m2`), the photo file before the user record (`09 m5`), the opdracht folder before its
record (`09 m6`), and an opdracht image deleted before the new one is written (`03 m5`). One more,
not reported: `groep-edit.ts:476-494` writes each changed group of the jaarlaag in turn with
its own `upsertGroup`; when a later write is refused (conflict, edit lock, read-only), the
earlier ones stay. Moving a student from 4nat2 to 4nat1 then leaves the student in both groups
or in neither, depending on the order of `groupsInJaarlaag`. The code already has two good
models: `store/opdrachten.ts:65-69` (`copyOne`: claim the record first, files second, remove the
record when the files fail) and `gebruiker-edit.ts:228-234` (`undoPhoto`), and the core's
`saveExamFamily` for exams. Fix: write the rule down once (record first, side files second,
compensate on failure; destructive steps last, as `toets-edit.ts:495-501` does), apply it to the
five cases, and give groups a family save in the core like `saveExamFamily`, so the membership
change is one checked operation.

**m11. The RTTI colours are duplicated in TS and used there as text too; a CSS-only fix of
`11 M1` misses them.** `domain/rtti-names.ts:21-26` `RTTI_HEX` copies `--rtti-*`
(`styles/tokens.css:59-62`) "for SVG attributes". `overview/rtti-line.ts:173` uses it as the
`fill` of the percentage labels (`<text class="ov-rline__value">`) in the RTTI-verloop chart of
the exam overview and the profile, which is text at the contrast `11 M1` measured (T2 2.52 on
light). `domain/rapport.ts:42-44` takes the same table as the printed rapport's colours, so a
contrast change made in `RTTI_HEX` would also change the rapport output and its goldens. Smaller
copies of the same kind: `modals/exam-overview/rtti-obs.ts:152-159` `GRADE_GROUP_COLORS` repeats
three of `GRADE_BAR` (`domain/grade-colors.ts:50-57`) in upper case; `GRADE_BAR.none` and
`.diagnostic` are the light `--border-strong` and `--disabled` values used "in both themes"
(`screens/cards/card-html.ts:76`); `editor/ai/dom.ts:102-114` has its own provider colours,
including `#2560bf`, one of the off-palette values `11 M2` lists. Fix: with `11 M1`, split print
colours (`RAPPORT_RTTI`, fixed, golden-tested) from UI colours; SVG text in the UI takes
`var(--rtti-*-text)`; `GRADE_GROUP_COLORS` is built from `GRADE_BAR`.

**m12. Logout teardown is spread over four places and misses the store's active user.** The
chunks found pieces: the backend keeps editor sessions, AI runs and picked files (`06 m5`),
persistent toasts survive (`08 m2`), a failed login step leaves a half-started session
(`08 m4`), presence refills the list after a logout during start-up (`10 m5`). Not reported:
`Store.setActiveUser` has one caller, the login (`screens/login/login.ts:360`); `logOut`
(`shell/user-badge.ts:124-145`) never clears it, so on the login screen
`Store.getActiveUser()` still returns the previous teacher. Consumers keep acting for them:
`shell/notices.ts:39-46` (the tampered-files check, scheduled on every `data:changed`, still
calls the backend and would show its notice), `shell/notices.ts:193` (the "Nieuwe toets"
notice), `store/users.ts:60-62` (`savePreferences` writes while a user is set). `08 m4`'s fix
assumes a reset to `null` exists. Fix: one `endSession()` in the shell that the logout and a
failed login both call: `Store.setActiveUser(null)`, clear persistent toasts, `Presence.stop()`
with the generation check of `10 m5`, `setLeaveGuard(null)`, and the backend logout of `06 m5`.

**m13. The editor window has two hand-built modal dialogs without the shared dialog's keyboard
handling.** `ui/editor.html:383-397` declares `#diff-modal` with `role="dialog"`
`aria-modal="true"`; `editor/layout-files.ts:93-110` shows and hides it with `style.display`
only: no focus moved into it, no Escape, no Tab trap, no focus return. `editor/ai/review.ts`
(`:100-115`, `:557-560`) handles Escape and sets the first focus, but has no Tab trap and does
not return focus on close (`10 n3` covers its removal path). `components/dialog.ts` imports only
`custom-select`, `utils/html` and `./button` (`:18-20`), so the editor window could use it.
Why it matters: design spec section 6 (keyboard) applies to the editor too, and an `aria-modal`
element that does not trap focus lets the keyboard wander into the editor behind it. Fix: open
both through `openDialog` (load `styles/dialog.css` in `editor.css`), or at least add Escape,
focus-in and focus-return to `#diff-modal`.

### Nits

**n6. Seven id generators.** `07 n6` names two (`domain/rubric.ts:171`, `domain/po.ts:143`).
Also: `modals/opdracht-edit.ts:215` (`opdracht_${Date.now()}` per click, the cause of `09 M2`'s
duplicate), `modals/observatie-edit.ts:87` and `gebruiker-edit.ts:68` (once per open),
`modals/opdrachten-genereren/index.ts:167` and `:324` (card ids), `store/opdrachten.ts:58-63`
(`freshId`, checks the cache), `domain/v2.ts:96` (`opaqueId`, random part). Fix: `opaqueId` for
new files, `freshId`'s collision check where the id names a folder.

**n7. Pass 1's `utils/dom.ts` already exists; DOM builders are written four times.**
`utils/dom.ts:6` `el` (untyped), typed copies in `components/filter-sidebar.ts:36` and
`screens/instellingen/gemiddelden.ts:37`, and `editor/ai/dom.ts:10` `h`, which four main-window
modals import (`ai-notice.ts`, `ai-settings/index.ts`, `opdracht-ai.ts`,
`opdrachten-genereren/failures.ts`), so the main window depends on an `editor/ai` module for a
generic helper. Clipboard copy is written twice (`editor/ai/dom.ts:129`,
`editor/context-menu.ts:18`). `screens/cards/item-card.ts:36` `countText` exists, while 48
inline `n === 1 ? '...' : '...'` plurals do the same. Fix: the typed `el`/`h` and pass 1's `byId`
in `utils/dom.ts`.

**n8. `07 m5`'s student order differs in the modals too.** `modals/group-overview/index.ts:142-143`
sorts by achternaam only; `modals/opdrachten-genereren/lists.ts:216-222` by achternaam, then
`fullName` (which starts with the voornaam). Names of observaties and opdrachten are sorted with
`sensitivity: 'base'` in some places (`toets-edit.ts:172`, `screens/opdrachten.ts:406`) and
without in others (`overview/obs-bars.ts:20`, `screens/opdrachten/card.ts:34`). Fix: `07 m5`'s
`compareStudents`, and one `compareNames` for naam fields.

**n9. `components/` and `editor/` have no import rule.** Components import the store
(`components/berichten/opdracht.ts`, `people.ts`, `rubric.ts`, `threads.ts`,
`preview-panel/berichten.ts`) and the shell (`preview-panel/panel.ts:18-19` `shell/filter-bar`
and `shell/modals`, `berichten/side-panel.ts:9`, `filter-sidebar.ts:19`), while the shell imports
components (`shell/modals.ts:14-15`, `notices.ts:7-9`, `user-badge.ts:7-8`), so the two
directories depend on each other (like `08 n4` for shell and screens). The editor window holds
today (`editor/` imports only `components/berichten/thread` and a type from `store/types`), by
convention only. Fix: with pass 1 `m8(b)`, `no-restricted-imports` blocks for `src/editor/**`
(no `store`, `shell`, `screens`, `modals`) and `src/components/**` (no `screens`, `modals`).

## Conflicts between chunk reports

- `requestCloseModal`: pass 1 `m1` lists it among eight functions to delete; `08 n1` says "M1
  would use it" and `08 M1`'s fix calls it. Keep it until M4 above is decided.
- `10` test coverage says "`e2e/real-pdf.spec.ts` opens it in Chromium only, so m3's WebKit path
  is not exercised". CI runs `npx playwright test --project=webkit real-pdf` in the macOS job
  (`.github/workflows/ci.yml:273`) and the whole e2e suite on WebKit in the macOS and Linux jobs
  (`:245`, `:369`). The conclusion holds anyway: `real-pdf.spec.ts:94-99` only scrolls, it never
  uses Prev/Next, so `10 m3`'s `scrollend` path is untested on every engine.
- Dead exports: `10 n2` lists three components with no user; pass 1 `m1` lists those plus three
  in `editor/` (`status.ts:165` `hasRenderError`, `preview.ts:101` `currentSession`,
  `ai/review-layout.ts:124` `resetReviewLayout`), all three still without a user
  (`git grep -w`). Pass 1's list is the complete one.
- Points in the UI: `09 n3` flags `Math.round(n * 100) / 100` and `Math.ceil(max / 2)` in
  Opdrachten genereren as outside the letter of the grade rule; `10`'s summary accepts the same
  rounding of punten in the editor's Vragen panel (`editor-live.ts:280`) without a finding. Both
  are points, not grades; chunk 13 should give one answer for both (CLAUDE.md says to ask the user
  when unsure).
- `11 m1` says "a visual test run should show no change" after deleting dead selectors. CI
  compares the light look only (`docs/testing.md` "Visual baselines in CI"); dark and geel are
  local-only, so a dark-only regression from `11 m4` or `11 m1` would not be caught by CI.
- `09 M2` cites the dialog's guarded footer buttons as `components/dialog.ts:262-277`; that range
  is the tab keys and the backdrop click. The busy handling is at `:332-343`.
- `04 m4` (core: the school AI switch fails open on a read error) has a UI twin that no chunk
  names: `shell/user-badge.ts:194` `api.ai.schoolAllows().catch(() => true)`, with a comment that
  it follows the core. If the user decides to fail closed, both change together.

## Dedup list for chunk 13

Same finding or same fix; the first id is the one to keep, the rest merge into it.

| Keep     | Merge                                                                  | Theme                             |
| -------- | ---------------------------------------------------------------------- | --------------------------------- |
| 12b M3   | 09 M2, 08 m3, 09 m2, 10 n8, 09 "Seen outside scope", 08 m1 (save part) | Save helper, refusal handling     |
| 12b M4   | 08 M1, 10 M3, 09 m3 (and 10 M2 as a prerequisite)                      | Unsaved work on close and logout  |
| 09 M1    | 09 m7, 12b m9                                                          | Writes from a stale snapshot      |
| 12b m10  | 09 m1, 09 m2 (order part), 09 m5, 09 m6, 03 m5                         | Multi-step write order            |
| 11 M1    | 12b m11                                                                | RTTI text contrast (CSS and TS)   |
| 11 M2    | 11 "Seen outside scope"                                                | Editor theme                      |
| 12b m12  | 06 m5, 08 m2, 08 m4, 10 m5                                             | Logout teardown                   |
| 12b m13  | 10 n3                                                                  | Editor window dialogs             |
| 12 M2    | 02 m2, 03 m3, 05 m2                                                    | Read cap per call site            |
| 12 m1    | 02 n1, 03 n1, 04 n2, 05 n1, 06 m2, 07 n3, 08 n1, 09 n1, 10 n2, 12 n5   | Dead and wide exports             |
| 12 m2    | 02 n2, 03 m6, 05 n2, 01 n2, 01 n5, 10 n7                               | Docs drift                        |
| 12 m3    | 06 M1, 06 M2, 06 m1, 06 m3, 07 m1 (rights part)                        | Rights in four implementations    |
| 12 m4    | 05 n3, 07 m1 (id part)                                                 | Numeric or text ids               |
| 12 m6    | 03 m8                                                                  | Time-dependent tests              |
| 12 m8(b) | 08 n4, 12b n9                                                          | Import rules per layer            |
| 12 n1    | 07 n1, 07 n7, 09 n4                                                    | Decimal comma format and parse    |
| 12 n2    | 07 n8, 07 n9 (`esc` copy), 12b n7                                      | Copied helpers and tables         |
| 12 n4    | 03 n2, 04 n10                                                          | Long lines                        |
| 07 m5    | 12b n8                                                                 | Sort order                        |
| 07 n6    | 12b n6 (and the id part of 09 M2)                                      | Id generators                     |
| 08 n8    | 09 n8                                                                  | ResizeObserver never disconnected |
| 04 m4    | (UI twin, see conflicts)                                               | AI switch fails open              |
| 09 n3    | 10 summary (Vragen panel rounding)                                     | Points rounding in the UI         |
| 07 m1    | 12 m3, 12 m4 (keep 07 m1 as the UI instance under both)                | Split, not merge                  |

## Table deltas

### Files over ~500 lines

No line count in pass 1's table changed (code unchanged since `d7a439a`). Replace the "Chunk
09's call" and "Chunk 10's call" cells with the chunks' verdicts, and add the CSS rows that pass
1 only counted:

| File                                         | Lines | From | Split worth it? (from the chunk)                                       |
| -------------------------------------------- | ----: | ---- | ---------------------------------------------------------------------- |
| `ui/src/editor/ai/panel.ts`                  |   819 | 10   | Yes: the run and the drop zone out, as `applier.ts` and `review.ts`    |
| `ui/src/components/dialog.ts`                |   747 | 10   | Optional: the three helper dialogs (with a duplicated Tab trap) out    |
| `ui/src/editor/ai/composer.ts`               |   657 | 10   | Not urgent: the syllabus and other-chips popovers (`:492` on)          |
| `ui/src/components/score-grid/score-grid.ts` |   624 | 10   | No: one closure by design (ADR-0004)                                   |
| `ui/src/modals/po-beoordelen.ts`             |   588 | 09   | Yes: `save` and conflict handling to `po-grading-save.ts`              |
| `ui/src/editor/ai/review.ts`                 |   561 | 10   | Yes: one 520-line `openReview`; with m13 above                         |
| `ui/src/components/preview-panel/panel.ts`   |   538 | 10   | No: already split into cache, header, layout, berichten                |
| `ui/src/modals/toets-edit.ts`                |   537 | 09   | Optional: `deleteExam` to the screen, the save handler named           |
| `ui/src/editor/ai/cards.ts`                  |   513 | 10   | No                                                                     |
| `ui/src/modals/rubric-editor.ts`             |   512 | 09   | No                                                                     |
| `ui/src/modals/groep-edit.ts`                |   505 | 09   | Yes: membership table and `saveMembership` out, with `09 M1`/m10 above |
| `ui/src/modals/po-groepen.ts`                |   501 | 09   | Optional: the drag-and-drop wiring and `openRandomDialog` out          |
| `ui/src/style.css`                           |  1824 | 11   | Yes: shell, modal, toast, CustomSelect, RTTI uitleg to their own files |
| `ui/src/editor.css`                          |  1044 | 11   | Yes, with `11 M2`: header, toolbar and popups to `editor-toolbar.css`  |
| `ui/src/styles/toetsen.css`                  |   768 | 11   | Maybe: the two modals to `toets-edit.css`                              |
| `ui/src/styles/login.css`                    |   618 | 11   | No                                                                     |
| `ui/src/styles/item-cards.css`               |   596 | 11   | Maybe: the preview panel part                                          |
| `ui/src/styles/beheer.css`                   |   592 | 11   | Shrinks below 500 after `11 m1`/`m2`                                   |
| `ui/src/styles/editor-ai.css`                |   560 | 11   | No                                                                     |
| `ui/src/styles/controls.css`                 |   558 | 11   | No                                                                     |

Just under, from 09: `ui/src/modals/ai-settings/index.ts` 484, `po-gegevens.ts` 452. Also under:
`ui/src/editor/ai/model.ts` 488, `ui/editor.html` 418 (a static page with the `#diff-modal` of
m13).

### Test coverage per area

Counts unchanged; notes to add from 09-11:

- `ui/src/modals`: no test of `groep-edit` `saveMembership` (`09 M1`, m10), of a double click on
  a save (M3), or of the exam overview after an exam change (`09 M3`).
- `ui/src/editor`: `save.ts` and `files.ts`, which hold the data-safety logic, have no unit test;
  e2e covers a conflict on the shown file only (`10 M1`, `M2`, `m1`).
- `ui/src/components`: the score grid's interaction, `avatar`, `card-menu`, `photo-crop` and
  `user-menu` are covered by e2e only.
- `ui/src/*.ts` (top level): the pure functions of `editor-live.ts` (`cmDiagnostics`,
  `patchPages`, `vragenSummary`) are e2e only; `pdf-viewer.ts` runs on WebKit in CI
  (`real-pdf`), but no test uses Prev/Next.
- CSS (new row, 16 423 lines in 49 files): no unit check; CI compares the light look per
  platform (`visual-ci-*`); the dark and geel looks, dead selectors and contrast are checked by
  nobody in CI.

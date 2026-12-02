# Review: step 45, Instellingen menu (admin and sectie) and the AI-editor hotfix

Reviewer: fresh-context subagent, 2026-12-02. Scope: `git diff 7b54f2a..HEAD` on
`step/45-instellingen-menu` up to `73f8551` (6 commits `68f07ae`, `a1fddff`, `21bd098`, `f85d8bb`, `7820905`, `73f8551`; the last two, an e2e follow-up and the picker layout fix, landed during the review and were checked; line numbers are at `73f8551`). I
read the code itself, not the commit messages, against decisions 95, 96 and 114-117, PLAN-2 step 45
and the STATE notes of 2026-12-02. I ran the Vitest files of this step (settings-menu, rights,
review-layout, `screens/instellingen/*`: 6 files, 35 tests, all green). I ran no cargo and no
e2e (a gate runs separately). The tree is unchanged apart from this file.

## Summary

The settings-menu component is small and does what decision 95 asks: group headings, one pane at
a time, panes built once and kept, arrows/Home/End with one tab stop, a CustomSelect below 900 px,
and memory per menu key that logout clears. The moves (School, Secties, Gegevenscontrole,
Gemiddelden, Rapporten) keep their behaviour, and the texts that named the old tabs mostly follow.
The core RTTI guard is complete for the paths the UI has:

- `write_json` and `delete_file` both go through `check_json_write`;
- `write_text_file` only takes `opdrachten/<id>/*.typ`;
- `RelPath::parse` refuses backslashes, dot segments and trailing dots or spaces;
- the case variants are covered.

The hotfix is clean. It uses tokens only and adds an e2e test that failed before the fix.

Two majors, both about the new leave guard, which only covers a click on another tab:

- the admin's own "Opslaan" (and a click on the active Instellingen tab) rebuilds the screen. That
  silently drops unsaved RTTI uitleg text in the kept RTTI pane, and an open School text edit;
- logout skips the guard (unsaved text is lost without asking) and leaves it set. The next user,
  on the same PC, is then asked about "wijzigingen die nog niet zijn opgeslagen" that are not
  theirs.

Parity note: decision 116 says "no rights change", but the core now refuses a teacher's RTTI
uitleg write, which every teacher could do before through the Toetsen button. That follows
decision 96 and plan step 4, and STATE already flags it for the user. No finding, but the release
notes should say it.

Counts: 0 blocker, 2 major, 6 minor, 8 nit.

## Major

### M1. Instellingen "Opslaan" (and re-clicking the tab) drops unsaved RTTI uitleg text without asking

- `ui/src/screens/instellingen.ts:120-143`: after every save, successful or failed, the handler
  calls `renderInstellingen(container, deps)`, which replaces the whole menu (`:118`
  `container.replaceChildren`). The admin's RTTI pane is kept, hidden, while other items are shown
  (`settings-menu.ts:3-7`, "unsaved input survives a switch"), so its text is in the old DOM and is
  thrown away.
- `ui/src/shell/nav.ts:135,142`: the guard runs only when `name !== activeScreenName()`. A click on
  the Instellingen tab while Instellingen is active goes to `navigateTo`. Instellingen is not a
  kept screen (`nav.ts:29-37`), so it re-renders at once, with no question. The conflict toast of
  the RTTI pane even suggests doing that: "Open Instellingen opnieuw om de nieuwste versie te zien"
  (`rtti-uitleg.ts:463`). That discards the tabs that did not conflict but were not saved either.
- The same rebuild also drops an open inline text edit in School (`school.ts:212-239`).

Repro (mock): as admin, open Instellingen › RTTI uitleg and type in tab 1. Switch to Editor,
change the time limit and click Opslaan. Back in RTTI uitleg, the text is gone. Nothing asked,
and the toast says "Instellingen opgeslagen."

Before this step the RTTI text lived in a modal: nothing else could rebuild it, and every close
path asked (`guardModalClose`).

Fix:

- After a successful save, do not rebuild the screen. Update `baseRev` from the saved `_meta.rev`
  that `saveInstellingen` returns (or reload only `instellingen.json` and refill the four form
  cards). Only rebuild on a conflict, and then ask first when `leaveGuard()` is true.
- In `wireNavButtons`, also ask when the active tab is clicked and the screen is not kept.
- Add an e2e test: type RTTI text, save on Editor, and check that the text is still there.

### M2. Logout bypasses the leave guard and leaves it stale for the next user

- `ui/src/shell/user-badge.ts:150-153, 106-121`: `onLogout` calls `logoutAfterSaves` and then
  `logOut()` → `navigateTo('startup')` directly, with no guard. Unsaved RTTI text, of the admin or
  of a sectievoorzitter, is lost without a question.
- `ui/src/shell/nav.ts:120-128, 142`: `leaveGuard` is cleared only after a tab click. After logout
  it stays set. Its closure `() => dirty && body.isConnected` stays true, because `navigateTo` only
  hides `#screen-instellingen` and does not empty it.
- `ui/src/screens/login/login.ts:314` navigates to Leerlingen without the guard. So for the next
  login (another teacher on the shared PC), the first tab click asks "Je hebt wijzigingen die nog
  niet zijn opgeslagen. Weggaan zonder op te slaan?". Cancelling keeps them stuck on that tab until
  they choose Weggaan.

The e2e test in `rights.spec.ts:322-327` hides this, because it answers "Weggaan" (which clears
the guard) before it logs out.

Fix:

- In `onLogout`, check the guard first: ask, and stay logged in on cancel.
- Clear the guard in `logOut()` (`setLeaveGuard(null)`) and empty the Instellingen screen there (or
  in `navigateTo('startup')`), so no stale pane stays connected.
- Add a Vitest unit for `setLeaveGuard` and `wireNavButtons` (asks, cancel stays, clears on leave),
  and an e2e test: dirty RTTI text, logout, another login, a tab click shows no dialog.

## Minor

### m1. The core's RTTI refusal message has 14 spaces in the middle

`crates/maatwerk-core/src/rights.rs:321`: the literal reads `"... wijzigt de RTTI              uitleg
en het leeradvies ..."` (checked with `od -c`). This is a `\` line continuation that was lost; the
memory note "heredoc backslash edits" describes this. The teacher sees the gap in the toast. The
mock's copy (`mock-api.ts:1245-1246`) has one space, so the e2e test that checks the text passes
against the mock and cannot catch it. Fix: restore `RTTI \` + newline + `uitleg`, and add a Rust
test that the message has no double space (or compare it to the mock's text).

### m2. RTTI pane: a save or a second vak switch can write into the wrong vak's state

- `ui/src/screens/instellingen/rtti-uitleg.ts:437-450`: the save callbacks write
  `loaded.hash[i]`, `loaded.saved[i]` and `loaded.unreadable.delete(i)` after `await`, through the
  variable `loaded`.
- `:330-348`: `switchVak` reassigns `loaded`. The vak select and the tabs stay enabled while a save
  runs (only the save button is busy, `:423`). Switch vak during a save, and the old vak's hashes
  land in the new vak's tabs. The next save of those tabs then fails CAS as "iemand anders"
  (`:458-465`), and an unreadable mark of the new vak can be cleared.
- Two quick vak switches race in `loadVak`: the slower load wins. The select then shows vak C
  while the tabs edit vak B's files (the saves stay consistent, because paths come from
  `loaded.tabs`, but the label is wrong).

CAS keeps the files safe, so this is about wrong messages and a confusing state, not lost data.

Fix: take `const l = loaded` at the start of the save and use `l` throughout. Disable the vak
select and the tabs while saving. In `switchVak`, keep a load generation and ignore a stale load.

### m3. Moved code: a template without `grenswaarden` breaks the pane; its numbers go into HTML unescaped

- `ui/src/screens/instellingen/rtti-uitleg.ts:137-138`: `data.grenswaarden[cat]!.laag_midden`, and
  `:412-415` `data.leeradvies[cat]![score]`, assume a complete file. `loadVak` (`:236`) uses the
  file as it is, `data ?? defaultTabData()`, without merging the defaults.
- `ui/src/domain/rapport.ts:228-230` (T10) says that files without `grenswaarden`, or without a
  category, exist, and that the reference failed on them. Such a file now shows "Laden mislukt"
  for the whole pane, or throws on a tab switch.
- `:144-147`: `low`/`high` from the file go into `value="${low}"` and into the label without `esc`
  or `Number()`. A synced file with a string there injects markup.

Both problems are older than this step (the modal had them), but the code moved and is now a
place every bestuur opens. Fix: merge each loaded file over `defaultTabData()` per category, and
coerce the bounds with `Number()` (clamped 0-100). Add a Vitest test with a file that has no
`grenswaarden` and one with a string bound.

### m4. Deep links exist only in the API; the notices still send the admin to the wrong item

- `ui/src/components/settings-menu.ts:42-45`: `rememberSettingsItem` has no caller outside its
  test.
- `ui/src/shell/notices.ts:64` and `ui/src/domain/tampered.ts:28`: these tell the admin "Zie
  Instellingen › Gegevenscontrole". A click on Instellingen opens the remembered item, or School.

Plan step 45.2 names deep links "from other screens". Fix: give the Gegevenscontrole notice and
the tampered notice an action (`rememberSettingsItem(ADMIN_MENU, 'gegevens'); navigateTo('instellingen')`),
or record in STATE that deep links wait for a later step.

### m5. Test gaps for the new rights and screens

- `crates/maatwerk-core/src/rights/tests.rs:625-657`: no positive case for a `wi` bestuur writing
  `wisa`..`wisd` files, which is the reason for the mapping. Only a `nat` bestuur being refused on
  `wisb_5` is tested. There is no mock or e2e case for it either.
- No test for an admin delete (allowed) or a bestuur delete of its own vak (allowed) on RTTI
  files.
- `ui/e2e/views.ts:127-148`: no visual view for the sectie menu (the bestuur's RTTI pane without a
  vak select, the Sectie item) or for the narrow picker (< 900 px).
- No Vitest for the leave guard (see M1, M2).

### m6. Stale visual baselines stay tracked

`ui/e2e/visual-baselines/*/admin-school.png`, `admin-gegevens.png`, `admin-instellingen.png` and
`modal-rtti-uitleg.png` (3 platforms, 12 files) belong to views that no longer exist.
`admin-gebruikers.png` is now out of date, because the Sectiebestuur block is gone. STATE says the
baselines follow after the user's look. Delete the 12 files in the same commit as the new ones,
and re-take `admin-gebruikers`.

## Nit

### n1. Dead CSS for the old Instellingen layout

`ui/src/styles/beheer.css:206-217` (`.instellingen`, `.instellingen-col`), `:222-226, 233-235`
(`.inst-card__title`, no longer emitted: every card title was dropped) and `:309-313` (its
`@media (max-width: 1000px)`). Nothing uses them any more.

### n2. Stale "Beheer ›" texts and comments, and an orphan comment

- User-facing: `crates/maatwerk-core/src/rights.rs:277` and `ui/src/bridge/mock/mock-api.ts:1224`
  say "(Beheer › Instellingen)". They should say "Instellingen › Cijfergemiddelden".
- Comments: `ui/src/screens/instellingen/gemiddelden.ts:3`,
  `ui/src/screens/instellingen/rapporten.ts:3`, `src-tauri/src/auth.rs:317` (and so
  `bindings.ts:189`), `crates/maatwerk-core/src/numbers/format.rs:4`,
  `crates/maatwerk-core/src/ai/school.rs:4`, `ui/src/style.css:2043` ("Beheer > Gegevenscontrole").
- `ui/index.html:529`: `<!-- School (admin only) -->` with nothing after it.
- `docs/reference/naming-map.md:34` still lists `#btn-toetsen-rtti-uitleg`, which was removed.

### n3. Duplication and needless exports in `secties.ts`

`ui/src/screens/instellingen/secties.ts:15-25` exports `SUBJECTS`, `SUBJECT_LABEL`, `ROLE_NAME`,
`SectieRole` and `fullName`, and nothing imports them. Other copies:

- `fullName` again in `ui/src/screens/gebruikers.ts:22`, next to `domain/ids` `fullName`, which
  `school.ts` already uses;
- the vak list again as `VAKKEN` in `rtti-uitleg.ts:211`, next to `mock-api.ts:91` and
  `gebruiker-edit.ts:25`.

Use `domain/ids` `fullName` and one shared vak list (for example in `domain/rapport.ts` next to
`SUBJECT_DISPLAY`).

### n4. Header comment lines over 100 columns

`ui/src/screens/instellingen/school.ts:3`, `ui/src/screens/instellingen/gegevens.ts:3`,
`ui/e2e/beheer.spec.ts:5`. Prettier does not wrap comments. Wrap them by hand.

### n5. review-layout: observer never disconnected; state outlives the editor

- `ui/src/editor/ai/review-layout.ts:87`: the `ResizeObserver` is never disconnected. Browsers
  collect it with the removed dialog, but `close()` in `review.ts` could disconnect it explicitly.
- `:3-5` say the width and zoom are "kept while the editor stays open". They are module state, so
  they last for the app session, across closing and reopening the editor. Fix the comment, or
  reset them when the editor closes.
- The separator has no `aria-valuemax`.

### n6. The narrow picker has no accessible name

`ui/src/components/settings-menu.ts:102`: the `nav` gets `aria-label` (`:71`), but the CustomSelect
that replaces it below 900 px does not. A screen reader announces only the value ("Programma ›
AI-assistent"). Give the trigger the same label.

### n7. A pane that failed to build stays failed until the next visit

`ui/src/components/settings-menu.ts:107-121`: the rejected promise stays in `built`, so selecting
the item again shows the old "Laden mislukt" (for example after a sync hiccup in Gegevenscontrole).
Delete the entry in the `catch` so that the next select retries.

### n8. The drag assertion in the hotfix e2e has 4 px of slack

`ui/e2e/ai-panel.spec.ts` (new test) drags to 600 px. With the 1280 px viewport and `.ai-review`
`inset: 24px`, the maximum is 1232 − `KEEP_FREE_PX` (628) = 604. Any change to the inset, the file
list or the hunks' minimum breaks the test. Assert against `clampPreviewWidth` with the measured
body width, or drag by 100 px.

## Resolution (implementer, 2026-12-02)

- **M1 fixed:** Opslaan keeps every pane (only `baseRev` moves on); after a failed save only the
  four `instellingen.json` panes are rebuilt from the file. A click on the active tab goes
  through the leave guard too (`nav.confirmLeave`). e2e: re-click asks, text kept.
- **M2 fixed:** logout asks through `confirmLeave`; `logOut` clears the guard. e2e: logout asks,
  the next login is not asked.
- **m1 fixed** (line continuation). **m2 fixed:** the save works on the vak's state it started
  with; the vak select and the jaarlaag tabs are locked while it saves. **m3 fixed:**
  `normalTabData` (missing blocks filled, grenswaarden whole numbers 0-100) + 3 Vitest cases.
  **m4 fixed:** the Gegevenscontrole notice remembers that item for the admin's next visit (menu
  keys moved to `settings-menu.ts`). **m5:** Rust cases added (wi bestuur on `wisa..wisd`,
  allowed deletes); a visual view for the sectie menu and the narrow picker and a unit for the
  leave guard are not added (e2e covers the guard). **m6:** the 12 baselines of removed views
  deleted; the changed views' CI baselines are replaced from CI after the user's OK.
- **Nits:** n1, n2 (user-facing texts; "Beheer › Gebruikers" stays: that tab exists), n3, n4 (own
  lines), n5, n6 (picker in a named group, the button keeps the value as its name), n7, n8 fixed.

# Review: step 50, Filters in a sidebar, vak scoping, sharing across vakken

Reviewer: fresh-context subagent, 2026-12-07. Scope: `git diff step-49..HEAD` on
`step/50-filter-sidebar` (50.0, 50.0b, the sidebar 50.3/50b in `8ed325a`, the sharing 50c in
`ad3a7e4`, the docs in `cf21240`), without the PNG baselines and
`docs/phase-2/design/mocks/*.dc.html`. I checked the code against PLAN-2 step 50 (decisions 128,
136-145), the spec `docs/phase-2/design/step-50-filters.md`, the inventory, the user's answers
under "## Step 50" in `docs/STATE.md` (they win over the spec), quirks T35/T36 and `CLAUDE.md`.
I did not rely on the commit messages. I ran the three new Vitest files (21 tests, green) and
`tools/check-spdx.sh` (clean); no cargo run. The tree is unchanged apart from this file.

## Summary

Most of the step is solid.

- **Vak scoping (50.0).** `Role::Docent(Option<vak>)` and `Session::vak()` are clean, and
  `role_allowed` checks that the docent teaches the login vak. `rights::check_opdracht_folder`
  runs in every place that writes or deletes inside `opdrachten/<id>/`: `check_json_write` (write
  and delete), `write_text_file`, both image commands, `copy_opdracht_folder` (the target) and
  `delete_opdracht_folder`. The new `opdracht.json` must still fit the session's vak. A folder
  without `opdracht.json` is free, so "Kopiëren naar mijn vak" works. The mock mirrors the core.
  The UI's `owns()` and the read-only card and preview match the core. The Gegevenscontrole
  warning and `opdrachtFitsVak` (no vakken means no vak) follow decision 137. Genereren's `vakOk`
  cannot be switched off.
- **Wiskunde variants (50.0b).** `copy_vakken` / `sectieCopyVakken` are the same rule on both
  sides: at least one `wis*` code, never the bare `wi`. They are checked before the PIN.
- **Sharing (50c).** `authorize` runs the "Kopieer naar…" checks once for all three flows: gast
  only, another sectie, a known vak, the variants, an active teacher of the vak, then the PIN
  with the login throttle. `add_vak` re-reads and writes with `Expect::Hash`. The writes go
  through `Storage::write_json`, so the rubric checks, `locks::guard_obs` (a vak in use cannot
  be removed) and the minimum app version all apply. `as_teacher` is scoped by a drop guard. Ids
  go through `RelPath::join`, which rejects `..`, absolute paths and `\`. Nothing secret is
  logged. The Tauri handlers stay thin, `lib.rs` lists the two new commands under the gast's
  `OWN_CHECK`, and `maatwerk-core` gets no `tauri`.
- **Sidebar.** The model (`filter-model.ts`) is pure and tested. The DOM uses native
  `fieldset`/`legend`, checkboxes and radios, and every label goes through `textContent`. The
  focus key and scroll position survive a redraw. The slot controls go home before every
  redraw, so they never leave the document. There is one `ResizeObserver`, one `matchMedia`
  listener and one `onNavigate` for the whole session, so nothing piles up across logins. The
  toetstype resets at logout (T36). The old popover markup and CSS are gone; `.filter-btn` and
  `.filter-popover` stay only for `po-groepen` and the rubric editor. "Compacte weergave" is one
  class on `<html>` that drives the spacing tokens, saved in `preferences.compact` and reset at
  logout.
- **No grade numbers** are touched.

Counts: 1 blocker, 1 major, 7 minor, 7 nit.

## Blocker

### B1. "Wis filters" breaks a wiskunde teacher's jaarlaag filter, and the next login saves the damage

`ui/src/shell/filter-bar.ts:344-352` (`clearFilters`), `:278-284` (`setAdminSubject`),
`:600-601` (`initFilterBar`).

- **Evidence:**
  - `clearFilters()` calls `setAdminSubject(null)` for every user. That sets
    `jaarlaagOpts = jaarlaagOptions(null)`, which is `KLAS_OPTIONS`.
  - For a wi teacher, `initFilterBar` had set `jaarlaagOptions('wi')`, which is
    `WI_JAARLAAG_OPTIONS`.
  - So after "Wis filters":
    - the Jaarlaag group shows Klas 1-6 instead of Onderbouw / Wiskunde A-D;
    - the Klas group disappears (`groupIdsFor` keys `wi` on `jaarlaagOpts`);
    - `matchesJaarlaagFilter` stops using the wiskunde rules (decision 138);
    - `persist()` saves `jaarlagen: ['1'..'6']`.
  - On the Observaties tab (`filterObservaties` keys on `subject === 'wi'`, not on the options),
    `matchesWiskunde` gets a set without OB/WisA-D, so every observatie with jaarlagen disappears
    straight away.
  - At the next login `savedSet(saved.jaarlagen)` restores `{1..6}` against the wiskunde
    options. Nothing is ticked, so the chip "Geen jaarlaag" shows and every item with jaarlagen
    is hidden on Toetsen, Opdrachten and Observaties. Pressing "Wis filters" again does the same
    thing.
  - No test covers `clearFilters` for a non-admin. `filter-bar.ts` has no unit test, and
    `filter-sidebar.spec.ts` uses a nat teacher.
- **Fix:**
  - In `clearFilters`, reset the admin's Vak only for the admin
    (`if (role.isAdmin) setAdminSubject(null)`). Otherwise set
    `state.jaarlagen = new Set(jaarlaagOpts.map((o) => o.key))`.
  - In `initFilterBar`, drop saved keys that are not among the current options, and fall back
    to all when none is left. That also heals files already saved (see n5).
  - Failing test first: a jsdom test of `filter-bar.ts` (wi teacher, `clearFilters`, then the
    groups), plus a wi case in the e2e.

## Major

### M1. Toetsen stacks break in the two-column layout (1200-1319 px); the e2e moved to 1920 px hides it

`ui/src/styles/filter-sidebar.css:326-331`, `ui/src/screens/toetsen/cards.ts:24,193,217`,
`ui/src/screens/toetsen/stack.ts:42`, `ui/e2e/toetsen.spec.ts:94,317,344`.

- **Evidence:**
  - The new media query switches `.tgrid` to two columns beside the sidebar below 1320 px, which
    includes 1280 × 800, one of the spec's checked sizes.
  - `gridHtml` still builds rows of `COLUMNS = 3`: `data-col = i % 3`, a tray after every three
    originals, and the periode divider for `col > 0`.
  - In a two-column grid, the third cell of a "row" starts a new grid row. The tray
    (`grid-column: 1 / -1`) then comes after it. So:
    - a stack in column 0 gets its tray one row too low;
    - one card stands alone with an empty cell beside it;
    - `cardPlace` gets `col = 2` while `geometry()` reads two columns;
    - the dividers land on the wrong cells.
  - The three stack tests failed at the default viewport and were moved to 1920 × 1080 instead
    of fixed, so they hide this bug. Opdrachten got the same column switch in `preview.ts`
    (`closedCols`). Toetsen did not.
- **Fix:** Either keep Toetsen at three columns, or make `gridHtml` take the column count (from
  the same `(max-width: 1319.98px)` query and `data-filters`, like `preview.ts`) and render again
  when it changes. Run one stack test at 1280 × 800, and keep the 1920 runs only for the
  3-column assertions.

## Minor

### m1. The core does not check that the shared item belongs to the gast's sectie

`crates/maatwerk-core/src/copy_to_sectie/share.rs:171,231` (and `copy_to_sectie.rs:158`, which
already did this before).

- **Evidence:**
  - `copy_rubric_to_sectie` and `share_observatie_with_sectie` accept any `from_id` / `obs_id`.
  - Decision 140 speaks of "the sectie's observatie", but only the UI keeps the gast to its own
    list.
  - So a gast of bio with a wiskunde teacher's PIN can add `wisa` to a nat observatie. Nobody of
    nat consented, and the lock rule then makes that hard to undo.
- **Fix:** In both functions, refuse unless the source's `subject` / `subjects` fit the gast's
  own vak (`rights::vakken_fit`). Add a Rust test.

### m2. The rubric copy is not atomic, and a "shared" copy can keep dangling links

`share.rs:187-198`, `:96-109`.

- **Evidence:**
  - The observaties get the new vak first. If the rubric write then fails, they stay shared with
    no rubric to show for it. Causes:
    - `check_rubric` refuses the copy;
    - the folder is read-only (min version);
    - the id is taken: `new_rubric_id` always ends in `00`, so two copies in the same
      millisecond collide (`Expect::Missing`).
  - With `share`, a linked observatie that no longer exists is counted as neither shared nor
    dropped, and its id stays in the copy.
- **Fix:**
  - Validate the copy (`check_rubric_valid`) before the first observatie write.
  - Remove the links to missing observaties from the copy, and count them as dropped.
  - Add a counter or random suffix to the id, as `makeId` does.
  - Write down that a failure after a share leaves the vak added (harmless and additive).

### m3. The focus falls to `<body>` in several filter paths

`ui/src/components/filter-sidebar.ts:229`, `ui/src/shell/filter-bar.ts:357-363,454,504`.

- **Evidence:**
  - "Wis filters" in the chip row removes itself: `changed()` without a focus index, then
    `replaceChildren`.
  - On Opdrachten, `renderScreen` then calls `setObservatieFilterOptions`, which may
    `refresh()` again without `focusChip`. This rebuilds the chip that `removeChip` had just
    focused, so spec 4's "never to the top of the page" fails whenever the observatie options
    change.
  - When the preview closes (or the window widens) while the drawer is open, `applyMode` calls
    `closeDrawer()`. That focuses `#btn-filters`, which is `display: none` in sidebar mode.
- **Fix:**
  - `renderChipRow`: keep the focused chip by index or label when no `focusIndex` is passed, and
    after "Wis filters" focus the screen title (as after the last chip).
  - `closeDrawer`: only refocus the button when it is visible; otherwise focus the same control
    in the sidebar.

### m4. Spec details neither built nor listed in spec section 7

- **Evidence:** These are in the spec but not in the code, and section 7 does not list them as
  choices:
  - Spec 2.4: the count "10 opdrachten van 24" / "16 leerlingen van 24". The code keeps
    "N opdrachten" (`opdrachten.ts:279`), and Leerlingen has no count.
  - Spec 2.4: the empty state "Geen toetsen bij deze filters." with a "Wis filters" link. The
    code keeps "Geen … gevonden voor de huidige filters." without a link (`opdrachten.ts:283`,
    `observaties.ts:141`).
  - Spec 2.5: the sidebar sliding out (250 ms) when the preview opens. `data-filters` switches
    at once.
  - Spec 3: the narrow Leerlingen search "240 px, after Filters (n)". It returns to its toolbar
    home.
- **Fix:** Build them, or add them to section 7 so the user can confirm.

### m5. The rubric copy does not refresh the gast's observatie cache

`ui/src/modals/kopieer-naar.ts:254-266`.

- **Evidence:**
  - PLAN-2 50c.7 says "the observatie cache drops every vak's list after a share".
  - `openObsDelen` does this (`onDone` -> `reloadObservaties`).
  - `openRubricKopieerNaar` shares observaties too, but reloads nothing. The gast's Observaties
    tab shows the old vakken, and "Ook gebruiken in mijn vak…" still offers the sectie that was
    just added.
- **Fix:** Call `Store.reloadObservaties(Store.getActiveSubject())` when
  `sharedObservaties > 0`.

### m6. File size

`ui/src/shell/filter-bar.ts` is 624 lines, which is over the ~500 rule.

- **Evidence:** It holds the state, the group building, the chip actions, the drawer, the focus
  trap, the slot moves and the head observer. `crates/maatwerk-core/src/rights.rs` grew to 750
  lines.
- **Fix:** Move the drawer and shell part (`buildShell`, `openDrawer`/`closeDrawer`,
  `onDrawerKey`, `applyMode`, `watchHead`, the slots) to `shell/filter-drawer.ts`. Consider
  putting the opdracht rules in `rights/opdracht.rs`.

### m7. Test gaps

- **Evidence:**
  - `the_share_is_a_compare_and_swap_write` (`share/tests.rs:329`) proves that
    `Storage::write_json` honours a stale hash. It does not prove that `add_vak` passes the hash
    it read.
  - No test for:
    - an `obs_id` / `from_id` with `..` or `/`;
    - a linked observatie that is missing;
    - a rubric copy to wiskunde in the e2e;
    - `filter-bar.ts` state (init, clear, reset, the login/logout rules of spec 2.4). This is
      what let B1 through.
- **Fix:** Add a core test for traversal ids (expect `InvalidPath`), a missing-observatie test
  and a jsdom test for `filter-bar.ts`. For the CAS, assert the read-then-write in `add_vak`, or
  rename the test to say what it covers.

## Nit

- **n1.** `filter-sidebar.css:38`: `grid-row: 2 / span 40` is a magic number. A screen with more
  than 40 children after the head would push the sidebar's span short. Use a wrapper for the
  results, or `grid-row: 2 / -1` with explicit rows.
- **n2.** `share.rs:174-185`: the core's rubric copy keeps the source's category ids, while
  `duplicateRubric` gives new ones. Not wrong (ids are per rubric), but it is a difference to
  note or align.
- **n3.** `screens/observaties/filter.ts:35`: `matchesWiskunde(o.subjects, …)` ignores the older
  single `subject`. The Opdrachten screen's `obsVakken` reads it.
- **n4.** `filter-bar.ts:357-363`: `setObservatieFilterOptions` compares ids only, so a renamed
  observatie or a new icon keeps its old label until another redraw.
- **n5.** Saved jaarlagen are one set per user across vakken (from before this step). A teacher
  of nat and wi, or the admin after picking Wiskunde (which `persist()` saves), gets keys of the
  other option set back at the next login. The fix proposed in B1 (drop unknown keys at init)
  covers this too.
- **n6.** `user-badge.ts:157`: `void Store.savePreferences({ compact })` can reject unhandled.
  The theme does the same; a `.catch(toast)` would surface a failed save.
- **n7.** The changed e2e tests:
  - The scroll before opening a card menu (`item-cards.spec.ts:71-76`) is justified. The menu
    closes on scroll by design, and Playwright's scroll-then-click raced it.
  - The 1920 px viewports in `toetsen.spec.ts` are not justified (M1).
  - The other updates follow the new markup and keep their assertions.

## Fixes (implementer, 2026-12-07)

- **B1 fixed:** `clearFilters` resets the Vak only for the admin and turns the current jaarlaag
  options back on; at login saved schoolsoort/jaarlaag keys that are not options any more are
  dropped (a list with none left reads as not saved; a saved "Niets" stays). Failing test first:
  `ui/src/shell/filter-bar.test.ts` (3).
- **M1 fixed:** `gridHtml` takes the column count; Toetsen builds rows and trays for 2 columns
  between 1200 and 1319 px (the window decides, as the sidebar mode is set after the render) and
  draws again when the window crosses that width. Tests: `cards.test.ts` (2 columns), e2e
  "Toetsen at 1280 px" in `filter-sidebar.spec.ts`. The three stack tests stay at 1920 px: they
  check the three-column layout.
- Minors and nits: left for the user to triage.


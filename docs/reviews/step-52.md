# Review: step 52, Opdracht versions

Reviewer: fresh-context subagent, 2026-12-08. Scope: `git diff main...HEAD` on
`step/52-opdracht-versions` (16 commits, `cf48e1e`..`4ffcd22`, including the Berichten hotfix
`a43a162`). I checked the code against PLAN-2 step 52, the design spec
`docs/phase-2/design/step-52-versies.md` (sections 1-12, section 11 and 12 overriding),
`docs/reference/data-files-v3.md` ("Opdracht versions") and `CLAUDE.md`. I did not rely on the
commit messages or STATE. I ran `cargo test -p maatwerk-core --lib -- versies copy_to_sectie
validate berichten` (84 green), the Vitest files under `src/domain/versies`, `src/bridge/mock`,
`src/modals`, `src/screens/opdrachten`, `src/components/berichten`, `src/components/preview-panel`
and `src/domain/berichten` (21 files, 116 green), and Playwright `versies`, `gast` and `vak-scope`
in Chromium and WebKit (30 green). I also ran one throw-away Playwright script from my scratchpad
to confirm M1 (output quoted there). The tree is unchanged apart from this file.

## Summary

The model and the guard are sound and match the spec.

- **Model (52a.2).** `versies.rs` is small and pure. `versie` is one ASCII upper-case letter,
  `versieGroep` must be a valid opdracht id, and a group member without a letter is refused.
  `null` counts as absent. `next_letter` gives the letter after the highest, `None` after Z, and
  letters never move. The guard is hooked into `rubrics::guard_write`, so **every**
  `Storage::write_json` of an `opdracht.json` is checked: the edit modal, plain Kopiëren,
  Kopiëren naar mijn vak, Versie toevoegen and the gast copy. The first write with a `versie`
  raises `minAppVersion` to 0.45.0 through `ensure_min_app_version`, after the CAS pre-check.
  Gegevenscontrole reports bad values and duplicate letters.
- **Versie toevoegen.** `add_version` checks `check_opdracht_folder`, so a Gast or another vak is
  refused. It writes the joined source with `Expect::Hash`, so two PCs that start a group from the
  same lone opdracht at the same time cannot both win. It claims the new id with
  `Expect::Missing` and retries on `Conflict`, and removes the new folder if the image copy fails.
  Letters of versions in another vak count (tested).
- **Gast copy (52b.4).** The id list is checked before the PIN (an empty list, a repeated id, a
  mixed list, an unknown id), so a bad list costs no PIN attempt. The PIN is checked once. Two or
  more copies form a new group named after the lowest letter's copy, and the ids are unique within
  the call because each one is claimed on disk before the next. The rollback runs inside
  `storage.as_teacher`, so the gast guard is lifted for the deletes as it is for the writes.
- **UI.** Everything the new code puts into `innerHTML` goes through `esc()`: names, letters,
  group ids, tray ids, the delete dialog and the version-pick rows. Filter marks use a chip with
  text as well as the border, so colour is never the only signal. The switch is a radiogroup with
  one Tab stop and arrow, Home and End keys. Escape in the tray gives the pill the focus back.
  "· Versie B" is used in Afdrukken, the student and answer-key PDFs, the Opdrachten genereren
  pickers and chips, the editor (URL title and AI preview), Berichten (core and mock) and the
  preview render. Plain Kopiëren drops both fields (decision 154). No grade numbers are computed.
  `maatwerk-core` still has no `tauri` dependency, and the new command runs in `blocking`.

The two majors are a stale tray after the preview showed a non-lowest version, and the
contrast of the hotfix's dimmed sub line.

## Major

### M1. After a re-render with the preview on version B, closing the preview leaves the tray without B and with A twice

`ui/src/screens/opdrachten.ts:480` (the face is the version in the preview), `:317-321` (`closed`),
`:330-348` (`swapFace`); `ui/src/screens/opdrachten/card.ts:127-150` (`versionTrayHtml`).

- **Evidence:** `renderOpdrachten` picks the face with
  `list.find((o) => o.id === shown) ?? list[0]` and builds the tray from `list.filter((o) => o !== face)`. When the preview closes,
  `host.closed` calls `swapFace(lowest)`. That function only replaces the face's `innerHTML` and
  `data-opd-card`. The tray keeps what it was rendered with. So any render while the preview shows
  a version other than the lowest leaves the face and tray out of step. Renders happen after
  "+ Versie", a save, a watcher event, and so on. Here is a script I ran against the mock build
  (Chromium). Open a lone card, press "+ Versie" (the preview shows B), press "+ Versie" again
  (rendered while B is shown), press Escape, then open the pill:

  ```
  FACE Versie A TRAY ["Versie A","Versie C"]
  ```

  B is gone from the grid and A shows twice, until the next render. The face also keeps the
  outer `vfit vfit--yes/no` class of the version it was rendered with, because `swapFace` does
  not touch the article's classes. With filters on, the wrong version is then marked when the
  group opens.

- **Fix:** do not reshuffle the DOM on swap. Either re-render the group (face and tray) in
  `swapFace` and `closed`, or always render the tray from the full list and hide the face's own
  card in it. In both cases, set the article's `vfit` classes from `fitOf(info, id)`. Add an e2e
  test of the scenario above: the tray after closing the preview holds every letter except the
  face's, once each.

### M2. The dimmed sub line of a colleague "niet gekoppeld" fails WCAG AA contrast

`ui/src/styles/berichten.css:480-482` (hotfix `a43a162`).

- **Evidence:** the sub line of a dimmed row is 12 px in
  `color-mix(in srgb, var(--muted) 80%, var(--surface))`.
  - Light (`--muted #5d6675`, `--surface #fff`): the mix is `#7d8591`. That gives **3.73:1** on
    the list background and **3.35:1** on the selected row (`--accent-soft`, blauw).
  - Dark (`#a3abb8` on `#1d2128`): the mix is `#888f9b`. That gives 4.96:1 on the surface but
    **4.14:1** on the selected row with blauw, and down to 2.96:1 with other accents.
  - AA for normal text is 4.5:1. The commit says "still readable", but the sub line is not. The
    dimmed name in `--muted` passes in light mode (5.8:1). In dark mode it drops to 4.16:1 on a
    selected row with some accents, for example indigo and marine.
- **Fix:** keep the sub line in plain `--muted`, which is already the normal sub colour. Mark the
  row as dimmed by weight only (name 400 instead of 600) or with a small "niet gekoppeld" text
  that is already in the sub line. If a lighter grey is wanted, use a token checked at ≥ 4.5:1 on
  `--surface` and on `--accent-soft` for every accent, in both themes.

## Minor

### m1. The Gegevenscontrole text for a duplicate letter contains 22 spaces

`crates/maatwerk-core/src/validate.rs:948`.

- **Evidence:** the string literal is wrapped by hand without a `\` line continuation:
  `"Versie {letter} staat {} keer in versiegroep {group}; geef elke versie een                      eigen letter bij Bewerken"`.
  The user sees the run of spaces in Gegevenscontrole. The test
  (`step_52_versie_values_and_duplicate_letters_are_errors`) only checks the prefix
  "Versie A staat 2 keer", so it passes.
- **Fix:** use `een \` plus a newline and indentation (as elsewhere in the crate), add the final
  period, and assert the full message in the test.

### m2. Deleting the last version of a group shows "→ blijven" (empty list) and "Een nieuwe versie wordt Versie A."

`ui/src/domain/versies.ts:143-165` (`deleteVersionText`).

- **Evidence:** a group can shrink to one version, for example by deleting A from A, B. Spec 7
  says that card still keeps its letter and its `versieGroep`, so deleting it opens the version
  dialog. Then `rest = []`, so `left` is `` `${joinNl([])} blijven` `` = `" blijven"` (rendered as
  "→" followed by an empty list). `next = nextLetter([]) = 'A'` gives "Een nieuwe versie wordt Versie A.", although
  no group is left to add to.
- **Fix:** when `rest` is empty, use the plain delete dialog, or drop the "→ … blijven" part and
  the next-letter sentence. Add a Vitest case.

### m3. The preview's region label and the "+ Versie" label miss the letter of a lone lettered opdracht and of a group with one version in scope

`ui/src/components/preview-panel/panel.ts:222`; `ui/src/screens/opdrachten.ts:304-315`.

- **Evidence:** the label takes the letter from the version part
  (`letterOf(versions, o.id)`). `host.versions` returns `list: []` for an opdracht with a `versie`
  but no `versieGroep`, and returns `null` when the list is shorter than 2 and the session may
  not add (a Gast, another vak). The region is then called "Voorbeeld van de opdracht: Vallen",
  while the rendered page, Afdrukken, the editor and Berichten say "Vallen · Versie C" through
  `versionName`. Decision 151 names a version the same "everywhere"; only an opdracht without a
  letter keeps its plain name.
- **Fix:** build the label with `versionName(o)` (domain), not from the switch list.

### m4. Two "Versie toevoegen" calls on one PC can give the same letter

`crates/maatwerk-core/src/versies.rs:214-266`; `crates/maatwerk-core/src/rubrics.rs:243-245`;
`ui/src/screens/opdrachten.ts:268-285`.

- **Evidence:** the UI's `adding` set guards one id only. On a group A, B, C, the ⋮ menu of A and
  "+ Versie" in the preview of B (or the tray tile, `data-id` = face) can start two
  `add_opdracht_version` commands that run in parallel (`blocking` = `spawn_blocking`, no
  per-core lock). Both read the group, both pick D, and both write new ids with
  `Expect::Missing`, which succeeds for both because the ids differ. The guard's duplicate check
  runs in `guard_write`, before and outside the commit lock, so it does not serialise them.
  Gegevenscontrole reports the result and Bewerken can repair it, but the core claims to refuse
  it. Between PCs this race is inherent, and the validate comment says so.
- **Fix:** move the duplicate-letter check into `guard_under_lock` (a re-read of the group under
  the commit lock) so one PC is safe. Alternatively, make the UI guard per group (`adding` keyed
  by `versieGroep ?? id`). Add a core test with two threads.

### m5. Versie toevoegen on a lone opdracht can leave it as "Versie A" without a copy

`crates/maatwerk-core/src/versies.rs:227-266`.

- **Evidence:** the source is rewritten with `versie: A, versieGroep: <id>` before the new id is
  claimed. If the copy then fails (guard refusal, 20 conflicts, `free_id` finds nothing, or
  `opdracht_images::copy` fails and the new folder is removed), the source stays a one-member
  group with a badge "A". The user did not ask for that. No data is lost, but the error toast
  does not match what changed.
- **Fix:** claim and copy the new version first, then write the joined source. If the source write
  then fails (a CAS conflict), delete the new folder. Or restore the source on failure.

### m6. Kopiëren naar mijn vak of versions has no rollback and copies the folder before claiming the id

`ui/src/store/opdrachten.ts:68-87`, `:104-123`.

- **Evidence:** `copyOpdrachtVersions` copies one version after the other. If the second fails
  (for example a lock, OneDrive or a write refused by the guard), the first copy stays. It is a
  one-member group named after itself, and the toast says "Kopiëren mislukt". A retry then makes
  a second group. `copyOne` also runs `copyOpdrachtFolder(original.id, newId)` before
  `opdracht.json` exists. `freshId` only checks the in-memory list, and `upsertOpdracht` writes
  without `Expect::Missing` (no `baseRev`). So an id another PC claimed in the same millisecond
  gets its folder merged and its json overwritten. The core gast path claims first and rolls
  back, as spec 11 describes. The plain-copy half of this was already true before the step. The
  list form makes a partial result more likely.
- **Fix:** do the copy in the core (a teacher variant of `copy_opdracht_to_sectie` without the
  PIN, or a `copy_opdracht_versions` command) so it claims, copies and rolls back as the gast
  path does. At least delete the copies already made when a later one fails.

### m7. The mock's gast copy skips the guard and does not raise minAppVersion

`ui/src/bridge/mock/mock-api.ts:1715-1785`.

- **Evidence:** the core writes each copy with `Storage::write_json`, so `guard_write` raises
  `minAppVersion` to 0.45.0 for a copy with a `versie` and checks duplicate letters. The mock
  writes with `putFile` directly, with no `refuseWrite` or `raisesPoVersion` call. It also copies
  the files before writing the json and has no rollback. An e2e test of "a gast copy raises
  minAppVersion" would pass in the core and fail in the mock, or the other way round.
- **Fix:** write each copy through `putStamped`, after `rubricGuard`, as `addOpdrachtVersion`
  does. Write the json first and remove the written copies on an error.

### m8. Test gaps

- The all-or-nothing rollback of `copy_opdracht_to_sectie` (`copy_to_sectie.rs:182-190`) has no
  test, and its errors are dropped (`let _ =`, and `delete_all` returns `Ok(Some(dir))` for a
  folder it could not empty) without a `tracing::warn!`. A test can make the second copy fail
  (for example, a source group with letter A twice: the second copy is refused by the guard) and
  check that the first copy's folder is gone.
- No core test for `add_version` when the copy fails after a lone source joined (m5), and none
  for two concurrent adds (m4).
- No e2e test for the stale tray (M1), or for the delete dialog of a group's last version (m2).
- The validate test checks only a message prefix (m1).

## Nits

- **n1** `crates/maatwerk-core/src/validate.rs:924-928`: `check_versie_groups` was inserted
  between the doc comment of `check_toetstypes` and its function. The new function's rustdoc now
  starts with "Observatie `toetstypes` (step 21)…", and `check_toetstypes` (`:956`) has none.
- **n2** `ui/src/modals/version-pick.ts:44`: the hint "De kopieën komen in de andere sectie…" is
  also shown in "Kopiëren naar mijn vak", where the copies go to the user's own vak. Also, that
  path adds " (kopie)" to the names while the gast path does not. Pass the hint text in from the
  caller.
- **n3** `ui/src/screens/opdrachten.ts:311`: after Z the preview hides "+ Versie"
  (`add = … && !!addLetter(…)`). Decision 152 says the action is disabled with a tooltip, as the
  ⋮ item and the tray tile are.
- **n4** `crates/maatwerk-core/src/copy_to_sectie.rs:206-238`: `read_sources` does not check that
  the sources belong to the gast's own sectie. Decision 155 limits the view, but the core
  accepts any id, including another vak's version of a mixed group. The single-id version
  before this step did the same, and a gast can read every `opdracht.json` anyway, so the effect
  is small. A `vakken_fit(source, own)` check would make the core match the UI.
- **n5** `crates/maatwerk-core/src/validate.rs:932`: the opdracht path match is case-sensitive
  (`starts_with("opdrachten/")`, `ends_with("/opdracht.json")`), but the guard's
  `opdracht_json_id` ignores ASCII case. A folder like `Opdrachten/` on a case-insensitive disk
  would be guarded but not validated.
- **n6** `crates/maatwerk-core/src/versies.rs`: one `add_version` reads every `opdracht.json` three
  times: in `add_version` and in the guard of each of its two writes. That is fine at school
  sizes. A comment, or passing the list in, would keep it from growing.
- **n7** `ui/src/screens/opdrachten.ts` is 535 lines and `components/preview-panel/panel.ts` is
  498, past or at the ~500 line limit. The version wiring (`host.versions`, `swapFace`,
  `addVersion`, `versionMenuItem`) could move to `screens/opdrachten/versions.ts`.

## Fixes (implementer, 2026-12-08)

- **M1 fixed:** `swapFace` (`ui/src/screens/opdrachten.ts`) rebuilds the group's tray with the
  face and takes the face's classes (filter marks) from the fresh card. Failing test first: e2e
  "closing the preview on a later version restores the face and its tray (review 52 M1)"
  (`versies.spec.ts`; red without the fix, green with it).
- **M2 fixed:** the dimmed sub line stays `--muted` (as every sub line); only the name is
  lighter (`--muted`, normal weight).
- **m1 fixed** (and the test checks the whole text), **m2 fixed** (the last version of a group
  gets the plain delete dialog; Vitest), **m3 fixed** (the host lists a lone lettered opdracht
  as a one-item version list, so the labels name its letter; the switch still needs two).
- **n1, n5 fixed.**
- m4, m5, m6, m7, m8 (the cases not covered above), n2, n3, n4, n6, n7 go to `docs/backlog.md`
  ("From Step 52").

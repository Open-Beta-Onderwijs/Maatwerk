# Review: step 53b, Visual and workflow optimizations

Reviewer: fresh-context subagent, 2026-12-09. Scope: `git diff step-53..HEAD` on
`step/53b-visual-workflow` (34 commits, `fdad0e7`..`6a639da`, 293 files, most of them visual
baselines and design mocks). I checked the code against PLAN-2 step 53b, decisions 158-181,
`docs/phase-2/step-53b-prompt.md`, the 53b section of `docs/STATE.md` and `CLAUDE.md`. I did not
rely on the commit messages or STATE. I read the 53b-b code first (cohorts, jaarlaag overview,
the Instellingen rebuild and its pages, the editor user menu, presence `tidy`, the toast, the
modal grow fix, the two performance changes), then skimmed 53b-a (presence 021, Berichten names
in core and UI, the rapport checkbox in `rapport.typ`, `render-serve`, scrollbar gutter, the
`#scroller` move). Checks I ran: `npx vitest run` on `cohorts`, `settings-menu`, `mock-api`,
`presence` (44 pass), `npm run typecheck` (clean), `cargo test -p maatwerk-core presence` (pass).
The tree is unchanged apart from this file.

## Summary

The step does what its list says, and most of it is careful.

- **Grade numbers (CLAUDE.md).** No new formula. The verzamelkaart uses the crate's
  `statsOfAverages` / `histogramOfAverages` over the distinct students' shown averages
  (`domain/cohorts.ts:175-190`); the jaarlaag class rows use `columnStats` (crate `stats`) and
  `averagesStats` (crate `statsOfAverages`); "Observaties per groep" goes through
  `obsGroupBarsHtml` -> `pctOf`; the boxplot blocks pass points to the existing `boxRowHtml`.
  Counting students and classes is the only local arithmetic.
- **Cohort rules.** Decisions 161, 173, 174 hold: cohort key = jaarlaag x vak x schoolsoort set x
  wiskunde variant (`cohortKey`), at least two classes, built from `Store.getGroupsSync(year)`
  (every class, also under Eigen groepen and filters), the card before the first shown class, an
  unknown bovenbouw variant (`variantOf` -> `'unknown'`) sorts after A-D with no card and is in no
  cohort, onderbouw wiskunde has no variant. Unit tests cover each rule. The schoolsoort in the
  title only when the jaarlaag has several, and "Havo, Vwo" as its own cohort, are documented
  choices in STATE.
- **Instellingen.** Every page with settings returns a handle; `input`/`change` inside the page
  (switches and the gemiddelden segments now emit `change`, file inputs and the RTTI vak/jaarlaag
  pickers are `data-no-dirty`) marks it dirty; Annuleren rebuilds from disk; the page switch, the
  narrow select, a tab click, Berichten navigation and Uitloggen all go through `settle()` /
  `confirmLeave()`; uploads are staged until Opslaan. I found no former auto-save that now does
  nothing silently. The problems are in what Opslaan writes (M1, M3).
- **Presence cleanup.** In a plain folder `tidy` keeps only a readable `<id>.json` whose
  `userId` is that id, never touches a read-only folder, and cannot delete the own live file
  (it is readable and names its user). In an encrypted folder, the default, it misses exactly the
  files decision 180 is about (M2).
- **Other.** The toast keying (decision 181), the `grow` fix (scroller selector, ResizeObserver,
  no shrink while open), the 070 font fix and the 034 width toggle are sound. The editor menu
  (086) works; its logout wait has an edge (m1). New files carry SPDX headers; UI text is Dutch;
  the new colours are tokens apart from two nits.

## Major

### M1. A save on one Instellingen page makes every other open page of the same file conflict, blamed on "iemand anders"

`ui/src/screens/instellingen.ts:116-152`; `ui/src/components/settings-menu.ts:204-231`;
`ui/src/screens/instellingen/school.ts:193-203`; `ui/src/screens/instellingen/secties.ts:120`.

Evidence: each `instellingen.json` page (Cijfergemiddelden, Snapshots, Editor en AI) loads its own
`base` and `baseRev` when it is first shown, and the menu keeps built pages for the whole visit.
`save()` writes `{...base, <own fields>}` with `saveEntity(..., baseRev)`, which refuses when the
rev on disk differs (`store/io.ts:178`). Walk through it: open Cijfergemiddelden (rev 5), open
Editor en AI (rev 5), switch AI off, Opslaan (rev 6). Back on Cijfergemiddelden, change a format,
Opslaan: conflict, toast "De instellingen zijn intussen door iemand anders gewijzigd. Kies
Annuleren om de nieuwste versie te laden." The teacher's only way out is Annuleren, which drops
the edit. School and Secties share `school.json` the same way: Secties saves with no rev, so the
School page shown earlier conflicts on its next Opslaan, again naming a colleague (here the
admin's own name). Before 53b a visit had one form per file, so this could not happen. No data is
lost on disk (the CAS holds), but the teacher's input is, and the message is wrong.

Fix: build every save over the newest file. Either (a) in `save()`, read `loadInstellingen()`
again, `collect()` over that and save with its rev, keeping the conflict only for a real
concurrent change to the same fields, or (b) share one `{base, rev}` per file between the pages
and update it after every save. Same for `school.json` (School, Secties). Add an e2e or unit test:
save page A, then page B, both built before the first save.

### M2. Decision 180 does nothing for the conflict copies of an encrypted folder, and Gegevenscontrole hides them without deleting them

`crates/maatwerk-core/src/presence.rs:194-249`; `crates/maatwerk-core/src/storage/mod.rs:533-556`,
`736-741`; `crates/maatwerk-core/src/storage/codec.rs:158-204`; `validate.rs:93-124`.

Evidence: a new data folder is encrypted (step 41b). There, OneDrive's copy of a presence file is
`aanwezigheid/<encrypted name> (2).mwk`, which `codec.entry` returns as `Entry::Conflict`, and a
plain leftover is `Entry::Foreign`. `Storage::list_dir` skips both, so `tidy` at start never sees
them. `validate` reports them by their **physical** path. `tidy_report` then calls
`storage.delete(RelPath::parse(&issue.path))`, and `delete` maps the path through
`codec.physical`, which encrypts the already encrypted name into a different `.mwk` name. That
file does not exist, `remove_file` returns NotFound, which `delete` treats as success, and the
issue is dropped from the report. The copy stays on disk and is no longer reported anywhere. All
three tests use a plain folder (`storage()` in `presence.rs`), so nothing catches this. Logical
issues (corrupt, tampered, wrong `userId`) are deleted correctly in both kinds of folder.

Fix: in `tidy`, walk the physical names of `aanwezigheid/` (as `validate` does with `walk_all` and
`codec.entry`) and remove `Conflict` and `Foreign` entries by physical path. In `tidy_report`,
delete a `Stray` issue's physical path directly (through the path guard, not `Storage::delete`'s
logical mapping), or drop the issue only once the delete really removed a file. Add the three
tests for an encrypted folder (`storage/encrypted_tests.rs` has the setup).

### M3. Secties Opslaan rewrites every vak's roles from the page's snapshot, without a rev check

`ui/src/screens/instellingen/secties.ts:117-144`.

Evidence: `save()` calls `Store.updateSchool(fn)` with no `baseRev`, and `fn` sets voorzitter,
secretaris and gast for **all four** vakken from the selects as they were loaded. A change made
in between to any vak (the admin logged in on a second PC, or a restore, or another migration
writing `school.json`) is silently reverted, including vakken the admin never touched on this
page. Before 53b each change wrote only its own vak and role (`git show step-53:...secties.ts`,
lines 137-170), so the window for a lost update was one field. This is the checklist's "anything
that can overwrite a colleague's change".

Fix: remember the loaded value of every select and switch, and in `fn` write only the fields that
differ from what was loaded (a three-way merge), or pass the loaded `school._meta.rev` and show
the conflict as the School page does. A unit test with a concurrent change to another vak.

## Minor

### m1. Uitloggen over the editor: a late close still logs out, a slow answer does not

`ui/src/modals/editor.ts:133-149`; `ui/src/editor/save.ts:144-156`.

`closeEditorForLogout` waits up to 30 s for the overlay to hide. If the editor's save fails and
the teacher answers "stay" to "Toch sluiten?", the promise stays pending; closing the editor
normally within the next 30 s then logs the teacher out unexpectedly. The other way round, if the
teacher takes more than 30 s over that question and then picks "Toch sluiten", the editor closes
and the logout they asked for does not happen, with no message. Fix: have the editor answer the
close request (closed / stayed) with a notice, and resolve on that instead of watching the class
with a timer.

### m2. The invalid-score toast key has no exam id

`ui/src/screens/scores/group-grid.ts:259`.

`invalid-score:${student.id}:${q.id}`; question ids are `q1`, `q2`, ... in every exam
(`domain/question-structure.ts:122`). The persistent toast outlives the modal, so a valid score
for the same student and `q1` in another exam closes the first exam's toast while its cell is
still invalid. Fix: add `exam.id` to the key.

### m3. The jaarlaag overview stays stale when its cohort changes shape

`ui/src/modals/group-overview/index.ts:157`, `280-289`.

A class of the cohort deleted, moved to another schoolsoort or variant (the key changes), or the
cohort down to one class: the notice says "Het venster wordt opnieuw geladen", `reopen` finds no
cohort for the old key and returns, and the old window stays with the old numbers. A class newly
added to the cohort is not in `classIds`, so no refresh happens at all. Fix: when `now` is
undefined, close the modal (with "Deze jaarlaag is gewijzigd …"); refresh on a `group` event of
any class whose `cohortKey` equals the cohort's.

### m4. School Opslaan writes the images before the `school.json` check

`ui/src/screens/instellingen/school.ts:178-203`.

The staged logo and watermerk are written first, then `updateSchool(..., rev)`. On a conflict the
save is reported as failed, but `afbeeldingen/school-logo.<ext>` (a fixed name) is already
replaced, so the logo changes for everyone while `school.json` and the page say it did not; the
teacher's Annuleren then shows the new logo as "saved". Fix: check the rev first (read
`school.json` and compare) or write the image under a new name and point `school.json` at it only
in the same update.

### m5. "Wijzigingen opslaan?" lets Tab leave the dialog

`ui/src/components/dialog.ts:676-713`.

The keydown listener on the dialog calls `e.stopPropagation()` for every key, so the backdrop's
Tab trap (`dialog.ts:287`, the dialog is inside the backdrop) never runs. `confirmDialog` moves
Tab itself (`dialog.ts:659-665`); `saveChangesDialog` does not, so Tab walks into the Instellingen
page behind an `alertdialog`. Fix: copy `confirmDialog`'s Tab handling, or only stop Escape.

### m6. Any synced score file makes its author "aanwezig"

`ui/src/presence.ts:196-221`.

`receiveScore` sets `seenAt` and `editSeenAt` to now for the author of every score file that
arrives, and creates an entry for an author with no presence file. When this PC comes back online
(sleep, no network) OneDrive delivers hours of colleagues' scores at once, and all of them show a
green dot for 2,5 minutes, also colleagues who are not running Maatwerk. Fix: only update
colleagues who already have a presence entry seen within `OFFLINE_AFTER_MS`, or ignore a change
whose `_meta.updatedAt` is older than that.

### m7. "Observaties per groep": the segment buttons lose keyboard focus

`ui/src/modals/group-overview/index.ts:232-241`.

A click (or Enter/Space) on "Alle toetsen" or an exam number replaces the whole card with
`outerHTML`, so focus falls back to the body. Fix: re-render only `[data-obs-classes-body]` and the
`aria-pressed` states, or focus the newly pressed button after the render.

## Nit

- **n1.** `ui/src/shell/notices.ts:66`: "Zie Instellingen › Gegevenscontrole"; the page is now
  Onderhoud (card Gegevenscontrole). Say "Instellingen › Onderhoud".
- **n2.** `crates/maatwerk-core/src/presence.rs:233-245` vs `ui/src/bridge/mock/mock-api.ts:1588`:
  the core drops a nested `aanwezigheid/x/y` issue from the report (without deleting it), the mock
  keeps it. Make them the same (and decide whether nested items should be dropped at all).
- **n3.** `ui/src/styles/instellingen.css:39`: the dirty dot hard-codes `#d9720b`; use
  `var(--presence-idle)` (or a `--warning` token). The dot has no text for a screen reader either:
  add a visually hidden "niet opgeslagen" or `aria-description` to the menu item.
- **n4.** `ui/src/components/settings-menu.ts:243-259`, `271-278`: while Opslaan runs, the menu and
  the tabs stay usable; leaving asks again and a second Opslaan starts a concurrent save of the
  same page. Disable the nav (or await the running save in `settle`).
- **n5.** `ui/src/modals/group-overview/jaarlaag.ts:48`: `scope="rowgroup"` on a header cell in a
  plain row; without a `<tbody>` per class it groups nothing. Use one `<tbody>` per class or
  `scope="row"`/`colgroup` as appropriate.
- **n6.** Quitting the app with unsaved Instellingen changes drops them without asking (the same
  as before 53b; decision 171 names page, tab and logout only). Worth a line in STATE or a
  `beforeunload` / close-request guard.
- **n7.** The tabs now scroll in `#scroller`: check in WebView2 and WebKitGTK that Page Down,
  Space and the arrow keys still scroll a tab when nothing in it has focus (the document itself
  no longer scrolls).
- **n8.** `ui/src/components/dialog.ts:405-452` with `styles/berichten-placement.css:22-24`: once
  `grow` has set an inline width on Scores invoeren, the `ber-side-open` width rule no longer
  applies (inline wins); opening Berichten first narrows the grid, then `grow` widens again, and
  after closing the panel the modal keeps the wider width. Harmless, but the 034 measurements
  were taken without an inline width.

## Tests

- Missing: two pages of one file saved one after the other (M1); Secties with a concurrent change
  to another vak (M3); presence `tidy` / `tidy_report` in an encrypted folder (M2); the jaarlaag
  overview after a class of its cohort is deleted (m3); the toast key across two exams (m2).
- Present and adequate: cohort rules (7 cases), settings-menu save bar (dirty, failed save,
  Annuleren, `data-no-dirty`, leaving), presence timing and `changedCell`, mock tidy, e2e G14b
  and G14c (written first, per STATE), the Instellingen e2e updates.

## Triage (implementer, 2026-12-09)

- **M1 fixed:** an `instellingen.json` page reads the newest file at Opslaan and writes only its
  own fields (`InstellingenPart.keys`); a conflict only when those fields changed on disk since the
  page was built. School writes only the fields changed on the page, over the newest
  `school.json`, with the same check. e2e in `beheer.spec.ts` (two pages one after the other,
  School after Secties).
- **M2 fixed** (`4b3de66`): `tidy` walks the physical names and removes `Conflict` and `Foreign`
  entries; `tidy_report` removes the path as on disk (else the logical file) and keeps an issue
  that could not be removed. Test on an encrypted folder.
- **M3 fixed:** Secties writes only the roles changed on the page (three-way against what it
  showed), conflict when such a role changed on disk too. e2e: another PC's change to another vak
  stays; the same role changed on both sides is refused.
- **m2, m4, m5, m7 fixed** (exam id in the toast key; School checks before writing the images;
  Tab stays in "Wijzigingen opslaan?"; the segment keeps the focus). **m1, m3, m6:** backlog.
- **n1, n2, n3, n5 fixed** (Onderhoud in the notice, migration and tampered texts and the deep
  link; nested items reported in core and mock alike; dot colour token and `aria-description`;
  `scope="row"`). **n4, n6, n7, n8:** backlog.

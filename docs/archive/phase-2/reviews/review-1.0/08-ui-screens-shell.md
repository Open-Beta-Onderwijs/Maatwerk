# Review 1.0, chunk 08: UI screens, overview parts, shell

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `93773c3`.

Scope: `ui/src/screens/` (80 files), `ui/src/overview/` (13 files), `ui/src/shell/` (21 files).

Read: `CLAUDE.md`; the summary and resolution of `docs/reviews/security-1.0.md` and the finding
titles of `docs/reviews/review-1.0/06-tauri-bridge-store.md` (not repeated here);
`docs/reference/rights.md` (observaties, decision 219) and `edit-locks.md` (rubric delete); the
quirk titles of `docs/reference/quirks.md`. Code read in full: `screens/toetsen.ts`,
`toetsen/card-model.ts`, `toetsen/cards.ts` (grid part), `exam-menu.ts`, `scores/session.ts`,
`scores/modal.ts`, `scores/group-grid.ts`, `scores/cells.ts`, `scores/build.ts`,
`scores/cell-menu.ts`, `login/login.ts`, `login/pin-panel.ts`, `pin.ts`, `gebruikers.ts`,
`observaties.ts`, `observaties/card.ts`, `opdrachten.ts`, `opdrachten/preview.ts`, `rubrics.ts`,
`leerlingen.ts` (list part), `groepen.ts` (cards and stats), `cards/card-html.ts`,
`cards/mini-hist.ts`, `cards/student-grades.ts`, `cards/swap-clock.ts`, `berichten-nav.ts`,
`instellingen.ts`, `instellingen/rtti-uitleg.ts` (load/save), `instellingen/school.ts` (save),
`instellingen/secties.ts`, `instellingen/gemiddelden.ts` (examples); `overview/common.ts`,
`sections.ts`, `histogram.ts`, `rtti-card.ts`, `rtti-line.ts` (model), `tooltip.ts`,
`fit-name.ts`; `shell/nav.ts`, `modals.ts`, `notices.ts`, `user-badge.ts`, `toast.ts`,
`berichten-button.ts`, `screen-refresh.ts`, `filter-bar.ts` (state, mode, login/logout). Traced
into `bridge/errors.ts`, `src-tauri/src/error.rs`, `maatwerk-core` `error.rs` and
`rights.rs` (`public_user`, `with_stored_pin_fields`), `store/users.ts`, `store/groups.ts`,
`store/catalog.ts` and `services/quit-guard.ts`. Greps over the whole scope for `innerHTML`
sinks (all 54 checked for escaping), arithmetic (`toFixed`, `Math.round`, reductions), direct
Tauri use, TODO/FIXME, SPDX headers and exports without users. No code was changed; no build or
test was run.

## Summary

The screens follow the layering: no screen imports `@tauri-apps` or calls `invoke`, every grade
number on the cards, overviews and score grid comes from the core (`vakNumbers`) or the WASM
statistics and is only formatted (the remaining arithmetic is pixel and percentage layout), and
every `innerHTML` sink in scope escapes data with `esc()`. The 55a.3 UI changes are complete
where I traced them: the Gebruikers and login screens read `hasPin`, the toggle-user write of a
record without PIN fields is safe because the core restores them (`with_stored_pin_fields`), the
first-PIN text asks for 5 to 8 digits, the user menu asks `ai.schoolAllows()`, Verwijderen on a
shared observatie is greyed out with the core's rule (`obsSharedDeleteBlock` matches
`rights::vakken_fit`), and Instellingen renders nothing for a plain docent.

One blocker: the login screen's PIN panel adds its `submit` listener to the same form every time
a user is chosen, so after "Andere gebruiker" a single submit runs once per user picked before,
each with its own user id but the fields now on screen. Two first-time teachers in a row is
enough to give the first one a PIN they never chose. One major: closing the window drops unsaved
Instellingen and modal form input without asking, while a tab switch and a logout ask. The
minors are mostly about how failures reach the teacher (raw English backend messages, toasts
that outlive a logout, an N-term that stays changed after a refused save) and about filter rules
that live untested in three screens.

## Findings

### Blockers

**B1. The PIN panel's form listeners pile up: a submit runs for every user picked before.**
`ui/src/screens/login/pin-panel.ts:172-187` adds `submit` and `keydown` listeners to `form`;
`form` is the one `.login-pin-form` of the login screen (`login/login.ts:187`), passed to
`mountPinPanel` on every pick (`login.ts:272`). "Andere gebruiker" only empties it
(`login.ts:346`, `form.replaceChildren()`), which does not remove listeners on the form itself.
Pick teacher A, go back, pick teacher B, press Enter: A's handler runs first. Its `ok` and `box`
are A's detached elements (`ok.disabled` is false, so it goes on), but `input()` and `val()` query
the live form (`pin-panel.ts:82-83`), which now holds B's fields with the same ids. Consequences:

- A and B both without a PIN (the first days of a school year, or after the admin's resets): A's
  `firstPin()` reads B's `pin-new`/`pin-repeat` and calls `api.setFirstPin` with A's id, A's
  role and B's PIN (`:110-131`). A's account now has a PIN A never chose (an admin A also gets
  recovery codes shown), and both handlers call `onLoggedIn`, so two `logIn` calls race
  (`login.ts:354-377`): the UI can end up showing B while the backend session is A's or the other
  way round, and scores typed next are checked against the wrong session.
- A with a PIN, B with a PIN: every login of B also sends B's PIN to `verifyPin(A.id, ...)`, a
  failed attempt that counts towards A's throttle, and A's handler then clears B's field
  (`:148`).
- The same user picked twice (a misclick, then back): two `verifyPin` calls per Enter, two failed
  attempts per wrong PIN, and two concurrent `logIn` runs on success (`initFilterBar`,
  `Presence.start` and `showChangesAfterLogin` twice).

Why it matters: it changes a colleague's credentials on a normal path and can bind the session
to the wrong teacher. `e2e/login.spec.ts:66-87` covers pick and back, but never a second pick
followed by a submit. Fix: mount the panel on a fresh `<form>` per pick (replace the element in
`back()`), or have `mountPinPanel` return a `dispose()` that removes its listeners (an
`AbortController` signal on every `addEventListener`) and call it in `back()` and before the next
mount. Test: e2e pick A (no PIN), back, pick B (no PIN), set B's PIN; expect A still without a
PIN and the session to be B's.

### Majors

**M1. Closing the window drops unsaved Instellingen and form input without asking.**
`ui/src/shell/nav.ts:132-151`: the leave guard (Instellingen's save bar, step 53b) is asked on a
tab click (`:154-161`), on the message menu (`berichten-nav.ts:51`) and on logout
(`user-badge.ts:183`). `shell/modals.ts:90-96`: `guardModalClose` asks on ✕, Escape and a backdrop
click. The window's close path asks neither: `services/quit-guard.ts:79-83` runs only the
`beforeQuit` tasks (queued score saves, Projectgroep beoordelen) and nothing registers the leave
guard or a dirty modal there (`grep beforeQuit`: `scores/session.ts:111`,
`modals/po-beoordelen.ts:470` only). Scenario: the admin rewrites the RTTI-uitleg texts of three
jaarlagen (`instellingen/rtti-uitleg.ts`, `ctx.markDirty()`) or a teacher edits a toets in the
toets modal, then closes the window: everything typed is gone, without the question the same
input gets on a tab click. The reference had no close guard either (no `beforeunload` in
`_reference/`), so this is parity, but at 1.0 the app already promises "asks before unsaved
input is dropped". Fix: in `installQuitGuard`'s callback, before `runBeforeQuit`, ask
`confirmLeave()` and, when a modal with a dirty guard is open, its `requestClose()`
(`modals.ts:80`, now unused, see n1); cancel the close when either says no.

### Minors

**m1. Raw backend messages, often English, reach the teacher.** `CommandError.message` is
"English, for logs and developers; the UI shows its own Dutch text per `code`"
(`src-tauri/src/error.rs:61`), Dutch only for `forbidden`, `edit_locked`, `unsupported_folder`
and the PIN flows. `BackendError` carries it as `Error.message` (`bridge/errors.ts:19`), and
screens show it as is, e.g. `scores/session.ts:133` ("Score niet opgeslagen (Jan): I/O error on
2025-2026/scores/nat/123.json: Access is denied. (os error 5). Controleer ..."),
`gebruikers.ts:139,157`, `instellingen.ts:140,163`, `instellingen/secties.ts:175`,
`instellingen/gegevens.ts:215,224,261`, `instellingen/rtti-uitleg.ts:536`,
`opdrachten.ts:148,216`, `berichten-nav.ts:67,183`, `login/login.ts:255`,
`scores/csv-save.ts:58,69`, `shell/user-badge.ts:56,197`, `shell/berichten-button.ts:60`. The
`io`, `locked`, `not_found`, `corrupt_json`, `invalid_argument` and `internal` messages are
English and name data paths (the score path names the leerlingnummer). Fix: one
`userMessage(error)` next to `refusalReason` that maps each code to Dutch text (keeping the
message for the codes documented as Dutch) and logs the rest; use it at these sites.

**m2. Persistent error toasts survive a logout.** `shell/user-badge.ts:124-145` (`logOut`)
resets the badge, filters, look and previews, but not `#toast-container`. A
`persistentError` stays until dismissed (`shell/toast.ts:40-53`), and the score save error
names the student (`scores/session.ts:130-134`); on a shared PC the next teacher (or the gast)
sees "Score niet opgeslagen (<leerling>) ..." of the previous session. Fix: clear the persistent
toasts in `logOut` (a `clearPersistent()` in `toast.ts`).

**m3. A refused N-term save leaves the new value on screen.** `scores/modal.ts:146-153`:
`active.n_term = val` is set before `await Store.setExamNTerm(...)`; when the save is refused
(conflict, read-only, forbidden), the rejection goes to the global handler
(`setTimeout(handleNtermChange, 0)` and `void handleNtermChange()` leave it unhandled), the
spinner keeps showing the new N-term, `session.activeExam` holds it, and the rows are not
recomputed, so the box and the grades disagree until the modal is reopened. Fix: keep the old
value, set it only after the save resolves, and restore the spinner (`dataset.val`, input text)
in a `catch` that also reports the refusal.

**m4. A failure after the backend login leaves a half-started session.**
`login/login.ts:354-377`: `Store.setActiveUser`, `initSubject`, `saveLastSession` (a local file,
06 n7) and `showUserBadge` run after the PIN was accepted; if one rejects, `pin-panel.ts:161-162`
shows the raw message in the PIN box while the store and the backend already hold the user. A
retry works, but meanwhile `Store.getActiveUser()` is set on the login screen. Fix: on a failure
in `logIn`, `Store.setActiveUser(null)` and `logoutAfterSaves(api.logout)` before showing a Dutch
message; `saveLastSession` should not be able to fail the login (catch and log).

**m5. The Toetsen, Leerlingen and Groepen filter rules live untested in the screens.**
`toetsen.ts:202-259` (`filteredExams`: schoolsoort, wiskunde klas and variant, periode, "eigen"
by jaarlaag and schoolsoort overlap, the sort), `leerlingen.ts:87-129` (`filteredStudents`:
wiskunde OB = jaarlaag 1-3 and any WisX = 4-6, "eigen" by group membership) and `groepen.ts:92-
129` are module-private functions with no unit test, while Observaties and Opdrachten have
`observaties/filter.ts` and `opdrachten/filter.ts` with tests. The three "eigen" rules differ
(quirk B19 is about the same kind of drift). Fix: move them into pure `toetsen/filter.ts`,
`leerlingen/filter.ts` and `groepen/filter.ts` with tests, as the other two tabs.

**m6. The exam warnings re-read every student's scores per exam on every list draw.**
`toetsen.ts:99-124` awaits `Store.getStudentScores` for every student of the year for every
attempt (`:494-500`), and `renderToetsenList` runs again on every search keystroke
(`searchQuery('exam-search', renderToetsenList)`, `:408`) and every background change. With 30
attempts and 800 students that is 24 000 awaited cache reads and validity checks per draw; the
generation guard stops an older run, but each keystroke starts the whole loop over. Fix: have
the core's `vakNumbers` (already one call per year and vak) return the per-exam invalid and
incomplete counts with names, or cache the warnings per `Store.generation()` as
`cards/student-grades.ts` does for the card HTML.

**m7. The PIN panel recognises "set on another PC" by a substring of the backend message.**
`login/pin-panel.ts:122`: `String(e.message).includes('al een pincode')`. A reworded core
message silently turns this recovery into a plain error. Fix: a dedicated error code or a
`PinCheck` outcome (`alreadySet`) from `setFirstPin`.

### Nits

**n1.** Exports without a user outside tests: `screens/instellingen/gegevens.ts:41`
`issueCounts` (no test either), `screens/opdrachten/versions.ts:142` `openVersionGroup` (no
test), `shell/modals.ts:80` `requestCloseModal` (no test; M1 would use it),
`shell/filter-labels.ts:61,70,160` `schoolsoortLabel`, `jaarlaagLabel`, `observatieLabel` (tests
only; left over from the dropdown filter bar before step 50). `stopSwapClock` is a test helper
and says so.

**n2.** `leerlingen.ts:288-292`: the comment says "in any group in any loaded year", the check
reads only `Store.getGroupsSync(year)` of the shown year. The core's delete lock decides, so only
the comment is wrong.

**n3.** `rubrics.ts:143-147`: when `Store.rubricUsage()` fails, `usage` keeps the previous
render's value (`{}` on the first), so Verwijderen is offered for a used rubric; the core refuses
it (`edit-locks.md` "Rubric delete") and the toast says so. Observaties fails closed for the same
case (`observaties.ts:55-56`); do the same here.

**n4.** The shell imports screens: `shell/user-badge.ts` (`about`, `pin`, the two previews,
`scores/session`), `shell/notices.ts:13` (`instellingen/gegevens`), `shell/berichten-button.ts:16`
(`berichten-nav`), while the screens import the shell. `nav.ts` avoids the cycle by registration;
the others could take their dependency the same way.

**n5.** `exam-menu.ts:133`: the PO's delete reason is the toets text with
`.replaceAll('toets', 'PO')`; give `deleteBlockReason` a noun parameter.

**n6.** `scores/cell-menu.ts:15-56`: `role="menu"` without moving the focus into it or arrow
keys; a keyboard user who opens it (Shift+F10) cannot reach "Berekend cijfer herstellen".

**n7.** `groepen.ts:138-149`: `students.find` per member and `users.find` per teacher, for every
card (groups x members x students); `leerlingen.ts:288-290` scans every group's `student_ids` per
student. Build a `Map` by id once per render.

**n8.** `instellingen.ts:98`: a new `ResizeObserver` per mount that is never disconnected (its old
head is detached, so it is only garbage).

## Checked and fine

- Escaping: all 54 `innerHTML`/`insertAdjacentHTML` sinks in scope build from constants or
  `esc()`'d data, ids in attributes included (`trayId`, `data-group`, `data-stack`); the presence
  badges and the remote-cursor flag escape the colleague's name.
- Grade numbers: card, group, overview and score-grid numbers come from `vakNumbers` or
  `domain/statistics` (WASM); screens add only bar heights, axis positions and colour bands.
- Listeners: the list screens wire one delegated listener per container (`dataset.wired`), the
  score modal and its help, cell menu and tooltips remove their document listeners on cleanup,
  `onModalSync` unsubscribes with its modal, the berichten button drops its subscription on
  logout, and the background redraw waits for modals and the exam menu.
- Score grid data safety: queued saves in order, cells with a save in flight or a failed save are
  not overwritten by a colleague's file, undo/redo refuse a cell changed meanwhile, a logout waits
  for the queue before the backend logout, and a new login waits for that logout.
- Instellingen pages save only their own fields over the newest file (three-way for Secties and
  School), with a conflict message naming the colleague.
- SPDX headers on every file in scope; no TODO/FIXME; no direct Tauri use; Dutch UI text with
  decimal comma through `formatFixed`/`formatGrade`/`formatNumber`; RTTI labels R, T1, T2, I with
  the names reproductie, training, transfer, inzicht.

## Seen outside scope

- `ui/src/services/quit-guard.ts:79-83`: where M1's fix goes.

## Test coverage

Unit tests in scope cover the card models and HTML (`toetsen/card-model`, `cards/card-html`,
`cards/student-grades`, `observaties/card`, `opdrachten/card`, `rubrics/card`), the stack layout,
the swap clock (fake timers), the login keys and scroll, the score grid keys, CSV export and
berichten marks, the instellingen form, gemiddelden, rapporten and RTTI-uitleg parts, the filter
model, labels and bar, modals, splash, startup error and choose-folder, and the overview tooltip,
name column and charts. The e2e suite covers the screens end to end (login, score grid, toetsen,
item cards, rights, gast, vak scope, versies, berichten). Gaps: the pick-back-pick-submit path of
the login (B1); the window close with a dirty page or modal (M1); `scores/session.ts`
(`saveCell` failure marking, `asOneStep`, undo of a cell changed meanwhile) and
`group-grid.ts` `applyRemoteRecord` have no unit test (only e2e through the grid); the Toetsen,
Leerlingen and Groepen filters (m5); `pin-panel.ts` and `pin.ts` (`holdOff`, the `noPin` switch)
have no unit test. No flaky or clock-dependent test found: the timer tests use fake timers, and
`student-grades.test.ts:34` only flushes with `setTimeout(0)`.

## Files over ~500 lines

- `ui/src/shell/filter-bar.ts`, 650: worth a split. State and getters (about 1-140), the
  sidebar/drawer DOM and mode (about 300-580) and login/logout (580-650) are separate concerns;
  the mode and DOM part could move to `filter-sidebar-mode.ts`.
- `ui/src/screens/instellingen/rtti-uitleg.ts`, 546: borderline. `renderRttiUitleg` alone is
  about 240 lines of closures; the copy popovers and the save could be functions of their own.
- `ui/src/screens/toetsen.ts`, 530: yes with m5 and m6: the filter (about 60 lines) and the
  warnings (about 50) move out, which brings it under 450.
- `ui/src/screens/opdrachten.ts`, 512: no; it is the tab's glue (copy, versions, preview host)
  and already split into `opdrachten/`.

Long functions besides these: `createGroupGrid` (`scores/group-grid.ts`, about 420 lines of
closures) and the `onShow` of `openScoreModal` (`scores/modal.ts:135-273`).

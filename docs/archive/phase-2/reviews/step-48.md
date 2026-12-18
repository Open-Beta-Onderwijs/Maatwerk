# Review: step 48, Berichten

Reviewer: fresh-context subagent, 2026-12-05. Scope: `git diff step-47..HEAD` on
`step/48-berichten`, without the PNG baselines and `docs/phase-2/design/mocks/*.dc.html`. I
checked the code against PLAN-2 step 48, decisions 100-102 and 118-125, the design spec
`docs/phase-2/design/step-48-berichten.md`, `docs/reference/data-files-v3.md` "Berichten" and
`CLAUDE.md`. I did not rely on the commit messages or STATE. I ran no tests: the suites were
green locally (cargo 850, Vitest 1390, e2e Chromium 514), and every finding below comes from
reading the code. The tree is unchanged apart from this file.

## Summary

The rights model is in core and is enforced on every path I could find.

- **Rights.** `may_read` (`berichten/access.rs:205`) gives access to:
  - the linked group docenten of the whole family;
  - the voorzitter and secretaris of the vak (in any login role);
  - the admin, for every thread;
  - a colleague tagged in a message that is not deleted.

  A Gast and a deactivated user are refused. Post, edit, delete and mark-read all go through
  `load` first. Only the author edits or deletes (`ops.rs:275`).

- **Generic commands.** They refuse `berichten/`:
  - reads through `commands::readable`: `read_json`, `read_json_versioned`, `read_all_json`,
    `read_json_dir`, `read_text_file`, `read_text_file_versioned`, `read_photo_as_data_url`;
  - `ensure_dir`;
  - writes and deletes through `rights::check_json_write`.

  `write_text_file` and `save_photo` were already limited to opdracht `.typ` files and photo
  paths.

- **Mock.** The mock refuses the same paths (`refuseBerichten`, `rightsGuard`).
- **Editor iframe.** It cannot name a thread: `modals/editor-berichten.ts:43` always uses the
  open opdracht's id. The context it gets holds no PIN hash or other private user fields.
- **Paths and markup.**
  - Thread and message ids are limited to `[A-Za-z0-9_-]`. `RelPath` refuses reserved Windows
    names.
  - Every new `innerHTML` escapes user data. That covers the menu, thread, chips, quote,
    composer bar, suggestions, the footer mark note and the dialog subtitle.
  - No new inline `style=` attributes. Widths are set through the CSSOM.
- **Privacy.** `preview_of` and the mock's `previewOf` write student tags as "&leerling". The
  card markers show only numbers. Toasts show only backend error texts.

The four majors are about behaviour rather than rights:

- **M1.** `#vraag` tags are ambiguous in a family thread.
- **M2.** One unreadable `opdracht.json` breaks the whole message list.
- **M3.** The editor keeps marking messages read after its Berichten tab is hidden.
- **M4.** The re-list storm on every watcher event.

Counts: 0 blocker, 4 major, 8 minor, 9 nit.

## Major

### M1. A `#vraag` tag in a family thread does not say which attempt it belongs to

`ui/src/screens/scores/berichten.ts:43-66,70-74`, `crates/maatwerk-core/src/berichten/mod.rs:80`
(`Tag`), decision 124/125.

- **Evidence:**
  - A resit shares the original's thread (decision 125). In a resit's Scores invoeren, `#`
    offers the resit's own questions (`exam.questions`, with ids `q1..qn` from
    `blankQuestions`, `domain/question-structure.ts:122`).
  - The original's questions usually have the same `q<n>` ids.
  - When the original's modal shows such a tag, `tagState` looks the id up in the original:
    - with the same id but other points or RTTI, the chip says "gewijzigd" when nothing changed;
    - clicking it marks the original's column, which is the wrong question.
  - A total-mode attempt (P/B/D ids) against an ordinary one shows the chip struck through as
    "Deze vraag bestaat niet meer", although the question exists.
  - The tag stores no exam id, so the UI cannot tell.
- **Fix (data format: needs the user's OK):** store the attempt in a `vraag` tag (an additive
  `examId`). Resolve and mark only when it matches the open exam. Otherwise show the stored
  label with "vraag van de herkansing" (or similar) and no column marking. Alternative: only
  offer `#vraag` in the original's modal. Add a Vitest for `tagState` across two attempts.

### M2. One unreadable target file breaks the message list, counts and markers for everyone

`crates/maatwerk-core/src/berichten/ops.rs:419` (`lookup.target(&thread)?`),
`access.rs:162` (`storage.read_json(...)?`), `access.rs:93-96`.

- **Evidence:**
  - `list_threads` resolves every thread folder's target before the rights check, and
    propagates errors with `?`.
  - `read_json` returns `CorruptJson` for a file that does not parse, and `Tampered` for one
    changed outside Maatwerk (`storage/mod.rs:407-445`).
  - So one bad `opdrachten/<id>/opdracht.json` with a thread makes `berichten_threads` fail for
    every user, even users who cannot read that thread. That covers a hand-edited file, a sync
    client's half-delivered file, or a tampered one.
  - Then:
    - `refreshBerichtenButton` swallows the error, so the pill stays stale;
    - `fillMarkers` draws nothing;
    - `toggleMenu` (`shell/berichten-button.ts:207`) has no catch, so the menu does not open
      and the rejection is unhandled;
    - every side panel pill reads 0.
  - The rest of the app skips such files (`read_opdrachten`, `read_all_json`). The mock
    returns `null` for an unparsable file and hides the thread, so it does not mirror this.
- **Fix:**
  - In `list_threads`, treat a target error like a gone target: skip the thread with a
    `tracing::warn!` that names only the path.
  - `read_thread` may keep the error for that one thread.
  - Add a catch with a toast to `toggleMenu`.
- **Tests:** a core test with a corrupt `opdracht.json` beside a good exam thread, where the
  list still has the exam thread.

### M3. In the editor, the Berichten view keeps marking new messages read after its tab is hidden

`ui/src/editor/berichten.ts:171-175` (subscribe), `:183-191` (`hideBer`), with
`components/berichten/thread.ts:175-179`.

- **Evidence:**
  - `showBer` creates the `BerichtenThread` once and subscribes it to
    `maatwerk-berichten-changed`.
  - `hideBer` hides the panel but neither destroys the view nor unsubscribes it.
  - Every later change reloads the hidden view. `load()` calls `berichtenMarkRead` whenever
    `unread > 0`, then `onRead` sets the rail pill to 0 and refreshes the header count.
  - So after a teacher has looked at Berichten once, every message a colleague posts during
    the rest of the editor session is marked read while the AI tab is showing. The pills never
    show it, and the main window's button and menu count it as read.
  - Design 6 says that opening the thread marks it read.
  - The side panel, drawer and thread dialog destroy their view on close, so this only affects
    the editor.
- **Fix:** destroy the view in `hideBer`, as the drawer does. Or keep it, but have the
  subscription call `load()` only while `!berPanel.hidden` and refresh the pill otherwise.
- **Test:** an e2e that opens Berichten in the editor, switches to AI, writes an external
  message, and expects the rail pill to read 1.

### M4. Every watcher event re-lists every thread three to six times, also for other users' read state

- **Files:**
  - `ui/src/shell/berichten-button.ts:237-241`;
  - `screens/toetsen.ts` (`Sync.on('bericht', fillExamMarkers)`, `onRead(...)`);
  - `screens/opdrachten.ts` (same);
  - `components/berichten/side-panel.ts:53-56`;
  - `screens/opdrachten/preview-berichten.ts:54-57`;
  - `modals/editor-berichten.ts:99-105`;
  - core `ops.rs:403-452`.
- **Evidence:**
  - `list_threads` reads and decrypts every message file of every thread. For each thread it
    also reads:
    - the user file twice (`effective_role` and `is_admin`);
    - `school.json`;
    - for an opdracht, `opdracht.json`.
  - It runs on the blocking pool, which is right, but each call is a full scan. One `bericht`
    event starts the following calls in parallel:
    - the button;
    - the Toetsen markers, registered at module level and drawn whatever screen is active;
    - the Opdrachten markers;
    - an open side panel or preview pill (only to read one thread's count);
    - the editor's `unreadAll`.
  - `onRead` triggers the button and both marker sets again.
  - The button also re-lists on **any** `gebruikers` change, and every colleague's
    `mark_read` writes their own user file. So in a school with dozens of teachers, every
    machine rescans all threads each time anyone opens an unread thread.
  - On a network share with a few hundred threads, that is thousands of reads per event,
    several times over.
- **Fix:**
  - One shared, debounced (~300 ms) "threads" cache in the UI (for example in `signals.ts`) that
    the button, markers, pills and editor read. Refresh it once per burst of events.
  - Filter the `gebruikers` listener to `ev.id === me`.
  - In core, read `school.json` and the session user once per `list_threads`, not per thread.

## Minor

### m1. A colleague can keep access by tagging themselves

`crates/maatwerk-core/src/berichten/access.rs:189-201`, `ops.rs:200-219`, `mock-berichten.ts:179`.

- **Evidence:**
  - `is_tagged` counts any non-deleted message that tags the user, including the user's own
    message.
  - `checked` accepts a `collega` tag whose id is the author's.
  - The composer never offers yourself, but a call through the bridge does. So a colleague who
    was tagged once can post "@zichzelf" and keep reading after the tag that let them in is
    deleted, against "access ends when the tag is deleted".
- **Fix:** count only tags in messages by someone else (`m.author != user_id`) in `is_tagged`,
  or refuse a self-tag in `checked`. Mirror it in the mock and add a core test.

### m2. `mark_read` and the user file: stale caches restore old read state, and writes are frequent

`ops.rs:332-380`, `ui/src/store/users.ts:86-91`.

- **Lost update:**
  - `mark_read` rewrites `gebruikers/<id>.json` without bumping `_meta.rev`.
  - The main window's user cache is not updated: own writes are not echoed by the watcher, and
    nothing calls `cacheUser`.
  - When the admin later saves their own record in Beheer › Gebruikers (`upsertUser`), the rev
    check passes and the cached, older `berichtenGelezen` is written back. Threads read since
    then are unread again.
  - Locally the CAS loop protects a concurrent PIN or preference change.
- **Sync risk (design, decision 102):** this file holds the PIN hash. Opening threads now
  writes it often, so a sync service is more likely to make a conflict copy against an admin's
  PIN reset from another PC.
- **Fix:**
  - Bump `_meta.rev` (or `stamp_meta`) in `mark_read`, or update the active user in the cache
    after `berichtenMarkRead`.
  - Have `saveEntity` callers merge `berichtenGelezen` from disk.
  - Raise the sync risk with the user. A separate `berichten-gelezen/<id>.json` would avoid it,
    but it is a format change.

### m3. The time-based read state misses or hides messages under clock skew

`ops.rs:142-144,343-348`, `mock-berichten.ts:229,379-380`.

- **Evidence:** unread means `createdAt > lastRead`, and both times come from different PCs'
  clocks.
  - A PC that runs 5 minutes slow writes a message stamped before a reader's `lastRead`. That
    message is never unread and gets no "Nieuw" divider.
  - A PC that runs fast pushes `lastRead` forward (the "later of now and newest" rule). Every
    message from correct clocks before that time is then never unread.
- **Fix (needs the user, decision 102):** for example, keep the ids seen in the last N minutes,
  or compare by message id plus a grace window. At minimum, record it in `quirks.md`.

### m4. Double-open and stale-request races in the panels

- **Async panel opens.** `components/berichten/side-panel.ts:71-96` and
  `screens/opdrachten/preview-berichten.ts:74-99` set `panel`/`drawer` only after
  `await o.context()`/`opdrachtThreadContext`.
  - A double click, or a click right after the menu's auto-open, creates two views. The first
    is orphaned: its aside stays in the DOM and its `Sync` subscription is never removed.
  - The same happens if the modal closes during the await, because `onModalCleanup` already
    ran. An orphaned view reloads on every `bericht` change and calls `berichtenMarkRead`,
    which marks messages read that nobody is looking at.
  - Fix: set a "opening" guard before the await, and check `isConnected` after it.
- **Stale request timer.** `screens/berichten-nav.ts:76`: `setTimeout(clearThreadOpen, 8000)`
  clears whatever request is pending at that moment. A second menu pick within 8 s, whose
  overview takes a moment to load, loses its auto-open. Fix: clear only the request this timer
  belongs to (`clearThreadOpen(thread)`), or keep the timer id and cancel it.
- **Menu button.** `shell/berichten-button.ts:200-219`: two quick clicks both pass
  `isBerichtenMenuOpen()` before the awaits, so the menu opens and closes again. A logout
  during the await opens the menu for the previous user. Fix: a busy flag, plus checking `seq`
  after the await.

### m5. "Verwijderen" does not remove the text from snapshots; the admin can restore it

- **Files:** `crates/maatwerk-core/src/snapshots` (messages are in every snapshot, test
  `contents_are_json_typ_and_opdracht_images_only`); `src-tauri/src/auth.rs:401-419`
  (`restore_from_snapshot` uses `rel`, not `readable`, and does not refuse `berichten/`).
- **Evidence:**
  - The confirm says "Dit kun je niet ongedaan maken", but the deleted text, which can hold
    student details, stays in every snapshot for the retention period.
  - "Herstellen uit snapshot" can write a message file back. That brings the text back and
    bypasses the berichten commands.
- **Fix:** decide with the user. Either say so in the confirm text and in `data-files-v3.md`,
  or refuse `berichten/` in `restore_from_snapshot`. At least document that snapshots keep
  deleted text.

### m6. "Getagd" and "@ jij" only count unread tags

`crates/maatwerk-core/src/berichten/ops.rs:443`, `ui/src/domain/berichten.ts:281-285`,
`components/berichten/menu.ts:111`.

- **Evidence:**
  - `ThreadSummary.tagged` counts unread messages that tag the user.
  - Once the thread is read, the row loses "@ jij", leaves the Getagd filter ("Je bent nergens
    getagd.") and the count "Getagd (n)" drops.
  - Design 4 and board 66 treat being tagged as a property of the thread, as `tagged` in the
    BerMenu mock.
- **Fix:** add a `taggedEver` (or `taggedAny`) field for the filter and the chip, and keep
  `tagged` for the card's "@". Or confirm the current reading with the user and note it in the
  spec.

### m7. Missing tests for the plan's per-path list and for the issues above

- **Evidence:** plan 48.5 asks for an e2e per path.
  - "A colleague who leaves the sectie" and "conflict copies" have core tests only
    (`berichten/tests.rs:568,590`). There is no e2e or mock test.
  - Nothing covers:
    - M1 (a `#vraag` across attempts);
    - M2 (a corrupt target in the list);
    - M3 (the hidden editor tab);
    - m1 (a self-tag);
    - the orphaned panel in m4.
- **Fix:** add the two e2e paths, using `externalWrite` of a `-DESKTOP-PC2.json` copy and a
  group without the teacher, plus the regression tests named in each finding.

### m8. The UI recomputes who is linked instead of using `ThreadView.linked`

`ui/src/components/berichten/people.ts:47-77`.

- **Evidence:**
  - `linkedIds` builds the linked set from the groups the modal passes (`examGroups(exam)`),
    plus the sectie and the admins.
  - The core links the groups of **every exam of the family** (`access.rs:122-143`).
  - The `@` sub line ("niet gekoppeld, leest mee na tag") and the role lines can therefore
    disagree with who can actually read. This is a second copy of a decision 100 rule.
- **Fix:** use `view.linked` (already returned) plus the bestuur and admins for the sub line
  once the thread is loaded. Or move the rule into one shared domain helper that the mock
  uses too.

## Nit

- **n1.** `ops.rs:97` (`tracing::warn!("… skipped: {e}")`) and `validate/messages.rs:39`
  ("Geen geldig bericht: {e}") print a serde error. For a wrong type, serde echoes the value
  (`invalid type: string "Sem …"`), so a malformed file can put student text in the log or in
  Gegevenscontrole. Print only the path and the field (`e.classify()`, line and column).
  Also, `ops.rs:96` warns on every re-list for each conflict copy (see M4): warn once per path.
- **n2.** `ui/src/styles/berichten.css` is 1062 lines, over the ~500 line split rule. Split it
  into thread/composer, menu/markers and placement (side panel, drawer, editor).
- **n3.** Public API larger than used: `exam_thread_id`, `target_of`, `may_read`,
  `new_message_id` and `ThreadTarget` are `pub` but used only inside the module and its tests.
  The UI has its own `examThreadId` (`domain/berichten.ts:50`). Make them `pub(crate)`.
- **n4.** Menu ARIA (`menu.ts:149`): `role="list"` holds `<button>`s without `listitem`, and
  the filter tabs have no tabpanel. Design 7 says `menu`/`menuitem`. Use
  `role="menu"`/`menuitem`, or wrap each row in `role="listitem"`.
- **n5.** `post_message` raises `minAppVersion` (`ops.rs:241`) before the message is written.
  A failed write leaves the raise. This is harmless but out of order: write first, then raise,
  or accept it and say so.
- **n6.** `mock-berichten.ts:201-207` accepts any object with a matching `id` as a message.
  The core requires a full `Message` (`author`, `createdAt`, `text`). Check the same fields in
  the mock, so the mock skips what the core skips.
- **n7.** Every colleague's `berichtenGelezen` (thread ids and read times, so read receipts)
  comes along with the generic `readAllJson('gebruikers')`. This is consistent with the
  existing user-file model, but worth a line in `data-files-v3.md`.
- **n8.** The menu footer "Leerlingnamen staan hier niet in de voorbeeldtekst." covers only `&`
  chips. A name typed as plain text still shows. Consider "Getagde leerlingen staan hier als
  &leerling", or flag it to the user.
- **n9.** `validate/messages.rs:64-67` does not report a thread on a resit id, but the app
  hides it (`exam_target` returns `None` for a non-root id). Use the same root check.

## Checked and fine

- No `tauri` in core. The command handlers only parse, call core and mirror the types
  (`src-tauri/src/berichten.rs`). All six commands use `blocking`. The command table test puts
  `berichten_post/edit/delete` among the Storage writes (Gast refused) and
  `berichten_mark_read` among the own-check commands.
- **Gast:**
  - core `list_threads` returns an empty list;
  - `read_thread` is forbidden;
  - post, edit and delete give `GuestReadOnly`;
  - `mark_read` returns `None`;
  - in the UI: no button, no markers, no panel buttons, and the iframe context is `null`;
  - e2e `a Gast sees no message button…`.
- **Read-only folder:** the writes go through `Storage::write_json`, which refuses them.
- **Two machines writing at once:**
  - one file per message, `Expect::Missing`, a 32-bit random suffix;
  - edits use a CAS `update`;
  - conflict copies are skipped by the name/id check;
  - own writes are not echoed, so there is no watcher feedback loop;
  - the panel marks read only when `unread > 0`.
- **Other data:**
  - Kopieer naar leaves the thread (core test and `gast.spec.ts`).
  - Snapshots and the watcher include `berichten/`.
  - The UI change type `bericht` never reads the file.
- **Versions:** 0.41.0 in `Cargo.toml` and `ui/package.json`, and the mock is 0.41.0, so the
  build is not locked out by its own raise.
- **Tags:** the core checks the tag kinds per thread (decision 121), the mark count, the length
  limits and an empty text. The mock mirrors all of these with the same Dutch texts.
- **Rules:** SPDX headers are on every new source file. UI text is Dutch, points use
  `formatNumber`, and code and comments are in English.
- **Tests:** the menu time labels take `now` (deterministic). The e2e timestamps are fixed and
  in the past.
- **Choices for the user (in STATE):**
  - Hidden gone threads, and the bestuur and admin reading exam threads in any role: the user
    OK'd these on 2026-12-05.
  - Not yet confirmed: the thread dialog with `@` only, and the editor header button closing
    the editor to open the main menu. These still need to be raised with the user.

## Resolution (implementer, 2026-12-05)

- **M1** fixed by the user's choice (decision 126): the data design was the cause, so a thread
  belongs to one attempt (`toets_<year>_<exam id>`), not to the family; a `#vraag` tag then always
  names a question of its own attempt. Not released, so no migration. Core test
  `a_resit_has_its_own_thread` (mock mirrored); the Verzamelkaart sums its attempts' unread
  messages while the stack is closed (tooltip: expand the attempts), the attempt cards show
  their own. e2e "a closed stack sums its attempts; open, the resit card has the marker (M1)".
- **M2** fixed: `list_threads` skips a thread whose target cannot be read, with a warning
  that names the path; `read_thread` still reports it. The message menu says so in a toast
  when the list fails. Core test `a_corrupt_target_hides_only_its_thread` (failing first).
- **M3** fixed: the editor destroys its thread view when Berichten is hidden. e2e "a message
  while Berichten is closed stays unread" fails without the fix and passes with it.
- **M4** fixed: `components/berichten/threads.ts` shares one `berichten_threads` call per
  change (a message on disk, the user's **own** user file, a read here). The button, both
  card-marker sets, the side panel and preview pills and the editor's counts read through it,
  so one event costs one scan instead of three to six. Colleagues' reads no longer trigger a
  scan. Vitest `threads.test.ts`.
- **m1** fixed: a self-tag no longer keeps access (`is_tagged` counts only other people's
  messages; mock mirrored). Core test `a_self_tag_does_not_keep_access` (failing first).
- **m2-m8** to `docs/backlog.md` ("From Step 48"). m7 is partly done: the core tests cover
  conflict copies and a colleague leaving the sectie, and the e2e tests cover the Gast, a tagged
  colleague of another vak, two writers, removed tags and Kopieer naar.
- **Nits** to the backlog with the minors.

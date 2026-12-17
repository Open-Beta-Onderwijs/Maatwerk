# Review 1.0: whole codebase, merged and ranked (step 55a.4)

Reviewer: fresh-context subagent (merge, chunk 13), 2026-12-14, branch `step/55-release` at
36b4925.

## Inputs

- The chunk reports in `docs/reviews/review-1.0/`: `01-grades-cli-tools.md`,
  `02-core-storage-rights.md`, `03-typst-outputs.md`, `04-ai-berichten-sync.md`,
  `05-core-rest.md`, `06-tauri-bridge-store.md`, `07-ui-domain-utils.md`,
  `08-ui-screens-shell.md`, `09-ui-modals.md`, `10-ui-components-editor.md`,
  `11-ui-styles.md`, `12-cross-cutting.md` (pass 1, input 01-08) and
  `12b-cross-cutting-pass2.md` (pass 2, input 01-11, with a dedup list).
- `docs/STATE.md` "Step 55": the 55a.3 triage answers and the main session's notes per chunk
  (07 "seen outside scope" `score_file` panic to be treated as a major; `deny.toml` still
  without a Linux target).
- `docs/reviews/security-1.0.md` (minors, nits and the resolution table) for the open triage
  items.
- `CLAUDE.md` for the rules that decide the tags.

Findings are cited by chunk and id: `08 B1` is chunk 08's blocker, `12b M4` pass 2's major,
`sec n3` the security review's nit, `07 SoS` a chunk's "seen outside scope" item.

## Method

- **Dedup.** Started from `12b`'s dedup list and checked each row against the chunk texts. Kept
  every merge it proposes, with three changes: `10 M2` (per-file dirty state) stays its own
  major, because it loses text on the editor's own back button too, not only on window close;
  `06 M1` and `06 M2` stay majors instead of disappearing into the minor pattern `12 m3`; `12 m7`
  (the least-tested code holds rules) is folded into the test coverage section, since its fix is
  the fixes of the findings it cites. A finding that is one fix for many sites is one entry
  listing the sites. Small nits of one kind in one area were combined (CSS token hygiene, doc
  comments). "Seen outside scope" items were mapped like findings.
- **Promotion.** `07 SoS` (`score_file` panic) became a major, as the main session asked, after
  checking it at HEAD. The open 55a.3 triage items (`sec m1`, `sec m2`, `sec n2`, `sec n3`,
  `sec n4`) are their own minors; `sec n1` merged into the licence major.
- **Verification.** Every blocker and major was opened at the cited `file:line` at 36b4925; all
  hold (the code is unchanged since `d7a439a`, only `docs/reviews/` moved). One citation was
  corrected (`09 M2`: the guarded dialog buttons are `components/dialog.ts:332-343`, as `12b`
  noted). The triage items were checked by grep (see m4-m8). Minors and nits were not
  re-verified.
- **Ranking.** Blocker > major > minor > nit as the chunks rated them, except the promotion
  above. Within a rank: data loss and security first, then wrong numbers or behaviour, then
  robustness, then hygiene.
- **Tags.** `[fix]`: fix in 55b. `[ask]`: needs the user (a `maatwerk-grades` change or golden
  change, a reference-parity deviation that changes data or output, a data-format change, a
  behaviour or design choice); each has a question below. `[after-1.0]`: only where a chunk
  argued it can wait, with the reason.

## Summary

| Rank      | Before dedup | After dedup |
| --------- | -----------: | ----------: |
| Blocker   |            1 |           1 |
| Major     |           20 |          18 |
| Minor     |           92 |          70 |
| Nit       |           95 |          62 |
| **Total** |      **208** |     **151** |

"Before" counts the numbered findings of the 13 reports (01-12 and 12b). Not in those totals:
13 "seen outside scope" items and the 6 open 55a.3 triage items; they are mapped into the
"after" numbers (one promoted to a major, five as minors, the rest merged).

Tags after dedup: 14 majors `[fix]`, 4 majors `[ask]`; 62 minors `[fix]`, 8 minors `[ask]`;
58 nits `[fix]`, 2 nits `[ask]`, 2 nits `[after-1.0]`.

The picture: no layering break (no Tauri in core, grades or CLI; no `invoke` outside the
bridge), the grade-number rule holds (the only UI-side roundings are of punten, n49), and SPDX
passes. The one blocker is a listener pile-up on the login form that can set a colleague's PIN.
The majors cluster in four places: first use of a shared folder that is still syncing (M1, M2),
the save paths of the UI and the editor (M5-M10), rights code outside the core and the mock
(M11, M12), and release hygiene (M13, M14). Four majors need the user: the trend arrow (a crate
and golden change), a reference behaviour in Groep bewerken, and two look decisions.

## Findings

### Blockers

**B1. The PIN panel's form listeners pile up: one submit runs for every user picked before.**
`[fix]` Sources: 08 B1. Where: `ui/src/screens/login/pin-panel.ts:172-187`,
`ui/src/screens/login/login.ts:187`, `:272`, `:346`.
Evidence: `mountPinPanel` adds `submit` and `keydown` listeners to the one `.login-pin-form`
on every pick; "Andere gebruiker" only calls `form.replaceChildren()`. Pick A, back, pick B,
Enter: A's handler reads B's fields from the live form.
Why: with two teachers without a PIN, A gets B's PIN (`api.setFirstPin` with A's id) and two
`logIn` calls race, so the session can belong to the other teacher; with PINs, B's PIN counts as
a failed attempt on A.
Fix: a fresh `<form>` per pick, or `mountPinPanel` returns `dispose()` (an `AbortController`
signal on each listener) called in `back()` and before the next mount. e2e: pick A (no PIN),
back, pick B (no PIN), set B's PIN; A still has none and the session is B's.

### Majors

**M1. An empty or still-syncing folder is seeded with a new school key without asking.**
`[fix]` Sources: 02 M1. Where: `crates/maatwerk-core/src/storage/mod.rs:775-792`
(`seed_initial_data`, `init_encrypted`), `src-tauri/src/state.rs:210`,
`crates/maatwerk-core/src/storage/key_copies.rs:147-158` (`names_fit`),
`crates/maatwerk-core/src/data_location.rs:176-177`.
Evidence: `Core::open` seeds on every open; with no users, years, `config.json` or key file it
writes a fresh key; `names_fit` accepts a key when any one name decodes.
Why: on a new PC before OneDrive has synced, a second key can win the conflict pair; every
real file is then `Foreign` and teachers start entering data under the wrong key.
Fix: seed only after the teacher confirmed "nieuwe gegevens beginnen" on the choose-folder
screen (flag in the local config), say there that a shared folder must finish syncing;
`names_fit` requires most or all names to decode and reports a mixed folder. Tests for both.

**M2. A PIN-less admin is written whenever `gebruikers/` has not synced yet.** `[fix]`
Sources: 02 M2. Where: `crates/maatwerk-core/src/storage/mod.rs:776-779`, `:804-806`,
`:812-834`.
Evidence: `if !has_users { self.seed_admin()? }` runs independent of `new`; `Expect::Missing`
holds locally, so `{"id": "admin", "isAdmin": true}` without `pinHash` is written at the real
admin's encrypted name.
Why: if OneDrive keeps the seeded copy, the school's admin has no PIN and anyone can claim it
with `set_first_pin_as`.
Fix: seed the admin only in the run that created the folder. Failing test first: a folder with
config, key file and a year but no `gebruikers/` gets no admin file.

**M3. `rights::score_file` panics on a non-ASCII score path.** `[fix]` Sources: 07 SoS
(promoted). Where: `crates/maatwerk-core/src/rights.rs:221`.
Evidence: `file.split_at(file.len() - 5)` with no char-boundary check; `kind_of` calls it for
every read and write path from the UI, so `2025-2026/scores/nat/éééé` panics.
Why: a UI-supplied path crashes a core call (the command fails with an internal error instead
of a refusal); every path check should be total.
Fix: check `is_char_boundary` as `json_stem` and `rtti_template_vak` already do; a test with
the path above.

**M4. A tampered rubric cannot be restored from a snapshot.** `[fix]` Sources: 05 M1. Where:
`crates/maatwerk-core/src/snapshots.rs:637-652`, `crates/maatwerk-core/src/storage/mod.rs:586`,
`crates/maatwerk-core/src/rubrics.rs:326`.
Evidence: `restore_file` writes with `Expect::Unreadable` inside `locks::unlocked`, but
`write_json` always runs `rubrics::guard_under_lock`, whose `storage.read_json(rel)?` returns
`Tampered`.
Why: ADR-0012 item 7 promises this repair; the rubric stays read-only and every PO graded with
it shows no grade.
Fix (failing test first): in a restore, treat `Tampered` of the old file as "no old version";
outside a restore keep refusing. Add a rubric used by a PO to the tampered-restore test.

**M5. Groep bewerken (and Groepen importeren) write other groups from a stale snapshot.**
`[ask]` (Q5) Sources: 09 M1, 09 m7, 12b m9. Where: `ui/src/modals/groep-edit.ts:437-496`,
`ui/src/modals/groep-import.ts:244-265`, `ui/src/store/groups.ts:123-125`.
Evidence: `saveMembership` builds every sibling group's members from checkboxes drawn at open
and writes each group that differs, with the fresh `_meta.rev`, so CAS never fires; the import
writes with `force: true` after a confirm that may be stale. Inherited from the reference
(`groep-edit.js:355-391`), not in `quirks.md`.
Why: a colleague's membership change to another group is silently undone; membership decides
who sees which scores. Since each group is written separately, a refusal half-way also leaves
a student in two groups or none (12b m10).
Fix: write only the columns the teacher changed, as a delta on the current members with the
rev the teacher saw (as `gebruiker-import.ts:271-282` does); drop `force` from `upsertGroups`;
longer term a family save for groups in the core like `saveExamFamily`. Unit test of
`saveMembership` with a changed sibling group.

**M6. "Mijn versie bewaren als kopie" stores the text of the tab shown, not of the file in
conflict.** `[fix]` Sources: 10 M1. Where: `ui/src/editor/save.ts:194-199`, `:52-58`.
Evidence: the button sends `editor.view?.state.doc.toString()`; the conflict belongs to
`conflictFile` (`opdracht.typ`), which need not be the tab shown.
Why: after a tab switch within the autosave delay the copy gets `main.typ`'s text and
`loadTheirs` then replaces the teacher's `opdracht.typ`; the teacher's text is lost while the
status says it is safe.
Fix: send `textOf(conflictFile ?? editor.current)`; e2e case with the conflict raised while
another tab is shown.

**M7. The editor's dirty and failed-save state is per editor, not per file.** `[fix]` Sources:
10 M2. Where: `ui/src/editor/status.ts:41`, `ui/src/editor/save.ts:20`, `:79-81`, `:122-129`,
`:181-183`.
Evidence: one `dirty` and one `lastSaveFailed`; any successful write clears both, `flushSave`
retries only `editor.current`, "Hun versie laden" clears both.
Why: a failed save of `main.typ` followed by a good save of `opdracht.typ` closes without "Toch
sluiten?"; the `main.typ` edits are lost (U9 promise).
Fix: last-written text (or dirty and failed flags) per `FileEntry`; the pill shows dirty when
any file differs; `flushSave` saves every such file; block only the conflicting file's saves.
Prerequisite for M8's editor entry.

**M8. Unsaved work is guarded in four places, and the window close asks only one.** `[fix]`
Sources: 12b M4, 08 M1, 10 M3, 09 m3, 08 SoS. Where: `ui/src/services/quit-guard.ts:78-84`
(only `beforeQuit` tasks, registered by `screens/scores/session.ts:111` and
`modals/po-beoordelen.ts:470`); `ui/src/shell/nav.ts:139-151` (Instellingen leave guard);
`ui/src/shell/modals.ts:90-96` (`guardModalClose`); `ui/src/editor/save.ts:122-156` (editor
flush); `ui/src/modals/ai-settings/index.ts:461-472` (`openDialog`, not on the modal stack).
Evidence: closing the window drops Instellingen input, dirty form modals, the editor's last
600 ms and any text a failed save kept, without a question, while a tab change and a logout
ask. Four forms have no close guard at all (`leerling-edit.ts`, `gebruiker-edit.ts`,
`groep-edit.ts`, `herkansing.ts`). Dirty detection is written four ways. Reference parity, not
a regression.
Why: "asks before unsaved input is dropped" is a 1.0 promise; per-chunk fixes would each leave
the others open (`08 M1`'s `requestCloseModal` misses `openDialog` dialogs).
Fix: one registry in `quit-guard.ts` with _flush_ entries (score saves, PO beoordelen, the
editor through a flush request to the iframe) and _ask_ entries (dirty predicates). `Dialog`
registers its guard while open (covers `openModal` and `openDialog`), `setLeaveGuard`
registers Instellingen, the editor registers per file after M7. Window close and logout run
flushes, then ask once. Add `formSnapshot` + guard to the four forms. Keep `requestCloseModal`
until this is decided (see m59).

**M9. Save buttons have no shared helper: no in-flight guard, no restore after a refusal, raw
English messages.** `[fix]` Sources: 12b M3, 09 M2, 08 m3, 09 m2 (error part), 10 n8, 09 SoS,
08 m1. Where: unguarded footer buttons `ui/src/modals/toets-edit.ts:422`,
`herkansing.ts:249`, `po-gegevens.ts:442`, `po-groepen.ts:383`, `observatie-edit.ts:242`,
`opdracht-edit.ts:248`, `:269`; new id per click `opdracht-edit.ts:215`; own-save conflict
`ui/src/store/io.ts:171-183`; N-term not restored `ui/src/screens/scores/modal.ts:146-153`;
Projectgroepen half done `ui/src/modals/po-groepen.ts:415-426`; settings menu
`ui/src/components/settings-menu.ts:248-264`; raw `error.message` shown at dozens of sites
(08 m1 lists about 20 in screens and shell, 12b M3 about 40 in modals, components, editor).
Evidence: a double click on Opdracht toevoegen creates two opdrachten (two ids, two folders);
elsewhere the second click gets "dit is intussen door <eigen naam> gewijzigd"; a refused N-term
stays on screen; `io`, `locked`, `not_found`, `internal` messages are English and name data
paths with the leerlingnummer.
Why: a double click on a slow save is ordinary use; each new form copies whichever handler its
author saw.
Fix: `runSave(button, action, { onRefused })` in `components/button.ts` next to `setBusy`
(early return while busy, busy on, await, `onRefused` restores the form, then one Dutch
`userMessage(error)` in `bridge/errors.ts` next to `refusalReason`, keeping the codes
documented as Dutch and logging the rest). Move the forms above to it or to
`footer: DialogButton[]`; take the opdracht id once per dialog. Test: double click on a save.

**M10. The exam overview's background refresh keeps the exam as it was at open.** `[fix]`
Sources: 09 M3. Where: `ui/src/modals/exam-overview/index.ts:100-101`, `:213-217`,
`:229-233`, `ui/src/modals/exam-overview/data.ts:143-166`, `:196-197`.
Evidence: the refresher calls `loadExamOverview(exam, ...)` with the closure's exam object;
the store replaces a changed exam with a new object, so N-term and maxima changes never reach
it.
Why: after a colleague changes the N-term, the "refreshed" overview shows every grade, mean, SD
and histogram under the old N-term.
Fix: re-read the exam in the refresher (close with the existing notice when gone); a test with
a changed `n_term` in `exam-overview.test.ts`.

**M11. The `data:changed` rights filter is untested rights logic in the shell and passes
unreadable content.** `[fix]` Sources: 06 M1, 06 m7, 04 SoS. Where:
`src-tauri/src/lib.rs:75-121` (`visible_changes`),
`crates/maatwerk-core/src/rights/access.rs:196-198`, `src-tauri/src/data.rs:254-264`
(`tampered_files`).
Evidence: no test calls `visible_changes`; an exam, group or rubric that cannot be read gets
`content = None`, and `may_read` allows a content rule without content, so the path and
`_meta` go to every vak; a failed `Access::of` drops the batch with no log line. The same "no
content allows" lets `tampered_files` list other vakken's paths.
Why: this is the read rule for events from 55a.3, and handlers must hold no business logic.
Fix: `rights::visible_change(access, storage, &Change)` in the core; refuse added or changed
content that cannot be read (path-only for deletes); log a dropped batch; same rule for
`tampered_files`; unit tests per role and kind.

**M12. The mock backend lacks the session-checked rights class.** `[fix]` Sources: 06 M2.
Where: `ui/src/bridge/mock/mock-api.ts:1170` (`vakNumbers`), `:1245` (`studentsWithData`),
`:2075` (`listSnapshots`), `:443-445` (`emit`), `:1456-1462` (`readLogin`);
`docs/reference/rights.md:135-137`.
Evidence: none of the `SESSION_CHECKED` commands checks vak, role or admin in the mock; reads
ignore deactivation; `emit` sends every change to every listener. `rights.md` says the mock
"has the same rules after a login".
Why: e2e and component tests run on the mock, so a UI path the real app refuses passes CI.
Fix: `requireLogin`/`requireVak`/`requireAdminRole` helpers mirroring `commands.rs:61-91`,
effective role per call, `emit` filtered by `mayReadPath`; a parity test with one
(role, command) -> allowed table. Split `mock-api.ts` first (`mock-rights.ts`).

**M13. The read cap is enforced per call site; about 60 raw reads remain.** `[fix]` Sources:
12 M2, 02 m2, 03 m3, 05 m2. Where: `crates/maatwerk-core/src/storage/atomic.rs:113-130`
(`read_capped`, one production caller at `:118`); bypasses at `storage/mod.rs:959`
(`config.json`), `storage/key_copies.rs:30, 51, 66, 78, 93`, `typst_svc/world.rs:340`,
`opdracht_images.rs:174-213` (no `MAX_IMAGE_BYTES` in `store`), `validate.rs:78, 244, 540`,
`snapshots.rs:475, 560, 573` (zip entries inflate without bound).
Evidence: `git grep` finds 63 `fs::read`/`fs::read_to_string` calls outside tests in
`maatwerk-core/src` and `src-tauri/src`; no `clippy.toml`.
Why: the cap is a 1.0 security item (sec m3) and cannot be verified by reading one function;
three chunks found bypasses independently.
Fix: one capped reader for shared-folder files (with `read_retrying` for `config.json`), size
check in `load_mounted`, `MAX_IMAGE_BYTES` in `store`, `take(MAX_READ_BYTES + 1)` for zip
entries; `clippy.toml` `disallowed-methods` for `std::fs::read*` in `maatwerk-core`, with an
`allow` and a reason at each audited local read.

**M14. Third-party notices and `cargo deny` cover the Windows build only.** `[fix]` Sources:
12 M1, sec n1 (55a.3 triage n1, still open). Where: `tools/notices/about.toml:10`
(`targets = ["x86_64-pc-windows-msvc"]`), `deny.toml:7` (no Linux target),
`.github/workflows/ci.yml:326`, `:424` (the one notices file copied into the macOS and Linux
packages), `about.toml:4-9` (second `accepted` list, already missing `BlueOak-1.0.0`).
Evidence: 102 Linux-only and 25 macOS-only crates have no licence text in
`THIRD_PARTY_NOTICES.txt`; advisories, bans and sources are never evaluated for Linux.
Why: MIT, Apache-2.0 and BSD require the text with every binary; 1.0 ships three platforms.
Fix: all four targets in `about.toml` and `deny.toml`; `generate.mjs` reads `accepted` from
`deny.toml` (one allowlist, CLAUDE.md); regenerate; `--check` guards it.

**M15. A Claude Code session id that no run used is saved, so later turns resume a session
that does not exist.** `[fix]` Sources: 04 M1. Where:
`crates/maatwerk-core/src/ai/turn.rs:210-219`, `:205-209`, `:239-245`, `:409`;
`ai/provider/presets.rs:388-389`.
Evidence: for `SessionMode::Maatwerk` the UUID is set before anything runs and saved on the
login refusal, Stop and start-failure paths; the next turn uses `--resume <uuid>`.
Why: the exact first-use case (not logged in, then logged in) fails on every message until
"Nieuw gesprek", with nothing telling the teacher.
Fix: keep a Maatwerk-made id only once a run started with it. Failing test first: a
Claude-like provider refused by the login probe, then a turn that must use `args`.

**M16. The trend arrow ignores the school's average format.** `[ask]` (Q1) Sources: 01 M1.
Where: `crates/maatwerk-grades/src/trend.rs:70-71`,
`crates/maatwerk-core/src/numbers/compute.rs:353-354`.
Evidence: `let average = round1(year_average(...)?); let d = round1(last - average);` while
the card shows the average under the Cijfergemiddelden format; the step-47 golden's trend
column is identical under a1-a1 and k0-a2 (student 900007: shown 4, arrow from 4,8).
Why: decision 13 says `d` uses "the two rounded numbers on screen"; the arrow can contradict
the card it sits on.
Fix: pass the format to `trend` and use `shown_difference`/`shown_average` (keep `last` at
afronden 1). A crate and golden change: the user's OK first.

**M17. RTTI colours used as text fail the 4.5:1 contrast rule.** `[ask]` (Q6) Sources: 11 M1,
12b m11. Where: `ui/src/styles/tokens.css:59-62`, `ui/src/styles/toetsen.css:225-234`,
`ui/src/styles/overview-exam.css:74-85`, `ui/src/domain/rtti-names.ts:21-26` (`RTTI_HEX`),
`ui/src/overview/rtti-line.ts:173`, `ui/src/domain/rapport.ts:42-44`.
Evidence: on `--surface` light R 3.56, T1 3.06, T2 2.52, I 4.37; dark I 3.70. The same hex
table colours SVG text and the printed rapport.
Why: the category letters on every toets card are hard to read; a fix only in CSS misses the
SVG labels, and a fix in `RTTI_HEX` would change the rapport and its goldens.
Fix: `--rtti-*-text` tokens per theme for text; SVG text uses them; split print colours
(`RAPPORT_RTTI`, unchanged) from UI colours; `GRADE_GROUP_COLORS` built from `GRADE_BAR`.
Shades to be checked with the user.

**M18. The editor window bypasses the tokens and ignores the teacher's theme and accent.**
`[ask]` (Q6) Sources: 11 M2, 11 SoS. Where: `ui/src/editor.css` (135 raw hex values, e.g.
`:30-31`, `:327-331`), `ui/src/pdf-viewer.css` (19), `ui/src/editor-init.ts` (no `theme.ts`
call); `editor/ai/dom.ts:102-114` (own provider colours, 12b m11).
Evidence: nothing sets `data-theme`/`data-accent` in the editor document; off-palette values
(`#4a90d9`, `#2c3e50`, `#2560bf`). Recorded in STATE as a known gap.
Why: the largest theme hole left for 1.0; hand-copied values drift from the tokens.
Fix: step 1, raw values to tokens (safe alone); step 2, apply the user's look in the editor
window. Scope is the user's choice.

### Minors

**m1. A restore recreates a file deleted since the check; for a user, an account without a
PIN.** `[fix]` Sources: 05 m1. Where: `crates/maatwerk-core/src/snapshots.rs:655-689`.
Evidence: with `on_disk` `None` the snapshot copy is written and `KEPT_USER_FIELDS` removes
`pinHash`. Why: reopens the account claim review 41b m1 closed (admin only). Fix: refuse with
`not_found` when the file is gone; test.

**m2. Key restore accepts any cached key when no name can be checked.** `[fix]` Sources:
02 m1. Where: `crates/maatwerk-core/src/storage/key_copies.rs:147-158`, `:48-55`, `:76-118`.
Evidence: `!seen` returns true, the first cached key of any school fits and is written to both
key copies. Why: a foreign key overwrites the second copy. Fix: refuse when nothing can be
checked; prefer the cache entry named by `schoolId`; never write the copy unchecked.

**m3. The atomic write is not durable; its in-place fallback leaves encrypted files
"tampered".** `[fix]` Sources: 02 m3. Where: `crates/maatwerk-core/src/storage/atomic.rs:46-54`,
`:102-107`. Evidence: no `sync_all` before the rename; after six sharing errors an in-place
`fs::write`. Why: a torn encrypted file is read-only for every PC until restored. Fix:
`sync_all` the temp file; no in-place fallback for encrypted paths; failure test.

**m4. The PIN-attempt counter does not survive a restart (55a.3 triage m1, decided).** `[fix]`
Sources: sec m1. Where: `crates/maatwerk-core/src/auth.rs:158` (`failures` in memory),
`:295-310`. Checked: still in memory only. Fix: keep the failure counter per user in local app
data across restarts (no idle logout, per the user).

**m5. The AI notice lacks the line that colleagues' opdrachten are untrusted (55a.3 triage m2,
decided).** `[fix]` Sources: sec m2. Where: `ui/src/modals/ai-notice.ts:12-22`, `:70-85`.
Checked: no such line. Fix: one Dutch line in the notice; web search and fetch stay on.

**m6. CSV export has no Excel formula guard (55a.3 triage n3, decided).** `[fix]` Sources:
sec n3, 07 SoS. Where: `ui/src/screens/scores/csv-export.ts:22` (`field` only quotes).
Fix: prefix text cells (not numbers) starting with `=`, `+`, `-`, `@` with `'`; unit test.

**m7. Student ids in the plain local logs (55a.3 triage n2, decided).** `[fix]` Sources: sec n2.
Where: `crates/maatwerk-core/src/storage/mod.rs:331`, `:347`, `:480`, `:554` (logical paths in
`tracing::warn!`). Checked: unchanged. Fix: log the physical (encrypted) name or a hash for
paths under student-bearing folders.

**m8. Key custody is only half written down (55a.3 triage n4, decided).** `[fix]` Sources:
sec n4. Where: `docs/release.md:32-33`. Checked: "kept outside GitHub (the maintainer's
password manager)" and the lost/leaked consequences are there (since `446d92b`); who holds a
second copy, who may build releases, and the rotation steps are not. Fix: add those three
points.

**m9. Logout teardown is spread over four places and misses the store's active user.** `[fix]`
Sources: 12b m12, 06 m5, 08 m2, 08 m4, 10 m5. Where: `ui/src/shell/user-badge.ts:124-145`
(`logOut`), `src-tauri/src/auth.rs:195-201`, `src-tauri/src/editor.rs:254`,
`ui/src/presence.ts:84-94`, `ui/src/screens/login/login.ts:354-377`.
Evidence: `Store.setActiveUser` is never reset; persistent toasts (with a student name)
survive; the backend keeps editor sessions, AI runs and `Picked` tokens; a refused
`editor_open` closes the open editor first; presence refills after a logout during start-up;
a failed login step leaves a half session. Why: on a shared PC the next teacher sees and acts
for the previous one. Fix: one `endSession()` used by logout and a failed login
(`setActiveUser(null)`, clear persistent toasts, `Presence.stop()` with a generation check,
`setLeaveGuard(null)`, backend logout closes editors, AI turns and `Picked`); `editor_open`
checks before closing.

**m10. Multi-step writes have no common order or undo.** `[fix]` Sources: 12b m10, 09 m1,
09 m2 (order part), 09 m5, 09 m6, 03 m5. Where: `ui/src/modals/obs-variants.ts:41-42` (before
the exam save), `po-groepen.ts:415-426`, `foto-wijzigen.ts:64-79`, `opdracht-edit.ts:215-230`,
`crates/maatwerk-core/src/opdracht_images.rs:200-205`, `ui/src/modals/groep-edit.ts:476-494`.
Why: a refusal half-way leaves widened observaties, an orphan opdracht folder, a deleted image
or a changed photo. Fix: write the rule once (record first, side files second, compensate on
failure, destructive steps last, as `store/opdrachten.ts:65-69` and `undoPhoto` do) and apply
it to the six sites.

**m11. The store treats a failed refresh as a deleted file.** `[fix]` Sources: 06 m4. Where:
`ui/src/store/external.ts:152-157`, `:188-189`, `ui/src/store/cache.ts:120-122`. Evidence: a
`changed` event whose file cannot be read caches `null`; exams and groups vanish from lists,
`school.json` becomes `{}`. Fix: on a read error for added/changed, `invalidate` instead.

**m12. The rights rules live in four implementations.** `[fix]` Sources: 12 m3, 06 m1, 06 m3,
05 SoS. Where: core `rights`, shell handlers (`src-tauri/src/data.rs:131-156`, `:162-178`,
`:191-215`, `ai/send.rs:118-140`), `ui/src/domain/rights.ts`, the mock. Also two admin checks
with different rules and codes (`commands.rs:72-79` role vs `auth.rs:453-461` flag). Fix: move
handler rules into core functions taking `Access`; one admin rule (the role) and one code
(`forbidden`); the UI copy only greys out; the mock runs the core's case table.

**m13. No command-level test of the session-checked class.** `[fix]` Sources: 06 m6. Where:
`src-tauri/src/command_tests.rs` (21 of 112 commands, none of the 29 `SESSION_CHECKED`). Fix:
table-driven test: no login, other vak, admin per command.

**m14. "Is this id a number or text" is decided in five places with two answers.** `[fix]`
Sources: 12 m4, 05 n3, 07 m1. Where: `numbers/load.rs:42-48`, `locks.rs:202`,
`rights/scores.rs:170-173`, `ui/src/domain/rights.ts:81-82`, `:110-113`,
`ui/src/domain/rights.test.ts:138-141`. Fix: one core `ids` helper (text only, as 0.47
decided); the UI follows, flip the test, drop the stale comment; merge the duplicate `text`
helpers.

**m15. Eight "one path segment" checks with different rules and codes.** `[fix]` Sources:
12 m5. Where: `paths.rs:82` and six local copies (`ai/workspace.rs:87`,
`opdracht_images.rs:97`, `berichten/ids.rs:42`, `copy_to_sectie/share.rs:48`,
`presence.rs:138`, `vault/mod.rs:328`, `outputs.rs:195`). Fix: `paths::Segment::parse` plus an
id-alphabet variant; the copies call them.

**m16. `observatie_usage` reports complete when files were skipped.** `[fix]` Sources: 02 m4,
05 SoS. Where: `crates/maatwerk-core/src/locks/usage.rs:75`, `:94`. Why: the UI offers to
narrow or delete a used observatie (fail-closed rule of decision 217). Fix: count skipped
files; `complete = false` when any was skipped.

**m17. Renders given up on after 120 s pile up without a limit.** `[fix]` Sources: 03 m1.
Where: `crates/maatwerk-core/src/typst_svc/compile.rs:123-154`. Evidence: each time-out leaves
a thread at full CPU; the Opdrachten preview and the AI preview trigger it without a print.
Fix: count live render threads, refuse above a small cap with a message; say so in the
time-out text.

**m18. Three time-limit helpers; the older one reports a panic as a time-out.** `[fix]`
Sources: 03 m4. Where: `crates/maatwerk-core/src/assignment.rs:293-331`, `compile.rs:123`.
Fix: one helper that re-raises panics, used by all three (so m17's cap covers the AI check).

**m19. The render time-out message has two runs of ten spaces.** `[fix]` Sources: 03 m2.
Where: `crates/maatwerk-core/src/typst_svc/compile.rs:93`. Fix: restore the `\` continuations;
assert the whole message.

**m20. A read-only session sees an unchanged old `lib.typ` as "changed by the teacher".**
`[fix]` Sources: 03 m7. Where: `crates/maatwerk-core/src/typst_svc/project.rs:190-202`. Fix: a
separate `OldRelease` state or a text that does not claim a teacher change; test.

**m21. AI error paths lose the turn; `NotFound` leaves an unanswered message.** `[fix]`
Sources: 04 m6. Where: `crates/maatwerk-core/src/ai/turn.rs:323`, `:348`, `:186-197`. Fix:
save the conversation with a failed summary before returning; a short answer for `NotFound`.

**m22. The next AI message removes the backups "Ongedaan maken" needs.** `[fix]` Sources:
04 m7. Where: `crates/maatwerk-core/src/ai/workspace.rs:286-287`. Fix: keep `undo/` outside
the per-turn folder, or warn while images are pending.

**m23. An AI fix round for a CLI without resume drops the rules.** `[fix]` Sources: 04 m10.
Where: `crates/maatwerk-core/src/ai/turn.rs:330-336`. Fix: append the errors to the full
request when `!can_resume`.

**m24. Codex: `{images}` before `{prompt}` lets `-i` swallow the prompt.** `[fix]` Sources:
04 m2. Where: `crates/maatwerk-core/src/ai/provider/presets.rs:367-368`, `:410`. Fix: prompt
first or `--`; verify against the real CLI.

**m25. The AI probe timeout covers the process, not its pipes.** `[fix]` Sources: 04 m3.
Where: `crates/maatwerk-core/src/ai/run.rs:390-417`. Fix: read with a deadline; probes in a
job object on Windows.

**m26. More than 300 AI steps grow the last step's output without bound.** `[fix]` Sources:
04 m1. Where: `crates/maatwerk-core/src/ai/history.rs:46-68`. Fix: drop `StepOutput` after a
dropped `Step`, or cap one step's output.

**m27. The AI reads the opdracht itself around the storage layer.** `[fix]` Sources: 04 m5,
04 SoS. Where: `src-tauri/src/ai/send.rs:99-100`,
`crates/maatwerk-core/src/ai/workspace.rs:292-299`, `ai/workspace/images.rs:198-221`. Fix:
pass a `DataDir::resolve`d folder or read through `Storage` with `RelPath`s.

**m28. The school's AI switch fails open on a read error.** `[ask]` (Q7) Sources: 04 m4, 12b
(UI twin). Where: `crates/maatwerk-core/src/ai/school.rs:255-262`,
`ui/src/shell/user-badge.ts:194`. Evidence: any read error is "no settings", which allows. Fix:
the user's choice; core and UI change together.

**m29. The OS watch is restarted every minute on every platform.** `[fix]` Sources: 04 m8.
Where: `crates/maatwerk-core/src/watcher/mod.rs:331-335`. Fix: refresh on Windows only.

**m30. The berichten scan grows with every message, on every PC.** `[fix]` Sources: 04 m9.
Where: `crates/maatwerk-core/src/berichten/ops.rs:498-522`, `berichten/access.rs:285-319`.
Fix: read `school.json` and the role once per listing; cache messages per thread by listing.

**m31. A new 1.0 folder has no `minAppVersion` floor.** `[ask]` (Q8) Sources: 05 m3. Where:
`crates/maatwerk-core/src/storage/mod.rs:775-810`, `rubrics.rs:385-388`. Evidence: normalised
folders have 0.47.0, a new folder nothing; the raises to 0.12-0.40 cost a `school.json` read
per matching save. A data-format rule (decision 5).

**m32. Gegevenscontrole does not check `n_term` or `max_points`.** `[fix]` Sources: 05 m4.
Where: `crates/maatwerk-core/src/validate.rs:1141-1213`. Fix: warn on a non-finite `n_term` or
one outside 0-3, and on a missing, negative or non-numeric `max_points`.

**m33. Validate prints whole JSON values in two messages.** `[fix]` Sources: 05 m5. Where:
`validate.rs:868`, `:1377`. Fix: `brief(..)`.

**m34. Edit-lock guards rescan every score file several times under the commit lock.** `[fix]`
Sources: 02 m5. Where: `crates/maatwerk-core/src/locks.rs:587-605`, `:470-480`, `:536-553`.
Fix: read `score_records` once per guard call.

**m35. Temp files are listed as real files in plain folders.** `[fix]` Sources: 02 m6. Where:
`crates/maatwerk-core/src/storage/atomic.rs:172-177`, `storage/codec.rs:215-220`. Fix: temp
names are `Entry::Foreign`.

**m36. Hand-edited grade inputs: a diagnostic test with a weging counts; an override outside
1-10 counts.** `[ask]` (Q2) Sources: 01 m2, 01 m7, 07 n2. Where:
`crates/maatwerk-grades/src/model.rs:131-167` (no `diagnostic`), `validate.rs:1077-1088`
(warns "telt niet mee"), `crates/maatwerk-grades/src/grade.rs:215`,
`ui/src/domain/scoregrid.ts:60-64`. Crate change.

**m37. A resit of a resit (or a self-parent) is dropped from the year average but counted for
the SE.** `[ask]` (Q3) Sources: 01 m3. Where: `crates/maatwerk-grades/src/attempts.rs:29-63`,
`:126-129`. Fix: resolve the root with a cycle guard in one helper; validate reports chains.

**m38. `histogram` can panic through the WASM interface.** `[ask]` (Q3) Sources: 01 m4. Where:
`crates/maatwerk-grades/src/stats.rs:55-63`, `crates/maatwerk-grades-wasm/src/lib.rs:180-183`,
`:274`. Fix: an enum or an error for other steps; smoke-test case.

**m39. `se_average` may take the weight from a same-id test of another year.** `[ask]` (Q3)
Sources: 01 m8. Where: `crates/maatwerk-grades/src/averages.rs:42-51`. Fix: no fallback.

**m40. `resolve_best_attempts` and `se_average` are quadratic with allocations.** `[ask]` (Q3)
Sources: 01 m10. Where: `crates/maatwerk-grades/src/attempts.rs:130-152`, `averages.rs:43`.
Fix: compute keys and grades once, group with a map.

**m41. The WASM `alloc` can return null.** `[fix]` Sources: 01 m5. Where:
`crates/maatwerk-grades-wasm/src/abi.rs:17-20`. Fix: `handle_alloc_error` on null;
`#![deny(unsafe_code)]` with an allow on `mod abi`. (The wasm crate holds no rules.)

**m42. `maatwerk-cli stats` has its own loader that disagrees with the app.** `[fix]` Sources:
01 m1. Where: `crates/maatwerk-cli/src/stats.rs:121-229`, `:317-319`. Fix: build it on
`vak_numbers`, or drop it for `numbers`.

**m43. Read-only CLI commands create the data folder on a mistyped path.** `[fix]` Sources:
01 m6. Where: `crates/maatwerk-core/src/paths.rs:139` via `stats.rs:54`, `rubric.rs:107`,
`data.rs:84`, `render_serve.rs:37`. Fix: refuse a path that is not an existing directory.

**m44. CLI output prints data text without escaping control characters.** `[fix]` Sources:
01 m9. Where: `crates/maatwerk-cli/src/rubric.rs:123-149`, `assignment.rs:135-173`. Fix:
`plain()`.

**m45. `tools/notices/generate.mjs` breaks on a path with spaces or non-ASCII.** `[fix]`
Sources: 01 m11. Where: `tools/notices/generate.mjs:15`. Fix: `fileURLToPath`.

**m46. The toets rapport leaves out students whose stamklas does not start with a digit.**
`[ask]` (Q5) Sources: 07 m2. Where: `ui/src/domain/rapport.ts:367-369`,
`ui/src/domain/ids.ts:33-36`, `modals/profile/data.ts:105`, `:146`. Reference behaviour
(`rapport.js:190`), not in `quirks.md`; a fix changes rapport output.

**m47. Two rules for "this opdracht belongs to vak X".** `[fix]` Sources: 07 m3. Where:
`ui/src/domain/opdrachten.ts:44-48`, `ui/src/domain/vakken.ts:38-44`. Fix: build
`opdrachtFitsVak` on `vakkenFit`; one variant list.

**m48. The group import merges names that differ only in non-ASCII characters.** `[fix]`
Sources: 07 m4. Where: `ui/src/domain/groups.ts:270-294`. Fix: fold diacritics, keep `\p{L}`,
fresh id for an empty key.

**m49. Student order depends on the OS locale and differs per screen.** `[fix]` Sources:
07 m5, 12b n8. Where: `ui/src/domain/ids.ts:43-47` (sorts the shared students file),
`cohorts.ts:92-99`, `po.ts:110-122`, `rapport.ts:412-416`, `opdrachten.ts:282-291`,
`modals/group-overview/index.ts:142-143`, `opdrachten-genereren/lists.ts:216-222`. Fix: one
`compareStudents` with `'nl'`, one `compareNames`.

**m50. The Toetsen, Leerlingen and Groepen filter rules live untested in the screens.** `[fix]`
Sources: 08 m5. Where: `ui/src/screens/toetsen.ts:202-259`, `leerlingen.ts:87-129`,
`groepen.ts:92-129`. Fix: pure `*/filter.ts` modules with tests.

**m51. The exam warnings re-read every student's scores per exam on every list draw.** `[fix]`
Sources: 08 m6. Where: `ui/src/screens/toetsen.ts:99-124`, `:408`. Fix: counts from
`vakNumbers`, or cache per `Store.generation()`.

**m52. The PIN panel detects "set on another PC" by a substring.** `[fix]` Sources: 08 m7.
Where: `ui/src/screens/login/pin-panel.ts:122`. Fix: an error code or a `PinCheck` outcome.

**m53. Toets bewerken on an exam that is gone throws.** `[fix]` Sources: 09 m4. Where:
`ui/src/modals/toets-edit.ts:84-85`. Fix: return early; `structuredClone`.

**m54. Text typed while an editor tab loads for the first time is lost.** `[fix]` Sources:
10 m1. Where: `ui/src/editor/files.ts:100-115`. Fix: store the outgoing state after the await.

**m55. An AI apply over two files can stop half-way.** `[fix]` Sources: 10 m2. Where:
`ui/src/editor/ai/applier.ts:89-96`, `:116-120`. Fix: check every file first, or roll back.

**m56. The PDF viewer relies on `scrollend` and can render one canvas twice.** `[fix]`
Sources: 10 m3. Where: `ui/src/pdf-viewer.ts:161-177`, `:91-121`, `:130`. Fix: end
navigation on a timer too; a per-page sequence number.

**m57. The preview's Berichten drawer is not closed when the panel is removed.** `[fix]`
Sources: 10 m4. Where: `ui/src/components/preview-panel/panel.ts:519-527`. Fix:
`this.drawer.close()`.

**m58. The editor window's two dialogs lack the shared dialog's keyboard handling.** `[fix]`
Sources: 12b m13, 10 n3. Where: `ui/editor.html:383-397`, `ui/src/editor/layout-files.ts:93-110`,
`ui/src/editor/ai/review.ts:37`, `:100-115`, `:557-560`. Fix: open both through `openDialog`,
or at least Escape, focus-in, Tab trap and focus return; close the old review with `close()`.

**m59. Public API wider than its users, and no tool catches it.** `[fix]` Sources: 12 m1,
02 n1, 03 n1, 04 n2, 05 n1, 06 m2, 07 n3, 08 n1, 09 n1, 10 n2, 12 n5. Where:
`crates/maatwerk-core/src/lib.rs` (every module `pub mod`); dead UI exports listed in 12 m1;
three commands without a caller (`ensure_dir`, which lets a docent create folders anywhere but
`berichten/`, `read_text_file`, `ai_presets`, 06 m2). Fix: `pub(crate) mod` and
`#![warn(unreachable_pub)]`; `knip` in CI; delete the dead functions and the three commands
(Rust, `api.ts`, `tauri-api.ts`, mock, classification lists, bindings), but keep
`requestCloseModal` until M8 is built.

**m60. Docs drift: removed migration, Typst 0.14, platforms, module lists.** `[fix]` Sources:
12 m2, 12 n3, 01 n2, 01 n5, 02 n2, 03 m6, 05 n2, 05 SoS, 10 n7. Where: `README.md:4`, `:11`,
`:24-25`, `:103-113`; `THIRD_PARTY_LICENSES.md:20`, `:29`, `:86-89`; `docs/architecture.md`;
`docs/reference/data-files-v2.md:8`, `data-files-v3.md:52`; ADR-0009 `:76-78`, ADR-0002
`:162-164` (and the 120 s print limit, undocumented); `CLAUDE.md:38`; `docs/release.md:3-5`;
`naming-map.md`; `crates/maatwerk-cli/Cargo.toml`; `tools/perf/*.mjs`; `ui/src/main.ts:17`;
module docs (`auth.rs:7-8`, `machine.rs:3`, `snapshots.rs:444`, `devtools.rs:5`);
`base32.rs:7-8` promises unique names but `decode` accepts either case (fix the code or the
doc). Fix: one docs sweep.

**m61. Time-dependent tests.** `[fix]` Sources: 12 m6, 03 m8. Where:
`typst_svc/editor.rs:1424`, `watcher/tests.rs:568-648`, `typst_svc/compile.rs:222-255`,
`ui/src/services/quit-guard.test.ts:69-71`, `ui/src/utils/one-at-a-time.test.ts:15`, 7
`waitForTimeout` in CI e2e specs. Fix: the `started` channel pattern; an injectable render
limit with a looping-Typst test (200 ms); fake timers; positive markers in e2e.

**m62. Policy checks are narrower than the rules they guard.** `[fix]` Sources: 12 m8, 08 n4,
12b n9. Where: `.github/workflows/ci.yml` (Tauri check skips `maatwerk-grades-wasm` and
`maatwerk-cli`; no `npm audit`), `ui/eslint.config.js` (restricts only `src/domain`),
`tools/check-spdx.sh` (no `.hbs`, `.ps1`, `.py`). Shell, screens and components import each
other both ways. Fix: widen the loop; `no-restricted-imports` for `@tauri-apps/*` outside
`bridge`, for `editor/` and `components/`; widen the SPDX pattern; `npm audit --omit=dev` step.

**m63. About 30 dead CSS selectors.** `[fix]` Sources: 11 m1. Where: `ui/src/style.css:488-630`,
`ui/src/styles/beheer.css` and the "Dead rules" table of chunk 11. Fix: delete; check dark and
geel by hand (CI compares the light look only).

**m64. One selector's rules split across files.** `[fix]` Sources: 11 m2. Where:
`beheer.css:211` vs `instellingen.css:96` and six more pairs. Fix: merge into the owning file.

**m65. `!important` used to win specificity fights.** `[fix]` Sources: 11 m3. Where:
`style.css:462-465`, `:480-484`, `:691-693`, `:854`, `overview.css:87-88`, `toetsen.css:604`.
Fix: a size modifier on `.tog-btn`.

**m66. Raw colours that duplicate a token and miss its dark value.** `[fix]` Sources: 11 m4.
Where: `filter-sidebar.css:269`, `:311`, `login.css:276`, `:586-592`, `po-grade.css:339`,
`editor-ai-review.css:19`, `editor-ai-composer.css:207`. Fix: use the tokens.

**m67. Two spinners and a slide-in ignore reduced motion.** `[fix]` Sources: 11 m5. Where:
`style.css:420`, `:898`, `editor-ai-run.css:22`. Fix: as `busy-overlay.css:36`.

**m68. A keyboard focus ring removed without replacement.** `[fix]` Sources: 11 m6. Where:
`ui/src/editor.css:937-942`. Fix: `:focus-visible` inset ring.

**m69. No z-index scale; dropdowns sit above the busy overlay.** `[fix]` Sources: 11 m7.
Where: `style.css:1239`, `styles/menu.css:7`, `editor.css:631`, `:1027`. Fix: `--z-*` tokens.

**m70. Eight light accent text colours fall under 4.5:1 on `--bg`.** `[fix]` Sources: 11 m8.
Where: `ui/src/styles/tokens.css` (accent text shades). Fix: find the rules that put
`--accent-text` on `--bg`, or darken the eight shades slightly.

### Nits

- **n1.** Grade crate tidiness: `grade.rs:180` always-true condition; `rapport.rs:151-160`
  `advice_bracket` with max 0 returns `Hoog`; `rubric.rs:410` accepts values within 1e-6 of a
  tenth. `[ask]` (Q3, crate change) Sources: 01 n1, 01 n7.
- **n2.** `tools/numbers-golden.mjs:35` deletes the golden before the build, no cleanup on
  failure; `target/debug` hard-coded. `[fix]` Sources: 01 n3.
- **n3.** `tools/fixtures/generate.mjs:716-717` comment wrong; fix the comment. `[fix]`
  Sources: 01 n4.
- **n4.** `tools/notices/generate.mjs:57`, `:61` duplicate comment; `localeCompare` order
  depends on the locale under `--check`. `[fix]` Sources: 01 n6.
- **n5.** `check_folder` runs twice per open (`storage/mod.rs:227-228`). `[fix]` Sources: 02 n3.
- **n6.** `Vault::open_with_cap` reserves four times the body (`vault/mod.rs:256`). `[fix]`
  Sources: 02 n4.
- **n7.** `Storage::delete` has no sharing retry (`storage/mod.rs:716`). `[fix]` Sources: 02 n5.
- **n8.** `ensure_dir` ignores `minAppVersion` (`storage/mod.rs:742-750`). `[fix]` Sources:
  02 n6.
- **n9.** Each score save decrypts the year's groups of every vak (`rights/scores.rs:384-399`).
  `[after-1.0]`: the chunk calls it milliseconds on a local copy, worth acting on only if
  saves feel slow on a network share. Sources: 02 n7.
- **n10.** A very wide image makes a very large thumbnail (`opdracht_images.rs:405-410`).
  `[fix]` Sources: 03 n3.
- **n11.** `vragen` accepts infinite or NaN punten (`vragen.rs:141`). `[fix]` Sources: 03 n4.
- **n12.** `name_eval_field` evicts the editor cache per text (`rapport.rs:303-321`). `[fix]`
  Sources: 03 n5.
- **n13.** `with_extension` for a file without extension (`assignment.rs:408-411`). `[fix]`
  Sources: 03 n6.
- **n14.** `plain_mode_note` runs per batch job, not per opdracht (`render.rs:339-345`). `[fix]`
  Sources: 03 SoS.
- **n15.** Dead `Interrupt::TimedOut` arm (`ai/turn.rs:356-367`). `[fix]` Sources: 04 n1.
- **n16.** An over-long CLI line is still read whole (`ai/run.rs:366-370`). `[fix]` Sources:
  04 n3.
- **n17.** CRLF rewrite gives one hunk; image `new` flag ignores stem (`ai/diff.rs:530-597`).
  `[fix]` Sources: 04 n4.
- **n18.** A failed write of `proposal.json` is ignored (`ai/turn.rs:370`). `[fix]` Sources:
  04 n5.
- **n19.** `looks_like_auth` matches `401` anywhere (`ai/events.rs:366-387`). `[fix]` Sources:
  04 n6.
- **n20.** `Modify(Metadata)` events can mark an unchanged file changed (`watcher/mod.rs:393-400`).
  `[fix]` Sources: 04 n7.
- **n21.** `IGNORED_DIRS` compared case-sensitively (`watcher/engine.rs:42-46`). `[fix]`
  Sources: 04 n8.
- **n22.** Decision 54 (no student data in opdracht metadata) rests on the UI
  (`ai/workspace/context.rs:42-49`); whitelist in the core. `[fix]` Sources: 04 n9.
- **n23.** A claim from a PC whose clock is ahead blocks snapshots (`snapshots.rs:347`). `[fix]`
  Sources: 05 n4.
- **n24.** Wiskunde variants keyed by exam id across years (`numbers/compute.rs:363-377`).
  `[fix]` Sources: 05 n5.
- **n25.** A tampered `opdracht.json` loses its versie letter (`versies.rs:143`). `[fix]`
  Sources: 05 n6.
- **n26.** Validate skips non-UTF-8 names and does not check `instellingen.json`. `[fix]`
  Sources: 05 n7.
- **n27.** Rubric usage and the rubric guard disagree across vakken (`rubrics.rs:127-200`).
  `[fix]` Sources: 05 n8.
- **n28.** `error.rs:61` doc says English; the codes test omits `Tampered` and `KeyFile`. `[fix]`
  Sources: 06 n1.
- **n29.** The start error names `%LOCALAPPDATA%` and WebView2 on every platform
  (`start_error.rs:19-29`). `[fix]` Sources: 06 n2.
- **n30.** The berichten `seen` mutex is held over the disk walk (`berichten.rs:133-237`).
  `[fix]` Sources: 06 n3.
- **n31.** `ai_open_syllabus_folder` on the async runtime; `ai_save_context` not atomic
  (`ai.rs:328`, `:356-361`). `[fix]` Sources: 06 n4.
- **n32.** `write_text_file` still accepts a blind write (`commands.rs:446`; caller
  `modals/editor.ts:270`). `[fix]` Sources: 06 n5, 06 SoS.
- **n33.** `writeQueues` keeps one promise per path for the session (`store/io.ts:20`). `[fix]`
  Sources: 06 n6.
- **n34.** `saveLastSession`/`saveFilterState` not serialised (`store/users.ts:182-216`).
  `[fix]` Sources: 06 n7.
- **n35.** Misplaced doc comments: `mock-api.ts:424-425`, `domain/rapport.ts:163-168`. `[fix]`
  Sources: 06 n8, 07 n4.
- **n36.** `berichten_threads`/`berichten_thread` classified under `WRITE_RULES`. `[fix]`
  Sources: 06 n9.
- **n37.** `cascadeStructure` clamps to 14 for a 10-entry table
  (`question-structure.ts:91`, `:94`). `[fix]` Sources: 07 n5.
- **n38.** Seven id generators, two without randomness (`rubric.ts:168-172`, `po.ts:139-144`,
  `opdracht-edit.ts:215`, ...). `[fix]` Sources: 07 n6, 12b n6.
- **n39.** `po-rapport.ts` calls `coreCall('calcResults')` directly and builds HTML in
  `domain/`. `[fix]` Sources: 07 n9 (layering part).
- **n40.** Small UI edge cases: future message dates, `idle.ts` `done` on a throw,
  `afbeeldingen/.png` stem, `JSON.stringify` comparison (`berichten.ts:139-146`,
  `idle.ts:101-109`, `rights.ts:343-344`, `:429-436`). `[fix]` Sources: 07 n10.
- **n41.** `rights/scores.rs` compares `7` and `7.0` as different, the TS rule as equal; add a
  Rust test and align. `[fix]` Sources: 07 SoS.
- **n42.** `leerlingen.ts:288-292` comment says "any loaded year". `[fix]` Sources: 08 n2.
- **n43.** `rubrics.ts:143-147` fails open when `rubricUsage()` fails. `[fix]` Sources: 08 n3.
- **n44.** PO delete reason via `.replaceAll('toets', 'PO')` (`exam-menu.ts:133`). `[fix]`
  Sources: 08 n5.
- **n45.** Score cell menu not reachable by keyboard (`scores/cell-menu.ts:15-56`). `[fix]`
  Sources: 08 n6.
- **n46.** Linear lookups per member and student (`groepen.ts:138-149`,
  `leerlingen.ts:288-290`). `[fix]` Sources: 08 n7.
- **n47.** `ResizeObserver`s never disconnected (`instellingen.ts:98`,
  `group-overview/index.ts:237`). `[fix]` Sources: 08 n8, 09 n8.
- **n48.** `openEditor` imported twice (`opdracht-edit.ts:16`, `:21`). `[fix]` Sources: 09 n2.
- **n49.** Points rounded in the UI: `Math.round(n * 100) / 100` and `Math.ceil(max / 2)`
  (`opdrachten-genereren/index.ts:169`, `:241`), punten sums to hundredths
  (`editor-live.ts:280`). Punten, not grades. `[ask]` (Q4) Sources: 09 n3, 10 summary.
- **n50.** Kopieer naar shows nothing when nothing was copied (`kopieer-naar.ts:161-165`).
  `[fix]` Sources: 09 n5.
- **n51.** PO bewerken for a family offers Opslaan with every field disabled
  (`po-gegevens.ts:105-112`). `[fix]` Sources: 09 n6.
- **n52.** Code after an `await` closes "the current modal" instead of its own dialog (eleven
  sites, `09 n7`). `[fix]` Sources: 09 n7.
- **n53.** `editor/status.ts:129-130` writes text into `innerHTML`. `[fix]` Sources: 10 n1.
- **n54.** An image counts as used by stem substring (`ai/applier.ts:136`). `[fix]` Sources:
  10 n4.
- **n55.** `thread.ts` `load()` has no sequence check (`:164-197`). `[fix]` Sources: 10 n5.
- **n56.** Opening a second CustomSelect leaves both open (`custom-select.ts:87-93`). `[fix]`
  Sources: 10 n6.
- **n57.** CSS token hygiene: unused `--tree-line`, `--fs-title`; undefined `--presence-ring`;
  fallbacks that mask a broken import (`avatar.css`, `photo-crop.css`). `[fix]` Sources: 11 n1,
  11 n2, 11 n5.
- **n58.** Unused avatar variants `--56`, `--64`, `--ring-none` (`avatar.css:51-80`). `[fix]`
  Sources: 11 n3.
- **n59.** Dark leerling chip border equals its fill (`berichten.css:24-25`). `[fix]` Sources:
  11 n4.
- **n60.** Decimal-comma formatting and parsing written many times (`format.ts`,
  `po-grading.ts:64`, `:219-222`, `rapport.ts:159`, `rubric-editor.ts:69-74`, CLI and crate
  `to_string`); `Number()` accepts `0x1F`, `1e1`. `[fix]` Sources: 12 n1, 07 n1, 07 n7, 09 n4.
- **n61.** Copied helpers and tables: `byId` in six files, four DOM builders, vak name tables,
  month names, `esc`, clipboard copy, 48 inline plurals. `[fix]` Sources: 12 n2, 07 n8, 07 n9
  (`esc`), 12b n7.
- **n62.** 144 Rust lines and about 320 TS lines over 100 columns. `[after-1.0]`: pass 1 judged
  a sweep not worth it before 1.0 (rustfmt and Prettier leave them); fix the ones touched by
  other fixes. Sources: 12 n4, 03 n2, 04 n10.

## Fix list for 55b

Ordered by risk and dependency. Sizes: S (under half a day), M (about a day), L (more).

1. **Login form listeners.** B1, m52. `screens/login/`. S.
2. **First use of a syncing folder.** M1, M2, m2. `storage/mod.rs`, `key_copies.rs`,
   `state.rs`, `choose-folder.ts`. M.
3. **Core crash and restore paths.** M3, M4, m1. `rights.rs`, `rubrics.rs`, `snapshots.rs`. S.
4. **55a.3 triage m1: PIN counter across restarts.** m4. `auth.rs`, local app data. S.
5. **55a.3 triage m2: AI notice line.** m5. `modals/ai-notice.ts`. S.
6. **55a.3 triage n1: Linux target, notices for all platforms.** M14 (with m45, n4).
   `deny.toml`, `tools/notices/`, regenerate. S-M.
7. **55a.3 triage n2: no student ids in plain logs.** m7. `storage/mod.rs`. S.
8. **55a.3 triage n3: CSV formula guard.** m6. `screens/scores/csv-export.ts`. S.
9. **55a.3 triage n4: key custody.** m8. `docs/release.md`. S.
10. **Editor save path.** M6, M7, m54, m55. `editor/save.ts`, `files.ts`, `status.ts`,
    `ai/applier.ts`. M.
11. **Unsaved-work registry and logout teardown.** M8, m9 (needs 10). `services/quit-guard.ts`,
    `components/dialog.ts`, `shell/`, `modals/editor.ts`, four forms, `src-tauri/src/auth.rs`,
    `editor.rs`. M-L.
12. **Save helper and Dutch messages.** M9, n50, n51, n52. `components/button.ts`,
    `bridge/errors.ts`, the listed modals and screens. M.
13. **Stale-snapshot writes and write order.** M5 (after Q5), m10, m53. `groep-edit.ts`,
    `groep-import.ts`, `store/groups.ts`, `obs-variants.ts`, `po-groepen.ts`,
    `foto-wijzigen.ts`, `opdracht-edit.ts`, `opdracht_images.rs`. M.
14. **Exam overview refresh.** M10. `modals/exam-overview/`. S.
15. **Storage robustness and read cap.** M13, m3, m16, m34, m35, n5-n8. `storage/`, `locks/`,
    `typst_svc/world.rs`, `opdracht_images.rs`, `validate.rs`, `snapshots.rs`, `clippy.toml`.
    L.
16. **Rights in the core, mock parity.** M11, M12, m12, m13, m14, m11, n36, n41. `src-tauri`
    (`lib.rs`, `data.rs`, `commands.rs`), core `rights`, `ui/src/domain/rights.ts`,
    `bridge/mock/` (split `mock-api.ts` first), `store/external.ts`. L.
17. **AI turn.** M15, m21-m27, m28 (after Q7), n15-n19, n22, n31. `crates/maatwerk-core/src/ai/`,
    `src-tauri/src/ai/`. M.
18. **Typst render limits.** m17-m20, n10-n14. `typst_svc/`, `assignment.rs`. M.
19. **Grade crate (after Q1-Q3).** M16, m36-m40, n1, and m41 (wasm, no OK needed). Regenerate
    the step-47 golden if Q1 is A. `maatwerk-grades`, `-wasm`, `numbers/compute.rs`,
    `validate.rs`. M.
20. **Validate, snapshots, data format (m31 after Q8).** m31, m32, m33, n23, n25-n27. S-M.
21. **CLI.** m42, m43, m44. `crates/maatwerk-cli/`. S-M.
22. **Watcher and berichten load.** m29, m30, n20, n21, n30. S-M.
23. **UI domain consistency (m46 after Q5).** m46-m49, n37-n40, n60, n61. `ui/src/domain/`,
    `utils/`. M.
24. **Screens.** m50, m51, n42-n47. `screens/toetsen.ts`, `leerlingen.ts`, `groepen.ts`. M.
25. **Editor window misc.** m56-m58, n53-n56, n48. `pdf-viewer.ts`, `preview-panel/`,
    `editor/`, `ui/editor.html`. M.
26. **Look (after Q6).** M17, M18, m63-m70, n57-n59. `styles/`, `style.css`, `editor.css`,
    `domain/rtti-names.ts`, `editor-init.ts`. L.
27. **Shell/store small.** n28, n29, n32-n35. S.
28. **Policy, dead code, docs.** m59 (after 11), m60, m62, n2, n3. M.
29. **Tests that depend on time.** m61. S-M.
30. **Points rounding (Q4).** n49: a comment, or crate helpers. S.

Not in 55b: n9 and n62 (`[after-1.0]`).

## Questions for the user

**Answered (user, 2026-12-14, MC):** the recommended option A for all eight, Q1-Q8; recorded as
decisions 221-228 in `PLAN-2.md` section 1. So M5, M16, M17 and M18 and the other `[ask]`
findings are now `[fix]`.

### Grade numbers

**Q1. Trend arrow under a non-default average format (M16).** The arrow compares the last
grade with the year average rounded to one decimal, while the card shows the average in the
school's Cijfergemiddelden format. Option A changes `maatwerk-grades::trend` and the step-47
golden.

- **A (aanbevolen) Compare with the shown average.** `d = last - shown average`;
  `Trend::average` becomes the shown value. The arrow always agrees with the card; under a1
  (default) nothing changes.
- **B Keep one decimal and document it.** No crate change; under a non-default format the
  arrow can contradict the card.

Worked examples (thresholds: |d| under 0,5 level, up to 1,0 slight, above 1,0 strong):

| Grades                       | Format               | Shown average | Today (B): d, arrow         | Option A: d, arrow     |
| ---------------------------- | -------------------- | ------------- | --------------------------- | ---------------------- |
| last 5,6; raw average 4,8    | afkappen 0           | 4             | 5,6 - 4,8 = 0,8 slightUp    | 5,6 - 4 = 1,6 strongUp |
| last 7,8; raw average 7,45   | afronden 0           | 7             | 7,8 - 7,5 = 0,3 level       | 7,8 - 7 = 0,8 slightUp |
| last 5,0; raw average 5,49   | afronden 0           | 5             | 5,0 - 5,5 = -0,5 slightDown | 5,0 - 5 = 0,0 level    |
| 6,0 (w1), 7,0 (w1), 8,0 (w2) | afronden 1 (default) | 7,3           | 8,0 - 7,3 = 0,7 slightUp    | same                   |

**Q2. Hand-edited grade inputs (m36): a diagnostic test with a weging, an override outside
1-10.** The app never writes these, but a hand-edited or older file can hold them.

- **A (aanbevolen) The crate skips diagnostic tests; validate warns on odd overrides.** The
  crate reads `diagnostic` and leaves such a test out of the averages and the trend; an
  override outside 1,0-10,0 still counts, but Gegevenscontrole warns. 6,0 (w1) + diagnostic 3,0
  (w1): today 4,5, then 6,0.
- **B Crate unchanged; fix the message.** Gegevenscontrole says a diagnostic test with a weging
  does count, and warns on odd overrides. 6,0 + diagnostic 3,0 stays 4,5.
- **C As A, and the crate also ignores an override outside 1-10.** It uses the computed grade
  instead: computed 6,5 with stored override 65, next to 6,0 (w1 each): today 35,5, then 6,3.

**Q3. Crate housekeeping (m37-m40, n1).** All are `maatwerk-grades` changes; only m37 and m39
change numbers, and only for data the app does not write.

- **A (aanbevolen) Approve all.** Resit chains join the root's family (m37), `histogram`
  refuses steps other than 0,5 and 1 (m38), no cross-year fallback in `se_average` (m39), the
  quadratic loops rewritten (m40), n1 tidied. Example m37: A 6,0 (w1), B resit of A 5,0, C
  resit of B 7,0, D 8,0 (w1): year average today (6,0 + 8,0) / 2 = 7,0 (C dropped), then
  (7,0 + 8,0) / 2 = 7,5. Example m39: an orphan resit 8,0 (own SE weight 1) whose parent id
  exists only in another year with SE weight 3, next to 6,0 (w1): SE today
  (6,0 + 3 x 8,0) / 4 = 7,5, then 7,0.
- **B Only the changes that move no number** (m38, m40, n1); record m37 and m39 in
  `quirks.md` and let Gegevenscontrole report resit chains.
- **C None before 1.0.** The histogram panic stays reachable through the WASM interface.

**Q4. Punten rounded in the UI (n49).** Opdrachten genereren rounds a typed threshold to
hundredths and defaults to half the maximum rounded up; the editor's Vragen panel shows punten
sums to hundredths. These are punten, not grades.

- **A (aanbevolen) Keep them in the UI as punten formatting.** Add a comment at each site and
  a sentence in CLAUDE.md that the grade-number rule covers grades, not punten. No numbers
  change.
- **B Move them into the crate.** `round2` for punten and a half-maximum helper, called through
  the WASM. A crate change; no numbers change (max 5 gives threshold 3 either way; 1,234
  gives 1,23).

### Reference behaviour

**Q5. Two reference behaviours that change data or output (M5, m46).** Groep bewerken
rewrites every group of the jaarlaag from the checkboxes drawn at open; the toets rapport (and
the profile and Groep bewerken) skips students whose stamklas does not start with a digit.

- **A (aanbevolen) Fix both and record them in `quirks.md`.** Groep bewerken writes only the
  columns the teacher changed, as a delta on the current members (Groepen importeren drops
  `force`); the rapport falls back to `student.jaarlaag` when the stamklas has no leading
  digit. No lost membership updates; schools with "H4a"-style stamklassen get full rapporten;
  digit-first stamklassen see no change.
- **B Fix Groep bewerken only.** Record the stamklas rule as a quirk; "H4a" rapporten stay
  empty.
- **C Record both as quirks, change nothing.** A colleague's membership change can still be
  undone silently.

### Look

**Q6. RTTI text contrast and the editor window's look (M17, M18).**

- **A (aanbevolen) Both.** Darker (light) and lighter (dark) `--rtti-*-text` shades for the
  letters and chart labels, fills unchanged, printed rapport colours split off and unchanged;
  `editor.css` and `pdf-viewer.css` on tokens, and the editor window follows the teacher's
  theme and accent. You see the shades before the commit; visual baselines change.
- **B RTTI text shades; editor on tokens but still light/blauw.** Smaller; the editor stays
  the one window without dark or accent.
- **C Neither before 1.0.** T2 letters stay at 2,5:1; both recorded as known limits.

### Behaviour choices

**Q7. The school's AI switch when its settings cannot be read (m28).**

- **A (aanbevolen) Fail closed on a read error.** Open only when the file is missing; the
  teacher sees "De AI-instellingen van de school konden niet gelezen worden". Core and user
  menu change together.
- **B Keep failing open.** As documented today: a locked or damaged file turns the assistant
  on for that PC while the error lasts.

**Q8. A `minAppVersion` floor for new folders (m31).** A data-format rule (decision 5).

- **A (aanbevolen) Write 0.47.0.** Seeding and `maatwerk-cli encrypt` write the floor
  normalised folders already have; raises below 0.47 short-circuit (one `school.json` read
  less per matching save). A pre-0.47 app refuses a new folder.
- **B Write this app's version (1.0.0).** Also blocks 0.47-0.99 apps from new folders.
- **C No change.** An old app may write pre-0.47 shapes into a new folder.

## Files over ~500 lines

Only files where a chunk recommends or allows a split. Line counts at HEAD (unchanged since
`d7a439a`).

| File                                           | Lines | From | Split worth it?                                                    |
| ---------------------------------------------- | ----: | ---- | ------------------------------------------------------------------ |
| `ui/src/bridge/mock/mock-api.ts`               |  2407 | 06   | Yes: rights guards and accounts/snapshots out, before M12          |
| `ui/src/style.css`                             |  1824 | 11   | Yes: shell, modal, toast, CustomSelect, RTTI uitleg to own files   |
| `crates/maatwerk-core/src/typst_svc/editor.rs` |  1557 | 03   | Yes: tests out, `LiveEditor` apart from `EditorSession`            |
| `crates/maatwerk-core/src/validate.rs`         |  1458 | 05   | Yes: place, exams, scores submodules                               |
| `ui/e2e/toetsen.spec.ts`                       |  1187 | 12   | Optional: by feature                                               |
| `crates/maatwerk-core/src/locks.rs`            |  1176 | 02   | Yes: observatie rules and exam rules to submodules                 |
| `crates/maatwerk-core/src/storage/mod.rs`      |  1070 | 02   | Optional: folder setup to `storage/folder.rs` (with M1/M2)         |
| `ui/src/editor.css`                            |  1044 | 11   | Yes, with M18: header, toolbar, popups to `editor-toolbar.css`     |
| `crates/maatwerk-grades/src/grade.rs`          |   829 | 01   | Yes: tests to `grade/tests.rs` (crate: user's OK, no logic change) |
| `ui/src/editor/ai/panel.ts`                    |   819 | 10   | Yes: the run and the drop zone out                                 |
| `src-tauri/src/lib.rs`                         |   789 | 06   | Some: classification tests to their own module                     |
| `crates/maatwerk-core/src/numbers/compute.rs`  |   786 | 05   | Yes: split `compute` (215 lines), tests out                        |
| `crates/maatwerk-core/src/typst_svc/world.rs`  |   772 | 03   | Optional: tests out                                                |
| `ui/src/styles/toetsen.css`                    |   768 | 11   | Maybe: the two modals to `toets-edit.css`                          |
| `ui/src/components/dialog.ts`                  |   747 | 10   | Optional: three helper dialogs out                                 |
| `crates/maatwerk-core/src/opdracht_images.rs`  |   727 | 03   | Optional: thumbnails out                                           |
| `crates/maatwerk-core/src/snapshots.rs`        |   696 | 05   | Optional: `snapshots/restore.rs`                                   |
| `crates/maatwerk-core/src/presence.rs`         |   681 | 04   | Small gain: tests out                                              |
| `ui/src/editor/ai/composer.ts`                 |   657 | 10   | Not urgent: the popovers from `:492` on                            |
| `ui/src/shell/filter-bar.ts`                   |   650 | 08   | Yes: sidebar mode and DOM out                                      |
| `ui/src/styles/item-cards.css`                 |   596 | 11   | Maybe: the preview panel part                                      |
| `ui/src/styles/beheer.css`                     |   592 | 11   | Shrinks under 500 after m63/m64                                    |
| `ui/src/modals/po-beoordelen.ts`               |   588 | 09   | Yes: save and conflict handling to `po-grading-save.ts`            |
| `ui/src/editor/ai/review.ts`                   |   561 | 10   | Yes: one 520-line `openReview`; with m58                           |
| `ui/src/screens/instellingen/rtti-uitleg.ts`   |   546 | 08   | Borderline                                                         |
| `ui/src/modals/toets-edit.ts`                  |   537 | 09   | Optional: `deleteExam` to the screen, save handler named           |
| `ui/src/screens/toetsen.ts`                    |   530 | 08   | Yes, with m50 and m51                                              |
| `crates/maatwerk-grades-wasm/src/lib.rs`       |   529 | 01   | Optional: tests out                                                |
| `ui/src/modals/groep-edit.ts`                  |   505 | 09   | Yes, with M5: membership table and `saveMembership` out            |
| `ui/src/modals/po-groepen.ts`                  |   501 | 09   | Optional: drag-and-drop wiring and `openRandomDialog` out          |

The other 45 files over 500 lines (test files of independent cases, the generated
`bindings.ts`, `rapport.typ`, CSS and modules judged coherent) need no split, per the chunks.
Generated data and design mocks are not counted.

## Test coverage

- **`maatwerk-grades`, `-wasm`.** Best covered (141 tests, goldens, a generated
  exact-arithmetic set). Gaps: `trend` under a non-default format (M16), a diagnostic test with
  a weging and an out-of-range override (m36), resit chains (m37), `histogram` with another
  step (m38), `se_average` across years (m39).
- **CLI and tools.** No end-to-end test for `validate-data`, `rubric check`, `decrypt`,
  `encrypt`, `render-serve`, or a non-existent path (m43); perf and notices scripts untested.
- **Core storage, vault, auth, locks.** Strong. Gaps: seeding an empty folder and one without
  `gebruikers/` (M1, M2), mixed keys, restore with nothing checkable (m2), a failing rename on
  an encrypted path (m3), `observatie_usage` with a skipped file (m16).
- **Core Typst.** Goldens for every rapport and opdracht mode. Gaps: a looping Typst text
  through the 120 s path (needs an injectable limit, m61), `may_update = false` (m20), a failed
  image overwrite (m10).
- **Core AI, berichten, watcher.** Gaps: M15's refused first turn, more than 300 steps (m26), a
  probe whose child holds the pipe (m25), an error after the run (m21); the watcher driver
  tests use real OS events (m61).
- **Core validate, numbers, snapshots.** Gaps: a tampered rubric restore (M4), a restore of a
  deleted file (m1), `n_term`/`max_points` (m32), a future-dated claim (n23).
- **`src-tauri`.** Thin (38 tests for about 6200 lines): `visible_changes` (M11) and the 29
  session-checked commands (m13) are untested.
- **UI bridge and mock.** No parity test between the mock's rights and the core's (M12, m12).
- **UI store and services.** A read failure on a `changed` event (m11); local-session writes
  (n34).
- **UI domain.** Best covered UI area (413 tests). Gaps: the numeric-id rule asserts the old
  behaviour (m14); no tests for `snapshot-settings.ts`, `utils/spinners.ts`, the stamklas filter
  (m46), `opdrachtFitsVak` (m47), non-ASCII group names (m48).
- **UI screens and shell.** Gaps: pick-back-pick-submit at login (B1), window close with dirty
  input (M8), the Toetsen/Leerlingen/Groepen filters (m50), `scores/session.ts` and
  `pin-panel.ts` without unit tests.
- **UI modals.** Lowest density (76 tests for about 14 500 lines). Gaps: `saveMembership` (M5),
  a double click on a save (M9), the exam overview after an exam change (M10), the multi-step
  writes (m10).
- **UI editor and components.** `editor/save.ts` and `files.ts` carry the data-safety logic and
  have no unit test; e2e covers a conflict on the shown file only (M6, M7, m54). The
  `editor-live.ts` pure functions and `pdf-viewer.ts` Prev/Next are untested (m56).
- **CSS.** No unit check; CI compares the light look only, so dark and geel regressions (M17,
  M18, m63-m66) are caught by nobody.
- **Pattern (12 m7).** The least-tested code relative to size (`src-tauri`, `ui/src/modals`,
  `ui/src/editor`, `ui/src/screens`, core `ai`) holds the rules the chunks found untested; the
  fix is moving those rules into `domain/` or the core (M11, m12, m50), not more tests across
  the board.

## Dropped or merged findings

Every chunk finding that is not its own entry above. Findings whose id appears as the first
source of an entry are their own entry and are not listed.

| Chunk finding                         | Went to                  | Note                                        |
| ------------------------------------- | ------------------------ | ------------------------------------------- |
| 01 m7, 07 n2                          | m36                      | Same question as 01 m2 (hand-edited inputs) |
| 01 n7                                 | n1                       | Grade crate tidiness                        |
| 01 n2, 01 n5                          | m60                      | Docs drift                                  |
| 02 m2                                 | M13                      | Read cap                                    |
| 02 n1                                 | m59                      | Wide public API                             |
| 02 n2                                 | m60                      | Docs drift (base32 promise noted there)     |
| 03 m3                                 | M13                      | Read cap                                    |
| 03 m5                                 | m10                      | Write order                                 |
| 03 m6                                 | m60                      | Docs drift (ADR-0002, ADR-0009, 120 s)      |
| 03 m8                                 | m61                      | Injectable limit, time-dependent tests      |
| 03 n1                                 | m59                      | Wide public API                             |
| 03 n2, 04 n10                         | n62                      | Long lines                                  |
| 04 n2                                 | m59                      | Wide public API                             |
| 04 SoS (`send.rs:99-100`)             | m27                      | Same as 04 m5                               |
| 04 SoS (berichten event wider)        | M11                      | Event filter                                |
| 05 m2                                 | M13                      | Read cap                                    |
| 05 n1                                 | m59                      | Wide public API                             |
| 05 n2, 05 SoS (`data-files-v3.md:52`) | m60                      | Docs drift                                  |
| 05 n3                                 | m14                      | Numeric or text ids, duplicate helpers      |
| 05 SoS (`observatie_usage`)           | m16                      | Same as 02 m4                               |
| 05 SoS (`rubric_usage` handler)       | m12                      | Rights in handlers                          |
| 06 m1, 06 m3                          | m12                      | Rights in four implementations              |
| 06 m2                                 | m59                      | Dead commands (`ensure_dir` called out)     |
| 06 m5                                 | m9                       | Logout teardown                             |
| 06 m7                                 | M11                      | Same "no content allows" rule               |
| 06 SoS (`editor.ts:270`)              | n32                      | Same as 06 n5                               |
| 07 m1                                 | m14                      | UI instance of the id rule                  |
| 07 n1, 07 n7                          | n60                      | Decimal comma                               |
| 07 n3                                 | m59                      | Wide public API                             |
| 07 n4                                 | n35                      | Misplaced doc comments                      |
| 07 n8, 07 n9 (`esc` part)             | n61                      | Copied helpers                              |
| 07 SoS (`score_file`)                 | M3                       | Promoted to major                           |
| 07 SoS (CSV guard)                    | m6                       | Same as sec n3                              |
| 08 M1, 08 SoS                         | M8                       | Unsaved work                                |
| 08 m1, 08 m3                          | M9                       | Save helper, `userMessage`                  |
| 08 m2, 08 m4                          | m9                       | Logout teardown                             |
| 08 n1                                 | m59                      | Wide public API (`requestCloseModal` kept)  |
| 08 n4                                 | m62                      | Import rules                                |
| 09 M2, 09 SoS                         | M9                       | Save helper                                 |
| 09 m1, 09 m5, 09 m6                   | m10                      | Write order                                 |
| 09 m2                                 | M9 and m10               | Error handling to M9, order to m10          |
| 09 m3                                 | M8                       | Close guards                                |
| 09 m7                                 | M5                       | Stale snapshot (`force`)                    |
| 09 n1                                 | m59                      | Wide public API                             |
| 09 n4                                 | n60                      | Decimal parser                              |
| 09 n8                                 | n47                      | ResizeObserver                              |
| 10 M3                                 | M8                       | Editor flush on window close                |
| 10 m5                                 | m9                       | Presence start/stop race                    |
| 10 n2                                 | m59                      | Wide public API                             |
| 10 n3                                 | m58                      | Review dialog removal                       |
| 10 n7                                 | m60                      | Stale comment                               |
| 10 n8                                 | M9                       | Settings menu save                          |
| 10 summary (Vragen panel rounding)    | n49                      | Points rounding                             |
| 11 n2, 11 n5                          | n57                      | Token hygiene                               |
| 11 SoS                                | M18                      | Editor theme                                |
| 12 m7                                 | Test coverage, "Pattern" | Fix is M11, m12, m50                        |
| 12 n3                                 | m60                      | Docs drift                                  |
| 12 n5                                 | m59                      | Wide public API                             |
| 12b m9                                | M5                       | Stale snapshot                              |
| 12b m11                               | M17                      | RTTI colours in TS                          |
| 12b n6                                | n38                      | Id generators                               |
| 12b n7                                | n61                      | Copied helpers                              |
| 12b n8                                | m49                      | Sort order                                  |
| 12b n9                                | m62                      | Import rules                                |
| 12b conflict (UI twin of 04 m4)       | m28                      | `user-badge.ts:194`                         |
| sec n1                                | M14                      | Linux target                                |

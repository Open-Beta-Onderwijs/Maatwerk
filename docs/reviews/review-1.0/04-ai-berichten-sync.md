# Review 1.0, chunk 04: AI assistant, berichten, copy to sectie, presence, watcher

Reviewer: fresh-context subagent, 2026-12-13, branch `step/55-release` at `335717c`.

Scope: `crates/maatwerk-core/src/ai/` (all files), `berichten/`, `copy_to_sectie.rs` and
`copy_to_sectie/`, `presence.rs`, `watcher/`, `src/bin/maatwerk-fake-ai.rs` and the integration
tests `crates/maatwerk-core/tests/ai_*.rs`.

Read: `CLAUDE.md`; `docs/reviews/security-1.0.md` (findings and resolution, so as not to repeat
them); the berichten, presence and watcher entries of `docs/reference/quirks.md` (D20, D30-D36,
B35); PLAN-2 decision 219; every non-test source file of the scope in full; the test files by
name, plus the timing and session tests of `tests/ai_fake_cli.rs` and `tests/ai_turn.rs` and the
watcher's `access_events_are_not_passed_on`. Where a trace led out of the scope:
`src-tauri/src/ai.rs` (`layout`, `ai_detect`), `src-tauri/src/ai/send.rs`, `.../proposal.rs`,
`src-tauri/src/lib.rs` (`visible_changes`), `src-tauri/src/berichten.rs` (`list_threads` call),
`ui/src/editor/ai/applier.ts`, `ui/src/components/berichten/threads.ts`, `storage/mod.rs`
(`json_files`, the write observer), `storage/codec.rs` (`encrypts`), `rights/access.rs`
(`may_read`, decision 219), `opdracht_images.rs` (`copy`, ids), `auth.rs` (`user_path`). No code
was changed and no checks were run (no cargo build or test, per the instructions).

## Summary

The area is in good shape for a release. The AI bridge keeps the teacher's text out of the
command line, runs the CLI in a job object or process group with a time limit and Stop, writes
nothing into the data folder during a turn, and turns the workspace into a proposal restricted
to `opdracht.typ` and `images/` with a sound rebase. Berichten decide access in the core (decision
100), write one file per message (no shared file to race on), use CAS for edits and the read
state, and skip unreadable files. The watcher is a clean state machine with a virtual-clock test
suite covering S28-S40. The security fixes I was asked to check hold: every AI command opens only
the logged-in user's local data (`src-tauri/src/ai.rs:75-92`), `ai_send` reads the "other"
opdrachten through `Storage` with the read rights and takes the title from `naam`, `data:changed`
is filtered by the read rules including berichten, presence only writes the own file and only
logged in, and the inotify `Access` filter is right (close-after-write still passes).

I found no blocker. The one major finding is a first-use failure with Claude Code: the session
id Maatwerk invents is saved even when the CLI never ran (login check refused, Stop during the
preparation), so every later message resumes a session that does not exist. The minors are
mostly edges: an unbounded transcript step, the Codex image flag swallowing the prompt, probe
timeouts that do not cover the pipes, the school's AI switch failing open, and growth of the
berichten scan.

## Findings

### Blockers

None.

### Majors

**M1. A session id that no CLI ever used is saved, so later Claude Code turns resume a session
that does not exist.** `crates/maatwerk-core/src/ai/turn.rs:210-219` computes
`resumes = can_resume && conv.session.is_some()` and then, for `SessionMode::Maatwerk`, sets
`conv.session = Some(uuid::Uuid::new_v4())` before anything has run. The conversation is saved
with that id on every path that ends the turn: the login refusal (`:205-209`, `:243-245`), Stop
or the time limit during the preparation (`:239-241`), a start failure, and then `:409`. The next
turn finds `conv.session.is_some()` and uses `args_next`, which for Claude Code is
`... --resume {session}` (`ai/provider/presets.rs:388-389`). Scenario, the exact first-use case
review 32 m8 aimed at: a teacher who is not logged in sends a first message; the login check says
"not logged in" and the CLI does not run, but the UUID is stored; the teacher logs in and sends
again; Claude Code is started with `--resume <uuid>` for a session it never created, answers "No
conversation found with session ID", and the turn ends as a CLI error. Every following message
does the same until the teacher happens to press "Nieuw gesprek"; nothing tells them to. Only
Claude Code is affected (Copilot uses `--session-id` for every turn; the other presets take the
id from the CLI's output). The tests do not catch it: `the_login_check_comes_first` and
`stop_before_the_cli_starts_keeps_nothing` (`tests/ai_turn.rs:245-298`) use a custom CLI with an
empty `args_next`. Fix: keep a Maatwerk-made id only once a run has actually started with it
(for example set `conv.session` from the id used when `run::start` returned a report that is not
`StartFailed`, and leave it `None` on a refusal or an interrupt before the run), or record
whether the session was started and use `args` until it was. Failing test first: a Claude-like
provider (`SessionMode::Maatwerk`, `args_next` with `--resume {session}`) refused by the login
probe, then a logged-in turn that must use `args`.

### Minors

**m1. A run with more than 300 steps grows the last step's output without bound.**
`crates/maatwerk-core/src/ai/history.rs:46-68`: `Step` events are dropped once
`steps.len() == MAX_STEPS`, but every later `StepOutput` is appended to `steps.last_mut()`, the
300th step. A long run (a fix loop, a large rewrite with many reads) keeps appending up to 4000
characters per tool result to that one step, which is stored in the history file, loaded and
saved whole on every turn and sent to the UI. Fix: drop `StepOutput` too once a `Step` was
dropped (remember that the last step was not kept), or cap the length of one step's output.

**m2. Codex: `{images}` before `{prompt}` lets `-i` swallow the prompt.**
`crates/maatwerk-core/src/ai/provider/presets.rs:367-368`:
`... -c web_search=live {images} {prompt}`, with `image_flag: Some("-i")` (`:410`). In
`codex exec` the image option takes one or more values (`num_args = 1..`, comma-delimited), so
`-i a.png "Read .maatwerk/request.md and do what it asks."` reads the prompt as a second image
path and the run has no prompt. Only when the teacher attaches an image; Codex is still "bèta"
(decision 89) and ADR-0009 marks the flags as _verify_. Fix: put `{prompt}` before `{images}`,
or end the options with `--` before the prompt; verify against the real CLI.

**m3. The probe timeout covers the process, not its pipes.**
`crates/maatwerk-core/src/ai/run.rs:390-417`
(`quick_output`, used for `--version`, the login shell and the login check): after the leader
exits, `join(out)` and `join(err)` wait for end of file without a limit. A CLI whose `.cmd` or
`node` launcher leaves a child holding the pipes (an updater, a daemon; `DISABLE_AUTOUPDATER` is
only set for real runs, `run.rs:128-131`) blocks the detection or the turn's login check
(`LOGIN_LIMIT`, `turn.rs:36`) for as long as that child lives. On a timeout only the leader is
killed (`:404`): on Windows that is `cmd.exe`, the `node` it started keeps running. Fix: read
with a deadline (give up on the readers at `until`, as `run()` does with `GRACE`), and on Windows
run probes in a job object too.

**m4. The school's AI switch fails open on a read error.**
`crates/maatwerk-core/src/ai/school.rs:255-262`: `storage.read_json(..).ok().flatten()` turns any
error (the file locked by OneDrive for a moment, a damaged or tampered encrypted file) into "no
settings", and `school_allows(None)` is `true`. A school that switched the assistant off for
privacy gets it back on that PC for the duration of the error, and `ai_send` checks the switch
per turn (`src-tauri/src/ai/send.rs:101`). The doc comment says this is deliberate; for a
privacy switch I would fail closed on `Err` and stay open only on a missing file
(`Ok(None)`), with the Dutch message saying the settings could not be read. A decision for the
user.

**m5. The security m5 fix covers only the "other" opdrachten; the opdracht itself is still read
around the storage layer.** `src-tauri/src/ai/send.rs:99-100` builds
`opdracht_dir = data_root.join("opdrachten").join(&id)`, and the core reads it with `std::fs`:
`crates/maatwerk-core/src/ai/workspace.rs:292-299` (`main.typ`, `lib.typ`, `opdracht.typ` when
no buffer came) and `ai/workspace/images.rs:198-221` (every image, sent to the CLI's vendor when
"Afbeeldingen" is on). These files stay plain in an encrypted folder (`storage/codec.rs:26-49`),
so it works, but there is no `DataDir::resolve` link check: an `opdrachten/<id>` folder that is a
junction or link leads the reads out of the data folder (`images.rs` skips linked files through
`DirEntry::file_type`, the folder itself is followed). Same low realism as the original m5.
Fix: pass a resolved folder (`DataDir::resolve` of `opdrachten/<id>`) or read through
`Storage::read_bytes`/`read_text` with `RelPath`s.

**m6. Some error paths lose the turn from the history, one leaves an unanswered message.**
`crates/maatwerk-core/src/ai/turn.rs:323` and `:348`: `diff::collect(..)?` returns early after the
CLI has run (it fails when an image in the workspace cannot be read, for example still locked by
a process the CLI started), so `conv.save` at `:409` is skipped: the teacher's message, the
answer and the transcript are gone although the run happened. `:186-197` (`NotFound`) saves the
teacher's message without an answer, so after installing the CLI the history has two teacher
messages in a row, and a CLI without resume gets the unanswered one in "Conversation so far".
Fix: on an error after the run, save the conversation with a failed `RunSummary` before
returning; for `NotFound` save a short answer ("... is niet gevonden.") as for the other cards.

**m7. The next message removes the backups that "Ongedaan maken" of an applied proposal needs.**
`crates/maatwerk-core/src/ai/workspace.rs:286-287`: `prepare` removes the workspace and the run
folder before every turn, including `<run>/undo/` (where `ai/apply.rs:129-137` keeps the images a
proposal replaced) and the proposal's image sources. The UI forgets the applied state at the
start of a run (`ui/src/editor/ai/applier.ts:46-48`, `panel.ts:672`), so after the next message
an image the AI replaced cannot be restored from the panel, and pending images of a proposal
whose save failed are dropped silently while the text in the buffer still names them. Snapshots
remain the way back. Fix: keep `undo/` outside the per-turn folder (per opdracht and provider,
cleared by "Nieuw gesprek"), or warn before a new message while images are pending.

**m8. The OS watch is restarted every minute on every platform.**
`crates/maatwerk-core/src/watcher/mod.rs:331-335` sets `next_start = now + refresh` (60 s) after
every start; `WatchOptions::refresh` (`:63-67`) exists for a Windows `ReadDirectoryChangesW`
problem. On Linux `notify`'s recursive inotify watch adds one watch per directory by walking the
tree, and the new watcher is started before the old one is dropped, so every minute the whole
data folder is walked and the watch count briefly doubles (opdracht and berichten folders grow
with use; `max_user_watches` can be low on older distributions). Fix: refresh only on Windows
(`cfg!(windows)`), or only after an error elsewhere.

**m9. The berichten scan grows with every message, and every message triggers it on every PC.**
`crates/maatwerk-core/src/berichten/ops.rs:498-522`: `list_threads` decrypts every message file of
every thread, and `may_read` (`berichten/access.rs:285-319`) reads the user file twice
(`effective_role`, `is_admin`) and `school.json` once per thread. Message files are never pruned.
`src-tauri/src/lib.rs:89-103` passes every `berichten/` change to every logged-in non-gast (by
design: the event only says "something changed"), and the UI rereads the list after each one
(`ui/src/components/berichten/threads.ts`, already one call per change since review 48 M4). The
20 s poll also stats every message file (`watcher/engine.rs:416-440`). After a few school years
this is thousands of decryptions per message posted, on every PC of the school. Fix: read
`school.json` and the session's role once per listing (pass them into `may_read`), and cache
`read_messages` per thread keyed on the folder listing (names are time-sorted ids, so "same
names" means "same messages" except edits; an edit could bump a per-thread cache by the
watcher's path).

**m10. A fix round for a CLI without resume drops the rules.**
`crates/maatwerk-core/src/ai/turn.rs:330-336`
overwrites `.maatwerk/request.md` with only "Your last change ... does not compile" and the error
list. A CLI that resumes still has the first request in its session; a custom CLI with an empty
`args_next` (decision 77) starts fresh and no longer reads "edit only `opdracht.typ`", "do not
run commands" or "reply in Dutch". Fix: for `!can_resume`, append the error list to the full
request instead of replacing it.

### Nits

- **n1.** `crates/maatwerk-core/src/ai/turn.rs:356-367`: `stopped.then_some(Interrupt::Stopped)`
  can only yield `Stopped`, so the `Interrupt::TimedOut => Outcome::TimedOut` arm is dead; a plain
  `if stopped && check.is_none()` says the same.
- **n2.** Unused or test-only public items: `berichten/mod.rs:24-30`
  (`#[allow(unused_imports)] pub(crate) use access::{ThreadTarget, may_read}` and `new_message_id`,
  used only inside the module and its tests), `ai::detect::detect` (`detect.rs:215`, the app uses
  `detect_cached`), `SearchPath::dirs` (`detect.rs:58`, one test). `PLACEHOLDERS` is duplicated in
  `ui/src/modals/ai-settings/model.ts:24-25` (comment says so; the bindings could carry it).
- **n3.** `crates/maatwerk-core/src/ai/run.rs:366-370`: skipping the rest of an over-long line
  reads it into `rest` without a limit, so a CLI printing a large file without line breaks is
  still held in memory whole; discard in bounded chunks instead.
- **n4.** `crates/maatwerk-core/src/ai/diff.rs:530-553`: a CLI that rewrites `opdracht.typ` with
  CRLF line endings (PowerShell tools on Windows) turns the proposal into one hunk over the whole
  file; `:574-597`: `ImageProposal.new` is `true` for `Foto.png` while `foto.jpg` exists (same
  stem, so storing it replaces that image); the card then says "nieuw".
- **n5.** `crates/maatwerk-core/src/ai/turn.rs:370`: a failed write of `proposal.json` is ignored;
  Toepassen then says "Er is geen voorstel (meer)" without a reason in the log.
- **n6.** `crates/maatwerk-core/src/ai/events.rs:366-387`: `looks_like_auth` matches `"401"`,
  `"api key"` and `"sign in"` anywhere in the tail of a failed run, so a compile error at
  `opdracht.typ:401:3` shows the "niet ingelogd" card; match `401` as a word or with "status".
- **n7.** `crates/maatwerk-core/src/watcher/mod.rs:393-400`: the inotify fix (`1c5d1ff`) is right,
  but the engine still reports an unchanged file as changed when any other event reaches it
  within `SAME_TICK` and it has no hash yet (`engine.rs:274-279`), e.g. `Modify(Metadata)` from a
  `chmod` or OneDrive attribute change. Consider dropping `Modify(Metadata(_))` as well.
- **n8.** `crates/maatwerk-core/src/watcher/engine.rs:42-46`: `IGNORED_DIRS` is compared
  case-sensitively, while the rest of the code treats top folders ASCII-case-insensitively
  (`is_berichten_path_str`, `encrypts`); a `Snapshots/` made by hand on Windows is watched.
- **n9.** `crates/maatwerk-core/src/ai/workspace/context.rs:42-49`: decision 54 ("never student,
  toets or score data" in the opdracht metadata) rests on the UI alone; the core writes whatever
  `metadata` value it gets. A whitelist of the listed fields would make the rule hold in the core.
- **n10.** Doc comments over 100 columns: `berichten/mod.rs:7`, `berichten/ids.rs:5`,
  `berichten/access.rs:5` (rustfmt does not wrap comments).

## Seen outside scope

- `src-tauri/src/ai/send.rs:99-100` is where m5's unresolved path is built (the fix belongs
  there or in `TurnInput`).
- `src-tauri/src/lib.rs:89-103`: a `berichten/` change event carries the thread id (exam or
  opdracht id) and the message's `_meta` to every logged-in non-gast, also for threads they cannot
  read. Documented in the comment as intended; noted only because it is the one place where
  `data:changed` is wider than the read rules.

## Test coverage

Good: the watcher's S28-S40 rows run on a virtual clock (`watcher/tests.rs`), with real-thread
tests for the driver, restarts and an encrypted folder; berichten cover decision 100 per thread
kind, tags, the two-machines case, conflict copies, corrupt targets and the clock grace window;
the AI tests drive a real child process (`maatwerk-fake-ai`) for streaming, time-out, Stop, tree
kill and pipe-holding grandchildren, and whole turns for proposals, fix rounds, resume and the
login check; `a_workspace_holds_no_school_data` pins the privacy rule.

Missing:

- M1: a `SessionMode::Maatwerk` provider with a resuming `args_next`, refused by the login check
  (and one stopped during the preparation), then a normal turn that must not resume.
- m1: more than `MAX_STEPS` steps followed by outputs.
- m3: a probe whose child holds stdout after the leader exits must return within the timeout.
- m6: a `diff::collect` error after the run (the history still has the turn).
- m8 is not testable cheaply; m9 deserves a rough timing test with a few thousand messages.
- `ai_fake_cli.rs` and the watcher driver tests use real time with generous bounds (up to 15 s
  and 10 s receive windows); they are not flaky by construction, but `alive()` on Windows parses
  `tasklist` and can see a reused PID.

## Files over ~500 lines

| File                                               | Lines | Split worth it?                                                                      |
| -------------------------------------------------- | ----: | ------------------------------------------------------------------------------------ |
| `crates/maatwerk-core/src/berichten/tests.rs`      |   954 | No: one test module per feature file would scatter the shared fixture.               |
| `crates/maatwerk-core/src/watcher/tests.rs`        |   899 | No: grouped by spec row; could split engine rows from driver tests.                  |
| `crates/maatwerk-core/src/presence.rs`             |   681 | Small gain: 306 lines of code, the rest tests; move them to `presence/tests.rs`.     |
| `crates/maatwerk-core/src/copy_to_sectie/tests.rs` |   576 | No.                                                                                  |
| `crates/maatwerk-core/src/berichten/ops.rs`        |   549 | Not now: reads, writes and the menu listing could be three files if m9 adds a cache. |

Every other file in the scope is under 500 lines (`ai/turn.rs` 448, `watcher/engine.rs` 485,
`ai/run.rs` 426).

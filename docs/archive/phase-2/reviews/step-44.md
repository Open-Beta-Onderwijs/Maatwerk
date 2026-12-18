# Review: step 44, TypeScript complete, compat layer removed

Reviewer: fresh-context subagent, 2026-12-01. Scope: `git diff step-43..HEAD` on
`step/44-typescript` (14 commits up to `2d37425`, 182 files). I checked the code itself, not the
commit messages or STATE. I compared the old code with `git show step-43:<path>`:
`bridge/tauri-api.ts`, `store.js`, `app.js`, `editor-init.js`, `presence.js` and the
`modals/*` callers. Runs: `npx vitest run` (1160 passed, 1 skipped), `npm run typecheck`
(clean), `npm run lint` (eslint and prettier clean). I did not run e2e or visual. The tree is
unchanged apart from this file.

## Summary

The step holds up well. I listed every caller of a bridge method that could not reject at
`step-43`:

- `readJson`, `listYears`, `readClipboardImage`, `readLocalSession` and `readPhotoAsDataUrl`
  now read through `orFallback`, `readOrNull` or `readPhoto`. `foto-wijzigen` keeps its own
  `.catch`.
- `openPath` and `openDataFolder` callers catch the rejection and toast it, or turn it back
  into the problem text.
- The four `render*` callers catch the rejection and show the same error view and toast.
- `writeJson`, `deleteFile` and `writeTextFile` are called only from the store, the editor
  host (`answer` forwards `code`) and `gebruiker-edit`'s `undoPhoto`, which catches.

I found no caller that now gets a new unhandled rejection. The store's write path keeps the old
semantics:

- the CAS loop runs 5 attempts and ends in `save_failed`/`conflict`;
- `read_only` becomes `noteReadOnly` plus `readOnlyError`; any other refusal becomes
  `save_failed` with the core's text;
- `tampered` maps to `TAMPERED_SAVE_REASON`;
- `serialize` chains as before, and `load`/`changedSince`/`preloadScores` keep the 7c guards.

`applyExternalChange` matches the old function case by case. The editor iframe protocol is
consistent:

- `answer` sends `code`, `bridge.ts` rejects with `{ code }`, and `save.ts` shows the conflict
  bar on `code === 'conflict'`.
- `Applier.saveWithImages` rolls back on a rejection, which replaces the old `!result.ok`
  branch.
- Messages now go to the own origin both ways, and `isPrintRequest` checks the origin.

The mock throws the core's codes for everything I compared with `src-tauri/src/error.rs`.
`custom-select.ts` holds document listeners only while the list is open, and the dialog's
window-level Escape handler respects `defaultPrevented`. No converted file computes a grade
number; `setGradeOverride` writes the same `{ cijfer, berekend: berekend ?? null }` as before.

There are no blockers and no majors. One error path changed without a recorded decision (m1).
The CustomSelect's Shift+Tab leaves the list open (m2). The new error helpers and two of the
user-decided behaviours have no test (m3, m4).

Counts: 0 blockers, 0 majors, 4 minors, 7 nits.

## Minor

### m1. A save onto a tampered file now fails silently as "tampered" instead of "onleesbaar"

`ui/src/store/io.ts:111-121` (`readVersioned`), used by `update()` at `:45`. At `step-43`,
`tauri-api.ts` `readJsonVersioned` turned **every** error into `{ error, unreadableHash }`. So
`update()` always threw a plain `Error("Bestand X is onleesbaar: ...")` without a `code`. It
reached `services/problems.ts`, which logs it and shows the unexpected-error text. Now only
`corrupt_json` is wrapped. Any other code is rethrown as the raw `BackendError`. For an
encrypted file that does not open, `Storage::read_json_versioned` returns `Error::Tampered`
(`crates/maatwerk-core/src/storage/mod.rs:435`, via `read_bytes`). The save therefore rejects
with `code: 'tampered'`, and two things follow:

- `shell/notices.ts` `onUnhandledRejection` calls `scheduleTamperedCheck()` and
  `preventDefault()`. `problems.ts` skips `tampered` too. The teacher gets no "Niet
  opgeslagen" for the failed save, only the "gewijzigd buiten Maatwerk" notice after the check
  delay. Nothing goes to the log.
- `refusalReason`'s `tampered -> TAMPERED_SAVE_REASON` branch is not reached for
  `update()`-based saves, because the read fails before any write. Callers that catch and show
  `e.message` (Probleem melden, the score grid's unsaved cells) also see a different text.

The new outcome is arguably better, but it breaks the step's "no behaviour change" gate, and
STATE does not list it as one of the user's decisions. Fix: in `readVersioned`, map `tampered`
the way the write path does, so the teacher sees "Niet opgeslagen: dit bestand is gewijzigd
buiten Maatwerk ...":

```
throw refusedWrite(relPath, e); // or saveFailed(relPath, TAMPERED_SAVE_REASON)
```

The other option is to keep the new behaviour, record it in STATE or `quirks.md`, and ask the
user. Either way, add a Vitest test on the mock (tampered read in `update()` -> the expected
error shape).

### m2. CustomSelect: Shift+Tab from the open list leaves it open, with focus on the trigger

`ui/src/custom-select.ts:106-111` (focusout) with `:99` and `:211`. Tab is left to the browser,
or to the dialog's trap in `components/dialog.ts:279`. Shift+Tab from an option moves focus to
the previous focusable element. That element is the trigger, which sits inside `#host`. The
`focusout` guard `!this.#host.contains(to)` therefore keeps the list open. On the trigger,
ArrowDown/ArrowUp do nothing while the list is open (`if (this.#disabled || this.#open)
return`). The keyboard user sees an open list that the arrow keys cannot reach until Enter
(closes) or Escape. The class comment says "Tab closes and moves on", and the Vitest unit tests
only forward Tab. Fix: close when focus moves to the trigger too:

```
if (this.#open && to && (to === this.#trigger || !this.#host.contains(to))) this.#close();
```

Also, or instead, let ArrowDown on the trigger refocus the list while it is open. Add a unit
test for Shift+Tab (`relatedTarget: trigger`).

### m3. The error helpers that replace the compat layer have no direct tests

`ui/src/bridge/errors.ts`. Every lenient read now depends on `orFallback`, `isUnusableFolder`
and `refusalReason`:

- `orFallback` must rethrow `unsupported_schema`/`needs_migration` (review 4b m5).
- `refusalReason` maps `tampered` to Dutch and `edit_locked` to the message.

None of them has a unit test. The old m5 regression test ("an unusable data folder throws even
where the reference returns null", `step-43` `tauri-api.test.ts:203`) became the trivial
`api.listYears()` rejects (`tauri-api.test.ts:187`). That test no longer covers the fallback
path, which moved to `orFallback`. Likewise, `Applier.saveWithImages`
(`editor/ai/applier.ts:132`) changed its contract (conflict now arrives as a rejection) and has
no test at all. Fix: add an `errors.test.ts`:

- `orFallback` with `io` -> fallback and a warning;
- `orFallback` with `needs_migration` -> rethrows;
- `refusalReason` for each of `conflict`, `locked`, `read_only`, `tampered`, `forbidden` and a
  non-`BackendError`.

Also add a small `applier` test: a rejected `write` rolls back the committed images and
rethrows.

### m4. Two of the user-decided behaviour changes have no test

- `ui/src/modals/leerling-edit.ts:187-193`: "Leerling toevoegen" with an existing
  leerlingnummer is refused with a toast. There is no e2e or unit test. This is a data-safety
  rule (it was a silent overwrite of another student), so it deserves one: seed a student, add
  one with the same number, then expect the toast and an unchanged students file.
- `groep-edit.ts`: it now sorts a copy instead of the Store's cached list, and `school.ts`
  "Enter twice no longer saves twice" is also untested. Both are described as fixes in STATE.

The "cursor in math" rule (`typst-language.test.ts`) and the CustomSelect keyboard (units plus
e2e) are covered.

## Nit

### n1. Stale references to the removed `.js` files

About 17 comments still name `app.js`, `editor-init.js` or `store.js` as live code:

- `shell/modals.ts:6` says "Re-exported by app.js", which is now false: `app.ts` exports
  nothing.
- Also `components/dialog.ts:100,127`, `editor/ai/panel.ts:6`, `editor-cm.css:3`,
  `editor-live.ts:7`, `modals/gebruiker-edit.ts:256`, `modals/herkansing.ts:235`,
  `screens/gegevens.ts:21`, `screens/leerlingen.ts:162`, `screens/scores/session.ts:96`,
  `screens/toetsen.ts:306`, `services/problems.ts:6,51,53`, `services/read-only.ts:55`,
  `store/io.ts:76`, `utils/style-data.ts:28,50`.

Point them to `shell/notices.ts`, `shell/modals.ts`, `editor-init.ts` and so on.

### n2. Headers claim work from a step that has not happened

`modals/groep-import.ts:3-4` and `modals/leerling-import.ts:3-4` say "reworked in step 44c".
Step 44c (CSV imports) has not started, and both files were last changed in `c782a13`. Drop
the clause until 44c does the work.

### n3. ADR-0002 still describes the compat layer as current

`docs/adr/0002-target-architecture.md:46,70,159,346,357` describe the compat layer as current
and temporary. Add a one-line status note: removed in step 44, callers get `BackendError`
(`bridge/errors.ts`).

### n4. The mock's `read_only` details differ from Rust

`bridge/mock/mock-api.ts:442,911`. Outside gast mode, Rust's `ReadOnly` carries
`details.found = minAppVersion` (`src-tauri/src/error.rs`). The mock sends `{}`. Nothing in
the UI reads it yet, but the mock is meant to mirror the codes and details. Pass
`{ found: this.readOnly() }`, or whatever holds the version.

### n5. Test seeding now aborts start-up when a seeded write is refused

`bridge/index.ts:29-31`. The e2e seed loop calls `mock.writeJson` for each file. At `step-43`
a refused seed (a `school.json` with a high `minAppVersion` followed by more files) returned
`{ ok: false }` and was skipped. Now it rejects, and `initBridge` fails, so the app does not
start. Today no spec seeds a read-only school before other files (`shell.spec.ts` seeds
`school.json` alone). Seed through `putFile`, or write `school.json` last, so test order cannot
matter.

### n6. Small leftovers

- `leerling-edit.ts:178,187`: the duplicate check awaits `Store.getStudents` before `saving` is
  set, so a quick double click passes the guard twice. The result is harmless (the same
  student, two toasts), but setting `saving = true` before the await closes it.
- `store/io.ts:144`: `saveVersioned` throws `conflictError(null)`. Rust's conflict now arrives
  with `details.updatedBy`, which could name the colleague in "dit is intussen door ...
  gewijzigd" (`conflictError({ updatedBy: (e as BackendError).details.updatedBy })`).
- `bridge/tauri-api.ts:333-348`: `onCloseRequested` repeats `subscribe`'s stopped/unlisten
  logic. It could be `subscribe(listen, cb, 'close')` behind the `if (!listen)` guard.

### n7. The CI guard covers only `.js`

`.github/workflows/ci.yml:33`. `git ls-files 'ui/src/*.js'` matches nested files, but not
`.mjs`, `.cjs` or `.jsx`. Use `'ui/src/*.js' 'ui/src/*.mjs' 'ui/src/*.cjs' 'ui/src/*.jsx'`.
Known and out of scope: `bridge/mock/mock-api.ts` is about 1,785 lines (STATE notes it), and
`groep-edit.ts` is 505 lines, at the limit.

## Checked and fine

- Layering: no `tauri` in core. The UI reaches the backend only through `window.maatwerk`.
  `error.rs` changed only in a doc comment.
- Security:
  - The new `innerHTML` sinks in the converted files escape user data: the import previews,
    `groep-edit` docent HTML, `school.ts`, the toolbar figures and the filter bar (which
    builds DOM).
  - The editor host still checks `evt.source === frame.contentWindow`. The iframe checks
    `evt.origin`, and both post to `window.location.origin` instead of `'*'`.
  - `pdf-viewer.ts` posts the print request to the own origin, and all three receivers use
    `isPrintRequest`.
- Store split: `update`, `serialize`, `saveVersioned`, `deleteFile`, `deleteRubric`,
  `preloadScores`, `updateStudents`, `updateStudentScores`, `applyExternalChange` and
  `loadObsUsage` match `step-43:ui/src/store.js` apart from the recorded decisions
  (`deleteOpdracht` now stops on a refused delete, with a unit test; one year-list read in
  `preload`).
- Typecheck, lint and Vitest are green. `allowJs` is off for `ui/src`; `tsconfig.node.json`
  keeps it for `eslint.config.js` and the `.mjs` helpers only.

## Triage (implementer, 2026-12-01)

- **m1 fixed:** `store/io.ts` `readVersioned` wraps every failed read in the plain
  "onleesbaar" error again (the hash only for `corrupt_json`), as at `step-43`. Failing test
  first: `store/io.test.ts`.
- **m2 fixed:** a Tab or Shift+Tab out of the list closes it, also onto the trigger; a click on
  the trigger still toggles. Unit test in `custom-select.test.ts`.
- **m3 fixed:** `bridge/errors.test.ts` (BackendError, `errorCode`, `orFallback` with the
  unusable-folder rethrow, `refusalReason`) and `editor/ai/applier.test.ts` (saveWithImages:
  stored on save, rolled back on a rejected save).
- **m4 deferred** to step 44c (it reworks the same Leerlingen/Groepen modals): tests for the
  refused duplicate leerlingnummer, the groep-edit sort-a-copy fix and School "Enter twice".
  In `docs/backlog.md`.
- **n1 fixed** where the comment describes the present (17 places now name the `shell/` or
  `editor/` module); "split from app.js in step 44b" history notes stay.
- **n2, n3, n4, n7 fixed** (headers, ADR-0002 status line, mock `read_only` `found`, CI guard
  for `.mjs`, `.cjs`, `.jsx`).
- **n5 fixed:** a refused e2e seed write is skipped again (`bridge/index.ts`).
- **n6:** `onCloseRequested` uses `subscribe` now. Deferred to step 44c (backlog): the
  leerling double-click guard, and naming the colleague from `details.updatedBy` in
  `saveVersioned`'s conflict (a visible text change, needs the user's OK).

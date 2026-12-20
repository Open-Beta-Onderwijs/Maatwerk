<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-20 (M2.1 Stop 1 approved)
Branch: `step/M2.1-second-admin` (rebased onto `main` `9c24e685`, tag `closeout-M1`)

## Phases 1-2 in short

- **Phase 1** (steps 0-10, tags `step-00` … `step-10`, `v0.2.0-parity` … `v0.3.x`): the
  Electron app ported to Rust + Tauri 2 with a TypeScript UI.
- **Phase 2** (steps 12-56, tags `step-13` … `step-56`, `v0.4.0` … `v1.0.0`): redesign, data
  format v3 (encrypted, normalised), `maatwerk-grades`, toetsen, PO, observaties, opdrachten,
  three-OS builds. **1.0.0 released on 2026-12-18.** Step 56 set up phase 3 (milestones).
- Archive: `docs/archive/` (`README.md` says what is where); STATE up to step 55 is
  `docs/archive/phase-2/STATE.md`, step 56 is `docs/archive/phase-2/state/step-56.md`.

**Current step:** M2.1 "Second admin" (`PLAN.md` section 4). M1 is archived in
`docs/archive/M1/` (STATE of M1.1: `docs/archive/M1/state/M1.1.md`).

## Step M2.1 (2026-12-20, on `step/M2.1-second-admin`): Second admin

Plan: `PLAN.md` section 4, "M2.1" (sub-tasks a-f, size M; decisions 28-39).

- [x] Start (2026-12-20): branched before the M1 close-out (decision 28); rebased onto `main`
      after the close-out merged (PR #21, tag `closeout-M1`).
- [x] a. Core (`bcdbc2a0`): `Auth::create_admin`, `pinTemporary` (decision 38), the forced
      change and fresh recovery codes, `reset_pin` of an admin sets a temporary PIN, the guard
      `auth::admins::guard_write` under the commit lock, `isAdmin` refused for UI writes. No
      `minAppVersion` raise. `data-files-v3.md` and the schema updated; the golden folder with
      a second admin validates.
- [x] c. CLI (in a): `admin reset-pin --user <id>`, which also makes that admin active.
- [x] Stop 0: the core behaviour and its Dutch messages approved by the user.
- [x] b. Tauri (`a2540396`): `create_admin`, `change_temporary_pin`, classified for the
      rights (`docs/reference/rights.md`), an IPC test, bindings regenerated.
- [x] d. UI (`1511f1aa`, `204aaf07`): a login tile per active admin, the forced PIN change,
      Gebruikers "Beheerders", the mock mirrors the core, e2e `admins.spec.ts`; ARIA snapshot
      `admin-gebruikers` re-recorded. Bug fixed test-first: the PIN button label after a
      temporary PIN.
- [x] Stop 1 (2026-12-20): the user compared the catalogue before/after of login and
      Gebruikers: OK.
- [x] e. Docs: ADR-0006 amendment "several admins"; `docs/admin-procedures.md` (new, live:
      a new version, admins, PINs and recovery codes, "Pincode beheerder kwijt", snapshots),
      replacing the archived runbook's sections 4, 6 and 7 (the archive got a pointer only).
      Pointers: README, `docs/install.md` (section Admins, restore link), `docs/release.md`
      section 4, CLI help and doc comment, two code comments, the "Pincode vergeten" hint
      (`screens/pin.ts`). `docs/manual-test.md`: M-PIN-7 with `--user`, M-PIN-8, M-SYNC-7; a
      BEL character in M-PIN-3 fixed. Release notes `docs/release-notes/1.2.0.md`.
- [x] e2. `maatwerk-cli admin list <data>` (decision 40, user 2026-12-20): the ids that
      `reset-pin --user` needs. Core `auth::admins::list_admins` (reads only, counts unreadable
      user files); tests in core and an end-to-end CLI test on an encrypted folder.
- [ ] f. `/step-finish`.

**Next action:** f, `/step-finish`.

## Open questions

None.

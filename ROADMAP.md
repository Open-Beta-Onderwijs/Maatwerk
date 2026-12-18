<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Roadmap (phase 3)

Maatwerk 1.0.0 shipped on 2026-12-18: the port of the Electron app (phase 1) and the redesign
up to 1.0 (phase 2) are done; their plans, decisions 1-262 and backlog are in `docs/archive/`.
Phase 3 works in milestones: a minor version with a theme, planned in Claude desktop, built
step by step (`PLAN.md`), released when the milestone ends. This file lives on: the milestone
table and the intake list. How work runs: `docs/process/README.md`.

## Milestones

| Milestone | Version | Theme           | Status                                                                                        |
| --------- | ------- | --------------- | --------------------------------------------------------------------------------------------- |
| M1        | 1.1     | README and demo | draft: X-14 (decision 135 of phase 2); the intake chat sets its scope and the next milestones |

## Intake

Open items with their phase 2 ids. Sources: the "After 1.0" and "User requests" lists of
`docs/archive/phase-2/backlog.md` (curated in step 55), the reviews of steps 53, 53b and 1.0,
and the old roadmap (`docs/archive/phase-2/ROADMAP.md` section 4). The intake chat triages them
into milestones.

### Features and requests

- **X-14 README and demo:** a Dutch README on GitHub (what Maatwerk is and why it exists; the
  first paragraph says why it beats Excel and why the Observatie / Opdrachten flow is such a
  win; screenshots of the mock app) and the mock app on GitHub Pages from a subfolder, so new
  users can explore with mock data. Questions to the user first (content, what Claude needs).
- **Dark mode design run (user, 2026-12-10):** a Claude Design run for the score modals
  (Scores invoeren for toetsen and PO's) in dark mode.
- **26-28 m7:** "Vergelijken" (OneDrive conflict copy) and "Toets openen" behind board 12 need
  features behind them.
- **D11 (P3):** image changes in an opdracht folder are not watched (`deleteImages` sends no
  change event).

### Platform, release and dependencies

- **X-03 Tauri 3** once 3.0 and its plugins are stable.
- **X-11 rest: installer and updater**, and signing itself once the user has the certificates
  (CI is signing-ready since 55a).
- **Dependencies (55a.2):** tauri-specta rc.30 / specta rc.29 (every `Option` field becomes
  optional in the bindings: UI-wide null handling); TypeScript 7 once typescript-eslint supports
  it; the two quick-xml advisories ignored in `deny.toml` (decision 214); cross-spawn 7.0.6
  (dev-only, via eslint).
- **Manual tests not run for 1.0:** Linux M-LNX-1 to 6; M-AI-12 (AI CLIs started from Finder or
  the Linux desktop).
- **32 real CLIs:** Codex, Gemini CLI, Antigravity and Copilot CLI are untested against the real
  programs (ADR-0009 _verify_ rows); they carry the "bèta" tag.
- **WebKit on Windows (38, 23):** three projectgroepen drag-and-drop tests fail locally under
  `--project webkit` (Playwright `dragTo`); CI runs WebKit on Linux and macOS.

### Robustness and performance

- **Raw error text in the UI (55b.1):** these places can show `e.message` as is; use the Dutch
  `userMessage(error)` (`bridge/errors.ts`): `components/settings-menu.ts`,
  `components/berichten/thread.ts`, `components/preview-panel/cache.ts`,
  `screens/instellingen/form.ts`, `utils/csv-example.ts`, the editor's status line and
  `pdf-viewer.ts`.
- **54a n6:** Gegevenscontrole does not mention a `berichten-gelezen/<id>.json` whose gebruiker
  was removed (an orphan read-state file).
- **8b "jumps after an error":** preview clicks and cursor sync do nothing while the last compile
  failed; needs the last good source kept and its offsets mapped onto the edited text (L).
- **4b `ReadDirectoryChangesW` overflow:** revisit if colleagues report missed changes.
- **Disk grade cache (33b parts 2-4):** not needed after step 38's measurement; reopen if
  M-PERF-1 on a real copy is slow.
- **Review 1.0 n9:** each score save decrypts the year's groups of every vak
  (`rights/scores.rs`); milliseconds on a local copy, act only if it shows.
- **`maatwerk-cli`:** `typst compile` has no time limit; `render-serve` drops warnings in batch
  answers (developer tools only).

### Code health

- **56 m6:** README, `docs/release.md` section 4 and the CLI usage text point to the archived
  `docs/archive/phase-2/cutover-runbook.md` for procedures that still hold (distribution,
  recovery codes): move those sections to a live doc and point there.
- **`u-*` utilities cleanup:** consolidate the `!important` one-declaration utilities into
  component classes.
- **Review 1.0 n62:** 144 Rust lines and about 320 TS lines over 100 columns.
- **53 m7:** files over ~500 lines: `shell/filter-bar.ts` (~610) and the others named in the
  review. **53 m8 rest:** search match rules untested. **53 n4:** the search redraw timer runs
  after leaving the tab.
- **53b m1:** Uitloggen over the editor waits up to 30 s for it to close. **53b m3:** the
  jaarlaag overview does not notice its cohort changing shape. **53b m6:** any score file that
  arrives through sync marks its author aanwezig, also an old one. **53b n4, n6, n7:** Instellingen
  usable while Opslaan runs; quitting drops unsaved Instellingen; tab scrolling keys in WebView2
  and WebKitGTK.
- **Older review minors (phase 1 and steps 13-52):** the backlog sections not struck through in
  `docs/archive/phase-2/backlog.md`. Step 53 worked through that list (archived STATE, step 53)
  without striking every item, so most are done. Re-check in the intake chat; carry over only
  what is still true.

Closed by step 56: the pixel-baseline items (decision 241 replaces them with ARIA snapshots).

## Decision log

Phase 3 decisions are in `PLAN.md` section 1 (archived with it at each close-out). Phase 1-2
decisions: `docs/archive/phase-1/PLAN.md` section 1 and `docs/archive/phase-2/PLAN-2.md`
section 1 (1-262).

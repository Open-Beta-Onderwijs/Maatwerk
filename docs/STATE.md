<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.10 at stop 1; the PR of M5.9, #41, is open)
Branch: `step/M5.10-profile-and-rapport`, made from that of M5.9

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **M5.10, stop 1: five questions about new numbers,** `docs/notes/M5.10-results-per-onderwerp.md`, section 2, with a recommendation for each (a): the best poging without
  onderwerpen; one line for havo and vwo; an archived onderwerp and a new one with the same name (the open question of M5.9 too); "n vragen"; Gemiddeld in the rapport. Also its
  sections 3, 4 and 6.
- **Zonder periode:** the groepsoverzicht, and now the leerlingprofiel, put a toets without a periode first; the tab Toetsen puts it last. One rule for both? Nothing changed for it.
- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153).
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## M5.10 Leerlingprofiel and rapport

**Done:**

- The leerlingprofiel orders the toetsen of a school year by periode, then toetsnummer, with the rule of the groepsoverzicht (`ui/src/domain/exam-order.ts`; M5 decision 151). No number
  changed. A rapport is about one toets, so it has no order of toetsen.
- The proposal of stop 1, with the first look at the speed of the profiel and at the rapport.

**Next action:** wait for the user's answers to stop 1. Then record them in `PLAN.md`, and only then: `rapport_topics` in `maatwerk-grades` and the export of `pooled_topics`
(tests first, from the examples of the note), sub-task b (the tab), `/pause` (M5 decision 72), sub-task c (the rapport), stop 2.

**After the user merges M5.9:** tag the merge commit `step-M5.9` and merge `origin/main` into this branch, no rebase. The user's tests of M5.9, before the merge, on a copy of real
data: `docs/manual-test.md`, M-TOE-18, M-TOE-19, M-TOE-20 and M-GRP-5.

**Found, not fixed:** `maatwerk-cli encrypt` writes `schema_version` 4 also for a folder of 1.3 or later, because it looks for `school.json` after that file is encrypted
(`sealed_config` in `devtools.rs`). The app then wants to migrate the folder and stops, so the speed measurement of `docs/perf.md` does not work until `config.json` gets version 5 by
hand. `tools/perf/measure.mjs` also looks for `.login-group[data-role]`, which is now `data-group`. Development tools only.

M5.9 is finished: `docs/archive/M5/state/M5.9.md`, review `docs/reviews/M5.9.md`.

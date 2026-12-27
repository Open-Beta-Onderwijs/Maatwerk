<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.10: stop 1 is answered, the profiel is being built)
Branch: `step/M5.10-profile-and-rapport`, with `main` after the merge of M5.9 (PR #41, tag `step-M5.9`)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **M5.10, the rapport: does the figure inside the circle stay?** The columns Jij and Gem. show only a percentage there (M5 decision 161), and the user did not say whether the
  points in the circle of the lollipop graph stay. Show both variants with the rapport.
- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159).
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## M5.10 Leerlingprofiel and rapport

**Done:**

- The leerlingprofiel orders the toetsen of a school year by periode, then toetsnummer, with the rule of the groepsoverzicht (`ui/src/domain/exam-order.ts`; M5 decision 151). No number
  changed. A rapport is about one toets, so it has no order of toetsen.
- The proposal of stop 1, with the first look at the speed of the profiel and at the rapport.

- The user's answers to stop 1: M5 decisions 158 to 161.

**Next action:** the order without a periode (M5 decision 160); question 3 a in the Toetsoverzicht; `rapport_topics` and the export of `pooled_topics`; the tab Onderwerpen;
`docs/notes/M5.10-numbers.md`, part 1. Then `/pause` (M5 decision 72) and sub-task c (the rapport).

**The user's tests of M5.9** on a copy of real data: `docs/manual-test.md`, M-TOE-18, M-TOE-19, M-TOE-20 and M-GRP-5.

**Found, not fixed:** `maatwerk-cli encrypt` writes `schema_version` 4 also for a folder of 1.3 or later, because it looks for `school.json` after that file is encrypted
(`sealed_config` in `devtools.rs`). The app then wants to migrate the folder and stops, so the speed measurement of `docs/perf.md` does not work until `config.json` gets version 5 by
hand. `tools/perf/measure.mjs` also looks for `.login-group[data-role]`, which is now `data-group`. Development tools only.

M5.9 is finished: `docs/archive/M5/state/M5.9.md`, review `docs/reviews/M5.9.md`.

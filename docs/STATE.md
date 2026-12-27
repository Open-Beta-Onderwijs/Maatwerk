<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-27 (M5.10: the profiel and the rapport are built, stop 2)
Branch: `step/M5.10-profile-and-rapport`, with `main` after the merge of M5.9 (PR #41, tag `step-M5.9`)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159), and of `docs/notes/M5.10-numbers.md`.
- **Not approved yet by the user:** the numbers of the rapport, `docs/notes/M5.10-numbers.md`, part 2, and the new golden `rapport-onderwerpen`. Part 1, the profiel, is OK (M5 decision 163).
- **To confirm by the user:** how decision 166 is read (the buttons Onderbouw, Bovenbouw and SE in the leerlingprofiel, and what SE counts).
- **M5.10, stop 2, for the user** (recommendation in brackets):
  1. The points in the circles of the block Onderwerpen: white, as in the Scoretabel (built), or dark, which reads better on yellow and in black and white (dark; the new golden is then
     blessed again).
  2. From about 15 to 20 vragen the rapport goes from 2 to 4 pages (accept).
  3. A question without any score in the class: the Scoretabel shows "0,0 / 4 (0%)", the block "—" (make the Scoretabel "—" too, later: it changes an existing number).
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## M5.10 Leerlingprofiel and rapport

**Done:**

- The leerlingprofiel orders the toetsen of a school year by periode, then toetsnummer, with the rule of the groepsoverzicht (`ui/src/domain/exam-order.ts`; M5 decision 151). No number
  changed. A rapport is about one toets, so it has no order of toetsen.
- The proposal of stop 1, with the first look at the speed of the profiel and at the rapport.

- The user's answers to stop 1: M5 decisions 158 to 162. In the rapport the student's points stay in the circle (162): no
  variants to show.
- A toets without a periode comes last (decision 160); an archived onderwerp is one with its namesake in the same list (decision 158).
- `maatwerk-grades`: `rapport_topics` (the student's own percentage too) and the WASM exports `pooledTopics` and `rapportTopics`; grade rules 37 and 38.
- The tab Onderwerpen in the leerlingprofiel (`ui/src/modals/profile/onderwerpen.ts`, `ui/src/domain/onderwerp-profiel.ts`), with the numbers in
  `docs/notes/M5.10-numbers.md`, part 1, and the manual tests M-LLN-2 to 6.
- The block Onderwerpen in the rapport (M5 decisions 161 and 162): `rapportTopics` in `ui/src/domain/rapport.ts`, `onderwerpen_section` in `rapport.typ`, the field in
  `docs/reference/typst-contract.md`, numbers, pages and time in part 2 of the note, manual tests M-TOE-21 and 22.

- The name of a copied onderwerp in the rapport is that of the student's own list, with both schoolsoorten the havo name (M5 decision 164).

**Next action**, two things next to each other: (1) the user's answers to stop 2 (above); (2) sub-task b2 in `PLAN.md`, not built yet: in the leerlingprofiel the name of the own list
(`OnderwerpIndeling.regels` does it for one toets), the line Verdeelde or Volle punten, the buttons Onderbouw, Bovenbouw and SE in place of "Alle jaren", and SE in the graph "Ten opzichte van
het toetsgemiddelde" (M5 decisions 164 to 166). Then sub-task d and `/step-finish`. Not measured: the speed of the tab on a large folder, and the time of
a class of rapporten in the app itself.

**The user's tests of M5.9** on a copy of real data: `docs/manual-test.md`, M-TOE-18, M-TOE-19, M-TOE-20 and M-GRP-5.

**Found, not fixed:** `maatwerk-cli encrypt` writes `schema_version` 4 also for a folder of 1.3 or later, because it looks for `school.json` after that file is encrypted
(`sealed_config` in `devtools.rs`). The app then wants to migrate the folder and stops, so the speed measurement of `docs/perf.md` does not work until `config.json` gets version 5 by
hand. `tools/perf/measure.mjs` also looks for `.login-group[data-role]`, which is now `data-group`. Development tools only.

M5.9 is finished: `docs/archive/M5/state/M5.9.md`, review `docs/reviews/M5.9.md`.

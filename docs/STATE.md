<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5.11, step-finish)
Branch: `step/M5.11-last-changes`, from `main` after the merge of the planning (PR #43, no tag)

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of
  `docs/notes/M5.10-numbers.md`.
- **The user's tests** on a copy of real data (`docs/manual-test.md`): of M5.10 M-LLN-1 to 10, M-TOE-21 and 22; of M5.9 M-TOE-18 to 20 and M-GRP-5.
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## M5.11 Last changes before 1.5.0

Plan: `PLAN.md`, M5.11 (M5 decisions 158, 170, 172, 173, 176, 178, 185 to 189). The Stop is passed: the user approved the numbers and the look on 2026-12-28. No golden
changed, and none is approved for a change.

**Done:**

- The user's wishes for the README (M5 decision 182): in `PLAN.md`, M5.12.
- The demo's observaties (M5 decisions 183 and 184): in `PLAN.md`, M5.12, and `ROADMAP.md`, M7.
- **a.** `rapport_topics` calculates for all students at once, so the averages of the class once. No number changed, no golden either. The
  block Onderwerpen for 30, 180 and 600 students: 16, 359 and 2926 ms before, 6, 15 and 58 ms after (25 questions of two onderwerpen).
- **b.** Several archived onderwerpen with one name in a list, none still offered, are one line, at the place of the last one, as with two (M5 decision 186). When another list still offers two of them they stay apart. Numbers: `docs/notes/M5.11-numbers.md`, for the Stop.
- **c.** The subdomeinen stand in the order of their code in the Toetsoverzicht and the rapport too, also for havo and vwo together
  (`onderwerpIndeling`, which the leerlingprofiel uses as well). Order only; no golden changed.
- **d.** Scoretabel: a vraag that nobody in the class has a score for shows "—" and no diamond. Somebody with `N` has a score, so then it stays
  0,0 (M5 decision 187). No golden changed.
- **e.** The SE average shows from klas 3 on the vmbo (`is_upper` in core, `isUpperSchool` in the UI): on the student and group cards, the card of a combined
  class and in the groepsoverzicht. On the fixtures only hidden averages appear, none that showed changes. A class,
  or classes together, with vmbo and havo count as havo, so only the cards of the vmbo students themselves show it (M5 decision 188). The groepsoverzicht
  of a vmbo klas 3 always has the SE column (M5 decision 189).

**Next action:** sub-task f: `docs/manual-test.md` and `/step-finish`.

M5.10 is finished: `docs/archive/M5/state/M5.10.md`, review `docs/reviews/M5.10.md`.

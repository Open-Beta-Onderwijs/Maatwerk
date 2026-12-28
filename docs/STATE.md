<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5.12 started)
Branch: `step/M5.12-demo-docs-release`, from `step/M5.11-last-changes` at be01c328, whose PR #44 is still open (M5 decision 192). After its
merge, when the orchestrator says so: tag the merge commit `step-M5.11`, then merge `origin/main` into this branch, no rebase.

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

- **Re-check on every update of `tauri-plugin-opener`:** the exception for zbus (RUSTSEC-2026-0724) in `deny.toml` goes once the plugin asks for zbus 6.9.0 or
  later (M5 decision 157).
- **Tell the user:** "Choices by Claude" in `docs/notes/M5.9-numbers.md`, parts 1 and 2, and the measures of the slanted headings (M5 decision 153); section 4 of
  `docs/notes/M5.10-results-per-onderwerp.md` (M5 decision 159); sections 4, 8, 11 and 12 of
  `docs/notes/M5.10-numbers.md`.
- **The user's tests** on a copy of real data (`docs/manual-test.md`): of M5.11 M-TOE-23 to 26, M-GRP-6, M-CARD-4 and 5, M-LLN-11; of M5.10 M-LLN-1 to 10, M-TOE-21 and 22; of M5.9 M-TOE-18 to 20 and M-GRP-5.
- Nothing was said yet about the manual tests of M5.7 (M-TOE-12 to 16) and M5.8 (M-TOE-17, M-OPD-12 to 14) on a copy of real data.

## M5.12 Demo, docs and release 1.5.0

Plan: `PLAN.md`, M5.12; decisions 30, 31, 64, 182-184, 190-192.

**Done**

- The start. Baseline: the full gate was green on be01c328 the same day; again on this branch lint, typecheck and the node tests.

- Sub-task a, the demo data: 8 lists of onderwerpen (own domeinen in the onderbouw, the suggestions of the catalogue in the bovenbouw), a leerlijn for each,
  every question of every toets linked, the opdrachten linked, toets 1.4 of `H1Awi` partly entered, an inhaal of a few students.
- **Provisional:** the observaties of the demo by the definition of M7 (M5 decisions 183 and 184), with the full list in
  `docs/notes/M5.12-demo-observaties.md`. The pre-renders of the demo are made again with them.

**Choices by Claude, tell the user (all provisional)**

- Another seed, so all demo students and scores differ from before. The observaties have random numbers of their own now: another list changes no score.
- The demo school has three periodes. Six toetsen of the bovenbouw got a topic that is in the examenprogramma.
- All suggestions of the catalogue are loaded, so an update of the catalogue changes the checksum of the demo. Wiskunde D havo has no list: the demo has no
  groups for it.
- A question is harder or easier by its onderwerp, so that the results per onderwerp differ. "Netjes noteren" and "Uitdaging" have no onderwerp.
- The two observaties for a PO are unchanged. Homework, attention and time have no opdracht.

**Next action:** the user says yes or no to the list of observaties. Then sub-task b, the README and its images. Not yet: release notes, exe, PR.

M5.11 is finished: `docs/archive/M5/state/M5.11.md`, review `docs/reviews/M5.11.md`.

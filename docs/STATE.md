<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-28 (M5.12, sub-tasks a and b built)
Branch: `step/M5.12-demo-docs-release`. PR #44 (M5.11) is merged as 94a84538, tagged `step-M5.11`, and `origin/main` is merged into this branch.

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

Plan: `PLAN.md`, M5.12; decisions 30, 31, 64, 127, 182-184, 190-196.

**Done**

- The start. Baseline: the full gate was green on be01c328 the same day; again on this branch lint, typecheck and the node tests.

- Sub-task a, the demo data: 8 lists of onderwerpen (own domeinen in the onderbouw, the suggestions of the catalogue in the bovenbouw), a leerlijn for each,
  every question of every toets linked, the opdrachten linked, toets 1.4 of `H1Awi` partly entered, an inhaal of a few students.
- The observaties of the demo by the definition of M7, OK by the user (M5 decisions 193 and 194), with the full list in
  `docs/notes/M5.12-demo-observaties.md`. The pre-renders of the demo are made again with them.
- The demo gives an observatie only to a student it is true for (M5 decision 195): "Tijd niet goed verdeeld" only with the last two vragen `N`.
- The two flaws in the look (M5 decision 196): the outline of an open verzamelkaart stays clear of "Periode 2", and an onderwerp in the leerlijn is visible inside a
  subdomein of a partly chosen domein.
- Sub-task b: the README with ten images (`npm run readme:shots`), the release notes, "Nieuw in deze versie", and manual tests M-TOE-27 and 28, M-EIN-1, M-DEMO-1 and
  2, M-SYNC-8 and 9.

**Choices by Claude, tell the user** (shown to the user only in part)

- Another seed, so all demo students and scores differ from before. The observaties have random numbers of their own now: another list changes no score.
- The demo school has three periodes. Six toetsen of the bovenbouw got a topic that is in the examenprogramma.
- All suggestions of the catalogue are loaded, so an update of the catalogue changes the checksum of the demo. Wiskunde D havo has no list: the demo has no
  groups for it.
- A question is harder or easier by its onderwerp, so that the results per onderwerp differ. "Netjes noteren" and "Uitdaging" have no onderwerp.
- The two observaties for a PO are unchanged.
- **For the user to look at** (built, not approved): the texts and images of the README, `docs/release-notes/1.5.0.md`, and the 1.5.0 section of "Nieuw in deze
  versie". Its date, 25 december 2026, is a placeholder: the day of the release goes there (a test wants a date).
- **Provisional: the tooltip of an overwritten grade** (`82ac2902`) in Scores invoeren is now the app's own. It was the browser's, which no image can show, and
  M5 decision 182 wants it in the image. The text is the same. The user did not ask for this change; without an OK it is one commit to revert, with the image.
- README: the introduction no longer names "een vergeten minteken" as an observatie, that is an onderwerp by M7. The line on SLO's dataset (M5 decision 79) also stands under
  "Makers en licentie".

**Next action:** the user reads the texts and images above. Then sub-task c (the user's manual test on a copy of real data, also two PCs: M-SYNC-8 and 9; for that a new
exe), and d, `/step-finish`. Not yet: exe, reviewer, PR.

M5.11 is finished: `docs/archive/M5/state/M5.11.md`, review `docs/reviews/M5.11.md`.

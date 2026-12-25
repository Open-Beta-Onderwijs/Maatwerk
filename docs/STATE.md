<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.3: Stop 1 answered; decisions up to 103)
Branch: `step/M5.3-onderwerpen`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## M5.3 Suggested onderwerpen and the yearly update

Plan: `PLAN.md`, section M5.3. The branch starts from `1805da9b`, the head of `step/M5.2-examenprogramma`, whose PR #34
was still open then. It is merged (2026-12-25, `d38cff91`, tag `step-M5.2`) and `origin/main` is merged into this branch.
No new baseline gate: the full gate was green on `1805da9b` the same day.

**Done:**

- [x] The law text of the 18 vwo programmes (decision 88): 531 eindtermen compared in both directions, CE/SE read again. 39
      corrections (204 in all), approved (decision 93). List: `docs/notes/M5.2-catalogue.md`, "The 18 vwo
      programmes of M5.3".

- [x] Stop 0 answered (2026-12-25): decisions 90-96.

- [x] Corrections of decisions 94 (66) and 95 (24), 294 in all, approved (decision 102):
      `docs/notes/M5.2-catalogue.md`, "The havo and the other programmes".

- [x] Sub-task a: `tools/eindtermen/onderwerpen.mjs` with its hand-kept list `onderwerpen-bron.json`, the reader
      `eindtermen::onderwerpen` in core, and the guard on ids that disappear (`VERDWENEN` in `tabel.mjs`).
- [x] Sub-task b, 524 names in nine lists (wiskunde A, B, D havo; A, B, C, D vwo; natuurkunde havo, vwo).
      Per vak with the choices and the names that were in doubt: `docs/notes/M5.3-onderwerpen.md`.
- [x] Sub-task c: `tools/eindtermen/verschil.mjs`. 2027 against 2028: no item new, ended or renumbered.
- [x] Sub-task d: `docs/process/yearly-update.md`.

- [x] Stop 1 answered (2026-12-25): decisions 97-103. "Soorten kansverdelingen" became two names (A-vwo, C-vwo).

**Next action:** `/step-finish`.

**Gotcha:** no syllabus text in a commit, also not reworded (decision 90). The PDFs are in the scratchpad.

## Open questions

None.

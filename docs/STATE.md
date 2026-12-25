<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-25 (M5.3 started; decisions up to 96)
Branch: `step/M5.3-onderwerpen`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24. Stop 2 of M3.7 (the check of 1.3 on a copy of real data) is done (user, 2026-12-24);
the archived STATE of M3.7 still says "not done".

## M5.3 Suggested onderwerpen and the yearly update

Plan: `PLAN.md`, section M5.3. The branch starts from `1805da9b`, the head of `step/M5.2-examenprogramma`, whose PR #34
is still open (user, 2026-12-25). After its merge: the merge commit gets the tag `step-M5.2`, and `origin/main` is merged
into this branch, no rebase. No new baseline gate: the full gate was green on `1805da9b` the same day.

**Done:**

- [x] The law text of the 18 vwo programmes (decision 88): 531 eindtermen compared in both directions, CE/SE read again. 39
      corrections (204 in all), approved (decision 93). List: `docs/notes/M5.2-catalogue.md`, "The 18 vwo
      programmes of M5.3".

- [x] Stop 0 answered (2026-12-25): decisions 90-96.

- [x] Corrections of decisions 94 (66) and 95 (24), 294 in all; **the exact list is provisional** until the user has seen it:
      `docs/notes/M5.2-catalogue.md`, "The havo and the other programmes".

- [x] Sub-task a: `tools/eindtermen/onderwerpen.mjs` with its hand-kept list `onderwerpen-bron.json`, the reader
      `eindtermen::onderwerpen` in core, and the guard on ids that disappear (`VERDWENEN` in `tabel.mjs`).
- [x] Sub-task b, drafted: 522 names in nine lists (wiskunde A, B, D havo; A, B, C, D vwo; natuurkunde havo, vwo).
      **Not approved.** Per vak with the choices and the 21 names in doubt: `docs/notes/M5.3-onderwerpen.md`.
- [x] Sub-task c: `tools/eindtermen/verschil.mjs`. 2027 against 2028: no item new, ended or renumbered.
- [x] Sub-task d: `docs/process/yearly-update.md`.

**Next action:** Stop 1: the user reviews the names. Then change `onderwerpen-bron.json`, run `onderwerpen.mjs`, and finish
with `/step-finish`. An id that is dropped goes into `verwijderd` with the reason. No PR before the answers.

**Gotcha:** no syllabus text in a commit, also not reworded (decision 90). The PDFs are in the scratchpad.

## Open questions

1. The names, the ones in doubt first (`docs/notes/M5.3-onderwerpen.md`, "Names in doubt").
2. Subdomeinen where the law names no content, or only what the subdomein is called, have no names (the note,
   "Choices made"). Decision 92 asks for a few names each. Recommended: leave them empty.
3. Domein A: no names in wiskunde, a few in natuurkunde. Recommended: keep.
4. The exact corrections of decisions 94 and 95 (`docs/notes/M5.2-catalogue.md`). Recommended: approve.

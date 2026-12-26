<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.8 started)
Branch: `step/M5.8-onderwerpen-links`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

None that wait. The smaller choices of M5.7 that the user has not seen yet are the ones without "approved" in
`docs/archive/M5/state/M5.7.md`.

## M5.8 Onderwerpen on exam questions and opdrachten

Plan: `PLAN.md` section 4, M5.8; decisions 38, 45, 46, 51-53, 63, 70-72, 75, 139.

**The branch starts from the open PR #39** (M5.7), at `4e4099fd`, not from `main` (user, 2026-12-26). After the merge of that PR: tag
the merge commit `step-M5.7`, push the tag, merge `origin/main` into this branch, no rebase. Before that merge the user still tests
M5.7 on a copy of real data (`docs/manual-test.md`, M-TOE-12 to 16).

**Baseline:** the gate ran on the same tree today, for PR #39: green, except WebKit on this PC (the three known drag tests, and four that
failed under load and pass alone).

**Stop 1 is answered** (user, 2026-12-25): M5 decision 117 is the OK for `questions[].onderwerpen` and `opdracht.json` `onderwerpen`
as in `docs/reference/data-files-v3.md`, "Links and settings". Anything beyond that text is a new question.

**Not approved:** nothing of the screens, wording, ARIA snapshots or choices of M5.8 has been shown to the user.

### Done

- **a. Core** (2026-12-26). Reading, the raise to 1.5.0, the warnings in Gegevenscontrole and the use per onderwerp were there since
  M5.4; now pinned by a test: an unknown id, or one of another vak, never refuses a save, also after scores and for a family. New:
  "Kopieer naar…" and "Kopiëren naar mijn vak" leave the onderwerpen of the source's lists behind and name them.

- **Test fix on the branch of PR #39** (`e6b82eac`, merged into this branch): `periodes.spec` waits for the first page before the login navigates.
- **b. The column Onderwerpen** (2026-12-26) in Toets bewerken, Nieuwe toets and a new poging, with the picker for one question and for
  the chosen ones: `domain/onderwerp-keuze.ts` (which choices there are, havo and vwo together, names of ids), `store/onderwerpen.ts`
  (reads the lists), `modals/onderwerp-kiezer.ts` (the popover, to reuse in sub-task d), `modals/toets-edit-onderwerpen.ts` (the column).
  Design spec 4.11. ARIA: `modal-toets-edit-vragen` and `modal-toets-new-vragen` have the column, `modal-toets-onderwerp-kiezen` is new.

- **c. Pogingen and only the onderwerpen** (2026-12-26). "Vragen van het origineel overnemen" already copies a question in full, so the
  onderwerpen come along; a link never asks about scores and changes nothing else in the file, also for a family. Pinned by e2e tests.

### Choices of b, provisional (the user has seen none of them)

1. Only subdomeinen with onderwerpen get a group; the others stand last, a line each. A programme starts with some fifteen subdomeinen of
   Vaardigheden, which else stand between the leerlijn and the content.
2. Without a periode the first group is the leerlijn of the whole klas.
3. A subdomein that havo and vwo have under another code shows both ("D1 / E1").
4. A name pairs with the same name elsewhere only when each list has it once; else only within the same subdomein. A copy always pairs.
5. Of a pair with only one id stored the choice is ticked; the other id is not added silently.
6. A whole subdomein and an onderwerp in it can both be linked.
7. A new vraag starts without onderwerpen, though it copies the points and type of the one above it.
8. The window stays 1060 px wide (the board has 1240); below 1100 px the columns stand closer.
9. An archived or unknown onderwerp is a dashed chip with an explanation as tooltip.

### Gotchas

- WebKit gives a clicked button no focus: set it before the focus is moved on.
- `onderwerpen-seed.ts` takes nothing from `grid-driver.ts`: that one imports `views.ts`, which imports the seeds.

### Questions for the user

- "Nieuwe poging" says that the questions come with "de punten, het type, RTTI en bonus / diagnostisch". The onderwerpen come too, but that
  window is not in the "Views touched" of M5.8, so its text and ARIA snapshot (`modal-herkansing`) are as they were. Recommendation: add
  "de onderwerpen".
- Instellingen › Eindtermen counts the toetsvragen and opdrachten that use an onderwerp; a note of M5.5 says that their names come with
  M5.8, but that page is not in "Views touched" either. Recommendation: do it in sub-task e.

**Halfway (decision 72):** a to c are done; the user looks at the column and the picker first.

**Next action:** sub-task d, Opdracht bewerken: the field Onderwerpen. Start in `ui/src/modals/opdracht-edit.ts`, `save`: it builds `opdracht.json` from
the form, so it has to keep `onderwerpen` as stored, those of another sectie included (shown, not to change). Reuse
`openOnderwerpKiezer` and `laadOnderwerpen`; `KiezerOpties.jaarlaag` is one klas now, an opdracht can have several. Then "Versie toevoegen",
the filters Onderwerp and Periode and the chips on the card in the tab Opdrachten.

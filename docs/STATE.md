<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.8 built, before step-finish)
Branch: `step/M5.8-onderwerpen-links`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

None that wait. The smaller choices of M5.7 that the user has not seen yet are the ones without "approved" in
`docs/archive/M5/state/M5.7.md`.

## M5.8 Onderwerpen on exam questions and opdrachten

Plan: `PLAN.md` section 4, M5.8; decisions 38, 45, 46, 51-53, 63, 70-72, 75, 139-141.

**The branch started from PR #39** (M5.7) before its merge. That PR is merged (2026-12-26, `ec172dc7`, tag `step-M5.7`), and `main` is merged
into this branch without content changes.

**Baseline:** the gate ran on the same tree today, for PR #39: green, except WebKit on this PC (the three known drag tests, and four that
failed under load and pass alone).

**Stop 1 is answered** (user, 2026-12-25): M5 decision 117 is the OK for `questions[].onderwerpen` and `opdracht.json` `onderwerpen`
as in `docs/reference/data-files-v3.md`, "Links and settings". Anything beyond that text is a new question.

**Approved** (user, 2026-12-26): the nine choices of b, and decisions 140 and 141. **Not approved:** the user got the screens of b and said
nothing about the screens or the wording as such. The choices of d and of the names (decision 141) are new and provisional.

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

- **d. Opdrachten** (2026-12-26). The field Onderwerpen in Opdracht bewerken (`modals/opdracht-onderwerpen.ts`); a save of that window dropped the
  onderwerpen before, also those of another sectie (failing test first). "Versie toevoegen" already took them along, pinned by tests. In the tab:
  the filters Onderwerp and Periode in de leerlijn, chips on the card (`domain/opdracht-onderwerpen.ts`, `screens/opdrachten/lijsten.ts`,
  `fit-onderwerpen.ts`); a change of a list or leerlijn by a colleague redraws it. Design spec 3.2, 4.12, 4.17.
- **e. Rest** (2026-12-26). The mock bridge had what d needs; e2e in `opdracht-onderwerpen.spec.ts`; manual test M-OPD-12 and 13.
  ARIA: `modal-opdracht-edit` has the new field, `modal-opdracht-onderwerpen` and `screen-opdrachten-onderwerpen` are new. No fixture or
  golden changed.
- **The two answers** (2026-12-26). "Nieuwe poging" names the onderwerpen (decision 140; ARIA `modal-herkansing`). The panel of an onderwerp in
  Instellingen › Eindtermen names what uses it (decision 141): new command `onderwerp_plekken` (`eindtermen::gebruik::plekken`, rights
  per file by `Access::may_read`), so `eindtermen_gebruik` and `tests/eindtermen/uitkomst.json` are unchanged. ARIA:
  `instellingen-eindtermen-gebruik` is new.

### Choices of b, approved (user, 2026-12-26)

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

### Choices of d, provisional: Claude (tell the user)

1. The field stands between Jaarlagen and Observaties and is optional. What is linked stays when vak, schoolsoort or jaarlaag change.
2. An onderwerp of another sectie is a grey chip without ✕, with the reason as tooltip. An unknown one is fixed too when the opdracht is or was
   shared with another sectie. The admin can remove everything.
3. The picker has only the lists of the own sectie, for all chosen klassen, without a periode. Nothing chosen: all klassen and schoolsoorten.
4. The first save with onderwerpen asks "Heeft iedereen Maatwerk 1.5?", as for a toets.
5. The filters show only once an opdracht in the chosen vakken has an onderwerp; Periode only when the leerlijn has one of those.
6. The name is "Periode in de leerlijn", with "Zonder periode". It looks at the opdracht's own klassen and schoolsoorten within the ticked ones.
   A whole subdomein counts in every periode that has a part of it.
7. The filter Onderwerp is literal: "heel C1" does not find an onderwerp in C1.
8. Opdrachten of another sectie count as "Zonder periode": a teacher cannot read that leerlijn.
9. One line of chips on the card, then "+3"; the description gets two lines, and none in an open group with "Past bij de filters".
10. Both filters are forgotten after the login, unlike Schoolsoort and Vak.

### Choices of the names (decision 141), provisional: Claude (tell the user)

1. A line per toets: the title, with the poging behind it, and in grey under it the schooljaar and the vragen ("2025-2026 · vragen I1, II2").
   Newest schooljaar first, then by title.
2. A line per opdracht: the name with its version, by name.
3. More than five in a column fold away behind "Nog 4".
4. What the login may not open is one grey line: "1 toets die je niet kunt openen". It counts in the number in the heading.
5. The names are text only: a click does not open the toets or opdracht.

### Gotchas

- `eindtermen.spec:977` timed out once in a full run, waiting to click "Eindtermen", and passed 10 of 10 alone; no cause found. If it fails again, look for it.
- `modals.ts` `formSnapshot` counts buttons: chips that load after opening made "Onopgeslagen wijzigingen" appear; its second argument leaves a part out.

- `ai-panel.spec:415` in WebKit types within a delay of 600 ms and fails when several workers run (3 of 8 with the default workers, 0 of 20
  with one). M5.8 changes nothing in the editor.
- WebKit gives a clicked button no focus: set it before the focus is moved on.
- `onderwerpen-seed.ts` takes nothing from `grid-driver.ts`: that one imports `views.ts`, which imports the seeds.

**Gate** (2026-12-26, on `692d735d`; after it only this file changed): all checks and e2e in Chromium (945) are green. WebKit on this PC: 940
passed, 5 failed: the three known drag tests, `ai-panel.spec:415` (above) and `periodes.spec:172` (24 of 24 when run again).

**Next action:** `/step-finish` for M5.8 (gate, reviewer, PR), after what the user says about the choices of d and of the names.
Stop 2 is the user's: M-TOE-16, M-TOE-17, M-OPD-12, M-OPD-13 and M-OPD-14 on a copy of real data, with a 1.3 app next to it.

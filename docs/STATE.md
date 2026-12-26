<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.7, sub-tasks a-g done)
Branch: `step/M5.7-toets-bewerken`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

## Open questions

None yet.

## M5.7 Toets bewerken and Nieuwe toets

Plan: `PLAN.md` section 4, M5.7; decisions 58-62, 66, 67, 70, 72, 73. The branch starts at `91b7b849` (`main`, the
merge of PR #38, tag `step-M5.6`).

**Baseline** (2026-12-26): fmt, lint, typecheck and `npm test` rerun and green. Clippy, `cargo test` and e2e not rerun: the
tree is the same as `aff3ae24`, where the local gate and CI were green.

**Stop 1 is answered** (user, 2026-12-25, stop 1 of M5.4): `type` and `opties` as in `docs/reference/data-files-v3.md`, "Links and
settings" (M5 decisions 104-117). Anything beyond that text is a new question.

**Not approved:** the screens, the wording, the ARIA snapshots and Claude's own choices of this step.

### Done

- **a. Inventory** (2026-12-26): `docs/notes/M5.7-inventory.md`, 67 functions of today's windows.

- **b. Opgaven** (2026-12-26): `question-structure.ts`: opgaven that always count up, at most 20; split, merge, add,
  remove. An exam that skips an opgave stays as stored until the user changes its opgaven.
- **c. Question table** (2026-12-26): `toets-edit-vragen.ts` and `toets-edit-row.ts`: headings per opgave, Type with
  opties, the bar for several questions. A save that 1.3 cannot read asks first (`vraagVoor15`).

- **d. Tabs of Toets bewerken** (2026-12-26): Vragen, Gegevens en groepen, Observaties (`toets-edit.ts`,
  `toets-edit-gegevens.ts`). A save writes only what changed; without a change the file is not written. The first
  half of the inventory is ticked off.

**Halfway** (M5 decision 72): Toets bewerken is done. New ARIA files: `modal-toets-edit-gegevens`,
`modal-toets-edit-observaties`; changed: `modal-toets-edit`.

- **e. Nieuwe toets** (2026-12-26): `toets-nieuw.ts` has step 1 in two columns; steps 2 and 3 are the tabs of
  `toets-edit.ts` (option `terug`), which goes back to step 1 with everything filled in. The rows are shared with Toets
  bewerken (`naamRij`, `cijferRijen`, `nummeringField` in `toets-edit-gegevens.ts`). What a new exam stores equals the
  window at `91b7b849` for each numbering, PTA, Diagnostisch, "Alleen totaal" and two vakken
  (`toets-nieuw.spec.ts`). ARIA: `modal-toets-new` changed, `modal-toets-new-vragen` new.

- **f. Nieuwe poging and Verzamelkaart bewerken** (2026-12-26): "Vragen van het origineel overnemen", off by default. On:
  the questions are a full copy (points, type, opties, RTTI, bonus / diag, and onderwerpen that are stored; their column comes
  in M5.8), with the numbering of the original. Off: the file equals the one of the window at `91b7b849`
  (`nieuwe-poging.spec.ts`). The Verzamelkaart has Soort as one choice. ARIA changed: `modal-herkansing`,
  `modal-verzamelkaart`. The inventory is ticked off.

- **g. Docs and tests** (2026-12-26): design spec 4.11, and the list for the user's test in `docs/manual-test.md`,
  M-TOE-12 to 16. The schema and the `school` fixture have `type` and `opties` since M5.4 (`linkExam` in
  `tools/fixtures/eindtermen.mjs`), so no fixture was regenerated and no golden changed.

### Claude's choices, provisional (tell the user)

1. "Alleen totaal": the first tab is called Punten.
2. Schoolsoort, jaarlaag and nummering are text with the reason, not greyed buttons. "Jaarlaag", not "Klas" as on the board.
3. Something missing at the save: a message, and the tab with the field opens. Opslaan stays on without a group (it was off).
4. The greyed Taxonomie and Cijferbepaling (decision 61) are in Toets bewerken too, so both windows have the same rows.
5. Bonus / diag: N stands in grey, so that B and D stand out.
6. The bar for several questions leaves a question alone whose score is higher than the new maximum, and names it.
7. The limit and other reasons: "Een toets heeft hoogstens 20 opgaven.", "Een toets heeft minstens één vraag.", "Hier begint al een opgave."
8. A question can no longer be put in any opgave by hand: split and merge replace that (decision 59).
9. Nieuwe toets: the steps are tabs in the look of Toets bewerken, and "1 · Gegevens" goes back. There is no second
   button for step 3. Steps 2 and 3 do not repeat the fields.
10. Another numbering after going back keeps the questions and counts them again; "Alleen totaal" and back loses nothing.
11. The number that the exam gets is in the heading of step 2 as a badge.
12. Nummering is a row of buttons with short examples; the longer text is the tooltip.
13. Without a group Verder stays off, as before; every other missing field gives a message and the focus.
14. Nieuwe poging: step 2 has the three tabs of Toets bewerken. The nummering is a row of buttons there too; with "overnemen" it is
    locked on the original's, also when that skips an opgave.
15. An "Alleen totaal" original has no "overnemen": its points come along by themselves, as before.
16. Verzamelkaart of a PO: the first soort is called PO, not Toets.

### Gotchas

- `showExamEditor` serves three windows: an existing exam (`isEdit`), a new attempt (`newAttemptOf`) and steps 2 and 3
  of a new test (`terug`, without the panel with the fields).
- `wireVragen` comes after `wireSpinners`: the steppers of the table are its own.
- e2e: `toetsTab(page, 'gegevens')` before a field on another tab; `.dlg-tab[data-tab=…]`, as `.dlg` has `data-tab` too.

**Next action:** stop 2 (the user tries M-TOE-12 to 16 on a copy of real data) and the user's answers to the choices above;
then `/step-finish`.

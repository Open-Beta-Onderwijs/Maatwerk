<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.7 halfway)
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

### Claude's choices, provisional (tell the user)

1. "Alleen totaal": the first tab is called Punten.
2. Schoolsoort, jaarlaag and nummering are text with the reason, not greyed buttons. "Jaarlaag", not "Klas" as on the board.
3. Something missing at the save: a message, and the tab with the field opens. Opslaan stays on without a group (it was off).
4. The greyed Taxonomie and Cijferbepaling (decision 61) are not in Toets bewerken yet; decide at e.
5. Bonus / diag: N stands in grey, so that B and D stand out.
6. The bar for several questions leaves a question alone whose score is higher than the new maximum, and names it.
7. The limit and other reasons: "Een toets heeft hoogstens 20 opgaven.", "Een toets heeft minstens één vraag.", "Hier begint al een opgave."
8. A question can no longer be put in any opgave by hand: split and merge replace that (decision 59).

### Gotchas

- `showExamEditor` serves three windows: `isEdit` has the tabs, the question step of Nieuwe toets and Nieuwe poging
  still stacks its parts with `kindBoxFields`. Sub-tasks e and f replace that.
- `wireVragen` comes after `wireSpinners`: the steppers of the table are its own.
- e2e: `toetsTab(page, 'gegevens')` before a field on another tab; `.dlg-tab[data-tab=…]`, as `.dlg` has `data-tab` too.
- `soortKeuzeField`, `wireSoortKeuze` and `DIAG_NOTE` in `exam-fields.ts`, and the styles `.exam-gegevens`, are ready for e.

**Next action:** sub-task e, Nieuwe toets (board 152 B): in `ui/src/modals/toets-nieuw.ts` replace `kindBoxFields` with
`soortKeuzeField` and lay the form out in two columns as `.exam-gegevens`, with the rows of decision 60 and the greyed parts of
decision 61; then step 2 with one opgave and one vraag, and Observaties as step 3 (decision 67). The first test to write: a new exam
starts with one vraag and has no Aantal vragen.

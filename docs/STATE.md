<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# State

Last updated: 2026-12-26 (M5.6 a to e done, `/step-finish` runs)
Branch: `step/M5.6-leerlijn`

Phases 1-2, M1, M2 and M3 are history: `docs/archive/` (`README.md` says what is where). M3 is released:
1.3.0 on 2026-12-24.

M5.5 is merged (PR #37, `b14b89e1`, tag `step-M5.5`). The user also looked at the changes made after its review and
finds them OK (2026-12-26).

## M5.6 Instellingen › Doorlopende leerlijn

Plan: `PLAN.md` section 4, M5.6; decisions 45 and 48-50. The branch starts at `b14b89e1` (`main`).

By the user's default (2026-12-24) the step runs on through its planned stop.

### Approved and not approved

Decided by the user on 2026-12-26: decisions 48 and 49 as amended, 132, 133 and 134 (what each says is the user's; the
parts marked "Claude" there are not confirmed).

**Not approved yet:** every screen and wording of M5.6, the ARIA snapshots, and the provisional choices below.

Provisional (built as recommended, to put to the user):

1. The weak link is derived from `onder` (decision 133): no format change. Of a domein with only one of its subdomeinen
   in the hoofdstuk, only that subdomein shows.
2. A whole (sub)domein shows its name and "heel subdomein" under it; the board has only the code and "Heel subdomein".
3. With several programmes side by side the page shows one plan at a time, the newest first.
4. The window stores all onderwerpen ticked as the whole; dragging the last one in does not ("1 van 1", grey).
5. Docenten do not see "Nog niet ingepland".
6. A chip in "Nog niet ingepland" opens the window "Inplannen" on a click; up or down past the edge goes to the next klas.
7. The school year turns over on 1 August: until then exams of the old year still block lowering the periodes.
8. A periode above the number that is in use stays in the forms and the filter, with a tooltip in the forms.
9. A failed save under School now shows the reason, not only "Opslaan mislukt.".

### Done

- **a. The grid** (2026-12-26): the page for the admin, the voorzitter and secretaris, and docenten (to read);
  Eindtermen and this page share the choice of the vak and schoolsoort (`per-lijst.ts`) and their base
  (`pagina-basis.ts`). Rules in `ui/src/domain/leerlijn.ts` and `leerlijn-items.ts`.
- **b. Hoofdstuk bewerken** (2026-12-26): "+ Hoofdstuk", the window with name, klas, periodes and the tree with search
  (`ui/src/modals/leerlijn/hoofdstuk.ts`), and removing after a question. Saving a hoofdstuk stores what is all ticked
  as the whole, also when its onderwerpen were added one by one.
- **c. Moving** (2026-12-26): drag (`leerlijn-slepen.ts`), the ⋮ menu and the arrow keys on the handle for a
  hoofdstuk; drag, a menu and the window "Inplannen" or "Verplaatsen" for an onderwerp. `ui/e2e/leerlijn.spec.ts`
  covers a to c, the drag also in WebKit.
- **d. Periodes** (2026-12-26): 1 to 5 under School, admin only. Core refuses fewer when a toets or PO of this school year or later is in a periode that would go (`locks::school`, message with periode and numbers); the card shows it before. One Periode field (`exam-fields.ts` `periodeField`) for the four forms, which M5.7 reuses, and the filter; a higher periode in use stays and shows. 1.3 keeps the field and shows 5 periodes: no minimum-version guard needed.
- **e. Views and tests** (2026-12-26): the page and its two windows in the catalogue and the ARIA views, the new menu item in the specs that list the menu, design spec 4.21. The planned Stop was not held: the shots were taken and are not approved yet.
- **Before the review** (2026-12-26): "Verplaatsen…" of an onderwerp has its own icon (it had a bar chart), and the line
  under the title says nothing of two periodes in a school with one.

### Next action

The user looks at the shots and answers the provisional choices above; then `/step-finish`.

# Opdracht versions: design (step 52)

Result of the step 52 Claude Design round (PLAN-2 step 52.1, decision 132; the user's answers in
[`step-52-prompt.md`](step-52-prompt.md) and the choices of 2026-12-08). This file is the source of
truth for how versions look and behave, and for the new top bar and loading state of the shared
preview panel; the boards illustrate it. Where a board and this file disagree, this file wins.

- **Canvas:** page "versies" of <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>. The chosen
  design is board 97 (`mocks/VersieGekozen.dc.html`); the shared preview panel is board 98
  (`mocks/Voorbeeld98.dc.html`). The variant boards 88-94 stay as history.
- **Mock sources:** `mocks/Versie*.dc.html`, `mocks/Voorbeeld*.dc.html`. Building blocks:
  `VersieScherm` (board 95: the Opdrachten tab with groups, tray, preview; its `renderVals()`
  holds the tray geometry and the outline path), `VersieDialoog` (board 96: ⋮ menu and dialogs),
  `Voorbeeld` (board 99: the shared preview panel and its loading states). Data are made up.

| Board (mock file) | Covers                                                                              |
| ----------------- | ----------------------------------------------------------------------------------- |
| 88 VersieItem1    | groups on the wide grid: closed, open, gap (A, C), five versions, dark (chosen: B)  |
| 89 VersieItem2    | preview open at 1280 × 800 (chosen: B′, switch in the top bar)                      |
| 90 VersieItem3    | the preview of a version, Berichten per version (chosen: B′)                        |
| 91 VersieItem4    | ⋮ menu, Versie field in Opdracht bewerken, delete confirm (chosen: A)               |
| 92 VersieItem5    | filters on a group (chosen: B, "1 van 3 versies voldoet aan filters")               |
| 93 VersieItem6    | Kopieer naar… with a checkbox per version (chosen: A)                               |
| 94 VersieItem7    | keyboard and focus (variant B)                                                      |
| 95-96, 99         | building blocks                                                                     |
| 97 VersieGekozen  | the chosen design, every case on one board                                          |
| 98 Voorbeeld98    | the shared preview panel: new top bar (Opdrachten and Rubrics), loading (chosen: C) |

## 1. Choices (2026-12-08)

| Question                                     | Choice                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Group on the grid                            | B: stack as the exam attempts, letter badge before the name                         |
| Preview open (narrow card area)              | B′: groups do not open; the version switch sits in the preview's top bar            |
| One version (lone, with or without a letter) | no switch; "+ Versie" stays in the top bar                                          |
| ⋮ menu, Versie field, delete                 | A: after Kopiëren; a short text field with the taken letters and an error           |
| Filters on a closed group                    | B: the pill says "1 van 3 versies voldoet aan filters ▾"                            |
| Kopieer naar…                                | A: a list with a checkbox per version                                               |
| Preview top bar                              | the new layout, for Opdrachten **and** Rubrics (shared component, step 51)          |
| Preview loading                              | C: a 3 px bar under the top bar plus the page shape with "Voorbeeld wordt gemaakt…" |

## 2. Model (summary of the answers)

Every version carries `versie` ("A", "B", …) and a shared `versieGroep` id. "Versie toevoegen"
makes a full copy (Typst source, images, observaties, metadata) as the letter after the highest
in the group (A, B, C → D; A, C → D). On a lone opdracht the first use makes the original
Versie A and the copy Versie B. Deleting never re-letters. Each version keeps its own name.
Exams link one specific version; Berichten has one thread per version (`opdracht_<id>`).

## 3. The group on the grid (board 88 B)

- **Card face:** as README 4.17, plus a **letter badge** before the name on every card that has a
  letter (also a lone "Versie A"): 22 px high, min 22 px wide, radius 6, `--accent` fill, white
  13/700. An opdracht without a letter has no badge.
- **Closed group:** the lowest letter on top; the other versions behind it, offset 5 and 10 px
  right and down (opacity .85 and .6; dark .7 and .45), as the exam stack. A pill on the bottom
  edge, 14 px from the right: "3 versies ▾" (24 px, surface, `--accent-text` 12/600, shadow).
  No aggregate card.
- **Open:** a tray row is inserted under the row of the stack (DOM: directly after the stack;
  the grid uses `grid-auto-flow: row dense` so the row-mates stay in the row above). Title
  "Versies van Krachten ontbinden" (12/700, accent). The other versions as normal cards, spread
  from the stack's column (centred under it, clamped to the grid), wrapping to more rows; last a
  dashed tile "+ Versie D toevoegen" (same size). One 2 px accent outline (r 16, 8 px around the
  top card, soft accent fill) joins the top card and the tray. The pill reads "Inklappen ▴".
- **Motion:** as the exam stack: the tray opens and the cards drop from behind the top card
  (200 ms), then spread (250 ms, `cubic-bezier(.2,.8,.2,1)`); closing in reverse.
  `prefers-reduced-motion`: straight to the end state.
- Clicking a card (its name is the button) opens that version in the preview.

## 4. Preview open (boards 89, 90 B′)

- The sidebar folds as decided in step 50; two card columns on the left.
- **Groups do not open** while the preview is open. A click on a group's card or its pill
  ("3 versies") shows the top version in the preview. The card on the left then shows the
  version that is in the preview (its badge, name and description) with the 2 px accent border.
- The **version switch** lives in the preview's top bar (section 5): A | B | C as a radio group
  (one Tab stop; ← → ↑ ↓ Home End switch and load), followed by "+ Versie" (dashed 28 px button,
  `aria-label` "Versie toevoegen aan <naam>"). With one version: no switch, only "+ Versie".
- Outside its card a version is always named "Krachten ontbinden · Versie B": the preview's
  region label, the editor title, Opdrachten genereren pickers, Berichten. The page title in the
  rendered preview is the version's own name.
- Berichten in the top bar shows the shown version's thread and count.

## 5. The shared preview panel (board 98; Opdrachten and Rubrics)

Replaces the header of README 4.17 for both screens (`components/preview-panel`):

1. **Top bar** (one row, 8 px 10 px padding, bottom border): the item's icon buttons (34 px,
   icon with tooltip and `aria-label`), then Berichten with its count, then — opdrachten only —
   a 1 × 22 px `--border-strong` separator and the version part (switch when ≥ 2 versions,
   "+ Versie"); a spacer; ✕ on the right.
   - Opdracht: Kopiëren (or Kopieer naar… / Kopiëren naar mijn vak), Afdrukken, Openen in editor,
     Berichten.
   - Rubric: Dupliceren (or Kopieer naar…), Afdrukken, Bewerken, Berichten. No versions yet: no
     separator and no version part (rubrics get versions later).
2. **Name row** under it: the name (17/700, accent) and the meta line ("… · N pagina's"), full
   width. Today name and buttons share one row; they become two.
3. Body and footer as today.

`PreviewConfig` gets an optional version part (letters, the shown one, switch, add); Rubrics does
not pass it.

## 6. Loading the preview (board 98 C)

Today the panel shows a still grey page shape, so nothing seems to happen. New:

- A **3 px bar** in `--accent` under the top bar, running left to right (1.3 s,
  `cubic-bezier(.4,0,.2,1)`, a 35 % wide segment).
- The **page shape** (500 × 700, white, soft shadow, grey text lines) with
  "Voorbeeld wordt gemaakt…" (13/600, `--muted`) in the middle of the page area; when switching
  versions: "Versie B wordt gemaakt…".
- Shown only after **150 ms**; a cached preview appears at once without a flash. The body has
  `aria-busy="true"` and the text is a `role="status"`. The footer's "Pagina x van N" is empty
  meanwhile. A render error shows as today.
- `prefers-reduced-motion`: the bar stands still (full width, 35 % opacity); the text stays.

## 7. ⋮ menu, Opdracht bewerken, delete (board 91 A)

- **⋮:** Openen in de editor, Bewerken, Kopiëren, **Versie toevoegen** (in a group: "Versie D
  toevoegen"; on a lone opdracht with a hint line "Deze opdracht wordt Versie A; de kopie wordt
  Versie B."), separator, Verwijderen.
- **Opdracht bewerken:** a **Versie** field right of Naam, 200 px, one letter, upper case.
  - Lone: optional ("· optioneel"), empty; help "Leeg laten voor een losse opdracht. Vul je een
    letter in, dan toont de kaart die."
  - In a group: required; under it "In deze groep:" with the other letters as small grey chips.
  - Taken letter: 2 px `--danger` border, `aria-invalid`, and the alert "Versie B bestaat al in
    deze groep. Kies een andere letter, bijvoorbeeld D." (checked on blur and on Opslaan).
- **Delete a version:** "Versie B verwijderen?" with "Krachten ontbinden · Versie B wordt
  verwijderd, met de Berichten erbij…", the letters A, B, C with B struck through and "→ A en C
  blijven", and "Versie A en Versie C blijven zoals ze zijn: de letters schuiven niet op. Een
  nieuwe versie wordt Versie D. Toetsen die Versie B gebruiken, houden hun cijfers." Buttons
  Annuleren, Verwijderen (danger). When one version is left it shows as a normal card that keeps
  its letter.

## 8. Filters (board 92 B)

A group shows when any version matches and counts once ("2 opdrachten van 12"). Closed: the
lowest letter stays on top (fixed rule); the pill reads "**1 van 3 versies voldoet aan filters
▾**". Open: matching versions get the 2 px accent border and a chip "✓ Past bij de filters";
the others 50 % opacity, a dashed `--border-strong` border and a chip "Past niet bij de
filters"; the tray title adds "· 1 van 3 versies voldoet aan filters". Never colour alone.

## 9. Kopieer naar… (board 93 A)

Above Sectie / Docent (jij) / pincode (as today): a fieldset "Versies" with one row per version
(checkbox, letter badge, name, observatie icon); the clicked version checked ("aangeklikt").
Help: "De kopieën komen in de andere sectie als nieuwe groep met dezelfde letters. Kies je één
versie, dan wordt het een losse opdracht die zijn letter houdt." The same list in "Kopiëren naar
mijn vak".

## 10. Keyboard and focus (board 94)

- Per card: the name (button, opens the preview), ⋮, then the pill (`aria-expanded`,
  `aria-label` "3 versies van Krachten ontbinden tonen"). Opening moves focus to the first
  version in the tray; the tray (`role="group"`, named by its title) follows the stack in the
  DOM; Esc in the tray closes it and returns focus to the pill.
- In the preview: the version switch is one Tab stop with arrow keys; Esc closes the preview as
  today and returns focus to the card of the shown version.
- Focus ring `2px solid --accent`, offset 2, on the card (around the card when its name has
  focus), pill, ⋮, switch and tiles.

## 11. Decisions after the design round (user, 2026-12-08; PLAN-2 decisions 151-156)

These override the sections above where they differ.

- **Page title (151):** "Krachten ontbinden · Versie B" everywhere a version is named on a page:
  the preview, Afdrukken, the student PDFs and the answer key of Opdrachten genereren. The screens
  pass this title to Typst; the template does not change, so the goldens stay. A lone opdracht
  without a letter keeps its plain name.
- **Next letter (152):** "Versie toevoegen" gives the letter after the highest in the group
  (letters of versions outside the user's vak count). Deleting the highest lets that letter come
  back; a letter is never moved. The delete dialog works out the real next letter ("Een nieuwe
  versie wordt Versie C" after deleting C from A, B, C). After Z the action is disabled with a
  tooltip.
- **Lone opdracht with a letter (153):** keeps its letter on the first "Versie toevoegen" (C stays
  C, the copy is D). Only an opdracht without a letter becomes A.
- **Kopiëren (154):** a plain copy is a lone opdracht without `versie` and `versieGroep`.
  "Versie toevoegen" is the only way into a group. A new version keeps the name as it is (no
  " (kopie)").
- **Versions in another vak (155):** versions outside the user's vak scope are not shown or
  counted (a group with one version left in scope looks like a lone card); their letters stay
  taken (the "In deze groep:" chips show them, the core checks against them). "Versie toevoegen"
  copies the clicked version. "+ Versie" and ⋮ "Versie toevoegen" appear only where the user may
  edit (own vak, not a Gast); the switch shows for everyone.
- **Delete (156):** deleting a version leaves its Berichten thread on disk as today
  (Gegevenscontrole lists it); the dialog drops "met de Berichten erbij".
- **Model:** `versie` is one letter A-Z, upper case; a lone opdracht may have one without
  `versieGroep`. `versieGroep` is the id of the opdracht that started the group. The core refuses
  a duplicate letter in a group or a bad value; Gegevenscontrole reports both. The first
  opdracht saved with a `versie` raises `minAppVersion` to 0.45.0 (the write guard rubrics and
  total exams use), because the 0.44 edit modal rebuilds `opdracht.json` from its form and would
  drop the fields.
- **Kopieer naar… / Kopiëren naar mijn vak (52b):** the core copy takes a list of ids, checks the
  PIN once and gives the copies one new group; new ids are unique within one call (today's ids
  are the time in milliseconds).
- The preview cache (keyed per opdracht id and revision) needs no change.

## 12. Button order (user, 2026-12-08)

Overrides sections 5 and 7 where they differ. The ⋮ menu and the preview's top bar list the
item's actions in the same order:

- **Opdracht ⋮:** Openen in de editor, Bewerken, Kopiëren, Afdrukken, Versie (D) toevoegen,
  separator, Verwijderen.
- **Opdracht top bar:** Openen in editor (the `</>` icon of the menu), Bewerken (new: opens
  Opdracht bewerken), Kopiëren, Afdrukken, separator, A | B | C, "+ Versie"; a spacer;
  Berichten; ✕. Berichten sits on the right next to ✕, where its drawer slides in.
- **Rubric top bar:** Bewerken, Dupliceren, Afdrukken (the ⋮ menu's order); a spacer;
  Berichten; ✕. A Gast keeps Kopieer naar…, Afdrukken.

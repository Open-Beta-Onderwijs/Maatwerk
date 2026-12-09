# Claude Design prompt: Opdracht versions (step 52)

The prompt the user gives Claude Design for the step 52 design round (PLAN-2 step 52.1, decision
132; the user's answers of 2026-12-08 below). The text between the lines is pasted as is. Attach
the screenshots `screen-opdrachten` and `screen-toetsen` (visual baselines,
`ui/e2e/visual-baselines/visual-ci-chromium-win32/`) with it. The pick goes to
`step-52-versies.md`.

User's answers (2026-12-08):

- "Versie toevoegen" makes a **full copy** (Typst source, images, observaties, metadata).
- Opdrachten genereren: exams keep linking **one specific version** (as today, by opdracht id);
  the group is only how the cards are shown. Pickers list each version on its own.
- Kopieer naar…: the dialog offers **a checkbox per version**.
- Berichten: **one thread per version** (`opdracht_<id>`, as exam attempts each have theirs).
- Preview panel and the narrow card area (panel open): **Claude Design proposes** variants.
- Filters and search: a group shows when any version matches; the group counts once; opened,
  the matching versions are marked and the others dimmed.
- Model: every version carries `versie` ("A", "B", …) and a shared `versieGroep` id. Deleting any
  version (A included) leaves the others as they are; letters are never re-lettered.

---

We continue in the existing Maatwerk canvas (boards 1-87). Put the new boards on a new page
"versies", numbered from 88. Use the design system exactly: tokens, buttons, inputs, pills and
the ⋮ menu of boards 1 Fundament and 4 Knoppen. Start from board 58 OpdrachtenVoorbeeld
(Opdrachten cards with the preview panel), board 87 (the chosen filter sidebar) and boards 55-56
ToetsenStapelA2/A3 (the exam attempt stack: the model to follow). Light theme unless a board says
otherwise. Font `'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`. All UI text is
Dutch. All names are made up.

## Today (board 58, board 87 and the attached screenshots)

The Opdrachten tab has the filter sidebar on the left (Schoolsoort, Jaarlaag, Observatie with a
search box) and a grid of opdracht cards, three per row. A card (fixed height, ~196 px): the name
(15/650, accent) and ⋮ (Openen in de editor, Bewerken, Kopiëren, Verwijderen), the description
(at most three lines), "<schoolsoort> · <vakken>", and a bottom row with the jaarlagen boxes and
the linked observatie icons. Clicking a card opens the **preview panel** on the right half: the
cards move into two narrower columns on the left, the sidebar folds into a "Filters (n)" button,
and the panel shows a top bar of icon buttons (Kopiëren, Afdrukken, Openen in editor, Berichten,
✕), the name, a meta line and the rendered Typst pages. On a 1280 × 800 window with the panel
open only one or two card rows fit on screen.

On Toetsen, an exam with resits is a **stack** (boards 55-56): the Verzamelkaart on top with the
attempt cards behind it (5 px offset, fading), a pill "<N> pogingen ▾" on its bottom edge; opened,
a tray row is inserted under the stack's row and the attempts slide out and spread, inside one
accent outline around the Verzamelkaart and the tray.

## Fixed rules (decided)

- **Versions of an opdracht** are lettered A, B, C, …: variants of one opdracht (other numbers,
  contexts or difficulty) that a teacher hands out side by side.
- ⋮ **"Versie toevoegen"** makes a full copy (source, images, observaties, metadata) as the next
  letter. On a lone opdracht the first use makes the original **Versie A** and the copy
  **Versie B**. Each version keeps its own name (copied, editable); the card shows its letter.
- **Deleting** a version never re-letters the others: deleting B from A, B, C leaves A and C; the
  next "Versie toevoegen" gives D. When one version is left it shows as a normal card that keeps
  its letter.
- **Opdracht bewerken** gets a "Versie" field: optional for a lone opdracht, required in a group,
  unique within the group (an error message when taken).
- There is **no aggregate card**: unlike the Verzamelkaart, nothing is summed over versions. The
  card on top of a closed group is the lowest letter.
- Each version is its own opdracht everywhere else: its own preview, its own Berichten thread,
  its own editor; exams link one specific version. Wherever an opdracht is named outside its
  card (pickers in Opdrachten genereren, the editor title, Berichten), the letter is added:
  "Krachten ontbinden · Versie B".
- **Filters and search:** a group is shown when any version matches and counts once in "24
  opdrachten"; opened, the matching versions are marked and the others dimmed (not by colour
  alone).
- **Kopieer naar…** (and Kopiëren naar mijn vak) on a version in a group: the dialog lists the
  group's versions with a checkbox each (the clicked one checked); the copies arrive as a new
  group with the same letters (one checked: a lone opdracht that keeps its letter).

## What to design (three or four variants each, named A, B, C, D)

One board per item, variants side by side, each with a short note on its trade-offs, and mark
the one you recommend. Items 1-3 come in matching sets (variant A of item 1 goes with variant A
of items 2 and 3).

1. **The group on the full-width grid (1920 × 1080)**, three versions A, B, C: closed and opened.
   Follow the exam stack (boards 55-56) unless a variant says why not. Explore: the pill text
   ("3 versies ▾"), where the letter sits on each card (a pill next to the name like the
   attempt label, a letter badge, or in the meta line), the tray title ("Versies van Krachten
   ontbinden"), and a group with a gap (A, C) and one with five versions (wraps to a second tray
   row).
2. **The group with the preview panel open at 1280 × 800 (the hard case)**: two card columns,
   one or two rows visible. Variants to consider: the stack opens inline as on the wide grid;
   the group never opens here and the panel switches versions; a compact list of the versions
   under the card; something better. Show what happens when the teacher clicks a closed group,
   and how the selected version is shown on the cards.
3. **The preview panel for a version in a group**: how the teacher moves between A, B, C (for
   example a segmented switch "A | B | C" in the panel's top bar or under the name, or only by
   clicking cards), how the panel says which version it shows, where ⋮ "Versie toevoegen" is
   reachable from the panel (if at all), and what the Berichten button shows (the thread of the
   shown version).
4. **The ⋮ menu and Opdracht bewerken**: the menu with "Versie toevoegen" (its place among
   Openen in de editor, Bewerken, Kopiëren, Verwijderen); the Versie field in the edit modal for
   a lone opdracht (empty, optional) and in a group (required, the taken letters shown, an error
   "Versie B bestaat al in deze groep"); the confirm dialog for deleting a version from a group
   (it says the other letters stay).
5. **Filters active on a group**: the Observatie filter matches only Versie B; closed (does the
   closed group hint that only B matches?) and opened (A and C dimmed, B marked).
6. **Kopieer naar… with versions**: the dialog with one checkbox per version, the clicked one
   checked, and the target choice as today.
7. **Keyboard and focus** on one variant: opening and closing a group from the keyboard (the
   pill is a button with `aria-expanded`), Tab order through an opened group, moving between
   versions in the panel with the arrow keys, Escape.

## Example content (made up)

Natuurkunde teacher Sanne de Wit. Opdrachten (Havo, klas 4 and 5): "Krachten ontbinden" with
Versie A, B, C (the same exercise with other angles and masses; B linked to the observatie
"Vectoren tekenen", A and C to "Krachten ontbinden"), "Eenparig versnelde beweging" with Versie A
and C (B was deleted), "Weerstand en stroom" (lone, no letter), "Energiebehoud" (lone, Versie
A left after its B was deleted), and eight more lone opdrachten. Observaties: "Krachten
ontbinden", "Vectoren tekenen", "Eenheden omrekenen", "Grafiek aflezen", and so on.

## Constraints

- Light theme for every variant; also one dark-theme frame per variant of item 1.
- Text contrast at least 4.5:1; marking and dimming not by colour alone; every control keyboard
  reachable with a visible focus ring; a `prefers-reduced-motion` fallback for every animation.
- Do not change the top bar, the filter sidebar, the exam stacks or the preview panel's existing
  buttons; reuse the stack's motion and outline where the group follows it.

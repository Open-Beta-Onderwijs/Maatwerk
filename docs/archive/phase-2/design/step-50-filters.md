# Filters in a sidebar: design (step 50)

Result of the step 50 Claude Design round (PLAN-2 step 50.2, decision 128; the user's choices of
2026-12-07). This file is the source of truth for the look and behaviour of the filters; the
boards illustrate it. Where a board and this file disagree, this file wins. The inventory of
today's filters is [`step-50-inventory.md`](step-50-inventory.md), the design prompt
[`step-50-prompt.md`](step-50-prompt.md).

- **Canvas:** page "filters" of <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>. The chosen
  design is board 87 (`mocks/FilterGekozen.dc.html`). The variant boards 81-85 stay as history.
- **Mock sources:** `mocks/Filter*.dc.html`. The building block is `FilterScherm` (board 86,
  Tweaks: variant, tab, theme, size, preview, drawer, compact, user menu, focus, Tab order). Its
  `renderVals()` holds the layout arithmetic and the selection rules below; the item boards and
  board 87 import it. The mock's data are made up.

| Board (mock file) | Covers                                                                            |
| ----------------- | --------------------------------------------------------------------------------- |
| 81 FilterItem1    | Toetsen at 1920 and 1280, light and dark, variants A-D (chosen: A + compact view) |
| 82 FilterItem2    | Opdrachten: long Observatie list with search; preview open (chosen: A)            |
| 83 FilterItem3    | narrow window and drawer: 1024 × 700, 1280 × 800 with preview (chosen: A)         |
| 84 FilterItem4    | Leerlingen search field, Gebruikers with only Vak (chosen: A and C)               |
| 85 FilterItem5    | keyboard and focus (variant A; approved)                                          |
| 86 FilterScherm   | building block                                                                    |
| 87 FilterGekozen  | the chosen design, every case on one board, plus sizes and rules                  |

Variants (history): A = 240 px, bold headings, "Alles · Niets" links; B = white panel with an
"Alle" checkbox per group; C = 280 px with a border and counts; D = compact 220 px.

## 1. Choices (2026-12-07)

| Question                         | Choice                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| Sidebar look                     | A (board 81)                                                                                |
| Compact view                     | new switch "Compacte weergave" in the user menu; for now it only tightens the sidebar (2.6) |
| Alles / Niets                    | text links "Alles · Niets" next to each multi-choice heading                                |
| "Wis filters"                    | turns **every** option back on (show everything), not off                                   |
| Opdrachten with the preview open | A (board 82): sidebar folds into "Filters (n)"                                              |
| Narrow window                    | A (board 83): drawer under the top bar, changes apply at once, "Wis filters" and "Klaar"    |
| Leerlingen search, narrow        | A (board 84): the search field moves to the title row                                       |
| Gebruikers                       | C (board 84): a sidebar with only the Vak group                                             |
| Keyboard                         | as board 85                                                                                 |

## 2. Wide windows (≥ 1200 px, no preview open)

### 2.1 Layout

- Sidebar and results are **one centred container**: max width 1400 + 240 + 32 = **1672 px**,
  padding 0 24 px. On 1920 the results column is 1352 px, so the cards keep today's width
  (3 columns, gap 16 × 36). Between 1200 and 1672 px the container fills the window and the
  results narrow; card grids use 3 columns from 1000 px of results width, otherwise 2.
- **Title row** (h1 24/650 `--accent-text`, buttons right) runs over the full container width
  and is sticky under the top bar together with the chip row (2.4). The Schooljaar select leaves
  the title row (it moves into the sidebar).
- **Sidebar:** 240 px, 32 px gap to the results, starts under the title row, `position: sticky`
  at the bottom of that sticky header; when it is taller than the window it scrolls on its own
  (height = window − top bar − header; thin scrollbar). `<aside aria-label="Filters">`. Step 53b
  (decision 159, board 101): a 1 px `--border` line down the middle of the 32 px gap, from the
  top of the filters to the bottom of the window (the sidebar's right border).

### 2.2 Groups

Every group is a `fieldset` with a `legend`; groups cannot fold, no counts per option.

- Legend 13/700 `--text`, sentence case, 8 px below it; **24 px** between groups; no dividers.
- Multi-choice groups: checkboxes (16 px, `accent-color: --accent`), label 14 px, row height
  30 px, 10 px between box and label. Right of the legend two text links, 12 px
  `--accent-text`: **"Alles · Niets"** (`aria-label` "Schoolsoort: alles aanvinken" etc.).
  On a list with a search box they act on the visible (matching) options only.
- Single-choice groups: radio buttons in the same rows (Eigen, Vak, Toetstype).
- Schooljaar: a group with the legend "Schooljaar" and a 36 px select (full width).

### 2.3 Order and contents

Top to bottom, only the groups a tab has:

| #   | Group         | Kind                                                                                                                                                                                                           | Tabs                                                                                                            |
| --- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Zoek leerling | search field (36 px, magnifier inside)                                                                                                                                                                         | Leerlingen                                                                                                      |
| 2   | Schooljaar    | select                                                                                                                                                                                                         | Leerlingen, Groepen, Toetsen                                                                                    |
| 3   | Vak           | radio: Alle vakken, Biologie, Natuurkunde, Scheikunde, Wiskunde                                                                                                                                                | admin (Groepen, Opdrachten, Gebruikers); teacher on Opdrachten: radio "Mijn vak" / "Alle vakken" (decision 136) |
| 4   | Toetstype     | radio: Alle toetstypes, Toets, PO                                                                                                                                                                              | Observaties                                                                                                     |
| 5   | Eigen         | radio: "Alle toetsen" / "Eigen toetsen" (word per tab)                                                                                                                                                         | teacher tabs that have it today                                                                                 |
| 6   | Schoolsoort   | checkboxes, from `school.json`                                                                                                                                                                                 | all but Gebruikers                                                                                              |
| 7   | Jaarlaag      | checkboxes: Klas 1-6; wi: Onderbouw, Wiskunde A-D                                                                                                                                                              | all but Gebruikers                                                                                              |
| 8   | Klas          | checkboxes Klas 1-6                                                                                                                                                                                            | wi only                                                                                                         |
| 9   | Observatie    | checkboxes with icon + name, own search box "Zoek observatie" and a list of max **264 px** high that scrolls; under the search box "4 van 30 observaties" (`aria-live`); "Geen observatie gevonden" when empty | Opdrachten                                                                                                      |

**Gebruikers (admin):** a sidebar with only the Vak group (board 84 C), same place as the Vak
filter on the other admin tabs. Today's hidden `getAdminSubjectFilter()` becomes this visible
group.

### 2.4 Selection rules and chips

- **Default: everything on** (as today: "all"). A group filters when not all its options are on.
- **"Wis filters"** turns every option of every group back on, sets Vak and Toetstype to "Alle"
  and leaves Schooljaar, Eigen and the search text alone. **"Niets"** turns a group off; then
  nothing matches and the results show "Geen toetsen bij deze filters." with a "Wis filters" link.
- **Chip row** under the title row, above the results, in the sticky header, left edge aligned
  with the results column. Chips: 30 px pills, `--accent` border, soft accent fill,
  `--accent-text` 13/600, × icon; the whole chip is the button
  (`aria-label` "Filter Havo verwijderen"). Per active group:
  - 1-3 options on: one chip per option ("Havo", "Wiskunde B", observatie with its icon);
  - more than 3 on: one chip "Observatie: 26 van 30";
  - none on: one chip "Geen klas".
    × on an option chip turns that option off; when it was the only one on, or on a group chip,
    the group goes back to everything on.
- **Amended (user, 2026-12-07, after the design round):**
  - The Observatie group's all-off chip reads **"Observatie: geen"** (not "Geen observatie",
    which reads like the "Zonder observatie" option); the other groups keep "Geen klas" etc.
  - **"Zonder observatie"** (decision 137) is the Observatie group's first option, on by default,
    pinned above the list: the search never hides it, and "Alles · Niets" include it only when
    the search box is empty.
  - The teacher's **Vak** group on Opdrachten ("Mijn vak" / "Alle vakken", decision 136): "Alle
    vakken" is a chip; "Wis filters" sets it back to **"Mijn vak"** (the admin's Vak goes to
    "Alle vakken", its default).
  - Single-choice chips (choice made without the user): admin Vak "Wiskunde"; Toetstype
    "Alleen toetsen" / "Alleen PO"; × sets the group back to its default.
  - "Niets" keeps today's filter logic: items without schoolsoort or jaarlagen still pass, so the
    empty message shows only when nothing is left.
- After the chips: **"Wis filters"** (text button, 13/600 `--accent-text`) when any filter is
  active; right-aligned the count where the tab has one ("10 opdrachten van 24",
  "16 leerlingen van 24", "N observaties"; `aria-live="polite"`). With no active filter only the
  count shows; tabs without a count show no row at all.
- **Eigen, Schooljaar and the search text are not chips** and do not count in "Filters (n)".
- Remembered as today: schoolsoort, jaarlaag, klas and Eigen per user on this PC; admin Vak and
  Observatie reset at login; Toetstype resets at logout (fixes today's bug).

### 2.5 Opdrachten preview panel

When a card is clicked the preview opens as today (board 58: right half, sticky, cards in two
columns in the left half). **While it is open there is no sidebar:** the sidebar slides out to the
left and becomes the "Filters (n)" button next to the title; the container keeps its wide width
(1672 px), so the panel gets half of it. Closing the preview (✕ or clicking the card again) brings
the sidebar back with the same choices. The chips stay. Step 53b (decision 169, board 108): the
sidebar slides and fades out while the preview slides in and the cards move, together, 240 ms
ease-out (the cards start where they stood with the sidebar, so the grid does not jump); the
Filters button fades in after 120 ms; closing plays it backwards. Reduced motion: a 150 ms
crossfade only.

### 2.6 Compacte weergave

A new row in the user menu (README 3.6), **under Accentkleur and above "Foto wijzigen"**:
"Compacte weergave" with a switch (34 × 20 px, `role="switch"`, `aria-checked`), saved per user
like Thema: `preferences.compact` (boolean, additive) in the user's own `gebruikers/<id>.json`
(user, 2026-12-07), so it follows the teacher to every PC. For now it only changes the sidebar (and drawer) spacing:

| Value                  | Normal | Compact |
| ---------------------- | ------ | ------- |
| Option row height      | 30 px  | 24 px   |
| Gap between options    | 2 px   | 0       |
| Gap between groups     | 24 px  | 14 px   |
| Legend to first option | 8 px   | 4 px    |

Font sizes do not change. More compact rules may follow later (user, 2026-12-07); implement it
as one class on the app root (`.compact`) driving CSS custom properties.

## 3. Narrow windows (< 1200 px) and the drawer

- No sidebar; container max 1400 px as today. In the title row, right after the h1, a secondary
  button with the funnel icon: **"Filters (n)"** (n = number of chips; "Filters" when none;
  accent border and soft fill when n > 0). `aria-expanded`, `aria-controls`.
- The chip row stays under the title row (sticky).
- **Drawer:** 320 px from the left, **under the top bar** (top 56 px) to the bottom, surface
  colour, shadow `0 0 40px rgba(16,24,40,.28)`; scrim `rgba(16,24,40,.42)` over the content.
  `role="dialog" aria-modal="true"`, heading "Filters" (18/700) with ✕ ("Filters sluiten") at the
  right; the same groups as the sidebar, scrolling; footer with "Wis filters" left and "Klaar"
  (primary) right.
- **Changes apply at once** (as today): results and the n on the button update behind the scrim.
- Opening moves focus to ✕; Tab stays inside; **Esc**, ✕, "Klaar" or a click on the scrim close
  it and focus returns to "Filters (n)". Slide in 250 ms `cubic-bezier(.2,.8,.2,1)`;
  `prefers-reduced-motion`: fade only.
- **Leerlingen:** below 1200 px the search field moves into the title row (240 px, after
  "Filters (n)"), not into the drawer.
- 900 × 600 (smallest window): the title row wraps when the buttons do not fit next to the title
  and "Filters (n)".

## 4. Keyboard and focus (board 85)

- **Tab order:** title row buttons, then the sidebar top to bottom (Schooljaar select; a radio
  group is one stop; per multi group "Alles", "Niets", then every checkbox; the Observatie search
  box before its list), then the chips, "Wis filters", then the results. In the drawer: ✕ first,
  then the groups, then the footer.
- Arrow keys inside a radio group move and select (native radio behaviour); space toggles a
  checkbox; Enter or space on a chip removes it and focus moves to the next chip, or to
  "Wis filters" after the last one (never to the top of the page).
- Focus ring: `2px solid --accent`, offset 2, on checkboxes, radios, chips, links and buttons;
  inputs and selects get the accent border plus the 3 px soft ring (README 3.2). Only on
  `:focus-visible`.

## 5. Accessibility

- Contrast ≥ 4.5:1 in both themes; the active state is a checked box or a chip, never colour
  alone.
- The count is an `aria-live="polite"` region; chips name what they remove.
- Every control is a native `input`, `select` or `button`.

## 6. What does not change

The top bar, the cards, the stacks, the preview panel itself and what each filter does (the
filter logic stays as in the inventory; only the "Wis filters" target is new). The old popover
chips (`shell/filter-bar.ts` popovers, `.filter-btn`) go.

## 7. Built (step 50, 2026-12-07)

Choices made while building, without the user (to confirm):

- The sidebar starts under the chip row: the title row and the chip row together are the
  sticky head, and the sidebar sticks under it (`--fs-top`, measured).
- Toetsen keeps its test-type legend at the right end of the chip row.
- The Eigen group's legend is "Eigen"; the radio labels are today's ("Alle toetsen" /
  "Eigen toetsen" etc.).
- 2 card columns below 1000 px of results: with the sidebar that is a window under 1320 px
  (so 1280 × 800 shows 2 columns); the Opdrachten card slots follow.
- After the last chip is removed the focus goes to the screen title (`tabindex=-1`).
- Step 50c: copying a rubric to wiskunde asks for the variants also with "Koppelingen
  weglaten" (the core checks them the same way for every copy).

## 8. Checked sizes

1920 × 1080 and 1280 × 800 (light, dark, compact), 1024 × 700 and 900 × 600 (drawer), Opdrachten
with the preview at 1920 and 1280 (board 87).

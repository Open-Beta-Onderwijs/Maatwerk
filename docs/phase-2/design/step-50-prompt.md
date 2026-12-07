# Claude Design prompt: Filters in a sidebar (step 50)

The prompt the user gives Claude Design for the step 50 design round (PLAN-2 step 50.2, decision
128; the user's answers of 2026-12-07 below). The text between the lines is pasted as is. Attach
the two screenshots `screen-toetsen` and `screen-opdrachten` (visual baselines,
`ui/e2e/visual-baselines/visual-ci-chromium-win32/`) with it. The inventory of today's filters is
`step-50-inventory.md`.

User's answers (2026-12-07):

- Below ~1200 px the sidebar becomes a "Filters (n)" button with a drawer; the active filters
  stay visible as removable chips above the results.
- Wide windows: the sidebar uses the empty band; the content need not stay centred. Claude's
  advice (common practice in web shops and admin apps): sidebar and results form **one** centred
  container whose maximum width grows by the sidebar's width (1400 + ~264 px). On a very wide
  window both margins grow equally; between ~1200 px and that width the container fills the
  window and the results narrow. So the results move right by half the sidebar's width rather
  than the sidebar hanging in the left margin.
- With the Opdrachten preview panel open, the sidebar folds into the drawer button (cards keep
  two columns).
- No counts per option. Every group always open; only the long Observatie list gets a search box
  and its own scroll area. No button to hide the sidebar.
- Into the sidebar: the filter groups, Toetstype and Eigen as groups, the Schooljaar select at
  the top, and the Leerlingen search box. The "N opdrachten" count stays above the results.
- Gebruikers (admin) gets the sidebar with only the Vak group.
- Remembered as today (schoolsoort, jaarlaag, klas, Eigen per user on this PC); the toetstype
  resets at logout.

---

We continue in the existing Maatwerk canvas (boards 1-80). Put the new boards on a new page
"filters", numbered from 81. Use the design system exactly: tokens, buttons, inputs, chips and
checkboxes of boards 1 Fundament and 4 Knoppen; board 56 ToetsenStapelA3 (Toetsen as cards) and
board 58 OpdrachtenVoorbeeld (Opdrachten cards with the preview panel) are the screens to start
from. Light theme unless a board says otherwise. Font
`'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`. All UI text is Dutch. All names
are made up.

## Today (the attached screenshots)

Under the sticky top bar each tab has a sticky title row and a full-width filter strip. Each
filter is a 32 px pill button with a funnel icon ("Alle schoolsoorten", "Alle jaarlagen",
"Alle toetsen" / "Eigen toetsen", ...). Clicking a pill opens a popover with the options as
toggle buttons plus "Alles" and "Niets"; so the options are hidden and every change takes two
clicks. The page content is at most 1400 px wide and centred, with 24 px padding; on a 1920 px
window about 260 px stay empty on each side. Card grids have three columns. On Opdrachten,
clicking a card opens a preview panel that takes the right half of the content (sticky); the
cards then move to two columns in the left half.

## Fixed rules (decided)

- **A filter sidebar on the left of every tab that has filters**, always open, like a web shop.
  Groups are introduced by a heading (a `fieldset` with a `legend`); options are shown directly
  as checkboxes (multiple choice) or radio buttons (single choice), no popovers. No counts per
  option. Groups cannot fold and the sidebar cannot be hidden.
- **Sidebar contents, top to bottom** (only the groups a tab has):
  1. Leerlingen only: the search field ("Zoek leerling").
  2. Schooljaar (a select; Leerlingen, Groepen, Toetsen).
  3. Vak (admin only, single choice: Alle vakken, Biologie, Natuurkunde, Scheikunde, Wiskunde).
  4. Toetstype (Observaties only, single choice: Alle toetstypes, Toets, PO).
  5. Eigen (teacher, single choice or a switch: e.g. "Alle toetsen" / "Eigen toetsen").
  6. Schoolsoort (multi: e.g. Mavo, Havo, Vwo).
  7. Jaarlaag (multi: Klas 1-6; for Wiskunde: Onderbouw, Wiskunde A, B, C, D).
  8. Klas (Wiskunde only, multi: Klas 1-6).
  9. Observatie (Opdrachten only, multi, icon + name; can be 30+ items, so it gets its own
     search box and a scroll area of limited height).
- **Above the results:** the active filters repeated as removable chips ("Havo ×", "Klas 4 ×")
  plus "Wis filters" when any filter is active, and the count ("24 opdrachten") where a tab has
  one. Nothing shows when no filter is active.
- **Wide windows:** sidebar and results are one centred container; its maximum width is today's
  1400 px plus the sidebar's width, so the cards keep today's width on wide windows. The sidebar
  is sticky under the top bar and scrolls on its own when it is taller than the window.
- **Below ~1200 px** and **whenever the Opdrachten preview panel is open**: no sidebar; a
  "Filters (n)" button (n = number of active filters) in the title row opens a drawer from the
  left with the same groups; the active-filter chips stay above the results.
- Gebruikers (admin) gets a sidebar with only the Vak group.

## What to design (three or four variants each, named A, B, C, D)

One board per item, variants side by side, each with a short note on its trade-offs, and mark
the one you recommend. Items 1-3 come in matching sets (variant A of item 1 goes with variant A
of items 2 and 3).

1. **Toetsen at 1920 × 1080 and 1280 × 800**, teacher of Wiskunde (so Klas shows), filters
   Schoolsoort = Havo and Jaarlaag = Wiskunde B active, Eigen on. Explore:
   - sidebar width (220-280 px) and how a group looks: heading style, spacing, dividers or not;
   - how "Alles" / "Niets" per multi group is offered (small text links next to the heading, a
     first "Alle" checkbox, or none and only "Wis filters");
   - where Schooljaar sits (top of the sidebar as a select, or a small heading-less select);
   - the active-filter chip row: its place (under the title row, above the cards) and whether
     it is part of the sticky header;
   - how the sticky title row relates to the sidebar (the sidebar starts under the title row,
     or beside it from the top).
2. **Opdrachten at 1920 × 1080**: (a) no card chosen, sidebar with Schoolsoort, Jaarlaag and a
   long Observatie list (30 items, its search box, one item typed "verb" filtering it); (b) the
   preview panel open: the sidebar folded into "Filters (n)", the cards in two columns, the
   panel on the right. Show the transition between (a) and (b) as a note.
3. **The narrow window and the drawer**: 1024 × 700 (Toetsen) with the drawer closed (the
   "Filters (2)" button and the chips) and open (over the cards, with a scrim, a close button and
   focus inside); plus 1280 × 800 Opdrachten with the panel open and the drawer open. Say whether
   changes apply at once (recommended: yes, as today) or need a "Toepassen" button.
4. **Leerlingen and Gebruikers at 1920 × 1080**: the search field at the top of the sidebar
   (what happens to it in the drawer below 1200 px: stays in the title row, or goes into the
   drawer); Gebruikers with only the Vak group (does a one-group sidebar look right, or should
   the Vak be a select in the title row instead: show both).
5. **Keyboard and focus** on one variant: Tab order (title row, sidebar groups top to bottom,
   active chips, results), arrow keys within a radio group, the focus ring on a checkbox and a
   chip, Escape closes the drawer and returns focus to "Filters (n)".

## Example content (made up)

Wiskunde teacher Lotte van Dam. Schoolsoorten: Mavo, Havo, Vwo. Toetsen (schooljaar 2026-2027):
"H3 Kwadratische verbanden" (Havo, Wiskunde B, PTA), "H4 Goniometrie" (Vwo, Wiskunde B, PTA),
"Practicum statistiek" (Havo, Wiskunde A, PO), "Rekentoets" (Mavo, klas 3, toets), and six more.
Opdrachten: 24, each linked to one observatie; observaties such as "Verband herkennen", "Formule
opstellen", "Eenheden omrekenen", "Grafiek aflezen", "Verbanden tussen grootheden", ... (30).

## Constraints

- Light theme for every variant; also one dark-theme frame per variant of item 1.
- Text contrast at least 4.5:1; the active state not by colour alone (a checked box, a chip);
  every control keyboard reachable with a visible focus ring; a `prefers-reduced-motion`
  fallback for the drawer.
- Do not change the top bar, the cards, the stacks or the preview panel themselves.
- The app's smallest window is 900 × 600. Desktop only.

---

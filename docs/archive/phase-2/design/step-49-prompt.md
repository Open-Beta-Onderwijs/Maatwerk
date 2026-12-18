# Claude Design prompt: Login categories (step 49)

The prompt the user gives Claude Design for the step 49 design round (PLAN-2 step 49.2, decision
130; the user's answers of 2026-12-06 below). The text between the lines is pasted as is. Attach
the two screenshots `login-start` and `startup` (visual baselines, light) with it.

User's answers (2026-12-06): Docenten line first; a voorzitter/secretaris who also teaches keeps
two tiles (as today); teachers sorted alphabetically, the entry stagger capped, the afkorting
shown under the name.

---

We continue in the existing Maatwerk canvas (boards 1-73). Put the new boards on a new page
"login", numbered from 74. Use the design system exactly: tokens, buttons, inputs and avatars of
boards 1 Fundament and 4 Knoppen, and board 5 Inlogscherm as the starting point (its start state,
the vak tiles, the avatar flight and the PIN block stay as they are). Light theme unless a board
says otherwise. Font `'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`. All UI text
is Dutch. All names are made up.

## Today (board 5 and the attached screenshots)

After a vak tile is chosen, the vak tiles shrink to 112 × 112 at the top and the users fade in,
grouped in rows: a 150 px muted label column on the left (DOCENTEN, SECTIEVOORZITTER,
SECTIESECRETARIS, GAST, BEHEER), the tiles wrapping to its right, a thin divider between groups.
A tile is 96 px wide: an 80 px avatar (photo or initials, the user's own 3 px ring colour) and
the first name. Teachers have round avatars; voorzitter, secretaris, Gast and the admin have
rounded squares (radius 18). The panel is at most 960 px wide and scrolls vertically when there
are many teachers. Picking a tile flies the avatar to the PIN block (unchanged by this round).

Problems: with 30+ teachers the role groups end up below the fold; two teachers with the same
first name look the same; Sectiesecretaris and Gast each take a whole row for one tile; nothing
adapts to a narrow window (below ~870 px the vak tiles are clipped).

## Fixed rules (decided)

- One line per login category, in this order:
  1. **Docenten**: every active teacher of the vak, sorted alphabetically (voornaam, then
     achternaam). Each tile shows the first name and, under it, the **afkorting** (so "Jan" and
     "Jan" become "Jan · VRI" and "Jan · JAN", or the afkorting on its own small line: show the
     options).
  2. **Sectievoorzitter & -secretaris**: one line with the label "Sectievoorzitter &
     -secretaris"; the voorzitter and the secretaris side by side, each tile saying which role it
     is (a small caption under the name, e.g. "voorzitter" / "secretaris"). Either may be
     missing (show one tile alone, and the line hidden when both are missing).
  3. **Gast and Admin** side by side on one line, each with its own label ("Gast" and
     "Beheer"). There is at most one Gast per vak screen (the Gastaccount is per sectie and the
     screen shows one vak), and it is shown only when the admin switched it on; without it the
     Admin tile stands alone with its label.
- A voorzitter or secretaris who also teaches the vak keeps **two tiles**: the round one on the
  Docenten line (logs in as teacher) and the square one on the role line (logs in with the
  sectie rights).
- The entry animation's stagger stops growing after about 10 tiles (all later tiles come in
  together), so 40 teachers do not take 2 seconds to appear.
- Inactive users are not shown. Shapes stay: round for teachers, rounded square for the roles,
  Gast and Admin.

## What to design (three or four variants each, named A, B, C, D)

One board per item, variants side by side, each with a short note on its trade-offs, and mark
the one you recommend. Items 1 and 2 come in matching pairs (variant A of item 1 goes with
variant A of item 2).

1. **The vak chosen, with a normal sectie** (8 teachers, voorzitter and secretaris, Gast on,
   admin), at 1366 × 768 and 1920 × 1080. Explore:
   - how a line is introduced: today's left label column, a heading above each line, a divider
     only, or a heading with a divider;
   - tile size per line: the same size everywhere, or the few role / Gast / Admin tiles larger
     (or smaller) than the many teachers;
   - how Gast and Admin share their line: two labelled groups left and right, or two groups next
     to each other with a gap and a thin vertical divider;
   - whether the role line and the Gast/Admin line could sit side by side when there is room.
2. **A big sectie**: 34 teachers (two share the voornaam "Jan", one has a long name "Maximiliaan"),
   both roles, Gast on, admin, at 1366 × 768. Show how the Docenten line wraps and where the
   page scrolls; the role and Gast/Admin lines must stay findable (for example the panel scrolls
   but those lines come first in view, stay pinned at the bottom, or the Docenten line gets its
   own scroll area: show what you think works). Show the afkorting solving the "Jan" clash.
3. **A small and an edge sectie**: 2 teachers, no secretaris, Gast off; and a sectie where the
   voorzitter is also the only teacher. Lines with one tile must not look lost.
4. **The narrow window**: 1024 × 700 and 900 × 600 (the app's smallest window). The vak tiles
   must not be clipped (wrap them, shrink them further, or scroll them). Show how the lines
   behave (labels above the tiles instead of left, smaller tiles, ...).
5. **Keyboard and focus**: on one variant, show the focus ring on a tile and the Tab order
   (vak tiles, then Docenten in alphabetical order, then the role line, then Gast, then Admin,
   then "Over Maatwerk"). Arrow keys moving within a line is welcome if you think it helps;
   say so.

## Example content (made up)

Vak Natuurkunde. Teachers: Anouk Bakker (BAK), Bram de Wit (WIT), Fatima El Amrani (AMR), Jan de
Vries (VRI), Jan Jansen (JAN), Lotte van Dam (DAM), Maximiliaan Verhoeven-Smit (VER), Sanne Kok
(KOK); for item 2 add 26 more. Sectievoorzitter: Anouk Bakker (also a teacher, so two tiles).
Sectiesecretaris: Bram de Wit. Gast: "Gast" (initials G, grey ring). Admin: "Beheerder" (ADM, red
ring). Mix photos and initials; give each teacher a different ring colour from board 12.

## Constraints

- Light theme for every variant; also one dark-theme frame per variant of item 1.
- Text contrast at least 4.5:1, labels not by colour alone, every tile a button with its full
  name as the accessible label, keyboard reachable, a `prefers-reduced-motion` fallback.
- Do not change the start state (wordmark, "Kies je vak", the 200 × 200 vak tiles), the avatar
  flight or the PIN block of board 5.
- Desktop only.

---

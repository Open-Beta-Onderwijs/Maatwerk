# Login categories: design (step 49)

Result of the step 49 Claude Design round (PLAN-2 step 49.2, decision 130; the user's choices of
2026-12-06). This file is the source of truth for the user screen after the vak is chosen; the
boards illustrate it. Where a board and this file disagree, this file wins. Everything not named
here stays as in `README.md` 4.2 (board 5): the start state, the avatar flight and the PIN block.

- **Canvas:** page "login" of <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>. The chosen
  design is board 80 (`mocks/LoginGekozen.dc.html`). The variant boards 74-77 stay as history.
- **Mock sources:** `mocks/Login*.dc.html`. The building block is `LoginLijnen` (board 79, Tweaks:
  variant, sectie, theme, size, scroll, focus); the item boards and board 80 import it. Its
  `renderVals()` holds the exact layout arithmetic (tile widths, rows, when the band appears).

| Board (mock file) | Covers                                                                              |
| ----------------- | ----------------------------------------------------------------------------------- |
| 74 LoginItem1     | normal sectie, variants A-D, 1366 × 768, 1920 × 1080, dark (chosen: B)              |
| 75 LoginItem2     | 34 teachers, two named Jan, scrolling (chosen: B, pinned band)                      |
| 76 LoginItem3     | small sectie and edge case (chosen: B)                                              |
| 77 LoginItem4     | narrow window 1024 × 700 and 900 × 600 (chosen: B with square, shrinking vak tiles) |
| 78 LoginItem5     | keyboard: Tab order, focus ring, arrow keys (variant B; approved)                   |
| 79 LoginLijnen    | building block                                                                      |
| 80 LoginGekozen   | the chosen design, all cases on one board, plus sizes and rules                     |

Variants (history): A = today's left label column; B = heading with a rule above each line;
C = label inside the divider, centred tiles that shrink instead of scrolling; D = two columns.

## 1. Vak tiles

- **Alphabetical** by name (`localeCompare(…, 'nl')`): Biologie, Natuurkunde, Scheikunde,
  Wiskunde. The start state uses the same order so the tiles do not reorder when they move up.
- Chosen state, window ≥ 1100 px wide: as board 5 (112 × 112, top 84, gap 14, emoji 32, name
  13/600). The selected tile has a 2 px `--brand` border; the others .7 opacity; a vak without
  users .45 and disabled.
- **Window < 1100 px:** the tiles stay **square, icon above the name**, and shrink with the
  window: size = clamp(80, 112, round(width × 0.0937)), so 96 px at 1024 and 84 px at 900.
  Gap = size / 8, radius = 14 × size / 112, emoji = 0.29 × size, name 12 px from 92 px and
  11 px below, inner padding 4 px. Top stays 84; the user panel starts 28 px below the tiles.
  The tiles are never clipped.

## 2. User panel

Max 960 px wide (window − 2 × 48; below 1100 px: window − 2 × 40), centred, from 28 px under the
vak tiles to 48 px above the bottom ("Over Maatwerk" stays bottom left).

### 2.1 Lines and order

1. **Docenten**: every active teacher of the vak, sorted on voornaam, then achternaam without the
   tussenvoegsel (`nl` collation): Jan Jansen before Jan de Vries.
2. **Sectievoorzitter & -secretaris**: voorzitter, then secretaris. Either may be missing; the
   group is hidden when both are.
3. **Gast** (only when the admin switched the Gastaccount on) and **Beheer**.

Groups 2 and 3 share the second row: `Sectievoorzitter & -secretaris` — 112 px — `Gast` — 112 px
— `Beheer`, no line between them (below 1100 px: 80 and 80; step 53b, decision 158, board 100;
was 96, 48 + line + 48). Without Gast, Beheer follows the role group directly; without both
roles, Gast/Beheer starts the row. The row wraps when it does not fit. The second row starts
56 px below the Docenten (was 24).

A voorzitter or secretaris who teaches the vak has two tiles: round on Docenten (logs in as
teacher), square on the role line (logs in with sectie rights). Inactive users are not shown.

### 2.2 Line heading

Above each group: label 13/700 `--text`, sentence case ("Docenten", "Sectievoorzitter &
-secretaris", "Gast", "Beheer"); after "Docenten" the count (13, `--muted`); then a 1 px
`--border` line to the group's right edge (10 px gap). 12 px from heading to tiles. Each group
is a `<section aria-labelledby>` with the heading as `<h2>`.

### 2.3 Tiles

- Same size in every group: 96 px wide (84 below 1100 px), avatar 80 px (64), 3 px ring in the
  user's own colour, `--surface` fill, photo or the **afkorting** (user, 2026-12-07; the first
  letters of voornaam + achternaam when there is none; Gast "G"; 30% of the avatar size, 25%
  for three letters, 21% and 18% for four and five, weight 750).
- Teachers round; voorzitter, secretaris, Gast and Beheerder rounded squares, radius 18 at 80 px
  (scaled with the avatar).
- Under the avatar (6 px): first name 14/600, one line, ellipsis if needed (the full name is in
  the accessible name and the tooltip). Under it a caption 12/16 `--muted`:
  the **title** (user, 2026-12-07): "Docent", "Voorzitter", "Secretaris", "Gast",
  "Beheerder". The PIN block uses the same words ("Voorzitter · Natuurkunde").
- The Beheerder tile shows the admin account's own name and afkorting: the admin edits them
  (and kleur, foto, own PIN) on its card in Beheer › Gebruikers. A new data folder starts as
  "Administrator" / "ADM".
- Row gaps: 24 px between tiles (16 below 1100 px), 18 px between rows (14). Eight teachers fit
  on one row at 1366 px.
- Hover: avatar lifts 2 px (150 ms).

### 2.4 Many teachers: pinned band

When everything fits in the panel height, the panel does not scroll (normal, small and edge
sections at 1366 × 768 and 1920 × 1080; normal at 900 × 600). When it does not fit:

- the second row (roles, Gast, Beheer) becomes a **band pinned at the bottom** of the panel:
  1 px `--border` top line, 14 px padding above, `--bg` fill, shadow
  `0 -10px 18px -14px rgba(16,24,40,.35)` (dark: `rgba(0,0,0,.8)`);
- the Docenten line scrolls above it: native scrollbar hidden, a 4 px track at the right
  (`--border`; thumb `#9AA1AD`, dark `#272C35` / `#6B7380`, min 28 px), and a 40-48 px fade to
  `--bg` at the bottom while there is more below.

At 1366 × 768 with 34 teachers the band costs ~195 px and about two rows of teachers are
visible; the role, Gast and Beheer tiles are always in view.

### 2.5 Small sections

A group with one tile keeps its heading and rule, so it reads as a complete group; an empty group
disappears. Small sectie (2 teachers, voorzitter only, Gast off): Docenten, then
"Sectievoorzitter & -secretaris" with one tile and Beheer on the same row.

## 3. Entry animation

Each tile: opacity 0 → 1 and translateY 14 → 0 px in 0.42 s, `cubic-bezier(.2,.8,.2,1)`. Delay
120 ms + 40 ms × index (in reading order over all lines), **capped at index 10**: from the 11th
tile on all tiles start together at 520 ms, so 40 teachers do not take 2 s.
`prefers-reduced-motion`: fade only (0.15 s, no delay, no movement, no hover lift).

## 4. Keyboard and focus (board 78)

- **Tab order (user, 2026-12-06): one Tab stop per line** (roving tabindex): enabled vak tiles
  (alphabetical; a disabled vak is skipped), then the Docenten line, the role line, the
  Gast/Beheer line, "Over Maatwerk". Tab lands on the line's last-focused tile (first tile the
  first time); the arrow keys move within the line.
- **Arrow keys** within a line: ← → previous/next (no wrap to another line), ↑ ↓ one row up or
  down in a wrapped line (the scroll area follows), Home/End first/last. Typing a letter moves to
  the next teacher whose first name starts with it (J, J again: the other Jan).
- Enter/space picks the tile: the flight to the PIN block (board 5). Esc in the PIN block
  returns to the tiles with focus on the tile you came from (already today's behaviour).
- **Focus ring:** double ring around the avatar in its own shape: `0 0 0 3px var(--bg), 0 0 0
6px var(--focus)` with `--focus` = `--brand` (`#2E3E50`, dark `#E7EAF0`), plus the name
  underlined (2 px, offset 3 px). Vak tiles and "Over Maatwerk": 2 px outline, offset 2 px.

## 5. Accessibility

- Every tile is a `<button>` with the full name as accessible name: "Jan de Vries, docent, VRI",
  "Anouk Bakker, sectievoorzitter", "Gast, gastaccount", "Mila Kramer, beheer"; the same text as
  `title`. Visible name and caption are `aria-hidden` to avoid double reading.
- Roles are named in text (heading and caption), never by ring colour or shape alone.
- Each line is a `role="toolbar"` with a label (one Tab stop, arrows inside; review 49 m5).
- Contrast ≥ 4.5:1 for all text in both themes (`--muted` on `--bg` is above 5:1 in light).

## 6. Dark theme

Same layout with the tokens of `README.md` 2.1 (`--bg #14171C`, `--surface #1D2128`, `--border
#30363F`, `--text #E7EAF0`, `--muted #A3ABB8`); the selected vak border `#C9CED8`; ring colours
that vanish on dark are lifted (`#1B2230` → `#C9CED8`, `#4A5568` → `#8A94A6`, Gast ring
`#8A94A6`). The lift applies to **every** avatar ring on dark (login, top bar badge, Gebruikers,
Berichten), one helper (user, 2026-12-06). Logo badge with the `#5B6B80` outline as in the tab bar.

## 7. Checked sizes

1366 × 768 and 1920 × 1080 (light and dark), 1024 × 700 and 900 × 600; sections of 1, 2, 8 and
34 teachers (board 80).

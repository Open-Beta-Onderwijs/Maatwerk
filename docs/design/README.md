# Phase 2 design spec

Result of the design pass (ROADMAP step PD) with the user, 2026-11-04. This file is the source of
truth for the look of phase 2. The mocks are the illustration; where a mock and this file
disagree, this file wins.

- **Live canvas (interactive mocks):** <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>
  (private to the user; ask for a screenshot or export if you cannot open it).
- **Mock sources:** `mocks/*.dc.html`. They are Design Component files (HTML with inline styles
  and a small `renderVals()` script). Read them for exact sizes, colours and states. They do not
  run on their own (they need the canvas runtime), and they are not app code: rebuild the UI with
  the app's own components and CSS.
- **Assets:** `assets/` (logo, icon, tab-bar wordmark; text converted to outlines, no font needed).
- **Implementation plan:** [`implementation-plan.md`](../archive/phase-2/design/implementation-plan.md).

UI text stays Dutch, decimal comma, as everywhere in the app.

## 1. Boards and roadmap items

| Board (mock file)            | Covers                                                                                                                                                                                                                                     | Roadmap                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| 1 Fundament (`Main.dc.html`) | tab bar, user menu, theme + accent, student and group cards                                                                                                                                                                                | V-05, F-17, F-18, F-07, F-08, F-09 |
| 2 Kaartvarianten             | history: card variants A/B/C (C chosen)                                                                                                                                                                                                    | F-07                               |
| 3 Groepsoverzicht            | modal position, sticky header, placeholders (content superseded by board 45)                                                                                                                                                               | V-08..V-10                         |
| 4 Knoppen                    | buttons, inputs, chips, dialog buttons, test-type badges                                                                                                                                                                                   | V-06, V-11                         |
| 5 Login                      | login flow with inline PIN                                                                                                                                                                                                                 | V-04                               |
| 6 Splash                     | splash screen                                                                                                                                                                                                                              | F-06                               |
| 7 Logo, 9 Logo B             | wordmark (7 = final; 9 is history)                                                                                                                                                                                                         | V-12                               |
| 8 Tabbalk                    | tab-bar wordmark variants (4 chosen)                                                                                                                                                                                                       | V-12                               |
| 10 Editor                    | editor header, toolbar, divider, status, AI rail                                                                                                                                                                                           | V-07, F-16, F-05, B-08, F-01       |
| 11 Toetsen                   | test-type badges, attempts as a tree, "+ PO toevoegen"                                                                                                                                                                                     | V-11, F-12                         |
| 12 Beheer                    | admin tab bar, Gebruikers (+ edit, photo crop), School, Gegevenscontrole, Instellingen                                                                                                                                                     | V-05, F-19, B-04                   |
| 13 Scores                    | score-entry modal: sticky parts, centred                                                                                                                                                                                                   | V-06, V-10                         |
| 14 Toetsmodals               | new test (PTA/D), edit test, inhaal/herkansing                                                                                                                                                                                             | V-11, F-12                         |
| 15 ObsOpdModals              | observatie edit with icon picker, opdracht edit                                                                                                                                                                                            | F-15                               |
| 16 Rubrics                   | Rubrics tab, rubric editor with level display and validation                                                                                                                                                                               | F-22                               |
| 17 PO                        | PO card, PO toevoegen (rubric), projectgroepen                                                                                                                                                                                             | F-20, F-22                         |
| 18 POScores                  | PO score table, projectgroep grading modal                                                                                                                                                                                                 | F-22                               |
| 19 PORapport1                | PO rapport page 1: grade sentence, projectgroep, lollipop score table, bonus/malus, comment                                                                                                                                                | F-22                               |
| 20 PORapportA                | PO rapport category pages (chosen): level cards, comment, observaties with leeradvies                                                                                                                                                      | F-22                               |
| 21-24 PORapportB-E           | history: category page variants B-E (not chosen)                                                                                                                                                                                           | F-22                               |
| 25-36 POOv*                  | history: PO overview, three alternatives per tab (chosen: Res C, Dist A and C, Cat B, Obs B)                                                                                                                                               | F-24                               |
| 37-42 Profiel*               | history: profile, three alternatives per tab (chosen: Cijferverloop C, Analyse B)                                                                                                                                                          | F-25                               |
| 43 POOverzicht               | PO overview (final, interactive): Per klas / Per projectgroep, tooltips, five tabs                                                                                                                                                         | F-24                               |
| 44 Profiel                   | student profile (final, interactive): bar chart, SD bands, RTTI cards                                                                                                                                                                      | F-25                               |
| 45 Groepsoverzicht2          | group overview (final, interactive; replaces board 3's content)                                                                                                                                                                            | F-10, F-26                         |
| 46 Toetsoverzicht            | exam overview (final, interactive) with the verzameloverzicht toggle                                                                                                                                                                       | F-11, F-26                         |
| 47-50 ToetsenKaartA-D        | history: Toetsen as cards, four ways to open attempts (chosen: card C, tray idea of B)                                                                                                                                                     | F-27                               |
| 51-54 ToetsenStapelA-D       | history: the stack as one outlined shape, four variants (chosen: A)                                                                                                                                                                        | F-27                               |
| 55 ToetsenStapelA2           | Toetsen as cards (final): a stack with two attempts, tray centred under the stack                                                                                                                                                          | F-27                               |
| 56 ToetsenStapelA3           | Toetsen as cards (final): card layout and a stack with three attempts                                                                                                                                                                      | F-27                               |
| 57 ObservatiesKaarten        | Observaties as cards (final)                                                                                                                                                                                                               | F-28                               |
| 58 OpdrachtenVoorbeeld       | Opdrachten as cards with the preview panel (final, interactive)                                                                                                                                                                            | F-28                               |
| 59 AIChat                    | AI in the editor (final, interactive): empty chat with starters and chips, running status line and transcript, finished with the diff card, error states                                                                                   | F-01                               |
| 60 AIContext                 | context chips, syllabus choice, Andere opdrachten picker, image warning, drop zone, attachment errors (final)                                                                                                                              | F-01                               |
| 61 AIDiff                    | Voorstel bekijken (final, interactive): hunk choice, conflict, skipped files, PDF preview                                                                                                                                                  | F-01                               |
| 62 AIInstellingen            | AI-instellingen, first-use notice, install help, assistant off by the school, Beheer › Instellingen switch (final)                                                                                                                         | F-01                               |
| 63 AIStart                   | Opdracht toevoegen with AI, Opdrachten genereren: Laat AI dit oplossen (final)                                                                                                                                                             | F-01                               |
| 64-73 Ber*                   | Berichten (step 48): four variants per part, building blocks, the chosen combination (board 73); spec in [`step-48-berichten.md`](../archive/phase-2/design/step-48-berichten.md)                                                          | F-38                               |
| 74-80 Login*                 | Login categories (step 49): four variants A-D, building block (79), the chosen design B (board 80); spec in [`step-49-login.md`](../archive/phase-2/design/step-49-login.md)                                                               | F-43                               |
| 81-87 Filter*                | Filters in a sidebar (step 50): four variants A-D, building block (86), the chosen design A (board 87); spec in [`step-50-filters.md`](../archive/phase-2/design/step-50-filters.md)                                                       | F-41                               |
| 88-99 Versie*, Voorbeeld*    | Opdracht versions (step 52): variants, building blocks (95, 96, 99), the chosen design (board 97), the shared preview panel and its loading state (board 98); spec in [`step-52-versies.md`](../archive/phase-2/design/step-52-versies.md) | F-44                               |
| 100-109 R1*                  | Release polish (step 53b): login spacing, filter separator, verzamelkaart and jaarlaag overview, presence dot, rapport checkbox, Opdrachten genereren B and its footer, filter animation, Instellingen; see 4.19                           | -                                  |
| 110-138 M3*                  | Vakken, secties and the layout per category (M3, design round 21): the choices per board are in [`M3-design-round-21.md`](../archive/M3/notes/M3-design-round-21.md); the admin screens, the login and the vak chips in 4.20               | -                                  |
| 139-142 M5Eindtermen/Leerl*  | Instellingen › Eindtermen and Doorlopende leerlijn (M5, variant A), in 4.21; the other boards of M5 follow with their steps                                                                                                                | -                                  |

## 2. Design tokens

Implement as CSS custom properties on `:root`, switched by `data-theme="light|dark"` and
`data-accent="<name>"` on `<html>` (R-03). Names below are suggestions; keep them semantic.

### 2.1 Neutrals

| Token             | Light                | Dark              | Use                               |
| ----------------- | -------------------- | ----------------- | --------------------------------- |
| `--bg`            | `#F5F6F8`            | `#14171C`         | window background                 |
| `--surface`       | `#FFFFFF`            | `#1D2128`         | cards, modals, header             |
| `--surface-2`     | `#EEF0F3`            | `#272C35`         | chips, segmented control, badges  |
| `--border`        | `#E1E4EA`            | `#30363F`         | card and section borders          |
| `--border-strong` | `#C9CED8`            | `#434A57`         | inputs, secondary buttons         |
| `--line`          | `#EEF0F3`            | `#262B33`         | table row separators              |
| `--text`          | `#1B2230`            | `#E7EAF0`         | body text                         |
| `--muted`         | `#5D6675`            | `#A3ABB8`         | secondary text (passes 4.5:1)     |
| `--disabled`      | `#9AA1AD`            | `#6B7380`         | disabled text                     |
| `--danger`        | `#B42318`            | `#FF8A80`         | danger text and icons             |
| `--danger-fill`   | `#C0362C`            | `#C0362C`         | danger button fill (white text)   |
| `--scrim`         | `rgba(16,24,40,.42)` | `rgba(0,0,0,.55)` | modal backdrop                    |
| `--brand`         | `#2E3E50`            | `#2E3E50`         | logo diamond; accent before login |

Dark theme: cards are a slightly lighter shade than the background (`--surface` on `--bg`), the
watermark is inverted (CSS `filter: invert(1)` with reduced opacity, or a light variant of the
school's SVG), and the logo diamond gets a `#5B6B80` outline.

### 2.2 Accents (F-18)

21 accents in the user menu as a 7×3 grid. Row 1 is the rainbow; each column below it holds
colours near that rainbow colour (rood: koraal, bordeaux; oranje: koper, bruin; geel: oker, olijf;
groen: mint, bos; blauw: turquoise, marine; indigo: leisteen, zwart; paars: roze, magenta).
Default `blauw`, default theme light. Both are remembered per user (decision 7.7 in ROADMAP).
Every fill passes 4.5:1 against its `--on-accent` text, and every `--accent-text` passes
4.5:1 on the surface and the window background of its theme (eight light shades slightly darker
than the fill since review 1.0 m70).

| Name      | `--accent` (fill) | `--accent-text` light | `--accent-text` dark | `--on-accent` | `--anti` (SE colour) |
| --------- | ----------------- | --------------------- | -------------------- | ------------- | -------------------- |
| rood      | `#C93636`         | `#C93636`             | `#D66868`            | `#FFFFFF`     | `#0F7F86`            |
| oranje    | `#C2540F`         | `#BB510E`             | `#CE763F`            | `#FFFFFF`     | `#2F6FD6`            |
| geel      | `#E5AE0B`         | `#8E6C0A`             | `#E5AE0B`            | `#2A2000`     | `#4F46C8`            |
| groen     | `#24804E`         | `#24804E`             | `#509971`            | `#FFFFFF`     | `#C2387A`            |
| blauw     | `#2F6FD6`         | `#2F6ED5`             | `#598CDE`            | `#FFFFFF`     | `#C2540F`            |
| indigo    | `#4F46C8`         | `#4F46C8`             | `#847ED8`            | `#FFFFFF`     | `#E5AE0B`            |
| paars     | `#8A3FC2`         | `#8A3FC2`             | `#AD79D4`            | `#FFFFFF`     | `#5A7A12`            |
| koraal    | `#C8492F`         | `#C4482E`             | `#D36D59`            | `#FFFFFF`     | `#1F3A93`            |
| koper     | `#AE611C`         | `#A95E1B`             | `#BA793E`            | `#FFFFFF`     | `#0F7F86`            |
| oker      | `#9A6A12`         | `#976812`             | `#AE8841`            | `#FFFFFF`     | `#4F46C8`            |
| mint      | `#13866E`         | `#127F69`             | `#369884`            | `#FFFFFF`     | `#A3248F`            |
| turquoise | `#0F7F86`         | `#0F7D84`             | `#3F999E`            | `#FFFFFF`     | `#C93636`            |
| leisteen  | `#4A5568`         | `#4A5568`             | `#B8C2D1`            | `#FFFFFF`     | `#C2540F`            |
| roze      | `#C2387A`         | `#C2387A`             | `#D16A9B`            | `#FFFFFF`     | `#24804E`            |
| bordeaux  | `#8E2340`         | `#8E2340`             | `#BB7B8C`            | `#FFFFFF`     | `#13866E`            |
| bruin     | `#8B5A2B`         | `#8B5A2B`             | `#A88360`            | `#FFFFFF`     | `#1F3A93`            |
| olijf     | `#5A7A12`         | `#5A7A12`             | `#7B9541`            | `#FFFFFF`     | `#8A3FC2`            |
| bos       | `#1E5E3A`         | `#1E5E3A`             | `#6D967F`            | `#FFFFFF`     | `#A3248F`            |
| marine    | `#1F3A93`         | `#1F3A93`             | `#7989BE`            | `#FFFFFF`     | `#9A6A12`            |
| zwart     | `#111418`         | `#111418`             | `#E7EAF0`            | `#FFFFFF`     | `#C2540F`            |
| magenta   | `#A3248F`         | `#A3248F`             | `#C371B6`            | `#FFFFFF`     | `#13866E`            |

- `--accent` fills primary buttons and the active-filter chip border; `--accent-text` is used
  for titles (`h1`, jaarlaag headings, group names), links and the active tab underline on a light
  header (yellow needs the darker shade there).
- Yellow (`#E5AE0B`) takes dark text (`#2A2000`) as a fill and as an `--anti` colour; all others white.
- Accent soft tints: fill + alpha `14` (light) / `2E` (dark) for chips; focus ring fill + `33`.

### 2.3 Grade colours (unchanged meaning, new values)

Independent of the accent. `g` is the grade, pass from 5,5. Grades are always shown with a
decimal comma and one decimal, also for whole grades: `7,0`, `4,0`.

- **Text:** fail `#B42318` (dark `#FF8A80`); pass: interpolate `#8A6A00` → `#1E7B3C` over
  5,5..9,5 (dark `#E2BD45` → `#6CCB8A`).
- **Pill border, bars, histogram:** fail `#E5736B`; pass: interpolate `#F2C94C` → `#5DB97B`.
- **Grade pill:** min-width 44 px, padding 2px 6px, radius 6, 1.5 px border in the bar colour,
  text in the text colour; fails bold.
- **Diagnostic grades:** italic, `--muted` text, `#9AA1AD` border (in every table).
- **Grade cell (score-entry grid only):** plain number (700) on a background from red through
  yellow to green, as the current app does: fail `#F7CFCA`; 5,5..7,5 `#FBE7A6` → `#E3EDB4`;
  7,5..9,5 `#E3EDB4` → `#C6E8CF`.

### 2.4 Trend arrow (F-08)

One arrow icon (→) rotated by level. `d = last grade − year average` (as the card shows it, PLAN-2
decision 221):

| `d`            | Level        | Rotation | Colour light / dark   |
| -------------- | ------------ | -------- | --------------------- |
| `> 1,0`        | sterk omhoog | −50°     | `#0E9F4F` / `#3DDC84` |
| `0,5 .. 1,0`   | licht omhoog | −25°     | `#4E8F63` / `#86C99C` |
| `−0,5 .. 0,5`  | gelijk       | 0°       | `--muted`             |
| `−1,0 .. −0,5` | licht omlaag | 25°      | `#B4654F` / `#E6A08F` |
| `< −1,0`       | sterk omlaag | 50°      | `#D92D20` / `#FF6B5E` |

Boundaries: `|d| < 0,5` is level; `0,5 ≤ |d| ≤ 1,0` is slight. `aria-label="Trend: <level>"`.
"Last" is the highest toetsnummer in the last periode with a grade (`docs/reference/grade-rules.md`,
decision 34); "average" is the year average.

### 2.5 Test types (V-11)

A test's badge (the `201`-style code) shows its type. Same rule everywhere a test code appears
(Toetsen list, overview modals, group overview, profile, rapport input).

| Type                         | Badge                                                       |
| ---------------------------- | ----------------------------------------------------------- |
| Toets                        | `--accent` fill, `--on-accent` text                         |
| Praktische opdracht          | `--accent`, diagonal stripes                                |
| SE-toets                     | `--anti` fill                                               |
| SE praktische opdracht       | `--anti`, diagonal stripes                                  |
| Diagnostisch (telt niet mee) | `--surface-2` fill, 1.5 px `#9AA1AD` border, `--muted` text |

- Stripes: `repeating-linear-gradient(135deg, C 0 4px, mix(C, white, 50%) 4px 8px)` (yellow
  mixes 60%). White text on stripes gets `text-shadow: 0 0 2px D, 0 0 3px D` with
  `D = mix(C, black, 40%)` for readability.
- Badge: 12 px, weight 700, padding 1px 5px, radius 5, 1.5 px border in the type colour.
- **Two halves** (M3.4, board 114 B, `mocks/M3ToetsBadges.dc.html`): schoolsoort and jaarlaag ("VG4")
  light, vak letters, number and the resit's letter ("AC02-H") in the type's fill. Light half: 15% of
  the type colour on white with the colour 40% darker as text (the mock's plain colour is below
  4.5:1); dark theme 30% on `--surface` with the colour half white; diagnostic `--surface`. One word
  for a screen reader (`components/test-badge.ts`). A code without a schoolsoort is one half.
- Charts per test (boxplot, histogram) use the same type colour (striped boxes for practical
  assignments, grey for diagnostic).
- **Data:** the exam schema has `type: pta|regular` and `weging_se` but no field for "practical
  assignment" or "diagnostic". User direction (2026-11-04): a diagnostic test is a toets with the
  **D** box checked (next to PTA; D and PTA exclude each other; D sets Weging to 0 and disables
  it). A praktische opdracht gets its own "+ PO toevoegen" button and its own modal (designed
  later). ROADMAP decision 7.11 fixes the field names.

### 2.6 RTTI colours

UI fills: R `#3A9A4A`, T1 `#2A9FC4`, T2 `#E0922F`, I `#D24A45` (the existing `#5cb85c/#5bc0de/
#f0ad4e/#d9534f`, deepened). Since step 43 the rapport uses these colours too, from a list of its
own (user 2026-11-30; it kept the old ones until then).

Text (letters, percentages) uses `--rtti-*-text` (decision 234): light `#307E3D #2A9FC4 #E0922F
#CC3731`, dark `#3A9A4A #2A9FC4 #E0922F #D96662`. At least 4.5:1 on `--surface` and `--bg`,
except T1 and T2 in the light theme (the user prefers the fill colour). On the band of the
RTTI-verloop (3.10) they stay under it: the user keeps the visible band.

**Other taxonomieën (M6.4, M6 decision 53):** OBIT has the same four colours, from low to high. Bloom has six: O
as R, B `#1F9E93` (`--bloom-2`), T as T1, A `#7A62C9` (`--bloom-4`), E as T2, C as I. Text: light `#197D74` and
`#6F56C2`, dark `#1F9E93` and `#9580D8`, all at least 4.5:1. One list for the code: `ui/src/domain/niveau-stijl.ts`.

**Names (user, 2026-11-14, F-26):** R = reproductie, T1 = training, T2 = transfer, I = inzicht,
everywhere in the UI (legends, tooltips, headings, help text), as the rapport already does
(`rapport.typ`). Never "toepassen bekend" / "toepassen nieuw".

### 2.7 Type, spacing, radii, shadows

- **Font:** `'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif`. Numbers
  `font-variant-numeric: tabular-nums`. Code: `Consolas, 'Cascadia Mono', monospace`, 13.5/22.
- **Sizes:** screen title 24/650 (accent text); section heading (JAARLAAG 2) 12/700, uppercase,
  letter-spacing 1 px, accent text; body 14; secondary 13; captions 12; modal title 22/700.
- **Radii:** buttons 8 (small 7), inputs 8, cards 10 (student) / 12 (group, exam), modals 14,
  chips and pills 999.
- **Shadows:** card `0 1px 2px rgba(16,24,40,.04)`, card hover `0 4px 14px rgba(16,24,40,.08)`,
  popover `0 12px 32px rgba(16,24,40,.16)`, modal `0 24px 64px rgba(16,24,40,.28)`. None on dark
  cards.
- **Page width:** content `max-width: 1360px`, side padding 40 px.

## 3. Components

### 3.1 Buttons (V-06)

One component, replacing every existing button style (including the PIN buttons).

| Variant   | Look                                                        | Use                                    |
| --------- | ----------------------------------------------------------- | -------------------------------------- |
| primary   | `--accent` fill, `--on-accent` text                         | the one main action of a screen/dialog |
| secondary | `--surface`, 1 px `--border-strong`, `--text`               | other actions                          |
| text      | transparent, `--accent-text`                                | cancel-like and navigation actions     |
| danger    | `--danger-fill`, white text                                 | only inside a delete confirmation      |
| icon      | 32×32, 1 px `--border`, radius 7; delete icon in `--danger` | row actions (edit, copy, delete, ⋮)    |

- Sizes: default 36 px (padding 0 16, 14/600), small 30 px (padding 0 12, 13/600).
- States: hover (slightly darker fill or `--surface-2`), focus-visible ring `2px solid --accent`
  offset 2, busy (spinner + label, e.g. "Bezig…"), disabled (`--surface-2`, `--disabled`).
- Dialog footers: right-aligned, primary last. When the footer has a navigational action
  ("← Andere gebruiker"), that one goes left, the primary action right.

### 3.2 Inputs and filters

- Inputs and selects: 36 px, 1 px `--border-strong`, radius 8, focus border `--accent` + 3 px
  ring `--accent` at 20%.
- Filter chips: 32 px pills with the funnel icon. Active filter: `--accent` border, soft accent
  fill, `--accent-text`, weight 600 (e.g. "Jaarlaag 4, 5").
- Search field in the screen header: 220 px, magnifier icon inside.
- **Step 50 (boards 81-87):** the filter chips with popovers become a filter sidebar (wide
  windows) and a drawer (narrow); active filters are repeated as removable chips above the
  results. Spec in [`step-50-filters.md`](../archive/phase-2/design/step-50-filters.md), which overrides the filter-chip
  lines above.
- **M3.5 (boards 131 D, 133; M3 decisions 39, 44, 45):** on Leerlingen, Groepen and Toetsen the
  title stands above the filter column, with one row beside it: chips, Wis filters, the count and
  the buttons ("+ PO", "+ Toets"; the full text is the title and the accessible name).
  Schoolsoort, Vak and Eigen are radios with "Alle" on top, one choice for the three tabs, remembered
  per user (M3 decision 113);
  a combination is one option, soorten of a mixed group another ("Havo / vwo"), and a group with
  one option is hidden. "Leerlingen zonder groep" is a checkbox indented under "Alle leerlingen",
  disabled with "Eigen leerlingen". "Eigen …" is a chip here and goes with Wis filters. Jaarlaag stays checkboxes, shared by all tabs. On Toetsen
  **Soort resultaat** (above Eigen) has the colour of each kind and replaces the legend. The other
  tabs keep step 50.
- **M3.6 (board 131 D; M3 decisions 42, 63, 73):** on Leerlingen, Groepen and Toetsen (also the
  admin's) the cards stand under a heading per category: "Vwo & gymnasium 4 wiskunde A & wiskunde
  C", 11 px capitals in accent text with a chevron and the counts in muted 12 px. Order: jaarlaag,
  schoolsoort, vak, an unknown vak last; 34 px above the first heading of a jaarlaag, 18 px above
  the others; under a folded section 16 and 6 px (M5.1e). A click folds the section; "Alles
  inklappen" / "Alles uitklappen" stands after the count in the title row. What is folded is
  remembered per user and tab on this PC; a search shows every section open. The admin's Groepen
  over all secties names the vak in every heading.
- **M3.6, Leerlingen per group (M3 decisions 46, 107):** a teacher's cards stand per group of the
  sectie, under "<group> <docent> · <n> leerlingen" (13 px bold, the rest 12 px muted). A student in
  two groups has a card in each, with the numbers of that vak and a grey pill "ook <group>". At the
  end, in amber, per jaarlaag and schoolsoort: "<category> · leerlingen zonder groep", with where to
  place them; those cards name the stamklas. In klas 4-6 these headings start folded; a jaarlaag where
  the sectie has no groups is left out, unless it has none at all. The admin keeps the list per stamklas.
- **M3.6, verzamelkaart:** one per category, first in its section, with the heading as its title; the
  overview it opens has that title and no schoolsoort pill. A test of the other vak of a combination
  is an empty cell for a student.
- **M5.8, Opdrachten:** two groups after Jaarlaag, shown once an opdracht in the chosen vakken has an onderwerp. **Periode in de leerlijn**
  (only when the leerlijn has one of the onderwerpen): Periode 1 to 5 and "Zonder periode". It looks in the leerlijnen of the opdracht's
  own klassen and schoolsoorten, within the ticked ones; a whole subdomein counts in every periode that has a part of it. **Onderwerp**: "Zonder
  onderwerp" first, then what the opdrachten have, with search. Neither is remembered after the login.

### 3.3 Modal (R-02, V-08, V-09, V-10)

- Opens at a **fixed top of 64 px**, horizontally centred; never vertically centred. Max height
  `calc(100vh - 96px)`. Modals with tabs or lazy content have a **fixed height** (the max), so
  switching tabs or loading never changes the size.
- **Header is sticky:** title (22/700, accent text), optional badge, subtitle (13, muted), close
  button (icon, 36 px), and tabs (underline 3 px `--accent-text`, active 600). Only the body
  scrolls. Tables inside keep their `thead` sticky at the top and summary rows (`tfoot`) sticky
  at the bottom.
- **Width (decision 122).** Form and small modals keep their fixed widths (`sm` 440, `form` 760,
  `lg` 960). Data modals (Scores invoeren, PO scores, the group, exam and PO overviews, the
  student profile) treat their size class as the **minimum** and grow with their content up to
  the window minus 32 px on each side. The width is measured once when the modal opens (with
  tabs: the widest tab) and then stays put; it is measured again only when the window is resized,
  the Berichten panel opens or closes (the panel adds its 380 px when there is room, otherwise
  the content narrows), or the column set changes (Toets bewerken). Content narrower than the
  modal stays centred. Width changes animate 300 ms (none with `prefers-reduced-motion`).
- Backdrop `--scrim`. Escape and the close button close it (with the existing close guard).
- Screens: the title row and the filter bar of every tab are sticky too (board 1).

### 3.4 Placeholders (V-09)

- While data loads, render the final layout with skeleton blocks of the **same size** as the
  real content: grade pills 44×24 radius 6, chart areas their final height, list rows their final
  height. Data that is already known (student names) is shown at once; only the lazy part shows
  skeletons.
- Skeleton: `--surface-2` block with a shimmer (`linear-gradient(90deg, a 25%, b 50%, a 75%)`,
  `background-size: 200%`, 1.3 s linear infinite). Light a/b `#EEF0F3/#F7F8FA`, dark
  `#262B33/#323843`. No shimmer under `prefers-reduced-motion`.

### 3.5 Tab bar (V-05, V-12)

- Height 56, header in `--surface` with a 1 px `--border` bottom line (white in the light theme,
  the dark surface in the dark theme). The dark header of the current app is gone.
- Left: icon (28 px, `assets/maatwerk-icon.svg`) + wordmark "M<sub>AATWERK</sub>" in small caps
  (`assets/maatwerk-tabbalk.svg`, about 14 px high; the M is full height, the rest 72%).
- Tabs: 18 px stroke icon + label, padding 0 14, active tab: weight 600, `--text`, icon in
  `--accent-text`, underline `inset 0 -3px 0 --accent-text`.

| Tab         | Icon                                                            |
| ----------- | --------------------------------------------------------------- |
| Leerlingen  | one person (Lucide `user`)                                      |
| Groepen     | several people (Lucide `users`)                                 |
| Toetsen     | sheet with a grade in a circle (custom; path in `Main.dc.html`) |
| Observaties | eye (Lucide `eye`)                                              |
| Opdrachten  | puzzle piece (Lucide `puzzle`, or the simpler path in the mock) |

Lucide is ISC-licensed: allowed; add to `THIRD_PARTY_LICENSES.md` if its paths are copied.

### 3.6 User menu (F-17)

Click the avatar (38 px, 2 px accent ring, photo or initials) → dropdown (280 px, radius 12,
popover shadow) anchored top right, not an overlay:

1. Name (600) + "Docent · Natuurkunde" (muted), 40 px avatar.
2. **Thema:** segmented control Licht / Donker.
3. **Accentkleur:** 10 swatches (26 px), rainbow row of 7, second row of 3; selected one has a
   double ring.
4. **Compacte weergave** (step 50): a switch under Accentkleur; for now it only tightens the
   filter sidebar ([`step-50-filters.md`](../archive/phase-2/design/step-50-filters.md) 2.6).
5. Foto wijzigen (F-19) · Pincode wijzigen · Uitloggen (in `--danger`).

Changes apply immediately and are saved for the user.

### 3.7 Form layout rule

In every form (modals and settings), fields that share a row are aligned on their **labels**:
all labels in a row sit at the same height (`align-items: flex-start` on the row, label 12/700
uppercase above its control) and all controls start at the same height below them. A control
that is narrower or shorter than its column (a row of colour swatches, a segmented control) is
centred in the remaining space of its column, at the control height of the row (36 px). Steppers
that occur in more than one row of a form line up in the same grid columns (board 14).

### 3.8 Observatie icons

An observatie is always shown with its own emoji icon (table headings, chips, overviews), never
with a letter. Chips: emoji 15 px + name; table headings: emoji 16 px with the name as tooltip
and `aria-label`.

### 3.9 Checkbox fields

Single yes/no fields in forms (PTA, D) use a label above a 36×36 tick box (radius 8; checked:
`--accent` fill with a white ✓ 22 px; unchecked: white with `--border-strong`). A tooltip spells
out a short label ("D" = "Diagnostisch: telt niet mee voor rapport of SE").

### 3.10 Overview charts and tables (step 29)

Shared by the group, exam and PO overviews and the profile (boards 43-46). Mocks draw them in
HTML/CSS; the app may use Chart.js where it gives the same result.

- **Histogram:** the bins of `maatwerk-grades::histogram`, as the current program: step 1 starts
  at 0,5 (0,5-1,5 ... 9,5-10), step 0,5 at 1,0 (18 bins); labels "<1,5" ... "≤10,0". Bar colour =
  the grade colour of the bin centre; an empty bin is a 2 px line (the Toetsen cards' mini
  histogram draws it 1 px, its bars being smaller; step 53, review 33 n6). The **count above every bar**
  (0 in `--muted`). A 2 px dashed `#E5736B` line at the 5,5 bin boundary. The "Stapgrootte:
  0,5 punten / 1 punt" toggle (default 0,5) only on an "Alle leerlingen" histogram; smaller
  cards use 1 point. Header: "gem. X ± SD · p% onvoldoende".
- **Boxplot:** a row per set (label 260 px): box Q1-Q3 in the type colour (tint fill, 2 px
  border; striped for a PO), median 3 px, whiskers to min and max, **every student a dot** (8 px,
  tooltip name and grade), dashed 5,5 line, axis 1-10 below, "mediaan X,X" right.
- **RTTI-verloop:** one point per test in date order (PO's skipped, with a note; diagnostic
  tests included), the test badges (2.5) on the x-axis, a y-axis 0/25/50/75/100%, lines dashed
  (5 5, 75% opacity) that stop at every percentage in their way (M6.1), a dot per value and **its percentage always shown** in the text shade (2.6),
  right of the dot. Per test the four labels are sorted and pushed apart to at least 14 px (the
  stack moves up if it would cross the axis). Legend with the names of 2.6. The current test
  gets an accent-tint band where the chart sits in that test's overview. One graph has the levels of one
  taxonomie, all of them (M6 decisions 53 and 62); its letter stands before every percentage ("T1 75%",
  M6 decision 97).
- **RTTI card:** badge and title, four bars (2.6) with the percentage above, R/T1/T2/I below. With OBIT or Bloom its own
  letters; the six bars of Bloom are narrower.
- **The line with the onvoldoendes** (M6 decisions 97 and 98), in the overviews and on the cards: "onvoldoende(s)" in full
  when the line fits on one row, else "onv.", else also "h" and "v" for havo and vwo. It goes by the real width of the line, and lines that
  belong together (two marks in one card) take the same step. The full word stays for a screen reader and as tooltip. Code: `ui/src/utils/krap.ts`.
- **Switches** (M6.4): "Havo | Vwo" where one of two marks is shown, and "Bloom (5) | RTTI (2)" where a view has
  toetsen of more taxonomieën, with the number of toetsen and what the sectie has "voorop" first. The segmented
  control; absent with one thing to choose.
- **Observatie bars:** a row per observatie: icon, name, bar, "n (p%)"; alphabetical unless
  grouped by category.
- **Grade tooltip:** hovering a grade or score cell shows a tooltip under the cell (aligned left
  in the left columns, right in the right ones): a title (test or category and grade), a sub line
  (attempt, projectgroep, "diagnostisch, telt niet mee"), the observaties (icon and name) or
  "Geen observaties". Dark surface in the light theme, light in the dark theme. An overwritten grade
  has one with the calculated grade, in the Toetsoverzicht and in Scores invoeren (there also for the
  cell selected with the keyboard, M6.1). Cells with
  observaties get a 1 px dotted underline.
- **Resit dot:** the existing `.attempt-badge` (16 px accent circle, I or H), placed directly to
  the right of the grade pill **without moving the pill** (grades stay aligned); tooltip
  "Herkansing (poging 2)" / "Inhaal (poging 2)".
- **Group sections in a table:** a heading row per group (or klas, projectgroep); GEMIDDELDE and
  STANDAARDDEVIATIE rows **directly under each group's students**. A single sticky `tfoot` only
  when the table has one group (group overview).

## 4. Screens

### 4.1 Splash (F-06)

Full window `--bg`, wordmark (520 px wide, fades in 0.7 s), below it a 220×3 px indeterminate
progress bar in `--brand` and a status line (13, muted: "Gegevens laden…"); version at the bottom
(12, muted). Shown only while loading. It must paint before the JS bundle runs, so it lives as
inline SVG + CSS in `index.html` and is removed when the app is ready.

### 4.2 Login (V-04)

No accent yet, so `--brand` is the accent. Board 5 is clickable; follow it. Since M3 the tiles and
the state after the choice are those of 4.20 (a tile per sectie, then a strip of small buttons).

1. **Start:** wordmark (400 px), "Kies je vak", four vak tiles 200×200 (radius 20, white, 2 px
   `--border`) with the vak emoji (64 px, neutral) and name (18/600). A vak without users is
   disabled (opacity .45, "nog geen gebruikers", not clickable).
2. **Vak chosen:** the wordmark fades out and the small logo appears top left; the tiles move up
   (top 84) and shrink to 112×112; the chosen tile gets a `--brand` border, the others .7
   opacity; clicking the chosen tile again goes back. The users fade in group by group (stagger
   45 ms): DOCENTEN (round avatars), SECTIEVOORZITTER and BEHEER (rounded squares, radius 18).
   Avatars 80 px with the user's own 3 px ring colour; name below.
3. **User chosen (no overlay):** the other users, headings and tiles fade out; the chosen avatar
   flies from its place to a fixed spot (vertically centred, left edge at about 31% of the
   width), growing from 80 to 152 px (ring 5 px, light shadow). Then the PIN block slides in to
   its right: name (26/700), role · vak, the PIN field(s), and the buttons
   "← Andere gebruiker" (text, left) and "Inloggen" (primary, right). The PIN input keeps its
   current behaviour.
4. **First login:** two fields, "Nieuwe pincode" and "Herhaal pincode", a one-line explanation,
   and the button "Pincode opslaan en inloggen". The PIN area always reserves the height of two
   fields (168 px), so nothing shifts.
5. **"Andere gebruiker"** plays step 3 in reverse.

Durations: 0.5–0.6 s, `cubic-bezier(.2,.8,.2,1)`. Under `prefers-reduced-motion`, replace the
movement with a fade.

**Step 49 (boards 74-80):** the user screen after the vak is chosen (step 2: lines, headings,
tiles, afkorting, pinned band, alphabetical vak tiles, narrow window, keyboard) is specified in
[`step-49-login.md`](../archive/phase-2/design/step-49-login.md), which overrides step 2 above where they differ. Step 53b
(board 100, decision 158): 56 px between the Docenten and the second row, 112 px between every
group on the second row (80 below 1100 px), no line between Gast and Beheer.

### 4.3 Leerlingen (F-07)

- Grid `repeat(auto-fill, minmax(300px, 1fr))`, gap 10, grouped by jaarlaag (heading) and class
  (13/600 muted subheading), as today. Search and filters keep working.
- **Card (variant C):** left name (600) and student number (12, muted); then one bar per test
  (7 px wide, height ∝ grade, grade bar colour, `title` with the grade); right the **year
  average** (17/700, grade colour) with the trend arrow, and below it "laatste X,X" (12).
- **Years 4–6** (on the vmbo from klas 3, by the schoolsoort of the student; with havo in it as havo; M5 decision 176): the small line alternates between "laatste X,X" and "SE X,X": each visible
  ~3.8 s, 0.7 s cross-fade, cycle 9 s, all cards in sync. Hover shows both (`title`). Under
  reduced motion show "laatste X,X · SE X,X" on one line.
- **Two averages** (M6.4, board 165, M6 decision 63): bars, average, arrow and small line fade together between havo and vwo,
  on the same clock; the small line is "havo · laatste 4,9" (the level in accent text, 12/600), with "· SE 6,1" in years 4–6. Under
  reduced motion a line per level: "havo ↘ 6,7 laatste 4,9". A card that shows the same for both stands still.
- No grades yet: "Nog geen cijfers" (italic, muted).
- **Admin** keeps the plain list (no grades), restyled with the new tokens.

### 4.4 Groepen (F-09)

- Grid `repeat(auto-fill, minmax(380px, 1fr))`, gap 12, per jaarlaag.
- **Card:** group name (18/700, accent text) + schoolsoort pill (vertically centred with the name),
  "<docent> · <n> leerlingen" (13, muted), student first names (13, muted, clamp 2 lines). Right:
  - lower school: "7,6 ± 1,4" (mean in grade colour, 17/700) and "14% onvoldoende" (12; danger
    colour from 20%);
  - upper school, as on the student cards, by the schoolsoorten of the class (**variant B**): "SE 6,2 ± 1,3 · R 6,6 ± 1,5" on one line, then the
    onvoldoende line.
  - two averages (M6.4, board 165): the distribution, the average and the line "havo · 2 onvoldoende (14%)" fade between
    havo and vwo, on the clock of the SE; an SE average stands beside both. Under reduced motion a line per level, without the
    distribution. The verzamelkaart does the same.
  - the onvoldoende line is as long as the card allows (M6 decision 98): in full, "onv.", then also "h" and "v"; both levels in
    the same form.
- No trend per group.

### 4.5 Group overview modal (F-10, board 45)

Modal per 3.3, width 1120, fixed height. Header: group name, schoolsoort pill, "<docent> · <n>
leerlingen · klik een naam om het leerlingprofiel te openen". Tabs over the whole year, each
lazy-loaded with placeholders (3.4):

1. **Resultaten:** rows 30 px; columns per test grouped by PERIODE, then JAAR with "gem." (the
   weighted year average, as on the card and the rapport, decision 12) and "SE" (examendossier
   average; only for groups whose tests count for an examendossier). JAAR columns on `--foot`. A
   test that the group does not take (M3 decision 47) has a column only when one of its students has
   data for it, here and in Observaties; the graphs (tabs 2 to 4) have it only when it is for the vak and
   every schoolsoort of the group, as a toets of the parallel class (M5 decisions 146, 148, 150).
   Names as links with "· leerlingnummer" and the trend arrow. Grade pills; diagnostic tests
   grey italic and out of the averages. One column per original test with the attempt that
   counts and the resit dot (3.10). A PO cell is the student's PO grade; a student not in a
   projectgroep gets "—" with the tooltip "Niet ingedeeld in een projectgroep". Grade tooltip
   (3.10). Sticky `tfoot`: GEMIDDELDE (pills) and STANDAARDDEVIATIE ("± 1,3", muted).
2. **Cijferverdeling:** a card per test, three per row: badge and title, "gem. ... onvoldoende" on
   its own line, histogram with 1 point (3.10).
3. **Boxplot:** a row per test in its type colour, students as dots (3.10).
4. **Niveau-analyse** (until 1.5 RTTI-analyse): RTTI-verloop over the year (3.10), then an RTTI card per test (PO's
   skipped), two per row.
5. **Observaties:** table: observatie (alphabetical; icon and name) × test and PO badges; cell
   "n (p%)" (students, percentage of the group) with an accent tint by intensity; empty when the
   observatie's toetstype does not fit the test; "—" for none. Last column Totaal: times given
   this year. PO observaties count every member of the projectgroep.

**Two levels and other taxonomieën** (M6.4, board 161 C, M6 decisions 50 to 54, 62, 78 and 81 to 84), also in the jaarlaag
overview. Only for classes of two levels with a toets with two marks; else nothing differs.

- "Cijfers Havo | Vwo" in the header, at first on havo, on the tabs Resultaten, Cijferverdeling and Boxplot. The cijfers, the trend
  arrow and the graphs are of that level; the name of it stands under the badge, or after the title. A refresh keeps it.
- JAAR always has both averages, "gem." above "Havo" and "Vwo"; the line under the name has the onvoldoendes of both.
- A mark that a student does not get is an empty cell in `--surface-2` with the reason as tooltip. The one average of a havo student
  in a jaarlaag of havo and vwo counts in both columns (decision 84); in the one of vwo it is muted, with a tooltip.
- The levels and the observaties are of the attempt of the highest mark (decision 78).
- Niveau-analyse: with toetsen of more taxonomieën the switch of 3.10; the note says where the others are, and which toetsen have none.

### 4.6 Exam overview modal (F-11, board 46)

Title "Overzicht: <toets>" with the test badge, subtitle "Jaarlaag <n> · <jaar>", summary line
"<n> leerlingen · ● 6,4 ± 1,4 · 30% onvoldoende". Tabs: Resultaten, Cijferverdeling, Boxplot
cijfers, Vraaganalyse, RTTI-analyse, Onderwerpen, Observaties.

1. **Resultaten:** one table with a sticky `thead`; a heading row per group ("Groep 5A · 12
   leerlingen"); columns Naam, Totaal ("34 / 50"), Cijfer, an icon column per linked observatie
   (3.8), R/T1/T2/I percentages. GEMIDDELDE and STANDAARDDEVIATIE under each group (3.10).
2. **Cijferverdeling:** "Alle leerlingen" with the Stapgrootte toggle, then a card per group,
   two per row (3.10).
3. **Boxplot cijfers:** rows Alle leerlingen and each group, students as dots (3.10).
4. **Vraaganalyse:** restyle only. Card "Score per vraag, alle leerlingen": a row per question
   (name, max points, bar in the question's RTTI colour, percentage). Card "Score per vraag, per
   groep": a thin bar per group under each question, group legend.
5. **RTTI-analyse:** RTTI cards for Alle leerlingen and each group (three per row), then the
   RTTI-verloop of the jaarlaag over this school year with this test highlighted (3.10): only the
   tests that a groep of this test takes, and what a student of it made in another class when that fits
   the group, as in the groepsoverzicht (M5 decisions 142, 146 and 150).
   Every tab counts the students of the groups that take the test (M3 decision 47), and so does each
   point of the RTTI-verloop for its own test.
6. **Onderwerpen** (M5.9, board 144 A, mock 148 A `M5OverzichtScherm.dc.html`): the results per onderwerp (grade rules, decision 36).
   Card "Score per onderwerp, alle leerlingen", right "Verdeelde punten · 12 leerlingen" (the choice of the sectie, 4.21;
   students with a score): per subdomein, in the order of the codes with the own ones last (M5 decision 172), a bold row with its code, number of questions and total, without a bar; under it
   its onderwerpen with "n vragen", a 13 px bar and the percentage; "Heel subdomein" last, "Onbekend onderwerp" at the
   bottom in no subdomein. Bars: from 80% `#5DB97B`, from 55% `#F2C94C`, else `#E5736B`; own domeinen in `--eigen`. An onderwerp of
   only bonus or diagnostic questions has no row. A line says how many questions have no onderwerp. Card "Per
   leerling": a column of 52 px per onderwerp with a heading slanted at −55° as in Scores invoeren of a PO (4.13;
   `slant-head.css`): the code whole ("C2 Kettingregel"), a long name cut off with "…" and whole in the tooltip, own
   domeinen in `--eigen` (M5 decision 153); a section per group as in Resultaten, cells tinted in the
   same steps (`--topic-high`, `-mid`, `-low`) with the points as tooltip, "—" without a result, and a row GROEP (the
   points of the group together). A wide exam scrolls sideways, the names stay. An exam of two vakken: both cards per vak.
   When a list cannot be read the tab says so and shows no percentages.
7. **Observaties:** three cards. "Observaties, alle leerlingen": observatie bars (percentage of
   the students with a score). "Observaties per groep": a bar per group under each observatie,
   "n (p%)" of that group, group legend. "Observaties per cijfergroep": legend <4, 4-5, 5-6,
   6-7, 7-8, ≥8 (as `maatwerk-grades::grade_group`) with the group sizes, then a card per
   observatie (three per row) with a vertical histogram of the six grade groups, counts above,
   one shared scale; colours: the bar colour (2.3) halfway each group, below 4 `#C62828`.

**Two marks and other taxonomieën** (M6.4, board 162 A, M6 decisions 50 to 53, 62 and 83). Every number of a mark
counts only the students who get that mark.

- The summary line has both: "14 leerlingen · havo ● 6,5 ± 0,9 · 0 onvoldoendes (0%) · vwo ● …".
- Resultaten: a column per mark, "Cijfer" small above "Havo" and "Vwo"; a mark that a student does not get is an empty cell in
  `--surface-2` with the reason as tooltip; the onvoldoendes per mark in the heading of a group. The level columns are those of the
  taxonomie, none for Geen.
- Cijferverdeling: a card with two histograms side by side, one Stapgrootte for both (at 0,5 every other axis label). A group with
  one mark takes half a row.
- Boxplot: a row per mark, havo in `--accent` and vwo in `--anti`, without a line between the two.
- Vraaganalyse: the colour is the level in the taxonomie of the toets; with Geen every bar in `--accent`, without a legend.
- The tab is named after the taxonomie ("Bloom-analyse") and absent with Geen. The verloop has only the toetsen of that
  taxonomie and says how many others there are. Six levels: three cards per row.
- "… per cijfergroep", here and in Observaties, has its own switch "Ingedeeld op het cijfer: Havo | Vwo", at first on havo (M6 decision 99). A
  background refresh keeps it, and the Stapgrootte.
- Verzameloverzicht: per mark the attempt that counts for it, each with its own resit dot; Totaal, the levels and the observaties are
  of the attempt of the highest mark (decision 78).

**Verzameloverzicht** (best attempt over the original and its resits): the same modal; Cijfer
shows the resit dot directly right of the grade, an empty column keeps space before the
observatie icons; Vraaganalyse, RTTI-analyse and Onderwerpen are disabled with the existing
tooltip.

### 4.7 Toetsen (V-11, F-12, F-27; boards 55, 56)

Cards since step 33 (user, 2026-11-17); the list design of step 20 is replaced.

- **Header and filters:** as 3.2 (M3.5): the count, "+ PO" (secondary) and "+ Toets" (primary);
  the filter Soort resultaat names the five test types with their colour.
- **Grid:** a section per jaarlaag ("JAARLAAG 5", 12/700 accent), three cards per row, column gap
  36 px, row gap 16 px. The periodes of a jaarlaag continue in reading order (left to right, then
  down): a 24 px label row above every card shows "Periode N" on the first card of a periode; when
  that card is not in the first column, a 2 px `--border` divider stands in the middle of the gap
  to its left.
- **Card** (fixed height, 214 px in the mock; radius 12):
  - top: badge (2.5), title (15/650, accent text; diagnostic grey italic), ⋮. A click on the card
    opens the overview; "Overzicht openen" moves into the ⋮ menu. Until M6.5 "Rapport genereren" is disabled for a toets with
    two marks, another cijferbepaling or another taxonomie, with the reason as tooltip.
  - middle left: kind pill ("Toets", "Praktische opdracht", "SE-toets", "SE praktische opdracht",
    "Diagnostisch"; an attempt adds its label pill and the lock pill); line 1 "48 punten · weging
    rapport 2 · SE 10" (no SE part without SE weging; diagnostic: "30 punten · telt niet mee");
    line 2 the points per RTTI category "R 12p · T1 14p · T2 13p · I 9p" (a category without
    points shows "0p" too, so the four always line up; step 53, review 33 n7), the letters in the RTTI
    colours (2.6), the names in the tooltip. A PO has no line 2 (rubrics can have many
    categories). Another taxonomie has its own letters and colours, and Geen has no line 2 (M6.4).
  - middle right: a mini histogram (104 × 46) against the right edge, centred vertically between
    the top row and the bottom block: the bins of 3.10 with step 1, grade colours, the dashed 5,5
    line, the count per bin in the tooltip.
  - bottom left: "<n> leerlingen" (a Verzamelkaart: "beste poging · <n> leerlingen") and under it
    the three most given observaties (icon and count; tooltip with the name).
  - bottom right: the average ± SD (average 20 px in its grade colour) and under it
    "<n> onvoldoendes (<p>%)", shortened as on the Groepen cards (4.4).
  - two marks (M6.4, board 165): the histogram, the average block and, when it differs, the count fade between havo and vwo, as
    on the Groepen cards. A mark that nobody has is left out.
- **Attempts (stack):** a test with resits is a stack with the Verzamelkaart on top (its numbers
  over the best attempt per student).
  - Closed (default; open or closed remembered per session): the attempt cards, the same size as
    the Verzamelkaart, lie behind it, each 5 px further right and down, at 85%, 60% and 40%
    opacity (a fourth and later attempt at 25%; step 53, review 33 n9). A pill "<N> pogingen ▾" sits on the bottom edge, right ("Inklappen ▴" when open).
  - Open: a tray row is inserted under the row of the stack. The attempts slide down out from
    under the Verzamelkaart while the tray grows and everything below moves down (400 ms); 200 ms
    after the start they spread to their columns (380 ms). Closing is the reverse (gather, then
    slide up under the Verzamelkaart after 220 ms). Cards left, right and above never move. With
    `prefers-reduced-motion` the states switch without transitions.
  - One outline around the Verzamelkaart and the tray: 2 px `--accent`, `--accent` tint fill,
    8 px outside the cards, radius 16 on every corner, the inner (concave) corners included; drawn
    as one shape so the lines join exactly. Tray title "Pogingen van <code> · de beste poging per
    leerling telt".
  - The tray is centred under the Verzamelkaart (two attempts spread evenly to the left and
    right) and shifted only to stay inside the grid; three attempts use the full width.
  - Attempt cards: the same card with the label pill (Origineel, Inhaal, Herkansing) and, for a
    resit, the lock pill "Observaties van 502" with the tooltip of step 20.

### 4.8 Opdrachten-editor (V-07, F-16, F-05, B-08, F-01)

- **Header** 52 px, `--surface`: "← Terug naar opdrachten" (text button, accent) | divider |
  title (16/700) with "Opdracht · <vak> · <schoolsoort> <jaarlagen>" (12, muted) | status pill |
  user avatar with photo or initials (B-08).
- **Status pill (F-05):** "Compileren…" with spinner (accent tint) while a compile runs;
  "Opgeslagen · PDF bijgewerkt" with a check (green tint) otherwise; errors in danger tint.
  `role="status"`.
- **Left pane:** formatting toolbar **on top** (wraps; groups separated by 1 px dividers; the math
  buttons collapse into "Wiskunde ▾", "Symbolen ▾", "Opmaak ▾" dropdowns), then the file tabs
  (opdracht.typ, main.typ, lib.typ), then the code.
- **Divider (F-16):** 10 px, grip 4×44, `cursor: col-resize`, drag between 25% and 75%,
  double-click resets to 50%, arrow keys move it by 2% (`role="separator"`). Remember the ratio
  per user.
- **Right pane:** own bar (zoom −/+ , percentage, Paginabreedte; the "Vragen" warning as an amber
  pill on the right), PDF below.
- **AI rail and assistant (F-01):** see 4.8.1. The provider buttons in boards 10 and 59-63 are
  monograms; use each provider's official logo per its brand guidelines.

#### 4.8.1 AI assistant (F-01, boards 59-63, design round 15)

Decisions 48-61 and 62-75 in `docs/archive/phase-2/PLAN-2.md`. The boards use the mock's own colour values; the tokens of section 2 win (for example
`--border-strong` for inputs in the dark theme). Mock names that differ from the app: the boards say
`afbeeldingen/` and `maatwerk check`; the app uses `images/` and
`maatwerk-cli assignment check --json` (the UI text may still say "afbeeldingen").

- **Rail (board 59):** 60 px column at the far right, "AI" label, one 40 px button per CLI found
  on this computer (Claude Code, Codex, Gemini CLI, Mistral Vibe, Copilot CLI; mock monograms C,
  G, Ge, M, Co). None found: one dashed "?" button that opens the install help (board 62). The
  selected button has a 2 px ring in the provider colour; a dot top right marks a provider with
  an open conversation (accent while it runs). A click opens or switches the conversation (one
  per provider per opdracht); clicking the open one closes the panel.
- **Chat panel (380 px):** header: logo, name, "via command line" (user 2026-11-19; was "via de command line op deze computer"), "+ Nieuw
  gesprek", gear (AI-instellingen, board 62), close. Messages: the teacher's in an accent-tint
  bubble (attachments as small chips under it), the AI's in `--surface-2`.
- **Empty chat:** "Waar kan <naam> mee helpen?", one line on the temp copy and the proposal, then
  the starter buttons (icon tile, label, one-line description): Fouten oplossen (danger tint,
  only when the opdracht has compile errors), Antwoorden en punten aanvullen, Herschrijven voor
  ander niveau, Nieuwe opgave toevoegen. A starter fills the input; it does not send.
- **Composer, top to bottom:** the image warning (amber, only while Afbeeldingen is on); the
  context chips; the attachment chips; inline attachment errors; the input row (paperclip,
  textarea, send); the footer line with a lock icon, always visible: "Alleen deze opdracht en de
  gekozen context worden verstuurd, via jouw eigen abonnement."
- **Context chips (board 60), 26 px pills:** Opdrachtinstructies AI, Opdrachtgegevens, Fouten &
  waarschuwingen, PDF-output, "Syllabus: <naam> ▾" (listbox: the PDFs of the syllabus folder,
  the one matching vak and schoolsoort preselected, "Geen" last, footer with the folder and
  "Map openen"), "Andere opdrachten (n) ▾" (popover: search, checkboxes, at most 3, the rest
  disabled at 3, "n van max. 3 gekozen", Klaar), Afbeeldingen. On: accent tint, accent border,
  check icon; off: outline, muted text, plus icon. Tooltips say what each sends. Remembered per
  user per opdracht, except Afbeeldingen: off by default, amber when on, switched off again after
  each message, with the warning "Afbeeldingen kunnen leerlingen tonen…".
- **Attachments:** paperclip, drop onto the panel (a dashed accent overlay inset 6 px: "Laat los
  om toe te voegen", accepted types, 25 MB, how many of the 10 are left), paste. A pasted image
  becomes an attachment; pasted text goes into the input, from 2.000 characters it becomes a
  "Geplakte tekst" attachment. Chips: icon, name, size, remove button. Errors per file in danger
  tint (too large, unsupported type); at 10 per chat the paperclip is disabled with a message.
- **While running:** a status card in the message list: spinner, the current step ("Leest
  syllabus…", "Controleert de opdracht… ronde 2", `role="status"`), elapsed / limit ("1:42 /
  5:00"), a chevron for the transcript, Stop (red square); a 3 px progress bar of the time limit
  underneath. One run per opdracht at a time: input, send and chips are disabled, the other
  conversations stay readable. The editor stays editable, with an accent-tint bar above the code:
  "<naam> werkt op een kopie. Je kunt gewoon verder typen; …". The header status pill shows
  "<naam> is bezig".
- **Transcript:** monospace card, "Transcript · <command>" with Kopiëren; one collapsible row per
  step (chevron, status dot: accent running, green done, red error or stopped; title; duration);
  the body shows tool calls, edits (`+` lines green) and check output (errors red). After the run
  a summary row ("Klaar in 2:31 · 6 stappen", "Gestopt na 1:42", …) opens the same transcript.
- **Result:** the AI's answer, then the diff card: "Voorstel · n wijzigingen · m bestanden"; one
  row per file with +/− counts and a pill ("n wijzigingen", "nieuw" for an image); `main.typ`
  and `lib.typ` struck through with "niet toegepast" and the line "main.typ: niet toegepast
  (alleen opdracht.typ en afbeeldingen)"; the diagnostics left after the proposal in an amber
  box; Bekijken (secondary) and Toepassen (primary). Toepassen applies every hunk that does not
  conflict plus the new images as one undo step, then the footer turns green: "Toegepast: …" with
  "Ongedaan maken".
- **Error and end states** (card under the user's message, `role="alert"`): not logged in
  (danger; "Open een terminal, start <command> en log in…"; Opnieuw proberen, Hulp bij
  inloggen); CLI error (danger; the last lines of output in monospace; Opnieuw proberen, Details
  kopiëren); time-out (amber; nothing changed; Opnieuw proberen, AI-instellingen); stopped by
  the teacher (neutral; "Wat de AI tot dan toe deed, is weggegooid"); no changes (the AI's answer,
  then a neutral card "Geen wijzigingen voorgesteld"). A stopped or timed-out run keeps nothing.
- **Voorstel bekijken (board 61):** dialog inset 24 px. Header: provider logo, "Voorstel van
  <naam>", time and whether the teacher edited since; "n van m gekozen · k conflict", Alles /
  Niets, Annuleren, "Toepassen (n)" (disabled at 0). Left (260 px, the editor's gutter tint): WORDT
  TOEGEPAST with `opdracht.typ` (tri-state checkbox) and its hunks as links with a state dot, the
  new image with its own checkbox; NIET TOEGEPAST card; NA TOEPASSEN card with the remaining
  diagnostics. Middle: column heads "HUIDIGE VERSIE (NU IN DE EDITOR)" and "VOORSTEL"; one card
  per hunk with a checkbox, title, line range and state ("Wordt toegepast", "Wordt niet
  toegepast" at 50% opacity); side-by-side monospace rows (deleted lines danger tint, added
  lines green tint, empty filler). A conflict hunk has an amber head, a disabled checkbox and the
  text "Conflict: je hebt deze regels aangepast terwijl de AI werkte. Deze wijziging wordt
  overgeslagen…". Then the image card (preview, which hunk uses it; a hunk that uses a deselected
  image renders a missing-image error) and the skipped files, collapsed, with "Toon voorstel".
  Right (380 px): PDF preview with Voorstel / Huidige versie tabs, following the current choice;
  new parts outlined in the accent with a "nieuw" label; "Pagina x van N".
- **AI-instellingen (board 62, gear):** dialog 780 px, per teacher on this computer: switch "AI-
  assistent tonen"; AI-PROGRAMMA'S OP DEZE COMPUTER with "Opnieuw zoeken", an accordion card per
  CLI found (logo, name, path; "standaard" or "aangepast"; open: Opdracht and Argumenten fields in
  monospace, "Maatwerk voegt zelf de vraag en de map met de kopie toe.", Standaard herstellen);
  "Niet gevonden: … · Installatiehulp"; Tijdslimiet (minuten, 1-30); Syllabusmap (fixed `syllabus/` folder next to the app, shown read-only with "Map openen"; the board's "Wijzigen…" is not built); footer "Gesprekken blijven op deze computer bij de opdracht.",
  Annuleren, Opslaan.
- **First-use notice (board 62):** modal, once per teacher: "Voordat je de AI-assistent
  gebruikt", the own-subscription paragraph, two cards WORDT VERSTUURD / WORDT NOOIT VERSTUURD,
  the amber image warning (photos in the opdracht, attachments and the PDF-output), the line that
  the AI never writes into the opdracht itself, "Begrepen".
- **Install help (board 62, the "?" button):** the panel "AI-assistent instellen": "Geen
  AI-programma gevonden", what Maatwerk needs, one card per CLI (logo, name, maker, install
  command with Kopiëren), a Node.js note; footer "AI-assistent verbergen" and "Opnieuw zoeken".
  The install commands are checked in the research sub-task.
- **Off by the school (board 62):** no rail, no AI option in Opdracht toevoegen, no "Laat AI dit
  oplossen". The only explanation is the user menu item "AI-instellingen…" with "Uitgeschakeld
  door je school". The switch itself is in Beheer › Instellingen (4.9).
- **Opdracht toevoegen (board 63):** below the fields a card with the switch "Eerste versie laten
  maken met AI" (accent border when on): textarea "Wat moet er in de opdracht staan?", select
  AI-programma (installed CLIs only), "De gegevens hierboven gaan als context mee. Dit wordt het
  eerste bericht in de chat."; the primary button becomes "Opslaan en AI starten". The editor
  opens with the chat open and the message already sent.
- **Opdrachten genereren, failed (board 63):** "x van y opdrachten gemaakt" with "n mislukt" and a
  green/red bar; MISLUKT, PER OPDRACHT: one card per opdracht with "voor n leerlingen" (never
  names), the error in monospace, "Laat AI dit oplossen" (primary, with the provider logo),
  "Openen in editor", "Melding kopiëren"; footer Sluiten, "Opnieuw genereren (n)". "Laat AI dit
  oplossen" opens the editor with the chat input prefilled with the Fouten oplossen text and the
  error as an attachment; the teacher sends it.

### 4.9 Beheer (admin)

- **Tab bar:** seven tabs with icons: Leerlingen (person), Groepen (people), Opdrachten (puzzle),
  Gebruikers (ID card), School (mortarboard), Gegevenscontrole (shield with tick), Instellingen
  (sliders). Admin avatar: rounded square with the red ring.
- **Leerlingen/Groepen/Opdrachten:** as for teachers, but students as a plain list (no grades).
- **Gebruikers:** sections BEHEERDER, ACTIEVE GEBRUIKERS (cards: 52 px avatar, name, vak, amber
  pill "Nog geen pincode"; actions in this order: "Pincode resetten" (only when a PIN exists),
  edit, deactivate), SECTIEVOORZITTERS (one card, a row per vak with emoji and a select).
- **Gebruiker bewerken (modal):** Voornaam / Tussenvoegsel / Achternaam; Afkorting + Kleur (12
  swatches, centred per 3.7); Schoolsoort and Vakken chips; Profielfoto with the crop (F-19):
  drag a square over any image, scroll to zoom, round preview in the ring colour, "Andere foto…",
  "Verwijderen".
- **School:** two-column card: logo panel left ("Logo wijzigen…"), fields with an edit button
  right (Naam, Ondertitel, Motto), Schoolsoorten chips, Watermerk with preview and
  "Watermerk wijzigen…" (inverted in the dark theme).
- **Gegevenscontrole:** explanation + "Opnieuw controleren". Clean: green card "Geen fouten of
  waarschuwingen" with count and time. Findings: one card each with a FOUT/WAARSCHUWING pill,
  message, path (monospace) and an action ("Map openen", "Vergelijken", "Toets openen").
- **Instellingen:** Snapshots card (four number fields with units: uur, dagen, weken, maanden),
  Editor card (time limit, seconden), "Aanwezige snapshots" card on the right with the kind
  (dagelijks/wekelijks/maandelijks) and "Map openen"; "Opslaan" top right of the screen. Below
  the Editor card an "AI-assistent" card (2 px accent border in board 62): switch "Docenten mogen
  de AI-assistent gebruiken", the explanation, an "Aan" / "Uit voor alle docenten" pill (step 32,
  user 2026-11-18: here, not on the School tab).

### 4.10 Scores invoeren (modal)

- Fixed-height modal, 1320 px standard width that grows with wide tests and the Berichten panel
  (3.3), content **centred** horizontally (tests with few questions look natural).
- Header row: title "Scores invoeren" + test badge + name; then **?** (help: shortcuts and
  explanation, on click or hover), undo, redo, ". → N" toggle, N-term stepper, "Toets bewerken",
  "Berichten", close. In a narrow dialog (up to 1130 px) the actions stand on a second row (M5.1c).
- Grid as today, restyled: question headings show RTTI tag and max points; cells tinted by score
  (full `#DFF1E5`, partial `#FCF1CF`, zero `#FBE1DE`, N `#EEF0F3`); focused cell 2 px accent ring;
  observatie columns with emoji headings and checkboxes; Totaal "18 / 23"; Cijfer per 2.3 (grade
  cell); R%/T1%/T2%/I% tinted (≥80 green, ≥55 yellow, else red; "NVT" muted).
- Sticky: group heading ("<n> leerlingen · alle scores ingevuld"), column headings, and the # and
  Naam columns. Per group a GEMIDDELDE and STANDAARDDEVIATIE footer.
- Footer bar: colour legend and the save status ("● Alles opgeslagen"). No shortcut hints there.
- **The other cijferbepalingen, two marks and taxonomieën** (M6.3, board 159 A, M6 decisions 50, 61 and 83):
  - The norm stands where the N-term does. One field (N-term, Goed or Fout per punt) is a stepper with its name. Cesuur and two marks have a
    button, "Cesuur: havo 50% · vwo 60% ▾", that opens a bar under the header: per mark its fields and "20 van 40 punten · voldoende vanaf 20
    punten". The bar starts closed and takes no part in the scrolling. A value saves at once; every cijfer follows after the save.
  - Two marks: a column per mark, "Cijfer" small above "Havo" or "Vwo", for the marks that the students of that groep have. A student without
    that mark has an empty grey cell with a tooltip. The groep heading counts per mark: "havo: 0 onvoldoendes (0%) · vwo: 1 onvoldoende (17%)".
  - The level columns are those of the taxonomie: four for RTTI and OBIT, six for Bloom, none for Geen.
- **A student in two groepen of the toets** (M6 decision 90) has a row in both; the two always show the same.

### 4.11 Toets modals

M5.7 (boards 151 B and 152 B, M5 decisions 58-61, 66, 67, 70, 73, 137). The first three windows share one modal of a fixed height
with tabs; the footer has the totals on every tab: "12 vragen · 41 punten · R: 3 (7%) · T1: 21 (51%) · T2: 17 (41%) · I: 0 (0%)".

- **Nieuwe toets:** three steps as tabs, "1 · Gegevens / 2 · Vragen / 3 · Observaties". In step 1 the others are off, with
  Verder in the footer; from step 2 there is Opslaan, step 3 can be skipped, and "1 · Gegevens" goes back with everything kept.
  - Step 1: gegevens left, groepen right (under each other in a narrow window). Rows: Naam, **Soort** (Toets, PTA, Diagnostisch,
    one choice); Schoolsoort, Jaarlaag, Vak and Periode with the label left; a line; Weging, Weging SE, Taxonomie;
    the norm block (below); Nummering van de vragen, with Puntentotaal next to it at "Alleen totaal". Weging SE only with
    PTA; Diagnostisch sets Weging to 0 (off) and shows a grey note with the diagnostic badge.
  - Step 2 starts with one opgave and one vraag. There is no Aantal vragen.
  - Something missing: a message, and the focus on the field.
- **Toets bewerken:** title with badge, "Toets bewerken · Jaarlaag 5 · Gymnasium · 2026-2027". Tabs Gegevens en groepen, Vragen,
  Observaties (n), in the order of Nieuwe toets; it opens on the first (M5 decision 137). Gegevens has the rows of Nieuwe toets; schoolsoort, jaarlaag and nummering are text with the reason they cannot
  change. In a family the shared fields are locked, with a line that names the Verzamelkaart.
- **Norm block** (M6.3, board 155 B, M6 decisions 60, 68 and 95; `modals/norm-blok.ts`), in Nieuwe toets, Toets bewerken and Nieuwe poging:
  Cijferbepaling (N-term, Cesuur, Goed per punt, Fout per punt) and, when the levels allow it, Cijfers ("Eén cijfer", "Havo en vwo apart").
  Under it a block with a line per mark: "Havo" or "Vwo" with two marks, the fields, each with its name before it ("N-term", "Goed per punt",
  "Fout per punt"; Cesuur reads "60% geeft 5,5"), and what it comes to. In Toets bewerken the footer has a line per mark too.
- **Question table** (both windows): grouped per opgave, with the number of questions and points in the heading, "+ Vraag" and
  "Samenvoegen met vorige". Columns, 24 px apart: checkbox, Vraag, Punten (spinner, 0-10), Type (Open vraag, MC 2-6 opties), RTTI,
  Bonus / diag (N, B, D), Onderwerpen, "Nieuwe opgave vanaf deze vraag", delete. The heading is sticky. Opgaven always count up, at most 20.
  Under the table "+ Vraag" and "+ Opgave". With questions ticked a bar sets their Punten, Type, RTTI, Bonus / diag and
  Onderwerpen at once. "Alleen totaal" has three steppers instead, on a tab called Punten, and no onderwerpen.
- **Onderwerpen** (M5.8, board 143 A, M5 decisions 38, 45, 46, 139; `modals/onderwerp-kiezer.ts`): a chip per onderwerp with its code
  and ✕, "heel C1 …" for a whole subdomein, the `--eigen` colours for an own domein, dashed for what is in the archive or unknown
  ("Onbekend onderwerp"); after them "+", or "+ Onderwerp" when there is none. Below 1100 px the columns stand 12 px apart.
  The button opens a popover of 340 px, at most 430 px high: search, then "In de leerlijn: klas 4 · periode 2" (without a periode the
  whole year), a group per subdomein with onderwerpen that starts with "Heel subdomein C1", and last the subdomeinen without
  onderwerpen, a line each. What the lists of havo and vwo both have stands there once, "havo en vwo"; the rest says "havo" or "vwo". A
  combined toets has a heading per vak. A tick counts at once; for several questions a dash means some of them. The arrow keys go
  through the rows; Escape closes only the popover. Without a list or leerlijn a line says what is missing and who makes it.
- **Nieuwe poging (inhaal/herkansing):** "van <badge> <name>"; Soort poging as three cards
  (Inhaal, Herkansing, Anders). Inhaal/Herkansing fill Beschrijving with INHAAL/HERKANSING and
  disable it; Anders makes it editable. Jaarlaag, periode, weging read-only from the original.
  Then the checkbox **Vragen van het origineel overnemen** (off; not for "Alleen totaal"), Nummering van de vragen, Aantal vragen,
  Taxonomie (of the original, locked) and the norm block. With the checkbox the nummering is the original's and locked, and Aantal vragen goes. A lock block lists the observaties
  copied from the original (F-12). Step 2 has the tabs of Toets bewerken and opens on Vragen.
- **Verzamelkaart bewerken:** Naam, Soort (for a PO: PO, PTA, Diagnostisch), Periode, Vak, Weging, Weging SE and Groepen, for all
  attempts at once.
- **PO modal:** separate, see 4.13; it keeps the tick boxes PTA and D.
- **Groepen** (M3.4, board 136 A, `mocks/M3ToetsGroepenModal.dc.html`): a card under the fields of
  Nieuwe toets, Toets bewerken, PO toevoegen, PO bewerken and Verzamelkaart bewerken; since M5.7 the right column of the first two. Heading,
  "3 van 4 groepen · 41 leerlingen", Alles / Niets, one line of help, then a tile per group with a
  checkbox, name, schoolsoorten and "docent · leerlingen · vak". The groups that fit schoolsoort,
  jaarlaag and vak, all ticked in a new exam; a group made later starts unticked (M3 decision 72). A
  group with scores is ticked, locked and has a lock icon. Without schoolsoort, jaarlaag or vak, or
  without a group, a line says so. The footer has "Badge wordt VG4AC03 · 3 groepen · 41 leerlingen".
  An attempt shows the groups of its original, locked.
- **Schoolsoort** in Nieuwe toets and the PO form is one choice of the sectie's categories ("Havo",
  "Vwo & gymnasium"), because the groups of an exam are of one category (M3 decision 62). The vakken
  are chips with their names, with "één vak; wiskunde A & wiskunde C kunnen samen" under them.

### 4.12 Observatie and opdracht bewerken

- **Observatie:** two columns: form left (Icoon box 36 px next to Naam so the labels align,
  Korte uitleg, Leeradvies, Schoolsoort, Vakken, Jaarlagen), icon picker right (search,
  categories: Natuurkunde, Scheikunde, Biologie, Wiskunde, Leren & school, Fouten & aandacht;
  200+ emoji, F-15). Fixed height.
- **Opdracht:** Naam, Beschrijving, Schoolsoort, Vakken, Jaarlagen, Observaties (emoji chips);
  footer "Inhoud bewerken in de editor" (left), Annuleren, Opslaan.
  - **Onderwerpen · optioneel** (M5.8, M5 decisions 38, 50, 53; `modals/opdracht-onderwerpen.ts`), between Jaarlagen and Observaties: the chips
    and the picker of the question table (4.11), for all chosen klassen and without a periode ("In de leerlijn: klas 3 en 4"; nothing
    chosen is "alle klassen"). It offers the lists of the own sectie. A chip of another sectie is grey without ✕, and its
    tooltip says why; so is an unknown one on an opdracht that another sectie has too. The admin can remove all of them.

- **Toetstype (F-23):** the observatie form gets TOETSTYPE chips "Toets" and "PO" (one or both,
  never none; new observaties default to Toets). Test screens list only Toets observaties, PO
  screens (rubric editor, PO grading) only PO; the Observaties tab gets a filter chip
  "Alle toetstypes / Toets / PO". Opdracht bewerken lists all.

### 4.13 Praktische opdrachten and rubrics (F-20, F-22)

Boards 16-18. Decisions: `docs/archive/phase-2/PLAN-2.md` 16-25.

- **Tab bar:** a teacher tab **Rubrics** between Toetsen and Observaties (the sixth; since M5.5 a docent has a
  seventh, Instellingen, see 4.21), icon a table
  (rounded rectangle with two horizontal lines and one vertical line). Not for the admin.
- **Rubrics screen:** title, "+ Rubric toevoegen", filters (schoolsoort, jaarlaag, vak). Cards
  (`minmax(420px, 1fr)`): name (link, accent), "Gymnasium · Natuurkunde · jaarlaag 4, 5, 6",
  category chips ("Theorie 8"; bonus chips tinted accent, diagnostic grey italic), "4
  categorieën · 17 punten · bonus 4", lock pill "In gebruik bij 2 PO's" (tooltip: max and soort
  locked). Actions: edit, Dupliceren, delete (disabled with tooltip while in use).
- **Rubric editor (dialog, 1180 × fixed height):** header row Naam, Schoolsoort chips, Vak,
  Jaarlagen, Totaal ("17 punten + 4 bonus"); when in use an amber pill "In gebruik bij n PO's:
  maxima en soort liggen vast" and those controls disabled. Body (`--surface` cards on a light
  ground), per category: drag handle, Naam, max (number), segmented Normaal / Bonus /
  Diagnostisch, delete; the **level display**: a number row with one box per score 0..max, then
  one bar per level spanning exactly its boxes (2 px inset, so 0–2 and 3–4 sit side by side
  without touching), labelled "range title"; scores not covered show red in the number row;
  then the level rows (min–max number fields, Titel optional, Uitleg; "+ Niveau (n van 5)"; the
  rule as a hint); category observaties (type PO) as chips with "+ Observatie". An error line
  per category in red ("Twee niveaus beginnen bij 2 · Niet gedekt: 3"); Opslaan disabled with a
  footer note while any category is invalid. Footer: general observaties (type PO).
- **Toetsen:** "+ PO toevoegen" (secondary) left of "+ Toets toevoegen". **PO card** as a test
  card: striped badge (SE: striped anti colour), kind pill, meta line ending in "9
  projectgroepen", the rubric line ("Rubric Onderzoeksverslag · 4 categorieën · 17 punten ·
  bonus 4") where a test shows its RTTI split, mean ± SD · % onvoldoende. Same ⋮ menu (Nieuwe
  poging = herkansing only).
- **PO toevoegen, step 1 "Gegevens":** the layout that Nieuwe toets had before M5.7 (Naam, PTA, D,
  Schooljaar; Schoolsoort; the three-column grid Jaarlaag + Periode / Weging / Weging SE); the
  last row has the **Rubric** select in the first column (only matching rubrics) and the filter
  note in columns 2–3; no Aantal vragen, no N-term. Below: a preview card with the category chips
  and "Cijfer = 10 × punten ÷ 17, minimaal 1,0 en hoogstens 10,0. Bonuspunten tellen mee in de
  punten, niet in het maximum."
- **Step 2 "Projectgroepen" (dialog 1180 × fixed height):** left panel "Niet ingedeeld" (count,
  class filter chips, students with a class tag and "+"; clicking adds to the active
  projectgroep); right: "n projectgroepen · leerlingen uit verschillende klassen mogen samen",
  "Willekeurig indelen…", "+ Projectgroep"; projectgroep cards (3 columns; active one with a 2 px
  accent border): editable name, count "2 lln" / "1 ll", members with class tag and ×; empty
  card hint. Footer: "← Gegevens", the amber note "n leerlingen nog niet ingedeeld…", Annuleren,
  Opslaan.
- **Scores invoeren (PO):** as 4.10, but rows grouped by projectgroep (heading row with name,
  count, "Beoordelen" button and a status: Beoordeeld / Bezig / Nog niet beoordeeld); category
  columns with headings slanted at −55° ("Theorie (8)"; bonus in accent); then Punten ("13 /
  17"), Groep ±, Eigen ± (tooltip with the line names), Cijfer (grade cell). Read-only cells;
  double-click a row opens grading. Header: ?, "Projectgroepen", "PO bewerken", close. Footer
  hint "Scores per categorie wijzig je via Beoordelen…" and the save status.
- **Projectgroep beoordelen (dialog 1240 × fixed height):** title "<naam> beoordelen", members
  with classes, "● Automatisch opgeslagen · 14:32". Per category a card: name (+ BONUS pill),
  score "6 / 8"; the level cards side by side (range, optional title, explanation); every level
  whose interval contains the value is highlighted (accent border and tint, others 60 %
  opacity); a slider 0..max (step 1) with the numbers below; right column (300 px) the category
  observaties (toggle chips) and "Opmerking bij <categorie>". Then "Commentaar op het werk als
  geheel" and a two-column card: "Bonus / malus voor de hele projectgroep" (lines: Omschrijving,
  grade points, ×; "+ Regel") and "Bonus / malus per leerling". Sticky footer: general observaties
  (toggle chips), "Punten 14 / 17 → projectgroep 7,7", each member's grade on its grade colour,
  "← Vorige", "Volgende →", "Klaar". Autosave every 10 s and on closing.
- **PO rapport (boards 19, 20; decision 26):** the toets rapport's look (fonts, colours,
  footer, logo, italic section labels, zebra tables). Page 1: title "Beoordeling <vak>
  <PO-naam>", subtitle "<klas> — <naam> (<nr>)", one sentence with points, percentage, group
  grade and the final grade in bold; "Projectgroep <naam>" as one line of names with classes;
  Scoretabel per category (Categorie, B / D, Jij (●), lollipop on one scale, Gemiddeld (◇) over
  the PO), no Totaal row (user, 2026-11-12); "Bonus / malus" (Voor, Omschrijving, Cijfer); "Opmerking van de
  docent". Then "Beoordeling per categorie": per category a heading with score and the level
  cards side by side (achieved levels outlined in blue), "Opmerking:", and per observatie the
  icon, **name** — short description, "Leeradvies:" on the next line; "Algemene observaties"
  last. No RTTI parts, no grade histogram; duplex as the toets rapport.

### 4.14 PO overview modal (F-24, board 43)

Opened from "Overzicht openen" on a PO card (enabled now). Header: striped PO badge, PO name, kind
pill ("SE · praktische opdracht"), subtitle "<jaarlaag> · <jaar> · rubric <naam> · <n>
categorieën · <max> punten · bonus <b> · <n> projectgroepen · <n> leerlingen". Tabs:
Resultaten, Cijferverdeling, Boxplot, Categorieën, Observaties.

1. **Resultaten:** segmented control "Per klas" (default) / "Per projectgroep".
   - Per klas: a section per klas, students alphabetical; label column Projectgroep (chip; a
     dashed "niet ingedeeld" chip for a student without one).
   - Per projectgroep: a section per projectgroep (heading: projectgroepcijfer, the group's
     bonus/malus lines, number of members), label column Klas; last "Niet ingedeeld · geen
     cijfer, geen rapport".
   - Columns: Naam, label, one per category (name, "/ max", B or D tag; diagnostic scores italic
     and muted), Punten "/ max", Bonus / malus (group and own lines summed, signed), Cijfer pill.
   - Grade tooltip (3.10). On a category score: "<categorie>: s / max", "Niveau <range title> ·
     projectgroep <naam>" and that category's observaties. On Punten, Bonus / malus and Cijfer:
     the grade build-up (projectgroepcijfer, group and personal lines) and all the student's
     observaties (category observaties prefixed with the category name).
   - GEMIDDELDE and STANDAARDDEVIATIE per section (3.10); none for "Niet ingedeeld".
2. **Cijferverdeling:** final grades only; "Alle leerlingen" with the Stapgrootte toggle, then a
   card per klas (3.10).
3. **Boxplot:** final grades; rows Alle leerlingen and each klas, students as dots (3.10).
4. **Categorieën:** a line "<n> ingedeelde leerlingen; bij overlappende niveaus telt een leerling
   twee keer", then a table: Categorie (name, pill "bonus" or "diagnostisch · telt niet mee"),
   Gem. "s / max", "Van het maximum" (bar and percentage), "Leerlingen per niveau" (a stacked bar
   with a segment per level and its count, accent shades from light to dark, grey shades for a
   diagnostic category; a legend "range title count"). Footer TOTAAL PUNTEN "gem / max · % ·
   incl. bonus, excl. diagnostisch". Only placed students count.
5. **Observaties:** a card per category, then "Algemene observaties"; a row per observatie: icon,
   name, bar (percentage of the placed students), "n (p%)", "<k> van <m> groepen". Every member
   of a projectgroep counts.

### 4.15 Student profile (F-25, board 44)

Restyle on the dialog component with the same content and tabs (Cijferverloop, Analyse), and since M5.10 the tab Onderwerpen; tinted
body; footer "← Vorige (<naam>)" and "Volgende (<naam>) →". Header: name, stamklas pill,
"<leerlingnummer> · ...". Wherever the profile lists or draws toetsen and PO's, those of one school year
stand by periode, then toetsnummer, as the columns of the groepsoverzicht (M5 decision 151): without a
periode last, as in the tab Toetsen (M5 decision 160), and a herkansing or inhaal at its original.

1. **Cijferverloop**
   - Card "Cijferverloop" (Onderbouw / Bovenbouw; on the vmbo klas 1-2 and 3-4, else 1-3 and 4-6, by the
     schoolsoort of the student in the year of the toets, M5 decision 173): a **bar chart**, one bar per test, grouped
     per school year (year label and divider); bar in the test type colour (PO striped,
     diagnostic grey with a border), the grade above the bar in the grade colour, badges under
     the axis, gridlines 2-10 and a dashed 5,5 line. **No toetsgemiddelde.** Hover: badge and
     title, "Cijfer x"; for a PO also "projectgroep <naam> <cijfer> · persoonlijk ±x" and the
     category scores; for a diagnostic test "telt niet mee".
   - Card "Ten opzichte van het toetsgemiddelde" (toggle: the school years, then SE): a row per test: badge and
     title; a 1-10 track with a grey **±1 SD band** around the test average (◇), the student's
     dot in the grade colour and a green or red line between them; text "7,7 vs 7,3 ± 0,9 +0,4".
     **SE** (M5 decision 166): the SE-toetsen and SE-PO's of all years, every poging, the school year and jaarlaag in each row.
   - Card "Gemiddeld cijfer per jaar, ten opzichte van de jaarlaag": the same per school year,
     against the jaarlaag average ± SD.
2. **Analyse:** "RTTI-scores per toets" (school-year toggle and Examendossier): an RTTI card per
   test (PO's left out, with a note) and a "Gemiddeld <jaar>" card with an accent border;
   "Observaties per schooljaar": table observatie × schooljaar with heat cells "n×" and Totaal.
   **Two marks and other taxonomieën** (M6.4, board 163 A, M6 decisions 53, 62, 78, 80, 83, 84), only for a student who has them:
   - Cijferverloop: two bars for a toets with two marks, the lower level light (33% of the type colour, a border in it), the higher one full; the
     grade above each, "havo" and "vwo" below ("h" and "v" when the toetsen stand close together), a line in the legend. A herkansing can count for one
     of the two: the tooltip says which poging. The class of each school year decides the marks, so a student who left a mixed class
     has two bars in that year and one in the next.
   - Toetsgemiddelde: a row per mark ("· havo"), next to the average of that mark. Per jaar: a row per average; in the jaarlaag someone
     with two averages counts with the one of the row. The line under the name ends with "gemiddeld havo 6,8 · vwo 5,9".
   - Analyse: the heading has the name of the taxonomie; with more than one the switch of 3.10, with "Het gemiddelde telt alleen de toetsen met deze
     taxonomie.".
3. **Onderwerpen** (M5.10, board 145 A): one card with a toggle, the school year of the profile (first),
   Onderbouw, Bovenbouw (split as in the Cijferverloop) or SE (all years; M5 decision 166), and a line "Verdeelde punten · 4 toetsen uit 2 schooljaren ·
   beste poging, zonder diagnostische toetsen" (or "Volle punten", as the sectie chose). A copied onderwerp has the name of the
   student's own list, with both schoolsoorten the havo name (M5 decision 164).
   Per subdomein a heading (own ones in teal), in the order of the codes with the own ones last (M5 decision 172), below it a bar per onderwerp as in the Toetsoverzicht
   (same colours) with the percentage, "6,5 / 11 p" and "5 vragen". Lists of several schoolsoorten and
   years are taken together by name. Other vakken stand below, with the name of the vak in front of the
   heading. A last line names the toetsen without onderwerpen (more than three: only the number); PO's and
   toetsen with only a total are not in it. Empty: no toetsen with scores per vraag, no onderwerpen yet,
   no results yet, or a list that could not be read. The lists are read when the tab opens for the first
   time; a change by a colleague comes in without losing the choice or the place.

### 4.16 Observaties as cards (F-28, board 57)

- **Header and filters:** title, "+ Observatie toevoegen" (primary); filter chips Alle toetstypes,
  Alle schoolsoorten, Alle jaarlagen, Alle observaties; the number of observaties on the right.
- **Grid:** three cards per row, gaps as Toetsen (row 16 px, column 36 px), alphabetical.
- **Card** (fixed height, 210 px in the mock; radius 12):
  - top: a 42 px tile (`--surface-2`, radius 10) with the emoji (22 px); the name (15/650,
    accent text, at most two lines); ⋮ with Bewerken and Verwijderen (disabled with the reason
    when the observatie is used in a test, as today).
  - the toetstype pills: "Toets" (accent tint) and/or "PO" (striped, as the PO badge).
  - the description (13, muted), at most three lines.
  - bottom row (top border): the schoolsoort pill; the jaarlagen as six 20 px boxes 1-6, the
    active ones in accent tint; right "<n> toetsen · <m> opdrachten" (tests of the active school
    year that link it; opdrachten linked to it; tooltip with the opdracht names), "nog niet
    gebruikt" when unused.
  - a click on the card opens Observatie bewerken (spec 4.12).

### 4.17 Opdrachten as cards with a preview (F-28, board 58)

- **Header and filters:** title, "+ Opdracht toevoegen" (primary); filter chips Alle
  schoolsoorten, Alle jaarlagen, Alle observaties; the number of opdrachten on the right.
- **Grid:** three cards per row as Toetsen. **Card** (fixed height, 196 px in the mock): the name
  (15/650, accent text), ⋮ (Openen in de editor, Bewerken, Kopiëren, Verwijderen); the
  description (at most three lines); "<schoolsoort> · <vakken>"; bottom row: the jaarlagen
  boxes (as 4.16) and the linked observatie icons on the right (tooltip with the names).
  **Onderwerpen** (M5.8): a line of chips above "<schoolsoort> · <vakken>", as many as fit and then "+3" with the rest as its tooltip; the
  description then has two lines, and none in an open group whose cards say "Past bij de filters". Filters: 3.2.
- **Preview:** a click on a card opens a preview of the opdracht:
  - the cards move to the left half in two narrower columns (description at most two lines);
    left, top and width animate (240 ms ease-out since step 53b, together with the filter column,
    decision 169); the selected card gets a 2 px accent border.
  - a panel slides in on the right half (from 60 px to the right, fading in): header with the
    name (17/700, accent), "<schoolsoort> · <vakken> · jaarlagen ... · <N> pagina's",
    "Kopiëren" (secondary), "Openen in editor" (primary) and ✕; the body (`--surface-2`) shows
    the rendered pages (Typst, the same render as the editor preview of step 31), page 1 first,
    scrolling for the rest; footer "Pagina x van N".
  - the panel stays in view while the list scrolls; clicking another card switches the preview
    in place; the selected card again, ✕ or Escape closes it and the cards move back.
  - rendering happens on demand (`spawn_blocking`), cached per opdracht until it changes, with a
    page-sized placeholder (3.4) meanwhile; a render error shows the message in the panel.
  - with `prefers-reduced-motion` the layout switches without transitions.

**Step 52 (boards 88-99):** versions of an opdracht (the group as a stack, the version switch in
the preview), the new two-row header of the shared preview panel (also Rubrics) and its loading
state are specified in [`step-52-versies.md`](../archive/phase-2/design/step-52-versies.md), which overrides the preview
header and placeholder lines above.

### 4.18 Berichten (F-38, boards 64-73)

Spec in [`step-48-berichten.md`](../archive/phase-2/design/step-48-berichten.md): the thread and composer, the side panel
in the score modals, the drawer in the opdracht preview, the editor's shared right column, the
message button and menu next to the avatar, and the card marker.

### 4.19 Release polish (step 53b, boards 100-109)

Decisions 158-172 (`docs/archive/phase-2/PLAN-2.md` section 1); the item-by-item detail, the board-to-mock table and
the user's choices are in [`../step-53b-prompt.md`](../archive/phase-2/step-53b-prompt.md). Screenshots of the
user's list: [`step-53b/`](../archive/phase-2/design/step-53b/) (`NNN.png` = item number). Where a board changes a screen
specified above (login 4.2, Groepen 4.4, group overview 4.5, Instellingen 4.9), the board wins.

Scrollbar jump (decision 160, no board): the page does not scroll; `#scroller` under the top bar
does (user, 2026-12-09), so the top bar, the splash and the editor span the whole window and the
scrollbar starts below the bar. `#scroller`, the growing dialog bodies (overviews, profile) and
the score grid keep the scrollbar's room (`scrollbar-gutter: stable`); not while there is no top
bar (startup, login). An open dialog stops `#scroller` (its gutter keeps the room). Without
support (older WebKitGTK) `utils/scrollbar-gutter.ts` measures the bar once and pads while the
area fits.

### 4.20 Vakken en secties (M3, boards 110-138)

Design round 21 (M3 decisions 48, 51, 52); the board-to-mock table and the choices are in
[`../archive/M3/notes/M3-design-round-21.md`](../archive/M3/notes/M3-design-round-21.md). Mocks: `docs/design/mocks/M3*.dc.html`.
A sectie is what a teacher logs in for; it has one or more vakken, and a vak is in one sectie.

**Instellingen › Vakken** (110 A, 111 A; admin). A table of the school's vakken: name with the legal
name or "eigen vak · klas 1-3" under it, abbreviation, code chips ("Havo/vwo 1018", "Vmbo 0191",
"Eigen x-…" in the accent colour, amber "t/m examenjaar 2028"), sectie (an amber "Nog geen sectie"
opens Bewerken), use ("9 groepen · 22 toetsen"), ⋮ with Bewerken and Verwijderen. Nothing waits
for Opslaan: each dialog saves. A vak in use has no Verwijderen and keeps its sectie (M3 decision 70).

- "Uit vakcodetabel…": 980 px, tabs Havo en vwo / Vmbo, a search, "Meer tonen" (vervallen,
  beproeving, OCW-licentie, beroepsgericht), a ticked and locked row for a vak the school has. On
  the vmbo tab "Vak in Maatwerk" links the code to a vak the school has, or makes a new one.
- "Eigen vak…": 720 px; name, code `x-…`, sectie, jaarlagen, schoolsoorten, badge letter, names in
  CSV, and what the toetsnummers look like. Bewerken is the same dialog; name and code of a vak from
  the vakcodetabel are locked (M3 decision 91), and the code of an own vak in use.

**Instellingen › Secties** (112 A; admin). A card per sectie in two columns: emoji, name, key and
number of docenten, ⋮ (naam en emoji, verwijderen), the vakken in order with code, jaarlagen and
badge letter (dragged by the handle, or moved with the arrow keys), voorzitter, secretaris, gast. An
amber bar names vakken without a sectie. A sectie is removed only when it is empty (M3 decision 92).

**Combinatievakken / -groepen** (128 A; voorzitter, secretaris and admin, who picks the sectie
first). Two cards with rows of chips joined by "&", "+ Combinatie" opens the picker. A chip that
cannot join is disabled and says why. After the migration an amber notice has "Accepteren". When a
change gives exams another toetsnummer, a dialog lists the old and new numbers per category before
anything is saved (M3 decision 90); "Nummers herstellen" finishes one that was interrupted.

**Login** (113 A). Tiles of 144 px in rows of seven under "Kies je sectie" (under 1200 px wide: 132 px
in rows of five). After the choice the tiles become a strip of 44 px buttons, only the chosen one with
its name.

**Vak chips** (116 A) in the observatie and opdracht modals: a heading per sectie with its emoji, the
own sectie first; the own sectie keeps at least one vak. Gebruiker bewerken has a chip per sectie.

**Groups without a vak** (M3 decisions 63, 93): an amber bar above the admin's Groepen list with a
button per group that opens Groep bewerken.

Groups per exam (136) are in 4.11, the badge (114) in 2.5, the header and filters of the tabs (131 D, 133) in 3.2; the category
headings (133) follow in M3.6; the migration screen (117) is M3.2's.

### 4.21 Eindtermen en leerlijn (M5, boards 139 and 141 A, 140 and 142 A)

Mock: `docs/design/mocks/M5EindtermenScherm.dc.html`. Three parts are in no mock; the user approved
them as built (2026-12-26): "Komt onder" when copying, "Bereidt voor op", and the question before the first save of 1.5.

**Instellingen › Eindtermen.** The admin picks the sectie; the voorzitter and secretaris have their own; a docent has the
Instellingen tab with only this page and the leerlijn, and the pill "Alleen lezen"; a gast has no Instellingen (M5 decision 50). Segmented
controls for the vak (hidden when the sectie has one) and the schoolsoort; schoolsoorten that share a list are one choice
("Vwo & gymnasium"). Under them the count line, "Alles openklappen", "Kopieer onderwerpen van…" and "Voorgestelde
onderwerpen laden…" (only with suggestions). Every change saves at once.

- Domeinen are cards that fold open, under "Examenprogramma" (fixed) and "Van de sectie" (own: teal, `--eigen`, with the
  numbers X1, X1.2). At first the own domeinen and the first domein with an onderwerp are open. More than one programme at
  the same time: a heading per programme with its jaarlagen.
- A subdomein shows code, name, CE / SE, "Keuze" and its eindtermen; more than three fold away. Onderwerpen are chips with
  a ⋮ menu: Hernoemen, Naar voren, Naar achteren, Verplaatsen, "Bereidt voor op…" (own domeinen), Verwijderen. "+ Onderwerp"
  becomes a field: Enter adds and stays, Escape closes.
- A click on a chip opens its use under the chips: opdrachten by name and version, toetsen with the schooljaar and their
  vragen, and the place in the leerlijn. More than five in a column fold away ("Nog 4"); what the login may not open is only
  counted (M5 decision 141).
- New suggestions are dashed chips with "Nieuw" and "Toevoegen"; an amber bar counts what is new or ends and opens
  "Wijzigingen bekijken". A docent sees "Vervalt", not what is new.
- Last the card "Toetsvragen met meer onderwerpen" (M5.9): Verdeelde punten or Volle punten as two radio cards, each with
  what it does to a vraag of 4 punten and the calculated example (Kettingregel 75% or 67%, Raaklijnen 50%). For the whole
  sectie, saved at once; it does not ask for Maatwerk 1.5, as 1.3 keeps the field. A docent sees the choice.
- A colleague changed the list: an amber bar with "Opnieuw laden", which keeps what is typed. Saving without it works on
  the newest list.

**Windows.** All `form` size, the primary button on the right.

- "Voorgestelde onderwerpen laden": per subdomein, two columns, the syllabus numbers on the right; what is there is ticked
  and locked. At the end the line on the origin (M5 decision 90).
- "Onderwerpen kopiëren": per subdomein of the source "Komt onder". It is filled in only where code and name agree;
  the others come first in an amber frame and stay behind without a choice, which the footer counts. Own domeinen go whole;
  one that is there in part says what still comes in, one with a name that is taken is not ticked at first.
- "Onderwerp wijzigen": Naam, Staat onder and, for an own domein, "Bereidt voor op" (optional).
- "Heeft iedereen Maatwerk 1.5?": before the save that makes older apps read-only for the whole school (M5 decision 107).
  Annuleren has the focus and writes nothing.
- "Heeft iedereen Maatwerk 1.6?": the same before the first save of a toets with another taxonomie or cijferbepaling, or with two marks (M6
  decisions 70 and 87). It also says what an older app shows of this toets, and how to wait. Annuleren has the focus and writes nothing. Never both
  questions at one save; never in the demo.
- Verwijderen says what happens: in use, to the archive; else deleted.

With two programmes side by side the choices of a place name the programme and its klassen.

Other texts than in the mock: the bar of new suggestions does not start with "Syllabus examenjaar 2028:", the load window
does not say "uit de syllabus van examenjaar 2028" (the line on the origin names the syllabi), and its explanation about
parts without suggestions is worded differently.

The top bar has a seventh tab for a docent. When the names do not fit, the tabs first stand closer together
(`topbar--tight`), then only show their icon (kept by the user, 2026-12-26). How long a docent keeps all seven names depends on
the font: in Segoe UI (Windows) from 918 px, in the wider DejaVu Sans (likely on Linux) from 986 px; below that the icons come.

**Instellingen › Doorlopende leerlijn** (M5.6; approved by the user, 2026-12-26). Mock: `docs/design/mocks/M5LeerlijnScherm.dc.html`.
The same choice of sectie, vak and schoolsoort as Eindtermen, and shared with it; with more programmes side by side one plan
at a time, the newest first. Every change saves at once.

- A grid: a row per jaarlaag of the vak, a column per periode of the school. A hoofdstuk is a card over one or two
  periodes; without a name it is "Zonder hoofdstuk". Hoofdstukken in a higher periode than the school has get a column of
  that periode.
- An onderwerp is a chip: the first time is Introductie, later times Herhaling (dashed); own domeinen are teal. A whole
  (sub)domein is one chip with "heel subdomein" or "heel domein" under its name.
- The weak link (M5 decision 133): of a partly chosen (sub)domein the onderwerpen stand in a grey frame with the code, the
  name and "2 van 4". Its tooltip, also by keyboard, says that new onderwerpen do not come into this hoofdstuk by
  themselves. It is worked out from the onderwerpen, not saved.
- "Nog niet ingepland" stands at the right and sticks; a click on a chip there opens "Inplannen". A docent reads
  the same list, without anything to click or drag.
- Moving: drag a hoofdstuk by its head or an onderwerp by its chip; the same with the ⋮ menu, and for a hoofdstuk with
  the arrow keys on its handle. When the last missing onderwerp of a (sub)domein comes in, by any of these, the
  hoofdstuk gets the whole (sub)domein (user, 2026-12-26), and the message says so. Up or down past the edge goes to the next klas.
- "Hoofdstuk bewerken" (form): Naam, Klas, Periode (a click next to the chosen one makes two), and the onderwerpen as a
  tree of domeinen with search. Ticking a (sub)domein ticks all its onderwerpen; while all are ticked the (sub)domein
  itself is saved, so that later onderwerpen join (M5 decision 132). Only what the user changed is saved over what a
  colleague did meanwhile; a name, a place or an onderwerp that both changed is refused, and the window stays open.

**Instellingen › Taxonomieën** (M6.5, board 166; was "RTTI-uitleg"). A card with the vak (a segmented control for the sectie; a select for the
admin, who has all vakken) and "Staat voorop" (M6 decisions 54 and 86), then "Teksten voor" RTTI, OBIT or Bloom and the jaarlaag. Three cards with a row
per level, the letter above its name: the uitleg; the leeradvies for a low, middling and high score; the limits, two columns, two thumbs on a bar
of red, yellow and green. The highest level has only an uitleg (M6 decision 55). The page opens on the taxonomie that staat voorop. OBIT and Bloom show
the default texts as long as nothing is saved; RTTI shows them grey, as an example, because a rapport without RTTI texts stays as it was. Everything,
also "Staat voorop", is saved with the save bar, and only what was changed.

**Periodes** (M5 decisions 49 and 134). Instellingen › School has a card with 1 to 5. A number that cannot be chosen is
disabled with the reason as its tooltip, and the line under it says which periode is the lowest and why. Before a save to fewer it says
how many hoofdstukken and exams of earlier years stay above it. When the use cannot be read, every number can be
chosen, the line says so and the save checks it. The Periode field of the exam and PO forms and
the Periode filter show the periodes of the school; a higher one that is in use is there too.

## 5. Logo (V-12)

- **Icon:** unchanged (`assets/maatwerk-icon.svg`, traced from `icon.ico`); dark variant with a
  light outline (`maatwerk-icon-dark.svg`).
- **Wordmark:** the icon's M and W, with "AAT" and "ERK" in Archivo Black small caps (70% of the
  M's height); "ERK" slanted 20°, the same angle as the sides of Archivo Black's A, set against
  the W's tail. `maatwerk-wordmark.svg` / `-dark.svg` (outlines; no font needed).
- **Tab bar:** `maatwerk-tabbalk.svg` / `-dark.svg`: "MAATWERK" with only the M full size.
- If the app ever sets this text live, Archivo Black is OFL (allowed); bundle it, do not load it
  from Google Fonts (CSP).

## 6. Accessibility and motion

- Text contrast ≥ 4.5:1 in both themes (the token pairs above pass); never colour alone: trend
  arrows have labels, test types have the kind pill, grade pills have numbers.
- Every animation has a `prefers-reduced-motion` fallback (fade or none).
- Real `<button>`s and `<a>`s; icon-only buttons have `aria-label`; tabs use `role="tab"`;
  the divider is keyboard-operable.

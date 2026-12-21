<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# M3 design round 21: vakken, secties and the layout per category

Result of the M3 planning chat in Claude desktop (2026-12-20 and 2026-12-21). Decisions:
`PLAN.md` M3 decisions 31-56. Live canvas (private to the user; ask for a screenshot if you need
one): <https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>, page "vakken en secties (M3)".

The mocks are Design Component files like the other mocks: they do not run on their own and are
not app code. Read them for sizes, colours, states and texts; rebuild with the app's own
components and tokens, light and dark. The design spec (`docs/design/README.md`) wins over a
mock; the cards that do not change (student card, group card with histogram, toets card) follow
today's app, not the mocks, where they differ.

## Mocks in `docs/design/mocks/`

| Mock file                     | Board (canvas)        | Shows                                                                                                                                                                                                                  |
| ----------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `M3GekozenScherm.dc.html`     | 133 (overview 134)    | Leerlingen, Groepen, Toetsen per category, header D, filters (Schoolsoort and Vak radios with Alle, Soort resultaat above Eigen, Leerlingen zonder groep under Alle leerlingen), Wiskunde and Klassieke talen (Tweaks) |
| `M3CombinatieScherm.dc.html`  | 138 (board 128)       | Instellingen › Combinatievakken / -groepen for voorzitter and secretaris: variant A rows with chips, B matrix; notice after the migration; picker                                                                      |
| `M3ToetsGroepenModal.dc.html` | 137 (board 136)       | Nieuwe toets and Toets bewerken with the Groepen row; a locked group with scores; no matching groups                                                                                                                   |
| `M3VakkenScherm.dc.html`      | 118 (boards 110, 111) | Instellingen › Vakken (variant A is chosen), the vakcodetabel dialog (havo/vwo and vmbo tab with "Vak in Maatwerk"), Eigen vak (dialog A). Its `pagina: school` state is superseded by board 128                       |
| `M3SectiesScherm.dc.html`     | 119 (board 112)       | Instellingen › Secties, variant A (cards: emoji, vakken in order with code, jaarlagen and badge letter, voorzitter, secretaris, gast)                                                                                  |
| `M3VakLogin.dc.html`          | 120 (board 113)       | Login with 14 secties, variant A (144 px tiles, rows of seven), strip after the choice                                                                                                                                 |
| `M3ToetsBadges.dc.html`       | 121 (board 114)       | The badge, variant B (two halves), in every type and place                                                                                                                                                             |
| `M3VakChips.dc.html`          | 123 (board 116)       | Vakken per sectie as chips (variant A) in the observatie modal, secties in Gebruiker bewerken. Its filter column is superseded by `M3GekozenScherm`                                                                    |
| `M3VakMigratie.dc.html`       | 124 (board 117)       | The migration screen: bezig, klaar, wachten, fout                                                                                                                                                                      |
| `M3KopScherm.dc.html`         | 132 (board 131)       | The header study; variant D is chosen (legend becomes the Soort resultaat filter)                                                                                                                                      |

Boards 115/122 (student card per vak) and 125-130 (categories before the combinations) are
history on the canvas; 134 and 135 show the chosen state.

## Choices per board

| Board | Topic                        | Chosen                                                     |
| ----- | ---------------------------- | ---------------------------------------------------------- |
| 110   | Instellingen › Vakken        | A: school list, vakcodetabel in a dialog                   |
| 111   | Eigen vak                    | A: dialog                                                  |
| 112   | Secties                      | A: a card per sectie                                       |
| 113   | Login with many secties      | A: 144 px tiles, strip after the choice                    |
| 114   | Exam badge                   | B: two halves                                              |
| 115   | Student card with two vakken | B: a card per vak (now: Leerlingen per group, decision 46) |
| 116   | Choosing vakken and secties  | A: chips per sectie                                        |
| 117   | Migration screen             | as drawn                                                   |
| 128   | Combinatievakken / -groepen  | A: rows with chips; notice button "Accepteren"             |
| 131   | Header of the tabs           | D: legend becomes the filter Soort resultaat               |
| 136   | Groups per exam              | as drawn                                                   |

## Settled after the planning chat (2026-12-21)

- Board 128: variant A; the notice button is "Accepteren" (M3 decision 52).
- Wiskunde B & wiskunde D cannot be combined; the mock disables the pair (M3 decision 53).
- Badge letters of an exam in a combined category: the vakken of its chosen groups, numbered
  per category (M3 decision 54).
- No category prefix in exam names; the demo fixture drops it (M3 decision 55).
- Milestone numbers stay for now (M3 decision 56).

## Open points for the intake check

- Settled in the intake check (2026-12-21): the general rule behind M3 decision 53 is M3
  decision 61 (a fixed pair list in the catalogue plus a check on the current year's groups).
  The demo stays wiskunde-only (M3 decision 76), so Klassieke talen appears only on the canvas
  and in the `school` test fixture (M3 decision 79).

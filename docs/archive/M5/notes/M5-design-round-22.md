<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# M5 design round 22: eindtermen, leerlijn, results and the toets windows

Result of the M5 planning chat in Claude desktop (2026-12-24 and 2026-12-25). Decisions: `PLAN.md` M5
decisions 35-67. Live canvas (private to the user; ask for a screenshot if you need one):
<https://claude.ai/artifact/SXCUa2nfJcNiJGyZm6SbDE>, page "eindtermen en leerlijn (M5)".

The mocks are Design Component files like the other mocks: they do not run on their own and are not app code.
Read them for sizes, colours, states and texts; rebuild with the app's own components and tokens, light and
dark. The design spec (`docs/design/README.md`) wins over a mock. Names, scores and links in them are made up;
the domeinen and subdomeinen are those of wiskunde B vwo.

## Mocks in `docs/design/mocks/`

| Mock file                    | Board (canvas)     | Shows                                                                                                                                                                       |
| ---------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `M5EindtermenScherm.dc.html` | 141 (overview 139) | Instellingen › Eindtermen: wiskunde B and the onderbouw, usage of an onderwerp, voorzitter and docent, dialogs "Voorgestelde onderwerpen laden" and "Eigen domein" (Tweaks) |
| `M5LeerlijnScherm.dc.html`   | 142 (overview 140) | Instellingen › Doorlopende leerlijn: the grid, the onderbouw, docent, dialog "Hoofdstuk bewerken"                                                                           |
| `M5PickerScherm.dc.html`     | 147 (overview 143) | First round. Only the popover of variant A (choosing an onderwerp) still holds; the table is superseded by board 151                                                        |
| `M5BewerkScherm.dc.html`     | 153 (overview 151) | Toets bewerken: B is chosen; a new exam at step 2 (Tweak `start`), several chosen questions (Tweak `keuze`)                                                                 |
| `M5NieuwScherm.dc.html`      | 154 (overview 152) | Nieuwe toets: B is chosen, with the greyed OBIT, Bloom, Geen and Cesuur                                                                                                     |
| `M5OverzichtScherm.dc.html`  | 148 (overview 144) | Toetsoverzicht, tab Onderwerpen: A is chosen                                                                                                                                |
| `M5ProfielScherm.dc.html`    | 149 (overview 145) | Leerlingprofiel, tab Onderwerpen: A is chosen; this school year and "Alle jaren"                                                                                            |
| `M5RapportScherm.dc.html`    | 150 (overview 146) | Rapport, block Onderwerpen: B is chosen. The font and sizes only approach the Typst rapport                                                                                 |

## Choices per board

| Board | Topic                     | Chosen                                                                                   |
| ----- | ------------------------- | ---------------------------------------------------------------------------------------- |
| 139   | Instellingen › Eindtermen | A: one list that folds open, with the usage per onderwerp of B, and own domeinen (X)     |
| 140   | Doorlopende leerlijn      | A: jaarlagen by periodes                                                                 |
| 143   | Linking exam questions    | A: a column in the question table (worked out in 151)                                    |
| 144   | Toetsoverzicht            | A: table student by onderwerp; a percentage everywhere                                   |
| 145   | Leerlingprofiel           | A: bars per domein; a percentage everywhere                                              |
| 146   | Rapport                   | B: under the Scoretabel, drawn like it                                                   |
| 151   | Toets bewerken            | B: grouped per opgave, with the columns Type and Bonus / diag, 24 px between the columns |
| 152   | Nieuwe toets              | B: gegevens left, groepen right, three rows below; no Aantal vragen                      |

## Where the plan goes further than the mocks

- The number of periodes under Instellingen › School, the field Onderwerpen in Opdracht bewerken and the filters
  Onderwerp and Periode on Opdrachten have no mock: they follow the patterns that are there.
- "Bereidt voor op" of an own onderwerp (decision 47) is not drawn.
- Exams with scores, a family with a herkansing and "Alleen totaal" are not drawn in 151: today's rules hold
  (M5.7a).
- The mocks compute their numbers with their own small script. The app's numbers come from `maatwerk-grades`, after
  the stops of M5.9 and M5.10.

# Score grid: behaviour spec (Step 3b)

What the score grid does, written as testable rules. Written in Step 3b against Handsontable 14
(the reference `renderer/screens/scores.js`); since Step 3b the grid is our own
(`ui/src/components/score-grid/`, ADR-0004) driven by `ui/src/screens/scores.js`, with the logic in
`ui/src/domain/scoregrid.ts`. Source list: `docs/archive/phase-1/reference/metrics.md` section 8 (29 features);
quirks U1-U5 in `docs/archive/phase-2/reference/quirks.md`. Line numbers in the quirks refer to the reference.

Each rule has an id (`G..`) and how it is tested: **e2e** = `ui/e2e/score-grid.spec.ts`, run first
against Handsontable and then against the own grid (the grid driver `ui/e2e/grid-driver.ts` changed, one header locator moved into it, and the U-quirk pins became normal tests);
**unit** = Vitest on `ui/src/domain/scoregrid.ts` (`ui/tests/domain/scoregrid.test.ts`, golden
`scoregrid.json`); **manual** = checked by hand (listed in the 3b report).

## Context and size

- One grid per group of the exam's jaarlaag, each under an `<h3>` with the group name, all inside
  the score modal; only the grids' area scrolls, the modal header stays (`loadScoreGrid`).
- Expected size: one class of about 30 students x up to 40 questions plus up to ~10 observaties;
  several groups (cluster groups repeat a student) per modal. A replacement must stay responsive at
  4 groups x 35 rows x 60 columns. Measured in Step 3b (mock build, Chromium, 6 grids / 11,410
  cells): typing a score plus Enter takes about 14 ms; the modal opens in about 1.7 s, mostly
  loading 140 score files. Only the changed row, the summary rows and the cross-hair are redrawn.

## Layout

| Id  | Rule                                                                                                                                                                                                                                                          | Test   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| G01 | Columns: `#` (leerlingnummer), Naam, one per question, spacer, one checkbox per observatie of the exam + spacer (only if there are observaties), Totaal, Cijfer, spacer, R%, T1%, T2%, I%.                                                                    | e2e    |
| G02 | Fixed column widths (72 / 190 / 38 / 10 / 32 / 76 / 60 / 52 px, `COL_WIDTH` in `screens/scores/cells.ts`); no row headers; the grids scroll inside the modal (step 25).                                                                                       | manual |
| G03 | Question header stacks RTTI tag, points (`2p`), section and number; bonus and diag headers are tinted italic with a tooltip ("Bonusvraag", "Diagnostische vraag"); observatie header = icon, title "naam (Fn)".                                               | e2e    |
| G04 | Two summary rows at the bottom: "Gemiddelde" (questions, observatie counts, Totaal, Cijfer, RTTI; decision 29) and "Standaarddeviatie" (Totaal, Cijfer); read-only, grey.                                                                                     | e2e    |
| G05 | Sticky (step 25, board 13): the group heading (name, "<n> leerlingen · <status>"), the column headings and the # / Naam columns; a cell reached with the keyboard scrolls clear of them (`scroll-padding`). The grids are centred, each as wide as its table. | e2e    |

## Entering scores

| Id  | Rule                                                                                                                                                                                                                               | Test     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| G10 | Typing a number 0…max in a question cell saves it (number in the score file); the cell shows it with a decimal comma (`1,5`); `,` and `.` are both accepted as decimal separator.                                                  | e2e      |
| G11 | Empty input removes the score (key absent in the file; "not entered"), which is different from `0`.                                                                                                                                | e2e      |
| G12 | `N` or `n` saves `null` ("niet gemaakt") and shows `N`.                                                                                                                                                                            | e2e      |
| G13 | Numpad `.` writes `N` directly when the ". → N" checkbox is on (default), also while typing (the typed text is discarded). With the checkbox off it types a separator.                                                             | e2e      |
| G14 | Anything else (text, negative, above max) is saved as typed, shown red, and raises a persistent error naming the question and the max.                                                                                             | e2e      |
| G15 | After each change the row's Totaal (`scored / max`), Cijfer and RTTI % and both summary rows are recomputed (golden `scoregrid.json`: `recomputeRow`, `recomputeSummaryRow`).                                                      | e2e+unit |
| G16 | Row status marks the `#` cell with a bar (invalid entry red, partly entered yellow, overwritten grade accent; tooltip) and an invalid row's name red (`computeRowStatus`); the group heading counts them (`groupStatus`, step 25). | e2e      |
| G17 | Score tints (spec 4.10): max `#DFF1E5`, between `#FCF1CF`, 0 `#FBE1DE`, `N` `#EEF0F3` muted bold, invalid red with white text; bonus and diag cells italic (a faint fill when empty). The grid stays light in the dark theme.      | e2e      |
| G18 | Cijfer cells (and the average Cijfer) have the grade background scale (`gradeCellColor`); R/T1/T2/I % ≥ 80 green, ≥ 55 yellow, else red, NVT muted; the summary rows are grey.                                                     | manual   |

## Grade override (Cijfer column)

| Id   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                     | Test |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| G20  | Typing a grade 1,0–10,0 (comma or point) overrides the calculated grade, rounded to one decimal, saved as `overrides[exam] = { cijfer, berekend }`; the cell gets a blue border and a tooltip.                                                                                                                                                                                                                           | e2e  |
| G21  | Empty input removes the override; invalid input shows an error toast and keeps the old value.                                                                                                                                                                                                                                                                                                                            | e2e  |
| G22  | When the calculated grade changes after an override, the cell is marked stale (warning); right-click offers "Berekend cijfer herstellen" and "Waarschuwing negeren".                                                                                                                                                                                                                                                     | e2e  |
| G22a | Hovering an overridden grade shows the calculated grade in a tooltip of the app, not of the browser; it does not take the focus, goes while the menu is open and with the overwritten grade (also when that changes under the pointer). A screen reader gets the same text as the description of the cell. The cell selected with the keyboard shows it too (M6.1), until the pointer moves or another cell is selected. | e2e  |

## Observaties

| Id  | Rule                                                                                                                                                           | Test                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| G30 | Observatie cells are checkboxes; one click toggles, even when the cell was not selected; saved per student.                                                    | e2e                   |
| G31 | On a selected observatie cell `1` checks and `0` unchecks; other printable keys do nothing (today they open the text editor, U19).                             | e2e (U19 fixed in 3b) |
| G32 | `F1`…`Fn` toggle the n-th observatie of the current student from any cell of the row, without moving, also while a score is being typed (the edit stays open). | e2e                   |
| G33 | Pasting into observatie cells saves them (`1`/`true`/`x` check, `0`/`false`/empty uncheck; fix U4).                                                            | e2e                   |

## Keyboard

| Id  | Rule                                                                                                                                                                                              | Test |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| G40 | Arrow keys move the selection; typing starts editing the selected cell; Escape cancels an edit.                                                                                                   | e2e  |
| G41 | Enter / NumpadEnter / Numpad `*`: commit and move to the next editable cell (questions, then observaties); after the row's last one, to the next student's first empty question (or same column). | e2e  |
| G42 | In the Cijfer column Enter commits and moves to the next student's grade.                                                                                                                         | e2e  |
| G43 | Numpad `/`: previous editable cell. Numpad `-` / `+`: previous / next student, at the first empty question (or same column).                                                                      | e2e  |
| G44 | Home / End: first / last question; from the first/last question to the observatie block and back.                                                                                                 | e2e  |
| G45 | Tab: next question, then observaties, then the next student's first question; stops after the last student. Shift+Tab: previous one (new).                                                        | e2e  |
| G46 | Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) undo / redo the app's history (see G50). Fixes U1 (user decided 2026-10-27: app history).                                                                      | e2e  |

## Undo, saving, colleagues

| Id  | Rule                                                                                                                                                                                                                                                                                                                                                                                                            | Test   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| G50 | The ↶/↷ buttons undo/redo scores, observaties and grade overrides (50 steps); an entry whose cell a colleague changed in the meantime is skipped with a toast.                                                                                                                                                                                                                                                  | e2e    |
| G51 | Every change is saved per cell right away (CAS write of the student's score file); scores another teacher saved in the meantime are kept.                                                                                                                                                                                                                                                                       | e2e    |
| G52 | Fast entry never loses a value: changes made while an earlier save is in flight are queued and saved in order (fix U2).                                                                                                                                                                                                                                                                                         | e2e    |
| G53 | A failed save shows a persistent error (U3, fixed in 3a). The new grid marks the cell as not saved and retries it when it is typed again, even with the same value (review 3a n7).                                                                                                                                                                                                                              | e2e    |
| G54 | Copy (Ctrl+C) copies the selected range as tab-separated text with the displayed values; paste (Ctrl+V) of a rectangular range fills cells from the selection and saves each like typing; a selection that is a whole multiple of the block is filled by repeating it (one value into a range). Cut (Ctrl+X, F-03) copies the range, then empties it as Delete does. One paste, cut or Delete is one undo step. | e2e    |
| G55 | A colleague's change to a shown student updates the row in place (not the cell being edited or one with a save in flight) and flashes the changed cells for 2 s in the colleague's colour.                                                                                                                                                                                                                      | e2e    |
| G56 | Colleagues' cursors are drawn over their cell with a coloured border and name flag; their badges appear in the modal header.                                                                                                                                                                                                                                                                                    | manual |
| G57 | A colleague's change of the N-term or of a value of the norm updates the field and all rows in place; another cijferbepaling or number of marks and other exam/group/student changes show a blocking reload notice.                                                                                                                                                                                             | e2e    |
| G58 | The selected row and column are highlighted (cross-hair).                                                                                                                                                                                                                                                                                                                                                       | manual |

## Own grid (Step 3b)

Behaviour the own grid adds or defines where Handsontable had its own defaults.

| Id  | Rule                                                                                                                                                                                                                                       | Test   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| G59 | Delete / Backspace clear the selected question and Cijfer cells (as Handsontable did); observaties stay as they are.                                                                                                                       | e2e    |
| G60 | A range is selected with Shift+click, Shift+arrows or by dragging; Ctrl+A selects the whole grid. Paste selects the pasted block. Reaching a grid with Tab selects its first cell; only the focused grid shows a strong cursor.            | e2e    |
| G61 | F2 (when the exam has fewer than two observaties; otherwise F2 toggles observatie 2, G32) or a double-click edits the cell's current value; typing replaces it. While typing, arrows commit and move; after F2, Left/Right move the caret. | manual |
| G62 | Clicking outside the grid commits an open edit; Escape cancels it and stays inside the score modal. Ctrl+Z inside an open edit undoes the typing, not the app history.                                                                     | e2e    |
| G63 | The ↶/↷ buttons are disabled while their history is empty (U1).                                                                                                                                                                            | manual |
| G64 | Footer (step 25): the colour legend and the save status ("● Alles opgeslagen", "Opslaan…", "● n scores niet opgeslagen" after a failed save; a conflict is reported by the reload notice).                                                 | e2e    |
| G65 | The **?** in the header shows the shortcuts and the colour explanation on hover, keyboard focus or a click; a second click, Escape or a click elsewhere closes it.                                                                         | e2e    |

## Two marks, taxonomieën and a student in two groepen (M6.3)

A toets with RTTI, the N-term and one mark has none of the first six: its screen, files and CSV are those of before.

| Id  | Rule                                                                                                                                                                                                                                                | Test     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| G70 | Two marks: a Cijfer column per mark that a student of the groep has, the lower level first. A cell of a student without that mark is empty and takes no input, typed or pasted.                                                                     | e2e+unit |
| G71 | Overwriting, restoring, stale and undo go per mark. The other mark stays, also when a colleague saved it meanwhile. A grade of when there was one mark counts for both; when one is changed it is written for the other as it was (M6 decision 79). | e2e+unit |
| G72 | The level columns are those of the taxonomie of the toets; Geen has none.                                                                                                                                                                           | e2e+unit |
| G73 | One field of the norm stands in the header; Cesuur and two marks have a button that opens a bar. A value is written into the newest version of the exam; the grades take it only when the save succeeded. Buttons, typing and the arrow keys save.  | e2e      |
| G74 | When a colleague chose another cijferbepaling or number of marks meanwhile, a value is not written: a conflict.                                                                                                                                     | unit     |
| G75 | The CSV has a column per mark ("Cijfer havo"), the same columns for every groep, and the levels of the taxonomie.                                                                                                                                   | e2e+unit |
| G76 | The rows of a student in two groepen always show and use the same scores, observaties and overwritten grades: typing, paste, undo and redo from either row, unsaved marks and a colleague's change (M6 decision 90).                                | e2e      |

Not reproduced (Handsontable details): fill handle, column resizing, context menu except G22,
Handsontable's own undo, the `aria-hidden` workaround on its textarea. A fill handle would be new
behaviour.

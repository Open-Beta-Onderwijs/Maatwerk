// SPDX-License-Identifier: AGPL-3.0-or-later

// The score grid's keyboard (docs/specs/score-grid.md): Enter and the numpad keys, Tab through
// the editable cells, F-keys for the observaties, Home/End. Moved out of group-grid.ts (review
// 25 n2). Runs before the grid's own handling (arrows, typing, Escape, F2, Delete).

import type {
  CellChange,
  CellValue,
  KeyContext,
  ScoreGrid,
} from '../../components/score-grid/score-grid';
import type { GridData } from '../../domain/scoregrid';
import type { GridLayout } from './cells';

/** What the keys read and do in the group grid. */
export interface GridKeys {
  layout: Pick<
    GridLayout,
    | 'O'
    | 'firstQCol'
    | 'lastQCol'
    | 'obsStart'
    | 'lastObsCol'
    | 'gradeCols'
    | 'summaryIdx'
    | 'lastDataRow'
  >;
  gridData: GridData;
  /** The question columns, then the observaties: Enter and Tab walk them. */
  editableCols: number[];
  qCol(col: number): boolean;
  obsCol(col: number): boolean;
  /** The first empty question column of a row, or null when all are filled. */
  firstEmptyQ(row: number): number | null;
  goTo(row: number, col: number | undefined): void;
  setObs(row: number, obsIdx: number, checked: boolean): void;
  onGridChange(changes: CellChange[]): void;
  /** The numpad dot writes N (a setting of the score modal). */
  numpadDotIsN(): boolean;
  /** The grid (made after the handler). */
  grid(): Pick<ScoreGrid, 'cancelEditing' | 'finishEditing'>;
}

/** The grid's onKeyDown: true when the key was handled here. */
export function gridKeyHandler(k: GridKeys): (event: KeyboardEvent, ctx: KeyContext) => boolean {
  const { O, firstQCol, lastQCol, obsStart, lastObsCol, gradeCols, summaryIdx, lastDataRow } =
    k.layout;
  const { gridData, editableCols, qCol, obsCol, firstEmptyQ, goTo, setObs, onGridChange } = k;
  const firstDataRow = 0;
  return function onKeyDown(event: KeyboardEvent, { row, col, editing }: KeyContext): boolean {
    if (row >= summaryIdx) return false;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
      return true;
    };

    // Numpad dot → write N directly into the question cell (also while typing, which
    // discards the typed value).
    if (event.code === 'NumpadDecimal' && k.numpadDotIsN() && qCol(col)) {
      if (editing) k.grid().cancelEditing();
      onGridChange([{ row, col, oldValue: gridData[row]![col] as CellValue, newValue: 'N' }]);
      return handled();
    }

    // Enter / Numpad Enter / multiply → confirm the edit + the next editable cell.
    if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'NumpadMultiply') {
      if (editing) k.grid().finishEditing();
      if (gradeCols.includes(col)) {
        // Cijfer: confirm and go to the next student's grade.
        if (row < lastDataRow) goTo(row + 1, col);
        return handled();
      }
      const pos = editableCols.indexOf(col);
      if (pos !== editableCols.length - 1) {
        goTo(row, editableCols[pos + 1]);
      } else if (row < lastDataRow) {
        // Last editable cell, next student exists: first empty question or the same column.
        goTo(row + 1, firstEmptyQ(row + 1) ?? col);
      }
      return handled();
    }

    // Tab → next question, then the observaties, then the next student's first question;
    // stops after the last student. Shift+Tab: the previous one.
    if (event.key === 'Tab' && (qCol(col) || obsCol(col))) {
      if (editing) k.grid().finishEditing();
      const pos = editableCols.indexOf(col);
      if (event.shiftKey) {
        if (pos > 0) goTo(row, editableCols[pos - 1]);
      } else if (pos < editableCols.length - 1) {
        goTo(row, editableCols[pos + 1]);
      } else if (row < lastDataRow) {
        goTo(row + 1, firstQCol);
      }
      return handled();
    }

    // F1, F2, … → toggle observatie 1, 2, … of this student, without moving the selection
    // or closing an open editor (as the reference).
    const fKey = /^F(\d{1,2})$/.exec(event.key);
    if (fKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      const obsIdx = Number(fKey[1]) - 1;
      if (obsIdx >= O) return false;
      setObs(row, obsIdx, gridData[row]![obsStart + obsIdx] !== true);
      return handled();
    }

    // The keys below only apply when not typing in a cell.
    if (editing) return false;

    // Numpad divide → previous editable cell.
    if (event.code === 'NumpadDivide') {
      const pos = editableCols.indexOf(col);
      if (pos > 0) goTo(row, editableCols[pos - 1]);
      return handled();
    }

    // Numpad minus / plus → previous / next student (first empty question, or the same col).
    if (event.code === 'NumpadSubtract' || event.code === 'NumpadAdd') {
      const targetRow = event.code === 'NumpadAdd' ? row + 1 : row - 1;
      if (targetRow >= firstDataRow && targetRow <= lastDataRow) {
        goTo(targetRow, firstEmptyQ(targetRow) ?? col);
      }
      return handled();
    }

    if (event.key === 'Home') {
      if (qCol(col)) goTo(row, firstQCol);
      else if (obsCol(col)) goTo(row, col === obsStart ? firstQCol : obsStart);
      return handled();
    }

    if (event.key === 'End') {
      if (qCol(col)) goTo(row, col === lastQCol && O > 0 ? lastObsCol : lastQCol);
      else if (obsCol(col)) goTo(row, lastObsCol);
      return handled();
    }

    // Observatie cells: 0 unchecks, 1 checks (other printable keys do nothing).
    if (obsCol(col) && (event.key === '0' || event.key === '1')) {
      setObs(row, col - obsStart, event.key === '1');
      return handled();
    }

    return false;
  };
}

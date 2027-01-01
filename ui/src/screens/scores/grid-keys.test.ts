// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';
import type { GridData } from '../../domain/scoregrid';
import { gridKeyHandler, type GridKeys } from './grid-keys';

// Columns: 0-1 name, 2-4 questions, 5-6 observaties, 7 Cijfer. Rows 0-2 students, 3 summary.
function setup(over: Partial<GridKeys> = {}) {
  const moves: [number, number | undefined][] = [];
  const k: GridKeys = {
    layout: {
      O: 2,
      firstQCol: 2,
      lastQCol: 4,
      obsStart: 5,
      lastObsCol: 6,
      gradeCols: [7],
      summaryIdx: 3,
      lastDataRow: 2,
    },
    gridData: [
      [null, null, 1, null, 2, false, true, null],
      [null, null, null, null, null, false, false, null],
      [null, null, 1, 1, 1, false, false, null],
    ] as unknown as GridData,
    editableCols: [2, 3, 4, 5, 6],
    qCol: (c) => c >= 2 && c <= 4,
    obsCol: (c) => c === 5 || c === 6,
    firstEmptyQ: (row) => (row === 0 ? 3 : row === 1 ? 2 : null),
    goTo: (row, col) => moves.push([row, col]),
    setObs: vi.fn(),
    onGridChange: vi.fn(),
    numpadDotIsN: () => true,
    grid: () => ({ cancelEditing: vi.fn(), finishEditing: vi.fn() }),
    ...over,
  };
  const onKey = gridKeyHandler(k);
  const press = (key: string, row: number, col: number, opts: Partial<KeyboardEvent> = {}) =>
    onKey(
      {
        key,
        code: opts.code ?? key,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        preventDefault() {},
        stopPropagation() {},
        ...opts,
      } as KeyboardEvent,
      { row, col, editing: false } as Parameters<typeof onKey>[1],
    );
  return { k, press, moves };
}

describe('score grid keys (review 25 n2: grid-keys.ts)', () => {
  it('Enter walks the editable cells, then the next student at the first empty question', () => {
    const { press, moves } = setup();
    expect(press('Enter', 0, 4)).toBe(true);
    expect(press('Enter', 0, 6)).toBe(true);
    expect(press('Enter', 2, 7)).toBe(true); // Cijfer on the last student: stays
    expect(moves).toEqual([
      [0, 5],
      [1, 2],
    ]);
  });

  it('Tab wraps to the next student; Shift+Tab goes back; the last cell stops', () => {
    const { press, moves } = setup();
    press('Tab', 0, 6);
    press('Tab', 1, 3, { shiftKey: true });
    press('Tab', 2, 6);
    expect(moves).toEqual([
      [1, 2],
      [1, 2],
    ]);
  });

  it('F2 toggles observatie 2; an F-key past the observaties is not handled', () => {
    const { k, press } = setup();
    expect(press('F2', 0, 3)).toBe(true);
    expect(k.setObs).toHaveBeenCalledWith(0, 1, false);
    expect(press('F3', 0, 3)).toBe(false);
  });

  it('the numpad dot writes N in a question cell, only when the setting is on', () => {
    const on = setup();
    expect(on.press('.', 1, 3, { code: 'NumpadDecimal' })).toBe(true);
    expect(on.k.onGridChange).toHaveBeenCalledWith([
      { row: 1, col: 3, oldValue: null, newValue: 'N' },
    ]);
    const off = setup({ numpadDotIsN: () => false });
    expect(off.press('.', 1, 3, { code: 'NumpadDecimal' })).toBe(false);
  });

  it('Home and End jump within the questions and the observaties; the summary row is left alone', () => {
    const { press, moves } = setup();
    press('Home', 0, 4);
    press('End', 0, 2);
    press('End', 0, 4);
    press('Home', 0, 5);
    expect(moves).toEqual([
      [0, 2],
      [0, 4],
      [0, 6],
      [0, 2],
    ]);
    expect(press('Enter', 3, 2)).toBe(false);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { cellLabel, genGrid, genTable, insertMath, insertSymbol, withIndent } from './insert';

function view(doc: string, cursor = doc.length): EditorView {
  return new EditorView({ state: EditorState.create({ doc, selection: { anchor: cursor } }) });
}

describe('toolbar inserts', () => {
  it('labels table cells like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27].map(cellLabel)).toEqual(['A', 'B', 'Z', 'AA', 'AB']);
  });

  it('builds a table of cols x rows', () => {
    expect(genTable(2, 2)).toBe(
      [
        'table(',
        '  columns: (1fr,) * 2,',
        '  align: center,',
        '  fill: (x, y) => if calc.odd(y) { luma(240) } else { white },',
        '  [A], [B],',
        '  [C], [D],',
        ')',
      ].join('\n'),
    );
  });

  it('builds a grid of fractions', () => {
    expect(genGrid([1, 2])).toBe(
      '#grid(\n  columns: (1fr, 2fr),\n  gutter: 1em,\n  [#lorem(20)],\n  [#lorem(20)],\n)',
    );
  });

  it("indents a snippet like the cursor's line", () => {
    expect(withIndent(view('  x'), 'a\nb')).toBe('a\n  b');
    expect(withIndent(view('x'), 'a\nb')).toBe('a\nb');
  });

  it('wraps math and symbols in $…$ only outside math', () => {
    const outside = view('// kost $5\n');
    insertMath(outside, 'x^2');
    expect(outside.state.doc.toString()).toBe('// kost $5\n$x^2$');
    const inside = view('$a + $', 5);
    insertMath(inside, 'x^2');
    expect(inside.state.doc.toString()).toBe('$a + x^2$');
    const sym = view('$a$ ');
    insertSymbol(sym, 'sym.NN');
    expect(sym.state.doc.toString()).toBe('$a$ #sym.NN');
  });
});

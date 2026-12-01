// SPDX-License-Identifier: AGPL-3.0-or-later

// Wrapped parts of a line start under its text, plus 2 extra columns so they read as a
// continuation (split from editor-init.js in step 44b). Hanging indent: the line gets padding
// for the whole indent and a negative text-indent of the same size, so only its first row
// starts at the left edge (6px is CodeMirror's own .cm-line padding). CodeMirror applies the
// style through the CSSOM (`style.cssText`), which the strict CSP allows.

import { type DecorationSet, Decoration, type EditorView, ViewPlugin } from '@codemirror/view';
import { RangeSetBuilder, countColumn } from '@codemirror/state';

const WRAP_EXTRA_COLS = 2;
const decos = new Map<number, Decoration>();

function decoFor(cols: number): Decoration {
  let deco = decos.get(cols);
  if (!deco) {
    deco = Decoration.line({
      attributes: { style: `padding-left: calc(6px + ${cols}ch); text-indent: -${cols}ch` },
    });
    decos.set(cols, deco);
  }
  return deco;
}

function build(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const { doc, tabSize } = view.state;
  let lastLine = 0;
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = doc.lineAt(pos);
      pos = line.to + 1;
      if (line.number <= lastLine) continue;
      lastLine = line.number;
      const indent = /^[ \t]*/.exec(line.text)?.[0] ?? '';
      builder.add(line.from, line.from, decoFor(countColumn(indent, tabSize) + WRAP_EXTRA_COLS));
    }
  }
  return builder.finish();
}

export const wrapIndent = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: { docChanged: boolean; viewportChanged: boolean; view: EditorView }) {
      if (update.docChanged || update.viewportChanged) this.decorations = build(update.view);
    }
  },
  { decorations: (v) => v.decorations },
);

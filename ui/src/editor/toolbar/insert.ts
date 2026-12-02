// SPDX-License-Identifier: AGPL-3.0-or-later

// What the toolbar inserts into the text (split from editor-init.js in step 44b): markup
// around the selection, math, content blocks, opgaven, tables, grids and figures.

import type { EditorView } from '@codemirror/view';
import { inMathAt } from '../typst-language';

export function insertAtCursor(v: EditorView, text: string): void {
  const { from, to } = v.state.selection.main;
  v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
  v.focus();
}

/** `before` and `after` around the selection; without one, the cursor between them. */
export function wrapSelection(v: EditorView, before: string, after: string): void {
  const { from, to } = v.state.selection.main;
  const selected = v.state.sliceDoc(from, to);
  const insert = before + selected + after;
  const anchor = selected ? from + insert.length : from + before.length;
  v.dispatch({ changes: { from, to, insert }, selection: { anchor } });
  v.focus();
}

/** `#fn[selection]` (`#fn[…]` without one), the cursor after it. */
export function wrapWithFunction(v: EditorView, fn: string): void {
  const { from, to } = v.state.selection.main;
  insertAtCursor(v, `#${fn}[${v.state.sliceDoc(from, to) || '…'}]`);
}

/** True when the cursor is inside $…$ (as the syntax colouring reads it). */
export function isCursorInMath(v: EditorView): boolean {
  return inMathAt(v.state.doc.toString(), v.state.selection.main.head);
}

/** A math snippet: as is inside $…$, else wrapped in $…$; the cursor after it. */
export function insertMath(v: EditorView, snippet: string): void {
  insertAtCursor(v, isCursorInMath(v) ? snippet : `$${snippet}$`);
}

/** A symbol: `NN` inside math, `#sym.NN` outside. */
export function insertSymbol(v: EditorView, typst: string): void {
  insertAtCursor(v, isCursorInMath(v) ? typst.replace(/^sym\./, '') : `#${typst}`);
}

/** Inserts `prefix` at the start of the cursor's line (lists). */
export function prefixLine(v: EditorView, prefix: string): void {
  const line = v.state.doc.lineAt(v.state.selection.main.from);
  v.dispatch({ changes: { from: line.from, to: line.from, insert: prefix } });
  v.focus();
}

/**
 * Labels in the document (<naam>; Typst allows letters, digits, _ - : and . in them, e.g.
 * <eq:energie>), without the internal <__maatwerk_…> markers.
 */
export function extractLabels(v: EditorView): string[] {
  const matches = v.state.doc.toString().matchAll(/<([\p{L}\p{N}_][\p{L}\p{N}_:.-]*)>/gu);
  return [...new Set([...matches].map((m) => m[1] ?? ''))].filter((l) => l && !l.startsWith('__'));
}

/** A multi-line snippet indented like the cursor's line. */
export function withIndent(v: EditorView, snippet: string): string {
  const line = v.state.doc.lineAt(v.state.selection.main.from);
  const indent = /^(\s*)/.exec(line.text)?.[1] ?? '';
  if (!indent) return snippet;
  return snippet
    .split('\n')
    .map((l, i) => (i === 0 ? l : indent + l))
    .join('\n');
}

/** Inserts `snippet` with `placeholder` in it selected, to be typed over. */
export function insertSelecting(v: EditorView, snippet: string, placeholder: string): void {
  const text = withIndent(v, snippet);
  const { from, to } = v.state.selection.main;
  const at = from + text.indexOf(placeholder);
  v.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: at, head: at + placeholder.length },
    scrollIntoView: true,
  });
  v.focus();
}

// ── Content blocks and opgaven ────────────────────────────────────────────────

export const CONTENT_BLOCKS = {
  formule: [
    '#formule_blok(name: "Formule van Einstein")[',
    '  Volgens Einstein zijn massa en energie uitwisselbaar:',
    '  #align(center)[$E = m dot c^2$]',
    '  Energie $E$ in J;\\',
    '  Massa $m$ in kg;\\',
    '  Lichtsnelheid $c$ in m/s.',
    ']',
  ].join('\n'),
  voorbeeld: '#voorbeeld_blok(name: "Lorem ipsum")[\n  #lorem(20)\n]',
  context: '#context_blok(name: "Lorem ipsum")[\n  #lorem(20)\n]',
  belangrijk: '#belangrijk_blok[\n  #lorem(20)\n]',
};

export function insertContentBlock(v: EditorView, kind: keyof typeof CONTENT_BLOCKS): void {
  insertAtCursor(v, withIndent(v, CONTENT_BLOCKS[kind]));
}

// Exercises are free content in #opgave[…]; only the questions are marked with #vraag(…)[…]
// (see lib.typ). Both are inserted at the cursor; the placeholder to type over is selected.
export const OPGAVE_SNIPPET = [
  '#opgave(titel: "Titel van de opgave")[',
  '  Inleidende tekst van de opgave.',
  '',
  '  #vraag(punten: 1, antwoord: [Het antwoord.])[De vraag.]',
  ']',
].join('\n');

export const VRAAG_SNIPPET = '#vraag(punten: 1, antwoord: [Het antwoord.])[De vraag.]';

// ── Tables and grids ──────────────────────────────────────────────────────────

/** A, B, …, Z, AA, AB, …: the placeholder of table cell `i`. */
export function cellLabel(i: number): string {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (i < 26) return alpha[i]!;
  return alpha[Math.floor(i / 26) - 1]! + alpha[i % 26]!;
}

export function genTable(cols: number, rows: number): string {
  const rowLines = Array.from({ length: rows }, (_, r) => {
    const cells = Array.from({ length: cols }, (_, c) => `[${cellLabel(r * cols + c)}]`);
    return `  ${cells.join(', ')},`;
  });
  return [
    'table(',
    `  columns: (1fr,) * ${cols},`,
    '  align: center,',
    '  fill: (x, y) => if calc.odd(y) { luma(240) } else { white },',
    ...rowLines,
    ')',
  ].join('\n');
}

export const GRID_PRESETS = [
  { label: '50 – 50', cols: [1, 1] },
  { label: '33 – 33 – 33', cols: [1, 1, 1] },
  { label: '33 – 67', cols: [1, 2] },
  { label: '67 – 33', cols: [2, 1] },
  { label: '25 – 25 – 25 – 25', cols: [1, 1, 1, 1] },
  { label: '50 – 25 – 25', cols: [2, 1, 1] },
  { label: '25 – 50 – 25', cols: [1, 2, 1] },
  { label: '25 – 25 – 50', cols: [1, 1, 2] },
  { label: '75 – 25', cols: [3, 1] },
  { label: '25 – 75', cols: [1, 3] },
];

const LOREM = '#lorem(20)';

export function genGrid(cols: readonly number[]): string {
  const colDef = cols.map((c) => `${c}fr`).join(', ');
  const cells = cols.map(() => `  [${LOREM}]`).join(',\n');
  return `#grid(\n  columns: (${colDef}),\n  gutter: 1em,\n${cells},\n)`;
}

// ── Figures ───────────────────────────────────────────────────────────────────

export const FIGURE_CAPTION = 'Onderschrift hier';

/** Label for a new figure: `name` made a valid label, unique within the document. */
export function figureLabel(v: EditorView, name: string): string {
  let base = name.replace(/[^A-Za-z0-9_-]/g, '-');
  if (!/^[A-Za-z]/.test(base)) base = 'fig-' + base;
  const used = new Set(extractLabels(v));
  let label = base;
  for (let n = 2; used.has(label); n++) label = `${base}-${n}`;
  return label;
}

/**
 * Inserts #figure(body, caption: […]) <label> at the cursor, with the placeholder caption
 * selected so it can be typed over.
 */
export function insertCaptioned(v: EditorView, body: string, label: string): void {
  insertSelecting(
    v,
    `#figure(\n  ${body.replace(/\n/g, '\n  ')},\n  caption: [${FIGURE_CAPTION}],\n) <${label}>`,
    FIGURE_CAPTION,
  );
}

export function insertFigure(v: EditorView, file: string, name: string): void {
  insertCaptioned(v, `image("${file}", width: 80%)`, figureLabel(v, name));
}

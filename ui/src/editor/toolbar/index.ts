// SPDX-License-Identifier: AGPL-3.0-or-later

// The editor toolbar (split from editor-init.js in step 44b): buttons with `data-action` run an
// action on the view, buttons with `data-popup` open a popup.

import type { EditorView } from '@codemirror/view';
import { editor } from '../files';
import { showFigureMenu } from './figures';
import {
  OPGAVE_SNIPPET,
  VRAAG_SNIPPET,
  insertAtCursor,
  insertContentBlock,
  insertMath,
  insertSelecting,
  prefixLine,
  wrapSelection,
  wrapWithFunction,
} from './insert';
import {
  buildGridPicker,
  buildReferencePanel,
  buildSymbolPanel,
  buildTablePicker,
  closeActivePopup,
  isOpen,
  openPopup,
} from './popups';
import { SYMBOLS } from './symbols';

type Action = (v: EditorView) => void;

const wrapIn =
  (fn: string): Action =>
  (v) =>
    wrapWithFunction(v, fn);
const math =
  (snippet: string): Action =>
  (v) =>
    insertMath(v, snippet);

const ACTIONS: Record<string, Action> = {
  // Content blocks
  'blok-formule': (v) => insertContentBlock(v, 'formule'),
  'blok-voorbeeld': (v) => insertContentBlock(v, 'voorbeeld'),
  'blok-context': (v) => insertContentBlock(v, 'context'),
  'blok-belangrijk': (v) => insertContentBlock(v, 'belangrijk'),

  // Opgaven
  'opgave-add': (v) => insertSelecting(v, OPGAVE_SNIPPET, 'Titel van de opgave'),
  'vraag-add': (v) => insertSelecting(v, VRAAG_SNIPPET, 'De vraag.'),

  // Text
  bold: (v) => wrapSelection(v, '*', '*'),
  italic: (v) => wrapSelection(v, '_', '_'),
  underline: wrapIn('underline'),
  overline: wrapIn('overline'),
  strike: wrapIn('strike'),
  highlight: wrapIn('highlight'),
  lower: wrapIn('lower'),
  upper: wrapIn('upper'),
  smallcaps: wrapIn('smallcaps'),
  sub: wrapIn('sub'),
  super: wrapIn('super'),
  quote: wrapIn('quote'),

  // Structure
  list: (v) => prefixLine(v, '- '),
  enumerate: (v) => prefixLine(v, '+ '),
  math: (v) => wrapSelection(v, '$', '$'),
  codeblock: (v) => {
    const { from, to } = v.state.selection.main;
    const insert = '```\n' + v.state.sliceDoc(from, to) + '\n```';
    v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + 4 } });
    v.focus();
  },

  // Math elements
  'math-accent': math('accent(x, hat)'),
  'math-binom': math('binom(n, k)'),
  'math-cancel': math('cancel(x)'),
  'math-cases': math('cases(a "als" x > 0, b "anders")'),
  'math-numeq': (v) => insertAtCursor(v, '$ x = y $ <eq1>'),
  'math-frac': math('frac(a, b)'),
  'math-lr': math('lr([x])'),
  'math-mat': math('mat(a, b; c, d)'),
  'math-primes': math("x'"),
  'math-root': math('root(n, x)'),
  'math-sizes': math('display(x)'),
  'math-op': math('op("sin")'),
  'math-variants': math('bb(A)'),
  'math-vec': math('vec(a, b)'),
};

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
}

/** Builds the fixed panels and handles every toolbar click; called once. */
export function wireToolbar(): void {
  buildSymbolPanel(byId('popup-sym-letterlike'), SYMBOLS.letterlike);
  buildSymbolPanel(byId('popup-sym-math'), SYMBOLS.math);
  buildSymbolPanel(byId('popup-sym-misc'), SYMBOLS.misc);
  buildSymbolPanel(byId('popup-sym-emoji'), SYMBOLS.emoji);
  buildTablePicker(byId('popup-tabel'));
  buildGridPicker(byId('popup-grid'));

  byId('editor-toolbar').addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!btn) return;
    e.stopPropagation();
    const action = btn.dataset.action ?? '';

    // The figure popup lists the opdracht's images: rebuilt on every open.
    if (action === 'figure') {
      if (isOpen(byId('popup-figure'))) closeActivePopup();
      else void showFigureMenu();
      return;
    }
    // The reference popup lists the document's labels: rebuilt on every open.
    if (action === 'reference') {
      const popup = byId('popup-reference');
      buildReferencePanel(popup);
      openPopup(btn, popup);
      return;
    }
    const popupId = btn.dataset.popup;
    if (popupId) {
      const popup = document.getElementById(popupId);
      if (popup) openPopup(btn, popup);
      return;
    }
    // Direct actions, also buttons inside an open popup.
    const run = ACTIONS[action];
    if (run && editor.view) {
      run(editor.view);
      closeActivePopup();
    }
  });
}

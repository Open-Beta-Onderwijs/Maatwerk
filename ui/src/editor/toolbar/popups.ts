// SPDX-License-Identifier: AGPL-3.0-or-later

// The toolbar's popups (split from editor-init.js in step 44b): one open at a time, below its
// button, closed by a click outside. The symbol, reference, table and grid panels.

import { editor } from '../files';
import {
  GRID_PRESETS,
  extractLabels,
  figureLabel,
  genGrid,
  genTable,
  insertAtCursor,
  insertCaptioned,
  insertSymbol,
  withIndent,
} from './insert';
import type { ToolbarSymbol } from './symbols';

const EDGE_GAP = 4;

let activePopup: HTMLElement | null = null;
let dismiss: ((e: MouseEvent) => void) | null = null;

export function isOpen(popup: HTMLElement): boolean {
  return activePopup === popup;
}

export function closeActivePopup(): void {
  if (activePopup) {
    activePopup.style.display = 'none';
    activePopup = null;
  }
  if (dismiss) {
    document.removeEventListener('mousedown', dismiss);
    dismiss = null;
  }
}

/** Opens `popup` below `trigger` (a second click closes it). */
export function openPopup(trigger: HTMLElement, popup: HTMLElement): void {
  if (activePopup === popup) {
    closeActivePopup();
    return;
  }
  // A button inside an open menu positions under the menu's own toolbar button.
  const menu = trigger.closest('.tb-popup');
  const anchor = menu
    ? (document.querySelector<HTMLElement>(`#editor-toolbar [data-popup="${menu.id}"]`) ?? trigger)
    : trigger;
  closeActivePopup();

  const toolbar = document.getElementById('editor-toolbar');
  if (!toolbar) return;
  const triggerRect = anchor.getBoundingClientRect();
  const toolbarRect = toolbar.getBoundingClientRect();
  const left = triggerRect.left - toolbarRect.left;
  popup.style.display = '';
  popup.style.left = `${left}px`;
  popup.style.top = `${triggerRect.bottom - toolbarRect.top}px`;
  // Not off the right edge.
  if (left + popup.offsetWidth > toolbar.offsetWidth - EDGE_GAP) {
    popup.style.left = `${Math.max(0, toolbar.offsetWidth - popup.offsetWidth - EDGE_GAP)}px`;
  }

  activePopup = popup;
  // After this click: it would close the popup at once.
  setTimeout(() => {
    dismiss = (e) => {
      const target = e.target as Node;
      if (!popup.contains(target) && !anchor.contains(target)) closeActivePopup();
    };
    document.addEventListener('mousedown', dismiss);
  }, 0);
}

function searchInput(): HTMLInputElement {
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Zoeken…';
  search.className = 'tb-symbol-search';
  return search;
}

/** Built once: a searchable grid of symbols; the name shows on hover. */
export function buildSymbolPanel(popup: HTMLElement, symbols: readonly ToolbarSymbol[]): void {
  if (popup.dataset.built) return;
  popup.dataset.built = '1';
  popup.classList.add('tb-symbol-panel');
  const search = searchInput();
  const grid = document.createElement('div');
  grid.className = 'tb-symbol-grid';
  const hint = document.createElement('div');
  hint.className = 'tb-symbol-hint';
  popup.replaceChildren(search, grid, hint);

  const render = (list: readonly ToolbarSymbol[]) => {
    grid.replaceChildren(
      ...list.map((sym) => {
        const btn = document.createElement('button');
        btn.className = 'tb-symbol-btn';
        btn.textContent = sym.char;
        btn.addEventListener('mouseenter', () => (hint.textContent = `${sym.name} — ${sym.typst}`));
        btn.addEventListener('mouseleave', () => (hint.textContent = ''));
        btn.addEventListener('click', () => {
          if (editor.view) insertSymbol(editor.view, sym.typst);
          closeActivePopup();
        });
        return btn;
      }),
    );
  };
  render(symbols);
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    render(q ? symbols.filter((s) => s.name.includes(q) || s.typst.includes(q)) : symbols);
  });
}

/** Rebuilt on every open: the labels in the document, as @label. */
export function buildReferencePanel(popup: HTMLElement): void {
  const view = editor.view;
  const list = popup.querySelector<HTMLElement>('#ref-list');
  if (!view || !list) return;
  popup.querySelector('.tb-symbol-search')?.remove();
  list.replaceChildren();
  const labels = extractLabels(view);
  if (labels.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tb-ref-empty';
    empty.textContent = 'Geen verwijzingen gevonden in dit document.';
    list.appendChild(empty);
    return;
  }
  const search = searchInput();
  search.style.marginBottom = '4px';
  popup.querySelector('.tb-ref-panel')?.insertBefore(search, list);

  const render = (shown: readonly string[]) => {
    list.replaceChildren(
      ...shown.map((label) => {
        const btn = document.createElement('button');
        btn.className = 'tb-ref-item';
        btn.textContent = `@${label}`;
        btn.addEventListener('click', () => {
          if (editor.view) insertAtCursor(editor.view, `@${label}`);
          closeActivePopup();
        });
        return btn;
      }),
    );
  };
  render(labels);
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    render(q ? labels.filter((l) => l.toLowerCase().includes(q)) : labels);
  });
}

const TABLE_COLS = 10;
const TABLE_ROWS = 10;

/** Built once: a 10 × 10 grid; the hovered size is inserted as a captioned table. */
export function buildTablePicker(popup: HTMLElement): void {
  if (popup.dataset.built) return;
  popup.dataset.built = '1';
  let hoverCol = -1;
  let hoverRow = -1;
  const grid = document.createElement('div');
  grid.className = 'tb-table-grid';
  const label = document.createElement('div');
  label.className = 'tb-table-label';

  const cells: HTMLElement[] = [];
  const highlight = () => {
    cells.forEach((cell, i) => {
      const r = Math.floor(i / TABLE_COLS);
      const c = i % TABLE_COLS;
      cell.classList.toggle('active', c <= hoverCol && r <= hoverRow);
    });
    label.textContent = hoverCol >= 0 ? `${hoverCol + 1} × ${hoverRow + 1}` : '';
  };
  for (let r = 0; r < TABLE_ROWS; r++) {
    for (let c = 0; c < TABLE_COLS; c++) {
      const cell = document.createElement('div');
      cell.className = 'tb-table-cell';
      cell.addEventListener('mousemove', () => {
        hoverCol = c;
        hoverRow = r;
        highlight();
      });
      cell.addEventListener('click', () => {
        // Tables go in a figure, so they get a (numbered, referable) caption.
        const view = editor.view;
        if (view) {
          insertCaptioned(view, genTable(hoverCol + 1, hoverRow + 1), figureLabel(view, 'tabel'));
        }
        closeActivePopup();
      });
      cells.push(cell);
    }
  }
  grid.replaceChildren(...cells);
  grid.addEventListener('mouseleave', () => {
    hoverCol = -1;
    hoverRow = -1;
    highlight();
  });
  popup.append(grid, label);
}

/** Built once: the column layouts of #grid. */
export function buildGridPicker(popup: HTMLElement): void {
  if (popup.dataset.built) return;
  popup.dataset.built = '1';
  for (const preset of GRID_PRESETS) {
    const item = document.createElement('button');
    item.className = 'tb-grid-item';
    const visual = document.createElement('div');
    visual.className = 'tb-grid-visual';
    for (const w of preset.cols) {
      const col = document.createElement('div');
      col.className = 'tb-grid-col';
      col.style.flex = String(w);
      visual.appendChild(col);
    }
    const lbl = document.createElement('span');
    lbl.className = 'tb-grid-label';
    lbl.textContent = preset.label;
    item.append(visual, lbl);
    item.addEventListener('click', () => {
      if (editor.view) insertAtCursor(editor.view, withIndent(editor.view, genGrid(preset.cols)));
      closeActivePopup();
    });
    popup.appendChild(item);
  }
}

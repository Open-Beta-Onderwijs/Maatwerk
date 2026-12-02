// SPDX-License-Identifier: AGPL-3.0-or-later

// The editor's right-click menu (split from editor-init.js in step 44b): knippen, kopiëren,
// plakken (text, else an image from the clipboard) and commentaar aan/uit.

import { toggleComment } from '@codemirror/commands';
import { editor } from './files';
import { pasteClipboardImageIfAny } from './toolbar/figures';

/** The menu's size, to keep it on screen. */
const MENU_W = 190;
const MENU_H = 130;
const EDGE_GAP = 4;

/** Copies `text`; false when the clipboard refused it. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function wireContextMenu(): void {
  const menu = document.getElementById('cm-context-menu');
  const host = document.getElementById('cm-container');
  if (!menu || !host) return;
  const item = (action: string) =>
    menu.querySelector<HTMLButtonElement>(`[data-cm-action="${action}"]`);

  let dismiss: ((e: MouseEvent) => void) | null = null;
  const hide = () => {
    menu.style.display = 'none';
    if (dismiss) document.removeEventListener('mousedown', dismiss);
    dismiss = null;
  };

  host.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const hasSel = !!editor.view && !editor.view.state.selection.main.empty;
    for (const action of ['cut', 'copy']) {
      const btn = item(action);
      if (btn) btn.disabled = !hasSel;
    }
    const x = Math.min(e.clientX, window.innerWidth - MENU_W - EDGE_GAP);
    const y = Math.min(e.clientY, window.innerHeight - MENU_H - EDGE_GAP);
    menu.style.left = `${Math.max(0, x)}px`;
    menu.style.top = `${Math.max(0, y)}px`;
    menu.style.display = '';
    // After this click; one listener at a time.
    if (dismiss) document.removeEventListener('mousedown', dismiss);
    setTimeout(() => {
      dismiss = (ev) => {
        if (!menu.contains(ev.target as Node)) hide();
      };
      document.addEventListener('mousedown', dismiss);
    }, 0);
  });

  menu.addEventListener('click', async (e) => {
    const action = (e.target as Element).closest<HTMLElement>('[data-cm-action]')?.dataset.cmAction;
    const view = editor.view;
    if (!action || !view) return;
    hide();
    const { from, to } = view.state.selection.main;
    if (action === 'copy') {
      await copy(view.state.sliceDoc(from, to));
    } else if (action === 'cut') {
      // Only removed once it is on the clipboard.
      if (await copy(view.state.sliceDoc(from, to))) {
        view.dispatch({ changes: { from, to, insert: '' }, selection: { anchor: from } });
      }
      view.focus();
    } else if (action === 'paste') {
      const text = await navigator.clipboard.readText().catch(() => '');
      if (text) {
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        view.focus();
      } else {
        await pasteClipboardImageIfAny();
      }
    } else if (action === 'comment') {
      toggleComment(view);
      view.focus();
    }
  });
}

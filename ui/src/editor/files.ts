// SPDX-License-Identifier: AGPL-3.0-or-later

// The opdracht's files in the editor (split from editor-init.js in step 44b). The editor edits
// opdracht.typ and, with a warning, the opdracht's own main.typ and lib.typ (C14, ADR-0002 5a).
// One EditorState per file (own undo history); the view shows the current one. `baseHash` is
// C17's: the version this editor last loaded or saved; `saved` its text, so each file knows
// whether it has unsaved edits (review 1.0 M7).

import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { ProjectFileInfo } from '../bridge/bindings';
import { ask } from './bridge';
import { failureText } from './failure';
import type { EditorFile } from './protocol';
import { setStatus } from './status';

export const MAIN_FILE: EditorFile = 'opdracht.typ';
export const LAYOUT_FILES: readonly EditorFile[] = ['main.typ', 'lib.typ'];

const params = new URLSearchParams(window.location.search);
/** The opdracht folder (C14). */
export const opdrachtId = params.get('id') ?? '';
export const naam = params.get('naam') ?? 'Opdracht';

interface FileEntry {
  state: EditorState | null;
  baseHash: string | null;
  /** The text last loaded from or written to disk (null: not loaded yet). */
  saved: string | null;
  /** The last save of this file failed (also a conflict); a close retries it. */
  failed: boolean;
  info: ProjectFileInfo | null;
}

export const files = new Map<EditorFile, FileEntry>(
  [MAIN_FILE, ...LAYOUT_FILES].map((f) => [
    f,
    { state: null, baseHash: null, saved: null, failed: false, info: null },
  ]),
);

/** The editor view (null until the first file loaded) and the file it shows. */
export const editor: { view: EditorView | null; current: EditorFile } = {
  view: null,
  current: MAIN_FILE,
};

export function entry(file: EditorFile): FileEntry {
  const e = files.get(file);
  if (!e) throw new Error(`${file} is not an editor file`);
  return e;
}

function isEditorFileName(file: string): file is EditorFile {
  return files.has(file as EditorFile);
}

/** Text as CodeMirror should hold it: without a BOM (review 8a n8), so offsets match Typst's. */
export const stripBom = (text: string) => (text.startsWith('﻿') ? text.slice(1) : text);

/** The state of `file`: the view's for the file shown, else the stored one. */
export function stateOf(file: EditorFile): EditorState | null {
  return file === editor.current && editor.view ? editor.view.state : entry(file).state;
}

export function textOf(file: EditorFile): string | null {
  return stateOf(file)?.doc.toString() ?? null;
}

let makeState: (doc: string) => EditorState = () => {
  throw new Error('setStateFactory() not called');
};

/** How a loaded file becomes an EditorState (the extensions live in editor-init.ts). */
export function setStateFactory(fn: (doc: string) => EditorState): void {
  makeState = fn;
}

export async function loadFile(file: EditorFile): Promise<EditorState> {
  const e = entry(file);
  if (e.state) return e.state;
  const read = await ask<{ text?: string; hash?: string } | null>('maatwerk-read-text-versioned', {
    file,
  });
  // No file yet: the first save must not overwrite one a colleague made meanwhile ('').
  e.baseHash = read?.hash ?? '';
  e.saved = stripBom(read?.text ?? '');
  e.state = makeState(e.saved);
  return e.state;
}

const beforeSwitch: (() => void)[] = [];
const shown: (() => void)[] = [];

/** Runs before another file is shown (a pending autosave is written). */
export function onBeforeSwitch(fn: () => void): void {
  beforeSwitch.push(fn);
}

/** Runs when the file shown or its status changed (tabs, banner, diagnostics). */
export function onFileShown(fn: () => void): void {
  shown.push(fn);
}

export function fileShown(): void {
  for (const fn of shown) fn();
}

/** Shows `file` in the editor; a pending save of the current file is written first. */
export async function switchTo(file: EditorFile): Promise<void> {
  const view = editor.view;
  if (file === editor.current || !view) return;
  let state: EditorState;
  try {
    state = await loadFile(file);
  } catch (err) {
    setStatus('Fout bij laden', failureText(err));
    return;
  }
  if (file === editor.current) return;
  // After the load (review 1.0 m54): text typed in the outgoing file meanwhile is kept, and
  // its pending autosave is written while it is still the current file.
  for (const fn of beforeSwitch) fn();
  entry(editor.current).state = view.state;
  editor.current = file;
  view.setState(state);
  fileShown();
}

/** Go to a range in a project file (definitions, preview clicks). */
export async function reveal(file: string, from: number, to = from): Promise<void> {
  if (!isEditorFileName(file)) {
    setStatus(`Staat in ${file}`);
    return;
  }
  await switchTo(file);
  const view = editor.view;
  if (!view) return;
  const len = view.state.doc.length;
  view.dispatch({
    selection: { anchor: Math.min(from, len), head: Math.min(to, len) },
    scrollIntoView: true,
  });
  view.focus();
}

/** The status of main.typ and lib.typ (current, outdated, missing, ...). */
export function applyFileStatus(status: readonly ProjectFileInfo[] | null | undefined): void {
  for (const info of status ?? []) {
    if (isEditorFileName(info.file)) entry(info.file).info = info;
  }
  fileShown();
}

/** The file tabs: the current one, and the ones that need attention. */
export function wireFileTabs(tabsEl: HTMLElement): void {
  tabsEl.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('.file-tab');
    const file = btn?.dataset.file;
    if (file && isEditorFileName(file)) void switchTo(file);
  });
  onFileShown(() => {
    for (const btn of tabsEl.querySelectorAll<HTMLElement>('.file-tab')) {
      const file = btn.dataset.file ?? '';
      const on = file === editor.current;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
      const state = isEditorFileName(file) ? entry(file).info?.state : undefined;
      btn.classList.toggle('needs-attention', state === 'outdated' || state === 'missing');
    }
  });
}

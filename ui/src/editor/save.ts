// SPDX-License-Identifier: AGPL-3.0-or-later

// Saving (split from editor-init.js in step 44b): an autosave 600 ms after the last edit, over
// the version this editor loaded (C17). A colleague's save in between is a conflict: the bar
// offers their version or a copy of this one. Closing waits for the writes (U9). Unsaved and
// failed are kept per file (review 1.0 M7): a save of one file says nothing about another.

import { ask, askConfirm, notifyParent } from './bridge';
import { errorCode } from '../bridge/errors';
import { MAIN_FILE, editor, entry, files, opdrachtId, stripBom, switchTo, textOf } from './files';
import type { EditorFile } from './protocol';
import { setDirty, setStatus } from './status';

const AUTOSAVE_MS = 600;

/** Writes opdracht.typ with the AI's pending images, if any (review 32 m4); the new hash. */
export type MainWriter = (content: string, write: () => Promise<string>) => Promise<string>;

let saving: Promise<boolean> = Promise.resolve(true); // the last write, so a close can wait
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let conflictFile: EditorFile | null = null; // the file whose save hit the conflict
let replacingDoc = false; // "Hun versie laden" sets the text without saving it
let dataDir: string | null = null;
let mainWriter: MainWriter | null = null;
let onTheirsLoaded: () => void = () => {};

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

/** The data folder is known: saving can start. */
export function setDataDir(dir: string): void {
  dataDir = dir;
}

/** The AI panel stores its pending images with opdracht.typ; drops them for their version. */
export function setMainWriter(writer: MainWriter, dropPending: () => void): void {
  mainWriter = writer;
  onTheirsLoaded = dropPending;
}

/** True while the text is replaced without a save ("Hun versie laden", a restore). */
export function isReplacing(): boolean {
  return replacingDoc;
}

const canSave = () => !!editor.view && dataDir !== null && !!opdrachtId;

/**
 * Whether `file` (default: any file) has edits that are not on disk, or a save of it failed.
 * The editor's close asks before such edits are lost.
 */
export function hasUnsavedEdits(file?: EditorFile): boolean {
  if (file === undefined) return [...files.keys()].some((f) => hasUnsavedEdits(f));
  const e = entry(file);
  if (e.failed) return true;
  const text = textOf(file);
  return text !== null && e.saved !== null && text !== e.saved;
}

const anyFailed = () => [...files.values()].some((e) => e.failed);

/** The pill's "Niet opgeslagen" follows every file, not only the one shown. */
function refreshDirty(): void {
  setDirty(hasUnsavedEdits());
}

function showConflict(on: boolean, file: EditorFile | null = null): void {
  conflictFile = on ? file : null;
  byId('conflict-bar').style.display = on ? '' : 'none';
  // A copy is a new opdracht with this text as its opdracht.typ.
  byId('btn-conflict-copy').style.display = on && file !== MAIN_FILE ? 'none' : '';
}

/** Writes the text of `file` (default: the one shown); resolves to true when saved. */
export function saveNow(file: EditorFile = editor.current): Promise<boolean> {
  const e = entry(file);
  const content = textOf(file) ?? '';
  saving = saving.then(async () => {
    // Only the file in conflict waits for the teacher's choice; the others still save.
    if (conflictFile === file) {
      setStatus('Niet opgeslagen: kies hierboven wat er moet gebeuren', null, true);
      return false;
    }
    try {
      const write = () =>
        ask<string, 'maatwerk-write-text'>('maatwerk-write-text', {
          file,
          content,
          expectedHash: e.baseHash ?? undefined,
        });
      e.baseHash =
        file === MAIN_FILE && mainWriter ? await mainWriter(content, write) : await write();
      e.saved = content;
      e.failed = false;
      // A failed save of another file keeps its message.
      if (!anyFailed()) setStatus('Opgeslagen');
      // Still dirty when the text changed while it was written (then the next save follows).
      refreshDirty();
      return true;
    } catch (err) {
      if (errorCode(err) === 'conflict') {
        showConflict(true, file);
        setStatus('Niet opgeslagen', null, true);
      } else {
        setStatus('Fout bij opslaan', (err as Error).message);
      }
      e.failed = true;
      refreshDirty();
      return false;
    }
  });
  return saving;
}

export function scheduleSave(): void {
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (canSave()) void saveNow();
  }, AUTOSAVE_MS);
}

/** Cancels the pending autosave; true when there was one. */
function takePending(): boolean {
  if (saveTimer === null) return false;
  clearTimeout(saveTimer);
  saveTimer = null;
  return true;
}

/** Before another file is shown: its pending autosave is written now. */
export function savePendingNow(): void {
  if (takePending()) void saveNow();
}

/**
 * U9: waits for writes in flight, then saves every file with unsaved edits right away (the
 * pending autosave included), so closing the editor within the autosave delay loses nothing.
 * A failed save is retried too, so a close after a passing hiccup saves. False when a file is
 * still not saved.
 */
export async function flushSave(): Promise<boolean> {
  takePending();
  const last = await saving;
  if (!canSave()) return last;
  const todo = [...files.keys()].filter((f) => hasUnsavedEdits(f));
  const results = await Promise.all(todo.map((f) => saveNow(f)));
  return results.every(Boolean);
}

/** Saves opdracht.typ now, also without a text change (pending AI images only). */
export function saveMainNow(): Promise<boolean> {
  const pending = takePending();
  if (!canSave()) return Promise.resolve(false);
  // The autosave this replaces was of the tab shown.
  if (pending && editor.current !== MAIN_FILE) void saveNow(editor.current);
  return saveNow(MAIN_FILE);
}

/**
 * Closes the editor once saved. If saving still fails, the teacher may close anyway after
 * confirming (review 3a M2: otherwise there was no way out of the editor).
 */
export async function closeAfterSave(type: 'editor-close' | 'editor-berichten'): Promise<void> {
  const saved = await flushSave();
  if (
    !saved &&
    !(await askConfirm(
      'De laatste wijzigingen zijn niet opgeslagen. Toch sluiten? Dan gaan ze verloren.',
      { okLabel: 'Toch sluiten', danger: true },
    ))
  ) {
    return;
  }
  notifyParent(type);
}

/** Replaces the editor text without saving it (one undoable change). */
export function replaceDoc(text: string): void {
  const view = editor.view;
  if (!view) return;
  replacingDoc = true;
  try {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: stripBom(text) } });
  } finally {
    replacingDoc = false;
  }
}

/**
 * Replaces the text of `file`, which the editor shows, with `text` that is on disk with `hash`
 * (one undoable change, not saved again).
 */
export function replaceSaved(file: EditorFile, text: string, hash: string): void {
  if (editor.current !== file) throw new Error(`${file} kan niet worden geopend`);
  replaceDoc(text);
  const e = entry(file);
  e.baseHash = hash;
  e.saved = textOf(file);
  e.failed = false;
  refreshDirty();
}

/** Replaces the text of the file in conflict with the version on disk (the colleague's). */
async function loadTheirs(): Promise<void> {
  const file = conflictFile ?? editor.current;
  await switchTo(file);
  if (editor.current !== file) throw new Error(`${file} kan niet worden geopend`);
  const read = await ask<{ text?: string; hash?: string } | null>('maatwerk-read-text-versioned', {
    file,
  });
  // The AI's images not stored yet belong to the text being replaced (review 40 M2).
  if (file === MAIN_FILE) onTheirsLoaded();
  replaceSaved(file, read?.text ?? '', read?.hash ?? '');
  showConflict(false);
  setStatus('Versie van je collega geladen');
}

/** The conflict bar's buttons; called once. */
export function wireConflictBar(): void {
  byId('btn-conflict-theirs').addEventListener('click', () => {
    loadTheirs().catch((err: Error) => setStatus('Fout bij laden', err.message));
  });
  // "Mijn versie bewaren als kopie": a copy of the opdracht with the text of the file in
  // conflict (opdracht.typ), also while another tab is shown (review 1.0 M6); the editor then
  // shows the colleague's version of the original.
  byId('btn-conflict-copy').addEventListener('click', async () => {
    try {
      const copy = await ask<{ naam?: string } | null, 'maatwerk-save-copy'>('maatwerk-save-copy', {
        content: textOf(conflictFile ?? editor.current) ?? '',
      });
      await loadTheirs();
      setStatus(`Jouw versie staat in "${copy?.naam ?? 'de kopie'}"`);
    } catch (err) {
      setStatus('Fout bij kopiëren', (err as Error).message);
    }
  });
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// main.typ and lib.typ in the editor (split from editor-init.js in step 44b): the warning
// banner, "Bekijk verschillen" against the bundled version and "Herstel standaardversie".

import type { ProjectFileInfo } from '../bridge/bindings';
import { renderDiff } from '../editor-live';
import { askConfirm, callEditor } from './bridge';
import {
  LAYOUT_FILES,
  applyFileStatus,
  editor,
  entry,
  onFileShown,
  opdrachtId,
  textOf,
} from './files';
import { forgetFile } from './preview';
import type { EditorFile } from './protocol';
import { flushSave, replaceDoc } from './save';
import { setStatus } from './status';

const BANNER_TEXT =
  'Dit bestand bepaalt de opmaak van de opdracht. Wijzig het alleen als je weet wat je doet: ' +
  'een fout hier kan de opdracht onbruikbaar maken.';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

function button(id: string, text: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = id;
  btn.textContent = text;
  btn.addEventListener('click', onClick);
  return btn;
}

function renderBanner(): void {
  const banner = byId('file-banner');
  const file = editor.current;
  if (!LAYOUT_FILES.includes(file)) {
    banner.style.display = 'none';
    return;
  }
  const info = entry(file).info;
  banner.style.display = '';
  let message = BANNER_TEXT;
  if (info?.state === 'outdated') message = `Er is een nieuwere versie van ${file}. ${message}`;
  if (info?.state === 'missing')
    message = `${file} ontbreekt: de opdracht werkt pas weer na herstel.`;
  const text = document.createElement('span');
  text.textContent = message;
  const parts: HTMLElement[] = [text];
  // Always offered for an existing file: the state is from the last status check, edits made
  // since then count too (the diff uses the editor text; M-OPD-9).
  if (info?.state !== 'missing') {
    parts.push(button('btn-file-diff', 'Bekijk verschillen', () => void showDiff(file)));
  }
  parts.push(button('btn-file-restore', 'Herstel standaardversie', () => void restoreFile(file)));
  banner.replaceChildren(...parts);
}

/**
 * "Herstel standaardversie": the bundled version goes to disk (CAS on the hash this editor
 * has); the editor text is replaced as one undoable change.
 */
async function restoreFile(file: EditorFile): Promise<void> {
  const e = entry(file);
  const ok = await askConfirm(
    `De standaardversie van ${file} vervangt jouw versie. Met Ongedaan maken (Ctrl+Z) krijg ` +
      'je je eigen versie terug. Doorgaan?',
    { okLabel: 'Herstellen', danger: true },
  );
  if (!ok) return;
  try {
    if (!(await flushSave())) return;
    const expected = e.info?.state === 'missing' ? null : e.baseHash || null;
    const hash = await callEditor<string>('restoreProjectFile', opdrachtId, file, expected);
    const text = await callEditor<string>('bundledProjectFile', file);
    e.baseHash = hash;
    replaceDoc(text);
    forgetFile(file);
    applyFileStatus(await callEditor<ProjectFileInfo[]>('projectFilesStatus', opdrachtId));
    setStatus(`Standaardversie van ${file} hersteld`);
  } catch (err) {
    setStatus('Herstellen mislukt', (err as Error).message);
  }
}

async function showDiff(file: EditorFile): Promise<void> {
  try {
    const bundled = await callEditor<string>('bundledProjectFile', file);
    byId('diff-title').textContent = `Verschillen: jouw ${file} (−) en de standaardversie (+)`;
    renderDiff(byId('diff-body'), textOf(file) ?? '', bundled);
    byId('diff-modal').style.display = '';
  } catch (err) {
    setStatus('Fout bij vergelijken', (err as Error).message);
  }
}

/** The banner follows the file shown; the diff dialog's close button. Called once. */
export function wireLayoutFiles(): void {
  onFileShown(renderBanner);
  byId('btn-diff-close').addEventListener('click', () => {
    byId('diff-modal').style.display = 'none';
  });
}

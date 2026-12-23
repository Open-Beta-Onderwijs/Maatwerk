// SPDX-License-Identifier: AGPL-3.0-or-later

// main.typ and lib.typ in the editor (split from editor-init.js in step 44b): the warning
// banner, "Bekijk verschillen" against the bundled version and "Herstel standaardversie".

import { byId } from '../utils/dom';
import { trapModal } from '../components/focus-trap';
import type { ProjectFileInfo } from '../bridge/bindings';
import { renderDiff } from '../editor-live';
import { askConfirm, callEditor } from './bridge';
import { failureText } from './failure';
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
import { flushSave, replaceSaved } from './save';
import { setStatus } from './status';

const BANNER_TEXT =
  'Dit bestand bepaalt de opmaak van de opdracht. Wijzig het alleen als je weet wat je doet: ' +
  'een fout hier kan de opdracht onbruikbaar maken.';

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
    // Not "jouw versie": an outdated copy can be an unchanged older release (review 1.0 m20).
    `De standaardversie van ${file} vervangt de versie in deze opdracht. Met Ongedaan maken ` +
      '(Ctrl+Z) krijg je die versie terug. Doorgaan?',
    { okLabel: 'Herstellen', danger: true },
  );
  if (!ok) return;
  try {
    if (!(await flushSave())) return;
    const expected = e.info?.state === 'missing' ? null : e.baseHash || null;
    const hash = await callEditor<string>('restoreProjectFile', opdrachtId, file, expected);
    const text = await callEditor<string>('bundledProjectFile', file);
    replaceSaved(file, text, hash);
    forgetFile(file);
    applyFileStatus(await callEditor<ProjectFileInfo[]>('projectFilesStatus', opdrachtId));
    setStatus(`Standaardversie van ${file} hersteld`);
  } catch (err) {
    setStatus('Herstellen mislukt', failureText(err));
  }
}

async function showDiff(file: EditorFile): Promise<void> {
  // WebKit (macOS, Linux) does not focus a clicked button: the dialog gives focus back to it.
  document.getElementById('btn-file-diff')?.focus();
  try {
    const bundled = await callEditor<string>('bundledProjectFile', file);
    byId('diff-title').textContent =
      `Verschillen: ${file} van deze opdracht (−) en de standaardversie (+)`;
    renderDiff(byId('diff-body'), textOf(file) ?? '', bundled);
    const modal = byId('diff-modal');
    modal.style.display = '';
    releaseDiff();
    releaseDiff = trapModal(modal, closeDiff, byId('btn-diff-close'));
  } catch (err) {
    setStatus('Fout bij vergelijken', failureText(err));
  }
}

/** Ends the diff dialog's keyboard handling and gives focus back (review 1.0 m58). */
let releaseDiff = () => {};

function closeDiff(): void {
  byId('diff-modal').style.display = 'none';
  releaseDiff();
  releaseDiff = () => {};
}

/** The banner follows the file shown; the diff dialog's close button. Called once. */
export function wireLayoutFiles(): void {
  onFileShown(renderBanner);
  byId('btn-diff-close').addEventListener('click', closeDiff);
}

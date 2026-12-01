// SPDX-License-Identifier: AGPL-3.0-or-later

// Figures (split from editor-init.js in step 44b). Images live in the opdracht's folder,
// opdrachten/<id>/images/ (C14), and are referred to relative to it: images/<name>.<ext>. The
// figure popup offers the opdracht's existing images, a file from disk and the clipboard;
// Ctrl+V of an image in the editor works too. A new image is first given a name, then a
// #figure referring to it is inserted at the cursor.

import { EditorView } from '@codemirror/view';
import { esc } from '../../utils/html';
import { askOr } from '../bridge';
import { editor } from '../files';
import { refreshPreview } from '../preview';
import { insertFigure } from './insert';
import { closeActivePopup, isOpen, openPopup } from './popups';

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

interface ImageInfo {
  file: string;
  name: string;
  thumb?: string | null;
}

interface SaveResult {
  ok?: boolean;
  exists?: boolean;
  file?: string;
  name?: string;
  error?: string;
}

/** Where a new image comes from: pasted bytes or a file picked in the main window. */
type ImageSource = { kind: 'paste'; base64: string; ext: string } | { kind: 'file'; token: string };

/** The image being named (step 2 of the flow). */
let pendingSource: ImageSource | null = null;

function popup(): HTMLElement {
  const el = document.getElementById('popup-figure');
  if (!el) throw new Error('#popup-figure missing');
  return el;
}

function panel(): HTMLElement {
  const el = popup().querySelector<HTMLElement>('.tb-fig-panel');
  if (!el) throw new Error('.tb-fig-panel missing');
  return el;
}

function showPopup(): void {
  const trigger = document.querySelector<HTMLElement>('[data-action="figure"]');
  if (trigger && !isOpen(popup())) openPopup(trigger, popup());
}

const listImages = () =>
  askOr<ImageInfo[] | null, 'maatwerk-list-images'>('maatwerk-list-images', {}, []);

/** First free "afbeelding-N" for a pasted image. */
async function nextImageName(): Promise<string> {
  const taken = new Set(((await listImages()) ?? []).map((i) => i.name));
  let n = 1;
  while (taken.has(`afbeelding-${n}`)) n++;
  return `afbeelding-${n}`;
}

/** Step 1: the existing images and the ways to add a new one. */
export async function showFigureMenu(): Promise<void> {
  showPopup();
  const p = panel();
  p.innerHTML = '<div class="tb-fig-hint">Laden…</div>';
  const images = (await listImages()) ?? [];
  const items = images
    .map(
      (img) => `
      <button class="tb-fig-item" data-fig="use" data-file="${esc(img.file)}" data-name="${esc(img.name)}">
        ${img.thumb ? `<img src="${esc(img.thumb)}" alt="" />` : '<span class="tb-fig-noimg">🖼️</span>'}
        <span>${esc(img.name)}</span>
      </button>`,
    )
    .join('');
  p.innerHTML = `
    <div class="tb-fig-title">Afbeeldingen in deze opdracht</div>
    <div class="tb-fig-list">${items || '<div class="tb-fig-empty">Nog geen afbeeldingen.</div>'}</div>
    <div class="tb-fig-actions">
      <button class="tb-fig-btn" data-fig="pick">📂 Van schijf kiezen…</button>
      <button class="tb-fig-btn" data-fig="clipboard">📋 Plakken van klembord</button>
    </div>
    <div class="tb-fig-error" hidden></div>
    <div class="tb-fig-hint">Tip: Ctrl+V in de tekst plakt een afbeelding ook direct.</div>`;
}

/** Step 2: name a new image. */
function showNameForm(source: ImageSource, defaultName: string): void {
  showPopup();
  const p = panel();
  p.innerHTML = `
    <div class="tb-fig-title">Naam van de afbeelding</div>
    <input class="tb-symbol-search" id="fig-name" value="${esc(defaultName)}" spellcheck="false" />
    <div class="tb-fig-error" hidden></div>
    <div class="tb-fig-actions tb-fig-actions-end">
      <button class="tb-fig-btn" data-fig="cancel">Annuleren</button>
      <button class="tb-fig-btn" data-fig="overwrite" hidden>Overschrijven</button>
      <button class="tb-fig-btn tb-fig-primary" data-fig="save">Invoegen</button>
    </div>`;
  pendingSource = source;
  const input = p.querySelector<HTMLInputElement>('#fig-name');
  if (!input) return;
  input.focus();
  input.select();
  input.addEventListener('input', () => {
    p.querySelector<HTMLElement>('[data-fig="overwrite"]')?.toggleAttribute('hidden', true);
    p.querySelector<HTMLElement>('.tb-fig-error')?.toggleAttribute('hidden', true);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void saveNamedImage(false);
    if (e.key === 'Escape') cancel();
  });
}

function cancel(): void {
  closeActivePopup();
  editor.view?.focus();
}

function showFigError(message: string): void {
  const el = panel().querySelector<HTMLElement>('.tb-fig-error');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

async function saveNamedImage(overwrite: boolean): Promise<void> {
  const source = pendingSource;
  const p = panel();
  const name = p.querySelector<HTMLInputElement>('#fig-name')?.value.trim() ?? '';
  if (!source) return;
  const failed = (err: Error): SaveResult => ({ ok: false, error: err.message });
  const result =
    source.kind === 'paste'
      ? await askOr<SaveResult | null, 'maatwerk-save-image'>(
          'maatwerk-save-image',
          { name, ext: source.ext, base64: source.base64, overwrite },
          failed,
        )
      : await askOr<SaveResult | null, 'maatwerk-import-image'>(
          'maatwerk-import-image',
          { token: source.token, name, overwrite },
          failed,
        );
  if (result?.ok && result.file && result.name) {
    closeActivePopup();
    pendingSource = null;
    // An overwritten image may keep its size and time stamp: read it again (review 8a m3).
    refreshPreview();
    if (editor.view) insertFigure(editor.view, result.file, result.name);
  } else if (result?.exists) {
    showFigError(
      `Er bestaat al een afbeelding "${result.name}". Kies een andere naam of overschrijf hem.`,
    );
    p.querySelector<HTMLElement>('[data-fig="overwrite"]')?.toggleAttribute('hidden', false);
  } else {
    showFigError(result?.error ?? 'De afbeelding kon niet worden opgeslagen.');
  }
}

async function pasteImage(base64: string, ext: string): Promise<void> {
  showNameForm({ kind: 'paste', base64, ext }, await nextImageName());
}

/** The image on the clipboard (read by the main window), or a message that there is none. */
export async function pasteImageFromClipboard(): Promise<void> {
  const base64 = await askOr<string | null, 'maatwerk-clipboard-image'>(
    'maatwerk-clipboard-image',
    {},
    null,
  );
  if (base64) await pasteImage(base64, 'png');
  else showFigError('Er staat geen afbeelding op het klembord.');
}

/** The context menu's Plakken without text: an image on the clipboard, if any. */
export async function pasteClipboardImageIfAny(): Promise<void> {
  const base64 = await askOr<string | null, 'maatwerk-clipboard-image'>(
    'maatwerk-clipboard-image',
    {},
    null,
  );
  if (base64) await pasteImage(base64, 'png');
}

/** The popup's buttons; called once. */
export function wireFigurePopup(): void {
  panel().addEventListener('click', async (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-fig]');
    if (!btn) return;
    switch (btn.dataset.fig) {
      case 'use':
        closeActivePopup();
        if (editor.view) insertFigure(editor.view, btn.dataset.file ?? '', btn.dataset.name ?? '');
        break;
      case 'pick': {
        const picked = await askOr<{ token: string; name: string } | null, 'maatwerk-pick-image'>(
          'maatwerk-pick-image',
          {},
          null,
        );
        if (picked) showNameForm({ kind: 'file', token: picked.token }, picked.name);
        break;
      }
      case 'clipboard':
        await pasteImageFromClipboard();
        break;
      case 'save':
        await saveNamedImage(false);
        break;
      case 'overwrite':
        await saveNamedImage(true);
        break;
      case 'cancel':
        cancel();
        break;
    }
  });
}

/** Ctrl+V of an image (and nothing textual) in the editor. */
export const imagePasteHandler = EditorView.domEventHandlers({
  paste(event) {
    const data = event.clipboardData;
    if (!data || data.getData('text/plain')) return false;
    const item = [...data.items].find((i) => i.kind === 'file' && IMAGE_MIME_EXT[i.type]);
    const file = item?.getAsFile();
    const ext = item ? IMAGE_MIME_EXT[item.type] : undefined;
    if (!file || !ext) return false;
    event.preventDefault();
    // The clipboard items are only valid during the event: type and file are read now.
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      void pasteImage(result.slice(result.indexOf(',') + 1), ext);
    };
    reader.readAsDataURL(file);
    return true;
  },
});

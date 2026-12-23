// SPDX-License-Identifier: AGPL-3.0-or-later

// The AI assistant in the editor (step 32b, spec 4.8.1; split from editor-init.js in step 44b):
// what the panel may read and change of the editor, and how it saves.

import { createEditorAi } from './ai/client';
import { AiPanel } from './ai/panel';
import { askRaw, onAppMessage } from './bridge';
import { failureText } from './failure';
import { editor, files, stateOf, switchTo } from './files';
import { errorCount, refit, refreshPreview } from './preview';
import type { EditorFile } from './protocol';
import { saveMainNow, setMainWriter } from './save';
import { setAiBusy, setStatus } from './status';

/** Editor text by file name: every file loaded in this editor (decision 55: newer than disk). */
function buffers(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of files.keys()) {
    const state = stateOf(file);
    if (state) out[file] = state.doc.toString();
  }
  return out;
}

/**
 * Replaces the text of `file` with `text` as one undoable change, touching only what differs;
 * false (nothing changed) when the text is no longer `base` (review 32 m3).
 */
async function applyText(file: string, text: string, base?: string): Promise<boolean> {
  if (!files.has(file as EditorFile)) throw new Error(`${file} kan niet worden geopend`);
  await switchTo(file as EditorFile);
  const view = editor.view;
  if (!view || editor.current !== file) throw new Error(`${file} kan niet worden geopend`);
  const old = view.state.doc.toString();
  if (base !== undefined && old !== base) return false;
  if (old === text) return true;
  let from = 0;
  while (from < old.length && from < text.length && old[from] === text[from]) from += 1;
  let endOld = old.length;
  let endNew = text.length;
  while (endOld > from && endNew > from && old[endOld - 1] === text[endNew - 1]) {
    endOld -= 1;
    endNew -= 1;
  }
  view.dispatch({
    changes: { from, to: endOld, insert: text.slice(from, endNew) },
    scrollIntoView: true,
    userEvent: 'input.ai',
  });
  return true;
}

function setBusy(naam: string | null): void {
  setAiBusy(naam ? `${naam} is bezig` : null);
  const bar = document.getElementById('ai-copy-bar');
  if (!bar) return;
  bar.hidden = !naam;
  bar.textContent = naam
    ? `${naam} werkt op een kopie. Je kunt gewoon verder typen; wat de AI ook wil veranderen, zie je bij Toepassen als conflict.`
    : '';
}

/** Builds the AI panel once the editor is there. Without the AI the editor works as before. */
export async function initAi(): Promise<void> {
  const rail = document.getElementById('ai-rail');
  const host = document.getElementById('ai-panel');
  if (!editor.view || !rail || !host) return;
  const ai = createEditorAi((type, data) => askRaw(type, data), onAppMessage);
  const panel = new AiPanel(
    ai,
    {
      buffers,
      applyText,
      save: saveMainNow,
      errorCount,
      setBusy,
      refreshPreview: () =>
        refreshPreview((err) => setStatus('Fout bij renderen', failureText(err))),
      layoutChanged: refit,
    },
    rail,
    host,
  );
  setMainWriter(
    (content, write) => panel.saveWithImages(content, write),
    () => panel.dropPendingImages(),
  );
  try {
    await panel.init();
  } catch (err) {
    // The reason goes to the console only.
    console.warn('AI-assistent niet beschikbaar:', err);
  }
}

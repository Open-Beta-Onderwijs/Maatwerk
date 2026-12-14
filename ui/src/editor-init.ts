// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The Typst opdracht editor (editor.html, in the #editor-frame iframe; TS and split into
 * editor/ in step 44b). It has no window.maatwerk: file I/O and compiling go through the main
 * window (editor/bridge.ts, protocol in editor/protocol.ts). The preview comes from a live
 * compile session in Rust (step 8b, editor/preview.ts).
 *
 * CodeMirror comes from npm (pinned in ui/package.json); Vite bundles one copy of
 * @codemirror/state, so the "multiple instances" error of separate CDN bundles cannot occur.
 */

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import type { EditorOpened } from './bridge/bindings';
import { type AvatarUser, renderAvatar } from './components/avatar';
import editorCmCss from './editor-cm.css?inline';
import { liveExtensions } from './editor-live';
import { initAi } from './editor/ai-host';
import { initBerichten } from './editor/berichten';
import { ask, callEditor, notifyParent, onAppMessage } from './editor/bridge';
import { wireContextMenu } from './editor/context-menu';
import { mountDivider } from './editor/divider';
import {
  MAIN_FILE,
  applyFileStatus,
  editor,
  entry,
  fileShown,
  loadFile,
  naam,
  onBeforeSwitch,
  onFileShown,
  opdrachtId,
  setStateFactory,
  wireFileTabs,
} from './editor/files';
import { wireLayoutFiles } from './editor/layout-files';
import { mountPanelResize } from './editor/panel-resize';
import { FLUSH_REQUEST, type EditorInfo, type EditorNotice } from './editor/protocol';
import {
  applyDiagnostics,
  liveHost,
  noteEdit,
  refit,
  scheduleCursorSync,
  sendText,
  setSession,
  wirePreview,
} from './editor/preview';
import {
  closeAfterSave,
  flushSave,
  hasUnsavedEdits,
  isReplacing,
  savePendingNow,
  scheduleSave,
  setDataDir,
  wireConflictBar,
} from './editor/save';
import { hasActionError, initStatus, setDirty, setStatus } from './editor/status';
import { imagePasteHandler, wireFigurePopup } from './editor/toolbar/figures';
import { wireToolbar } from './editor/toolbar';
import { typstHighlightStyle, typstLanguage } from './editor/typst-language';
import { wrapIndent } from './editor/wrap-indent';
import { registerEmojiFont } from './utils/emoji-font';
import { blockFileDrops } from './utils/no-file-drop';
import { applyStyleData } from './utils/style-data';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

blockFileDrops();
// editor.html has no style="" (strict CSP): initial hidden states are data-display.
applyStyleData(document);

// ── Header ────────────────────────────────────────────────────────────────────
byId('editor-title-naam').textContent = naam;
document.title = `${naam} · Opdracht bewerken`;

// The divider (F-16) starts at 50% until the saved position arrives.
const divider = mountDivider({
  host: byId('editor-body'),
  left: byId('editor-left'),
  divider: byId('editor-divider'),
  initial: 0.5,
  save: (split) => {
    ask('maatwerk-set-split', { split }).catch((e: unknown) =>
      console.warn('[editor] divider position not saved', e),
    );
  },
  // Next frame: the layout has settled by then.
  onChange: () => requestAnimationFrame(refit),
});
// The AI panel's width (380 px until the saved one arrives).
const aiResize = mountPanelResize({
  host: byId('editor-body'),
  panel: byId('ai-panel'),
  handle: byId('ai-panel-resize'),
  save: (width) => {
    ask('maatwerk-set-ai-width', { width }).catch((e: unknown) =>
      console.warn('[editor] AI panel width not saved', e),
    );
  },
  onChange: () => requestAnimationFrame(refit),
});
ask<EditorInfo | null>('maatwerk-editor-info')
  .then((info) => {
    if (!info) return;
    byId('editor-subtitle').textContent = info.subtitle;
    registerEmojiFont(info.emojiFontUrl);
    divider.set(info.split);
    if (typeof info.aiWidth === 'number') aiResize.set(info.aiWidth);
  })
  .catch((e: unknown) => console.warn('[editor] info', e));

byId('btn-app-title').addEventListener('click', () => void closeAfterSave('editor-close'));

// The user's avatar, as in the main window's top bar (B-08: photo or initials).
const badgeBtn = byId('editor-badge-btn');
ask<{ name: string; user: AvatarUser; photo: string | null; square: boolean } | null>(
  'maatwerk-user-avatar',
)
  .then((a) => {
    if (!a) return;
    badgeBtn.title = `${a.name}: terug naar het gebruikersmenu`;
    // The photo comes with the answer (the iframe has no bridge of its own).
    const user = { ...a.user, foto: a.photo ? `editor:${a.name}` : null };
    return renderAvatar(badgeBtn, user, { size: 30, ring: 'accent', square: a.square }, () =>
      Promise.resolve(a.photo),
    );
  })
  .catch((e: unknown) => console.warn('[editor] avatar', e));
// The avatar opens the user menu over the editor (086); the editor stays open. Uitloggen in that
// menu, like the window close, asks the editor to save first (FLUSH_REQUEST); the main window
// asks the teacher once when that failed, then closes the editor.
badgeBtn.addEventListener('click', () => notifyParent('editor-user-menu'));
onAppMessage((data) => {
  if ((data as { type?: string } | null)?.type !== FLUSH_REQUEST) return;
  void flushSave()
    .catch(() => false)
    .then((ok) => {
      const answer: EditorNotice = { type: 'editor-flushed', ok: ok && !hasUnsavedEdits() };
      window.parent.postMessage(answer, window.location.origin);
    });
});

// ── Parts ─────────────────────────────────────────────────────────────────────
initStatus(byId('editor-status'), byId('error-popover'));
// Before another file is shown, its pending autosave is written.
onBeforeSwitch(savePendingNow);
// The order of what follows the file shown: tabs, banner, diagnostics.
wireFileTabs(byId('file-tabs'));
wireLayoutFiles();
onFileShown(applyDiagnostics);
wirePreview();
wireConflictBar();
wireToolbar();
wireFigurePopup();
wireContextMenu();

// ── CodeMirror ────────────────────────────────────────────────────────────────
const changeListener = EditorView.updateListener.of((update) => {
  if (update.docChanged) {
    noteEdit();
    sendText(editor.current, update.state.doc.toString());
    if (isReplacing()) return;
    setDirty(true);
    // A passing message makes room for the unsaved state; an error (a failed save) stays.
    if (!hasActionError()) setStatus('');
    scheduleSave();
  } else if (update.selectionSet) {
    scheduleCursorSync();
  }
});

setStateFactory((doc) =>
  EditorState.create({
    doc,
    extensions: [
      history(),
      lineNumbers(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      syntaxHighlighting(typstHighlightStyle),
      typstLanguage,
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      liveExtensions(liveHost),
      changeListener,
      imagePasteHandler,
      EditorView.lineWrapping,
      wrapIndent,
    ],
  }),
);

/**
 * The shadow root CodeMirror is mounted in. In a shadow root CodeMirror styles itself with
 * constructable stylesheets; in the document it would add a <style> element, which the strict
 * CSP blocks. editor-cm.css holds our theme.
 */
function editorRoot(): ShadowRoot {
  const shadow = byId('cm-container').attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(editorCmCss);
  shadow.adoptedStyleSheets = [sheet];
  return shadow;
}

async function init(): Promise<void> {
  let dir: string | null;
  try {
    [, dir] = await Promise.all([loadFile(MAIN_FILE), ask<string | null>('maatwerk-get-data-dir')]);
  } catch (err) {
    // No editor view is created, so nothing can overwrite the file.
    setStatus('Fout bij laden', (err as Error).message);
    return;
  }
  setDataDir(dir ?? '');
  editor.view = new EditorView({ state: entry(MAIN_FILE).state!, parent: editorRoot() });
  fileShown();
  try {
    const opened = await callEditor<EditorOpened>('editorOpen', opdrachtId, naam);
    setSession(opened.session);
    applyFileStatus(opened.files);
    // The session compiles the files on disk first; the editor's text (BOM stripped) is the
    // same, so this changes nothing unless it differs.
    sendText(MAIN_FILE, editor.view.state.doc.toString());
  } catch (err) {
    setStatus('Fout bij renderen', (err as Error).message);
  }
}

void init().then(initAi).then(initBerichten);

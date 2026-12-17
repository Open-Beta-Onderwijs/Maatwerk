// SPDX-License-Identifier: AGPL-3.0-or-later

// The full-screen Typst editor overlay: editor.html in #editor-frame over the whole window.
// The iframe has no bridge of its own; it asks the main window through postMessage
// (editor/protocol.ts) and gets the live compile results as `maatwerk-editor-update`.
//
// U10: the requests are typed and checked here. File access names one of the opdracht's three
// files (the path is built here, for the opdracht this editor was opened on); the image calls and
// the opdracht methods of the live editor always use that opdracht; only messages from the
// editor frame count.

import { forwardBerichtenChanges, handleEditorBerichten } from './editor-berichten';
import { errorCode, orFallback, userMessage } from '../bridge/errors';
import { confirmDialog } from '../components/dialog';
import { readPhoto } from '../components/avatar';
import { editorSubtitle } from '../domain/editor-header';
import {
  AI_PANEL_WIDTH,
  EDITOR_SPLIT,
  clampAiPanelWidth,
  clampEditorSplit,
  savedAiPanelWidth,
  savedEditorSplit,
} from '../domain/preferences';
import type { Observatie, Opdracht } from '../domain/types';
import {
  FLUSH_REQUEST,
  isEditorFile,
  type EditorFile,
  type EditorInfo,
  type EditorMessage,
  type EditorResponse,
} from '../editor/protocol';
import { beforeQuit } from '../services/quit-guard';
import { Store } from '../store';
import type { AiStart } from '../editor/ai-protocol';
import { handleAiRequest } from './editor-ai';
import { forgetPreviews } from '../screens/opdrachten/preview';
import { fullName } from '../domain/ids';
import { versionName } from '../domain/versies';

/** Live editor methods the iframe may call (ADR-0002 section 6: method allowlist). */
const EDITOR_METHODS = new Set([
  'editorOpen',
  'editorUpdate',
  'editorUnset',
  'editorRefresh',
  'editorResend',
  'editorComplete',
  'editorHover',
  'editorDefinition',
  'editorJumpFromClick',
  'editorJumpFromCursor',
  'projectFilesStatus',
  'restoreProjectFile',
  'bundledProjectFile',
]);
/** Of those, the ones whose first argument is the opdracht id. */
const OPDRACHT_METHODS = new Set(['editorOpen', 'projectFilesStatus', 'restoreProjectFile']);

let messageHandler: ((evt: MessageEvent) => void) | null = null;
/** Forwards the open opdracht's Berichten changes to the iframe (step 48). */
let unsubscribeBerichten: (() => void) | null = null;
let unsubscribeUpdates: (() => void) | null = null;
let session: number | null = null;
/** The AI conversation the next editor starts with (step 32c), taken by its first `info`. */
let pendingStart: AiStart | null = null;
/** The opdracht of the open editor: its AI run stops when the editor closes (review 32 M3). */
let openOpdrachtId: string | null = null;
/** Removes the editor's entry in the unsaved-work registry (review 1.0 M8). */
let offQuit: (() => void) | null = null;
/** Flush requests waiting for the iframe's `editor-flushed`. */
const flushWaiters: ((ok: boolean) => void)[] = [];

const overlay = () => document.getElementById('editor-overlay')!;
const frameEl = () => document.getElementById('editor-frame') as HTMLIFrameElement;

export function openEditor(opdracht: Opdracht, aiStart: AiStart | null = null): void {
  pendingStart = aiStart;
  openOpdrachtId = opdracht.id;
  const frame = frameEl();
  // The title names the version ("Vallen · Versie B", decision 151): the editor's header, the
  // window title and the page title of its preview.
  const params = new URLSearchParams({ id: opdracht.id, naam: versionName(opdracht) });
  delete frame.dataset.loaded; // see-through until it has the teacher's look (utils/frame-look.ts)
  frame.src = `editor.html?${params}`;
  overlay().classList.remove('hidden');

  if (messageHandler) window.removeEventListener('message', messageHandler);
  const handler = (evt: MessageEvent) => handleEditorMessage(evt, frame, opdracht, handler);
  messageHandler = handler;
  window.addEventListener('message', handler);
  unsubscribeBerichten?.();
  unsubscribeBerichten = forwardBerichtenChanges(frame, opdracht.id);
  unsubscribeUpdates?.();
  unsubscribeUpdates = window.maatwerk.onEditorUpdate((update) => {
    frame.contentWindow?.postMessage(
      { type: 'maatwerk-editor-update', update },
      window.location.origin,
    );
  });
  // The window close and the logout save the editor's files first (review 1.0 M3, M8): the
  // last autosave and any text a failed save kept; a failure makes them ask.
  offQuit?.();
  offQuit = beforeQuit(() => flushEditor(frame));
}

/** Asks the editor to save every file now; resolves false when one is still not saved. */
function flushEditor(frame: HTMLIFrameElement): Promise<boolean> {
  return new Promise((resolve) => {
    flushWaiters.push(resolve);
    frame.contentWindow?.postMessage({ type: FLUSH_REQUEST }, window.location.origin);
  });
}

/** The logged-in user for the editor's avatar (B-08): the same as the top bar, with the photo. */
async function userAvatar() {
  const user = Store.getActiveUser();
  if (!user) return null;
  const photo = user.foto ? await readPhoto(user.foto) : null;
  return {
    user: {
      voornaam: user.voornaam,
      achternaam: user.achternaam,
      afkorting: user.afkorting,
      kleur: user.kleur,
      isAdmin: user.isAdmin,
    },
    square: !!user.isAdmin || !!Store.getActiveRole(),
    name: fullName(user),
    photo,
  };
}

function editorInfo(opdracht: Opdracht): EditorInfo {
  // The latest version: the teacher may have changed vak or jaarlaag just before opening.
  const latest = (Store.getOpdrachtenSync() as Opdracht[]).find((o) => o.id === opdracht.id);
  return {
    subtitle: editorSubtitle(latest ?? opdracht),
    split: savedEditorSplit(Store.getActiveUser()) ?? EDITOR_SPLIT.initial,
    aiWidth: savedAiPanelWidth(Store.getActiveUser()) ?? AI_PANEL_WIDTH.initial,
    emojiFontUrl: window.maatwerk.emojiFontUrl(),
  };
}

/**
 * Logging out from the user menu over the editor (086): the unsaved-work registry saved the
 * editor (or the teacher chose to drop what failed), so it closes without asking again.
 */
export function closeEditorAfterLogout(): void {
  if (!overlay().classList.contains('hidden')) closeEditor();
}

function closeEditor(): void {
  pendingStart = null;
  offQuit?.();
  offQuit = null;
  // Closed by the editor itself: it saved first, or the teacher chose to drop the rest.
  for (const done of flushWaiters.splice(0)) done(true);
  // A run keeps nothing when stopped (decision 67); nobody would see its proposal.
  if (openOpdrachtId) void window.maatwerk.ai.stop(openOpdrachtId).catch(() => {});
  // The editor saved opdracht.typ without a new `_meta.rev`: the Opdrachten preview renders again.
  if (openOpdrachtId) forgetPreviews(openOpdrachtId);
  openOpdrachtId = null;
  const frame = frameEl();
  frame.src = '';
  overlay().classList.add('hidden');
  if (messageHandler) {
    window.removeEventListener('message', messageHandler);
    messageHandler = null;
  }
  unsubscribeUpdates?.();
  unsubscribeUpdates = null;
  unsubscribeBerichten?.();
  unsubscribeBerichten = null;
  if (session !== null) {
    window.maatwerk.editorClose(session).catch(() => {});
    session = null;
  }
}

/** The AI requests' view of the main window (step 32b): the teacher, the opdracht, its data. */
function aiContext(frame: HTMLIFrameElement, opdracht: Opdracht) {
  const user = Store.getActiveUser() as { id?: string } | null;
  const opdrachten = Store.getOpdrachtenSync() as Opdracht[];
  const latest = opdrachten.find((o) => o.id === opdracht.id) ?? opdracht;
  const observaties = (latest.vakken ?? []).flatMap(
    (v) => Store.getObservatiesSync(v) as Observatie[],
  );
  return {
    ai: window.maatwerk.ai,
    opdracht: latest,
    gebruiker: user?.id ?? null,
    opdrachten,
    observaties,
    async preview(text: string) {
      try {
        const r = await window.maatwerk.renderAssignmentSvg(latest.id, versionName(latest), text);
        return { pages: r.pages };
      } catch (e) {
        // A Typst compile keeps its diagnostics (userMessage).
        return { error: userMessage(e) };
      }
    },
    emit(runId: string, event: unknown) {
      frame.contentWindow?.postMessage(
        { type: 'maatwerk-ai-event', runId, event },
        window.location.origin,
      );
    },
    takeStart() {
      const start = pendingStart;
      pendingStart = null;
      return start;
    },
  };
}

/** Throws for a file the editor may not touch (U10). */
function fileOf(file: unknown): EditorFile {
  if (!isEditorFile(file)) throw new Error(`not allowed: file ${String(file)}`);
  return file;
}

function handleEditorMessage(
  evt: MessageEvent,
  frame: HTMLIFrameElement,
  opdracht: Opdracht,
  handler: (evt: MessageEvent) => void,
): void {
  // Only messages from our editor frame.
  if (evt.source !== frame.contentWindow) return;
  const msg = evt.data as EditorMessage | null;
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
  if (msg.type === 'editor-close') return closeEditor();
  if (msg.type === 'editor-flushed') {
    for (const done of flushWaiters.splice(0)) done(msg.ok === true);
    return;
  }
  // The avatar (086): the user menu over the editor, which stays open.
  if (msg.type === 'editor-user-menu') {
    document.getElementById('user-badge-btn')?.click();
    return;
  }
  // The header's message button (step 48b): the editor saved; the menu opens here.
  if (msg.type === 'editor-berichten') {
    closeEditor();
    document.getElementById('ber-btn')?.click();
    return;
  }
  const { id } = msg;
  const send = (response: Omit<EditorResponse, 'type' | 'id'>) =>
    frame.contentWindow?.postMessage(
      { type: 'maatwerk-response', id, ...response },
      window.location.origin,
    );
  // D25: a failed call is answered too (with `error`), so the editor's promise settles.
  const answer = (call: () => unknown) => {
    Promise.resolve()
      .then(call)
      .then(
        (result) => send({ result }),
        (err: unknown) =>
          send({
            error: userMessage(err),
            code: errorCode(err) ?? undefined,
          }),
      );
  };
  const path = (file: unknown) => `opdrachten/${opdracht.id}/${fileOf(file)}`;
  const api = window.maatwerk;

  switch (msg.type) {
    case 'maatwerk-read-text-versioned':
      return answer(() => api.readTextFileVersioned(path(msg.file)));
    case 'maatwerk-write-text':
      return answer(() => api.writeTextFile(path(msg.file), msg.content, msg.expectedHash));
    case 'maatwerk-save-copy':
      // C17 "Mijn versie bewaren als kopie": copy the opdracht, then put the editor text in it.
      return answer(async () => {
        const copy = (await Store.copyOpdracht(opdracht.id)) as Opdracht;
        // Checked against the copied file (n32): a write without a hash is refused.
        const copyPath = `opdrachten/${copy.id}/opdracht.typ`;
        const copied = await api.readTextFileVersioned(copyPath);
        await api.writeTextFile(copyPath, String(msg.content), copied?.hash ?? '');
        return { id: copy.id, naam: copy.naam };
      });
    case 'maatwerk-list-images':
      return answer(() => api.listOpdrachtImages(opdracht.id));
    case 'maatwerk-save-image':
      return answer(() =>
        api.saveOpdrachtImage(opdracht.id, msg.name, msg.ext, msg.base64, msg.overwrite),
      );
    case 'maatwerk-pick-image':
      return answer(() => api.pickImageFile());
    case 'maatwerk-import-image':
      return answer(() => api.importOpdrachtImage(opdracht.id, msg.token, msg.name, msg.overwrite));
    case 'maatwerk-clipboard-image':
      // No image or no access: both "nothing on the clipboard" to the editor.
      return answer(() => orFallback(api.readClipboardImage(), null, 'clipboard'));
    case 'maatwerk-editor': {
      const { method, args } = msg;
      if (!EDITOR_METHODS.has(method) || !Array.isArray(args))
        return send({ error: `not allowed: ${String(method)}` });
      // The opdracht methods only for the opdracht this editor was opened on (review 8b n7).
      if (OPDRACHT_METHODS.has(method) && args[0] !== opdracht.id)
        return send({ error: `not allowed: ${method} for another opdracht` });
      return answer(async () => {
        const call = (api as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[
          method
        ]!;
        const result = await call.apply(api, args);
        if (method === 'editorOpen') {
          const opened = (result as { session: number }).session;
          // Closed (or reopened) while opening: this session has no editor (review 8b m7).
          if (messageHandler !== handler) api.editorClose(opened).catch(() => {});
          else session = opened;
        }
        return result;
      });
    }
    case 'maatwerk-confirm':
      // The app's own dialog: in Tauri, tauri-plugin-dialog replaces window.confirm with an
      // async function, so a native confirm in the iframe never asks (M-OPD-9, review 8b m6).
      return answer(() =>
        confirmDialog(String(msg.message ?? ''), {
          okLabel: String(msg.okLabel ?? 'OK'),
          danger: msg.danger === true,
        }),
      );
    case 'maatwerk-get-data-dir':
      return answer(() => api.getDataDir());
    case 'maatwerk-user-avatar':
      return answer(userAvatar);
    case 'maatwerk-editor-info':
      return answer(() => editorInfo(opdracht));
    case 'maatwerk-set-split':
      // F-16: saved per user (decision 3); a failed save only loses the position.
      return answer(async () => {
        if (typeof msg.split !== 'number' || !Number.isFinite(msg.split))
          throw new Error('not allowed: split');
        if (!Store.getActiveUser()) return false;
        await Store.savePreferences({ editorSplit: clampEditorSplit(msg.split) });
        return true;
      });
    case 'maatwerk-set-ai-width':
      // The AI panel's width, saved per user like the divider.
      return answer(async () => {
        if (typeof msg.width !== 'number' || !Number.isFinite(msg.width))
          throw new Error('not allowed: width');
        if (!Store.getActiveUser()) return false;
        await Store.savePreferences({ aiPanelWidth: clampAiPanelWidth(msg.width) });
        return true;
      });
    case 'maatwerk-ai':
      return answer(() => handleAiRequest(msg.method, msg.args, aiContext(frame, opdracht)));
    case 'maatwerk-berichten':
      return answer(() => handleEditorBerichten(msg.method, msg.args, opdracht));
    default:
      return send({ error: `not allowed: ${String((msg as { type: string }).type)}` });
  }
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The editor iframe's line to the main window (split from editor-init.js in step 44b). The
// iframe has no bridge of its own: every file, compile and AI call is a message to the main
// window (modals/editor.ts, protocol in protocol.ts), answered with `maatwerk-response`.

import { failureText } from './failure';
import type { EditorNotice, EditorRequest, EditorResponse } from './protocol';
import { setStatus } from './status';

type Pending = { resolve: (result: unknown) => void; reject: (err: Error) => void };

let seq = 0;
const pending = new Map<number, Pending>();

/**
 * U10: only the app's own pages may answer (the same origin; no other origin can post here).
 * Not by `evt.source`: WebKit reports answers that the main window posts from a promise
 * callback with this frame itself as the source (seen on CI, Linux and macOS, and in WebKit).
 */
function fromApp(evt: MessageEvent): boolean {
  return evt.origin === window.location.origin;
}

/** Every message of the main window (answers, preview updates, AI events). */
export function onAppMessage(handler: (msg: unknown) => void): void {
  window.addEventListener('message', (evt) => {
    if (fromApp(evt)) handler(evt.data);
  });
}

onAppMessage((data) => {
  const msg = data as Partial<EditorResponse> | null;
  if (msg?.type !== 'maatwerk-response' || msg.id === undefined) return;
  const call = pending.get(msg.id);
  if (!call) return;
  pending.delete(msg.id);
  if (msg.error !== undefined) call.reject(Object.assign(new Error(msg.error), { code: msg.code }));
  else call.resolve(msg.result);
});

/** The request types; `T` is the answer's shape, as the caller expects it. */
type RequestType = EditorRequest['type'];
type RequestData<K extends RequestType> = Omit<Extract<EditorRequest, { type: K }>, 'type'>;

/**
 * Asks the main window. Rejects when it answers with `error` (D25: the reference never
 * answered a failed call, so the promise stayed pending forever).
 */
export function ask<T = unknown, K extends RequestType = RequestType>(
  type: K,
  data?: RequestData<K>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
    window.parent.postMessage({ type, id, ...data }, window.location.origin);
  });
}

/** Untyped variant for the AI client, which builds its own requests (ai-protocol.ts). */
export function askRaw(type: string, data: Record<string, unknown> = {}): Promise<unknown> {
  return ask(type as RequestType, data as never);
}

/**
 * `ask` for the figure and clipboard actions: a failed call (D25) shows the reason in the
 * status pill and yields `fallback` instead of an unhandled rejection (review 3a m3).
 */
export function askOr<T, K extends RequestType>(
  type: K,
  data: RequestData<K>,
  fallback: T | ((err: Error) => T),
): Promise<T> {
  return ask<T, K>(type, data).catch((err: Error) => {
    setStatus('Fout bij afbeelding', failureText(err));
    return typeof fallback === 'function' ? (fallback as (e: Error) => T)(err) : fallback;
  });
}

/** A live editor bridge method through the main window (allowlist in modals/editor.ts). */
export function callEditor<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
  return ask<T, 'maatwerk-editor'>('maatwerk-editor', { method, args });
}

/**
 * Asks the teacher in the app's own dialog (in the main window). Never the native
 * window.confirm: in Tauri, tauri-plugin-dialog makes it async, so it returns a Promise and
 * `!window.confirm(...)` never stops anything (M-OPD-9). False when it cannot be shown.
 */
export function askConfirm(
  message: string,
  { okLabel = 'OK', danger = false }: { okLabel?: string; danger?: boolean } = {},
): Promise<boolean> {
  return ask<unknown, 'maatwerk-confirm'>('maatwerk-confirm', { message, okLabel, danger }).then(
    (ok) => ok === true,
    () => false,
  );
}

/** Tells the main window to close the editor (and log out, for the avatar). */
export function notifyParent(type: EditorNotice['type']): void {
  window.parent.postMessage({ type }, window.location.origin);
}

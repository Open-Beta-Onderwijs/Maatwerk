// SPDX-License-Identifier: AGPL-3.0-or-later

// The main window's side of Berichten in the editor iframe (step 48, design 3.3). The iframe
// has no bridge: it asks for the open opdracht's thread only, and gets the context as data
// (suggestion lists, role lines, who and what still exists) because the store lives here.
// A change to the thread on disk is forwarded as `maatwerk-berichten-changed`.

import type { MessageInput } from '../bridge/api';
import { opdrachtThreadContext } from '../components/berichten/opdracht';
import { onThreadsChanged, threadList } from '../components/berichten/threads';
import { opdrachtThreadId, totalUnread } from '../domain/berichten';
import type {
  BerichtenMethod,
  EditorBerichtenContext,
  EditorBerichtenUser,
} from '../editor/protocol';
import type { Opdracht } from '../domain/types';
import { Store } from '../store';
import * as Sync from '../sync';

const METHODS: ReadonlySet<string> = new Set<BerichtenMethod>([
  'context',
  'unread',
  'unreadAll',
  'thread',
  'post',
  'edit',
  'delete',
  'markRead',
]);

/** Answers one `maatwerk-berichten` request for the editor of `opdracht`. */
export async function handleEditorBerichten(
  method: unknown,
  args: unknown,
  opdracht: Opdracht,
): Promise<unknown> {
  if (typeof method !== 'string' || !METHODS.has(method) || !Array.isArray(args))
    throw new Error(`not allowed: berichten ${String(method)}`);
  const me = Store.getActiveUser()?.id;
  if (!me || Store.isGast()) return method === 'context' ? null : 0;
  const api = window.maatwerk;
  const thread = opdrachtThreadId(opdracht.id);
  switch (method as BerichtenMethod) {
    case 'context': {
      const latest =
        (Store.getOpdrachtenSync() as Opdracht[]).find((o) => o.id === opdracht.id) ?? opdracht;
      const ctx = await opdrachtThreadContext(latest, me);
      const users = [...ctx.users.values()].map((u): EditorBerichtenUser => ({
        id: u.id,
        voornaam: u.voornaam,
        tussenvoegsel: u.tussenvoegsel,
        achternaam: u.achternaam,
        afkorting: u.afkorting,
        kleur: u.kleur,
        isAdmin: u.isAdmin,
        actief: u.actief,
      }));
      const observaties = ctx.suggestions('#');
      const out: EditorBerichtenContext = {
        me,
        title: ctx.title,
        audience: ctx.audience,
        users,
        colleagues: ctx.suggestions('@'),
        observaties,
        roles: Object.fromEntries(users.map((u) => [u.id, ctx.roleOf?.(u.id, []) ?? ''])),
        obsIds: observaties.map((o) => o.id),
      };
      return out;
    }
    case 'unread': {
      const rows = await threadList();
      return rows.find((r) => r.thread === thread)?.unread ?? 0;
    }
    case 'unreadAll':
      return totalUnread(await threadList());
    case 'thread':
      return api.berichtenThread(thread);
    case 'post':
      return api.berichtenPost(thread, args[0] as MessageInput);
    case 'edit':
      return api.berichtenEdit(thread, String(args[0]), args[1] as MessageInput);
    case 'delete':
      return api.berichtenDelete(thread, String(args[0]));
    case 'markRead': {
      const at = await api.berichtenMarkRead(thread);
      // The editor window's read mark changed the own user file (review 48 m2).
      void Store.refreshOwnUser().catch(() => undefined);
      return at;
    }
  }
}

/**
 * Forwards changes of the opdracht's thread to the iframe, and of any thread or the read state
 * (the header button's count); returns the unsubscribe.
 */
export function forwardBerichtenChanges(frame: HTMLIFrameElement, opdrachtId: string): () => void {
  const thread = opdrachtThreadId(opdrachtId);
  const post = (type: string) => frame.contentWindow?.postMessage({ type }, window.location.origin);
  const any = () => post('maatwerk-berichten-any');
  const offs = [
    Sync.on('bericht', (ev) => {
      if (ev.id === thread) post('maatwerk-berichten-changed');
    }),
    onThreadsChanged(any),
  ];
  return () => offs.forEach((off) => off());
}

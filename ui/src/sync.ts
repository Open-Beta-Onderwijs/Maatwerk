// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Routes changes made by other teachers (reported by the file watcher) to the parts of the UI
 * that care about them.
 *
 * Each changed file first brings the Store cache up to date (`Store.applyExternalChange`), then
 * every subscriber of that change type is called with the change description
 * (`ExternalChange`). Screens and modals subscribe when they are built and unsubscribe when they
 * are torn down:
 *
 *   const off = Sync.on('scores', (ev) => { ... });   // later: off();
 *
 * Type '*' receives every change.
 */

import type { DataChange } from './bridge/api';
import { fullName } from './domain/ids';
import type { Student } from './domain/types';
import { type ChangeType, type ExternalChange, Store } from './store';

/** A change type to subscribe to; '*' is every change. */
export type SyncType = ChangeType | '*';
/** The change a subscriber of `T` receives. */
export type SyncEventOf<T extends SyncType> = T extends ChangeType
  ? ExternalChange<T>
  : ExternalChange;

type Handler = (ev: ExternalChange) => unknown;

const handlers = new Map<SyncType, Set<Handler>>();
let started = false;

export function on<T extends SyncType>(
  type: T,
  handler: (ev: SyncEventOf<T>) => unknown,
): () => void {
  let set = handlers.get(type);
  if (!set) handlers.set(type, (set = new Set()));
  // Dispatch calls it only with changes of `type` (or any, for '*').
  const h = handler as Handler;
  set.add(h);
  return () => {
    handlers.get(type)?.delete(h);
  };
}

function dispatch(ev: ExternalChange): void {
  for (const type of [ev.type, '*'] as const) {
    for (const handler of [...(handlers.get(type) ?? [])]) {
      try {
        handler(ev);
      } catch (e) {
        console.error('[sync] handler failed for', ev.relPath, e);
      }
    }
  }
}

// Changes are processed one at a time, in the order the watcher reported them.
let queue = Promise.resolve();

type Change = Pick<DataChange, 'relPath' | 'kind' | 'meta'>;

function enqueue(change: Change): Promise<void> {
  queue = queue.then(async () => {
    try {
      const ev = await Store.applyExternalChange(change);
      console.debug('[sync]', ev.kind, ev.relPath, ev.inScope ? '(in scope)' : '');
      dispatch(ev);
    } catch (e) {
      console.error('[sync] could not process', change.relPath, e);
    }
  });
  return queue;
}

export function start(): void {
  if (started) return;
  started = true;
  window.maatwerk.onDataChanged((changes) => {
    for (const change of changes) void enqueue(change);
  });
}

/** What a students-file change did to one student (compared as JSON). */
export function studentChange(
  ev: ExternalChange<'students'>,
  id: string,
): 'same' | 'changed' | 'removed' {
  const find = (list: Student[] | null) =>
    JSON.stringify((list ?? []).find((s) => s.id === id) ?? null);
  const after = find(ev.after);
  if (find(ev.before) === after) return 'same';
  return after === 'null' ? 'removed' : 'changed';
}

/**
 * A file this app changed outside the Store ("Herstellen uit snapshot", backlog 7b): the
 * watcher does not echo own writes, so it goes through the same path as a colleague's change.
 * The Store and every open screen are up to date when the promise resolves.
 */
export function refresh(relPath: string): Promise<void> {
  return enqueue({ relPath, kind: 'changed', meta: null });
}

/** Full name of the user who made a background change, or 'een collega' if unknown. */
export async function changedByName(ev: ExternalChange): Promise<string> {
  const after = ev.after as { _meta?: { updatedBy?: unknown } } | null;
  const id = ev.meta?.updatedBy ?? after?._meta?.updatedBy;
  const user =
    typeof id === 'string' && id ? (await Store.loadUsers()).find((u) => u.id === id) : null;
  return user ? fullName(user) : 'een collega';
}

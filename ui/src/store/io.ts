// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Writes. `update()` re-reads a file from disk, applies a mutator and writes the result only if
 * nobody changed the file in between (compare-and-swap on a content hash, checked by the core);
 * on a conflict it starts over with the fresh file. Writes per file are serialised.
 */

import { stampMeta as stampMetaBy } from '../domain/ids';
import { errorCode, refusalReason, userMessage, type BackendError } from '../bridge/errors';
import { decode, encode } from '../domain/v2';
import { READ_ONLY_CODE, noteReadOnly, readOnlyError } from '../services/read-only';
import { changed, invalidate } from './cache';
import { getActiveUser } from './session';
import type { StoreError } from './types';

/** The `code` of an Error from a refused write (review 21 n7). */
export const SAVE_FAILED = 'save_failed';

const writeQueues = new Map<string, Promise<unknown>>();

/** Runs `fn` after all earlier queued work on `relPath` (own writes, external refreshes). */
export function serialize<T>(relPath: string, fn: () => Promise<T>): Promise<T> {
  const queued = (writeQueues.get(relPath) ?? Promise.resolve()).then(fn, fn);
  const tail: Promise<unknown> = queued.catch(() => {});
  writeQueues.set(relPath, tail);
  // Settled and still the last in line: forget the path (review 1.0 n33).
  void tail.then(() => {
    if (writeQueues.get(relPath) === tail) writeQueues.delete(relPath);
  });
  return queued;
}

/** Paths with queued work; for tests. */
export function queuedPathCount(): number {
  return writeQueues.size;
}

/**
 * Applies `mutator(current, onDisk)` to the latest version on disk and writes it. `current` is
 * the on-disk data (or `fallback()` when the file is absent) and may be mutated; `onDisk` is
 * null for a new file. Throwing from the mutator aborts the write.
 */
export function update<T>(
  relPath: string,
  mutator: (current: T, onDisk: T | null) => T,
  fallback: () => T | null = () => null,
): Promise<T> {
  const run = async (): Promise<T> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const read = await readVersioned(relPath);
      const onDisk = decode(relPath, read.data) as T | null;
      const next = mutator((onDisk ?? fallback()) as T, onDisk);
      try {
        await window.maatwerk.writeJson(relPath, encode(relPath, next, read.data), {
          cas: true,
          expectedHash: read.hash,
        });
      } catch (e) {
        if (errorCode(e) !== 'conflict') throw refusedWrite(relPath, e);
        continue;
      }
      changed();
      return next;
    }
    throw saveFailed(relPath, 'conflict');
  };
  return serialize(relPath, run);
}

/**
 * A write the backend refused: the message as before (logs, Probleem melden), plus `code`
 * SAVE_FAILED, the `relPath` and the backend's `reason` (a core refusal's Dutch text).
 */
export function saveFailed(relPath: string, reason: unknown): StoreError {
  return Object.assign(new Error(`Save failed for ${relPath}: ${String(reason)}`), {
    code: SAVE_FAILED,
    relPath,
    reason,
  });
}

/** Thrown when saving an object someone else saved after it was loaded here (shell/notices.ts shows it). */
export function conflictError(meta: { updatedBy?: string | null } | null | undefined): StoreError {
  return Object.assign(new Error('conflict'), {
    code: 'conflict',
    updatedBy: meta?.updatedBy ?? null,
  });
}

/** The `updatedBy` the core's conflict error carries, if any. */
export function conflictDetails(e: unknown): { updatedBy: string | null } {
  const by = (e as { details?: { updatedBy?: unknown } } | null)?.details?.updatedBy;
  return { updatedBy: typeof by === 'string' ? by : null };
}

/** A write or delete the core refused: the read-only error, or SAVE_FAILED with the core's reason. */
function refusedWrite(relPath: string, error: unknown): StoreError {
  const reason = refusalReason(error);
  if (reason === READ_ONLY_CODE) {
    noteReadOnly();
    return readOnlyError();
  }
  return saveFailed(relPath, reason);
}

/**
 * Deletes a file. A delete the core refused (an edit lock, read-only, a guest) throws, so the
 * caller shows no "verwijderd" and the item stays (review 41 M3).
 */
export async function deleteFile(relPath: string): Promise<void> {
  try {
    await window.maatwerk.deleteFile(relPath);
  } catch (e) {
    throw refusedWrite(relPath, e);
  }
  changed();
}

/**
 * readJsonVersioned. Any failed read throws a plain Error without a code, as before step 44b
 * (review 44 m1: a tampered file too), with the teacher's text; the path and the backend's English
 * message go to the log only (ultrareview 1.0 U1). Corrupt JSON carries its hash: saving with that hash
 * replaces exactly the unreadable file (review 4a m4).
 */
async function readVersioned(relPath: string): Promise<{ data: unknown; hash: string | null }> {
  try {
    return await window.maatwerk.readJsonVersioned(relPath);
  } catch (e) {
    const error = e as BackendError;
    const hash = errorCode(e) === 'corrupt_json' ? (error.details?.found ?? null) : null;
    console.warn(`[store] ${relPath} not read:`, error?.message ?? e);
    throw Object.assign(new Error(userMessage(e)), { unreadableHash: hash });
  }
}

/**
 * Whole-file editors (RTTI templates): read a file with its content hash and write it back only
 * if it is still that version (ADR-0003 C6).
 */
export function loadVersioned(relPath: string): Promise<{ data: unknown; hash: string | null }> {
  return readVersioned(relPath);
}

/** Writes `data` if the file is still at `hash`; a conflict throws an error with code 'conflict'. */
export async function saveVersioned(
  relPath: string,
  data: unknown,
  hash: string | null | undefined,
): Promise<string | undefined> {
  let written: string;
  try {
    written = await window.maatwerk.writeJson(relPath, data, {
      cas: true,
      expectedHash: hash ?? null,
    });
  } catch (e) {
    // The core names the colleague from the file's `_meta.updatedBy` (reviews 41 n9, 44 n6).
    if (errorCode(e) === 'conflict') throw conflictError(conflictDetails(e));
    throw refusedWrite(relPath, e);
  }
  changed();
  invalidate(relPath);
  return written;
}

/** Version info stored in single-object files (exams, groups, observaties, opdrachten). */
export function stampMeta<T extends object>(obj: T, onDisk: T | null) {
  return stampMetaBy(obj, onDisk, getActiveUser()?.id ?? null);
}

/**
 * Saves a single-object file. `baseRev` is the `_meta.rev` of the version the edit started
 * from; if the file on disk has moved on since, nothing is written. `force`: overwrite
 * regardless (deliberate replacements such as a CSV import).
 */
export function saveEntity<T extends { _meta?: { rev?: number; updatedBy?: string | null } }>(
  relPath: string,
  entity: T,
  baseRev: number | undefined,
  { force = false }: { force?: boolean } = {},
): Promise<T> {
  return update<T>(relPath, (_current, onDisk) => {
    if (!force && onDisk && (onDisk._meta?.rev ?? 0) !== (baseRev ?? 0)) {
      throw conflictError(onDisk._meta);
    }
    return stampMeta({ ...entity }, onDisk);
  });
}

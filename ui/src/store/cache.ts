// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The Store's cache (step 44: typed maps instead of one Proxy whose keys mixed file paths with
 * list keys).
 *
 * `generation` counts changes to cached data (Step 7c): screens keep their DOM while it is
 * unchanged. Replacing or dropping a cached entry counts; filling an empty one from disk does
 * not (the data did not change). In-place edits of cached arrays happen only next to a write or
 * an external change, which count through `changed()`.
 */

import type { Exam, Group, Observatie, Opdracht } from '../domain/types';
import type { Rubric } from '../domain/rubric';
import { errorCode, isUnusableFolder, orFallback } from '../bridge/errors';
import { decode } from '../domain/v2';
import type { User } from './types';

let generation = 0;

/** Counts a change to cached data. */
export function changed(): void {
  generation++;
}

/** Grows whenever cached data changes (own writes, external changes). */
export function currentGeneration(): number {
  return generation;
}

/** A Map whose replacing `set` and whose `delete` of a present entry count as a change. */
class TrackedMap<K, V> extends Map<K, V> {
  override set(key: K, value: V): this {
    const old = super.get(key);
    if (old !== undefined && old !== value) changed();
    return super.set(key, value);
  }
  override delete(key: K): boolean {
    if (super.get(key) !== undefined) changed();
    return super.delete(key);
  }
}

/** One cached value (the user list, the opdrachten), tracked like a map entry. */
class TrackedSlot<V> {
  #value: V | undefined;
  get(): V | undefined {
    return this.#value;
  }
  set(value: V): void {
    if (this.#value !== undefined && this.#value !== value) changed();
    this.#value = value;
  }
  clear(): void {
    if (this.#value !== undefined) changed();
    this.#value = undefined;
  }
}

/** The key of a year's list per vak; `ALL` is the admin's list of every vak's groups. */
export const ALL = '*';
export const listKey = (year: string, subject: string | null): string =>
  `${year}/${subject ?? ALL}`;
/** The year of a list key. */
export const yearOfKey = (key: string): string => key.slice(0, key.indexOf('/'));

export const cache = {
  /** Decoded files by path (students, scores, config, school, instellingen); null: no file. */
  files: new TrackedMap<string, unknown>(),
  /** Exams per year and vak: `listKey(year, subject)`. */
  exams: new TrackedMap<string, Exam[]>(),
  /** Groups per year and vak; `listKey(year, null)` holds every vak's (the admin's). */
  groups: new TrackedMap<string, Group[]>(),
  /** Observaties per vak. */
  observaties: new TrackedMap<string, Observatie[]>(),
  /** Rubrics per vak. */
  rubrics: new TrackedMap<string, Rubric[]>(),
  users: new TrackedSlot<User[]>(),
  opdrachten: new TrackedSlot<Opdracht[]>(),
};

/** The cached file at `relPath`, typed by the caller; undefined when not cached. */
export function cachedFile<T>(relPath: string): T | undefined {
  return cache.files.get(relPath) as T | undefined;
}

// External changes per path while a read is in flight (backlog 7c): a change reported before a
// read returns is skipped by applyExternalChange when nothing is cached yet, so the read's older
// content would stay until the next login. Each change bumps a counter; a read that started
// before the path's last change reads again (one file) or caches nothing (a folder).
let externalTick = 0;
const changedAt = new Map<string, number>(); // relPath -> externalTick of its last change

/** The tick to compare a read with: take it before the read starts. */
export function readTick(): number {
  return externalTick;
}

/** Notes an external change of `relPath`. */
export function noteExternalChange(relPath: string): void {
  changedAt.set(relPath, ++externalTick);
  // Bounded (review 41 n5): a read compares with the tick it started at, and no read runs while
  // a thousand colleague changes arrive, so entries that old are never asked about again.
  if (changedAt.size > PRUNE_AT)
    for (const [path, tick] of changedAt)
      if (tick < externalTick - KEEP_TICKS) changedAt.delete(path);
}
const PRUNE_AT = 2000;
const KEEP_TICKS = 1000;

/** Whether `relPath` changed externally after `tick`. */
export function changedSince(relPath: string, tick: number): boolean {
  return (changedAt.get(relPath) ?? -1) > tick;
}

/**
 * A JSON file from disk, null when missing or unreadable (the screens run on without it; the
 * stamp and tamper notices report unreadable files). An unusable data folder still throws.
 */
export function readOrNull(relPath: string): Promise<unknown> {
  return orFallback(window.maatwerk.readJson(relPath), null, 'store');
}

/** What `readChanged` gives for a file that exists but could not be read now. */
export const UNREADABLE = Symbol('unreadable');

/**
 * Re-reads a file that changed: null when it is gone (or no longer for this login), `UNREADABLE`
 * when the read failed (OneDrive still syncing, damaged). That is not a deleted file: the caller
 * keeps what it has (review 1.0 m11).
 */
export async function readChanged(relPath: string): Promise<unknown> {
  try {
    return decode(relPath, await window.maatwerk.readJson(relPath));
  } catch (e) {
    if (isUnusableFolder(e)) throw e;
    if (errorCode(e) === 'forbidden') return null;
    console.warn('[store]', e instanceof Error ? e.message : e);
    return UNREADABLE;
  }
}

/**
 * Cached data that is out of date because the changed file could not be read: path -> reading it
 * again. The screens keep the last known version; the next load of the data tries once more.
 */
const outdated = new Map<string, () => Promise<unknown>>();

export function markOutdated(relPath: string, reread: () => Promise<unknown>): void {
  outdated.set(relPath, reread);
}

/** The file changed again: that read decides. */
export function clearOutdated(relPath: string): void {
  outdated.delete(relPath);
}

/** Reads the outdated files whose path starts with `prefix` again; for the loads below. */
export async function refreshOutdated(prefix: string): Promise<void> {
  for (const [path, reread] of [...outdated]) {
    if (!path.startsWith(prefix)) continue;
    outdated.delete(path);
    await reread();
  }
}

/** A file from the cache or disk (decoded); a newer cached version wins over the read. */
export async function load<T>(relPath: string): Promise<T | null> {
  if (outdated.size) await refreshOutdated(relPath);
  const hit = cache.files.get(relPath);
  if (hit !== undefined) return hit as T | null;
  for (let attempt = 0; ; attempt++) {
    const started = externalTick;
    const data = decode(relPath, await readOrNull(relPath));
    // A newer version may have been cached meanwhile (an own write, a refresh): keep it.
    const now = cache.files.get(relPath);
    if (now !== undefined) return now as T | null;
    if (changedSince(relPath, started) && attempt < 3) continue;
    cache.files.set(relPath, data);
    return data as T | null;
  }
}

/** Forgets a cached file: the next read takes it from disk. */
export function invalidate(relPath: string): void {
  cache.files.delete(relPath);
}

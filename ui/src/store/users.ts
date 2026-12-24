// SPDX-License-Identifier: AGPL-3.0-or-later

/** Users (gebruikers/<id>.json, ADR-0003 C16), school.json, instellingen.json, the local session. */

import { stampMeta as stampMetaBy } from '../domain/ids';
import { type Preferences, withPreferences } from '../domain/preferences';
import { orFallback } from '../bridge/errors';
import { decode } from '../domain/v2';
import { READ_ONLY_CODE, isReadOnly } from '../services/read-only';
import { cache, cachedFile, changed, invalidate, load, readOrNull, refreshOutdated } from './cache';
import { conflictError, saveEntity, serialize, stampMeta, update } from './io';
import { getActiveUser, replaceActiveUser, withActiveYear } from './session';
import type { Config, FilterState, LocalSession, School, StoreError, User } from './types';

// ── Users ──────────────────────────────────────────────────────────────────
export async function loadUsers(): Promise<User[]> {
  await refreshOutdated('gebruikers/');
  let users = cache.users.get();
  if (users === undefined) {
    const all = (await window.maatwerk.readAllJson('gebruikers')) as (User | null)[];
    users = all.filter((u): u is User => Boolean(u?.id));
    cache.users.set(users);
  }
  return users;
}

/** Puts a saved user in the cached list (replacing the one with its id). */
function putUser(users: User[], user: User): void {
  const i = users.findIndex((u) => u.id === user.id);
  if (i >= 0) users[i] = user;
  else users.push(user);
}

/**
 * A user record written by the backend (PIN commands, Step 7b) or saved here: own writes are not
 * echoed by the watcher, so the cache is updated here.
 */
export function cacheUser(user: User): void {
  const users = cache.users.get();
  if (!users || !user?.id) return;
  putUser(users, user);
  if (getActiveUser()?.id === user.id) replaceActiveUser(user);
  else changed();
}

/** The latest file of user `id` with `edit` applied, without a rev check (own settings). */
async function updateOwnFile(id: string, edit: (current: User) => User): Promise<User> {
  const saved = await update<User>(`gebruikers/${id}.json`, (current, onDisk) => {
    if (!onDisk) throw new Error('Je gebruikersgegevens bestaan niet meer. Vraag de beheerder.');
    // The id captured by the caller: a logout during the write must not stamp the next user.
    return stampMetaBy(edit(current), onDisk, id);
  });
  cacheUser(saved);
  return saved;
}

/**
 * The logged-in teacher's own settings (theme, accent, active year; F-18, F-21): merged into the
 * latest user file on disk, without a rev check, so a change an admin made meanwhile is kept.
 */
export async function savePreferences(patch: Preferences): Promise<User | null> {
  const user = getActiveUser();
  if (!user?.id) return null;
  // Applied at once, also when the save fails (the look is already on screen); a new active
  // year makes the kept screens render again.
  replaceActiveUser(withPreferences(user, patch));
  // Read-only (review 15 M2): looking around stays possible, nothing is saved.
  if (isReadOnly()) return null;
  try {
    return await updateOwnFile(user.id, (current) => withPreferences(current, patch));
  } catch (e) {
    if ((e as StoreError)?.code === READ_ONLY_CODE) return null; // the banner says why
    throw e;
  }
}

/** F-19: the logged-in user's own photo (a path under afbeeldingen/, or null), as preferences. */
export async function saveOwnPhoto(foto: string | null): Promise<User | null> {
  const user = getActiveUser();
  if (!user?.id) return null;
  return updateOwnFile(user.id, (current) => ({ ...current, foto }));
}

/**
 * One file per user (C16): saving checks the rev the edit started from, so two admins editing
 * the same user no longer overwrite each other silently.
 */
export async function upsertUser(user: User, baseRev = user._meta?.rev): Promise<User> {
  const saved = await saveEntity(`gebruikers/${user.id}.json`, user, baseRev);
  putUser(await loadUsers(), saved);
  // The admin editing their own record: the session shows the new name at once (review 49 M1).
  if (getActiveUser()?.id === saved.id) replaceActiveUser(saved);
  return saved;
}

// ── School and config ──────────────────────────────────────────────────────
export async function loadSchool(): Promise<School | null> {
  return load<School>('school.json');
}

/** Forgets the cached school, so the next loadSchool reads the file. */
export function invalidateSchool(): void {
  invalidate('school.json');
}

/**
 * Applies a change to the latest school.json on disk, so a change another teacher made in the
 * meantime is kept (ADR-0003 C6). `change` is an object of fields to set or a function that
 * edits the school in place. With `baseRev` (the `_meta.rev` the form was loaded with) a school
 * saved by someone else since is a conflict instead (C16), as for exams and groups.
 */
export async function updateSchool(
  change: Partial<School> | ((school: School) => void),
  baseRev?: number,
): Promise<School> {
  const school = await update<School>(
    'school.json',
    (current, onDisk) => {
      if (baseRev !== undefined && onDisk && (onDisk._meta?.rev ?? 0) !== (baseRev ?? 0)) {
        throw conflictError(onDisk._meta);
      }
      if (typeof change === 'function') change(current);
      else Object.assign(current, change);
      return stampMeta(current, onDisk);
    },
    () => ({}),
  );
  cache.files.set('school.json', school);
  return school;
}

export async function getConfig(): Promise<Config> {
  return withActiveYear(await load<Partial<Config>>('config.json'));
}

/**
 * A file written by the backend outside the Store ("Herstellen uit snapshot", Step 7b): the next
 * read takes it from disk. Year data (exams, groups, scores) reloads at the next login.
 */
export function forgetFile(relPath: string): void {
  if (relPath.startsWith('gebruikers/')) cache.users.clear();
  else invalidate(relPath);
}

// ── Instellingen (instellingen.json, Step 7b; admin) ───────────────────────
/**
 * Always read fresh (another admin may have saved), but keep the cached object when nothing
 * changed: dropping it counted as a data change, so the kept screens rendered once more for
 * nothing (review 7c m4, step 38.6).
 */
/** `instellingen.json`, or null when the school has none yet. */
export type Instellingen = Record<string, unknown>;

export async function loadInstellingen(): Promise<Instellingen | null> {
  const rel = 'instellingen.json';
  const fresh = decode(rel, await readOrNull(rel)) as Instellingen | null;
  const old = cachedFile<Instellingen | null>(rel);
  if (old !== undefined && JSON.stringify(old) === JSON.stringify(fresh)) return old;
  cache.files.set(rel, fresh);
  return fresh;
}

export async function saveInstellingen(
  data: Record<string, unknown>,
  baseRev: number | undefined,
): Promise<unknown> {
  const saved = await saveEntity('instellingen.json', data, baseRev);
  cache.files.set('instellingen.json', saved);
  return saved;
}

// ── Session (machine-local, not synced) ────────────────────────────────────
/** The machine-local session file; null when missing or unreadable (a fresh login then). */
async function readLocalSession(): Promise<LocalSession | null> {
  const session = await orFallback(window.maatwerk.readLocalSession(), null, 'session');
  return session as LocalSession | null;
}

async function readSession(): Promise<LocalSession> {
  return (await readLocalSession()) ?? {};
}

/** The `serialize` key of the local session file; no data-folder path looks like it. */
const LOCAL_SESSION_QUEUE = '<local session>';

/**
 * Read-modify-write of the local session file, one at a time (review 1.0 n34): a login and a
 * filter change at once would otherwise lose one update.
 */
function updateSession(change: (existing: LocalSession) => LocalSession): Promise<void> {
  return serialize(LOCAL_SESSION_QUEUE, async () => {
    await window.maatwerk.writeLocalSession(change(await readSession()));
  });
}

export function saveLastSession(subject: string, userId: string): Promise<void> {
  return updateSession((existing) => ({
    ...existing,
    lastSubject: subject,
    lastUserId: userId,
  }));
}

export async function loadLastSession(): Promise<LocalSession | null> {
  return readLocalSession();
}

/** The filter bar's state; the lists may be Sets. */
export interface FilterInput {
  schoolsoorten: Iterable<string>;
  jaarlagen: Iterable<string>;
  vakken?: Iterable<string>;
  eigenOnly: boolean;
  lijsten?: FilterState['lijsten'];
  tabs?: FilterState['tabs'];
}

export function saveFilterState(userId: string, state: FilterInput): Promise<void> {
  // Copied now: the caller's Sets may change before the queued write runs.
  const filters: FilterState = {
    schoolsoorten: [...state.schoolsoorten],
    jaarlagen: [...state.jaarlagen],
    ...(state.vakken ? { vakken: [...state.vakken] } : {}),
    eigenOnly: state.eigenOnly,
    ...(state.lijsten ? { lijsten: state.lijsten } : {}),
    ...(state.tabs ? { tabs: state.tabs } : {}),
  };
  return updateSession((existing) => ({
    ...existing,
    filtersByUser: { ...existing.filtersByUser, [userId]: filters },
  }));
}

export async function loadFilterState(userId: string): Promise<FilterState | null> {
  return (await readSession()).filtersByUser?.[userId] ?? null;
}

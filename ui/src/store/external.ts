// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * External changes (other teachers, reported by the watcher): brings the cache up to date for
 * one changed file and describes the change. Only data that is already cached is re-read; the
 * rest loads lazily as before. `generation` grows only where cached data changed (review 7c M2):
 * a colleague's save in another vak or of an unread file keeps the kept screens.
 *
 * A changed file that cannot be read now is not a deleted one (review 1.0 m11): the cache keeps
 * its last known version (`after` is `before`) and the next load of that data reads it again.
 */

import type { DataChange } from '../bridge/api';
import {
  UNREADABLE,
  cache,
  cachedFile,
  changed,
  clearOutdated,
  listKey,
  markOutdated,
  noteExternalChange,
  readChanged,
  yearOfKey,
} from './cache';
import {
  getObservatiesSync,
  getRubricsSync,
  obsMatchesSubject,
  reloadObservaties,
  reloadRubrics,
} from './catalog';
import { lijstGewijzigd } from './eindtermen';
import { serialize } from './io';
import { getOpdrachtenSync, reloadOpdrachten } from './opdrachten';
import { getActiveSubject, getConfigSync } from './session';
import type { Rubric } from '../domain/rubric';
import type { Exam, Group, Observatie, Opdracht, ScoreRecord, Student } from '../domain/types';
import type { School, User } from './types';

export type ChangeType =
  | 'scores'
  | 'exam'
  | 'group'
  | 'students'
  | 'observatie'
  | 'rubric'
  | 'opdracht'
  | 'opdrachtTyp'
  | 'gebruikers'
  | 'school'
  | 'instellingen'
  | 'presence'
  | 'bericht'
  | 'berichtGelezen'
  | 'other';

/** Fields every change has; a type narrows some of them (`ChangePayload`). */
interface ChangeBase {
  kind: DataChange['kind'];
  relPath: string;
  meta: DataChange['meta'];
  year: string | null;
  subject: string | null;
  id: string | null;
  /** The file before and after (null: absent, or not cached so not re-read). */
  before: unknown;
  after: unknown;
  /** The change concerns the active vak (admin: any) and the active year. */
  inScope: boolean;
}

/** What each type of change tells about the file. */
interface ChangePayload {
  scores: {
    year: string;
    subject: string;
    id: string;
    before: ScoreRecord | null;
    after: ScoreRecord | null;
  };
  exam: { year: string; id: string; before: Exam | null; after: Exam | null };
  group: { year: string; id: string; before: Group | null; after: Group | null };
  students: { year: string; before: Student[] | null; after: Student[] | null };
  observatie: { id: string; before: Observatie | null; after: Observatie | null };
  rubric: { id: string; before: Rubric | null };
  opdracht: { id: string; before: Opdracht | null; after: Opdracht | null };
  opdrachtTyp: { id: string };
  presence: { id: string };
  /** Step 48: a message of thread `id`. Never read here (the berichten commands do that). */
  bericht: { id: string };
  /** 0.47 (decision 199): user `id`'s Berichten read state. Never read here either. */
  berichtGelezen: { id: string };
  gebruikers: { id: string; before: User | null; after: User | null };
  school: { before: School | null; after: School | null };
  instellingen: object;
  other: object;
}

/** A described external change; `ExternalChange<'scores'>` is one of a score file. */
export type ExternalChange<T extends ChangeType = ChangeType> = T extends ChangeType
  ? Omit<ChangeBase, keyof ChangePayload[T]> & ChangePayload[T] & { type: T }
  : never;

const YEAR = '(\\d{4}-\\d{4})';
const PATTERNS: [ChangeType, RegExp][] = [
  ['scores', new RegExp(`^${YEAR}/scores/([^/]+)/([^/]+)\\.json$`)],
  ['exam', new RegExp(`^${YEAR}/exams/([^/]+)\\.json$`)],
  ['group', new RegExp(`^${YEAR}/groups/([^/]+)\\.json$`)],
  ['students', new RegExp(`^${YEAR}/students-\\d{4}-\\d{4}\\.json$`)],
  ['observatie', /^observaties\/([^/]+)\.json$/],
  ['rubric', /^rubrics\/([^/]+)\.json$/],
  ['opdracht', /^opdrachten\/([^/]+)\/opdracht\.json$/],
  ['opdrachtTyp', /^opdrachten\/([^/]+)\/[^/]+\.typ$/],
  ['gebruikers', /^gebruikers\/([^/]+)\.json$/],
  ['school', /^school\.json$/],
  ['instellingen', /^instellingen\.json$/],
  ['presence', /^aanwezigheid\/([^/]+)\.json$/],
  ['bericht', /^berichten\/([^/]+)\/[^/]+\.json$/],
  ['berichtGelezen', /^berichten-gelezen\/([^/]+)\.json$/],
];

/**
 * Replaces (or removes, when `item` is null) the entry with this id in every list of `lists`
 * whose key is of `year`; adds it to the lists `targetKeys` that are loaded but lack it.
 * Returns the old entry.
 */
function patchCachedLists<T extends { id: string }>(
  lists: Map<string, T[]>,
  year: string,
  id: string,
  item: T | null,
  targetKeys: string[],
): T | null {
  let before: T | null = null;
  for (const [key, list] of lists) {
    if (yearOfKey(key) !== year) continue;
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) continue;
    before ??= list[i]!;
    if (item && targetKeys.includes(key)) list[i] = item;
    else list.splice(i, 1);
    changed();
  }
  if (item) {
    for (const key of targetKeys) {
      const list = lists.get(key);
      if (list && !list.some((x) => x.id === id)) {
        list.push(item);
        changed();
      }
    }
  }
  return before;
}

/** Re-reads a cached file (scores, students, school) into the cache; untouched when not cached. */
async function refreshFile(ev: ChangeBase, read: () => Promise<unknown>, absent: unknown) {
  if (cachedFile(ev.relPath) === undefined) return;
  ev.before = cachedFile(ev.relPath);
  const now = await read();
  ev.after = now === UNREADABLE ? ev.before : (now ?? absent);
  if (now !== UNREADABLE) cache.files.set(ev.relPath, ev.after);
}

/** The exam or group with this id in any cached list of `year`. */
function cachedEntry(type: 'exam' | 'group', year: string, id: string): Exam | Group | null {
  const lists: Map<string, (Exam | Group)[]> = type === 'exam' ? cache.exams : cache.groups;
  for (const [key, list] of lists) {
    const found = yearOfKey(key) === year && list.find((x) => x.id === id);
    if (found) return found;
  }
  return null;
}

export async function applyExternalChange({
  relPath,
  kind,
  meta,
}: Pick<DataChange, 'relPath' | 'kind' | 'meta'>): Promise<ExternalChange> {
  noteExternalChange(relPath);
  let type: ChangeType = 'other';
  let match: RegExpMatchArray | null = null;
  for (const [t, re] of PATTERNS) {
    match = relPath.match(re);
    if (match) {
      type = t;
      break;
    }
  }
  const m = (i: number) => match?.[i] ?? null;
  // Filled per type below; its shape then matches `ExternalChange` of that type.
  const ev: ChangeBase & { type: ChangeType } = {
    type,
    kind,
    relPath,
    meta,
    year: null,
    subject: null,
    id: null,
    before: null,
    after: null,
    inScope: false,
  };
  const readFresh = async () => {
    const now = kind === 'deleted' ? null : await readChanged(relPath);
    if (now === UNREADABLE)
      markOutdated(relPath, () => applyExternalChange({ relPath, kind, meta }));
    return now;
  };

  // Serialised with own writes to the same file, so a refresh can never put an older version in
  // the cache than one this app just wrote.
  await serialize(relPath, async () => {
    clearOutdated(relPath);
    switch (type) {
      case 'scores':
        [ev.year, ev.subject, ev.id] = [m(1), m(2), m(3)];
        await refreshFile(ev, readFresh, null);
        break;
      case 'exam':
      case 'group': {
        const year = m(1)!;
        const id = m(2)!;
        const now = await readFresh();
        if (now === UNREADABLE) {
          const kept = cachedEntry(type, year, id);
          const subject = kept?.subject ?? null;
          Object.assign(ev, { year, id, before: kept, after: kept, subject });
          break;
        }
        const after = now as (Exam & Group) | null;
        const subj = after?.subject;
        const before =
          type === 'exam'
            ? patchCachedLists(cache.exams, year, id, after, subj ? [listKey(year, subj)] : [])
            : patchCachedLists(cache.groups, year, id, after, [
                ...(subj ? [listKey(year, subj)] : []),
                listKey(year, null),
              ]);
        Object.assign(ev, { year, id, before, after, subject: subj ?? before?.subject ?? null });
        break;
      }
      case 'students':
        ev.year = m(1);
        await refreshFile(ev, readFresh, []);
        break;
      case 'observatie':
        ev.id = m(1);
        ev.before = getObservatiesSync().find((o) => o.id === ev.id) ?? null;
        ev.after = await readFresh();
        if (ev.after === UNREADABLE) {
          ev.after = ev.before;
          break;
        }
        await reloadObservaties(getActiveSubject());
        changed(); // a render between the drop and the reload saw no observaties (review 7c m4)
        break;
      case 'rubric': {
        ev.id = m(1);
        const before = getRubricsSync().find((r) => r.id === ev.id) ?? null;
        const now = await readFresh();
        const after = (now === UNREADABLE ? before : now) as { subject?: string } | null;
        Object.assign(ev, { before, after, subject: after?.subject ?? before?.subject ?? null });
        if (now === UNREADABLE) break;
        await reloadRubrics(getActiveSubject());
        changed(); // as for observaties (review 7c m4)
        break;
      }
      case 'opdracht':
        ev.id = m(1);
        ev.before = getOpdrachtenSync().find((o) => o.id === ev.id) ?? null;
        ev.after = await readFresh();
        if (ev.after === UNREADABLE) {
          ev.after = ev.before;
          break;
        }
        if (cache.opdrachten.get() !== undefined) {
          await reloadOpdrachten();
          changed(); // as for observaties (review 7c m4)
        }
        break;
      case 'opdrachtTyp':
        ev.id = m(1);
        break;
      case 'presence':
        ev.id = m(1);
        ev.after = await readFresh();
        if (ev.after === UNREADABLE) ev.after = null; // not cached: the next heartbeat tells
        break;
      case 'gebruikers': {
        ev.id = m(1);
        ev.after = await readFresh();
        const users = cache.users.get();
        ev.before = users?.find((u) => u.id === ev.id) ?? null;
        if (ev.after === UNREADABLE) {
          ev.after = ev.before;
          break;
        }
        if (users) {
          const i = users.findIndex((u) => u.id === ev.id);
          if (i >= 0 && ev.after) users[i] = ev.after as User;
          else if (i >= 0) users.splice(i, 1);
          else if (ev.after) users.push(ev.after as User);
          changed();
        }
        break;
      }
      case 'school':
        await refreshFile(ev, readFresh, null);
        break;
      case 'instellingen':
        ev.before = cachedFile(relPath) ?? null;
        ev.after = await readFresh();
        if (ev.after === UNREADABLE) ev.after = ev.before;
        else if (cachedFile(relPath) !== undefined) cache.files.set(relPath, ev.after);
        // Always a change: Rust reads the Cijfergemiddelden for the list numbers even when this
        // cache never did (review 38 m1).
        changed();
        break;
      case 'bericht':
      case 'berichtGelezen':
        ev.id = m(1);
        break;
      case 'other':
        // The cards of the opdrachten name what is in these (M5.8).
        if (/^(eindtermen|leerlijn)\//.test(relPath)) {
          lijstGewijzigd();
          changed();
        }
        break;
    }
  });

  ev.inScope = changeIsInScope(ev);
  return ev as ExternalChange;
}

function changeIsInScope(ev: ChangeBase & { type: ChangeType }): boolean {
  if (ev.year && ev.year !== getConfigSync().activeYear) return false;
  const subject = getActiveSubject();
  if (!subject) return true; // admin (or not logged in): every vak
  if (ev.type === 'observatie') {
    return ([ev.before, ev.after] as (Observatie | null)[]).some(
      (o) => o !== null && obsMatchesSubject(o, subject),
    );
  }
  return !ev.subject || ev.subject === subject;
}

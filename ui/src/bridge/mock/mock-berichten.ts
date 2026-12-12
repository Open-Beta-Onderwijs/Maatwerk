// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's copy of `maatwerk_core::berichten` (step 48, F-38): thread ids, who reads a thread
// (decision 100, the admin every thread), posting, Bewerken, Verwijderen, the read state in
// `gebruikers/<id>.json` and the message menu. Same rules and Dutch texts; the core is the source
// and its tests are the spec.

import { bestuurOf } from '../../domain/rights';
import { backendError } from '../errors';
import { versionName } from '../../domain/versies';
import type { Message, MessageInput, Tag, TagKind, ThreadSummary, ThreadView } from '../bindings';
import { examNumber, type AttemptFields } from '../../domain/exam-info';

type Obj = Record<string, unknown>;

export const BERICHTEN_DIR = 'berichten';
export const BERICHTEN_MIN_APP_VERSION = '0.41.0';
/** The first rubric message raises it further (step 51, as core `RUBRIC_BERICHTEN_MIN_APP_VERSION`). */
export const RUBRIC_BERICHTEN_MIN_APP_VERSION = '0.44.0';
/** The read state, one file per user (0.47, decision 199; as core `READ_DIR`/`READ_FIELD`). */
export const READ_DIR = 'berichten-gelezen';
export const READ_FIELD = 'gelezen';
export const TAG_MARK = '\uFFFC';
const MAX_TEXT_CHARS = 10_000;
const MAX_LABEL_CHARS = 200;
const MAX_CHAIN = 16;

/** What the berichten code reads and writes of the mock's files and session. */
export interface BerichtenFiles {
  /** A parsed JSON file, or null when absent or unparsable. */
  json(rel: string): unknown;
  /** The parsed JSON files directly in `dir`. */
  dir(dir: string): { name: string; data: unknown }[];
  /** The folders directly in `dir`. */
  folders(dir: string): string[];
  /** Writes a JSON file (no guards: the caller checked). */
  put(rel: string, data: unknown): void;
  /** The logged-in user and role (`docent`, `bestuur:<vak>`, `beheer`, `gast:<vak>`). */
  session(): { userId: string; role: string } | null;
  /** Throws `read_only` when the folder or session writes nothing. */
  refuseReadOnly(): void;
  raiseMinAppVersion(min: string): void;
  now(): Date;
  /** Per user, the message ids shown on this PC (the core's `Seen`, review 48 m3). */
  seen: Map<string, Set<string>>;
}

type ThreadId =
  | { kind: 'toets'; year: string; exam: string }
  | { kind: 'opdracht'; id: string }
  | { kind: 'rubric'; id: string };

interface Target {
  vak: string;
  po: boolean;
  title: string;
  linked: Set<string>;
  /** The original exam's badge (design 4); null for an opdracht. */
  badge: { code: string; examType: string; diagnostic: boolean } | null;
}

const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const text = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
const invalid = (message: string) => backendError('invalid_argument', message);
const forbidden = (message: string) => backendError('forbidden', message);
const chars = (s: string): number => [...s].length;

/** A path below `berichten/` (any case): the generic methods refuse it. */
export function isBerichtenPath(rel: string): boolean {
  const first = rel.split('/')[0]!.toLowerCase();
  return first === BERICHTEN_DIR || first === READ_DIR;
}

const isSegment = (s: string): boolean => s.length > 0 && s.length <= 160 && /^[\w-]+$/.test(s);
const isYear = (s: string): boolean => /^\d{4}-\d{4}$/.test(s);

function parseThread(raw: string): ThreadId {
  const bad = () => invalid(`Onbekende berichtenreeks: ${raw}`);
  if (raw.startsWith('toets_')) {
    const rest = raw.slice('toets_'.length);
    const cut = rest.indexOf('_');
    if (cut < 0) throw bad();
    const [year, exam] = [rest.slice(0, cut), rest.slice(cut + 1)];
    if (!isYear(year) || !isSegment(exam)) throw bad();
    return { kind: 'toets', year, exam };
  }
  if (raw.startsWith('opdracht_') && isSegment(raw.slice('opdracht_'.length))) {
    return { kind: 'opdracht', id: raw.slice('opdracht_'.length) };
  }
  if (raw.startsWith('rubric_') && isSegment(raw.slice('rubric_'.length))) {
    return { kind: 'rubric', id: raw.slice('rubric_'.length) };
  }
  throw bad();
}

const threadName = (t: ThreadId): string =>
  t.kind === 'toets' ? `toets_${t.year}_${t.exam}` : `${t.kind}_${t.id}`;

function messagePath(t: ThreadId, messageId: string): string {
  if (!isSegment(messageId)) throw invalid(`Onbekend bericht: ${messageId}`);
  return `${BERICHTEN_DIR}/${threadName(t)}/${messageId}.json`;
}

function yearExams(files: BerichtenFiles, year: string): Map<string, Obj> {
  const out = new Map<string, Obj>();
  for (const { data } of files.dir(`${year}/exams`)) {
    const id = obj(data).id;
    if (typeof id === 'string') out.set(id, obj(data));
  }
  return out;
}

function rootOf(exams: Map<string, Obj>, examId: string): string | null {
  let id = examId;
  for (let i = 0; i < MAX_CHAIN; i++) {
    const exam = exams.get(id);
    if (!exam) return null;
    const parent = exam.parent_id;
    if (typeof parent !== 'string' || parent === '') return id;
    id = parent;
  }
  return null;
}

/** The thread of exam `examId` of `year`: its own, one per attempt (as `exam_thread_id`). */
export function examThreadId(files: BerichtenFiles, year: string, examId: string): string {
  if (!isYear(year) || !isSegment(examId)) throw invalid(`Onbekende toets: ${examId}`);
  if (!yearExams(files, year).has(examId)) throw invalid(`Onbekende toets: ${examId}`);
  return `toets_${year}_${examId}`;
}

/** The attempt's code as the cards show it (`attemptCode`): `302`, a resit `302-H`. */
function attemptCodeOf(exam: Obj): string {
  const nr = examNumber(exam as AttemptFields) || text(exam.volgnummer);
  if (typeof exam.parent_id !== 'string' || exam.parent_id === '') return nr;
  return `${nr}-${text(exam.description).trim().charAt(0).toUpperCase() || '?'}`;
}

function examTarget(files: BerichtenFiles, t: { year: string; exam: string }): Target | null {
  const exams = yearExams(files, t.year);
  const exam = exams.get(t.exam);
  if (!exam) return null;
  const vak = text(exam.subject);
  // The audience is the family's; a broken resit chain leaves the attempt on its own.
  const root = rootOf(exams, t.exam);
  const family =
    root === null
      ? [exam]
      : [...exams].filter(([id]) => rootOf(exams, id) === root).map(([, e]) => e);
  const linked = new Set<string>();
  for (const { data } of files.dir(`${t.year}/groups`)) {
    const group = obj(data);
    if (text(group.subject).toLowerCase() !== vak.toLowerCase()) continue;
    const soorten = strList(group.schoolsoort);
    const matches = family.some((e) => {
      const examSoorten = strList(e.schoolsoort);
      return (
        text(e.jaarlaag) === text(group.jaarlaag) &&
        (examSoorten.length === 0 || soorten.some((s) => examSoorten.includes(s)))
      );
    });
    if (matches) for (const d of strList(group.docenten)) linked.add(d);
  }
  return {
    vak,
    po: exam.kind === 'po',
    title: text(exam.title),
    linked,
    badge: {
      code: attemptCodeOf(exam),
      examType: text(exam.type),
      diagnostic: exam.diagnostic === true,
    },
  };
}

/** The active teachers of any of `vakken`. */
function teachersOf(files: BerichtenFiles, vakken: readonly string[]): Set<string> {
  const lower = vakken.map((v) => v.toLowerCase());
  const linked = new Set<string>();
  for (const { data } of files.dir('gebruikers')) {
    const user = obj(data);
    if (user.actief === false) continue;
    const teaches = strList(user.vakken).some((v) => lower.includes(v.toLowerCase()));
    if (teaches && typeof user.id === 'string') linked.add(user.id);
  }
  return linked;
}

function opdrachtTarget(files: BerichtenFiles, id: string): Target | null {
  const opdracht = files.json(`opdrachten/${id}/opdracht.json`);
  if (opdracht === null || opdracht === undefined) return null;
  const vakken = strList(obj(opdracht).vakken);
  return {
    vak: vakken[0] ?? '',
    po: false,
    // "Vallen · Versie B" for a version (step 52, decision 151), as the core.
    title: versionName({ id, naam: text(obj(opdracht).naam), versie: obj(opdracht).versie }),
    linked: teachersOf(files, vakken),
    badge: null,
  };
}

/** A rubric's thread (step 51): the active teachers of the rubric's vak. */
function rubricTarget(files: BerichtenFiles, id: string): Target | null {
  const rubric = files.json(`rubrics/${id}.json`);
  if (rubric === null || rubric === undefined) return null;
  const vak = text(obj(rubric).subject);
  return {
    vak,
    po: false,
    title: text(obj(rubric).naam),
    linked: teachersOf(files, [vak]),
    badge: null,
  };
}

function targetOf(files: BerichtenFiles, t: ThreadId): Target | null {
  if (t.kind === 'toets') return examTarget(files, t);
  return t.kind === 'opdracht' ? opdrachtTarget(files, t.id) : rubricTarget(files, t.id);
}

const tagsUser = (m: Message, userId: string): boolean =>
  !m.deleted && (m.tags ?? []).some((t) => t.kind === 'collega' && t.id === userId);

function user(files: BerichtenFiles, userId: string): Obj | null {
  const u = files.json(`gebruikers/${userId}.json`);
  return u === null || u === undefined ? null : obj(u);
}

/** As `may_read` (decision 100; the admin reads every thread, user 2026-12-05). */
function mayRead(files: BerichtenFiles, t: ThreadId, target: Target, messages: Message[]): boolean {
  const session = files.session();
  if (!session || session.role.startsWith('gast:')) return false;
  const u = user(files, session.userId);
  if (!u || u.actief === false) return false;
  // A self-tag does not keep access (review 48 m1).
  if (
    target.linked.has(session.userId) ||
    messages.some((m) => m.author !== session.userId && tagsUser(m, session.userId))
  )
    return true;
  if (u.isAdmin === true) return true;
  if (t.kind !== 'toets') return false;
  const school = obj(files.json('school.json'));
  return bestuurOf(school, target.vak).includes(session.userId);
}

function readMessages(files: BerichtenFiles, t: ThreadId): Message[] {
  const out: Message[] = [];
  for (const { name, data } of files.dir(`${BERICHTEN_DIR}/${threadName(t)}`)) {
    const m = obj(data) as unknown as Message;
    // As the core: a full message only (author, time and text), review 48 n6.
    const full =
      typeof m.id === 'string' &&
      typeof m.author === 'string' &&
      typeof m.createdAt === 'string' &&
      typeof m.text === 'string';
    if (full && name.replace(/\.json$/, '') === m.id) out.push(m);
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function load(files: BerichtenFiles, t: ThreadId): { target: Target; messages: Message[] } {
  const target = targetOf(files, t);
  if (!target) throw invalid('De toets, opdracht of rubric van deze berichten bestaat niet meer.');
  const messages = readMessages(files, t);
  if (!mayRead(files, t, target, messages))
    throw forbidden('Je kunt de berichten van deze toets, opdracht of rubric niet lezen.');
  return { target, messages };
}

function sessionUser(files: BerichtenFiles): string {
  const s = files.session();
  if (!s) throw forbidden('Niet ingelogd.');
  return s.userId;
}

function readState(files: BerichtenFiles, userId: string): Obj {
  // As the core (decision 212): the old field in the user file until the normalise run moved
  // it; a later time in the own file wins.
  const state = { ...obj(user(files, userId)?.berichtenGelezen) };
  for (const [thread, time] of Object.entries(
    obj(obj(files.json(`${READ_DIR}/${userId}.json`))[READ_FIELD]),
  )) {
    const have = state[thread];
    if (typeof time === 'string' && (typeof have !== 'string' || time > have)) state[thread] = time;
  }
  return state;
}

/** The core's grace window (review 48 m3): ten minutes before the read time, unseen here. */
const GRACE_MS = 10 * 60 * 1000;

function isUnread(
  files: BerichtenFiles,
  m: Message,
  userId: string,
  lastRead: string | null,
): boolean {
  if (m.deleted || m.author === userId) return false;
  if (lastRead === null || m.createdAt > lastRead) return true;
  const gap = Date.parse(lastRead) - Date.parse(m.createdAt);
  return gap <= GRACE_MS && !files.seen.get(userId)?.has(m.id);
}

function lastReadOf(state: Obj, name: string): string | null {
  const v = state[name];
  return typeof v === 'string' ? v : null;
}

export function readThread(files: BerichtenFiles, thread: string): ThreadView {
  const userId = sessionUser(files);
  const t = parseThread(thread);
  const { target, messages } = load(files, t);
  const lastRead = lastReadOf(readState(files, userId), threadName(t));
  const unreadIds = messages.filter((m) => isUnread(files, m, userId, lastRead)).map((m) => m.id);
  return {
    thread: threadName(t),
    title: target.title,
    vak: target.vak,
    po: target.po,
    messages,
    lastRead,
    unread: unreadIds.length,
    unreadIds,
    linked: [...target.linked].sort(),
  };
}

function allowed(t: ThreadId, po: boolean, kind: TagKind): boolean {
  if (kind === 'collega') return true;
  if (t.kind === 'rubric') return kind === 'categorie';
  if (kind === 'observatie') return true;
  if (t.kind === 'opdracht') return false;
  if (kind === 'leerling') return true;
  return kind === 'vraag' ? !po : po;
}

function checked(input: MessageInput, t: ThreadId, po: boolean): { text: string; tags: Tag[] } {
  const body = input.text.trimEnd();
  if (chars(body) > MAX_TEXT_CHARS)
    throw invalid(`Een bericht is hoogstens ${MAX_TEXT_CHARS} tekens lang.`);
  const inputTags = input.tags ?? [];
  if ([...body].filter((c) => c === TAG_MARK).length !== inputTags.length)
    throw invalid('De tags van het bericht kloppen niet met de tekst.');
  if (body.trim() === '') throw invalid('Een leeg bericht wordt niet verstuurd.');
  const tags = inputTags.map((tag): Tag => {
    if (!allowed(t, po, tag.kind)) throw invalid('Deze tag past niet bij deze berichten.');
    const label = tag.label.trim();
    // eslint-disable-next-line no-control-regex
    const control = /[\u0000-\u001f\u007f-\u009f]/.test(tag.id);
    if (tag.id.trim() === '' || label === '' || chars(label) > MAX_LABEL_CHARS || control)
      throw invalid('Een tag van het bericht is leeg of te lang.');
    const out: Tag = { kind: tag.kind, id: tag.id, label };
    if (tag.kind === 'vraag') {
      if (tag.maxPoints != null) out.maxPoints = tag.maxPoints;
      if (tag.rtti != null) out.rtti = tag.rtti;
    }
    return out;
  });
  return { text: body, tags };
}

function newMessageId(now: Date): string {
  const stamp = now.toISOString().replace(/[-:.]/g, '');
  const suffix = Array.from({ length: 4 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0'),
  ).join('');
  return `${stamp}-${suffix}`;
}

/** The message as the core writes it (optional fields left out). */
function stored(m: Message): Message {
  const out: Message = { id: m.id, author: m.author, createdAt: m.createdAt, text: m.text };
  out.tags = m.tags ?? [];
  if (m.quoteOf) out.quoteOf = m.quoteOf;
  if (m.editedAt) out.editedAt = m.editedAt;
  if (m.deleted) out.deleted = true;
  return out;
}

export function postMessage(files: BerichtenFiles, thread: string, input: MessageInput): Message {
  files.refuseReadOnly();
  const userId = sessionUser(files);
  const t = parseThread(thread);
  const { target, messages } = load(files, t);
  const { text: body, tags } = checked(input, t, target.po);
  const quoteOf = input.quoteOf ?? null;
  if (quoteOf !== null && !messages.some((m) => m.id === quoteOf))
    throw invalid('Het bericht waarop je reageert bestaat niet meer.');
  files.raiseMinAppVersion(BERICHTEN_MIN_APP_VERSION);
  if (t.kind === 'rubric') files.raiseMinAppVersion(RUBRIC_BERICHTEN_MIN_APP_VERSION);
  const now = files.now();
  const message = stored({
    id: newMessageId(now),
    author: userId,
    createdAt: now.toISOString(),
    text: body,
    tags,
    quoteOf,
  });
  files.put(messagePath(t, message.id), message);
  return message;
}

function changeOwn(
  files: BerichtenFiles,
  thread: string,
  messageId: string,
  change: (m: Message, target: Target, t: ThreadId) => void,
): Message {
  files.refuseReadOnly();
  const userId = sessionUser(files);
  const t = parseThread(thread);
  const { target } = load(files, t);
  const rel = messagePath(t, messageId);
  const disk = files.json(rel);
  if (disk === null || disk === undefined) throw invalid('Dit bericht bestaat niet meer.');
  const m = { ...(obj(disk) as unknown as Message) };
  if (m.author !== userId) throw forbidden('Alleen de schrijver mag dit bericht wijzigen.');
  if (m.deleted) throw invalid('Dit bericht is verwijderd.');
  change(m, target, t);
  const out = stored(m);
  files.put(rel, out);
  return out;
}

export function editMessage(
  files: BerichtenFiles,
  thread: string,
  messageId: string,
  input: MessageInput,
): Message {
  return changeOwn(files, thread, messageId, (m, target, t) => {
    const { text: body, tags } = checked(input, t, target.po);
    m.text = body;
    m.tags = tags;
    m.editedAt = files.now().toISOString();
  });
}

export function deleteMessage(files: BerichtenFiles, thread: string, messageId: string): Message {
  return changeOwn(files, thread, messageId, (m) => {
    m.text = '';
    m.tags = [];
    m.deleted = true;
  });
}

export function markRead(files: BerichtenFiles, thread: string): string | null {
  const session = files.session();
  if (session?.role.startsWith('gast:')) return null;
  const userId = sessionUser(files);
  const t = parseThread(thread);
  const { messages } = load(files, t);
  let at = files.now().toISOString();
  for (const m of messages) if (m.createdAt > at) at = m.createdAt;
  if (!user(files, userId)) throw invalid('Deze gebruiker bestaat niet meer.');
  const rel = `${READ_DIR}/${userId}.json`;
  const file = obj(files.json(rel));
  const state = { ...obj(file[READ_FIELD]) };
  const old = state[threadName(t)];
  const seen = files.seen.get(userId) ?? new Set<string>();
  for (const m of messages) seen.add(m.id);
  files.seen.set(userId, seen);
  if (typeof old === 'string' && old >= at) return at;
  state[threadName(t)] = at;
  const meta = obj(file._meta);
  const rev = typeof meta.rev === 'number' ? meta.rev : 0;
  files.put(rel, {
    ...file,
    [READ_FIELD]: state,
    _meta: { ...meta, rev: rev + 1, updatedBy: userId, updatedAt: files.now().toISOString() },
  });
  return at;
}

/** "Jan de Vries" from `gebruikers/<id>.json`, as the core's `user_full_name`; null without. */
function userFullName(files: BerichtenFiles, id: string): string | null {
  const u = files.json(`gebruikers/${id}.json`) as Record<string, unknown> | null;
  const name = ['voornaam', 'tussenvoegsel', 'achternaam']
    .map((k) => (typeof u?.[k] === 'string' ? (u[k] as string).trim() : ''))
    .filter(Boolean)
    .join(' ');
  return name || null;
}

/** As the core: a colleague by their current full name (decision 165), else the saved label. */
function previewOf(files: BerichtenFiles, m: Message): string {
  const tags = [...(m.tags ?? [])];
  return [...m.text]
    .map((c) => {
      if (c !== TAG_MARK) return c;
      const t = tags.shift();
      if (!t) return '';
      if (t.kind === 'leerling') return '&leerling';
      return t.kind === 'collega' ? `@${userFullName(files, t.id) ?? t.label}` : `#${t.label}`;
    })
    .join('');
}

export function listThreads(files: BerichtenFiles): ThreadSummary[] {
  const session = files.session();
  if (!session || session.role.startsWith('gast:')) return [];
  const state = readState(files, session.userId);
  const out: ThreadSummary[] = [];
  for (const name of files.folders(BERICHTEN_DIR)) {
    let t: ThreadId;
    try {
      t = parseThread(name);
    } catch {
      continue;
    }
    const target = targetOf(files, t);
    if (!target) continue;
    const messages = readMessages(files, t);
    const newest = messages.at(-1);
    if (!newest || !mayRead(files, t, target, messages)) continue;
    const lastRead = lastReadOf(state, name);
    const unread = messages.filter((m) => isUnread(files, m, session.userId, lastRead));
    const shown = [...messages].reverse().find((m) => !m.deleted);
    out.push({
      thread: name,
      title: target.title,
      vak: target.vak,
      po: target.po,
      newestAt: newest.createdAt,
      previewAuthor: shown?.author ?? null,
      preview: shown ? previewOf(files, shown) : null,
      unread: unread.length,
      tagged: unread.filter((m) => tagsUser(m, session.userId)).length,
      taggedEver: messages.some((m) => m.author !== session.userId && tagsUser(m, session.userId)),
      code: target.badge?.code ?? null,
      examType: target.badge?.examType ?? null,
      diagnostic: target.badge?.diagnostic ?? false,
    });
  }
  return out.sort((a, b) => (a.newestAt < b.newestAt ? 1 : a.newestAt > b.newestAt ? -1 : 0));
}

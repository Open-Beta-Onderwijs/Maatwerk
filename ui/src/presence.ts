// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Which colleagues are using the app right now, and where.
 *
 * Own state is written to data/aanwezigheid/<userId>.json (format v3; users/ before) at login,
 * as a heartbeat once a minute, right away when the score modal opens or closes, and "offline"
 * at logout and quit (decisions 163, 175). Cursor moves and entered scores go out with the next
 * heartbeat. Colleagues' files arrive as 'presence' sync events; statuses are evaluated once a
 * minute. Between heartbeats a colleague's score file arriving through sync (its `_meta.updatedBy`)
 * makes them aanwezig at once and moves their cursor marker to the changed cell.
 *
 * Timing is judged by when THIS PC received a change, not by the timestamps in the files (the
 * other PC's clock may be off). Only at startup, before any change has been received, the file
 * timestamps are used.
 *
 *   online   — a heartbeat was received in the last 2,5 minutes
 *   'active' — aanwezig: they also entered a score in the last 2,5 minutes (green dot)
 *   'idle'   — inactief: online, but nothing entered for 2,5 minutes (orange dot)
 */
import { type AvatarUser, avatarHtml, loadAvatarPhotos, readPhoto } from './components/avatar';
import type { ExternalChange } from './store';
import * as Sync from './sync';
import { esc } from './utils/html';

/** Decisions 163 and 175 (user, 2026-12-09). */
export const HEARTBEAT_MS = 60_000;
export const OFFLINE_AFTER_MS = 150_000;
export const ACTIVE_EDIT_MS = 150_000;
const TICK_MS = 60_000;

/** Where in the score modal a teacher is. */
export interface ScoreModalPresence {
  year: string;
  subject: string;
  examId: string;
  /** The cell with the cursor; questionId: a question id or 'obs:<obsId>'. */
  cell: { studentId: string; questionId: string } | null;
  lastEditAt: string | null;
}

/** `aanwezigheid/<userId>.json`. */
interface PresenceFile {
  userId: string;
  online?: boolean;
  heartbeatAt?: string;
  scoreModal?: ScoreModalPresence | null;
}

export type PresenceStatus = 'active' | 'idle';

/** A colleague online right now. */
export interface OnlineColleague {
  userId: string;
  status: PresenceStatus;
  scoreModal: ScoreModalPresence | null;
  /** Whole minutes since their last entered score this PC knows of (null: none known). */
  sinceEditMin: number | null;
}

let me: string | null = null; // logged-in user id
let ownScoreModal: ScoreModalPresence | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
let tickTimer: ReturnType<typeof setInterval> | undefined;

// userId -> the file and when this PC saw it and its last edit (local times)
const remote = new Map<string, { state: PresenceFile; seenAt: number; editSeenAt: number }>();
const listeners = new Set<() => void>();
let lastSummary = '';
/** Counts the starts and stops: a read that a logout overtook is dropped (review 1.0 m9). */
let generation = 0;

// ── Own state ──────────────────────────────────────────────────────────────

function write(): void {
  if (!me) return;
  void window.maatwerk.updatePresence(me, {
    userId: me,
    online: true,
    heartbeatAt: new Date().toISOString(),
    scoreModal: ownScoreModal,
  });
}

/** Starts publishing presence for the user who just logged in. */
export async function start(userId: string): Promise<void> {
  stop();
  me = userId;
  write();
  heartbeatTimer = setInterval(write, HEARTBEAT_MS);
  // Statuses change with time alone (going idle or offline), so they are checked regularly.
  tickTimer = setInterval(notify, TICK_MS);
  const started = generation;
  let all: PresenceFile[];
  try {
    all = ((await window.maatwerk.readAllJson('aanwezigheid')) ?? []) as PresenceFile[];
  } catch (e) {
    // The colleagues show up with their next heartbeat.
    console.warn('[presence] read', e);
    all = [];
  }
  // Logged out (or in again) meanwhile: this list belongs to the session that ended.
  if (started !== generation) return;
  for (const state of all) receive(state, true);
  notify();
}

/** Stops publishing (logout); the backend marks the user's file offline. */
export function stop(): void {
  generation++;
  clearInterval(heartbeatTimer);
  clearInterval(tickTimer);
  heartbeatTimer = tickTimer = undefined;
  if (me) void window.maatwerk.updatePresence(null);
  me = null;
  ownScoreModal = null;
  remote.clear();
  lastSummary = '';
}

/** The score modal of this exam was opened (or closed: null). */
export function setScoreModal(info: { year: string; subject: string; examId: string } | null) {
  ownScoreModal = info ? { ...info, cell: null, lastEditAt: null } : null;
  write();
}

/**
 * The cursor in the score modal moved. questionId: a question id or 'obs:<obsId>'. Goes out
 * with the next heartbeat (decision 175).
 */
export function setPosition(studentId: string | number, questionId: string): void {
  const sm = ownScoreModal;
  if (!sm) return;
  sm.cell = { studentId: String(studentId), questionId };
}

/** A score or observation was entered in the score modal; goes out with the next heartbeat. */
export function markEdit(): void {
  if (!ownScoreModal) return;
  ownScoreModal.lastEditAt = new Date().toISOString();
}

// ── Colleagues ─────────────────────────────────────────────────────────────

function receive(state: PresenceFile | null, initial: boolean): void {
  if (!state?.userId || state.userId === me) return;
  const prev = remote.get(state.userId);
  const now = Date.now();
  const fileTime = (iso: string | undefined) => Math.min(now, Date.parse(iso ?? '') || 0);
  let seenAt = initial ? fileTime(state.heartbeatAt) : now;
  if (state.online === false) seenAt = 0;
  let editSeenAt = prev?.editSeenAt ?? 0;
  const lastEdit = state.scoreModal?.lastEditAt ?? null;
  if (lastEdit && lastEdit !== prev?.state.scoreModal?.lastEditAt) {
    editSeenAt = initial ? fileTime(lastEdit) : now;
  }
  remote.set(state.userId, { state, seenAt, editSeenAt });
}

Sync.on('presence', (ev) => {
  if (!me) return;
  if (ev.after) receive(ev.after as PresenceFile, false);
  else remote.delete(ev.id);
  notify();
});

type ScoreFile = {
  scores?: Record<string, Record<string, unknown>>;
  observations?: Record<string, string[]>;
  overrides?: Record<string, unknown>;
  _meta?: { updatedBy?: unknown };
} | null;

/**
 * The first cell of `examId` that differs between two versions of a student's score file:
 * a question id, 'obs:<obsId>', or null (nothing in that exam changed, or only the grade).
 */
export function changedCell(before: ScoreFile, after: ScoreFile, examId: string): string | null {
  const b = before?.scores?.[examId] ?? {};
  const a = after?.scores?.[examId] ?? {};
  for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[q]) !== JSON.stringify(b[q])) return q;
  }
  const bo = new Set(before?.observations?.[examId] ?? []);
  const ao = new Set(after?.observations?.[examId] ?? []);
  for (const o of ao) if (!bo.has(o)) return `obs:${o}`;
  for (const o of bo) if (!ao.has(o)) return `obs:${o}`;
  return null;
}

/** The exams whose part of a student's score file changed. */
function changedExams(before: ScoreFile, after: ScoreFile): string[] {
  const ids = new Set<string>();
  for (const f of ['scores', 'observations', 'overrides'] as const) {
    const b = (before?.[f] ?? {}) as Record<string, unknown>;
    const a = (after?.[f] ?? {}) as Record<string, unknown>;
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) ids.add(id);
    }
  }
  return [...ids];
}

/**
 * A colleague's score arrived through sync (decision 163, "cheat between syncs"): they are
 * aanwezig now, and when their presence says they have that exam's score modal open, their
 * cursor marker moves to the changed cell without waiting for their next heartbeat.
 */
export function receiveScore(ev: ExternalChange<'scores'>): void {
  if (!me) return;
  const after = ev.after as ScoreFile;
  const author = ev.meta?.updatedBy ?? after?._meta?.updatedBy;
  if (typeof author !== 'string' || !author || author === me) return;
  const now = Date.now();
  const r = remote.get(author) ?? {
    state: { userId: author, online: true },
    seenAt: 0,
    editSeenAt: 0,
  };
  r.seenAt = now;
  r.editSeenAt = now;
  const sm = r.state.scoreModal;
  if (sm && sm.year === ev.year && sm.subject === ev.subject && ev.id) {
    const before = ev.before as ScoreFile;
    const exams = changedExams(before, after);
    if (exams.includes(sm.examId)) {
      const q = changedCell(before, after, sm.examId);
      if (q) sm.cell = { studentId: String(ev.id), questionId: q };
    }
  }
  remote.set(author, r);
  notify();
}

Sync.on('scores', receiveScore);

/** Colleagues online right now, by user id. */
export function online(): OnlineColleague[] {
  const now = Date.now();
  const out: OnlineColleague[] = [];
  for (const [userId, r] of remote) {
    if (now - r.seenAt > OFFLINE_AFTER_MS) continue;
    const active = r.editSeenAt && now - r.editSeenAt < ACTIVE_EDIT_MS;
    out.push({
      userId,
      status: active ? 'active' : 'idle',
      scoreModal: r.state.scoreModal ?? null,
      sinceEditMin: r.editSeenAt ? Math.floor((now - r.editSeenAt) / 60_000) : null,
    });
  }
  return out.sort((a, b) => a.userId.localeCompare(b.userId));
}

/** Colleagues that have the score modal of this exam open. */
export function inScoreModal(
  year: string,
  subject: string | null,
  examId: string | undefined,
): OnlineColleague[] {
  return online().filter(
    (o) =>
      o.scoreModal?.year === year &&
      o.scoreModal.subject === subject &&
      o.scoreModal.examId === examId,
  );
}

/** Calls fn whenever who is online, where, or their status changes. Returns unsubscribe. */
export function onChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function notify(): void {
  const summary = JSON.stringify(online());
  if (summary === lastSummary) return;
  lastSummary = summary;
  for (const fn of [...listeners]) {
    try {
      fn();
    } catch (e) {
      console.error('[presence] listener failed', e);
    }
  }
}

// ── Display ────────────────────────────────────────────────────────────────

/** Loads the photos of the presence avatars under `root`. */
export function loadPhotos(root: ParentNode) {
  return loadAvatarPhotos(root, readPhoto);
}

const DOT_ICON: Record<PresenceStatus, string> = {
  active: 'M3 6.2 5.2 8.4 9 4',
  idle: 'M6 1.8a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 1 1 0-8.4ZM6 3.8V6l1.5 1',
};

/** "Jan Jansen · aanwezig" or "… · inactief, 4 min" (board 104). */
export function statusLine(name: string, o: Pick<OnlineColleague, 'status' | 'sinceEditMin'>) {
  if (o.status === 'active') return `${name} · aanwezig`;
  return o.sinceEditMin === null
    ? `${name} · inactief`
    : `${name} · inactief, ${o.sinceEditMin} min`;
}

/**
 * A colleague's avatar with a Teams-style status dot bottom right (decision 164, board 104):
 * green with a tick = aanwezig, orange with a clock = inactief. `size`: 26 on exam cards, 32 in
 * Scores invoeren. `title`: name, status and where (a second line). Photos: B-04.
 */
export function badgeHtml(
  user: AvatarUser,
  status: PresenceStatus,
  title: string,
  size: 26 | 32 = 26,
): string {
  const label = status === 'active' ? 'Aanwezig' : 'Inactief';
  return (
    `<span class="presence-badge presence-${status} presence-badge--${size}" title="${esc(title)}">` +
    avatarHtml(user, { size, className: 'presence-avatar' }) +
    `<span class="presence-dot" role="img" aria-label="${label}">` +
    `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${DOT_ICON[status]}"/></svg>` +
    `</span></span>`
  );
}

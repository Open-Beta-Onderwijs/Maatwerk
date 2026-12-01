// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Which colleagues are using the app right now, and where.
 *
 * Own state is written to data/aanwezigheid/<userId>.json (format v3; users/ before): a
 * heartbeat every 15 s, right away when the score modal opens or closes, and at most every 5 s
 * for cursor moves and score edits inside it. Colleagues' files arrive as 'presence' sync events.
 *
 * Timing is judged by when THIS PC received a change, not by the timestamps in the files (the
 * other PC's clock may be off). Only at startup, before any change has been received, the file
 * timestamps are used.
 *
 *   online   — a heartbeat was received in the last 60 s
 *   'active' — they also edited a score in the last 120 s (green)
 *   'idle'   — online, but no recent edit (orange)
 */
import { type AvatarUser, avatarHtml, loadAvatarPhotos } from './components/avatar';
import * as Sync from './sync';

const HEARTBEAT_MS = 15000;
const CHANGE_WRITE_MS = 5000;
const OFFLINE_AFTER_MS = 60000;
const ACTIVE_EDIT_MS = 120000;
const TICK_MS = 5000;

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
}

let me: string | null = null; // logged-in user id
let ownScoreModal: ScoreModalPresence | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
let tickTimer: ReturnType<typeof setInterval> | undefined;
let writeTimer: ReturnType<typeof setTimeout> | undefined;
let lastWriteAt = 0;

// userId -> the file and when this PC saw it and its last edit (local times)
const remote = new Map<string, { state: PresenceFile; seenAt: number; editSeenAt: number }>();
const listeners = new Set<() => void>();
let lastSummary = '';

// ── Own state ──────────────────────────────────────────────────────────────

function write(): void {
  clearTimeout(writeTimer);
  writeTimer = undefined;
  if (!me) return;
  lastWriteAt = Date.now();
  void window.maatwerk.updatePresence(me, {
    userId: me,
    online: true,
    heartbeatAt: new Date().toISOString(),
    scoreModal: ownScoreModal,
  });
}

/** Writes soon, but not more often than once per CHANGE_WRITE_MS. */
function writeSoon(): void {
  if (writeTimer) return;
  const wait = Math.max(0, lastWriteAt + CHANGE_WRITE_MS - Date.now());
  writeTimer = setTimeout(write, wait);
}

/** Starts publishing presence for the user who just logged in. */
export async function start(userId: string): Promise<void> {
  stop();
  me = userId;
  write();
  heartbeatTimer = setInterval(write, HEARTBEAT_MS);
  // Statuses change with time alone (going idle or offline), so they are checked regularly.
  tickTimer = setInterval(notify, TICK_MS);
  const all = ((await window.maatwerk.readAllJson('aanwezigheid')) ?? []) as PresenceFile[];
  for (const state of all) receive(state, true);
  notify();
}

/** Stops publishing (logout); the backend marks the user's file offline. */
export function stop(): void {
  clearInterval(heartbeatTimer);
  clearInterval(tickTimer);
  clearTimeout(writeTimer);
  heartbeatTimer = tickTimer = writeTimer = undefined;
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

/** The cursor in the score modal moved. questionId: a question id or 'obs:<obsId>'. */
export function setPosition(studentId: string | number, questionId: string): void {
  const sm = ownScoreModal;
  if (!sm) return;
  if (sm.cell?.studentId === String(studentId) && sm.cell.questionId === questionId) return;
  sm.cell = { studentId: String(studentId), questionId };
  writeSoon();
}

/** A score or observation was entered in the score modal. */
export function markEdit(): void {
  if (!ownScoreModal) return;
  ownScoreModal.lastEditAt = new Date().toISOString();
  writeSoon();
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
  return loadAvatarPhotos(root, (rel) => window.maatwerk.readPhotoAsDataUrl(rel));
}

/** Avatar of a colleague with a green (active) or orange (idle) ring (photos: B-04). */
export function badgeHtml(user: AvatarUser, status: PresenceStatus, title: string): string {
  return avatarHtml(user, {
    size: 30,
    className: `presence-badge presence-${status}`,
    title,
  });
}

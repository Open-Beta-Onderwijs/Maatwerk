// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten (step 48, F-38): the pure parts of the thread UI. Thread ids, a message split into
// text and tags, Dutch day and time labels, the trigger under the caret, suggestion filtering,
// the "Nieuw" divider and the unread pill. Design: docs/archive/phase-2/design/step-48-berichten.md.

import { MONTHS } from './months';

/** The kinds of tag (as the bridge's `TagKind`; domain code does not import the bridge). */
export type TagKind = 'collega' | 'vraag' | 'observatie' | 'categorie' | 'leerling';

/** A tag as stored in a message (`{ kind, id, label }`; a vraag also max points and its level). */
export interface Tag {
  kind: TagKind;
  id: string;
  label: string;
  maxPoints?: number | null;
  rtti?: string | null;
  /** 1.6: the level in OBIT or Bloom (M6 decision 88). */
  niveau?: string | null;
}

/** The parts of a message this module reads. */
export interface Message {
  id?: string;
  author: string;
  createdAt: string;
  text: string;
  tags?: Tag[];
  deleted?: boolean;
}

/** One per tag in a message's text, in the order of `tags` (U+FFFC). */
export const TAG_MARK = '\uFFFC';

/** The trigger character of each tag kind (decision 121; `&` for students). */
export const TRIGGER: Record<TagKind, '@' | '#' | '&'> = {
  collega: '@',
  vraag: '#',
  observatie: '#',
  categorie: '#',
  leerling: '&',
};

export type Trigger = '@' | '#' | '&';

/** The thread of an opdracht. */
export const opdrachtThreadId = (opdrachtId: string): string => `opdracht_${opdrachtId}`;

/** The thread of a rubric (step 51). */
export const rubricThreadId = (rubricId: string): string => `rubric_${rubricId}`;

/**
 * The thread of exam `examId` of `year`: its own, one per attempt (a resit does not share its
 * original's; review 48 M1, as `maatwerk_core::berichten::exam_thread_id`). Null when the exam
 * is not in `exams`.
 */
export function examThreadId(
  year: string,
  exams: readonly { id: string }[],
  examId: string,
): string | null {
  return exams.some((e) => e.id === examId) ? `toets_${year}_${examId}` : null;
}

export type Part = { kind: 'text'; text: string } | { kind: 'tag'; tag: Tag };

/** The message text split at its tag marks. A mark without a tag is dropped. */
export function messageParts(m: Pick<Message, 'text' | 'tags'>): Part[] {
  const tags = m.tags ?? [];
  const out: Part[] = [];
  let buf = '';
  let t = 0;
  for (const c of m.text) {
    if (c !== TAG_MARK) {
      buf += c;
      continue;
    }
    if (buf) out.push({ kind: 'text', text: buf });
    buf = '';
    const tag = tags[t++];
    if (tag) out.push({ kind: 'tag', tag });
  }
  if (buf) out.push({ kind: 'text', text: buf });
  return out;
}

/** The text with every tag written out by its trigger (`@J. de Vries`, `#3`, `&Sem`). */
export function plainText(m: Pick<Message, 'text' | 'tags'>): string {
  return messageParts(m)
    .map((p) => (p.kind === 'text' ? p.text : `${TRIGGER[p.tag.kind]}${p.tag.label}`))
    .join('');
}

/** The first non-empty line of the plain text (quotes, the Reageer bar). */
export function firstLine(m: Pick<Message, 'text' | 'tags'>): string {
  return (
    plainText(m)
      .split('\n')
      .find((l) => l.trim())
      ?.trim() ?? ''
  );
}

const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS_SHORT = [
  'jan.',
  'feb.',
  'mrt.',
  'apr.',
  'mei',
  'jun.',
  'jul.',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'dec.',
];

const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/**
 * Whole local days from `a` to `b`. A time up to a day ahead (a colleague's clock running fast
 * past midnight) counts as today, 0 (review 1.0 n40).
 */
function daysBetween(a: Date, b: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(b) - start(a)) / 86_400_000);
  return diff === -1 ? 0 : diff;
}

/**
 * The day separator: "vandaag", "gisteren", "woensdag 2 december" (with the year if not now's);
 * '' for a time that does not parse.
 */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = daysBetween(d, now);
  if (diff === 0) return 'vandaag';
  if (diff === 1) return 'gisteren';
  const label = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

/** Whether two times fall on the same local day (a separator between them otherwise). */
export const sameDay = (a: string, b: string): boolean =>
  dayKey(new Date(a)) === dayKey(new Date(b));

/** "14:05", local time. */
export function timeLabel(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The menu's time: "10:42" today, "gisteren", else "3 dec." (with the year if not now's). */
export function menuTimeLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = daysBetween(d, now);
  if (diff === 0) return timeLabel(iso);
  if (diff === 1) return 'gisteren';
  const label = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

/** The red pill's text: none for 0, "12+" from 13 (design section 4). */
export function pillText(n: number): string {
  if (n <= 0) return '';
  return n > 12 ? '12+' : String(n);
}

/** The button's label: "Berichten, 3 ongelezen" / "geen ongelezen" / "meer dan 12 ongelezen". */
export function unreadAria(n: number): string {
  if (n <= 0) return 'Berichten, geen ongelezen';
  return n > 12 ? 'Berichten, meer dan 12 ongelezen' : `Berichten, ${n} ongelezen`;
}

/**
 * Index of the first unread message, or -1: one of `unreadIds` when the core sent them (they
 * include the grace window, review 48 m3), else by others, not deleted, after `lastRead`.
 */
export function newDividerIndex(
  messages: readonly Message[],
  userId: string,
  lastRead: string | null,
  unreadIds?: readonly string[],
): number {
  if (unreadIds) return messages.findIndex((m) => m.id !== undefined && unreadIds.includes(m.id));
  return messages.findIndex(
    (m) => !m.deleted && m.author !== userId && (lastRead === null || m.createdAt > lastRead),
  );
}

/** "Nieuw · 1 bericht" / "Nieuw · 2 berichten". */
export const newDividerText = (n: number): string =>
  `Nieuw · ${n} ${n === 1 ? 'bericht' : 'berichten'}`;

export interface TriggerAt {
  trigger: Trigger;
  /** What was typed after the trigger, up to the caret. */
  query: string;
  /** Offset of the trigger in `text`. */
  start: number;
}

/**
 * The trigger the caret is in: one of `triggers` at the start of the text or after whitespace,
 * followed by at most 40 characters without a line break (`a@b` is no trigger).
 */
export function triggerAt(
  text: string,
  caret: number,
  triggers: readonly Trigger[],
): TriggerAt | null {
  for (let i = caret - 1; i >= 0 && caret - i <= 41; i--) {
    const c = text[i]!;
    if (c === '\n' || c === TAG_MARK) return null;
    if (!triggers.includes(c as Trigger)) continue;
    const before = i === 0 ? '' : text[i - 1]!;
    if (i === 0 || /\s/.test(before) || before === TAG_MARK) {
      return { trigger: c as Trigger, query: text.slice(i + 1, caret), start: i };
    }
  }
  return null;
}

export interface Suggestion {
  kind: TagKind;
  id: string;
  /** What the chip shows (without the trigger). */
  label: string;
  /** What the list row shows when it differs from the chip ("Jan de Vries"; hotfix 52). */
  name?: string;
  /** A row the user rarely picks (a colleague "niet gekoppeld"): drawn in a lighter grey. */
  dim?: boolean;
  /** The row's sub line ("sectievoorzitter", "4 pt · T1", "3a"). */
  sub?: string;
  /** Section title ("Vragen", "Observaties", ...). */
  section: string;
  /** A `vraag` tag stores these (decision 124). */
  maxPoints?: number;
  rtti?: string;
  niveau?: string;
}

const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * The suggestions matching `query` (any word of the label, the shown name or the sub starts with
 * it), in order. The name makes a colleague's first name match ("jan" finds "Jan de Vries").
 */
export function filterSuggestions(items: readonly Suggestion[], query: string): Suggestion[] {
  const q = fold(query.trim());
  if (!q) return [...items];
  return items.filter((s) => {
    const label = fold(s.label);
    const name = fold(s.name ?? '');
    if (label.startsWith(q) || name.startsWith(q)) return true;
    const words = `${label} ${name} ${fold(s.sub ?? '')}`.split(/[\s.()·-]+/);
    return words.some((w) => w.startsWith(q)) || label.includes(q) || name.includes(q);
  });
}

/** The tag a suggestion inserts. */
export function tagOf(s: Suggestion): Tag {
  const tag: Tag = { kind: s.kind, id: s.id, label: s.label };
  if (s.kind === 'vraag') {
    if (s.maxPoints !== undefined) tag.maxPoints = s.maxPoints;
    if (s.rtti !== undefined) tag.rtti = s.rtti;
    if (s.niveau !== undefined) tag.niveau = s.niveau;
  }
  return tag;
}

/** What the message menu needs of a thread (the bridge's `ThreadSummary`). */
export interface MenuThread {
  thread: string;
  unread: number;
  tagged: number;
  /** Someone else tagged the user here, read or not (user 2026-12-08, review 48 m6). */
  taggedEver: boolean;
}

/** The menu's filter chips (design 4, the filters of D). */
export type MenuFilter = 'alles' | 'ongelezen' | 'getagd';

/** The threads a filter shows, in their order (newest first). */
export function filterThreads<T extends MenuThread>(rows: readonly T[], f: MenuFilter): T[] {
  if (f === 'ongelezen') return rows.filter((r) => r.unread > 0);
  if (f === 'getagd') return rows.filter((r) => r.taggedEver);
  return [...rows];
}

/** Unread messages over all threads: the button's pill. */
export const totalUnread = (rows: readonly MenuThread[]): number =>
  rows.reduce((n, r) => n + r.unread, 0);

/** The menu header's count: "3 ongelezen"; none for 0. */
export const unreadLine = (n: number): string => (n > 0 ? `${n} ongelezen` : '');

/** The parts of a thread id: an exam attempt of a year, an opdracht or a rubric; else null. */
export function parseThreadId(
  thread: string,
):
  | { kind: 'toets'; year: string; exam: string }
  | { kind: 'opdracht' | 'rubric'; id: string }
  | null {
  const toets = /^toets_(\d{4}-\d{4})_([A-Za-z0-9_-]+)$/.exec(thread);
  if (toets) return { kind: 'toets', year: toets[1]!, exam: toets[2]! };
  const other = /^(opdracht|rubric)_([A-Za-z0-9_-]+)$/.exec(thread);
  return other ? { kind: other[1] as 'opdracht' | 'rubric', id: other[2]! } : null;
}

/**
 * A menu row's label for a screen reader: "302 Toets H2, 2 ongelezen, je bent getagd, laatste
 * bericht van A. Bakker, 10:42".
 */
export function menuRowAria(r: {
  code: string | null;
  /** The thread id: a rubric's row says "Rubric" (step 51), an opdracht's "Opdracht". */
  thread?: string;
  title: string;
  unread: number;
  tagged: number;
  by: string | null;
  time: string;
}): string {
  const kind = r.thread?.startsWith('rubric_') ? 'Rubric ' : 'Opdracht ';
  const parts = [`${r.code ? `${r.code} ` : kind}${r.title}`];
  if (r.unread > 0) parts.push(`${r.unread} ongelezen`);
  if (r.tagged > 0) parts.push('je bent getagd');
  if (r.by) parts.push(`laatste bericht van ${r.by}`);
  parts.push(r.time);
  return parts.join(', ');
}

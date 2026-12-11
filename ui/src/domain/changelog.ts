// SPDX-License-Identifier: AGPL-3.0-or-later

// "Nieuw in deze versie" (decision 190): the changelog for teachers, a Dutch Markdown file bundled with
// the app (`ui/src/changelog/wat-is-nieuw.md`). One section per version:
//
//   ## 0.46.4 (10 december 2026)
//
//   - Een toets wiskunde kan voor meerdere subcategorieën tegelijk zijn.
//
// A bullet may continue on indented lines; `**vet**` is the only markup. Text before the first
// section and any other line is ignored. Pure.

export interface ChangelogEntry {
  version: string;
  /** `YYYY-MM-DD`, or null when the heading has no readable date. */
  date: string | null;
  /** The date as written: "10 december 2026". */
  dateText: string;
  items: string[];
}

const MONTHS = [
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
];

const HEADING = /^##\s+(\d+\.\d+\.\d+)\s*(?:\((.*)\))?\s*$/;

/** "10 december 2026" as `2026-12-10`, else null. */
export function parseDutchDate(text: string): string | null {
  const m = /^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i.exec(text.trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]!.toLowerCase());
  const day = Number(m[1]);
  if (month < 0 || day < 1 || day > 31) return null;
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The sections of the changelog, in file order (newest first by convention). */
export function parseChangelog(md: string): ChangelogEntry[] {
  const out: ChangelogEntry[] = [];
  let current: ChangelogEntry | null = null;
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const heading = HEADING.exec(raw);
    if (heading) {
      const dateText = (heading[2] ?? '').trim();
      current = { version: heading[1]!, date: parseDutchDate(dateText), dateText, items: [] };
      out.push(current);
      continue;
    }
    if (!current) continue;
    const bullet = /^[-*]\s+(.*)$/.exec(raw);
    if (bullet) current.items.push(bullet[1]!.trim());
    else if (/^\s+\S/.test(raw) && current.items.length)
      current.items[current.items.length - 1] += ` ${raw.trim()}`;
  }
  return out;
}

/** Compares `1.2.3` versions numerically; a missing part counts as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/**
 * What the dialog after a login shows: every version after `lastSeen` up to `current`, newest
 * first, however old; without a last-seen version only `current`'s (decision 190).
 */
export function entriesSince(
  entries: readonly ChangelogEntry[],
  lastSeen: string | null,
  current: string,
): ChangelogEntry[] {
  const shown = entries.filter((e) =>
    lastSeen === null
      ? compareVersions(e.version, current) === 0
      : compareVersions(e.version, lastSeen) > 0 && compareVersions(e.version, current) <= 0,
  );
  return shown.sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * What the user menu and Over Maatwerk show: the versions up to `current` dated within the last
 * `months` months of `today` (`YYYY-MM-DD`), newest first (decision 190: older is not new).
 */
export function recentEntries(
  entries: readonly ChangelogEntry[],
  current: string,
  today: string,
  months = 3,
): ChangelogEntry[] {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const from = new Date(Date.UTC(y, m - 1 - months, d)).toISOString().slice(0, 10);
  return entries
    .filter((e) => e.date !== null && e.date >= from && compareVersions(e.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** One bullet as HTML: escaped, `**vet**` bold. */
export function itemHtml(text: string): string {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

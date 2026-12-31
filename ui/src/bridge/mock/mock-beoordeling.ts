// SPDX-License-Identifier: AGPL-3.0-or-later

// Which writes raise `minAppVersion` to 1.6.0, as the core's `beoordeling.rs` (M6 decision 87).

export const BEOORDELING_MIN_APP_VERSION = '1.6.0';

const has = (v: unknown, key: string): boolean =>
  typeof v === 'object' && v !== null && (v as Record<string, unknown>)[key] != null;

const anyIn = (v: unknown, list: string, key: string): boolean => {
  const items = (v as Record<string, unknown> | null)?.[list];
  return Array.isArray(items) && items.some((x) => has(x, key));
};

/** Whether a file holds something that 1.5 does not know. */
export function needs16(rel: string, data: unknown): boolean {
  if (/^[^/]+\/exams\/[^/]+$/i.test(rel))
    return (
      has(data, 'taxonomie') ||
      has(data, 'norm') ||
      anyIn(data, 'questions', 'niveau') ||
      anyIn(data, 'opdrachtenCijfer', 'voor')
    );
  if (/^berichten\/[^/]+\/[^/]+$/i.test(rel)) return anyIn(data, 'tags', 'niveau');
  if (!/^[^/]+\/scores\/[^/]+\/[^/]+$/i.test(rel)) return false;
  const overrides = (data as { overrides?: unknown } | null)?.overrides;
  return Object.values(overrides ?? {}).some((o) => has(o, 'apart'));
}

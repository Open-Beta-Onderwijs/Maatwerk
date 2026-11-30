// SPDX-License-Identifier: AGPL-3.0-or-later

// The minimum-app-version check of `maatwerk-core::app_version`, for the mock only: the real
// app asks the backend (review 15 n4: one compare in Rust, this is its stand-in).

/** `major.minor.patch` as numbers (a `-rc.1` or `+build` suffix ignored); null if not a version. */
export function parseVersion(version: string): [number, number, number] | null {
  const core = version.trim().replace(/^v/, '').split(/[-+]/)[0] ?? '';
  const parts = core.split('.');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const n = parts.map(Number);
  return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0];
}

/**
 * The `minAppVersion` of a school when `appVersion` is older than it, else null; a value that
 * is not a version also counts as newer (as `maatwerk-core::app_version::required_version`).
 */
export function requiredVersion(school: unknown, appVersion: string): string | null {
  const raw = (school as { minAppVersion?: unknown } | null)?.minAppVersion;
  if (raw === undefined || raw === null) return null;
  // Not a version string (a number, an object): refused, as in maatwerk-core.
  if (typeof raw !== 'string') return JSON.stringify(raw);
  const min = raw.trim();
  if (min === '') return null;
  const a = parseVersion(appVersion);
  const m = parseVersion(min);
  if (!a || !m) return min;
  for (let i = 0; i < 3; i++) {
    if (a[i]! !== m[i]!) return a[i]! < m[i]! ? min : null;
  }
  return null;
}

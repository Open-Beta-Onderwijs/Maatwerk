// SPDX-License-Identifier: AGPL-3.0-or-later

// Gebruiker facts shared by the Gebruikers screens, their CSV import and the mock.

/** The ring colours of board 12, in order. */
export const RING_COLOURS: readonly string[] = [
  '#2F6FD6',
  '#3DBE4A',
  '#E2C410',
  '#E07A1F',
  '#C93636',
  '#C2387A',
  '#8A3FC2',
  '#4F46C8',
  '#0F7F86',
  '#8B5A2B',
  '#4A5568',
  '#1B2230',
];

/**
 * The fields of a gebruiker only the admin sets (`rights::ADMIN_USER_FIELDS` in the core, step
 * 44c). A teacher's own file keeps changing the rest (preferences, photo).
 */
export const ADMIN_USER_FIELDS = [
  'voornaam',
  'tussenvoegsel',
  'achternaam',
  'afkorting',
  'schoolsoort',
  'vakken',
  'actief',
  'isAdmin',
  'kleur',
] as const;

/** The PIN fields: changed only by the core's PIN flows, never by a write (review 44c M2). */
export const PIN_USER_FIELDS = ['pinHash', 'recoveryCodeHashes'] as const;

/** `gebruikers/<id>.json` (one level, any case): a user record. */
export const USER_PATH = /^gebruikers\/[^/]+\.json$/i;

/**
 * As `rights::public_user` (step 55a.3, security review M2): what a read gives the UI, without
 * the PIN fields and with `hasPin`. Used by the mock backend.
 */
export function publicUser<T>(user: T): T {
  if (!user || typeof user !== 'object' || Array.isArray(user)) return user;
  const out = { ...(user as Record<string, unknown>) };
  const hash = out.pinHash;
  for (const f of PIN_USER_FIELDS) delete out[f];
  out.hasPin = typeof hash === 'string' && hash !== '';
  return out as T;
}

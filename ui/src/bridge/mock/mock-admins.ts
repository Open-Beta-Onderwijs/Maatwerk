// SPDX-License-Identifier: AGPL-3.0-or-later

// Several admins in the mock backend (M2.1, decisions 44-48), as `maatwerk-core::auth::admins`
// and the user-file refusals of `rights::check_user_write`. Same rules and Dutch texts; the core
// is the source of truth.

import { hasTemporaryPin, USER_PATH } from '../../domain/gebruikers';

type Rec = Readonly<Record<string, unknown>>;

const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

/** As `admins::counts`: an admin who keeps the folder administrable. */
export function countsAsAdmin(user: unknown): boolean {
  return (
    isRec(user) &&
    user.isAdmin === true &&
    user.actief !== false &&
    typeof user.pinHash === 'string' &&
    user.pinHash !== '' &&
    !hasTemporaryPin(user)
  );
}

export const LAST_ADMIN =
  'Er moet minstens één andere actieve beheerder met een eigen pincode overblijven. ' +
  'Voeg eerst een beheerder toe, of laat een andere beheerder eerst de tijdelijke pincode wijzigen.';

/**
 * As `rights::check_user_write`'s admin rules (`forbidden`): no admin deleted (`next` null), no
 * admin file added by a write, no `isAdmin` change. Null when the write may go on.
 */
export function adminFlagRefusal(relPath: string, old: unknown, next: unknown): string | null {
  if (!USER_PATH.test(relPath)) return null;
  const flag = (v: unknown) => isRec(v) && v.isAdmin === true;
  if (old !== null && next === null && flag(old))
    return 'Een beheerder wordt niet verwijderd: deactiveer de beheerder.';
  if (old === null && next !== null && flag(next))
    return 'Een beheerder voeg je toe met Beheerder toevoegen (Beheer › Gebruikers).';
  if (old !== null && next !== null && flag(old) !== flag(next))
    return 'Een docent wordt geen beheerder en een beheerder geen docent: een beheerder voeg je apart toe.';
  return null;
}

/**
 * As `admins::guard_write` (`edit_locked`): a write that takes an admin out of
 * [`countsAsAdmin`] needs another admin who still counts. `users` is every user file.
 */
export function lastAdminRefusal(
  relPath: string,
  old: unknown,
  next: unknown,
  users: readonly { name: string; data: unknown }[],
): string | null {
  if (!USER_PATH.test(relPath) || !countsAsAdmin(old) || countsAsAdmin(next)) return null;
  const own = relPath.replace(/^gebruikers\//i, '').toLowerCase();
  const other = users.some((u) => u.name.toLowerCase() !== own && countsAsAdmin(u.data));
  return other ? null : LAST_ADMIN;
}

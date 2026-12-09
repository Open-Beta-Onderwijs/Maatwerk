// SPDX-License-Identifier: AGPL-3.0-or-later

/** What an avatar shows of a user without a photo. */
export interface InitialsUser {
  afkorting?: string | null;
  voornaam?: string | null;
  achternaam?: string | null;
}

/**
 * The text in an avatar without a photo: the afkorting, else the first letters of voornaam and
 * achternaam. One rule for every avatar, the login's too (review 49 n2).
 */
export function initialsOf(user: InitialsUser): string {
  const afk = user.afkorting?.trim();
  if (afk) return afk;
  const letters = (user.voornaam?.trim()?.[0] ?? '') + (user.achternaam?.trim()?.[0] ?? '');
  return letters || '?';
}

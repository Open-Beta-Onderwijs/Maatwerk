// SPDX-License-Identifier: AGPL-3.0-or-later

// What the login screen shows (V-04, design spec 4.2; step 49, `step-49-login.md`): the vak
// tiles and, for the chosen vak, the users in groups: Docenten, "Sectievoorzitter &
// -secretaris", Gast and Beheer. Pure: the screen (screens/login/) draws it.

export interface LoginUser {
  id: string;
  voornaam: string;
  tussenvoegsel?: string;
  achternaam?: string;
  afkorting?: string | null;
  kleur?: string | null;
  foto?: string | null;
  isAdmin?: boolean;
  actief?: boolean;
  vakken?: string[];
  pinHash?: string | null;
}

/**
 * How a user logs in: as a teacher, as the vak's sectievoorzitter or sectiesecretaris (the same
 * rights, decision 80), or as the admin.
 */
export type LoginRole = 'docent' | 'voorzitter' | 'secretaris' | 'beheer' | 'gast';

/** One tile on the user panel: a user and the role they log in with. */
export interface LoginTile {
  user: LoginUser;
  role: LoginRole;
}

export type LoginGroupKey = 'docenten' | 'bestuur' | 'gast' | 'beheer';

export interface LoginGroup {
  key: LoginGroupKey;
  /** The heading (step 49 design 2.2). */
  label: string;
  tiles: LoginTile[];
}

export interface VakTile {
  key: string;
  name: string;
  emoji: string;
  /** No teachers for this vak (and other vakken have some): shown but not clickable. */
  disabled: boolean;
}

export const VAK_EMOJI: Readonly<Record<string, string>> = {
  nat: '⚡',
  bio: '🌱',
  schk: '⚗️',
  wi: '📐',
};

const ROLE_LABEL: Record<LoginRole, string> = {
  docent: 'Docent',
  voorzitter: 'Sectievoorzitter',
  secretaris: 'Sectiesecretaris',
  beheer: 'Beheerder',
  gast: 'Gast',
};

/** The gast of a sectie (step 36): no user file; its id is also its presence file name. */
export function gastUser(vak: string): LoginUser {
  return {
    id: `gast-${vak}`,
    voornaam: 'Gast',
    achternaam: `(${vak})`,
    afkorting: 'G',
    kleur: '#6b7280',
    foto: null,
    actief: true,
    vakken: [vak],
  };
}

/** A presence entry's user: a user record, or the gast of a sectie ("Gast (nat)"). */
export function presenceUser<U extends { id: string }>(
  users: readonly U[],
  id: string,
): U | LoginUser | undefined {
  const user = users.find((u) => u.id === id);
  if (user) return user;
  const vak = /^gast-([\w-]+)$/.exec(id)?.[1];
  return vak ? gastUser(vak) : undefined;
}

/** The role the backend checks at login (`maatwerk_core::rights::Role`). */
export function backendRole(role: LoginRole, vak: string): string {
  if (role === 'voorzitter' || role === 'secretaris') return `bestuur:${vak}`;
  if (role === 'gast') return `gast:${vak}`;
  return role;
}

/** The previous login's vak among the tiles, when it can be chosen (highlighted at the start). */
export function rememberedTile(
  tiles: readonly VakTile[],
  remembered: string | null,
): string | null {
  return tiles.find((t) => t.key === remembered && !t.disabled)?.key ?? null;
}

/** "Docent", "Sectievoorzitter", "Sectiesecretaris" or "Beheerder" (under the name in the PIN block). */
export function roleLabel(role: LoginRole): string {
  return ROLE_LABEL[role];
}

function teachersOf(users: readonly LoginUser[], vak: string): LoginUser[] {
  return users.filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(vak));
}

const collator = new Intl.Collator('nl', { sensitivity: 'base' });

/**
 * The tiles, alphabetical by name (step 49 design 1). A vak without teachers is disabled, unless
 * no vak has any: then the admin (who sets up the users) must still get in.
 */
export function vakTiles(
  users: readonly LoginUser[],
  display: Readonly<Record<string, string>>,
): VakTile[] {
  const keys = Object.keys(display);
  const counts = new Map(keys.map((k) => [k, teachersOf(users, k).length]));
  const anyTeachers = [...counts.values()].some((n) => n > 0);
  return keys
    .map((key) => ({
      key,
      name: display[key] ?? key,
      emoji: VAK_EMOJI[key] ?? '',
      disabled: anyTeachers && counts.get(key) === 0,
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** Voornaam, then achternaam without the tussenvoegsel (`nl`): Jan Jansen before Jan de Vries. */
function byName(a: LoginUser, b: LoginUser): number {
  return (
    collator.compare(a.voornaam, b.voornaam) ||
    collator.compare(a.achternaam ?? '', b.achternaam ?? '') ||
    a.id.localeCompare(b.id)
  );
}

/**
 * The user groups of `vak` (step 49 design 2.1): its active teachers by name; its
 * sectievoorzitter and sectiesecretaris (active teachers of the vak, decisions 13 and 80) in one
 * group; the gast when the admin switched it on; the active admin. Empty groups are left out.
 */
export function loginGroups(
  users: readonly LoginUser[],
  vak: string,
  voorzitterId: string | null,
  secretarisId: string | null = null,
  gast = false,
): LoginGroup[] {
  const teachers = teachersOf(users, vak);
  const voorzitter = teachers.find((u) => u.id === voorzitterId);
  const secretaris = teachers.find((u) => u.id === secretarisId && u.id !== voorzitterId);
  const admin = users.find((u) => u.isAdmin && u.actief);
  const bestuur: LoginTile[] = [];
  if (voorzitter) bestuur.push({ user: voorzitter, role: 'voorzitter' });
  if (secretaris) bestuur.push({ user: secretaris, role: 'secretaris' });
  const groups: LoginGroup[] = [
    {
      key: 'docenten',
      label: 'Docenten',
      tiles: [...teachers].sort(byName).map((user) => ({ user, role: 'docent' })),
    },
    { key: 'bestuur', label: 'Sectievoorzitter & -secretaris', tiles: bestuur },
    { key: 'gast', label: 'Gast', tiles: gast ? [{ user: gastUser(vak), role: 'gast' }] : [] },
    { key: 'beheer', label: 'Beheer', tiles: admin ? [{ user: admin, role: 'beheer' }] : [] },
  ];
  return groups.filter((g) => g.tiles.length > 0);
}

/** "Jan de Vries". */
function fullName(u: LoginUser): string {
  return [u.voornaam, u.tussenvoegsel, u.achternaam]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * The caption under a tile's first name (design 2.3): a teacher's afkorting (empty without
 * one, user 2026-12-06), "voorzitter" or "secretaris"; nothing for the gast and the admin.
 */
export function tileCaption(t: LoginTile): string {
  if (t.role === 'docent') return t.user.afkorting?.trim() ?? '';
  if (t.role === 'voorzitter' || t.role === 'secretaris') return t.role;
  return '';
}

/** The accessible name and tooltip (design 5): "Jan de Vries, docent, VRI". */
export function tileName(t: LoginTile): string {
  if (t.role === 'gast') return 'Gast, gastaccount';
  if (t.role === 'beheer') return `${fullName(t.user)}, beheer`;
  if (t.role === 'docent') {
    const afk = tileCaption(t);
    return afk ? `${fullName(t.user)}, docent, ${afk}` : `${fullName(t.user)}, docent`;
  }
  return `${fullName(t.user)}, sectie${t.role}`;
}

/**
 * The avatar text without a photo on the login (design 2.3): the first letters of voornaam and
 * achternaam (the afkorting is the caption), "G" for the gast, the admin's afkorting.
 */
export function loginInitials(u: LoginUser, role: LoginRole): string {
  if (role === 'gast') return 'G';
  if (role === 'beheer' && u.afkorting?.trim()) return u.afkorting.trim().toUpperCase();
  const letters = (u.voornaam.trim()[0] ?? '') + (u.achternaam?.trim()[0] ?? '');
  return letters.toUpperCase() || '?';
}

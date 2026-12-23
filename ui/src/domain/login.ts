// SPDX-License-Identifier: AGPL-3.0-or-later

// What the login screen shows (V-04, design spec 4.2; step 49, `step-49-login.md`): the vak
// tiles and, for the chosen vak, the users in groups: Docenten, "Sectievoorzitter &
// -secretaris", Gast and Beheer. Pure: the screen (screens/login/) draws it.

import { initialsOf } from './initials';
import { sectieKeys, sectieNaam, vakSchool } from './vakken';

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
  /** Whether the user has a PIN; the PIN fields themselves never reach the UI (step 55a.3). */
  hasPin?: boolean;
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

type LoginGroupKey = 'docenten' | 'bestuur' | 'gast' | 'beheer';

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

/** The emoji of the secties of a `school.json` without them. */
const DEFAULT_EMOJI: Readonly<Record<string, string>> = {
  nat: '⚡',
  bio: '🌱',
  schk: '⚗️',
  wi: '📐',
};

/** The emoji of a sectie on its login tile. */
export function sectieEmoji(sectie: string, school = vakSchool()): string {
  return school.secties?.[sectie]?.emoji ?? DEFAULT_EMOJI[sectie] ?? '';
}

/** The title under the name on a tile and in the PIN block (user 2026-12-07). */
const ROLE_LABEL: Record<LoginRole, string> = {
  docent: 'Docent',
  voorzitter: 'Voorzitter',
  secretaris: 'Secretaris',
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
  // The login vak scopes the opdrachten a docent may change (decision 136).
  if (role === 'docent') return `docent:${vak}`;
  return role;
}

/** The previous login's vak among the tiles, when it can be chosen (highlighted at the start). */
export function rememberedTile(
  tiles: readonly VakTile[],
  remembered: string | null,
): string | null {
  return tiles.find((t) => t.key === remembered && !t.disabled)?.key ?? null;
}

/** "Docent", "Voorzitter", "Secretaris", "Gast" or "Beheerder" (under the name on a tile and in the PIN block). */
export function roleLabel(role: LoginRole): string {
  return ROLE_LABEL[role];
}

function teachersOf(users: readonly LoginUser[], vak: string): LoginUser[] {
  return users.filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(vak));
}

const collator = new Intl.Collator('nl', { sensitivity: 'base' });

/**
 * The tiles, a sectie each, alphabetical by name (step 49 design 1). A sectie without teachers is
 * disabled, unless none has any: then the admin (who sets up the users) must still get in.
 */
export function vakTiles(users: readonly LoginUser[], school = vakSchool()): VakTile[] {
  const keys = sectieKeys(school);
  const counts = new Map(keys.map((k) => [k, teachersOf(users, k).length]));
  const anyTeachers = [...counts.values()].some((n) => n > 0);
  return keys
    .map((key) => ({
      key,
      name: sectieNaam(key, school),
      emoji: sectieEmoji(key, school),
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
 * group; the gast when the admin switched it on; every active admin by name (M2 decision 34). Empty
 * groups are left out.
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
  const admins = users.filter((u) => u.isAdmin && u.actief).sort(byName);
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
    { key: 'beheer', label: 'Beheer', tiles: admins.map((user) => ({ user, role: 'beheer' })) },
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

/** The caption under a tile's first name: the title of the role (user 2026-12-07). */
export function tileCaption(t: LoginTile): string {
  return roleLabel(t.role);
}

/** The accessible name and tooltip (design 5): "Jan de Vries, docent, VRI". */
export function tileName(t: LoginTile): string {
  if (t.role === 'gast') return 'Gast, gastaccount';
  if (t.role === 'beheer') return `${fullName(t.user)}, beheer`;
  if (t.role === 'docent') {
    const afk = t.user.afkorting?.trim();
    return afk ? `${fullName(t.user)}, docent, ${afk}` : `${fullName(t.user)}, docent`;
  }
  return `${fullName(t.user)}, sectie${t.role}`;
}

/**
 * The avatar text without a photo on the login (user 2026-12-07): the afkorting, else the first
 * letters of voornaam and achternaam (backlog: make the afkorting required); "G" for the gast.
 */
export function loginInitials(u: LoginUser, role: LoginRole): string {
  // The rule of every other avatar (review 49 n2), in capitals here as the user asked
  // (2026-12-07); the gast's "G" aside.
  return role === 'gast' ? 'G' : initialsOf(u).toUpperCase();
}

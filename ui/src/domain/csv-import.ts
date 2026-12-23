// SPDX-License-Identifier: AGPL-3.0-or-later

// Shared rules of the CSV imports (step 44c, decisions 106-110): vak aliases, the tussenvoegsel
// strip, Geslacht and Stamklas, and the docent matcher. Pure; the import modals only render.

import type { Vak } from './types';
import { sectieKeys, sectieNaam, sectieOf, vakSchool, vakTaught } from './vakken';

/** What a Vak cell of a CSV means: a sectie, and the vakken in it that the text names. */
export interface CsvVak {
  sectie: string;
  /** Vak keys; empty: only the sectie is named ("wiskunde" may be several vakken). */
  vakken: string[];
}

/**
 * The vak of a CSV value (any case, surrounding spaces ignored; decision 109, M3 decision 38): the
 * name, a vakcode (also without its leading zeros) or a CSV name of a vak, or the name or key of a sectie. Null when it names none,
 * or vakken of more than one sectie.
 */
export function vakFromCsv(raw: string | null | undefined, school = vakSchool()): CsvVak | null {
  const text = (raw ?? '').trim().toLowerCase();
  if (!text) return null;
  const bare = (code: string) => code.replace(/^0+(?=\d)/, '');
  const isCode = /^\d+$/.test(text);
  const named = (key: string, vak: Vak) =>
    [key, vak.naam, ...(vak.csv ?? [])].some((x) => x.toLowerCase() === text) ||
    (isCode &&
      [key, vak.codes?.havoVwo, vak.codes?.vmbo].some((c) => !!c && bare(c) === bare(text)));
  const vakken = Object.entries(school.vakken ?? {}).flatMap(([key, vak]) =>
    vak && named(key, vak) ? [key] : [],
  );
  const sectie = sectieKeys(school).find(
    (s) => s.toLowerCase() === text || sectieNaam(s, school).toLowerCase() === text,
  );
  const of = new Set(vakken.map((v) => sectieOf(v, school)));
  const found = sectie ?? (of.size === 1 ? [...of][0] : undefined);
  if (!found) return null;
  return { sectie: found, vakken: vakken.filter((v) => sectieOf(v, school) === found) };
}

/** The one vak of a Vak cell that is taught in this jaarlaag on this schoolsoort, or null. */
export function csvVakIn(
  csv: CsvVak,
  jaarlaag: string,
  schoolsoort: string,
  school = vakSchool(),
): string | null {
  const fit = csv.vakken.filter((v) => {
    const vak = school.vakken?.[v];
    return vak && vakTaught(vak, jaarlaag, [schoolsoort]);
  });
  return fit.length === 1 ? fit[0]! : null;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Achternaam without the row's own Tussenvoegsel (decision 106): removed where it stands as whole
 * words at the start ("van der Berg") or the end ("Berg, van der", "Berg; van der"), any case,
 * with the commas, semicolons and whitespace around it. Anywhere else (in the middle, glued with a
 * hyphen) the Achternaam is returned unchanged, and so is one that would become empty.
 */
export function stripTussenvoegsel(
  achternaam: string | null | undefined,
  tussenvoegsel: string | null | undefined,
): string {
  const name = achternaam ?? '';
  const words = (tussenvoegsel ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return name;
  const tv = words.map(escapeRegExp).join('\\s+');
  const sep = '[\\s,;]';
  const tries = [
    new RegExp(`^${sep}*${tv}${sep}+(?=\\S)`, 'iu'),
    new RegExp(`(?<=\\S)${sep}+${tv}${sep}*$`, 'iu'),
  ];
  for (const re of tries) {
    if (!re.test(name)) continue;
    const rest = name.replace(re, '').trim();
    if (rest) return rest;
  }
  return name;
}

export type Geslacht = 'M' | 'V' | 'X';

const GESLACHT: Readonly<Record<string, Geslacht>> = {
  m: 'M',
  man: 'M',
  jongen: 'M',
  v: 'V',
  vrouw: 'V',
  meisje: 'V',
  x: 'X',
  anders: 'X',
};

/**
 * Geslacht of a CSV value (decision 107, any case): the stored letter, or '' with `invalid` for a
 * value that is not one of the accepted words. An empty cell is empty, not invalid.
 */
export function geslachtFromCsv(raw: string | null | undefined): {
  value: Geslacht | '';
  invalid: boolean;
} {
  const v = (raw ?? '').trim();
  if (!v) return { value: '', invalid: false };
  const value = GESLACHT[v.toLowerCase()];
  return value ? { value, invalid: false } : { value: '', invalid: true };
}

/** A stamklas as stored (decision 108): trimmed, upper case ("3a" and "3A" are "3A"). */
export function normalStamklas(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase();
}

/** The gebruiker fields the docent matcher reads. */
export interface DocentCandidate {
  id: string;
  voornaam?: string | null;
  tussenvoegsel?: string | null;
  achternaam?: string | null;
  afkorting?: string | null;
  actief?: boolean;
  isAdmin?: boolean;
  vakken?: readonly string[] | null;
}

export interface DocentMatch {
  /** The value as written in the CSV (trimmed). */
  raw: string;
  /** The matched gebruiker; absent when unknown or ambiguous. */
  user?: DocentCandidate;
  status: 'ok' | 'unknown' | 'ambiguous';
  /** Matched, but the gebruiker does not teach in the group's sectie (linked, amber in the preview). */
  otherVak?: boolean;
}

/** "Jan de Vries": the full name a Docent value may use. */
export const candidateName = (u: DocentCandidate): string =>
  [u.voornaam, u.tussenvoegsel, u.achternaam]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' ');

const fold = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The Docent cell of a group row (decision 110): comma-separated values, each the full name or
 * the afkorting (any case) of an active gebruiker (never the admin). A value that fits no one is
 * `unknown`, one that fits several `ambiguous`; both leave the group without that docent. A
 * gebruiker who does not teach `vak` still matches, marked `otherVak`. Empty values are dropped.
 */
export function matchDocenten(
  raw: string | null | undefined,
  users: readonly DocentCandidate[],
  vak: string | null,
): DocentMatch[] {
  const candidates = users.filter((u) => u.actief !== false && !u.isAdmin);
  return (raw ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((value): DocentMatch => {
      const key = fold(value);
      const byAfkorting = candidates.filter((u) => fold(u.afkorting ?? '') === key);
      const byName = candidates.filter((u) => fold(candidateName(u)) === key);
      const found = [...new Set([...byAfkorting, ...byName])];
      if (found.length === 0) return { raw: value, status: 'unknown' };
      if (found.length > 1) return { raw: value, status: 'ambiguous' };
      const user = found[0]!;
      const otherVak = vak !== null && !(user.vakken ?? []).includes(vak);
      return { raw: value, user, status: 'ok', ...(otherVak ? { otherVak } : {}) };
    });
}

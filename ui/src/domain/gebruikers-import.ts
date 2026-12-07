// SPDX-License-Identifier: AGPL-3.0-or-later

// "Gebruikers importeren, heractiveren en deactiveren" (step 44c, decisions 111-113): what a
// gebruikers CSV does to the gebruikers of the school. Pure; the modal renders the plan and writes
// one gebruiker at a time.

import { stripTussenvoegsel, vakFromCsv } from './csv-import';
import { RING_COLOURS } from './gebruikers';
import { SCHOOLSOORTEN } from './schoolsoort';

/** The gebruiker fields the import reads and writes (the store's `User` fits). */
export interface ImportUser {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  afkorting?: string | null;
  schoolsoort?: string[];
  vakken?: string[];
  actief?: boolean;
  isAdmin?: boolean;
  kleur?: string | null;
  foto?: string | null;
  [key: string]: unknown;
}

/** The fields an import sets, in preview order. */
export const IMPORT_FIELDS = [
  'voornaam',
  'tussenvoegsel',
  'achternaam',
  'afkorting',
  'schoolsoort',
  'vakken',
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export interface FieldChange {
  field: ImportField;
  before: string;
  after: string;
}

/** A gebruiker the import writes: new, updated or reactivated. */
export interface UserImportItem {
  /** CSV row number (the header is row 1). */
  row: number;
  /** The gebruiker as it will be saved. */
  user: ImportUser;
  /** For a match: the gebruiker as it is now. */
  before?: ImportUser;
  /** For a match: old -> new per changed field (lists as "a, b"). */
  changes: FieldChange[];
  /** The CSV's Achternaam, when the tussenvoegsel strip changed it. */
  achternaamWas?: string;
}

export interface SkippedRow {
  row: number;
  /** What identifies the row: its Afkorting, else its name. */
  label: string;
  reason: string;
}

export interface UserImportPlan {
  nieuw: UserImportItem[];
  bijgewerkt: UserImportItem[];
  /** Matched an inactive gebruiker: reactivated (and updated, when `changes` says so). */
  heractiveerd: UserImportItem[];
  /** Matched, active and unchanged: nothing to write. */
  ongewijzigd: number;
  /** Active non-admin gebruikers whose afkorting is not in the CSV (decision 113). */
  nietOpnieuw: ImportUser[];
  skipped: SkippedRow[];
}

export interface UserImportOptions {
  /** "Tussenvoegsel uit Achternaam halen" (decision 106; off by default). */
  stripTussenvoegsel?: boolean;
  /** Time base for new ids (`gebr-<ms>`, as Gebruiker toevoegen; one ms per new gebruiker). */
  now?: number;
}

/** The columns a gebruikers CSV must have (decision 111), any case. */
export const USER_COLUMNS = [
  'Voornaam',
  'Tussenvoegsel',
  'Achternaam',
  'Afkorting',
  'Schoolsoort',
  'Vakken',
] as const;

/**
 * The columns of {@link USER_COLUMNS} the header lacks (review 44c M1: a missing column would
 * clear that field for every matched gebruiker, or leave every gebruiker unmatched).
 */
export function missingUserColumns(headers: readonly string[]): string[] {
  const have = new Set(headers.map((h) => h.trim().toLowerCase()));
  return USER_COLUMNS.filter((c) => !have.has(c.toLowerCase()));
}

/** A cell by column name, any case of the header. */
const cell = (r: Record<string, string>, name: string) => {
  const want = name.toLowerCase();
  const k = Object.keys(r).find((h) => h.trim().toLowerCase() === want);
  return (k === undefined ? '' : (r[k] ?? '')).trim();
};

/** How many rows matched a gebruiker that exists (deactivating needs at least one). */
export const matchedExisting = (plan: UserImportPlan) =>
  plan.bijgewerkt.length + plan.heractiveerd.length + plan.ongewijzigd;

const key = (afkorting: string | null | undefined) => (afkorting ?? '').trim().toLowerCase();

const list = (v: readonly string[] | null | undefined) => [...(v ?? [])].sort().join(', ');

const fieldText = (u: ImportUser, f: ImportField): string => {
  const v = u[f];
  return Array.isArray(v) ? list(v as string[]) : String(v ?? '');
};

/**
 * The plan for a gebruikers CSV (columns Voornaam, Tussenvoegsel, Achternaam, Afkorting,
 * Schoolsoort, Vakken; Schoolsoort and Vakken comma-separated, Vakken per decision 109) against
 * `users` (decisions 111-113). A row matches a gebruiker by Afkorting, any case. Skipped, with the
 * reason: an empty Afkorting or Voornaam, an Afkorting that occurs more than once in the CSV (every
 * such row) or belongs to more than one gebruiker, the admin's Afkorting (never matched), an
 * unknown schoolsoort or vak. A match gets the CSV's names, Schoolsoort and Vakken and is
 * reactivated if needed; everything else (PIN, kleur, foto, roles) stays. A new gebruiker gets the
 * next ring colour and no PIN.
 */
export function planUserImport(
  rows: readonly Record<string, string>[],
  users: readonly ImportUser[],
  options: UserImportOptions = {},
): UserImportPlan {
  const plan: UserImportPlan = {
    nieuw: [],
    bijgewerkt: [],
    heractiveerd: [],
    ongewijzigd: 0,
    nietOpnieuw: [],
    skipped: [],
  };
  const csvCount = new Map<string, number>();
  for (const r of rows) {
    const k = key(cell(r, 'Afkorting'));
    if (k) csvCount.set(k, (csvCount.get(k) ?? 0) + 1);
  }
  const byAfkorting = new Map<string, ImportUser[]>();
  // The admin is never matched: it may share a teacher's afkorting (user 2026-12-07).
  for (const u of users) {
    if (u.isAdmin) continue;
    const k = key(u.afkorting);
    if (k) byAfkorting.set(k, [...(byAfkorting.get(k) ?? []), u]);
  }
  const usedIds = new Set(users.map((u) => u.id));
  let nextTime = options.now ?? Date.now();
  let colour = users.filter((u) => !u.isAdmin).length;

  rows.forEach((r, i) => {
    const row = i + 2;
    const afkorting = cell(r, 'Afkorting');
    const voornaam = cell(r, 'Voornaam');
    const label = afkorting || [voornaam, cell(r, 'Achternaam')].filter(Boolean).join(' ') || '—';
    const skip = (reason: string) => plan.skipped.push({ row, label, reason });
    if (!afkorting) return skip('Afkorting ontbreekt');
    const k = key(afkorting);
    if ((csvCount.get(k) ?? 0) > 1) return skip('Afkorting staat meer dan eens in het bestand');
    const matches = byAfkorting.get(k) ?? [];
    if (matches.length > 1) return skip('Afkorting hoort bij meer dan één gebruiker');
    if (!voornaam) return skip('Voornaam ontbreekt');

    const schoolsoort: string[] = [];
    for (const raw of splitList(cell(r, 'Schoolsoort'))) {
      const ss = SCHOOLSOORTEN.find((s) => s.toLowerCase() === raw.toLowerCase());
      if (!ss) return skip(`Onbekende schoolsoort "${raw}"`);
      if (!schoolsoort.includes(ss)) schoolsoort.push(ss);
    }
    const vakken: string[] = [];
    for (const raw of splitList(cell(r, 'Vakken'))) {
      const vak = vakFromCsv(raw);
      if (!vak) return skip(`Onbekend vak "${raw}"`);
      if (!vakken.includes(vak)) vakken.push(vak);
    }
    const tussenvoegsel = cell(r, 'Tussenvoegsel');
    const csvAchternaam = cell(r, 'Achternaam');
    const achternaam = options.stripTussenvoegsel
      ? stripTussenvoegsel(csvAchternaam, tussenvoegsel)
      : csvAchternaam;
    const fields = {
      voornaam,
      tussenvoegsel,
      achternaam,
      afkorting: afkorting.toUpperCase(),
      schoolsoort,
      vakken,
    };
    const stripped = achternaam !== csvAchternaam ? { achternaamWas: csvAchternaam } : {};

    const old = matches[0];
    if (!old) {
      let id: string;
      do id = `gebr-${nextTime++}`;
      while (usedIds.has(id));
      usedIds.add(id);
      const kleur = RING_COLOURS[colour++ % RING_COLOURS.length]!;
      plan.nieuw.push({
        row,
        user: { id, ...fields, kleur, foto: null, isAdmin: false, actief: true },
        changes: [],
        ...stripped,
      });
      return;
    }
    const user: ImportUser = { ...old, ...fields, actief: true };
    // Same lists in another order are no change: keep the stored order then.
    for (const f of ['schoolsoort', 'vakken'] as const) {
      if (list(old[f]) === list(user[f])) user[f] = old[f] ?? [];
    }
    const changes = IMPORT_FIELDS.filter((f) => fieldText(old, f) !== fieldText(user, f)).map(
      (field) => ({ field, before: fieldText(old, field), after: fieldText(user, field) }),
    );
    const item: UserImportItem = { row, user, before: old, changes, ...stripped };
    if (old.actief === false) plan.heractiveerd.push(item);
    else if (changes.length) plan.bijgewerkt.push(item);
    else plan.ongewijzigd++;
  });

  plan.nietOpnieuw = users.filter(
    (u) => u.actief !== false && !u.isAdmin && !csvCount.has(key(u.afkorting)),
  );
  return plan;
}

function splitList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

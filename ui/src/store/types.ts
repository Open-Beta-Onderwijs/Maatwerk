// SPDX-License-Identifier: AGPL-3.0-or-later

/** Shapes of the files the Store reads that have no domain type of their own. */

import type { Combinaties, Meta, OpgeslagenTaxonomie, Vak } from '../domain/types';

/**
 * `gebruikers/<id>.json` (ADR-0003 C16). No index signature, so the narrower user shapes of the
 * screens (`LoginUser`, `EditableUser`) are Users; preferences are read by `domain/preferences`.
 */
export interface User {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  afkorting?: string | null;
  kleur?: string | null;
  foto?: string | null;
  isAdmin?: boolean;
  actief?: boolean;
  vakken?: string[];
  schoolsoort?: string[];
  /** Whether the user has a PIN; the PIN fields themselves never reach the UI (step 55a.3). */
  hasPin?: boolean;
  /** M2.1: the PIN is a temporary one an admin set (the user chooses their own at the login). */
  hasTemporaryPin?: boolean;
  _meta?: Meta;
}

/** `school.json` `secties.<vak>`: who leads the sectie, and whether it has a gast (step 36). */
interface Sectie {
  voorzitter?: string | null;
  secretaris?: string | null;
  gast?: boolean;
  /** 1.3 (`maatwerk_core::vakken::model::Sectie`): name, emoji, vak keys in order. */
  naam?: string;
  emoji?: string | null;
  vakken?: string[];
  combinaties?: Combinaties;
  /** Absent or false: derived by the migration, not accepted yet (M3 decision 52). */
  combinatiesBevestigd?: boolean;
  /** 1.5 (M5 decision 51): how a question with several onderwerpen counts; absent: `verdeeld`. */
  onderwerpTelling?: 'verdeeld' | 'vol';
  /** 1.6 (M6 decision 86): "Staat voorop" per vak; a vak that is absent has RTTI. */
  taxonomie?: Partial<Record<string, OpgeslagenTaxonomie>>;
  [key: string]: unknown;
}

/** `school.json`. */
export interface School {
  /** 1.3: the vakken of the school by key. */
  vakken?: Partial<Record<string, Vak>>;
  secties?: Partial<Record<string, Sectie>>;
  /** 1.5 (M5 decisions 49 and 134): 1 to 5; absent: 5. */
  periodes?: number;
  /** The school's own schoolsoorten. */
  schoolsoort?: string[];
  _meta?: Meta;
  [key: string]: unknown;
}

/** `config.json`, with the active year resolved (see `getConfigSync`). */
export interface Config {
  activeYear: string;
  [key: string]: unknown;
}

/**
 * How the teacher logged in besides as a docent: the sectievoorzitter or sectiesecretaris badge
 * of a vak (step 7b, 35; the same rights, decision 80) or the vak's gast (step 36).
 */
export type ActiveRole =
  | { bestuur: string; kind: 'voorzitter' | 'secretaris'; gast?: undefined }
  | { gast: string; bestuur?: undefined };

/** The machine-local session file (not synced). */
export interface LocalSession {
  lastSubject?: string;
  lastUserId?: string;
  filtersByUser?: Record<string, FilterState>;
  [key: string]: unknown;
}

/** The saved filters that the list tabs share (M3 decision 113); '': "Alle". */
export interface SavedLists {
  /** Schoolsoorten of the chosen option, joined by `+`. */
  schoolsoort: string;
  /** Vak keys of the chosen option, joined by `+`. */
  vak: string;
  eigen: boolean;
}

/** What a list tab keeps for itself (M3 decisions 73, 113). */
export interface SavedTab {
  /** Leerlingen: students without a group show too. */
  zonderGroep?: boolean;
  /** Toetsen: the kinds of Soort resultaat that are on; missing: all. */
  soorten?: string[];
  /** The folded category headings (`placeKey`); missing: none. */
  ingeklapt?: string[];
  /** The headings that start folded and are open; missing: none. */
  uitgeklapt?: string[];
}

/** The saved filter bar of one teacher. */
export interface FilterState {
  schoolsoorten: string[];
  jaarlagen: string[];
  /** Of a sectie with several vakken: the vak keys that are on. */
  vakken?: string[];
  eigenOnly: boolean;
  /** Since 1.3: what `leerlingen`, `groepen` and `toetsen` share, and what each has for itself. */
  lijsten?: SavedLists;
  tabs?: Partial<Record<string, SavedTab>>;
}

/** An Error with the Store's `code` (and the details some codes carry). */
export interface StoreError extends Error {
  code?: string;
  relPath?: string;
  reason?: unknown;
  updatedBy?: string | null;
  unreadableHash?: string | null;
}

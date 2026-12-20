// SPDX-License-Identifier: AGPL-3.0-or-later

/** Shapes of the files the Store reads that have no domain type of their own. */

import type { Meta } from '../domain/types';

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
  [key: string]: unknown;
}

/** `school.json`. */
export interface School {
  secties?: Partial<Record<string, Sectie>>;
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

/** The saved filter bar of one teacher. */
export interface FilterState {
  schoolsoorten: string[];
  jaarlagen: string[];
  jaarlagenKlas: string[];
  eigenOnly: boolean;
}

/** An Error with the Store's `code` (and the details some codes carry). */
export interface StoreError extends Error {
  code?: string;
  relPath?: string;
  reason?: unknown;
  updatedBy?: string | null;
  unreadableHash?: string | null;
}

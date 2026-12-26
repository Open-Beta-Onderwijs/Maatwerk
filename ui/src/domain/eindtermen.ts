// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The files of 1.5 (docs/reference/data-files-v3.md, "Eindtermen en leerlijn (1.5)") and what the
 * commands about them give back (`maatwerk_core::eindtermen::wijzig`).
 */

import type { NumberedQuestion } from './question-structure';
import type { Meta } from './types';
import type { Versioned } from './versies';

/** An onderwerp of the sectie. */
export interface Onderwerp {
  id: string;
  /** A subdomein, or a domein without subdomeinen; of the catalogue or an own one. */
  onder: string;
  naam: string;
  /** The suggestion it was loaded from. */
  bron?: string;
  /** The first one it was copied from: two are the same when this, else the id, is equal. */
  herkomst?: string;
  bereidtVoorOp?: string[];
  archief?: boolean;
  [key: string]: unknown;
}

/** An own domein, or one of its subdomeinen (which has none itself). */
export interface EigenDomein {
  id: string;
  naam: string;
  subdomeinen?: EigenDomein[];
  herkomst?: string;
  archief?: boolean;
  [key: string]: unknown;
}

/** `eindtermen/<vak>_<soort>.json`. */
export interface EindtermenLijst {
  id: string;
  vak: string;
  schoolsoorten: string[];
  domeinen: EigenDomein[];
  onderwerpen: Onderwerp[];
  afgehandeld?: Partial<Record<string, { nieuw?: boolean; tm?: number; [key: string]: unknown }>>;
  _meta?: Meta;
  [key: string]: unknown;
}

/** A hoofdstuk in the plan; without `naam` a loose block of onderwerpen. */
export interface Hoofdstuk {
  id: string;
  naam?: string;
  jaarlaag: string;
  /** One, or two consecutive. */
  periodes: number[];
  /** Onderwerpen, whole subdomeinen and whole domeinen. */
  items: string[];
  [key: string]: unknown;
}

/** `leerlijn/<vak>_<soort>_<programma>.json`. */
export interface Leerlijn {
  id: string;
  vak: string;
  schoolsoorten: string[];
  programma: string | null;
  hoofdstukken: Hoofdstuk[];
  _meta?: Meta;
  [key: string]: unknown;
}

/** Which list: `schooljaar` says which cohorts count. */
export interface EindtermenVraag {
  vak: string;
  schoolsoort: string;
  schooljaar: string;
}

type Examen = 'CE' | 'SE' | 'CE+SE';

/** A domein or subdomein of the catalogue. */
export interface CatalogusDomein {
  id: string;
  code: string;
  naam: string;
  keuze: boolean;
  examen: Examen | null;
  subdomeinen: CatalogusDomein[];
  eindtermen: { id: string; code: string | null; tekst: string; examen: Examen | null }[];
}

export interface Suggestie {
  id: string;
  onder: string;
  naam: string;
  syllabus: string[];
  vanaf: number | null;
  tm: number | null;
}

/** `eindtermen_catalogus`: what the app ships for a vak and schoolsoort, the oldest cohort first. */
export interface EindtermenCatalogus {
  programmas: {
    id: string;
    naam: string;
    tm: number | null;
    jaarlagen: string[];
    domeinen: CatalogusDomein[];
    suggesties: Suggestie[];
  }[];
  /** The line to show with the suggestions (M5 decision 90). */
  vermelding: string;
}

/** A badge to handle; `id` is the key for `afgehandeld`. */
export type EindtermenMelding =
  | { soort: 'nieuw'; id: string }
  | { soort: 'vervalt'; id: string; onderwerp: string | null; tm: number };

/** `eindtermen_lijst`; `data` null: no file yet. */
export interface LijstStand {
  id: string;
  schoolsoorten: string[];
  data: EindtermenLijst | null;
  hash: string | null;
  /** The number of every own domein and subdomein by id: `X1`, `X1.2`. */
  nummers: Partial<Record<string, string>>;
  meldingen: EindtermenMelding[];
}

/** `leerlijn_lijst`. */
export interface LeerlijnStand {
  id: string;
  schoolsoorten: string[];
  data: Leerlijn | null;
  hash: string | null;
  /** In the order of time; `herhaling` false is the Introductie. */
  plaatsen: { hoofdstuk: string; item: string; herhaling: boolean }[];
  nietIngepland: string[];
}

export interface OnderwerpGebruik {
  toetsen: number;
  vragen: number;
  opdrachten: number;
  leerlijn: {
    lijst: string;
    programma: string | null;
    jaarlaag: string;
    periodes: number[];
    hoofdstuk: string | null;
  }[];
}

/** `eindtermen_gebruik`; not `compleet`: a file could not be read, so an id may be in use anyway. */
export interface EindtermenGebruik {
  perId: Partial<Record<string, OnderwerpGebruik>>;
  compleet: boolean;
}

/**
 * `onderwerp_plekken`: the toetsen and opdrachten that use one onderwerp, with only the fields for
 * their names; what the login may not open is only counted (M5 decision 141).
 */
export interface OnderwerpPlekken {
  toetsen: {
    schooljaar: string;
    toets: {
      id?: string;
      title?: string;
      parent_id?: string;
      description?: string;
      structureMode?: string;
      questions: NumberedQuestion[];
    };
    /** The ids of the questions. */
    vragen: string[];
  }[];
  opdrachten: Versioned[];
  dichteToetsen: number;
  dichteOpdrachten: number;
}

/** `eindtermen_wijzig`: the changes that need more than the list itself. */
export type EindtermenActie =
  | { soort: 'laad'; programma: string; gekozen: string[] }
  | {
      soort: 'kopieer';
      vak: string;
      schoolsoort: string;
      wat: { id: string; onder: string | null }[];
    }
  | { soort: 'verwijder'; id: string }
  | { soort: 'splits' };

export interface EindtermenGewijzigd {
  stand: LijstStand;
  /** After `verwijder`: deleted, or in the archive because something links it. */
  verwijderd: 'weg' | 'archief' | null;
}

/** `onderwerp_namen`: per opdracht the names of its onderwerpen. */
export interface OpdrachtOnderwerpen {
  opdracht: string;
  onderwerpen: { id: string; naam: string }[];
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// Shapes of the v1 data files, as far as the domain code reads them
// (docs/archive/phase-1/reference/data-files.md, docs/schemas/). Unknown fields pass through.

export type Rtti = 'R' | 'T1' | 'T2' | 'I';
export type QuestionKind = 'normal' | 'bonus' | 'diag';

export interface Question {
  id: string;
  max_points: number;
  /** Empty for a question without RTTI: every question of a total exam (decision 99). */
  rtti: Rtti | '';
  kind?: QuestionKind;
  /** 1.5 (M5 decision 106): a meerkeuzevraag with `opties` 2-6; an open vraag has neither. */
  type?: 'mc';
  opties?: number;
  /** 1.5: ids of onderwerpen and subdomeinen; absent when empty. */
  onderwerpen?: string[];
  [key: string]: unknown;
}

/** Format v3 (step 18, decision 14): a test or a practical assignment (PO). */
type ExamKind = 'toets' | 'po';

export interface Exam {
  id: string;
  subject?: string;
  /** Vak keys (M3 decision 58). */
  vakken?: string[];
  /** The groups that take it (M3 decision 47); absent: every matching group. */
  groepen?: string[];
  title?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  n_term?: number;
  /** `pta` is an SE test; anything else is a regular one. */
  type?: string;
  periode?: string | number | null;
  weging?: number;
  weging_se?: number;
  /**
   * `roman`, `alpha`, `alpha2` or `seq`: how the questions are numbered; `total` (step 47,
   * decision 99): "alleen puntentotaal", exactly the questions P, B, D without RTTI. Every test
   * has one since 0.47 (it wrote the guessed mode of older exams); a PO has none.
   */
  structureMode?: string;
  questions: Question[];
  parent_id?: string;
  /** A resit's own word, as typed: `INHAAL`, `HERKANSING`, or anything. */
  description?: string;
  /** Format v3; set on every exam since 0.47 (optional for the grade-input picks). */
  kind?: ExamKind;
  /** Format v3: a diagnostic test counts for neither rapport nor SE (weging 0, never PTA). */
  diagnostic?: boolean;
  /** Format v3: an inhaal/herkansing with the original's observaties, locked (F-12). */
  obs_from_parent?: boolean;
  /** Format v3 (F-14): opdrachten for a score below `onder` on question `vraag`. */
  opdrachtenVraag?: VraagCard[];
  /** A PO (step 22): the rubric it is graded with. */
  rubric_id?: string;
  /** A PO (step 22, decision 18): a student is in at most one. */
  projectgroepen?: Projectgroep[];
  attempt?: number;
  volgnummer?: number;
  obs_ids?: string[];
  /** Saved coupling { obsId: [opdrachtId] }. */
  opdrachten?: Record<string, string[]>;
  opdrachtenCijfer?: CijferCard[];
  /** Step 46 (F-36, decision 98): the Opdrachten genereren filter; absent = both off. */
  opdrachtenFilter?: OpdrachtenFilter;
  academic_year?: string;
  _meta?: Meta;
  [key: string]: unknown;
}

/** A projectgroep of a PO (step 22, decision 18). */
export interface Projectgroep {
  id: string;
  naam?: string;
  student_ids: StudentId[];
}

/** A typed score: number of points, `null` or `'N'` (not made), or any string as typed. */
export type ScoreValue = number | string | null;
export type QuestionScores = Record<string, ScoreValue>;

export interface Override {
  cijfer: number | null;
  berekend?: number | null;
}

/** Student ids are numbers in imported data and strings elsewhere (ADR-0003 C8). */
/** A student number; a string in format v2 (ADR-0003 C8). */
export type StudentId = string;

/** A bonus/malus line of a PO, in grade points (decisions 17, 28). */
export interface PoLine {
  label: string;
  value: number | null;
}

/**
 * What a score file holds for one PO besides the category scores (`po[examId]`, step 23). The
 * projectgroep's fields are copied into every member's file (decision 19); `ownLines` are the
 * student's own.
 */
export interface PoGrading {
  /** The projectgroep id these fields were copied from. */
  projectgroep?: string;
  /** Observatie ids per category id. */
  categoryObs?: Record<string, string[]>;
  categoryComments?: Record<string, string>;
  comment?: string;
  groupLines?: PoLine[];
  ownLines?: PoLine[];
}

/** One student's score file for one subject and year. */
export interface ScoreRecord {
  student_id?: StudentId;
  scores?: Record<string, QuestionScores>;
  overrides?: Record<string, Override>;
  observations?: Record<string, string[]>;
  /** PO grading per exam id (step 23). */
  po?: Record<string, PoGrading>;
  [key: string]: unknown;
}

export interface Student {
  id: StudentId;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  name?: string;
  stamklas?: string;
  jaarlaag?: string;
  schoolsoort?: string[];
  [key: string]: unknown;
}

export interface Group {
  id: string;
  name: string;
  subject?: string;
  /** The vak key (M3 decision 58); absent when unknown (M3 decision 63). */
  vak?: string;
  jaarlaag?: string | number;
  student_ids: StudentId[];
  /** The group's teachers (user ids); their scores are theirs to change (step 35). */
  docenten?: string[];
  _meta?: Meta;
  [key: string]: unknown;
}

export interface Meta {
  rev: number;
  createdBy: string | null;
  createdAt: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

/** `school.json` `vakken.<key>` (1.3, `maatwerk_core::vakken::model::Vak`). */
export interface Vak {
  naam: string;
  /** The vakcode per table of Bijlage VI; absent for an own vak (`x-…`). */
  codes?: { havoVwo?: string; vmbo?: string };
  /** `'1'`-`'6'`. */
  jaarlagen: string[];
  schoolsoorten: string[];
  /** Badge letter A-Z. */
  letter?: string | null;
  /** Other names in a CSV import. */
  csv?: string[];
}

/** What a sectie always takes together (M3 decision 43). */
export interface Combinaties {
  schoolsoorten: string[][];
  /** Vak keys. */
  vakken: string[][];
}

/** Format v3 (F-14): "score on question `vraag` below `onder`" -> these opdrachten. */
export interface VraagCard {
  id: string;
  /** A question id of the exam. */
  vraag: string;
  /** Points: a score below this matches, and so does `N` (not attempted); an empty score not. */
  onder: number;
  opdrachten?: string[];
}

/** The v3 defaults of an exam: `kind: 'toets'`, `diagnostic: false` when absent. */
export function withExamDefaults<E extends Partial<Exam>>(exam: E): E {
  return { ...exam, kind: exam.kind ?? 'toets', diagnostic: exam.diagnostic ?? false };
}

/**
 * The two switches of Opdrachten genereren, saved with the exam's opdrachten selection (decision
 * 98). Only a switch that is on is written; both off removes the key.
 */
export interface OpdrachtenFilter {
  /** Also opdrachten for another vak, jaarlaag or schoolsoort (before: "Toon alle opdrachten"). */
  negeerJaarlaag?: boolean;
  /** Also opdrachten not linked to the observatie, under each observatie. */
  negeerObservatie?: boolean;
}

export interface CijferCard {
  id: string;
  onder: number;
  opdrachten?: string[];
  [key: string]: unknown;
}

export interface Observatie {
  id: string;
  naam?: string;
  icon?: string;
  /** `toets`, `po` or both (step 21, decision 23); every observatie has it since 0.47. */
  toetstypes?: string[];
  /** The vakken it belongs to. */
  subjects?: string[];
  _meta?: Meta;
  [key: string]: unknown;
}

export interface Opdracht {
  id: string;
  naam?: string;
  vakken?: string[];
  jaarlagen?: (string | number)[];
  schoolsoort?: string[];
  observaties?: string[];
  /** 1.5: ids of onderwerpen and subdomeinen; absent when empty. */
  onderwerpen?: string[];
  /** Step 52: one letter A-Z (domain/versies.ts). */
  versie?: string;
  /** Step 52: the id of the opdracht that started the version group. */
  versieGroep?: string;
  _meta?: Meta;
  [key: string]: unknown;
}

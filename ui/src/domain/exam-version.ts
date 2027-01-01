// SPDX-License-Identifier: AGPL-3.0-or-later

// What Maatwerk 1.3 or 1.5 does not know in an exam (M5 decision 107, M6 decision 87): the first save of it
// makes that version read-only for the school, so the window asks first (`magVersieOpslaan`). The rules
// themselves are the core's (`eindtermen::bestand::exam_needs_1_5`, `beoordeling::needs_1_6`), which raise
// `minAppVersion`; these only say when to ask.

import { MAX_UP_TO_1_3, opgaveNumber } from './question-structure';
import type { Exam, Question } from './types';

type Vragen = Pick<Exam, 'questions' | 'structureMode'>;

/**
 * The reason, for the question before a save of `exams` (a toets, or the whole family); null when
 * 1.3 knows everything in them.
 */
export function newIn15(...exams: Vragen[]): string | null {
  return exams.map(nieuwIn).find((reden) => reden !== null) ?? null;
}

function nieuwIn(exam: Vragen): string | null {
  const questions: Question[] = exam.questions ?? [];
  if (questions.some((q) => q.type || q.opties)) return 'een meerkeuzevraag';
  if (questions.some((q) => q.onderwerpen?.length)) return 'onderwerpen';
  const mode = exam.structureMode ?? 'roman';
  if (questions.some((q) => opgaveNumber(q, mode) > MAX_UP_TO_1_3))
    return `meer dan ${MAX_UP_TO_1_3} opgaven`;
  return null;
}

export interface NieuwIn16 {
  /** "Deze toets heeft …" */
  reden: string;
  /** What 1.5 shows of it, read-only (M6 decision 70). */
  gevolg: string;
}

const N_TERM = 'Van deze toets zien zij een ander cijfer: een oudere versie rekent met de N-term.';
const NIVEAUS = 'Van deze toets zien zij de analyse per niveau niet.';

/**
 * What 1.5 does not know in `exams`, the one that changes most first; null when it knows everything.
 * Without the cijfer that a card in Opdrachten genereren goes by (M6.5): no window writes it yet.
 */
export function newIn16(
  ...exams: Pick<Exam, 'norm' | 'taxonomie' | 'questions'>[]
): NieuwIn16 | null {
  if (exams.some((e) => e.norm?.apart)) return { reden: 'twee cijfers', gevolg: N_TERM };
  if (exams.some((e) => e.norm != null))
    return { reden: 'een andere cijferbepaling dan de N-term', gevolg: N_TERM };
  const taxonomie = exams.find((e) => e.taxonomie != null)?.taxonomie;
  if (taxonomie === 'geen') return { reden: 'geen taxonomie', gevolg: NIVEAUS };
  if (taxonomie != null || exams.some((e) => e.questions?.some((q) => q.niveau != null)))
    return { reden: 'een andere taxonomie dan RTTI', gevolg: NIVEAUS };
  return null;
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// What Maatwerk 1.3 does not know in an exam (M5 decision 107): the first save of it makes 1.3
// read-only for the school, so the window asks first (`magOpslaan`). The rule itself is the core's
// (`eindtermen::bestand::exam_needs_1_5`), which raises `minAppVersion`; this one only says when to
// ask.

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

// SPDX-License-Identifier: AGPL-3.0-or-later

// What a save of Toets bewerken or Nieuwe poging writes: the exam with only what the user changed.

import type { NumberedQuestion } from './question-structure';
import type { Exam } from './types';

/** The form of the window: at the opening, and at the save. */
export interface ExamForm {
  title?: string;
  n_term: number;
  /** 1.6: undefined for the N-term with one mark. */
  norm: Exam['norm'];
  /** 1.6: undefined for RTTI. */
  taxonomie: Exam['taxonomie'];
  /** Soort and Weging go together: Diagnostisch has weging 0. */
  soort: Pick<Exam, 'diagnostic' | 'type' | 'weging'>;
  weging_se: number;
  periode: string | null;
  /** The ticked observaties. */
  obs: string[];
  /** Undefined without the field. */
  vakken?: string[];
  groepen?: string[];
  questions: NumberedQuestion[];
}

export interface EditedExamOptions {
  /** A new attempt: every field is written. */
  nieuw: boolean;
  /** A family: the fields that all attempts share are locked. */
  family: boolean;
  /** The observaties that can be ticked; null when they are the original's. */
  offered: readonly string[] | null;
  /** The vakken, groepen and number, for when one of the first two changed. */
  scope: () => Partial<Exam>;
}

/**
 * An existing exam keeps the rest as it is in the file, also a field that is missing or written in
 * another way (M5.7). For the locked fields of a family that is a must: the core refuses an attempt
 * that differs (review 41 M1).
 */
export function editedExam(
  exam: Exam,
  opened: ExamForm,
  now: ExamForm,
  o: EditedExamOptions,
): Exam {
  const differs = (...keys: (keyof ExamForm)[]) =>
    o.nieuw || keys.some((k) => JSON.stringify(now[k]) !== JSON.stringify(opened[k]));
  const before = exam.obs_ids ?? [];
  const obs_ids = o.offered
    ? [
        // Not on offer here (another jaarlaag since): not the teacher's choice to drop (T33).
        ...before.filter((id) => !o.offered!.includes(id) || now.obs.includes(id)),
        ...now.obs.filter((id) => !before.includes(id)),
      ]
    : [...before];
  return {
    ...exam,
    ...(differs('title') ? { title: now.title } : {}),
    ...(differs('n_term') ? { n_term: now.n_term } : {}),
    ...(differs('norm') ? { norm: now.norm } : {}),
    ...(differs('taxonomie') ? { taxonomie: now.taxonomie } : {}),
    ...(differs('questions') ? { questions: now.questions } : {}),
    ...(differs('obs') ? { obs_ids } : {}),
    ...(o.family
      ? {}
      : {
          ...(differs('soort') ? now.soort : {}),
          // A missing Weging SE follows Weging, so another Weging would change it unseen: from then
          // on the file has what the window shows (review M5.7 M1).
          ...(differs('weging_se', 'soort') ? { weging_se: now.weging_se } : {}),
          ...(differs('periode') ? { periode: now.periode } : {}),
          ...(differs('vakken', 'groepen') ? o.scope() : {}),
        }),
  };
}

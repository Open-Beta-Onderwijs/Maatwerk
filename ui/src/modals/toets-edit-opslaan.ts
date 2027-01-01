// SPDX-License-Identifier: AGPL-3.0-or-later

// What the toets window writes at Opslaan: the exam, with attempts the whole family, and after it
// what follows from the observaties.

import { confirmDialog } from '../components/dialog';
import { newIn15 } from '../domain/exam-version';
import { resitObsIds } from '../domain/exam-info';
import { countText } from '../domain/format';
import { metNiveau, taxonomieVan } from '../domain/taxonomie';
import type { Exam } from '../domain/types';
import { Store } from '../store';
import { vraagVoor15 } from './eindtermen/pagina';
import { removeObsIndications } from './obs-removal';
import { askMissingVakken } from './obs-vakken';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface OpslaanOpties {
  year: string;
  /** The exam as the window opened it. */
  exam: Exam;
  /** The exam with its vak filled in. */
  withVak: Exam;
  isEdit: boolean;
  /** An existing original with attempts. */
  hasAttempts: boolean;
  /** An attempt: the observaties are its original's. */
  obsLocked: boolean;
  /** The observaties that were taken off. */
  removedObs: () => string[];
}

/** An attempt with the taxonomie of its original; with another one its levels go (M6 decision 69). */
function metTaxonomie(poging: Exam, original: Exam): Exam {
  const nu = taxonomieVan(original);
  if (!nu || same(poging.taxonomie, original.taxonomie)) return poging;
  return {
    ...poging,
    taxonomie: original.taxonomie,
    questions: poging.questions.map((q) => metNiveau(q, nu, '')),
  };
}

/** Back to one mark: the overwritten marks stay in the file and do not count (M6 decision 79). */
async function magEenCijfer(examId: string, year: string): Promise<boolean> {
  const n = await Store.apartOverschreven(examId, year);
  if (!n) return true;
  return confirmDialog(
    `Bij ${countText(n, 'leerling is een cijfer', 'leerlingen is een cijfer')} per niveau overschreven. Met één cijfer telt daar weer het berekende cijfer. De overschreven cijfers blijven bewaard en tellen weer mee als je de cijfers later weer apart zet. Wil je doorgaan?`,
    { okLabel: 'Doorgaan' },
  );
}

/** Saves `original`, the exam with what the user changed. False: the user stopped at a question. */
export async function slaToetsOp(original: Exam, o: OpslaanOpties): Promise<boolean> {
  const { exam, year } = o;
  const obs_ids = original.obs_ids ?? [];
  if (o.isEdit && exam.norm?.apart && !original.norm?.apart && !(await magEenCijfer(exam.id, year)))
    return false;
  // Decision 188: linked observaties get the test's missing vakken, after asking;
  // written once the exam is saved (review 1.0 m10).
  const widenObs = o.obsLocked
    ? null
    : await askMissingVakken({ ...o.withVak, ...original }, obs_ids);
  if (!o.obsLocked && !widenObs) return false;
  const resits: Exam[] = (o.hasAttempts ? Store.getResitsSync(exam.id, year) : []).map((r: Exam) =>
    metTaxonomie(r, original),
  );
  // Without a change the file stays as it is; an attempt that a failed save left behind
  // still gets the observaties of its original.
  const write =
    !o.isEdit ||
    !same(original, exam) ||
    resits.some((r) => !same(resitObsIds(r.obs_ids ?? [], obs_ids), r.obs_ids ?? []));
  // The first save that 1.3 cannot read makes it read-only for the school (M5 decision 107).
  const nieuw = write ? newIn15(original, ...resits) : null;
  if (nieuw && !(await vraagVoor15(`Deze toets heeft ${nieuw}.`))) return false;
  if (write && resits.length) {
    // With attempts the family is saved at once (decision 5): the core checks every
    // attempt keeps the original's observaties, then saves the attempts and the original
    // last (resitObsIds can be repeated after a failure halfway).
    await Store.saveExamFamily(
      [
        ...resits.map((r) => ({
          ...r,
          obs_ids: resitObsIds(r.obs_ids ?? [], obs_ids),
          obs_from_parent: true,
        })),
        original,
      ],
      year,
    );
  } else if (write) {
    await Store.upsertExam(original, year);
  }
  await widenObs?.();
  // Last: it cannot be undone, and a refused save above must not have cost any indication
  // (review 20 M2). Only what the exam had (m1).
  // The exam is saved: from here on a failure is reported and the dialog closes.
  await removeObsIndications(
    o.removedObs(),
    [exam, ...resits].map((e) => e.id),
    year,
  );
  return true;
}

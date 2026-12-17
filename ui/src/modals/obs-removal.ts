// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken, after the exam is saved: the indications of the observaties the teacher took
// out leave the scores. The exam is on disk with a new revision by then, so a failure here never
// throws (ultrareview 1.0 U4): the dialog would stay open and a second Opslaan be refused as a
// conflict. What failed is offered again, as the projectgroepen do (po-groepen.ts).

import { userMessage } from '../bridge/errors';
import { confirmDialog } from '../components/dialog';
import { persistentError } from '../shell/toast';
import { Store } from '../store';

/** Removes the indications of `obsIds` from the scores of every exam of `examIds`. */
export async function removeObsIndications(
  obsIds: readonly string[],
  examIds: readonly string[],
  year: string,
): Promise<void> {
  let todo = obsIds.flatMap((obsId) => examIds.map((examId) => ({ obsId, examId })));
  while (todo.length) {
    const failed: typeof todo = [];
    let error: unknown = null;
    for (const item of todo) {
      try {
        await Store.removeObsFromExamScores(item.obsId, item.examId, year);
      } catch (e) {
        failed.push(item);
        error = e;
      }
    }
    if (!failed.length) return;
    const known = Store.getObservatiesSync();
    const names = [...new Set(failed.map((f) => f.obsId))]
      .map((id) => known.find((o) => o.id === id)?.naam ?? id)
      .join(', ');
    const text = `De toets is opgeslagen, maar niet alle indicaties van ${names} zijn uit de scores verwijderd. ${userMessage(error)}`;
    const again = await confirmDialog(text, {
      title: 'Niet alles verwijderd',
      okLabel: 'Opnieuw proberen',
      cancelLabel: 'Laten staan',
    });
    if (!again) {
      persistentError(text);
      return;
    }
    todo = failed;
  }
}

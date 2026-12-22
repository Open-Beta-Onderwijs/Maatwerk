// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188: saving a test whose linked observaties miss one of its vakken first asks, then adds
// those vakken to the observaties (user's text). Annuleren saves
// nothing: no link that does not fit every vak of the test. The observaties are written
// after the exam save (review 1.0 m10): a refused exam save leaves them as they were.

import { confirmDialog, esc } from '../components/dialog';
import type { Exam, Observatie } from '../domain/types';
import { missingVakken, vakNaam } from '../domain/vakken';
import { userMessage } from '../bridge/errors';
import { persistentError } from '../shell/toast';
import { Store } from '../store';

const OBS_VAKKEN_TEXT =
  'Deze observaties zijn niet gekoppeld aan alle vakken van deze toets. Met het opslaan van deze toets worden de observaties automatisch ook gekoppeld aan de vakken van deze toets waaraan ze nog niet waren gekoppeld.';

const subjectsOf = (o: Observatie): string[] => [...(o.subjects ?? [])];

/**
 * Asks when an observatie of `obsIds` misses a vak of `exam`. Null: the user cancelled
 * (save nothing). Else the step that adds the missing vakken, to run once the exam is
 * saved; it reports a failure itself, since the exam is saved by then.
 */
export async function askMissingVakken(
  exam: Exam,
  obsIds: readonly string[],
): Promise<(() => Promise<void>) | null> {
  const all = Store.getObservatiesSync() as Observatie[];
  const need = obsIds
    .map((id) => all.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o)
    .map((o) => ({ o, missing: missingVakken(subjectsOf(o), exam) }))
    .filter(({ missing }) => missing.length > 0);
  if (!need.length) return async () => {};
  const detailsHtml = `<ul class="obs-vakken-list">${need
    .map(
      ({ o, missing }) =>
        `<li>${esc(o.naam ?? o.id)}: + ${esc(missing.map((v) => vakNaam(v)).join(', '))}</li>`,
    )
    .join('')}</ul>`;
  const ok = await confirmDialog(OBS_VAKKEN_TEXT, {
    title: 'Observaties koppelen',
    okLabel: 'Opslaan',
    detailsHtml,
  });
  if (!ok) return null;
  return async () => {
    try {
      for (const { o, missing } of need)
        await Store.upsertObservation({ ...o, subjects: [...subjectsOf(o), ...missing] });
    } catch (e) {
      persistentError(
        `De toets is opgeslagen, maar niet elke observatie is aan alle vakken gekoppeld: ${userMessage(e)} Open de toets en sla opnieuw op.`,
      );
    }
  };
}

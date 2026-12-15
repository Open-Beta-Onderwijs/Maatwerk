// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188: saving a wiskunde test whose linked observaties miss one of its subcategories
// first asks, then adds those subcategories to the observaties (user's text). Annuleren saves
// nothing: no link that does not fit every subcategory of the test. The observaties are written
// after the exam save (review 1.0 m10): a refused exam save leaves them as they were.

import { confirmDialog, esc } from '../components/dialog';
import type { Exam, Observatie } from '../domain/types';
import { missingVariants, variantLabel } from '../domain/wis-subs';
import { userMessage } from '../bridge/errors';
import { persistentError } from '../shell/toast';
import { Store } from '../store';

export const OBS_VARIANTS_TEXT =
  'Deze observaties zijn niet gekoppeld aan alle subcategorieën van deze toets. Met het opslaan van deze toets worden de observaties automatisch ook gekoppeld aan de subcategorieën van deze toets waaraan ze nog niet waren gekoppeld.';

const subjectsOf = (o: Observatie): string[] => [...(o.subjects ?? [])];

/**
 * Asks when an observatie of `obsIds` misses a subcategory of `exam`. Null: the user cancelled
 * (save nothing). Else the step that adds the missing subcategories, to run once the exam is
 * saved; it reports a failure itself, since the exam is saved by then.
 */
export async function askMissingVariants(
  exam: Exam,
  obsIds: readonly string[],
): Promise<(() => Promise<void>) | null> {
  const all = Store.getObservatiesSync() as Observatie[];
  const need = obsIds
    .map((id) => all.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o)
    .map((o) => ({ o, missing: missingVariants(subjectsOf(o), exam) }))
    .filter(({ missing }) => missing.length > 0);
  if (!need.length) return async () => {};
  const detailsHtml = `<ul class="obs-variants-list">${need
    .map(
      ({ o, missing }) =>
        `<li>${esc(o.naam ?? o.id)}: + ${esc(missing.map(variantLabel).join(', '))}</li>`,
    )
    .join('')}</ul>`;
  const ok = await confirmDialog(OBS_VARIANTS_TEXT, {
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
        `De toets is opgeslagen, maar niet elke observatie is aan alle subcategorieën gekoppeld: ${userMessage(e)} Open de toets en sla opnieuw op.`,
      );
    }
  };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188: saving a wiskunde test whose linked observaties miss one of its subcategories
// first asks, then adds those subcategories to the observaties (user's text). Annuleren saves
// nothing: no link that does not fit every subcategory of the test.

import { confirmDialog, esc } from '../components/dialog';
import type { Exam, Observatie } from '../domain/types';
import { missingVariants, variantLabel } from '../domain/wis-subs';
import { Store } from '../store';

export const OBS_VARIANTS_TEXT =
  'Deze observaties zijn niet gekoppeld aan alle subcategorieën van deze toets. Met het opslaan van deze toets worden de observaties automatisch ook gekoppeld aan de subcategorieën van deze toets waaraan ze nog niet waren gekoppeld.';

const subjectsOf = (o: Observatie): string[] =>
  o.subjects?.length ? [...o.subjects] : o.subject ? [o.subject] : [];

/**
 * Asks when an observatie of `obsIds` misses a subcategory of `exam`, then saves the observaties
 * with the missing ones added. False: the user cancelled (save nothing).
 */
export async function addMissingVariants(exam: Exam, obsIds: readonly string[]): Promise<boolean> {
  const all = Store.getObservatiesSync() as Observatie[];
  const need = obsIds
    .map((id) => all.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o)
    .map((o) => ({ o, missing: missingVariants(subjectsOf(o), exam) }))
    .filter(({ missing }) => missing.length > 0);
  if (!need.length) return true;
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
  if (!ok) return false;
  for (const { o, missing } of need)
    await Store.upsertObservation({ ...o, subjects: [...subjectsOf(o), ...missing] });
  return true;
}

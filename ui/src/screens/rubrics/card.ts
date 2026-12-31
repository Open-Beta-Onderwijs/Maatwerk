// SPDX-License-Identifier: AGPL-3.0-or-later

// The Rubric card (step 51, decision 129): the layout of the observatie and opdracht cards
// (screens/cards/, spec 4.16, 4.17): name and ⋮, the categories as chips, "<schoolsoort> · <vak>
// · <punten>", and a bottom row with the jaarlagen and where the rubric is used. Every action is
// in the ⋮ menu (user, 2026-12-07); a click opens the preview (51b). Pure: the screen (rubrics.ts)
// gathers the use and wires clicks.

import { countText } from '../../domain/format';
import { cardMenuButton } from '../../components/card-menu';
import { esc } from '../../components/dialog';
import { checkRubric, totalsText, type Rubric } from '../../domain/rubric';
import { jaarlagenBoxes, metaLine } from '../cards/item-card';

const LOCK_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

const LOCK_TOOLTIP =
  'Een PO gebruikt deze rubric: categorieën, maxima en soort liggen vast. Namen, niveaus en observaties blijven aanpasbaar.';

/**
 * Why a rubric cannot be deleted (the ⋮ item's tooltip), or null. `uses` null: the use could not
 * be read, so the delete is blocked too (fail closed, as Observaties; review 1.0 n43).
 */
export function rubricDeleteBlock(uses: number | null): string | null {
  if (uses === null)
    return 'Kan niet nagaan of een PO deze rubric gebruikt. Probeer het later opnieuw of zie Gegevenscontrole.';
  return uses ? 'Een PO gebruikt deze rubric en kan dus niet worden verwijderd.' : null;
}

/** A category as a chip: "Theorie 8", "Extra 4 · bonus" (also the PO dialog's preview). */
export function rubricChip(c: Rubric['categories'][number]): string {
  const suffix = c.soort === 'bonus' ? ' · bonus' : c.soort === 'diagnostisch' ? ' · diag' : '';
  return `<span class="rubric-chip rubric-chip--${c.soort}">${esc(c.naam)} ${esc(c.max ?? '')}${suffix}</span>`;
}

/** "Havo, Vwo · Natuurkunde · 24 punten + 4 bonus". */
export function rubricMetaLine(r: Rubric): string {
  return [metaLine(r.schoolsoort, r.subject ? [r.subject] : []), totalsText(checkRubric(r).totals)]
    .filter(Boolean)
    .join(' · ');
}

function useHtml(uses: number): string {
  if (!uses) return '<span class="icard-use">nog niet gebruikt</span>';
  return `<span class="icard-use rubric-lock" title="${esc(LOCK_TOOLTIP)}">${LOCK_ICON}${esc(countText(uses, 'PO', "PO's"))}</span>`;
}

export function rubricCardHtml(r: Rubric, uses: number): string {
  return `
    <article class="icard icard--rubric rubric-card" data-rubric-id="${esc(r.id)}" title="Klik voor een voorbeeld">
      <div class="icard-head">
        <button type="button" class="icard-title icard-title--wrap" data-action="preview" data-id="${esc(r.id)}" aria-controls="rubric-preview" aria-expanded="false">${esc(r.naam || 'Naamloze rubric')}</button>
        ${cardMenuButton({ action: 'rubric-menu', id: r.id })}
      </div>
      <div class="icard-chips" role="group" aria-label="Categorieën">${r.categories.map(rubricChip).join('')}</div>
      <div class="icard-meta">${esc(rubricMetaLine(r))}</div>
      <div class="icard-foot">
        ${jaarlagenBoxes(r.jaarlagen)}
        <span class="icard-use-group">${useHtml(uses)}</span>
      </div>
    </article>`;
}

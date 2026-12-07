// SPDX-License-Identifier: AGPL-3.0-or-later

// The Rubrics tab (step 21, design spec 4.13; cards since step 51, decision 129): the vak's
// rubrics as cards (rubrics/card.ts), every action in the ⋮ menu. Teachers and sectievoorzitters
// (decision 25); a Gast reads and copies them to another sectie (step 50c). Rubrics are shared per
// vak, like observaties.

import { closeCardMenu, isCardMenuOpen, showCardMenu } from '../components/card-menu';
import { confirmDialog } from '../components/dialog';
import { duplicateRubric, type Rubric, type RubricUse } from '../domain/rubric';
import { openRubricKopieerNaar } from '../modals/kopieer-naar';
import { openRubricEditor } from '../modals/rubric-editor';
import { openRubricPrintModal } from '../modals/rubric-print';
import { getSchoolsoortFilter, matchesJaarlaagFilter } from '../shell/filter-bar';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { countText, setFilterCount } from './cards/item-card';
import { rubricCardHtml, rubricDeleteBlock } from './rubrics/card';

/** The rubric's use, kept between renders; refreshed on every render. */
let usage: Partial<Record<string, RubricUse[]>> = {};
/** The rubrics of the last render, for the click handler. */
let all: Rubric[] = [];

export function usesOf(id: string): RubricUse[] {
  return usage[id] ?? [];
}

function visible(rubrics: Rubric[]): Rubric[] {
  const ss = getSchoolsoortFilter();
  return rubrics
    .filter((r) => !r.schoolsoort.length || r.schoolsoort.some((s) => ss.has(s)))
    .filter((r) => matchesJaarlaagFilter(r.jaarlagen))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl', { sensitivity: 'base' }));
}

function edit(r: Rubric): void {
  openRubricEditor(r, { usage: usesOf(r.id), onSaved: renderRubrics });
}

function toggleMenu(btn: HTMLElement): void {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  const r = all.find((x) => x.id === btn.dataset.id);
  if (!r) return;
  if (Store.isGast()) {
    // Step 50c: the gast copies a rubric to another sectie (that teacher's PIN).
    void showCardMenu(btn, [
      { icon: ICONS.copy, label: 'Kopieer naar…', run: () => void openRubricKopieerNaar(r) },
      { icon: ICONS.print, label: 'Afdrukken', run: () => openRubricPrintModal(r) },
    ]);
    return;
  }
  const block = rubricDeleteBlock(usesOf(r.id).length);
  void showCardMenu(btn, [
    { icon: ICONS.pen, label: 'Bewerken', run: () => edit(r) },
    {
      icon: ICONS.copy,
      label: 'Dupliceren',
      run: () =>
        openRubricEditor(duplicateRubric(r), { usage: [], isNew: true, onSaved: renderRubrics }),
    },
    { icon: ICONS.print, label: 'Afdrukken', run: () => openRubricPrintModal(r) },
    'sep',
    {
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      disabled: block,
      run: () => void deleteRubric(r),
    },
  ]);
}

/** One listener for the whole list (it is redrawn often). */
function wireList(container: HTMLElement): void {
  if (container.dataset.wired) return;
  container.dataset.wired = '1';
  container.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    const action = target.closest<HTMLElement>('[data-action]');
    if (action && container.contains(action)) {
      if (action.dataset.action === 'rubric-menu') toggleMenu(action);
      else if (action.dataset.action === 'open-rubric' && !Store.isGast()) {
        const r = all.find((x) => x.id === action.dataset.id);
        if (r) edit(r);
      }
      return;
    }
    // A click anywhere else on a card opens it, not on a text selection.
    const card = target.closest<HTMLElement>('[data-rubric-id]');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    if (Store.isGast()) return; // a gast reads the card only
    const r = all.find((x) => x.id === card.dataset.rubricId);
    if (r) edit(r);
  });
}

export async function renderRubrics(): Promise<void> {
  const container = document.getElementById('rubric-list');
  const add = document.getElementById('btn-add-rubric');
  if (!container || !add) return;
  add.onclick = () => openRubricEditor(null, { usage: [], onSaved: renderRubrics });
  wireList(container);
  try {
    usage = await Store.rubricUsage();
  } catch (e) {
    console.warn('[rubrics] usage', e);
  }
  all = Store.getRubricsSync() as Rubric[];
  const list = visible(all);
  setFilterCount('filter-row-rubrics', countText(list.length, 'rubric', 'rubrics'));
  if (!list.length) {
    container.innerHTML = all.length
      ? '<p class="hint">Geen rubrics voor deze schoolsoort en jaarlagen.</p>'
      : '<p class="hint">Nog geen rubrics. Klik "+ Rubric toevoegen" om te beginnen.</p>';
    return;
  }
  container.innerHTML = `<div class="igrid">${list.map((r) => rubricCardHtml(r, usesOf(r.id).length)).join('')}</div>`;
}

async function deleteRubric(r: Rubric): Promise<void> {
  const ok = await confirmDialog(`Rubric "${r.naam}" verwijderen?`, {
    okLabel: 'Verwijderen',
    danger: true,
  });
  if (!ok) return;
  try {
    await Store.deleteRubric(r.id);
    toast('Rubric verwijderd.', 'info');
  } catch (e) {
    if ((e as { code?: string }).code !== 'refused') throw e;
    toast((e as Error).message, 'error');
  }
  await renderRubrics();
}

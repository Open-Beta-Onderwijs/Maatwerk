// SPDX-License-Identifier: AGPL-3.0-or-later

// The Rubrics tab (step 21, design spec 4.13; cards since step 51, decision 129): the vak's
// rubrics as cards (rubrics/card.ts), every action in the ⋮ menu; a click on a card opens its
// preview on the right half (rubrics/preview.ts) with Berichten. Teachers and sectievoorzitters
// (decision 25); a Gast reads and copies them to another sectie (step 50c). Rubrics are shared per
// vak, like observaties.

import { compareNames } from '../domain/ids';
import { fillMarkers } from '../components/berichten/card-markers';
import { openThread, requestThreadOpen } from '../components/berichten/signals';
import { onThreadsChanged } from '../components/berichten/threads';
import { closeCardMenu, isCardMenuOpen, showCardMenu, writeAction } from '../components/card-menu';
import { rubricThreadId } from '../domain/berichten';
import { confirmDialog } from '../components/dialog';
import { duplicateRubric, type Rubric, type RubricUse } from '../domain/rubric';
import { openRubricKopieerNaar } from '../modals/kopieer-naar';
import { openRubricEditor } from '../modals/rubric-editor';
import { openRubricPrintModal } from '../modals/rubric-print';
import { getSchoolsoortFilter, matchesJaarlaagFilter } from '../shell/filter-bar';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { emptyBySearchHtml, matchesQuery, searchQuery } from './cards/search';
import { countOfText, emptyByFiltersHtml, setFilterCount } from './cards/item-card';
import { rubricCardHtml, rubricDeleteBlock } from './rubrics/card';
import {
  closeRubricPreview,
  restoreRubricPreview,
  rubricPreviewOpen,
  toggleRubricPreview,
  type RubricPreviewHost,
} from './rubrics/preview';

/** The rubric's use, kept between renders; refreshed on every render. */
let usage: Partial<Record<string, RubricUse[]>> = {};
/** False when the last read of the use failed: Verwijderen then fails closed (review 1.0 n43). */
let usageKnown = false;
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
    .sort((a, b) => compareNames(a.naam, b.naam));
}

function edit(r: Rubric): void {
  openRubricEditor(r, { usage: usesOf(r.id), onSaved: renderRubrics });
}

function duplicate(r: Rubric): void {
  openRubricEditor(duplicateRubric(r), { usage: [], isNew: true, onSaved: renderRubrics });
}

const host: RubricPreviewHost = {
  rubric: (id) => all.find((x) => x.id === id),
  copy: (r) => (Store.isGast() ? void openRubricKopieerNaar(r) : duplicate(r)),
  print: openRubricPrintModal,
  edit,
};

/**
 * The message menu (step 51): the preview of `id` with its Berichten drawer open. False when the
 * list does not show the rubric (the filters hide it); the caller then opens a dialog.
 */
export function showRubricThread(id: string, thread: string): boolean {
  const card = document.querySelector<HTMLElement>(
    `#rubric-list [data-rubric-id="${CSS.escape(id)}"]`,
  );
  if (!card) return false;
  card.scrollIntoView({ block: 'nearest' });
  if (rubricPreviewOpen() === id) {
    const btn = document.querySelector<HTMLElement>('#rubric-preview [data-preview="berichten"]');
    if (btn?.getAttribute('aria-expanded') !== 'true') btn?.click();
    return true;
  }
  requestThreadOpen(thread);
  toggleRubricPreview(id, host);
  return true;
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
  const block = rubricDeleteBlock(usageKnown ? usesOf(r.id).length : null);
  void showCardMenu(btn, [
    writeAction({ icon: ICONS.pen, label: 'Bewerken', run: () => edit(r) }),
    writeAction({ icon: ICONS.copy, label: 'Dupliceren', run: () => duplicate(r) }),
    { icon: ICONS.print, label: 'Afdrukken', run: () => openRubricPrintModal(r) },
    'sep',
    writeAction({
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      disabled: block,
      run: () => void deleteRubric(r),
    }),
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
      else if (action.dataset.action === 'preview')
        toggleRubricPreview(action.dataset.id ?? '', host, (ev as MouseEvent).detail === 0);
      return;
    }
    // A click anywhere else on a card opens its preview, not on a text selection.
    const card = target.closest<HTMLElement>('[data-rubric-id]');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    toggleRubricPreview(card.dataset.rubricId ?? '', host);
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
    usageKnown = true;
  } catch (e) {
    usageKnown = false;
    console.warn('[rubrics] usage', e);
  }
  all = Store.getRubricsSync();
  // The search (step 53): the rubric's name or one of its categorieën.
  const query = searchQuery('rubric-search', renderRubrics);
  const unsearched = visible(all);
  const list = unsearched.filter((r) =>
    matchesQuery(query, r.naam, ...r.categories.map((c) => c.naam)),
  );
  setFilterCount('filter-row-rubrics', countOfText(list.length, all.length, 'rubric', 'rubrics'));
  if (!list.length) {
    cardsHost(container).innerHTML =
      query && unsearched.length
        ? emptyBySearchHtml('rubrics')
        : all.length
          ? emptyByFiltersHtml('rubrics')
          : '<p class="hint">Nog geen rubrics. Klik "+ Rubric toevoegen" om te beginnen.</p>';
    restoreRubricPreview(host);
    return;
  }
  cardsHost(container).innerHTML =
    `<div class="igrid">${list.map((r) => rubricCardHtml(r, usesOf(r.id).length)).join('')}</div>`;
  restoreRubricPreview(host);
  fillRubricMarkers();
}

/** The thread markers next to ⋮ (decision 120, as the opdracht cards). */
function fillRubricMarkers(): void {
  const container = document.getElementById('rubric-list');
  if (!container) return;
  void fillMarkers({
    container,
    menuSelector: '[data-action="rubric-menu"]',
    threadOf: (btn) => (btn.dataset.id ? rubricThreadId(btn.dataset.id) : null),
    onOpen: openThread,
  });
}
onThreadsChanged(fillRubricMarkers);

/** The cards' own wrapper: the preview panel is its sibling, so a re-render keeps the panel. */
function cardsHost(container: HTMLElement): HTMLElement {
  let el = container.querySelector<HTMLElement>(':scope > .opd-cards');
  if (!el) {
    container.innerHTML = '<div class="opd-cards"></div>';
    el = container.firstElementChild as HTMLElement;
  }
  return el;
}

async function deleteRubric(r: Rubric): Promise<void> {
  const ok = await confirmDialog(`Rubric "${r.naam}" verwijderen?`, {
    okLabel: 'Verwijderen',
    danger: true,
  });
  if (!ok) return;
  try {
    await Store.deleteRubric(r.id);
    if (rubricPreviewOpen() === r.id) closeRubricPreview(); // only once it is gone (review 51 n4)
    toast('Rubric verwijderd.', 'info');
  } catch (e) {
    if ((e as { code?: string }).code !== 'refused') throw e;
    toast((e as Error).message, 'error');
  }
  await renderRubrics();
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdrachten tab as cards (design spec 4.17, board 58, F-28, PLAN-2 decision 47): three per
// row, sorted by lowest jaarlaag, then name. ⋮ has Openen in de editor, Bewerken, Kopiëren,
// Afdrukken (the 0.23.1 print) and Verwijderen. A click on a card opens its preview on the right
// half (opdrachten/preview.ts, step 34b).

import { fillMarkers } from '../components/berichten/card-markers';
import { onRead, openThread, requestThreadOpen } from '../components/berichten/signals';
import { opdrachtThreadId } from '../domain/berichten';
import * as Sync from '../sync';
import { confirmDialog } from '../components/dialog';
import {
  getAdminSubjectFilter,
  getObservatieFilter,
  getSchoolsoortFilter,
  matchesJaarlaagFilter,
  setObservatieFilterOptions,
} from '../shell/filter-bar';
import { openEditor } from '../modals/editor';
import { toast } from '../shell/toast';
import { closeCardMenu, isCardMenuOpen, showCardMenu } from '../components/card-menu';
import type { Observatie, Opdracht } from '../domain/types';
import { openKopieerNaar } from '../modals/kopieer-naar';
import { openOpdrachtModal } from '../modals/opdracht-edit';
import { openOpdrachtPrintModal } from '../modals/opdracht-print';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { countText, setFilterCount } from './cards/item-card';
import { compareOpdrachten, opdCardHtml, type OpdFields } from './opdrachten/card';
import { filterOpdrachten, matchesSchoolsoort } from './opdrachten/filter';
import {
  closePreview,
  forgetPreviews,
  previewOpen,
  restorePreview,
  togglePreview,
  type PreviewHost,
} from './opdrachten/preview';

/** Opdracht bewerken (modals/opdracht-edit.ts); the list re-renders after a save. */
function openOpdrachtenModal(existingId: string | null): void {
  void openOpdrachtModal(existingId, () => void renderOpdrachten());
}

function opdracht(id: string): OpdFields | undefined {
  return (Store.getOpdrachtenSync() as OpdFields[]).find((o) => o.id === id);
}

function openInEditor(id: string): void {
  const o = opdracht(id);
  if (!o) return;
  // The editor may change the pages: render them again next time.
  closePreview();
  forgetPreviews(id);
  openEditor(o);
}

/** Opdrachten being copied: a second click (menu or panel) waits for the first (review 34 m3). */
const copying = new Set<string>();

async function copyOpdracht(id: string): Promise<void> {
  if (copying.has(id)) return;
  copying.add(id);
  try {
    const copy = await Store.copyOpdracht(id);
    toast(`Opdracht gekopieerd als "${copy.naam}".`, 'success');
    void renderOpdrachten();
  } catch (e) {
    toast(`Kopiëren mislukt: ${(e as Error).message}`, 'error');
  } finally {
    copying.delete(id);
  }
}

async function deleteOpdracht(id: string): Promise<void> {
  const ok = await confirmDialog(
    'Opdracht verwijderen? Dit verwijdert ook het bijbehorende Typst-bestand.',
    { okLabel: 'Verwijderen', danger: true },
  );
  if (!ok) return;
  await Store.deleteOpdracht(id);
  toast('Opdracht verwijderd.', 'info');
  void renderOpdrachten();
}

function toggleMenu(btn: HTMLElement): void {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  const id = btn.dataset.id ?? '';
  if (Store.isGast()) {
    void showCardMenu(btn, [
      { icon: ICONS.copy, label: 'Kopieer naar…', run: () => kopieerNaar(id) },
      {
        icon: ICONS.print,
        label: 'Afdrukken',
        run: () => {
          const o = opdracht(id);
          if (o) openOpdrachtPrintModal(o);
        },
      },
    ]);
    return;
  }
  void showCardMenu(btn, [
    { icon: ICONS.editor, label: 'Openen in de editor', run: () => openInEditor(id) },
    { icon: ICONS.pen, label: 'Bewerken', run: () => openOpdrachtenModal(id) },
    { icon: ICONS.copy, label: 'Kopiëren', run: () => copyOpdracht(id) },
    {
      icon: ICONS.print,
      label: 'Afdrukken',
      run: () => {
        const o = opdracht(id);
        if (o) openOpdrachtPrintModal(o);
      },
    },
    'sep',
    { icon: ICONS.trash, label: 'Verwijderen', danger: true, run: () => deleteOpdracht(id) },
  ]);
}

/** "Kopieer naar…" (step 36): the gast copies an opdracht to another sectie. */
function kopieerNaar(id: string): void {
  const o = opdracht(id);
  if (o) openKopieerNaar(o as Opdracht);
}

const host: PreviewHost = {
  opdracht,
  copy: (id) => (Store.isGast() ? kopieerNaar(id) : void copyOpdracht(id)),
  openInEditor,
};

/**
 * The message menu (step 48b): the preview of `id` with its Berichten drawer open. False when
 * the list does not show the opdracht (the filters hide it); the caller then opens a dialog.
 */
export function showOpdrachtThread(id: string, thread: string): boolean {
  const card = document.querySelector<HTMLElement>(
    `#opdracht-list [data-opd-card="${CSS.escape(id)}"]`,
  );
  if (!card) return false;
  card.scrollIntoView({ block: 'nearest' });
  if (previewOpen() === id) {
    const btn = document.querySelector<HTMLElement>('[data-preview="berichten"]');
    if (btn?.getAttribute('aria-expanded') !== 'true') btn?.click();
    return true;
  }
  requestThreadOpen(thread);
  togglePreview(id, host);
  return true;
}

/** One listener for the whole list (it is redrawn often). */
function wireList(container: HTMLElement): void {
  if (container.dataset.wired) return;
  container.dataset.wired = '1';
  container.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    const action = target.closest<HTMLElement>('[data-action]');
    if (action && container.contains(action)) {
      if (action.dataset.action === 'opd-menu') toggleMenu(action);
      else if (action.dataset.action === 'preview')
        togglePreview(action.dataset.id ?? '', host, (ev as MouseEvent).detail === 0);
      return;
    }
    const card = target.closest<HTMLElement>('[data-opd-card]');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    togglePreview(card.dataset.opdCard ?? '', host);
  });
}

export async function renderOpdrachten(): Promise<void> {
  const container = document.getElementById('opdracht-list')!;
  document.getElementById('btn-add-opdracht')!.onclick = () => openOpdrachtenModal(null);
  wireList(container);

  const [, allObsRaw] = (await Promise.all([
    Store.getOpdrachten(),
    window.maatwerk.readAllJson('observaties'),
  ])) as [unknown, (Observatie & { schoolsoort?: string[]; jaarlagen?: unknown[] })[] | null];
  const allOpdrachten = Store.getOpdrachtenSync() as OpdFields[];
  const allObs = (allObsRaw ?? []).filter((o) => o && o.id);

  // ── Filters (opdrachten/filter.ts) ─────────────────────────────────────────
  const schoolsoortFilter: Set<string> = getSchoolsoortFilter();

  // Observatie filter options: observaties matching the current schoolsoort + jaarlagen
  const obsOptions = allObs
    .filter(
      (obs) => matchesSchoolsoort(obs, schoolsoortFilter) && matchesJaarlaagFilter(obs.jaarlagen),
    )
    .sort((a, b) => (a.naam ?? '').localeCompare(b.naam ?? '', 'nl', { sensitivity: 'base' }));
  setObservatieFilterOptions(obsOptions);
  const obsFilter: Set<string> | null = getObservatieFilter();

  const opdrachten = filterOpdrachten(allOpdrachten, {
    schoolsoort: schoolsoortFilter,
    subject: getAdminSubjectFilter(),
    jaarlaag: matchesJaarlaagFilter,
    observaties: obsFilter,
  }).sort(compareOpdrachten);
  setFilterCount('filter-row-opdrachten', countText(opdrachten.length, 'opdracht', 'opdrachten'));

  if (opdrachten.length === 0) {
    cardsHost(container).innerHTML = allOpdrachten.length
      ? '<p class="hint">Geen opdrachten gevonden voor de huidige filters.</p>'
      : '<p class="hint">Nog geen opdrachten. Klik "+ Opdracht toevoegen" om te beginnen.</p>';
    restorePreview(host);
    return;
  }
  const obsById = new Map(allObs.map((o) => [o.id, o]));
  cardsHost(container).innerHTML =
    `<div class="igrid">${opdrachten.map((o) => opdCardHtml(o, obsById)).join('')}</div>`;
  restorePreview(host);
  fillOpdrachtMarkers();
}

/** The thread markers on the cards (step 48b, design 5). */
function fillOpdrachtMarkers(): void {
  const container = document.getElementById('opdracht-list');
  if (!container) return;
  void fillMarkers({
    container,
    menuSelector: '[data-action="opd-menu"]',
    threadOf: (btn) => (btn.dataset.id ? opdrachtThreadId(btn.dataset.id) : null),
    onOpen: openThread,
  });
}
Sync.on('bericht', fillOpdrachtMarkers);
onRead(fillOpdrachtMarkers);

/**
 * The cards' own wrapper in the list. The preview panel is its sibling, so a re-render (a colleague's
 * change, a copy, a filter) keeps the panel, its scroll position and its focus (review 34 m2).
 */
function cardsHost(container: HTMLElement): HTMLElement {
  let host = container.querySelector<HTMLElement>(':scope > .opd-cards');
  if (!host) {
    container.innerHTML = '<div class="opd-cards"></div>';
    host = container.firstElementChild as HTMLElement;
  }
  return host;
}

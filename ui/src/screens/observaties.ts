// SPDX-License-Identifier: AGPL-3.0-or-later

// The Observaties tab as cards (design spec 4.16, board 57, F-28, PLAN-2 decision 46): three per
// row, alphabetical; a click on a card opens Observatie bewerken; ⋮ has Bewerken and Verwijderen
// (disabled with the reason when a test, a rubric or an opdracht links the observatie).

import { confirmDialog } from '../components/dialog';
import {
  getEigenOnly,
  getToetstypeFilter,
  getJaarlagFilter,
  getJaarlagKlasFilter,
  getSchoolsoortFilter,
} from '../shell/filter-bar';
import { toast } from '../shell/toast';
import { closeCardMenu, isCardMenuOpen, showCardMenu } from '../components/card-menu';
import type { Exam, Opdracht } from '../domain/types';
import { openObsModal as openObsModalTs } from '../modals/observatie-edit';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { emptyBySearchHtml, matchesQuery, searchQuery } from './cards/search';
import { countText, emptyByFiltersHtml, setFilterCount } from './cards/item-card';
import { obsUsedInRubric } from './observatie-toetstype';
import { openObsDelen } from '../modals/kopieer-naar';
import {
  obsCardHtml,
  obsDeleteBlock,
  obsSharedDeleteBlock,
  obsUse,
  type ObsFields,
} from './observaties/card';
import { filterObservaties, type ObsFilters } from './observaties/filter';

/** Observatie bewerken (modals/observatie-edit.ts); the list re-renders after a save. */
export function openObsModal(existingId: string | null): void {
  // The Toets/PO lock needs every year's tests and every vak's rubrics (review 21 m6).
  void (Store.loadObsUsage() as Promise<void>).then(() =>
    openObsModalTs(existingId, () => void renderObservaties()),
  );
}

type OwnGroup = NonNullable<ObsFilters['ownGroups']>[number] & { docenten?: string[] };

function ownGroups(): OwnGroup[] | null {
  const user = Store.getActiveUser();
  if (!getEigenOnly() || !user || Store.isAdminActive()) return null;
  const year = Store.getConfigSync().activeYear;
  return (Store.getGroupsSync(year) as OwnGroup[]).filter((g) =>
    (g.docenten ?? []).includes(user.id),
  );
}

function deleteReason(id: string): string | null {
  // Fail closed when a year could not be read (review 37 m2).
  if (Store.obsUsageIncomplete())
    return 'Niet elk schooljaar kon gelezen worden, dus het is niet zeker dat deze observatie nergens gebruikt wordt. Herstel het bestand via Gegevenscontrole (beheerder) en probeer het opnieuw.';
  // The list's render loaded the opdrachten.
  const obs = (Store.getObservatiesSync() as ObsFields[]).find((o) => o.id === id);
  const shared = obsSharedDeleteBlock(
    obs?.subjects,
    Store.getActiveSubject() as string | null,
    Store.isAdminActive() as boolean,
  );
  if (shared) return shared;
  const opdrachten = obsUse([], Store.getOpdrachtenSync() as Opdracht[])(id).opdrachten;
  return obsDeleteBlock(Store.obsIsUsedInAnyExam(id), obsUsedInRubric(id), opdrachten);
}

async function deleteObs(id: string): Promise<void> {
  if (!(await confirmDialog('Observatie verwijderen?', { okLabel: 'Verwijderen', danger: true })))
    return;
  await Store.deleteObservation(id);
  toast('Observatie verwijderd.', 'info');
  void renderObservaties();
}

function toggleMenu(btn: HTMLElement): void {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  const id = btn.dataset.id ?? '';
  if (Store.isGast()) {
    // Step 50c: the gast lets another vak use the observatie (that teacher's PIN).
    const obs = (Store.getObservatiesSync() as ObsFields[]).find((o) => o.id === id);
    if (!obs) return;
    void showCardMenu(btn, [
      {
        icon: ICONS.copy,
        label: 'Ook gebruiken in mijn vak…',
        run: () =>
          void openObsDelen(obs, () => {
            void Store.reloadObservaties(Store.getActiveSubject()).then(() => renderObservaties());
          }),
      },
    ]);
    return;
  }
  void showCardMenu(btn, [
    { icon: ICONS.pen, label: 'Bewerken', run: () => openObsModal(id) },
    'sep',
    {
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      disabled: deleteReason(id),
      run: () => deleteObs(id),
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
      if (action.dataset.action === 'obs-menu') toggleMenu(action);
      else if (action.dataset.action === 'edit-obs' && !Store.isGast())
        openObsModal(action.dataset.id ?? null);
      return;
    }
    // A click anywhere else on a card opens Observatie bewerken, not on a text selection.
    const card = target.closest<HTMLElement>('[data-obs-card]');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    if (Store.isGast()) return; // a gast reads the card only (step 36)
    openObsModal(card.dataset.obsCard ?? null);
  });
}

export async function renderObservaties(): Promise<void> {
  const container = document.getElementById('obs-list')!;
  document.getElementById('btn-add-obs')!.onclick = () => openObsModal(null);
  wireList(container);

  // The use counts read this year's tests and the opdrachten.
  const year: string = Store.getConfigSync().activeYear;
  // Also every year's tests and every vak's rubrics, for the delete guard (review 21 m6).
  const [exams, opdrachten] = (await Promise.all([
    Store.getExams(year),
    Store.getOpdrachten(),
    Store.loadObsUsage(),
  ])) as [Exam[], Opdracht[], void];
  let obs = filterObservaties(Store.getObservatiesSync() as ObsFields[], {
    toetstype: getToetstypeFilter(),
    subject: Store.getActiveSubject()!,
    schoolsoort: getSchoolsoortFilter(),
    jaarlagen: getJaarlagFilter(),
    jaarlagenKlas: getJaarlagKlasFilter(),
    ownGroups: ownGroups(),
  });
  // The search (step 53): the observatie's name or its explanation.
  const query = searchQuery('obs-search', renderObservaties);
  const unsearched = obs;
  obs = obs.filter((o) => matchesQuery(query, o.naam, o.uitleg));
  setFilterCount('filter-row-observaties', countText(obs.length, 'observatie', 'observaties'));

  if (obs.length === 0) {
    container.innerHTML =
      query && unsearched.length
        ? emptyBySearchHtml('observaties')
        : (Store.getObservatiesSync() as ObsFields[]).length
          ? emptyByFiltersHtml('observaties')
          : '<p class="hint">Nog geen observaties. Klik "+ Observatie toevoegen" om te beginnen.</p>';
    return;
  }
  const useOf = obsUse(exams ?? [], opdrachten ?? []);
  const gast = Store.isGast();
  container.innerHTML = `<div class="igrid">${obs.map((o) => obsCardHtml(o, useOf(o.id), gast)).join('')}</div>`;
}

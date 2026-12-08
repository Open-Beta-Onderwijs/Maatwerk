// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdrachten tab as cards (design spec 4.17, board 58, F-28, PLAN-2 decision 47): three per
// row, sorted by lowest jaarlaag, then name. ⋮ has Openen in de editor, Bewerken, Kopiëren,
// Afdrukken (the 0.23.1 print), Versie toevoegen (step 52) and Verwijderen; the preview's top bar
// has the same order (user, 2026-12-08). A click on a card opens its preview on the right
// half (opdrachten/preview.ts, step 34b).
//
// Versions (step 52, spec docs/phase-2/design/step-52-versies.md): a group is one card with the
// others behind it and a pill that opens its tray (opdrachten/versions.ts); ⋮ "Versie toevoegen";
// the preview switches between the versions. Only versions in the vak scope count (decision 155);
// a group shows when any of its versions matches the filters and counts once (section 8).

import { fillMarkers } from '../components/berichten/card-markers';
import { openThread, requestThreadOpen } from '../components/berichten/signals';
import { onThreadsChanged } from '../components/berichten/threads';
import { opdrachtThreadId } from '../domain/berichten';
import { confirmDialog, esc } from '../components/dialog';
import {
  getAdminSubjectFilter,
  getAlleVakken,
  getObservatieFilter,
  getSchoolsoortFilter,
  matchesJaarlaagFilter,
  setObservatieFilterOptions,
} from '../shell/filter-bar';
import { openEditor } from '../modals/editor';
import { toast } from '../shell/toast';
import {
  closeCardMenu,
  isCardMenuOpen,
  showCardMenu,
  writeAction,
  type MenuAction,
} from '../components/card-menu';
import type { Observatie, Opdracht } from '../domain/types';
import {
  addLetter,
  deleteVersionText,
  groupOf,
  groupVersions,
  letterOf,
  versionName,
} from '../domain/versies';
import { ownVakCopy, sectieCopyVakken, vakkenFit } from '../domain/vakken';
import { pickOwnVakCopy } from '../modals/wiskunde-varianten';
import { versionPickHtml } from '../modals/version-pick';
import { openKopieerNaar } from '../modals/kopieer-naar';
import { openOpdrachtModal } from '../modals/opdracht-edit';
import { openOpdrachtPrintModal } from '../modals/opdracht-print';
import { Store } from '../store';
import { ICONS } from '../utils/icons';
import { countText, setFilterCount } from './cards/item-card';
import {
  compareOpdrachten,
  fitOf,
  opdCardHtml,
  versionTrayHtml,
  type OpdFields,
  type StackInfo,
} from './opdrachten/card';
import { filterOpdrachten, matchesSchoolsoort, matchesVak } from './opdrachten/filter';
import { closeVersions, initVersions, toggleVersions } from './opdrachten/versions';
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

/**
 * Decision 136: a teacher changes only opdrachten of the vak they logged in with (the core
 * refuses the rest too); the admin every one. The gast has its own menu.
 */
function owns(id: string): boolean {
  if (Store.isAdminActive()) return true;
  const vak = Store.getActiveSubject();
  return !!vak && !Store.isGast() && vakkenFit(opdracht(id)?.vakken, vak);
}

/** An observatie's vakken: `subjects`, or the older single `subject`. */
function obsVakken(o: Observatie): string[] {
  return o.subjects ?? (typeof o.subject === 'string' ? [o.subject] : []);
}

/** The observaties read by the last render (for "Kopiëren naar mijn vak"). */
let lastObservaties: Observatie[] = [];

/** Opdrachten being copied: a second click (menu or panel) waits for the first (review 34 m3). */
const copying = new Set<string>();

/**
 * Kopiëren; for another vak's opdracht "Kopiëren naar mijn vak" (decision 136): the copy gets
 * the own vak (wiskunde: the variants the teacher picks, step 50.0b) and keeps only the links
 * to the own vak's observaties.
 */
async function copyOpdracht(id: string): Promise<void> {
  if (copying.has(id)) return;
  copying.add(id);
  try {
    const vak = Store.getActiveSubject();
    const original = opdracht(id);
    let dropped = 0;
    let copies: Opdracht[];
    if (!owns(id) && vak && original) {
      const ownObs = new Set(
        lastObservaties.filter((o) => vakkenFit(obsVakken(o), vak)).map((o) => o.id),
      );
      const g = groupOf(original);
      const pick = await pickOwnVakCopy(versionName(original), {
        wiskunde: vak === 'wi',
        versionsHtml: versionPickHtml((g && lastGroups.get(g)) || [], id, 'eigen-vak'),
        fallbackId: id,
      });
      if (!pick) return;
      const vakken = sectieCopyVakken(vak, pick.variants);
      if (typeof vakken === 'string') throw new Error(vakken);
      copies = await Store.copyOpdrachtVersions(pick.ids, (o) => {
        const copy = ownVakCopy(o, vakken, (obsId) => ownObs.has(obsId));
        dropped += copy.dropped;
        return copy.fields;
      });
    } else {
      copies = [await Store.copyOpdracht(id)];
    }
    const copy = copies[0]!;
    const note = dropped
      ? ` ${dropped === 1 ? 'Eén koppeling' : `${dropped} koppelingen`} met observaties van een ander vak ${dropped === 1 ? 'is' : 'zijn'} weggelaten.`
      : '';
    const what = copies.length > 1 ? `${copies.length} versies` : 'Opdracht';
    toast(`${what} gekopieerd als "${copy.naam}".${note}`, 'success');
    void renderOpdrachten();
  } catch (e) {
    toast(`Kopiëren mislukt: ${(e as Error).message}`, 'error');
  } finally {
    copying.delete(id);
  }
}

/** The delete dialog: a version shows which letters stay and the next letter (spec 7). */
function confirmDelete(id: string): Promise<boolean> {
  const o = opdracht(id);
  const t = o ? deleteVersionText(Store.getOpdrachtenSync(), o) : null;
  if (!t)
    return confirmDialog(
      'Opdracht verwijderen? Dit verwijdert ook het bijbehorende Typst-bestand.',
      {
        okLabel: 'Verwijderen',
        danger: true,
      },
    );
  const letters = t.letters
    .map((l) =>
      l.deleted
        ? `<s class="vbadge vbadge--deleted" aria-label="Versie ${esc(l.letter)}, wordt verwijderd">${esc(l.letter)}</s>`
        : `<span class="vbadge">${esc(l.letter)}</span>`,
    )
    .join('');
  return confirmDialog(t.message, {
    title: t.title,
    okLabel: 'Verwijderen',
    danger: true,
    detailsHtml: `<p class="vdelete-letters">${letters}<span class="vdelete-left">→ ${esc(t.left)}</span></p><p class="vdelete-explain">${esc(t.explain)}</p>`,
  });
}

async function deleteOpdracht(id: string): Promise<void> {
  const ok = await confirmDelete(id);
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
  if (!owns(id)) {
    // Another vak's opdracht: look, print, copy into the own vak (decision 136).
    void showCardMenu(btn, [
      { icon: ICONS.copy, label: 'Kopiëren naar mijn vak', run: () => copyOpdracht(id) },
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
    writeAction({ icon: ICONS.pen, label: 'Bewerken', run: () => openOpdrachtenModal(id) }),
    writeAction({ icon: ICONS.copy, label: 'Kopiëren', run: () => copyOpdracht(id) }),
    {
      icon: ICONS.print,
      label: 'Afdrukken',
      run: () => {
        const o = opdracht(id);
        if (o) openOpdrachtPrintModal(o);
      },
    },
    writeAction(versionMenuItem(id)),
    'sep',
    writeAction({
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      run: () => deleteOpdracht(id),
    }),
  ]);
}

/**
 * ⋮ "Versie toevoegen" (spec 7, decisions 152-153): "Versie D toevoegen" in a group; on a lone
 * opdracht with the hint which letters both get; disabled after Z.
 */
function versionMenuItem(id: string): MenuAction {
  const o = opdracht(id);
  const letter = o ? addLetter(Store.getOpdrachtenSync(), o) : null;
  const inGroup = !!o && !!groupOf(o);
  return {
    icon: ICONS.plus,
    label: inGroup && letter ? `Versie ${letter} toevoegen` : 'Versie toevoegen',
    hint:
      !inGroup && letter
        ? `Deze opdracht wordt Versie ${(o && letterOf(o)) ?? 'A'}; de kopie wordt Versie ${letter}.`
        : undefined,
    disabled: letter ? null : 'Er kan geen versie meer bij: Versie Z bestaat al.',
    run: () => addVersion(id),
  };
}

/** Versions being added: a second click waits for the first. */
const adding = new Set<string>();

/** "Versie toevoegen" on `id`: the core copies it; the preview (if open) shows the new version. */
async function addVersion(id: string): Promise<void> {
  if (adding.has(id)) return;
  adding.add(id);
  try {
    const added = await Store.addOpdrachtVersion(id);
    toast(`${versionName(added)} toegevoegd.`, 'success');
    const wasOpen = previewOpen();
    await renderOpdrachten();
    if (wasOpen && wasOpen !== added.id) openPreview(added.id);
  } catch (e) {
    toast(`Versie toevoegen mislukt: ${(e as Error).message}`, 'error');
  } finally {
    adding.delete(id);
  }
}

/** "Kopieer naar…" (step 36): the gast copies an opdracht to another sectie. */
function kopieerNaar(id: string): void {
  const o = opdracht(id);
  const g = o && groupOf(o);
  if (o) void openKopieerNaar(o as Opdracht, ((g && lastGroups.get(g)) || []) as Opdracht[]);
}

const host: PreviewHost = {
  opdracht,
  copy: (id) => (Store.isGast() ? kopieerNaar(id) : void copyOpdracht(id)),
  print: (id) => {
    const o = opdracht(id);
    if (o) openOpdrachtPrintModal(o);
  },
  openInEditor,
  edit: (id) => openOpdrachtenModal(id),
  owns,
  versions: (id) => {
    const o = opdracht(id);
    if (!o) return null;
    const group = groupOf(o);
    const inGroup = group
      ? (lastGroups.get(group) ?? []).map((v) => ({ id: v.id, letter: letterOf(v) ?? '' }))
      : [];
    // A lettered opdracht alone (no group, or one version in scope) still names its letter in
    // the panel's labels (review 52 m3); the switch needs two.
    const own = letterOf(o);
    const list = inGroup.length >= 2 ? inGroup : own ? [{ id, letter: own }] : [];
    const add = owns(id) && !Store.isGast();
    const full = !addLetter(Store.getOpdrachtenSync(), o);
    if (!list.length && !add) return null;
    return { list, add, full };
  },
  addVersion: (id) => void addVersion(id),
  versionShown: (id) => swapFace(id),
  closed: (id) => {
    const group = groupOf(opdracht(id));
    const lowest = group ? lastGroups.get(group)?.[0] : undefined;
    if (lowest) swapFace(lowest.id);
  },
};

/** The groups of the last render (in scope, letter order), by group id. */
let lastGroups = new Map<string, OpdFields[]>();
let lastObsById = new Map<string, Observatie>();
let lastStacks = new Map<string, StackInfo>();

/**
 * The face of `id`'s group shows `id` (the version in the preview, spec 4), and its tray holds
 * the other versions (review 52 M1: a tray drawn while another version was the face would show
 * that face twice). The trays are closed whenever this runs (opening or switching the preview).
 */
function swapFace(id: string): void {
  const o = opdracht(id);
  const group = groupOf(o);
  const info = group ? lastStacks.get(group) : undefined;
  const list = group ? lastGroups.get(group) : undefined;
  const face = group
    ? document.querySelector<HTMLElement>(
        `#opdracht-list .igrid > .icard--stack[data-group="${CSS.escape(group)}"]`,
      )
    : null;
  if (!o || !info || !list || !face || face.dataset.opdCard === id) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = opdCardHtml(o, lastObsById, info, fitOf(info, id));
  const fresh = tmp.firstElementChild as HTMLElement;
  const selected = face.classList.contains('icard--selected');
  face.innerHTML = fresh.innerHTML;
  face.className = fresh.className;
  face.classList.toggle('icard--selected', selected);
  face.dataset.opdCard = id;
  face.querySelector('.icard-title')?.setAttribute('aria-expanded', String(selected));
  const tray = document.getElementById(info.trayId);
  if (tray) {
    const add =
      owns(id) && !Store.isGast() ? { letter: addLetter(Store.getOpdrachtenSync(), o) } : null;
    tmp.innerHTML = versionTrayHtml(
      list.filter((v) => v.id !== id),
      lastObsById,
      o as OpdFields,
      info,
      add,
    );
    tray.replaceWith(tmp.firstElementChild as HTMLElement);
  }
}

/**
 * Opens the preview of `id` (a card's name, a tray card or the pill): the trays close first and
 * the group's card shows `id` (spec 4).
 */
function openPreview(id: string, byKeyboard = false): void {
  const container = document.getElementById('opdracht-list');
  if (container) closeVersions(container, true);
  swapFace(id);
  togglePreview(id, host, byKeyboard);
}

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
  openPreview(id);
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
      const byKeyboard = (ev as MouseEvent).detail === 0;
      if (action.dataset.action === 'opd-menu') toggleMenu(action);
      else if (action.dataset.action === 'preview')
        openPreview(action.dataset.id ?? '', byKeyboard);
      else if (action.dataset.action === 'add-version') void addVersion(action.dataset.id ?? '');
      else if (action.dataset.action === 'versions') {
        // Preview open: groups do not open; the pill shows the group's card (spec 4).
        const face = action.closest<HTMLElement>('[data-opd-card]');
        if (previewOpen() && face) openPreview(face.dataset.opdCard ?? '', byKeyboard);
        else toggleVersions(container, action.dataset.group ?? '');
      }
      return;
    }
    const card = target.closest<HTMLElement>('[data-opd-card]');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    openPreview(card.dataset.opdCard ?? '');
  });
}

/** Bumped per render: an older render that is still loading must not draw over a newer one. */
let renderGen = 0;

export async function renderOpdrachten(): Promise<void> {
  const container = document.getElementById('opdracht-list')!;
  document.getElementById('btn-add-opdracht')!.onclick = () => openOpdrachtenModal(null);
  wireList(container);
  const gen = ++renderGen;

  const [, allObsRaw] = (await Promise.all([
    Store.getOpdrachten(),
    window.maatwerk.readAllJson('observaties'),
  ])) as [unknown, (Observatie & { schoolsoort?: string[]; jaarlagen?: unknown[] })[] | null];
  // A filter change during the tab's first load starts a second render; the first one, landing
  // later, drew the old list again and closed a menu opened on the new one (step 51 flaky e2e).
  if (gen !== renderGen) return;
  const allOpdrachten = Store.getOpdrachtenSync() as OpdFields[];
  const allObs = (allObsRaw ?? []).filter((o) => o && o.id);
  lastObservaties = allObs;

  // ── Filters (opdrachten/filter.ts) ─────────────────────────────────────────
  const schoolsoortFilter: Set<string> = getSchoolsoortFilter();
  // The vak scope (decisions 136-137): the admin's choice; the gast's sectie; a teacher's own
  // vak unless "Alle vakken".
  const admin = Store.isAdminActive();
  const subject = admin
    ? getAdminSubjectFilter()
    : !Store.isGast() && getAlleVakken()
      ? null
      : Store.getActiveSubject();

  // Observatie filter options: observaties of the vak scope matching schoolsoort + jaarlagen
  const obsOptions = allObs
    .filter(
      (obs) =>
        (!subject || vakkenFit(obsVakken(obs), subject)) &&
        matchesSchoolsoort(obs, schoolsoortFilter) &&
        matchesJaarlaagFilter(obs.jaarlagen, obsVakken(obs)),
    )
    .sort((a, b) => (a.naam ?? '').localeCompare(b.naam ?? '', 'nl', { sensitivity: 'base' }));
  setObservatieFilterOptions(obsOptions);
  const obsFilter: Set<string> | null = getObservatieFilter();

  const opdrachten = filterOpdrachten(allOpdrachten, {
    schoolsoort: schoolsoortFilter,
    subject,
    admin,
    jaarlaag: matchesJaarlaagFilter,
    observaties: obsFilter,
  }).sort(compareOpdrachten);
  // Groups (step 52): the versions in the vak scope, shown when any matches the filters.
  const inScope = allOpdrachten.filter((o) => matchesVak(o, subject, admin));
  const matching = new Set(opdrachten.map((o) => o.id));
  const scopedGroups = new Map<string, OpdFields[]>();
  for (const list of groupVersions(inScope.sort(compareOpdrachten))) {
    const g = groupOf(list[0]);
    if (g) scopedGroups.set(g, list);
  }
  lastGroups = scopedGroups;
  const items = groupVersions(opdrachten).map((list) => {
    const g = groupOf(list[0]);
    return (g && scopedGroups.get(g)) || list;
  });
  setFilterCount('filter-row-opdrachten', countText(items.length, 'opdracht', 'opdrachten'));

  if (items.length === 0) {
    cardsHost(container).innerHTML = allOpdrachten.length
      ? '<p class="hint">Geen opdrachten gevonden voor de huidige filters.</p>'
      : '<p class="hint">Nog geen opdrachten. Klik "+ Opdracht toevoegen" om te beginnen.</p>';
    restorePreview(host);
    return;
  }
  const obsById = new Map(allObs.map((o) => [o.id, o]));
  lastObsById = obsById;
  lastStacks = new Map();
  const shown = previewOpen();
  const html = items.map((list) => {
    const group = groupOf(list[0]);
    if (!group || list.length < 2) return opdCardHtml(list[0]!, obsById);
    // The face: the version in the preview, else the lowest letter (spec 3-4).
    const face = list.find((o) => o.id === shown) ?? list[0]!;
    const info: StackInfo = {
      group,
      n: list.length,
      matching: list.filter((o) => matching.has(o.id)).length,
      trayId: `vtray-${group}`,
      ids: list.map((o) => o.id),
      matchingIds: matching,
    };
    lastStacks.set(group, info);
    const add =
      owns(face.id) && !Store.isGast()
        ? { letter: addLetter(Store.getOpdrachtenSync(), face) }
        : null;
    return (
      opdCardHtml(face, obsById, info, fitOf(info, face.id)) +
      versionTrayHtml(
        list.filter((o) => o !== face),
        obsById,
        face,
        info,
        add,
      )
    );
  });
  cardsHost(container).innerHTML = `<div class="igrid igrid--versions">${html.join('')}</div>`;
  initVersions(container);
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
onThreadsChanged(fillOpdrachtMarkers);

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

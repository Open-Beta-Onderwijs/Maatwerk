// SPDX-License-Identifier: AGPL-3.0-or-later

// The folding category headings of Groepen, Toetsen and Leerlingen (M3 decisions 42, 73): a
// heading per category with its counts, which folds its cards, and "Alles inklappen" at the end of
// the filter row. What is folded is kept per user and tab (shell/filter-tabs.ts). A search shows
// what it finds: every section is open then, and folding one is not remembered.

import { countText } from '../../domain/format';
import { esc } from '../../utils/html';
import { h } from '../../utils/dom';
import type { CategorySection } from '../../domain/category-sections';
import type { ListTab } from '../../shell/filter-model';
import { foldInTab, isFolded } from '../../shell/filter-tabs';
import { persistFilters } from '../../shell/filter-state';

const CHEVRON =
  '<svg class="cat-chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

export interface SectionsView {
  tab: ListTab;
  searching: boolean;
  /** Sections were unfolded: their cards have a size now. */
  onUnfold?: () => void;
}
const views = new WeakMap<HTMLElement, SectionsView>();

/** "3 toetsen", or "1 van 3 toetsen" while filters hide some. */
export function shownOfText(n: number, total: number, one: string, many: string): string {
  return n < total ? `${n} van ${countText(total, one, many)}` : countText(total, one, many);
}

interface SectionParts {
  count: string;
  body: string;
  className?: string;
  /** Folded until the user opens it. */
  startsFolded?: boolean;
}

/** One section: the heading with `count` and the cards in `body`. */
export function sectionHtml(
  s: Pick<CategorySection<unknown>, 'key' | 'heading' | 'newJaarlaag'>,
  { tab, searching }: SectionsView,
  { count, body, className = '', startsFolded = false }: SectionParts,
): string {
  const open = searching || !isFolded(tab, s.key, startsFolded);
  return `
    <section class="cat${s.newJaarlaag ? ' cat--jaarlaag' : ''}${className}" data-cat="${esc(s.key)}"${startsFolded ? ' data-starts-folded' : ''}>
      <h3 class="cat-head"><button type="button" class="cat-toggle" aria-label="${esc(`${s.heading}, ${count}`)}" aria-expanded="${open}">${CHEVRON}<span class="cat-title">${esc(s.heading)}</span> <span class="cat-count">${esc(count)}</span></button></h3>
      <div class="cat-body"${open ? '' : ' hidden'}>${body}</div>
    </section>`;
}

const sections = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('.cat[data-cat]'),
];
const isOpen = (section: HTMLElement) =>
  section.querySelector('.cat-toggle')?.getAttribute('aria-expanded') === 'true';
const startsFolded = (section: HTMLElement) => section.hasAttribute('data-starts-folded');

function setOpen(
  container: HTMLElement,
  view: SectionsView,
  list: HTMLElement[],
  open: boolean,
): void {
  for (const section of list) {
    section.querySelector('.cat-toggle')?.setAttribute('aria-expanded', String(open));
    section.querySelector<HTMLElement>('.cat-body')!.hidden = !open;
  }
  drawFoldAll(container, view);
  if (open) view.onUnfold?.();
  if (view.searching) return;
  for (const s of list) foldInTab(view.tab, s.dataset.cat!, !open, startsFolded(s));
  persistFilters();
}

/**
 * "Alles inklappen", or "Alles uitklappen" once something is folded (what starts folded aside, or
 * the first click would unfold it); hidden without sections.
 */
function drawFoldAll(container: HTMLElement, view: SectionsView): void {
  const row = document.getElementById(`filter-row-${view.tab}`);
  if (!row) return;
  let button = row.querySelector<HTMLButtonElement>('.fold-all');
  if (!button) {
    button = h('button', { type: 'button', class: 'fold-all' }) as HTMLButtonElement;
    row.append(button);
  }
  const list = sections(container);
  const usual = list.filter((s) => !startsFolded(s));
  const open = (usual.length ? usual : list).every(isOpen);
  button.hidden = !list.length;
  button.textContent = open ? 'Alles inklappen' : 'Alles uitklappen';
  button.onclick = () => setOpen(container, view, sections(container), !open);
}

/** After every render of a list, also an empty one: its headings fold, "Alles inklappen" fits. */
export function wireSections(container: HTMLElement, view: SectionsView): void {
  if (!views.has(container))
    container.addEventListener('click', (e) => {
      const section = (e.target as Element).closest('.cat-toggle')?.closest<HTMLElement>('.cat');
      const now = views.get(container);
      if (section && now) setOpen(container, now, [section], !isOpen(section));
    });
  views.set(container, view);
  drawFoldAll(container, view);
}

/** Unfolds the section that has `el` (a card that must show). */
export function unfoldAround(container: HTMLElement, el: HTMLElement): void {
  const section = el.closest<HTMLElement>('.cat');
  const view = views.get(container);
  if (section && view && !isOpen(section)) setOpen(container, view, [section], true);
}

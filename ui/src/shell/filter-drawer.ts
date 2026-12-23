// SPDX-License-Identifier: AGPL-3.0-or-later

// The filter sidebar's frame (split from shell/filter-bar.ts in M3.5): the `aside` with its drawer
// head and foot, the "Filters (n)" button and the scrim; opening and closing the drawer (step 50
// spec 3, 4) and the slide when a preview panel takes the room (decision 169). What stands in it
// and on which screen: filter-bar.ts.

/** The preview panel's move in (item-cards.css `.opd-preview-panel`): the sidebar moves with it. */
const PREVIEW_SHIFT = 60;
const PREVIEW_MS = 240;
const PREVIEW_MOVE_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export const FUNNEL =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/></svg>';

export interface FilterFrame {
  aside: HTMLElement;
  /** Where the groups are drawn. */
  groupsHost: HTMLElement;
  /** "Filters (n)" beside the title, in drawer mode. */
  button: HTMLButtonElement;
}

let frame: (FilterFrame & { scrim: HTMLElement }) | null = null;
let drawerOpen = false;

/** Builds the frame, once at start; `onClear`: "Wis filters" in the drawer's foot. */
export function buildFilterFrame(onClear: () => void): FilterFrame {
  const aside = document.createElement('aside');
  aside.id = 'filter-sidebar';
  aside.className = 'filter-sidebar';
  aside.setAttribute('aria-label', 'Filters');
  aside.innerHTML =
    '<div class="fs-drawer-head"><h2 id="fs-drawer-title">Filters</h2>' +
    '<button type="button" class="fs-close" aria-label="Filters sluiten" data-fs="close">✕</button></div>' +
    '<div class="fs-groups"></div>' +
    '<div class="fs-drawer-foot"><button type="button" class="filter-clear" data-fs="clear">Wis filters</button>' +
    '<button type="button" class="btn btn--primary" data-fs="done">Klaar</button></div>';
  const groupsHost = aside.querySelector<HTMLElement>('.fs-groups')!;
  aside.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-fs]')?.dataset.fs;
    if (act === 'clear') onClear();
    else if (act === 'close' || act === 'done') closeDrawer();
  });
  aside.addEventListener('keydown', onDrawerKey);
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btn-filters';
  button.className = 'btn btn--secondary filters-btn';
  button.setAttribute('aria-controls', 'filter-sidebar');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => (drawerOpen ? closeDrawer() : openDrawer()));
  const scrim = document.createElement('div');
  scrim.className = 'filter-scrim';
  scrim.hidden = true;
  scrim.addEventListener('click', () => closeDrawer());
  document.body.append(scrim);
  frame = { aside, groupsHost, button, scrim };
  return frame;
}

function openDrawer(): void {
  if (!frame || drawerOpen) return;
  const { aside, button, scrim } = frame;
  drawerOpen = true;
  aside.classList.add('fs--open');
  aside.setAttribute('role', 'dialog');
  aside.setAttribute('aria-modal', 'true');
  aside.setAttribute('aria-labelledby', 'fs-drawer-title');
  scrim.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  aside.querySelector<HTMLElement>('.fs-close')?.focus();
}

export function closeDrawer(): void {
  if (!frame || !drawerOpen) return;
  const { aside, button, scrim } = frame;
  drawerOpen = false;
  aside.classList.remove('fs--open');
  aside.removeAttribute('role');
  aside.removeAttribute('aria-modal');
  aside.removeAttribute('aria-labelledby');
  scrim.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  // In sidebar mode (a wider window) the button is hidden: the sidebar takes the focus
  // (review 50 m3).
  if (button.isConnected && button.offsetParent !== null) button.focus();
  else aside.querySelector<HTMLElement>('input, button, [tabindex="0"]')?.focus();
}

/** Esc closes the drawer; Tab stays inside it (spec 3). */
function onDrawerKey(e: KeyboardEvent): void {
  if (!drawerOpen || !frame) return;
  const { aside } = frame;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeDrawer();
    return;
  }
  if (e.key !== 'Tab') return;
  const focusable = [
    ...aside.querySelectorAll<HTMLElement>('button, input, select, [tabindex="0"]'),
  ].filter((x) => !x.hidden && !x.closest('[hidden]') && x.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * The slide of the sidebar when a preview opens (`ghost`, its copy where it stood) or closes
 * (`shown`: it is back on the screen).
 */
export function slideSidebar(ghost: HTMLElement | null, shown: boolean): void {
  if (!frame) return;
  const { aside, button } = frame;
  // Decision 169 (board 108): the sidebar moves and fades to the left while the preview moves in
  // and fades in, together; the Filters button fades in after 120 ms; closing plays it
  // backwards. 0.47.1 (user): the sidebar moves as far and as fast as the preview (60 px, its
  // curves in item-cards.css), no longer out of the window. Reduced motion: a 150 ms crossfade.
  const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const ms = reduced ? 150 : PREVIEW_MS;
  const slide = (el: HTMLElement, out: boolean) => {
    const away = [{ transform: `translateX(${-PREVIEW_SHIFT}px)` }, { transform: 'none' }];
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    if (out) {
      away.reverse();
      fade.reverse();
    }
    const fill = out ? 'forwards' : 'none';
    const moves = reduced
      ? []
      : [el.animate(away, { duration: ms, easing: PREVIEW_MOVE_EASING, fill } as const)];
    moves.push(el.animate(fade, { duration: ms, easing: 'ease', fill } as const));
    return Promise.all(moves.map((a) => a.finished));
  };
  if (ghost) {
    slide(ghost, true)
      .catch(() => {})
      .finally(() => ghost.remove());
    if (button.isConnected)
      button.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: reduced ? 150 : 120,
        delay: reduced ? 0 : 120,
        fill: 'backwards',
      });
  } else if (shown && typeof aside.animate === 'function') {
    void slide(aside, false).catch(() => {});
  }
}

/** A still copy of the sidebar where it is now, for the slide-out (null where `animate` is missing). */
export function ghostOf(el: HTMLElement): HTMLElement | null {
  if (typeof el.animate !== 'function') return null;
  const r = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const n of [ghost, ...ghost.querySelectorAll('[id]')]) n.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    margin: '0',
    padding: getComputedStyle(el).padding,
    overflow: 'hidden',
    zIndex: '5',
    pointerEvents: 'none',
  });
  document.body.append(ghost);
  ghost.scrollTop = el.scrollTop;
  return ghost;
}

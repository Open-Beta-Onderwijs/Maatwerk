// SPDX-License-Identifier: AGPL-3.0-or-later

// Opening and closing a version group's tray (step 52, spec docs/phase-2/design/step-52-versies.md
// sections 3 and 10, board 88 B), as the exam stack (screens/toetsen/stack.ts, whose geometry in
// stack-layout.ts it reuses): the versions drop from behind the face (200 ms), then spread
// (250 ms); closing reverses it. One group is open at a time; with prefers-reduced-motion the
// states switch at once. Opening moves the focus to the first version; Escape in the tray closes
// it and gives the pill the focus back. The preview closes every tray first (section 4).

import {
  cardPlace,
  outline,
  titleX,
  trayHeight,
  type GridGeometry,
  type StackPhase,
} from '../toetsen/stack-layout';
import { pillText } from './card';

const SPREAD_MS = 200;
const CLOSE_MS = 220;

/** The open group, for the session (closed by default). */
let openGroup: string | null = null;
let phase: StackPhase = 0;
/** The group whose tray is gathering its cards (phase 1) on the way to closed. */
let closing: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let observer: ResizeObserver | null = null;

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function grid(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('.igrid');
}

function faceOf(container: HTMLElement, group: string): HTMLElement | null {
  return (
    grid(container)?.querySelector<HTMLElement>(
      `:scope > .icard--stack[data-group="${CSS.escape(group)}"]`,
    ) ?? null
  );
}

function trayOf(container: HTMLElement, group: string): HTMLElement | null {
  return (
    grid(container)?.querySelector<HTMLElement>(
      `:scope > .vtray[data-group="${CSS.escape(group)}"]`,
    ) ?? null
  );
}

function geometry(g: HTMLElement, face: HTMLElement): GridGeometry | null {
  const width = face.getBoundingClientRect().width;
  if (width === 0) return null; // not laid out (screen hidden)
  const cs = getComputedStyle(g);
  return {
    cols: Math.max(1, cs.gridTemplateColumns.split(' ').filter(Boolean).length),
    cardW: width,
    cardH: face.offsetHeight,
    colGap: parseFloat(cs.columnGap) || 0,
    rowGap: parseFloat(cs.rowGap) || 0,
  };
}

/** Puts a tray and its cards where the phase says. */
function layout(container: HTMLElement, tray: HTMLElement): void {
  const g = grid(container);
  const group = tray.dataset.group ?? '';
  const face = faceOf(container, group);
  const geo = g && face && geometry(g, face);
  if (!geo) return;
  const col = Math.round(
    (face.getBoundingClientRect().left - g.getBoundingClientRect().left) / (geo.cardW + geo.colGap),
  );
  const n = Number(tray.dataset.n ?? 1);
  const p: StackPhase = group === openGroup ? phase : group === closing ? 1 : 0;
  const pill = face.querySelector<HTMLElement>('.vstack-pill');
  if (pill) {
    const open = group === openGroup;
    pill.setAttribute('aria-expanded', String(open));
    pill.textContent = pillText(open, Number(pill.dataset.n), Number(pill.dataset.matching));
  }
  face.classList.toggle('icard--stack-open', p > 0);
  tray.querySelectorAll<HTMLElement>('.ttray-card').forEach((el) => {
    const k = Number(el.dataset.k ?? 0);
    const at = cardPlace(geo, col, n, k, p, p > 0);
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    el.style.width = `${geo.cardW}px`;
    el.style.height = `${geo.cardH}px`;
    // Closed, the face's own shadow layers show the stack.
    el.style.opacity = String(p === 0 ? 0 : at.opacity);
    el.style.zIndex = String(10 - k);
    el.toggleAttribute('inert', p !== 2);
    el.classList.toggle('ttray-card--usable', p === 2);
  });
  const svg = tray.querySelector<SVGSVGElement>('.ttray-outline');
  const title = tray.querySelector<HTMLElement>('.ttray-title');
  if (p > 0) {
    const h = trayHeight(geo, n);
    tray.style.height = `${h}px`;
    tray.style.marginTop = '0px';
    tray.classList.add('ttray--open');
    const o = outline(geo, col, n);
    if (svg) {
      svg.querySelector('path')?.setAttribute('d', o.d);
      svg.style.top = `${-o.top}px`;
      svg.setAttribute('height', String(o.height));
      svg.setAttribute('width', String(Math.ceil(g.getBoundingClientRect().width + 16)));
      svg.style.clipPath = 'inset(0 0 0 0)';
    }
    if (title) title.style.left = `${titleX(geo, col, n)}px`;
    tray.dataset.lastHeight = String(h);
  } else {
    tray.style.height = '0px';
    tray.style.marginTop = `${-geo.rowGap}px`;
    tray.classList.remove('ttray--open');
    const last = Number(tray.dataset.lastHeight ?? 0);
    if (svg) svg.style.clipPath = `inset(0 0 ${last + geo.rowGap}px 0)`;
  }
}

function layoutAll(container: HTMLElement): void {
  grid(container)
    ?.querySelectorAll<HTMLElement>(':scope > .vtray')
    .forEach((t) => layout(container, t));
}

function setPhase(container: HTMLElement, p: StackPhase): void {
  phase = p;
  layoutAll(container);
}

function later(ms: number, run: () => void): void {
  clearTimeout(timer);
  timer = setTimeout(run, ms);
}

/** The open group, or null. */
export function openVersionGroup(): string | null {
  return openGroup;
}

/** Closes the open tray (at once with `instant`, e.g. before the preview opens). */
export function closeVersions(container: HTMLElement, instant = false): void {
  if (!openGroup) return;
  const group = openGroup;
  openGroup = null;
  clearTimeout(timer);
  if (instant || reducedMotion()) {
    closing = null;
    container.classList.add('tgrid-static');
    layoutAll(container);
    void container.offsetHeight;
    requestAnimationFrame(() => container.classList.remove('tgrid-static'));
    return;
  }
  // The cards gather under the face first, then slide up behind it.
  closing = group;
  layoutAll(container);
  later(CLOSE_MS, () => {
    closing = null;
    layoutAll(container);
  });
}

/** Opens or closes the tray of `group` (the pill). */
export function toggleVersions(container: HTMLElement, group: string): void {
  if (openGroup === group) {
    closeVersions(container);
    return;
  }
  if (openGroup) closeVersions(container, true);
  closing = null;
  openGroup = group;
  const focusFirst = () =>
    trayOf(container, group)
      ?.querySelector<HTMLElement>('.ttray-card .icard-title, .ttray-card .vtray-add')
      ?.focus({ preventScroll: true });
  if (reducedMotion()) {
    setPhase(container, 2);
    focusFirst();
    return;
  }
  setPhase(container, 1);
  later(SPREAD_MS, () => {
    setPhase(container, 2);
    focusFirst();
  });
}

/** Escape in an open tray closes it and gives its pill the focus (spec 10). */
function onKey(container: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.defaultPrevented || !openGroup) return;
  const tray = (e.target as Element).closest<HTMLElement>('.vtray');
  if (!tray || tray.dataset.group !== openGroup) return;
  e.preventDefault();
  e.stopPropagation();
  const group = openGroup;
  closeVersions(container);
  faceOf(container, group)?.querySelector<HTMLElement>('.vstack-pill')?.focus();
}

/**
 * Lays out the trays of a freshly drawn list without animating (the open group spread, if it is
 * still listed), and follows the list's width from then on.
 */
export function initVersions(container: HTMLElement): void {
  clearTimeout(timer);
  closing = null;
  if (openGroup && !trayOf(container, openGroup)) openGroup = null;
  phase = openGroup ? 2 : 0;
  const relayout = () => {
    container.classList.add('tgrid-static');
    layoutAll(container);
    void container.offsetHeight;
    requestAnimationFrame(() => container.classList.remove('tgrid-static'));
  };
  relayout();
  if (!container.dataset.versionsWired) {
    container.dataset.versionsWired = '1';
    container.addEventListener('keydown', (e) => onKey(container, e));
  }
  observer?.disconnect();
  if (typeof ResizeObserver === 'undefined') return;
  let lastWidth = container.getBoundingClientRect().width;
  observer = new ResizeObserver(() => {
    const w = container.getBoundingClientRect().width;
    if (w === lastWidth) return;
    lastWidth = w;
    relayout();
  });
  observer.observe(container);
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The line with the onvoldoendes, as long as its place allows (M6 decisions 97 and 98), in the overviews
// and on the cards: "havo · 2 onvoldoendes (14%)", when that does not fit "havo · 2 onv. (14%)", and when
// that does not fit either "h · 2 onv. (14%)". It goes by the real width of the line, not of the window.
//
// The full word is always in the document, so a screen reader reads it; the short one is drawn by
// controls.css (`.kort`), with the full word as tooltip.

import { esc } from './html';

/** 0: in full, 1: "onv.", 2: also "h" and "v". */
type Stap = 0 | 1 | 2;

/** A line that can be shortened. */
const REGEL = '[data-krap]';
/** Lines in one of these take the same step: that of the line that needs the shortest. */
const SAMEN = '[data-krap-samen]';
/**
 * Whose width decides over the lines in it, when a line is only as wide as its text: a shortened one
 * does not grow with its card. Without it, the line itself.
 */
const RUIMTE = '[data-krap-ruimte]';

const kort = (stap: 1 | 2, kort: string, vol: string) =>
  `<span class="kort" data-kort="${kort}" data-stap="${stap}"><span class="kort__vol">${vol}</span></span>`;

/** `text` as HTML, with its "onvoldoende(s)", "havo" and "vwo" ready to be shortened. */
export function inkortbaar(text: string): string {
  return esc(text)
    .replace(/\bonvoldoendes?\b/g, (vol) => kort(1, 'onv.', vol))
    .replace(/\b(?:havo|vwo)\b/gi, (vol) => kort(2, vol.charAt(0), vol));
}

/** The first step that fits; the shortest when none does. */
export function eersteStap(past: (stap: Stap) => boolean): Stap {
  return ([0, 1] as const).find(past) ?? 2;
}

const breedte = (el: HTMLElement) => el.getBoundingClientRect().width;

/**
 * Whether the line stands on one row in the room it has. A hidden one has no room to measure, nor one
 * of 1 px: only a screen reader reads that.
 */
function past(regel: HTMLElement): boolean {
  const ruimte = breedte(regel);
  if (ruimte <= 1) return true;
  regel.style.width = 'max-content';
  regel.style.maxWidth = 'none';
  const nodig = breedte(regel);
  regel.style.width = '';
  regel.style.maxWidth = '';
  return nodig <= ruimte + 0.1;
}

function zet(regel: HTMLElement, stap: Stap): void {
  regel.dataset.krap = String(stap);
  for (const el of regel.querySelectorAll<HTMLElement>('.kort'))
    if (Number(el.dataset.stap) <= stap) el.title = el.textContent;
    else el.removeAttribute('title');
}

const ruimteVan = (regel: HTMLElement) => regel.closest<HTMLElement>(RUIMTE) ?? regel;
const regelsIn = (el: HTMLElement) =>
  el.matches(REGEL) ? [el] : [...el.querySelectorAll<HTMLElement>(REGEL)];

/** The width when the lines were fitted: a change in height alone asks for nothing. */
const gemeten = new WeakMap<Element, number>();

function pasAan(regels: Iterable<HTMLElement>): void {
  const sets = new Map<Element, HTMLElement[]>();
  for (const regel of regels) {
    if (!regel.isConnected) continue;
    const samen = regel.closest<HTMLElement>(SAMEN);
    sets.set(samen ?? regel, samen ? regelsIn(samen) : [regel]);
  }
  for (const set of sets.values()) {
    const stap = eersteStap((s) => {
      set.forEach((regel) => zet(regel, s));
      return set.every(past);
    });
    set.forEach((regel) => zet(regel, stap));
  }
  for (const el of new Set([...sets.values()].flat().map(ruimteVan))) gemeten.set(el, breedte(el));
}

let waarnemer: ResizeObserver | null = null;

/** Fits the lines in `root`, now and whenever their width changes. Call it after every drawing. */
export function houdPassend(root: ParentNode): void {
  const regels = [...root.querySelectorAll<HTMLElement>(REGEL)];
  if (!regels.length) return;
  pasAan(regels);
  // jsdom has none.
  if (typeof ResizeObserver === 'undefined') return;
  // In the next frame: a change of size within the callback is an error ("ResizeObserver loop").
  waarnemer ??= new ResizeObserver((entries) => {
    const anders = entries
      .map((e) => e.target as HTMLElement)
      .filter((el) => gemeten.get(el) !== breedte(el));
    if (anders.length) requestAnimationFrame(() => pasAan(anders.flatMap(regelsIn)));
  });
  for (const el of new Set(regels.map(ruimteVan))) waarnemer.observe(el);
}

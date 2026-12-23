// SPDX-License-Identifier: AGPL-3.0-or-later

// The vakken on an Opdracht card (M3 decision 89): as many names as fit on the line, then the
// count of the rest ("Havo, Vwo · Biologie, Natuurkunde +5"). The full list is the tooltip and what
// a screen reader reads. The card (card.ts) draws the full line; this shortens it once the
// width is known, and again when the width changes (a window, the preview next to the list).

import { h } from '../../utils/dom';

export interface FittedVakken {
  /** The line up to the count; it ends in an ellipsis when even this is too long. */
  text: string;
  /** "+5"; "+8 vakken" when no name fits. */
  rest: string;
}

/** Room between the names and the count (`.icard-meta-rest` in item-cards.css). */
const GAP = 4;

/** What fits in `width`, or null when the whole line does. `measure` gives a text's width. */
export function fitVakken(
  soorten: string,
  vakken: readonly string[],
  width: number,
  measure: (text: string) => number,
): FittedVakken | null {
  const line = (n: number) => [soorten, vakken.slice(0, n).join(', ')].filter(Boolean).join(' · ');
  if (measure(line(vakken.length)) <= width) return null;
  for (let n = vakken.length - 1; n > 0; n--) {
    const rest = `+${vakken.length - n}`;
    if (measure(line(n)) + GAP + measure(rest) <= width) return { text: line(n), rest };
  }
  return { text: soorten, rest: `${soorten ? '+' : ''}${vakken.length} vakken` };
}

let context: CanvasRenderingContext2D | null = null;

/** Measures without a layout: a list of a hundred cards is fitted in one frame. */
function measureIn(font: string): (text: string) => number {
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return () => 0;
  context.font = font;
  return (text) => context!.measureText(text).width;
}

function fitLine(el: HTMLElement, width: number): void {
  if (!width) return;
  const vakken = JSON.parse(el.dataset.vakken ?? '[]') as string[];
  const soorten = el.dataset.soorten ?? '';
  const full = [soorten, vakken.join(', ')].filter(Boolean).join(' · ');
  const cs = getComputedStyle(el);
  const measure = measureIn(`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);
  // Rounded up: a line that is a fraction too long gets an ellipsis.
  const fit = fitVakken(soorten, vakken, width, (t) => Math.ceil(measure(t)));
  if (!fit) {
    if (el.childElementCount) el.textContent = full;
    el.removeAttribute('title');
    return;
  }
  if (el.title === full && el.querySelector('.icard-meta-rest')?.textContent === fit.rest) return;
  el.title = full;
  el.replaceChildren(
    h('span', { class: 'skel-sr' }, full),
    h(
      'span',
      { class: 'icard-meta-fit', 'aria-hidden': 'true' },
      h('span', { class: 'icard-meta-names' }, fit.text),
      h('span', { class: 'icard-meta-rest' }, fit.rest),
    ),
  );
}

let observer: ResizeObserver | null = null;

/** Fits every card in `container` and follows their widths; call it after each redraw. */
export function watchVakken(container: HTMLElement): void {
  observer?.disconnect();
  if (typeof ResizeObserver === 'undefined') return;
  // The first call comes before the cards are painted. The line keeps its size: no loop.
  observer = new ResizeObserver((entries) => {
    for (const e of entries) fitLine(e.target as HTMLElement, e.contentRect.width);
  });
  for (const el of container.querySelectorAll<HTMLElement>('.icard-meta[data-vakken]'))
    observer.observe(el);
}

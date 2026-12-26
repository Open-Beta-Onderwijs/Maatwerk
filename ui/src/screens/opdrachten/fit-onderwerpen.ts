// SPDX-License-Identifier: AGPL-3.0-or-later

// The onderwerpen on an Opdracht card (M5.8): as many chips as fit on one line, then the count of
// the rest ("+3"). What does not fit stays there for a screen reader, and is the tooltip of the count.

/** Room between the chips, and for the count (`.icard-ow` in item-cards.css). */
const GAP = 4;
const REST = 30;

/** How many chips of these widths fit in `breed`; at least one, which gets an ellipsis then. */
export function passend(breedtes: readonly number[], breed: number): number {
  let som = 0;
  let n = 0;
  for (const [i, b] of breedtes.entries()) {
    som += b + (i ? GAP : 0);
    const rest = i < breedtes.length - 1 ? GAP + REST : 0;
    if (som + rest <= breed) n = i + 1;
  }
  return Math.max(n, Math.min(1, breedtes.length));
}

function pas(regels: readonly { el: HTMLElement; breed: number }[]): void {
  const zicht = regels.filter((r) => r.breed > 0);
  // First everything as wide as it is, then one layout for all, then the changes.
  for (const { el } of zicht) {
    el.classList.add('icard-ow--meet');
    for (const li of el.querySelectorAll('.q-chip')) li.classList.remove('skel-sr');
  }
  const breedtes = zicht.map(({ el }) =>
    [...el.querySelectorAll<HTMLElement>('.q-chip')].map((li) => li.offsetWidth),
  );
  zicht.forEach(({ el, breed }, i) => {
    el.classList.remove('icard-ow--meet');
    const chips = [...el.querySelectorAll<HTMLElement>('.q-chip')];
    const n = passend(breedtes[i]!, breed);
    chips.forEach((li, j) => li.classList.toggle('skel-sr', j >= n));
    const rest = el.querySelector<HTMLElement>('.icard-ow-rest')!;
    rest.hidden = n === chips.length;
    rest.textContent = `+${chips.length - n}`;
    rest.title = chips
      .slice(n)
      .map((li) => li.textContent)
      .join('\n');
  });
}

let observer: ResizeObserver | null = null;

/** Fits every card in `container` and follows their widths; call it after each redraw. */
export function watchOnderwerpen(container: HTMLElement): void {
  observer?.disconnect();
  if (typeof ResizeObserver === 'undefined') return;
  // The line keeps its size: no loop.
  observer = new ResizeObserver((entries) =>
    pas(entries.map((e) => ({ el: e.target as HTMLElement, breed: e.contentRect.width }))),
  );
  for (const el of container.querySelectorAll<HTMLElement>('.icard-ow')) observer.observe(el);
}

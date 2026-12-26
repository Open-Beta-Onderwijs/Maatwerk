// SPDX-License-Identifier: AGPL-3.0-or-later

// Dragging in the leerlijn (step M5.6): a hoofdstuk to another jaarlaag or periode, an onderwerp to
// a hoofdstuk, to a periode without one, or back to "Nog niet ingepland". The menus and the keys do
// the same (`leerlijn-raster.ts`).

import type { Leerlijn } from '../../domain/eindtermen';
import {
  haalWeg,
  hoofdstukNaam,
  periodesVanaf,
  periodeTekst,
  plaatsHoofdstuk,
  plaatsItem,
  type Plek,
} from '../../domain/leerlijn';
import { boven, heelGeworden } from '../../domain/leerlijn-items';
import type { Gezegd, LeerlijnPagina } from '../../modals/leerlijn/pagina';

export interface Sleper extends LeerlijnPagina {
  /** A change from the grid itself; the focus to the first of `focus` that is there. */
  wijzig(change: (plan: Leerlijn) => void, gezegd: Gezegd, ...focus: string[]): Promise<void>;
}

type Last =
  | { soort: 'item'; id: string; van: string | null }
  /** `greep`: how many periodes right of its start the pointer took it. */
  | { soort: 'hoofdstuk'; id: string; greep: number };

/** What is being dragged; one at a time in the whole window. */
let last: Last | null = null;

const KLASSEN = ['is-doel', 'is-voor', 'is-na'];
const wis = (el: ParentNode) => {
  for (const k of KLASSEN) el.querySelectorAll(`.${k}`).forEach((x) => x.classList.remove(k));
};

/** Another drag starts: one whose element was drawn again got no `dragend`. */
const vergeet = () => (last = null);

function sleepbaar(el: HTMLElement, tekst: string, wat: (e: DragEvent) => Last): void {
  el.draggable = true;
  // The same listener: added once.
  document.addEventListener('dragstart', vergeet, true);
  el.addEventListener('dragstart', (e) => {
    // An onderwerp stands in a hoofdstuk that can be dragged too.
    e.stopPropagation();
    last = wat(e);
    // WebKit drags nothing without data.
    e.dataTransfer?.setData('text/plain', tekst);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    el.classList.add('is-gesleept');
  });
  el.addEventListener('dragend', () => {
    last = null;
    el.classList.remove('is-gesleept');
    wis(document);
  });
}

export const sleepItem = (el: HTMLElement, naam: string, id: string, van: string | null): void =>
  sleepbaar(el, naam, () => ({ soort: 'item', id, van }));

export const sleepHoofdstuk = (el: HTMLElement, naam: string, id: string, lengte: number): void =>
  sleepbaar(el, naam, (e) => {
    const r = el.getBoundingClientRect();
    const deel = r.width ? (e.clientX - r.left) / r.width : 0;
    return {
      soort: 'hoofdstuk',
      id,
      greep: Math.max(0, Math.min(lengte - 1, Math.floor(deel * lengte))),
    };
  });

/** The row of a jaarlaag takes hoofdstukken and onderwerpen; `kolommen` is what the grid draws. */
export function ontvang(p: Sleper, cellen: HTMLElement, jaarlaag: string, kolommen: number): void {
  const randen = [...cellen.querySelectorAll<HTMLElement>('.ll-kolommen > span')];
  const periodeBij = (e: DragEvent): number => {
    const r = cellen.getBoundingClientRect();
    const n = Math.floor(((e.clientX - r.left) / r.width) * kolommen) + 1;
    return Math.max(1, Math.min(kolommen, n));
  };
  /** Where it would go, with what lights up; null: not here. */
  const doel = (e: DragEvent) => {
    if (!last) return null;
    const onder = e.target instanceof Element ? e.target : null;
    const kaart = onder?.closest<HTMLElement>('.ll-kaart') ?? null;
    const daar = kaart && p.plan.hoofdstukken.find((x) => x.id === kaart.dataset.hs);
    const periode = periodeBij(e);
    if (last.soort === 'item') {
      const { id, van } = last;
      const chip = onder?.closest<HTMLElement>('.ll-chip[data-item]');
      const voor = chip?.dataset.item ?? null;
      if (!daar && periode > p.periodes) return null;
      const plek: Plek = daar ? { hoofdstuk: daar.id } : { jaarlaag, periode };
      let heel: string | null = null;
      return {
        licht: [[daar ? kaart : randen[periode - 1], 'is-doel']] as const,
        change: (plan: Leerlijn) => {
          heel = plaatsItem(plan, p, id, van, plek, voor);
        },
        gezegd: () =>
          `“${p.items.get(id)?.naam ?? ''}” staat nu in ${
            daar ? `“${hoofdstukNaam(daar)}”` : `klas ${jaarlaag}, periode ${periode}`
          }.${heelGeworden(p.items, heel)}`,
        // It can have made what holds it whole.
        focus: daar ? [id, ...boven(p.items, id)].map((x) => `chip:${daar.id}:${x}`) : [],
      };
    }
    const { id, greep } = last;
    const hs = p.plan.hoofdstukken.find((x) => x.id === id);
    if (!hs) return null;
    const periodes = periodesVanaf(hs.periodes.length, periode - greep, p.periodes);
    // Above or below one that starts in the same periode; else at the end there.
    let voor: string | null = null;
    let rand: 'is-voor' | 'is-na' | null = null;
    if (kaart && daar && daar.id !== id && daar.periodes[0] === periodes[0]) {
      const r = kaart.getBoundingClientRect();
      rand = e.clientY < r.top + r.height / 2 ? 'is-voor' : 'is-na';
      const rij = p.plan.hoofdstukken.filter(
        (x) => x.jaarlaag === jaarlaag && x.periodes[0] === periodes[0] && x.id !== id,
      );
      voor = rand === 'is-voor' ? daar.id : (rij[rij.indexOf(daar) + 1]?.id ?? null);
    }
    const zelf = hs.jaarlaag === jaarlaag && hs.periodes.join() === periodes.join();
    return {
      licht: [
        ...periodes.map((n) => [randen[n - 1], 'is-doel'] as const),
        ...(rand ? [[kaart, rand] as const] : []),
      ],
      // Dropped on itself or beside it in its own periode: it stays where it is.
      change: (plan: Leerlijn) => {
        if (!zelf || rand) plaatsHoofdstuk(plan, id, { jaarlaag, periodes, voor });
      },
      gezegd: `“${hoofdstukNaam(hs)}” staat nu in klas ${jaarlaag}, ${periodeTekst(periodes)}.`,
      focus: [`greep:${id}`],
    };
  };
  cellen.addEventListener('dragover', (e) => {
    const d = doel(e);
    wis(cellen);
    if (!d) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    for (const [el, k] of d.licht) el?.classList.add(k);
  });
  cellen.addEventListener('dragleave', (e) => {
    if (!(e.relatedTarget instanceof Node && cellen.contains(e.relatedTarget))) wis(cellen);
  });
  cellen.addEventListener('drop', (e) => {
    const d = doel(e);
    wis(cellen);
    if (!d) return;
    e.preventDefault();
    last = null;
    void p.wijzig(d.change, d.gezegd, ...d.focus);
  });
}

/** "Nog niet ingepland" takes an onderwerp out of its hoofdstuk. */
export function ontvangTerug(p: Sleper, el: HTMLElement): void {
  const terug = () => (last?.soort === 'item' && last.van !== null ? last : null);
  el.addEventListener('dragover', (e) => {
    if (!terug()) return;
    e.preventDefault();
    el.classList.add('is-doel');
  });
  el.addEventListener('dragleave', (e) => {
    if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)))
      el.classList.remove('is-doel');
  });
  el.addEventListener('drop', (e) => {
    const x = terug();
    el.classList.remove('is-doel');
    if (!x) return;
    e.preventDefault();
    last = null;
    const naam = p.items.get(x.id)?.naam ?? '';
    void p.wijzig(
      (plan) => haalWeg(plan, x.van!, x.id),
      `“${naam}” is uit het hoofdstuk gehaald.`,
      `rest:${x.id}`,
    );
  });
}

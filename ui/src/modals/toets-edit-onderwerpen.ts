// SPDX-License-Identifier: AGPL-3.0-or-later

// The column Onderwerpen of the question table (step M5.8, design spec 4.11): what a question has
// as chips, and the picker for one question or for the chosen ones. Which questions there are and
// what they hold is `toets-edit-vragen.ts`'s.

import type { Koppeling } from '../domain/onderwerp-keuze';
import type { NumberedQuestion } from '../domain/question-structure';
import type { OnderwerpStand } from '../store/onderwerpen';
import { h } from '../utils/dom';
import { openOnderwerpKiezer } from './onderwerp-kiezer';

/** Where the exam takes its onderwerpen from. */
export interface OnderwerpBron {
  /** The dialog. */
  in: HTMLElement;
  jaarlaag: string;
  periode: () => number | null;
  /** The lists of the exam's vakken; read again when a colleague changed one. */
  laad: (ids: readonly string[]) => Promise<OnderwerpStand>;
  /** Calls `fn` when a colleague changed a list or leerlijn. */
  bijWijziging: (fn: () => void) => void;
}

export interface OnderwerpKolomOpties {
  vragen: () => readonly NumberedQuestion[];
  rij: (i: number) => HTMLElement | null;
  label: (i: number) => string;
  /** Writes the onderwerpen of question `i` and shows them. */
  zet: (i: number, ids: string[]) => void;
}

export interface OnderwerpKolom {
  /** Shows the onderwerpen of question `i`. */
  teken(i: number): void;
  /** The picker for these questions. */
  kies(anker: HTMLElement, rijen: readonly number[], naam: string): void;
}

const ids = (q: NumberedQuestion): readonly string[] => q.onderwerpen ?? [];

/** `C1 Kracht`, `heel C1 Kracht en beweging`; for the name and the tooltip. */
const chipNaam = (k: Koppeling): string =>
  [k.soort === 'onderwerp' ? '' : `heel ${k.soort}`, k.code, k.naam].filter(Boolean).join(' ');

function chip(k: Koppeling, label: string, compleet: boolean, weg: () => void): HTMLElement {
  // What a list that did not open may have is not called unknown.
  const naam = k.onbekend && !compleet ? 'Onderwerp (lijst niet geopend)' : k.naam;
  const uitleg = k.onbekend
    ? compleet
      ? 'Dit onderwerp staat in geen enkele lijst van de sectie. Het blijft gekoppeld tot je het loskoppelt.'
      : 'Een lijst van de sectie kan niet worden geopend. De koppeling blijft staan.'
    : k.archief
      ? `${chipNaam(k)}: niet meer te kiezen, het is uit de lijst verwijderd. De koppeling blijft staan.`
      : chipNaam(k);
  const soort = k.onbekend || k.archief ? ' q-chip--oud' : k.eigen ? ' q-chip--eigen' : '';
  return h(
    'li',
    { class: `q-chip${soort}`, title: uitleg },
    h(
      'span',
      { class: 'q-chip__naam' },
      k.code ? h('b', {}, `${k.soort === 'onderwerp' ? '' : 'heel '}${k.code} `) : null,
      naam,
      k.archief ? h('span', { class: 'et-stil' }, ' (verwijderd uit de lijst)') : null,
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'q-chip__weg',
        'aria-label': `${naam} loskoppelen van vraag ${label}`,
        title: 'Loskoppelen',
        onclick: (e) => {
          // WebKit gives a clicked button no focus, and `teken` moves it on from here.
          (e.currentTarget as HTMLElement).focus();
          weg();
        },
      },
      '✕',
    ),
  );
}

export function wireOnderwerpen(bron: OnderwerpBron, o: OnderwerpKolomOpties): OnderwerpKolom {
  let stand: OnderwerpStand | null = null;
  let fout = false;
  const alleIds = () => o.vragen().flatMap(ids);

  function teken(i: number): void {
    const cel = o.rij(i)?.querySelector<HTMLElement>('.q-ow');
    const q = o.vragen()[i];
    if (!cel || !q) return;
    const label = o.label(i);
    const lijst = cel.querySelector('.q-chips')!;
    const knop = cel.querySelector<HTMLElement>('.q-ow__plus')!;
    const had = [...lijst.querySelectorAll('button')].indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const heeft = ids(q);
    const van = stand;
    const koppelingen = van?.onderwerpen.koppelingen(heeft) ?? [];
    lijst.replaceChildren(
      ...(van
        ? koppelingen.map((k) =>
            chip(k, label, van.compleet, () =>
              o.zet(
                i,
                ids(o.vragen()[i]!).filter((id) => !k.ids.includes(id)),
              ),
            ),
          )
        : heeft.length
          ? [
              h(
                'li',
                { class: 'q-chip q-chip--oud' },
                fout ? 'De onderwerpen kunnen niet worden geladen' : 'Laden…',
              ),
            ]
          : []),
    );
    (lijst as HTMLElement).hidden = !heeft.length;
    knop.textContent = heeft.length ? '+' : '+ Onderwerp';
    knop.classList.toggle('q-ow__plus--rond', heeft.length > 0);
    if (had < 0) return;
    // The next one, else the last one that is left, else the button.
    const nu = [...lijst.querySelectorAll('button')];
    (nu[Math.min(had, nu.length - 1)] ?? knop).focus();
  }

  let beurt = 0;
  const laad = async (): Promise<OnderwerpStand> => {
    const deze = ++beurt;
    try {
      const nieuw = await bron.laad(alleIds());
      // A colleague's change made it read again meanwhile: that one is drawn.
      if (deze !== beurt) return nieuw;
      fout = false;
      if (nieuw !== stand) {
        stand = nieuw;
        o.vragen().forEach((_, i) => teken(i));
      }
      return nieuw;
    } catch (e) {
      if (deze !== beurt) throw e;
      fout = true;
      o.vragen().forEach((_, i) => teken(i));
      throw e;
    }
  };
  // The names are needed only when something has one.
  if (alleIds().length) void laad().catch(() => {});
  bron.bijWijziging(() => {
    if (stand || alleIds().length) void laad().catch(() => {});
  });

  return {
    teken,
    kies(anker, rijen, naam) {
      // The questions, not their place: a row can move while the lists load.
      const gekozen = rijen.map((i) => o.vragen()[i]!.id);
      const nu = () => {
        const all = o.vragen();
        return all.flatMap((q, i) => (gekozen.includes(q.id) ? [[q, i] as const] : []));
      };
      openOnderwerpKiezer({
        anker,
        in: bron.in,
        naam,
        jaarlaag: bron.jaarlaag,
        periode: bron.periode(),
        laad,
        stand: (k, { onderwerpen }) => {
          const all = nu();
          const n = all.filter(([q]) => onderwerpen.heeft(ids(q), k)).length;
          return n === 0 ? 'uit' : n === all.length ? 'aan' : 'deels';
        },
        zet: (k, aan, { onderwerpen }) => {
          for (const [q, i] of nu())
            if (onderwerpen.heeft(ids(q), k) !== aan)
              o.zet(i, aan ? onderwerpen.erbij(ids(q), k) : onderwerpen.eraf(ids(q), k));
        },
      });
    },
  };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The chips of the onderwerpen that a question or an opdracht has (design spec 4.11, 4.12), with ✕
// where the user may take one away.

import { type Koppeling, koppelingNaam } from '../domain/onderwerp-keuze';
import { h } from '../utils/dom';

export interface ChipOpties {
  /** False: a list did not open, so what has no name may be in there. */
  compleet: boolean;
  /** ` van vraag I1`; empty where there is only one list of chips. */
  waarvan?: string;
  /** Takes it away; left out: it stays, and `vast` says why. */
  weg?: (() => void) | undefined;
  vast?: string;
}

function uitleg(k: Koppeling, compleet: boolean): string {
  if (k.onbekend)
    return compleet
      ? 'Dit onderwerp staat in geen enkele lijst van de sectie. Het blijft gekoppeld tot je het loskoppelt.'
      : 'Een lijst van de sectie kan niet worden geopend. De koppeling blijft staan.';
  return k.archief
    ? `${koppelingNaam(k)}: niet meer te kiezen, het is uit de lijst verwijderd. De koppeling blijft staan.`
    : koppelingNaam(k);
}

export function onderwerpChip(k: Koppeling, o: ChipOpties): HTMLElement {
  // What a list that did not open may have is not called unknown.
  const naam = k.onbekend && !o.compleet ? 'Onderwerp (lijst niet geopend)' : k.naam;
  const soort = o.vast
    ? ' q-chip--vast'
    : k.onbekend || k.archief
      ? ' q-chip--oud'
      : k.eigen
        ? ' q-chip--eigen'
        : '';
  return h(
    'li',
    { class: `q-chip${soort}`, title: o.vast ? `${naam}. ${o.vast}` : uitleg(k, o.compleet) },
    h(
      'span',
      { class: 'q-chip__naam' },
      k.code ? h('b', {}, `${k.soort === 'onderwerp' ? '' : 'heel '}${k.code} `) : null,
      naam,
      k.archief ? h('span', { class: 'et-stil' }, ' (verwijderd uit de lijst)') : null,
    ),
    o.weg
      ? h(
          'button',
          {
            type: 'button',
            class: 'q-chip__weg',
            'aria-label': `${naam} loskoppelen${o.waarvan ?? ''}`,
            title: 'Loskoppelen',
            onclick: (e) => {
              // WebKit gives a clicked button no focus, and `tekenChips` moves it on from here.
              (e.currentTarget as HTMLElement).focus();
              o.weg?.();
            },
          },
          '✕',
        )
      : null,
  );
}

/** Puts the chips in `lijst`; a focus that was on a ✕ goes to the next one, else to `knop`. */
export function tekenChips(
  lijst: HTMLElement,
  knop: HTMLElement,
  chips: readonly HTMLElement[],
): void {
  const had = [...lijst.querySelectorAll('button')].indexOf(
    document.activeElement as HTMLButtonElement,
  );
  lijst.replaceChildren(...chips);
  lijst.hidden = !chips.length;
  knop.textContent = chips.length ? '+' : '+ Onderwerp';
  knop.classList.toggle('q-ow__plus--rond', chips.length > 0);
  if (had < 0) return;
  // The next one, else the last one that is left, else the button.
  const nu = [...lijst.querySelectorAll('button')];
  (nu[Math.min(had, nu.length - 1)] ?? knop).focus();
}

/** What stands there while the names are not there yet, or do not come. */
export const wachtChip = (fout: boolean): HTMLElement =>
  h(
    'li',
    { class: 'q-chip q-chip--oud' },
    fout ? 'De onderwerpen kunnen niet worden geladen' : 'Laden…',
  );

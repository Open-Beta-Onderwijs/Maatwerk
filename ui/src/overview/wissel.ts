// SPDX-License-Identifier: AGPL-3.0-or-later

// The two switches of the overviews (M6.4, boards 161 C and 162 A): which of two marks is shown (havo or
// vwo), and, where a view has toetsen of more taxonomieën, which of them. Levels of two taxonomieën are
// never in one graph (M6 decision 53).

import type { TaxonomieMetNiveaus } from '../domain/grades';
import { NIVEAU_NAAM } from '../domain/norm-keuze';
import { isPo } from '../domain/po';
import { TAXONOMIEEN, taxonomieVan, type TaxonomieKeuze } from '../domain/taxonomie';
import { isTotalExam } from '../domain/total-exam';
import type { Exam, Niveau } from '../domain/types';
import { esc } from '../utils/html';

interface Knop {
  waarde: string;
  tekst: string;
  titel?: string;
}

/** `soort` names the switch in the page, `label` in words; `tekst` stands before it. */
function wisselHtml(
  soort: string,
  label: string,
  tekst: string,
  knoppen: Knop[],
  gekozen: string,
  noot = '',
): string {
  const html = knoppen.map(
    (k) =>
      `<button type="button" class="segmented__opt" data-waarde="${esc(k.waarde)}" aria-pressed="${k.waarde === gekozen}"${k.titel ? ` title="${esc(k.titel)}"` : ''}>${esc(k.tekst)}</button>`,
  );
  return (
    `<div class="ov-wissel">${esc(tekst)} <div class="segmented" role="group" aria-label="${esc(label)}" data-wissel="${esc(soort)}">${html.join('')}</div>` +
    `${noot ? ` <span>${esc(noot)}</span>` : ''}</div>`
  );
}

/** A click on a switch: which one, and what was chosen; null when the click was elsewhere. */
export function gekozenWissel(target: Element): { soort: string; waarde: string } | null {
  const knop = target.closest<HTMLElement>('[data-wissel] [data-waarde]');
  const soort = knop?.closest<HTMLElement>('[data-wissel]')?.dataset.wissel;
  return knop && soort ? { soort, waarde: knop.dataset.waarde! } : null;
}

/** Shows the choice in the switch itself: it is not drawn again, so the button keeps the focus. */
export function toonWissel(root: ParentNode, soort: string, waarde: string): void {
  for (const knop of root.querySelectorAll<HTMLElement>('[data-wissel] [data-waarde]'))
    if (knop.closest<HTMLElement>('[data-wissel]')!.dataset.wissel === soort)
      knop.setAttribute('aria-pressed', String(knop.dataset.waarde === waarde));
}

/** Havo or vwo; nothing to choose with one mark. */
export const niveauWisselHtml = (
  soort: string,
  niveaus: readonly Niveau[],
  gekozen: Niveau | null,
  { label = 'Welk cijfer', tekst = 'Cijfers' } = {},
): string =>
  niveaus.length < 2
    ? ''
    : wisselHtml(
        soort,
        label,
        tekst,
        niveaus.map((n) => ({ waarde: n, tekst: NIVEAU_NAAM[n] })),
        gekozen ?? '',
      );

export interface TaxonomieAantal {
  taxonomie: TaxonomieMetNiveaus;
  /** How many toetsen of the view have it. */
  n: number;
}

/**
 * The taxonomieën of these toetsen, the one that the sectie has "voorop" first (M6 decision 54). Geen, a
 * PO and a toets with only a total have no levels.
 */
export function taxonomieAantallen(
  toetsen: readonly Exam[],
  voorop: TaxonomieKeuze,
): TaxonomieAantal[] {
  const n = { rtti: 0, obit: 0, bloom: 0 };
  for (const e of toetsen) {
    const t = taxonomieVan(e);
    if (t && t !== 'geen' && !isPo(e) && !isTotalExam(e)) n[t]++;
  }
  return (['rtti', 'obit', 'bloom'] as const)
    .filter((t) => n[t])
    .map((taxonomie) => ({ taxonomie, n: n[taxonomie] }))
    .sort((a, b) => Number(b.taxonomie === voorop) - Number(a.taxonomie === voorop));
}

/** "Bloom (5) · RTTI (2)"; nothing to choose with one taxonomie. */
export const taxonomieWisselHtml = (
  aantallen: readonly TaxonomieAantal[],
  gekozen: TaxonomieMetNiveaus,
  noot = '',
): string =>
  aantallen.length < 2
    ? ''
    : wisselHtml(
        'taxonomie',
        'Taxonomie',
        'Taxonomie',
        aantallen.map(({ taxonomie, n }) => {
          const { naam } = TAXONOMIEEN[taxonomie];
          return {
            waarde: taxonomie,
            tekst: `${naam} (${n})`,
            titel: `${n} ${n === 1 ? 'toets' : 'toetsen'} met ${naam}`,
          };
        }),
        gekozen,
        noot,
      );

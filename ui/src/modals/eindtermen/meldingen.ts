// SPDX-License-Identifier: AGPL-3.0-or-later

// The badges of a list in words and by place (M5 decision 41).

import type { EindtermenMelding } from '../../domain/eindtermen';
import type { Blad } from '../../domain/eindtermen-lijst';
import { aantal, type EindtermenPagina } from './pagina';

type Deel = Pick<EindtermenPagina, 'catalogus' | 'stand' | 'bladen'>;

export const plekVan = (p: Deel, id: string): Blad | undefined => p.bladen.find((b) => b.id === id);

export interface VervaltProgramma {
  id: string;
  naam: string;
  tm: number;
  meldingen: EindtermenMelding[];
}

/** The programmes that end, each with the badges of its domeinen. */
export function programmasDieVervallen(p: Deel): VervaltProgramma[] {
  return p.catalogus.programmas.flatMap((x) => {
    const ids = new Set(x.domeinen.map((d) => d.id));
    const meldingen = p.stand.meldingen.filter(
      (m) => m.soort === 'vervalt' && m.onderwerp === null && ids.has(m.id),
    );
    return x.tm !== null && meldingen.length
      ? [{ id: x.id, naam: x.naam, tm: x.tm, meldingen }]
      : [];
  });
}

/** The text of the amber bar; null when there is nothing to handle. */
export function meldingTekst(p: Deel, vak: string): string | null {
  const nieuw = p.stand.meldingen.filter((m) => m.soort === 'nieuw').length;
  const weg = p.stand.meldingen.filter((m) => m.soort === 'vervalt' && m.onderwerp !== null).length;
  const parts = [
    ...(nieuw ? [aantal(nieuw, 'nieuw voorstel', 'nieuwe voorstellen')] : []),
    ...(weg ? [`${aantal(weg, 'onderwerp dat vervalt', 'onderwerpen die vervallen')}`] : []),
  ];
  const zinnen = [
    ...(parts.length ? [`${parts.join(' en ')} bij ${vak}.`] : []),
    ...programmasDieVervallen(p).map(
      (x) => `Het examenprogramma ${x.naam} vervalt na examenjaar ${x.tm}.`,
    ),
  ];
  if (!zinnen.length) return null;
  const vervalt = weg > 0 || zinnen.length > (parts.length ? 1 : 0);
  return [...zinnen, ...(vervalt ? ['Bestaande koppelingen blijven werken.'] : [])].join(' ');
}

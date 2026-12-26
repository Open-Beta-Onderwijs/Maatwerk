// SPDX-License-Identifier: AGPL-3.0-or-later

// Where an onderwerp or own domein is used, in words, and the question before it is removed (M5
// decisions 71, 118): in use it goes to the archive, else it is deleted.

import { confirmDialog } from '../../components/dialog';
import type { EindtermenGebruik, OnderwerpGebruik } from '../../domain/eindtermen';
import { live } from '../../domain/eindtermen-lijst';
import { aantal, type EindtermenPagina } from './pagina';

export const plaatsTekst = (x: OnderwerpGebruik['leerlijn'][number]): string =>
  [
    `Klas ${x.jaarlaag}`,
    `periode ${x.periodes.join('-')}`,
    ...(x.hoofdstuk ? [x.hoofdstuk] : []),
  ].join(' · ');

/** `8 vragen in 3 toetsen`. */
export const vragenTekst = (g: OnderwerpGebruik): string =>
  `${aantal(g.vragen, 'vraag', 'vragen')} in ${aantal(g.toetsen, 'toets', 'toetsen')}`;

function samen(g: OnderwerpGebruik): string {
  const parts = [
    ...(g.vragen ? [vragenTekst(g)] : []),
    ...(g.opdrachten ? [aantal(g.opdrachten, 'opdracht', 'opdrachten')] : []),
    ...(g.leerlijn.length
      ? [`${aantal(g.leerlijn.length, 'plek', 'plekken')} in de leerlijn`]
      : []),
  ];
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} en ${parts.at(-1)}` : parts.join('');
}

const ONBEKEND =
  'Niet alle toetsen en opdrachten konden worden gelezen. Daarom gaat het naar het archief: ' +
  'koppelingen die er zijn, blijven werken.';

/** What the question says; `ids` is the item with everything under it. */
function verwijderTekst(
  p: Pick<EindtermenPagina, 'lijst'>,
  gebruik: EindtermenGebruik,
  id: string,
): string {
  const o = p.lijst.onderwerpen.find((x) => x.id === id);
  const g = gebruik.perId[id];
  if (o) {
    if (g)
      return `Dit onderwerp is in gebruik: ${samen(g)}. Het gaat naar het archief. Bestaande koppelingen blijven werken, maar je kunt het niet meer kiezen.`;
    if (!gebruik.compleet) return ONBEKEND;
    return o.bron === undefined
      ? 'Dit onderwerp is nergens gebruikt en wordt helemaal verwijderd.'
      : 'Dit onderwerp is nergens gebruikt en wordt verwijderd. Via "Voorgestelde onderwerpen laden" kun je het later terughalen.';
  }
  const eigen = live(p.lijst.domeinen).find((d) => d.id === id);
  const plekken = [id, ...live(eigen?.subdomeinen).map((s) => s.id)];
  const eronder = live(p.lijst.onderwerpen).filter((x) => plekken.includes(x.onder));
  const wat = eigen ? 'domein' : 'subdomein';
  const mee = [
    ...(plekken.length > 1 ? [aantal(plekken.length - 1, 'subdomein', 'subdomeinen')] : []),
    ...(eronder.length ? [aantal(eronder.length, 'onderwerp', 'onderwerpen')] : []),
  ].join(' en ');
  const begin = mee ? `Dit ${wat} verdwijnt met ${mee}. ` : '';
  if (!gebruik.compleet) return begin + ONBEKEND;
  const used = [...plekken, ...eronder.map((x) => x.id)].filter((x) => gebruik.perId[x]);
  if (!used.length) return `${begin}Niets ervan is in gebruik: het wordt helemaal verwijderd.`;
  const namen = eronder.filter((x) => gebruik.perId[x.id]).map((x) => `"${x.naam}"`);
  const wie = namen.length
    ? ` (${namen.slice(0, 3).join(', ')}${namen.length > 3 ? ` en nog ${namen.length - 3}` : ''})`
    : '';
  return `${begin}Wat in gebruik is${wie}, gaat naar het archief: bestaande koppelingen blijven werken. De rest wordt verwijderd.`;
}

/** Asks, removes and says what happened; false when nothing was removed. */
export async function verwijder(
  p: EindtermenPagina,
  gebruik: () => Promise<EindtermenGebruik>,
  id: string,
  naam: string,
): Promise<boolean> {
  const tekst = verwijderTekst(p, await gebruik(), id);
  const ok = await confirmDialog(tekst, {
    title: `"${naam}" verwijderen?`,
    okLabel: 'Verwijderen',
    danger: true,
  });
  if (!ok) return false;
  const done = await p.actie({ soort: 'verwijder', id });
  return done !== null;
}

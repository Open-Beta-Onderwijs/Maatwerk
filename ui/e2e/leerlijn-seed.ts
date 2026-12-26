// SPDX-License-Identifier: AGPL-3.0-or-later

// The leerlijn of natuurkunde havo, on the lists of `eindtermenSeed`: hoofdstukken over one and two
// periodes, a block without one, whole and partly chosen (sub)domeinen, own onderwerpen, and
// enough that is not planned yet. TEACHER is the voorzitter.

import type { Page } from '@playwright/test';
import type { EindtermenLijst, Hoofdstuk, Leerlijn } from '../src/domain/eindtermen';
import { eindtermenSeed, itemVan, openEindtermen } from './eindtermen-seed';

export const LIJST = 'eindtermen/1023_havo.json';
export const PLAN = 'leerlijn/1023_havo_natuurkunde-havo.json';

/** The files; `hoofdstukken` instead of the plan below (an empty list: an empty plan). */
export async function leerlijnSeed(
  page: Page,
  {
    min,
    periodes = 4,
    hoofdstukken = PLANNING,
  }: { min?: string; periodes?: number; hoofdstukken?: (id: IdVan) => Hoofdstuk[] } = {},
): Promise<Record<string, unknown>> {
  const files = await eindtermenSeed(page, min);
  const lijst = files[LIJST] as EindtermenLijst;
  const id: IdVan = (x) => lijst.onderwerpen.find((o) => o.naam === x)?.id ?? itemVan(x);
  files[PLAN] = { ...(files[PLAN] as Leerlijn), hoofdstukken: hoofdstukken(id) };
  files['school.json'] = { ...(files['school.json'] as object), periodes };
  return files;
}

/** The id of an onderwerp by its name, or of a (sub)domein by its code. */
export type IdVan = (x: string) => string;

export const hs = (
  id: string,
  naam: string | null,
  jaarlaag: string,
  periodes: number[],
  items: string[],
): Hoofdstuk => ({ id, ...(naam === null ? {} : { naam }), jaarlaag, periodes, items });

const PLANNING = (id: IdVan): Hoofdstuk[] => [
  hs(
    'hs-1',
    'H1 Beweging',
    '4',
    [1],
    [id('Eenparige beweging'), id('Versnelde beweging en vrije val'), 'ow-e2'],
  ),
  hs(
    'hs-2',
    'H2 Krachten',
    '4',
    [2, 3],
    [id('Plaats-tijd- en snelheid-tijddiagrammen'), id('Soorten krachten'), 'ow-e1', 'ow-e4'],
  ),
  hs('hs-3', 'H3 Elektriciteit', '4', [4], [id('G1')]),
  hs('hs-4', null, '4', [1], [id('Grafieken en diagrammen')]),
  hs(
    'hs-5',
    'H4 Golven en materialen',
    '5',
    [1, 2],
    [id('B1'), id('Fasen en faseovergangen'), id('Soortelijke warmte')],
  ),
  hs('hs-6', 'H5 Energie', '5', [3], [id('C2'), id('Eenparige beweging'), 'ow-e1']),
  hs('hs-7', 'Examentraining', '5', [4], [id('C'), 'dom-1']),
];

export const openLeerlijn = (page: Page): Promise<void> => openEindtermen(page, 'leerlijn');

/** The windows of the page, on `leerlijnSeed`. */
export const LEERLIJN_VENSTERS: { naam: string; open(page: Page): Promise<void> }[] = [
  {
    naam: 'hoofdstuk',
    open: async (p) => {
      await p.getByRole('button', { name: 'Menu van H4 Golven en materialen' }).click();
      await p.getByRole('menuitem', { name: 'Bewerken' }).click();
    },
  },
  {
    naam: 'inplannen',
    open: (p) =>
      p
        .getByRole('region', { name: 'Nog niet ingepland' })
        .getByRole('button', { name: /Lenzen en beeldvorming/ })
        .click(),
  },
];

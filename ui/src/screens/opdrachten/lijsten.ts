// SPDX-License-Identifier: AGPL-3.0-or-later

// The lists and leerlijnen behind the onderwerpen on the tab Opdrachten (M5.8): read once until
// something changes, as the tab draws again after every tick in the filters.

import { sectieOf, vakkenOf } from '../../domain/vakken';
import { Store } from '../../store';
import { laadVoorOpdrachten, type OpdrachtStand } from '../../store/onderwerpen';
import type { OpdFields } from './card';

let gelezen: { key: string; stand: Promise<OpdrachtStand | null> } | null = null;

/** Null: no opdracht has an onderwerp, or the lists cannot be read. */
export function opdrachtLijsten(opdrachten: readonly OpdFields[]): Promise<OpdrachtStand | null> {
  const linked = opdrachten.filter((o) => o.onderwerpen?.length);
  if (!linked.length) return Promise.resolve(null);
  // The admin reads every list, the others those of their own sectie.
  const sectie = Store.isAdminActive() ? '' : (Store.getActiveSubject() ?? '');
  const hun = new Set(linked.flatMap((o) => o.vakken ?? []));
  const vakken = sectie
    ? vakkenOf(sectie).flatMap(([key]) => (hun.has(key) ? [key] : []))
    : [...hun].filter((vak) => sectieOf(vak));
  const key = JSON.stringify([
    Store.generation(),
    Store.getActiveUser()?.id,
    sectie,
    vakken,
    linked.map((o) => o.id),
  ]);
  if (gelezen?.key !== key) {
    const vraag = { sectie, vakken, schoolsoorten: [], jaarlagen: [] };
    const stand = laadVoorOpdrachten(vraag, linked).catch((e: unknown) => {
      console.warn('[opdrachten] onderwerpen not read:', e);
      if (gelezen?.stand === stand) gelezen = null;
      return null;
    });
    gelezen = { key, stand };
  }
  return gelezen.stand;
}

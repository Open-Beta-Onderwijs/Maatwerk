// SPDX-License-Identifier: AGPL-3.0-or-later

// The lists and leerlijnen behind the onderwerpen on the tab Opdrachten (M5.8): read once until
// something changes, as the tab draws again after every tick in the filters.

import { sectieOf, vakkenOf, vakSchool } from '../../domain/vakken';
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
  // Not `Store.generation`: that grows with every score too, and these are many files (review M5.8 m4).
  // A new name in a list of another sectie is not reported to a teacher: it shows after the next change.
  const key = JSON.stringify([
    Store.lijstVersie(),
    Store.getConfigSync().activeYear,
    vakken.map((vak) => vakSchool().vakken?.[vak]),
    Store.getActiveUser()?.id,
    sectie,
    vakken,
    linked.map((o) => [o.id, o.onderwerpen]),
  ]);
  if (gelezen?.key !== key) {
    const vraag = { sectie, vakken, schoolsoorten: [], jaarlagen: [] };
    const opnieuw = () => {
      if (gelezen?.stand === stand) gelezen = null;
    };
    const stand: Promise<OpdrachtStand | null> = laadVoorOpdrachten(vraag, linked).then(
      (s) => {
        // A list that did not open now may open the next time.
        if (!s.compleet) opnieuw();
        return s;
      },
      (e: unknown) => {
        console.warn('[opdrachten] onderwerpen not read:', e);
        opnieuw();
        return null;
      },
    );
    gelezen = { key, stand };
  }
  return gelezen.stand;
}

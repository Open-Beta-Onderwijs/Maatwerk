// SPDX-License-Identifier: AGPL-3.0-or-later

// The onderwerpen of an opdracht (step M5.8; M5 decisions 45, 50, 53): what its ids are called,
// also those of another sectie, whose lists stay closed to a teacher, and what the tab Opdrachten
// filters on.

import { compareNames } from './ids';
import { type Koppeling, koppelingNaam, type Onderwerpen, periodesVan } from './onderwerp-keuze';
import type { Opdracht } from './types';

export interface OpdrachtKoppeling extends Koppeling {
  /** Not in the lists that this user can open, but it has a name: of another sectie. */
  elders: boolean;
}

/** Names of ids that the own lists do not have (`onderwerp_namen`). */
export type Namen = ReadonlyMap<string, string>;

/** What an opdracht has: a pair of both lists once, and of another sectie a name once. */
export function opdrachtKoppelingen(
  onderwerpen: Onderwerpen,
  ids: readonly string[],
  namen: Namen,
): OpdrachtKoppeling[] {
  const uit: OpdrachtKoppeling[] = [];
  for (const k of onderwerpen.koppelingen(ids)) {
    const naam = k.onbekend ? namen.get(k.sleutel) : undefined;
    if (naam === undefined) {
      uit.push({ ...k, elders: false });
      continue;
    }
    const al = uit.find((x) => x.elders && x.naam === naam);
    if (al) al.ids.push(...k.ids);
    else uit.push({ ...k, sleutel: `elders:${naam}`, naam, onbekend: false, elders: true });
  }
  return uit;
}

export const ONBEKEND_ONDERWERP = '__onbekend__';

/** What an opdracht is found by in the filter Onderwerp. */
export const filterSleutel = (k: OpdrachtKoppeling): string =>
  k.onbekend ? ONBEKEND_ONDERWERP : k.sleutel;

/** The options of the filter Onderwerp: what these opdrachten have, by code and name. */
export function onderwerpOpties(
  koppelingen: Iterable<readonly OpdrachtKoppeling[]>,
): { id: string; naam: string }[] {
  const uit = new Map<string, string>();
  for (const lijst of koppelingen)
    for (const k of lijst)
      uit.set(filterSleutel(k), koppelingNaam(k.onbekend ? { ...k, code: '' } : k));
  // What has no code (another sectie) after what has one, the unknown ones last.
  return [...uit]
    .map(([id, naam]) => ({ id, naam }))
    .sort(
      (a, b) =>
        Number(a.id === ONBEKEND_ONDERWERP) - Number(b.id === ONBEKEND_ONDERWERP) ||
        Number(a.id.startsWith('elders:')) - Number(b.id.startsWith('elders:')) ||
        compareNames(
          a.naam.replace(/^heel (sub)?domein /, ''),
          b.naam.replace(/^heel (sub)?domein /, ''),
        ),
    );
}

/**
 * The periodes in which the leerlijn has an onderwerp of the opdracht, in its own schoolsoorten and
 * jaarlagen as far as the filters (`aan`) let them through; an opdracht without any is for all.
 */
export function opdrachtPeriodes(
  onderwerpen: Onderwerpen,
  o: Pick<Opdracht, 'onderwerpen' | 'schoolsoort' | 'jaarlagen'>,
  aan: { schoolsoorten: ReadonlySet<string>; jaarlagen: ReadonlySet<string> } | null,
): ReadonlySet<number> {
  if (!o.onderwerpen?.length) return new Set();
  const soorten = o.schoolsoort ?? [];
  const jaarlagen = (o.jaarlagen ?? []).map(String);
  return periodesVan(onderwerpen.vakken, o.onderwerpen, {
    soort: (s) => (!aan || aan.schoolsoorten.has(s)) && (!soorten.length || soorten.includes(s)),
    jaarlaag: (j) => (!aan || aan.jaarlagen.has(j)) && (!jaarlagen.length || jaarlagen.includes(j)),
  });
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// Which schoolsoorten can be together in one class (M6 decision 52), and when a toets can have two
// marks (decision 68). Mirrored from `maatwerk-core::beoordeling::mix`; mix.test.ts reads the cases
// of the Rust test, so the two cannot come apart unseen.

import type { Niveau } from './types';

/** The levels from low to high; vmbo-gl and -tl are one, and so are vwo and gymnasium. */
const LAGEN = ['bb', 'kb', 'gltl', 'havo', 'vwo'] as const;
type Laag = (typeof LAGEN)[number];

const LAAG: Readonly<Record<string, Laag>> = {
  'Vmbo-bb': 'bb',
  'Vmbo-kb': 'kb',
  'Vmbo-gl': 'gltl',
  'Vmbo-tl': 'gltl',
  Havo: 'havo',
  Vwo: 'vwo',
  Gymnasium: 'vwo',
};

const niveauVan = (laag: Laag): Niveau => (laag === 'havo' || laag === 'vwo' ? laag : 'vmbo');

/** Without the own schoolsoorten: these have no level. */
function lagenVan(schoolsoorten: readonly string[]): Laag[] {
  const er = new Set(schoolsoorten.map((s) => LAAG[s]));
  return LAGEN.filter((l) => er.has(l));
}

const klas = (jaarlaag: unknown): number => {
  const tekst = String(jaarlaag ?? '').trim();
  return /^\d+$/.test(tekst) ? Number(tekst) : Infinity;
};

/** Whether a class of this jaarlaag may have these schoolsoorten together. */
export function mixMag(schoolsoorten: readonly string[], jaarlaag: unknown): boolean {
  const lagen = lagenVan(schoolsoorten);
  if (lagen.length < 2) return true;
  if (lagen.length > 2) return false;
  const [laag, hoog] = lagen as [Laag, Laag];
  if (hoog === 'vwo') return laag === 'havo' && klas(jaarlaag) <= 3;
  if (hoog === 'havo') return klas(jaarlaag) <= 2;
  return LAGEN.indexOf(hoog) - LAGEN.indexOf(laag) === 1;
}

/** The two marks that a toets with these schoolsoorten can have, the lower first; null: only one. */
export function tweeCijfers(
  schoolsoorten: readonly string[],
  jaarlaag: unknown,
): [Niveau, Niveau] | null {
  const [laag, hoog] = lagenVan(schoolsoorten).map(niveauVan);
  if (!laag || !hoog || laag === hoog || !mixMag(schoolsoorten, jaarlaag)) return null;
  return [laag, hoog];
}

interface Klas {
  schoolsoort?: readonly string[];
  jaarlaag?: unknown;
}

/**
 * Whether Groep toevoegen or Groep bewerken refuses the levels of a class: only a mix that is new.
 * A class that has it already is never refused (decision 92).
 */
export function mixGeweigerd(was: Klas | null, wordt: Klas): boolean {
  if (mixMag(wordt.schoolsoort ?? [], wordt.jaarlaag)) return false;
  const zelfde =
    was !== null &&
    String(was.jaarlaag) === String(wordt.jaarlaag) &&
    lagenVan(was.schoolsoort ?? []).join() === lagenVan(wordt.schoolsoort ?? []).join();
  return !zelfde;
}

/** Why it is refused, and which mixes there are. */
export function mixTekst({ schoolsoort = [], jaarlaag }: Klas): string {
  const samen = `${schoolsoort.slice(0, -1).join(', ')} en ${schoolsoort.at(-1)}`;
  return (
    `${samen} kunnen in leerjaar ${jaarlaag} niet samen in één groep. Wel samen kunnen: ` +
    'vmbo en havo tot en met leerjaar 2, havo en vwo tot en met leerjaar 3, en in elk leerjaar ' +
    'vmbo-bb met vmbo-kb, en vmbo-kb met vmbo-gl en vmbo-tl. ' +
    'Vwo en gymnasium tellen als één niveau, net als vmbo-gl en vmbo-tl.'
  );
}

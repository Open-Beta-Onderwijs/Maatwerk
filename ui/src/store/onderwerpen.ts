// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The lists and leerlijnen that an exam can take its onderwerpen from (step M5.8), and the names of
 * the ids that it has. A list that does not open costs its choices and names, never the links.
 */

import { userMessage } from '../bridge/errors';
import { lijstVan } from '../domain/eindtermen-lijst';
import { planVan } from '../domain/leerlijn';
import {
  type KeuzeBron,
  keuzeVakken,
  type NaamBron,
  Onderwerpen,
  programmaVan,
} from '../domain/onderwerp-keuze';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import { vakkenInJaarlaag, vakkenOf, vakSchool } from '../domain/vakken';

export interface OnderwerpVraag {
  sectie: string;
  /** Empty: every vak of the sectie in the jaarlaag. */
  vakken: readonly string[];
  schoolsoorten: readonly string[];
  jaarlaag: string;
  schooljaar: string;
}

/** Where an exam takes its onderwerpen from. */
export interface OnderwerpStand {
  onderwerpen: Onderwerpen;
  /** Per list that did not open. */
  fouten: { vak: string; soort: string; tekst: string }[];
  /** False: a list did not open, so what has no name may be in there. */
  compleet: boolean;
}

/** The vakken of an exam that names none: those of its jaarlaag, else of the sectie. */
function vakkenVan({ sectie, vakken, jaarlaag }: OnderwerpVraag): string[] {
  if (vakken.length) return [...vakken];
  const hier = vakkenInJaarlaag(sectie, jaarlaag);
  return (hier.length ? hier : vakkenOf(sectie)).map(([key]) => key);
}

const soortenVan = (vak: string): readonly string[] =>
  vakSchool().vakken?.[vak]?.schoolsoorten ?? [];

interface Plek {
  vak: string;
  schoolsoort: string;
}

async function laadNamen({ vak, schoolsoort }: Plek, schooljaar: string) {
  const vraag = { vak, schoolsoort, schooljaar };
  const [stand, catalogus] = await Promise.all([
    window.maatwerk.eindtermenLijst(vraag),
    window.maatwerk.eindtermenCatalogus(vraag),
  ]);
  return { id: stand.id, catalogus, lijst: lijstVan(stand), nummers: stand.nummers };
}

async function laadBron(plek: Plek, v: OnderwerpVraag): Promise<KeuzeBron & { id: string }> {
  const namen = await laadNamen(plek, v.schooljaar);
  const programma = programmaVan(namen.catalogus, v.jaarlaag);
  const leerlijn = await window.maatwerk.leerlijnLijst(
    { ...plek, schooljaar: v.schooljaar },
    programma,
  );
  const plan = planVan(leerlijn, programma);
  return { ...namen, vak: plek.vak, soorten: [plek.schoolsoort], programma, plan };
}

/** `ids`: what the questions have, so that each gets its name. */
export async function laadOnderwerpen(
  v: OnderwerpVraag,
  ids: readonly string[],
): Promise<OnderwerpStand> {
  const vakken = vakkenVan(v);
  const plekken = vakken.flatMap((vak) => {
    const van = SCHOOLSOORTEN.filter((s) => v.schoolsoorten.includes(s));
    const hier = van.filter((s) => soortenVan(vak).includes(s));
    return (hier.length ? hier : van).map((schoolsoort): Plek => ({ vak, schoolsoort }));
  });
  const gelezen = await Promise.allSettled(plekken.map((p) => laadBron(p, v)));
  // Vwo and gymnasium share a list, as gl and tl can.
  const bronnen = new Map<string, KeuzeBron & { id: string }>();
  const fouten: OnderwerpStand['fouten'] = [];
  gelezen.forEach((r, i) => {
    const { vak, schoolsoort } = plekken[i]!;
    if (r.status === 'rejected')
      fouten.push({ vak, soort: schoolsoort, tekst: userMessage(r.reason) });
    else {
      const al = bronnen.get(r.value.id);
      bronnen.set(r.value.id, al ? { ...al, soorten: [...al.soorten, schoolsoort] } : r.value);
    }
  });
  const alles = keuzeVakken([...bronnen.values()]);
  const eerst = new Onderwerpen(alles);
  if (ids.every((id) => eerst.kent(id)))
    return { onderwerpen: eerst, fouten, compleet: !fouten.length };

  // A link from when the exam had another vak, or that was copied: the other lists of the sectie.
  const elders = [...new Set([...vakken, ...vakkenOf(v.sectie).map(([key]) => key)])]
    .flatMap((vak) => soortenVan(vak).map((schoolsoort): Plek => ({ vak, schoolsoort })))
    .filter((p) => !plekken.some((x) => x.vak === p.vak && x.schoolsoort === p.schoolsoort));
  const namen = await Promise.allSettled(elders.map((p) => laadNamen(p, v.schooljaar)));
  const goed = namen.flatMap((r): NaamBron[] => (r.status === 'fulfilled' ? [r.value] : []));
  return {
    onderwerpen: new Onderwerpen(alles, ...goed),
    fouten,
    compleet: !fouten.length && goed.length === namen.length,
  };
}

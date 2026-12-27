// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The lists and leerlijnen that an exam or opdracht can take its onderwerpen from (step M5.8), and
 * the names of the ids that it has. A list that does not open costs its choices and names, never the links.
 */

import { userMessage } from '../bridge/errors';
import { lijstVan } from '../domain/eindtermen-lijst';
import { planVan } from '../domain/leerlijn';
import { type KeuzeBron, keuzeVakken, Onderwerpen, programmaVan } from '../domain/onderwerp-keuze';
import type { Namen } from '../domain/opdracht-onderwerpen';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import type { Exam } from '../domain/types';
import { examVakken, vakkenInJaarlaag, vakkenOf, vakSchool } from '../domain/vakken';
import { getConfigSync } from './session';

export interface OnderwerpVraag {
  sectie: string;
  /** Empty: every vak of the sectie in the jaarlaag. */
  vakken: readonly string[];
  schoolsoorten: readonly string[];
  /** One for an exam; an opdracht can have several. */
  jaarlagen: readonly string[];
  schooljaar: string;
  /** Without what the leerlijn has when: that file is not read, and cannot fail. */
  zonderLeerlijn?: boolean;
}

/** Where an exam or opdracht takes its onderwerpen from. */
export interface OnderwerpStand {
  onderwerpen: Onderwerpen;
  /** Per list that did not open. */
  fouten: { vak: string; soort: string; tekst: string }[];
  /** False: a list did not open, so what has no name may be in there. */
  compleet: boolean;
}

export interface OpdrachtStand extends OnderwerpStand {
  /** What the ids are called that these lists do not have: of another sectie. */
  namen: Namen;
}

/** The vakken when none is named: those of the jaarlagen, else of the sectie. */
function vakkenVan({ sectie, vakken, jaarlagen }: OnderwerpVraag): string[] {
  if (vakken.length) return [...vakken];
  const hier = new Set(jaarlagen.flatMap((j) => vakkenInJaarlaag(sectie, j).map(([key]) => key)));
  const alle = vakkenOf(sectie).map(([key]) => key);
  return hier.size ? alle.filter((key) => hier.has(key)) : alle;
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

/** The list of a plek, once per programme that the jaarlagen have. */
async function laadBronnen(
  plek: Plek,
  v: OnderwerpVraag,
  lees: typeof laadNamen,
): Promise<(KeuzeBron & { id: string })[]> {
  const namen = await lees(plek, v.schooljaar);
  const per = new Map<string | null, string[]>();
  for (const j of v.jaarlagen) {
    const programma = programmaVan(namen.catalogus, j);
    per.set(programma, [...(per.get(programma) ?? []), j]);
  }
  return Promise.all(
    [...per].map(async ([programma, jaarlagen]) => {
      const vraag = { ...plek, schooljaar: v.schooljaar };
      const plan = v.zonderLeerlijn
        ? { hoofdstukken: [] }
        : planVan(await window.maatwerk.leerlijnLijst(vraag, programma), programma);
      return { ...namen, vak: plek.vak, soorten: [plek.schoolsoort], jaarlagen, programma, plan };
    }),
  );
}

/** `ids`: what the questions or the opdracht have, so that each gets its name. */
export async function laadOnderwerpen(
  v: OnderwerpVraag,
  ids: readonly string[],
  lees = laadNamen,
): Promise<OnderwerpStand> {
  const vakken = vakkenVan(v);
  const plekken = vakken.flatMap((vak) => {
    const van = SCHOOLSOORTEN.filter((s) => v.schoolsoorten.includes(s));
    const hier = van.filter((s) => soortenVan(vak).includes(s));
    return (hier.length ? hier : van).map((schoolsoort): Plek => ({ vak, schoolsoort }));
  });
  const gelezen = await Promise.allSettled(plekken.map((p) => laadBronnen(p, v, lees)));
  // Vwo and gymnasium share a list, as gl and tl can.
  const bronnen = new Map<string, KeuzeBron & { id: string }>();
  const fouten: OnderwerpStand['fouten'] = [];
  gelezen.forEach((r, i) => {
    const { vak, schoolsoort } = plekken[i]!;
    if (r.status === 'rejected')
      fouten.push({ vak, soort: schoolsoort, tekst: userMessage(r.reason) });
    else
      for (const b of r.value) {
        const key = `${b.id} ${b.programma ?? ''}`;
        const al = bronnen.get(key);
        bronnen.set(key, al ? { ...al, soorten: [...al.soorten, schoolsoort] } : b);
      }
  });
  const alles = keuzeVakken([...bronnen.values()]);
  const eerst = new Onderwerpen(alles);
  if (ids.every((id) => eerst.kent(id)))
    return { onderwerpen: eerst, fouten, compleet: !fouten.length };

  // A link from when it had another vak, or that was copied: the other lists of the sectie.
  const elders = [...new Set([...vakken, ...vakkenOf(v.sectie).map(([key]) => key)])]
    .flatMap((vak) => soortenVan(vak).map((schoolsoort): Plek => ({ vak, schoolsoort })))
    .filter((p) => !plekken.some((x) => x.vak === p.vak && x.schoolsoort === p.schoolsoort));
  const namen = await Promise.allSettled(
    elders.map(async (p) => ({ ...(await lees(p, v.schooljaar)), ...p })),
  );
  const goed = namen.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  return {
    onderwerpen: new Onderwerpen(
      alles,
      ...goed.flatMap(({ schoolsoort, ...b }): KeuzeBron[] =>
        [...new Set(v.jaarlagen.map((j) => programmaVan(b.catalogus, j)))].map((programma) => ({
          ...b,
          soorten: [schoolsoort],
          jaarlagen: [],
          programma,
          plan: { hoofdstukken: [] },
        })),
      ),
    ),
    fouten,
    compleet: !fouten.length && goed.length === namen.length,
  };
}

/**
 * The lists of each exam, with the names of what its questions have; without the leerlijn, which the
 * results do not use. Each list is read once, and exams with the same lists share their stand.
 */
export async function laadVoorToetsen(
  toetsen: readonly { exam: Exam; year: string }[],
): Promise<OnderwerpStand[]> {
  const gelezen = new Map<string, ReturnType<typeof laadNamen>>();
  const lees: typeof laadNamen = (plek, schooljaar) => {
    const key = JSON.stringify([plek.vak, plek.schoolsoort, schooljaar]);
    const al = gelezen.get(key) ?? laadNamen(plek, schooljaar);
    gelezen.set(key, al);
    return al;
  };
  const vragen = toetsen.map(({ exam, year }): OnderwerpVraag => ({
    sectie: exam.subject ?? '',
    vakken: examVakken(exam),
    schoolsoorten: exam.schoolsoort?.length ? exam.schoolsoort : SCHOOLSOORTEN,
    jaarlagen: [String(exam.jaarlaag ?? '')],
    schooljaar: year,
    zonderLeerlijn: true,
  }));
  const keys = vragen.map((v) => JSON.stringify(v));
  const standen = new Map<string, Promise<OnderwerpStand>>();
  keys.forEach((key, i) => {
    if (standen.has(key)) return;
    const ids = toetsen
      .filter((_, j) => keys[j] === key)
      .flatMap(({ exam }) => exam.questions.flatMap((q) => q.onderwerpen ?? []));
    standen.set(key, laadOnderwerpen(vragen[i]!, ids, lees));
  });
  return Promise.all(keys.map((key) => standen.get(key)!));
}

const JAARLAGEN = ['1', '2', '3', '4', '5', '6'];

/**
 * The same for opdrachten: a schoolsoort or jaarlaag that is not chosen does not narrow the lists,
 * and `opdrachten` (as stored) give the names of what another sectie linked to them.
 */
export async function laadVoorOpdrachten(
  v: Omit<OnderwerpVraag, 'schooljaar'>,
  opdrachten: readonly { id: string; onderwerpen?: string[] }[],
  ids: readonly string[] = opdrachten.flatMap((o) => o.onderwerpen ?? []),
): Promise<OpdrachtStand> {
  const stand = await laadOnderwerpen(
    {
      ...v,
      schoolsoorten: v.schoolsoorten.length ? v.schoolsoorten : SCHOOLSOORTEN,
      jaarlagen: v.jaarlagen.length ? v.jaarlagen : JAARLAGEN,
      schooljaar: getConfigSync().activeYear,
    },
    ids,
  );
  const vreemd = opdrachten.filter((o) => o.onderwerpen?.some((id) => !stand.onderwerpen.kent(id)));
  // Without the names they are unknown, and stay.
  const namen = vreemd.length
    ? await window.maatwerk.onderwerpNamen(vreemd.map((o) => o.id)).catch(() => [])
    : [];
  return {
    ...stand,
    namen: new Map(namen.flatMap((o) => o.onderwerpen.map((x) => [x.id, x.naam] as const))),
  };
}

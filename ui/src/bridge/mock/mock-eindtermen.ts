// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's copy of `maatwerk_core::eindtermen` (M5.4): what the commands of Instellingen ›
// Eindtermen and Doorlopende leerlijn give back, on the mock's files. The core is the source and
// its tests are the spec. Not mirrored: the check of a file's own structure before a write
// (`bestand::check_write`) and the fail-closed paths of unreadable files.

import type {
  CatalogusDomein,
  EigenDomein,
  EindtermenActie,
  EindtermenCatalogus,
  EindtermenGebruik,
  OnderwerpPlekken,
  EindtermenGewijzigd,
  EindtermenLijst,
  EindtermenMelding,
  EindtermenVraag,
  Leerlijn,
  LeerlijnStand,
  LijstStand,
  Onderwerp,
  OnderwerpGebruik,
  OpdrachtOnderwerpen,
  Suggestie,
} from '../../domain/eindtermen';
import { strList } from '../../domain/rights';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import type { Vak } from '../../domain/types';
import { opaqueId } from '../../domain/v2';
import { lastJaarlaag } from '../../domain/vak-catalogue';
import type { VakSchool } from '../../domain/vakken';
import { backendError } from '../errors';
import type { LockFiles } from './mock-locks';

/** `bestand::MIN_APP_VERSION`. */
export const EINDTERMEN_MIN_APP_VERSION = '1.5.0';

const invalid = (message: string) => backendError('invalid_argument', message);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

// ── The shipped catalogue (`catalogue.rs`, `onderwerpen.rs`) ──────────────────────────────────

interface RawItem {
  id: string;
  code: string;
  naam: string;
  keuze?: boolean;
  soorten?: string[] | null;
  examen?: unknown;
  subdomeinen?: RawItem[];
  eindtermen?: {
    id: string;
    code: string | null;
    tekst: string;
    soorten?: string[] | null;
    examen?: unknown;
  }[];
}
interface Programma {
  id: string;
  naam: string;
  vakcodes: string[];
  soorten: string[];
  vanaf: number | null;
  tm: number | null;
  domeinen: RawItem[];
}
interface Item {
  programma: Programma;
  naam: string;
  ouder: string | null;
  heeftSubdomeinen: boolean;
}

interface Kennis {
  programmas: Programma[];
  items: Map<string, Item>;
  vermelding: string;
  suggesties: (programma: string) => Suggestie[];
}

let kennis: Promise<Kennis> | null = null;

/** The files are large (1 MB): read when a test or screen first asks. */
export function eindtermenKennis(): Promise<Kennis> {
  return (kennis ??= load());
}

async function load(): Promise<Kennis> {
  const [p, o] = await Promise.all([
    import('../../../../crates/maatwerk-core/assets/eindtermen/programmas.json'),
    import('../../../../crates/maatwerk-core/assets/eindtermen/onderwerpen.json'),
  ]);
  const programmas = p.default.programmas as unknown as Programma[];
  const items = new Map<string, Item>();
  for (const programma of programmas) {
    const add = (d: RawItem, ouder: string | null) =>
      items.set(d.id, {
        programma,
        naam: d.naam,
        ouder,
        heeftSubdomeinen: !!d.subdomeinen?.length,
      });
    for (const d of programma.domeinen) {
      add(d, null);
      for (const s of d.subdomeinen ?? []) add(s, d.id);
    }
  }
  const lijsten = o.default.lijsten as { programma: string; onderwerpen: Suggestie[] }[];
  return {
    programmas,
    items,
    vermelding: o.default.bron.vermelding,
    suggesties: (id) => lijsten.find((l) => l.programma === id)?.onderwerpen ?? [],
  };
}

const COLUMN: Partial<Record<string, string>> = {
  Havo: 'havo',
  Vwo: 'vwo',
  Gymnasium: 'vwo',
  'Vmbo-bb': 'bb',
  'Vmbo-kb': 'kb',
  'Vmbo-gl': 'gl',
  'Vmbo-tl': 'tl',
};

const isSchoolsoort = (s: string): boolean => (SCHOOLSOORTEN as readonly string[]).includes(s);

const codeOf = (codes: Vak['codes'], column: string): string | undefined =>
  column === 'havo' || column === 'vwo' ? codes?.havoVwo : codes?.vmbo;

function examenjaar(schooljaar: string, jaarlaag: string, schoolsoort: string): number | null {
  const [, from, to] = /^(\d+)-(\d+)$/.exec(schooljaar) ?? [];
  const last = lastJaarlaag(schoolsoort);
  const j = Number(jaarlaag);
  if (!isSchoolsoort(schoolsoort) || Number(from) + 1 !== Number(to)) return null;
  return j >= 1 && j <= last ? Number(to) + last - j : null;
}

type Examen = CatalogusDomein['examen'];
const examenOf = (e: unknown, column: string): Examen =>
  ((typeof e === 'string' ? e : obj(e)[column]) as Examen | undefined) ?? null;
const isFor = (soorten: string[] | null | undefined, column: string): boolean =>
  !soorten || soorten.includes(column);

const domeinenFor = (list: RawItem[], column: string): CatalogusDomein[] =>
  list
    .filter((d) => isFor(d.soorten, column))
    .map((d) => ({
      id: d.id,
      code: d.code,
      naam: d.naam,
      keuze: d.keuze ?? false,
      examen: examenOf(d.examen, column),
      subdomeinen: domeinenFor(d.subdomeinen ?? [], column),
      eindtermen: (d.eindtermen ?? [])
        .filter((e) => isFor(e.soorten, column))
        .map((e) => ({
          id: e.id,
          code: e.code,
          tekst: e.tekst,
          examen: examenOf(e.examen, column),
        })),
    }));

function domeinen(p: Programma, schoolsoort: string): CatalogusDomein[] {
  const column = COLUMN[schoolsoort];
  return column && p.soorten.includes(column) ? domeinenFor(p.domeinen, column) : [];
}

function programmaOfLaatste(
  k: Kennis,
  codes: Vak['codes'],
  schoolsoort: string,
  jaar: number,
): Programma | null {
  const column = COLUMN[schoolsoort] ?? '';
  const code = codeOf(codes, column);
  const van = k.programmas.filter(
    (p) => !!code && p.vakcodes.includes(code) && p.soorten.includes(column),
  );
  const now = van.find((p) => (p.vanaf ?? jaar) <= jaar && (p.tm ?? jaar) >= jaar);
  const past = van.filter((p) => p.tm !== null && p.tm < jaar);
  return now ?? past.sort((a, b) => b.tm! - a.tm!)[0] ?? null;
}

// ── Which file (`bestand.rs`) ─────────────────────────────────────────────────────────────────

const lijstPath = (id: string): string => `eindtermen/${id}.json`;
const leerlijnPath = (id: string): string => `leerlijn/${id}.json`;

/** As `gedeelde_leerlijn`: it can be there before the list. */
const gedeeldeLeerlijn = (files: LockFiles, vak: string): boolean =>
  files
    .dir('leerlijn')
    .some(
      ({ name, data }) =>
        name.startsWith(`${vak}_vmbo-gl_`) && strList(obj(data).schoolsoorten).includes('Vmbo-tl'),
    );

/** As `soort_van`: the soort in the file name, with the schoolsoorten of a new file. */
function soortVan(
  k: Kennis,
  files: LockFiles,
  vak: string,
  codes: Vak['codes'],
  v: Pick<EindtermenVraag, 'schoolsoort' | 'schooljaar'>,
): [soort: string, schoolsoorten: string[]] {
  if (!isSchoolsoort(v.schoolsoort)) throw invalid(`Onbekende schoolsoort ${v.schoolsoort}.`);
  if (v.schoolsoort === 'Vwo' || v.schoolsoort === 'Gymnasium')
    return ['vwo', ['Vwo', 'Gymnasium']];
  const own: [string, string[]] = [v.schoolsoort.toLowerCase(), [v.schoolsoort]];
  if (v.schoolsoort !== 'Vmbo-gl' && v.schoolsoort !== 'Vmbo-tl') return own;
  const gl = files.json(lijstPath(`${vak}_vmbo-gl`));
  let shared: boolean;
  if (files.json(lijstPath(`${vak}_vmbo-tl`)) !== null) shared = false;
  else if (gl !== null) shared = strList(obj(gl).schoolsoorten).includes('Vmbo-tl');
  else
    shared =
      gedeeldeLeerlijn(files, vak) ||
      ['1', '2', '3', '4'].every((j) => {
        const jaar = examenjaar(v.schooljaar, j, 'Vmbo-gl');
        if (jaar === null) return true;
        const a = programmaOfLaatste(k, codes, 'Vmbo-gl', jaar);
        const b = programmaOfLaatste(k, codes, 'Vmbo-tl', jaar);
        if (!a || !b) return a === b;
        const of = (p: Programma, s: string) => JSON.stringify(domeinen(p, s));
        return a.id === b.id && of(a, 'Vmbo-gl') === of(b, 'Vmbo-tl');
      });
  return shared ? ['vmbo-gl', ['Vmbo-gl', 'Vmbo-tl']] : own;
}

/** As `wijzig::Context`. */
interface Context {
  id: string;
  vak: string;
  codes: Vak['codes'];
  schoolsoorten: string[];
  programmas: [Programma, jaarlagen: string[]][];
  /** Whether a suggestion holds for one of the cohorts. */
  geldt: (s: Suggestie) => boolean;
}

function contextOf(k: Kennis, files: LockFiles, v: EindtermenVraag): Context {
  const vak = (obj(files.json('school.json')) as VakSchool).vakken?.[v.vak];
  if (!vak) throw invalid(`Vak ${v.vak} bestaat niet.`);
  const [soort, schoolsoorten] = soortVan(k, files, v.vak, vak.codes, v);
  const cohorts = [...vak.jaarlagen]
    .sort()
    .reverse()
    .flatMap((j) => {
      const jaar = examenjaar(v.schooljaar, j, v.schoolsoort);
      return jaar === null ? [] : [[j, jaar] as const];
    });
  const programmas: Context['programmas'] = [];
  for (const [j, jaar] of cohorts) {
    const p = programmaOfLaatste(k, vak.codes, v.schoolsoort, jaar);
    const known = programmas.find(([x]) => x === p);
    if (known) known[1].unshift(j);
    else if (p) programmas.push([p, [j]]);
  }
  const jaren = cohorts.map(([, jaar]) => jaar);
  const eerste = jaren.length ? Math.min(...jaren) : 0;
  const laatste = jaren.length ? Math.max(...jaren) : Infinity;
  return {
    id: `${v.vak}_${soort}`,
    vak: v.vak,
    codes: vak.codes,
    schoolsoorten,
    programmas,
    geldt: (s) => (s.vanaf ?? 0) <= laatste && (s.tm ?? Infinity) >= eerste,
  };
}

const leeg = (c: Pick<Context, 'id' | 'vak' | 'schoolsoorten'>): EindtermenLijst => ({
  id: c.id,
  vak: c.vak,
  schoolsoorten: c.schoolsoorten,
  domeinen: [],
  onderwerpen: [],
});

const lijstOf = (v: unknown): EindtermenLijst => {
  const l = structuredClone(v) as EindtermenLijst;
  return { ...l, domeinen: l.domeinen ?? [], onderwerpen: l.onderwerpen ?? [] };
};

const loadLijst = (files: LockFiles, id: string): EindtermenLijst | null => {
  const v = files.json(lijstPath(id));
  return v === null ? null : lijstOf(v);
};

const eigenItems = (l: EindtermenLijst): EigenDomein[] =>
  l.domeinen.flatMap((d) => [d, ...(d.subdomeinen ?? [])]);
const idsOf = (l: EindtermenLijst): string[] => [
  ...eigenItems(l).map((d) => d.id),
  ...l.onderwerpen.map((o) => o.id),
];
const naamVan = (l: EindtermenLijst, id: string): string | undefined =>
  (l.onderwerpen.find((o) => o.id === id) ?? eigenItems(l).find((d) => d.id === id))?.naam;
const sleutel = (x: { id: string; herkomst?: string }): string => x.herkomst ?? x.id;
const live = <T extends { archief?: boolean }>(list: readonly T[] | undefined): T[] =>
  (list ?? []).filter((x) => !x.archief);

// ── What the screens ask (`wijzig.rs`, `nummers.rs`, `badges.rs`, `leerlijn.rs`) ───────────────

export function catalogus(k: Kennis, files: LockFiles, v: EindtermenVraag): EindtermenCatalogus {
  const c = contextOf(k, files, v);
  return {
    programmas: c.programmas.map(([p, jaarlagen]) => ({
      id: p.id,
      naam: p.naam,
      tm: p.tm,
      jaarlagen,
      domeinen: domeinen(p, v.schoolsoort),
      suggesties: k.suggesties(p.id).filter(c.geldt),
    })),
    vermelding: k.vermelding,
  };
}

function nummers(l: EindtermenLijst): Record<string, string> {
  const out: Record<string, string> = {};
  live(l.domeinen).forEach((d, i) => {
    out[d.id] = `X${i + 1}`;
    live(d.subdomeinen).forEach((s, j) => (out[s.id] = `X${i + 1}.${j + 1}`));
  });
  return out;
}

function meldingen(
  k: Kennis,
  c: Context,
  l: EindtermenLijst,
  schoolsoort: string,
): EindtermenMelding[] {
  const out: EindtermenMelding[] = [];
  const handled = (id: string) => l.afgehandeld?.[id];
  const van = (id: string) => l.onderwerpen.filter((o) => o.bron === id);
  for (const [p] of c.programmas) {
    const suggested = k.suggesties(p.id);
    const started = suggested.some((s) => van(s.id).length > 0 || handled(s.id));
    for (const s of suggested) {
      const loaded = van(s.id);
      if (!loaded.length) {
        if (started && !handled(s.id)?.nieuw && c.geldt(s)) out.push({ soort: 'nieuw', id: s.id });
      } else if (s.tm !== null && handled(s.id)?.tm !== s.tm) {
        for (const o of live(loaded))
          out.push({ soort: 'vervalt', id: s.id, onderwerp: o.id, tm: s.tm });
      }
    }
    if (p.tm !== null)
      for (const d of domeinen(p, schoolsoort))
        if (handled(d.id)?.tm !== p.tm)
          out.push({ soort: 'vervalt', id: d.id, onderwerp: null, tm: p.tm });
  }
  return out;
}

/** The hash is the caller's: that of the file at `path`. */
type ZonderHash<T> = Omit<T, 'hash'> & { path: string };

export function lijst(k: Kennis, files: LockFiles, v: EindtermenVraag): ZonderHash<LijstStand> {
  const c = contextOf(k, files, v);
  const data = files.json(lijstPath(c.id)) as EindtermenLijst | null;
  const l = data ? lijstOf(data) : leeg(c);
  return {
    path: lijstPath(c.id),
    id: c.id,
    schoolsoorten: c.schoolsoorten,
    data,
    nummers: nummers(l),
    meldingen: meldingen(k, c, l, v.schoolsoort),
  };
}

const ouderVan = (l: EindtermenLijst, id: string): string | undefined =>
  l.domeinen.find((d) => d.subdomeinen?.some((s) => s.id === id))?.id;

/** As `houders`: what holds an item, from the inside out. */
function houders(k: Kennis, l: EindtermenLijst, id: string): string[] {
  const parent = (x: string) =>
    l.onderwerpen.find((o) => o.id === x)?.onder ?? ouderVan(l, x) ?? k.items.get(x)?.ouder;
  const out: string[] = [];
  for (let at = parent(id); at && !out.includes(at); at = parent(at)) out.push(at);
  return out;
}

function zichtbaar(k: Kennis, l: EindtermenLijst, id: string): boolean {
  const domein = (x: string): boolean => {
    const d = eigenItems(l).find((y) => y.id === x);
    if (!d) return k.items.has(x);
    const ouder = ouderVan(l, x);
    return !d.archief && !l.domeinen.some((y) => y.id === ouder && y.archief);
  };
  const o = l.onderwerpen.find((x) => x.id === id);
  return o ? !o.archief && domein(o.onder) : domein(id);
}

function plaatsen(k: Kennis, l: EindtermenLijst, plan: Leerlijn): LeerlijnStand['plaatsen'] {
  const order = [...plan.hoofdstukken].sort((a, b) =>
    a.jaarlaag === b.jaarlaag
      ? (a.periodes[0] ?? 0) - (b.periodes[0] ?? 0)
      : a.jaarlaag < b.jaarlaag
        ? -1
        : 1,
  );
  const earlier: [id: string, up: string[]][] = [];
  return order.flatMap((h) =>
    (h.items ?? [])
      .filter((id) => zichtbaar(k, l, id))
      .map((id) => {
        const up = houders(k, l, id);
        const herhaling = earlier.some(
          ([e, eUp]) => e === id || up.includes(e) || eUp.includes(id),
        );
        earlier.push([id, up]);
        return { hoofdstuk: h.id, item: id, herhaling };
      }),
  );
}

function nietIngepland(
  k: Kennis,
  l: EindtermenLijst,
  plan: Leerlijn,
  schoolsoort: string,
): string[] {
  const planned = new Set(plaatsen(k, l, plan).map((p) => p.item));
  const hasPlace = (id: string) => [id, ...houders(k, l, id)].some((x) => planned.has(x));
  const p = k.programmas.find((x) => x.id === plan.programma);
  const bladen = [...(p ? domeinen(p, schoolsoort) : []), ...live(l.domeinen)].flatMap((d) => {
    const subs = live(d.subdomeinen as { id: string; archief?: boolean }[] | undefined);
    return subs.length ? subs.map((s) => s.id) : [d.id];
  });
  return bladen.flatMap((leaf) => {
    const under = live(l.onderwerpen).filter((o) => o.onder === leaf);
    if (!under.length) return hasPlace(leaf) ? [] : [leaf];
    return under.filter((o) => !hasPlace(o.id)).map((o) => o.id);
  });
}

export function leerlijn(
  k: Kennis,
  files: LockFiles,
  v: EindtermenVraag,
  programma: string | null,
): ZonderHash<LeerlijnStand> {
  const c = contextOf(k, files, v);
  if (programma !== null && (programma === 'eigen' || !/^[a-z0-9]+(-+[a-z0-9]+)*$/.test(programma)))
    throw invalid('Onbekend examenprogramma.');
  const id = `${c.id}_${programma ?? 'eigen'}`;
  const data = files.json(leerlijnPath(id)) as Leerlijn | null;
  const plan: Leerlijn = data ?? {
    id,
    vak: c.vak,
    schoolsoorten: c.schoolsoorten,
    programma,
    hoofdstukken: [],
  };
  const l = loadLijst(files, c.id) ?? leeg(c);
  return {
    path: leerlijnPath(id),
    id,
    schoolsoorten: c.schoolsoorten,
    data,
    plaatsen: plaatsen(k, l, plan),
    nietIngepland: nietIngepland(k, l, plan, v.schoolsoort),
  };
}

// ── Use (`gebruik.rs`) ────────────────────────────────────────────────────────────────────────

const links = (v: unknown): Set<string> => new Set(strList(obj(v).onderwerpen));

const stem = (name: string): string => name.replace(/\.json$/, '');

/** As `na_splitsing`: per id of vmbo-gl "the same" ones in the list of vmbo-tl. */
function naSplitsing(files: LockFiles): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { name, data } of files.dir('eindtermen')) {
    const vak = /^(.+)_vmbo-tl\.json$/.exec(name)?.[1];
    const gl = vak === undefined ? null : loadLijst(files, `${vak}_vmbo-gl`);
    if (!gl) continue;
    const tl = lijstOf(data);
    const all = (l: EindtermenLijst) => [...eigenItems(l), ...l.onderwerpen];
    for (const x of all(gl)) {
      const same = all(tl).filter((y) => sleutel(y) === sleutel(x));
      if (same.length)
        out.set(
          x.id,
          same.map((y) => y.id),
        );
    }
  }
  return out;
}

function gebruik(files: LockFiles): Record<string, OnderwerpGebruik> {
  const out: Record<string, OnderwerpGebruik> = {};
  const of = (id: string) => (out[id] ??= { toetsen: 0, vragen: 0, opdrachten: 0, leerlijn: [] });
  const zelfde = naSplitsing(files);
  const linked = (v: unknown) =>
    new Set([...links(v)].flatMap((id) => [id, ...(zelfde.get(id) ?? [])]));
  for (const year of files.years())
    for (const { data } of files.dir(`${year}/exams`)) {
      const { questions } = obj(data);
      const inExam = new Set<string>();
      for (const q of Array.isArray(questions) ? questions : [])
        for (const id of linked(q)) {
          of(id).vragen++;
          inExam.add(id);
        }
      for (const id of inExam) of(id).toetsen++;
    }
  for (const { name, data } of files.dir('leerlijn')) {
    const [, van = '', programma = ''] = /^(.+)_([^_]+)$/.exec(stem(name)) ?? [];
    for (const h of (data as Leerlijn).hoofdstukken ?? [])
      for (const id of h.items ?? [])
        of(id).leerlijn.push({
          lijst: van,
          programma: programma === 'eigen' ? null : programma,
          jaarlaag: h.jaarlaag,
          periodes: h.periodes,
          hoofdstuk: h.naam ?? null,
        });
  }
  for (const o of files.opdrachten()) for (const id of linked(o)) of(id).opdrachten++;
  return out;
}

export function gebruikVan(k: Kennis, files: LockFiles, v: EindtermenVraag): EindtermenGebruik {
  const c = contextOf(k, files, v);
  const own = new Set(idsOf(loadLijst(files, c.id) ?? leeg(c)));
  const isOurs = (id: string): boolean => {
    const p = k.items.get(id)?.programma;
    return (
      !!p &&
      p.soorten.some((s) => p.vakcodes.includes(codeOf(c.codes, s) ?? '')) &&
      domeinen(p, v.schoolsoort).length > 0
    );
  };
  const perId = Object.fromEntries(
    Object.entries(gebruik(files))
      .filter(([id]) => own.has(id) || isOurs(id))
      .map(([id, g]): [string, OnderwerpGebruik] => [
        id,
        own.has(id) ? g : { ...g, leerlijn: g.leerlijn.filter((x) => x.lijst === c.id) },
      ])
      .filter(([, g]) => g.toetsen + g.opdrachten + g.leerlijn.length > 0),
  );
  return { perId, compleet: true };
}

/** An object with only these fields, as far as they are there. */
const velden = (item: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]));

/** As `wijzig::plekken_van`; `mag` is the read rule of the login. */
export function plekkenVan(
  k: Kennis,
  files: LockFiles,
  v: EindtermenVraag,
  id: string,
  mag: (rel: string, value: unknown) => boolean,
): OnderwerpPlekken {
  const c = contextOf(k, files, v);
  if (!idsOf(loadLijst(files, c.id) ?? leeg(c)).includes(id))
    throw invalid('Dit onderwerp staat niet meer in de lijst.');
  const zelfde = naSplitsing(files);
  const telt = (item: unknown) =>
    [...links(item)].some((x) => x === id || zelfde.get(x)?.includes(id));
  const out = { toetsen: [] as unknown[], opdrachten: [] as unknown[] };
  let dichteToetsen = 0;
  let dichteOpdrachten = 0;
  for (const schooljaar of files.years())
    for (const { name, data } of files.dir(`${schooljaar}/exams`)) {
      const toets = obj(data);
      const questions = (Array.isArray(toets.questions) ? toets.questions : []) as Record<
        string,
        unknown
      >[];
      const vragen = questions.filter(telt).map((q) => q.id ?? '');
      if (!vragen.length) continue;
      if (!mag(`${schooljaar}/exams/${name}`, data)) {
        dichteToetsen++;
        continue;
      }
      const head = velden(toets, ['id', 'title', 'parent_id', 'description', 'structureMode']);
      out.toetsen.push({
        schooljaar,
        toets: {
          ...head,
          questions: questions.map((q) => velden(q, ['id', 'section', 'number'])),
        },
        vragen,
      });
    }
  for (const o of files.opdrachten().filter(telt)) {
    if (mag(`opdrachten/${String(obj(o).id)}/opdracht.json`, o))
      out.opdrachten.push(velden(obj(o), ['id', 'naam', 'versie', 'versieGroep']));
    else dichteOpdrachten++;
  }
  return {
    ...(out as Pick<OnderwerpPlekken, 'toetsen' | 'opdrachten'>),
    dichteToetsen,
    dichteOpdrachten,
  };
}

/** As `guard_lijst`: an id in use does not disappear from a list. */
export function guardLijst(files: LockFiles, rel: string, next: unknown): string | null {
  const old = files.json(rel);
  if (old === null || next === null) return null;
  const left = new Set(idsOf(lijstOf(next)));
  const gone = idsOf(lijstOf(old)).filter((id) => !left.has(id));
  const used = gone.length ? gebruik(files) : {};
  const id = gone.find((x) => used[x]);
  return id === undefined
    ? null
    : `"${naamVan(lijstOf(old), id) ?? id}" is in gebruik en kan alleen naar het archief. Open de lijst opnieuw.`;
}

const hasOnderwerpen = (v: unknown): boolean => {
  const { onderwerpen } = obj(v);
  return Array.isArray(onderwerpen) && onderwerpen.length > 0;
};

/** Whether a write holds something that 1.3 does not know (M5 decision 107). */
export function needs15(rel: string, data: unknown): boolean {
  if (/^(eindtermen|leerlijn)\/[^/]+\.json$/.test(rel)) return true;
  if (/^opdrachten\/[^/]+\/opdracht\.json$/i.test(rel)) return hasOnderwerpen(data);
  if (!/^[^/]+\/exams\/[^/]+\.json$/i.test(rel)) return false;
  const { questions, structureMode: mode } = obj(data);
  const aboveTen = (s: unknown): boolean => {
    if (typeof s !== 'string') return false;
    if (mode === 'alpha') return Number(s) > 10;
    if (mode === 'alpha2') return /^[K-Z]$/.test(s);
    return (mode === 'roman' || typeof mode !== 'string') && s.length > 1 && s.startsWith('X');
  };
  return (Array.isArray(questions) ? questions : []).some((q: unknown) => {
    const { type, opties, section } = obj(q);
    return type != null || opties != null || hasOnderwerpen(q) || aboveTen(section);
  });
}

// ── Changes (`kopie.rs`, `gebruik::verwijder`, `wijzig.rs`) ───────────────────────────────────

function unarchive(x: { archief?: boolean }): void {
  delete x.archief;
}

const nietGewenst = (l: EindtermenLijst, id: string): void => {
  l.afgehandeld = { ...l.afgehandeld, [id]: { ...l.afgehandeld?.[id], nieuw: true } };
};

function laad(l: EindtermenLijst, offered: Suggestie[], chosen: ReadonlySet<string>): void {
  for (const s of offered) {
    const known = l.onderwerpen.find((o) => o.bron === s.id);
    if (!chosen.has(s.id)) {
      if (!known) nietGewenst(l, s.id);
      continue;
    }
    if (!known)
      l.onderwerpen.push({ id: opaqueId('ow'), onder: s.onder, naam: s.naam, bron: s.id });
    else if (known.archief) {
      if (eigenItems(l).some((d) => d.id === known.onder && d.archief)) known.onder = s.onder;
      unarchive(known);
    }
    const a = l.afgehandeld?.[s.id];
    if (a) {
      delete a.nieuw;
      if (!Object.keys(a).length) delete l.afgehandeld![s.id];
    }
  }
}

function neemOver(doel: EindtermenLijst, o: Onderwerp, onder: string): void {
  const same = doel.onderwerpen.find((x) => sleutel(x) === sleutel(o));
  if (!same)
    doel.onderwerpen.push({ id: opaqueId('ow'), onder, naam: o.naam, herkomst: sleutel(o) });
  else if (same.archief) {
    unarchive(same);
    same.onder = onder;
  }
}

function zelfdeDomein(list: EigenDomein[], d: EigenDomein, prefix: string): EigenDomein {
  let same = list.find((x) => sleutel(x) === sleutel(d));
  if (!same) {
    same = { id: opaqueId(prefix), naam: d.naam, herkomst: sleutel(d) };
    list.push(same);
  }
  unarchive(same);
  return same;
}

function neemDomeinOver(doel: EindtermenLijst, bron: EindtermenLijst, d: EigenDomein): void {
  const into = zelfdeDomein(doel.domeinen, d, 'dom');
  const leaves = live(d.subdomeinen).map(
    (s) => [s.id, zelfdeDomein((into.subdomeinen ??= []), s, 'sub').id] as const,
  );
  const first = live(into.subdomeinen)[0]?.id;
  if (first) for (const o of doel.onderwerpen) if (o.onder === into.id) o.onder = first;
  for (const [from, to] of [...leaves, [d.id, first ?? into.id] as const])
    for (const o of live(bron.onderwerpen)) if (o.onder === from) neemOver(doel, o, to);
}

function kopieer(
  doel: EindtermenLijst,
  bron: EindtermenLijst,
  wat: { id: string; onder: string | null }[],
  kent: (id: string) => boolean,
): void {
  for (const item of wat) {
    const d = live(bron.domeinen).find((x) => x.id === item.id);
    if (d) {
      neemDomeinOver(doel, bron, d);
      continue;
    }
    const o = live(bron.onderwerpen).find((x) => x.id === item.id);
    if (!o)
      throw invalid('Een gekozen onderwerp staat niet meer in de lijst. Open het venster opnieuw.');
    const onder = item.onder ?? o.onder;
    const own = live(eigenItems(doel)).some((x) => x.id === onder && !x.subdomeinen?.length);
    if (!own && !kent(onder)) throw invalid(`Kies eerst onder welk subdomein "${o.naam}" komt.`);
    neemOver(doel, o, onder);
  }
}

type Verwijderd = NonNullable<EindtermenGewijzigd['verwijderd']>;

function verwijderOnderwerp(
  l: EindtermenLijst,
  o: Onderwerp,
  houdt: (id: string) => boolean,
): Verwijderd {
  if (houdt(o.id)) {
    o.archief = true;
    return 'archief';
  }
  l.onderwerpen.splice(l.onderwerpen.indexOf(o), 1);
  if (o.bron !== undefined) nietGewenst(l, o.bron);
  return 'weg';
}

function verwijder(
  l: EindtermenLijst,
  id: string,
  houdt: (id: string) => boolean,
): Verwijderd | null {
  const o = live(l.onderwerpen).find((x) => x.id === id);
  if (o) return verwijderOnderwerp(l, o, houdt);
  const own = live(eigenItems(l)).find((d) => d.id === id);
  if (!own) return null;
  const below = (own.subdomeinen ?? []).map((s) => s.id);
  const kept = new Set<string>();
  for (const leaf of [...below, id]) {
    let keep = houdt(leaf);
    for (const x of l.onderwerpen.filter((y) => y.onder === leaf))
      if (x.archief || verwijderOnderwerp(l, x, houdt) === 'archief') keep = true;
    if (keep || (leaf === id && kept.size > 0)) kept.add(leaf);
  }
  const sweep = (list: EigenDomein[]) =>
    list.filter((d) => {
      const gone = d.id === id || below.includes(d.id);
      if (gone) d.archief = true;
      return !gone || kept.has(d.id);
    });
  for (const d of l.domeinen) if (d.subdomeinen) d.subdomeinen = sweep(d.subdomeinen);
  l.domeinen = sweep(l.domeinen);
  return kept.has(id) ? 'archief' : 'weg';
}

/** As `gaat_mee`: what of the shared list goes to tl, nothing archived or under what is. */
function gaatMee(gl: EindtermenLijst): (EigenDomein | Onderwerp)[] {
  const eigen = live(gl.domeinen).flatMap((d) => [d, ...live(d.subdomeinen)]);
  const gone = (id: string) =>
    eigenItems(gl).some((d) => d.id === id) && !eigen.some((d) => d.id === id);
  return [...eigen, ...live(gl.onderwerpen).filter((o) => !gone(o.onder))];
}

function splitsLijst(gl: EindtermenLijst, id: string): EindtermenLijst {
  const nieuw = new Map(gaatMee(gl).map((x) => [x.id, opaqueId(x.id.split('-')[0]!)]));
  const take = <T extends { id: string; herkomst?: string }>(list: readonly T[]): T[] =>
    list.flatMap((x) => {
      const own = nieuw.get(x.id);
      return own === undefined ? [] : [{ ...x, id: own, herkomst: sleutel(x) }];
    });
  const { _meta, ...rest } = structuredClone(gl);
  void _meta;
  const tl: EindtermenLijst = {
    ...rest,
    id,
    schoolsoorten: ['Vmbo-tl'],
    domeinen: take(rest.domeinen).map((d) =>
      d.subdomeinen ? { ...d, subdomeinen: take(d.subdomeinen) } : d,
    ),
    onderwerpen: take(rest.onderwerpen).map(({ bron, ...o }) => {
      void bron;
      return { ...o, onder: nieuw.get(o.onder) ?? o.onder };
    }),
  };
  for (const { bron } of gl.onderwerpen) if (bron !== undefined) nietGewenst(tl, bron);
  return tl;
}

function splitsLeerlijn(
  gl: Leerlijn,
  van: EindtermenLijst,
  tl: EindtermenLijst,
  id: string,
): Leerlijn {
  const naar = new Map<string, string>();
  const nth = new Map<string, number>();
  for (const x of gaatMee(van)) {
    const copies = [...eigenItems(tl), ...tl.onderwerpen].filter((y) => sleutel(y) === sleutel(x));
    const n = nth.get(sleutel(x)) ?? 0;
    nth.set(sleutel(x), n + 1);
    const copy = copies[n] ?? copies[0];
    if (copy) naar.set(x.id, copy.id);
  }
  const own = new Set(idsOf(van));
  const rest = structuredClone(gl);
  delete rest._meta;
  return {
    ...rest,
    id,
    schoolsoorten: ['Vmbo-tl'],
    hoofdstukken: rest.hoofdstukken.map((h) => ({
      ...h,
      id: opaqueId('hs'),
      items: h.items.flatMap((item) => naar.get(item) ?? (own.has(item) ? [] : [item])),
    })),
  };
}

/** Writes `value` at `rel`, stamped. */
type Put = (rel: string, value: object) => void;

function splits(files: LockFiles, vak: string, put: Put): void {
  const glId = `${vak}_vmbo-gl`;
  const tlId = `${vak}_vmbo-tl`;
  let gl = loadLijst(files, glId);
  if (!gl && gedeeldeLeerlijn(files, vak)) {
    gl = leeg({ id: glId, vak, schoolsoorten: ['Vmbo-gl', 'Vmbo-tl'] });
    put(lijstPath(glId), gl);
  }
  if (!gl?.schoolsoorten.includes('Vmbo-tl'))
    throw invalid('Er is geen gedeelde lijst van vmbo-gl en vmbo-tl.');
  let tl = loadLijst(files, tlId);
  if (!tl) put(lijstPath(tlId), (tl = splitsLijst(gl, tlId)));
  for (const { name, data } of files.dir('leerlijn')) {
    if (!name.startsWith(`${glId}_`)) continue;
    const to = tlId + stem(name).slice(glId.length);
    const plan = data as Leerlijn;
    if (files.json(leerlijnPath(to)) === null)
      put(leerlijnPath(to), splitsLeerlijn(plan, gl, tl, to));
    put(leerlijnPath(stem(name)), { ...plan, schoolsoorten: ['Vmbo-gl'] });
  }
  put(lijstPath(glId), { ...gl, schoolsoorten: ['Vmbo-gl'] });
}

/** As `wijzig::wijzig`, after the rights: what happened to what was removed. */
export function wijzig(
  k: Kennis,
  files: LockFiles,
  v: EindtermenVraag,
  actie: EindtermenActie,
  put: Put,
): Verwijderd | null {
  const c = contextOf(k, files, v);
  const l = loadLijst(files, c.id) ?? leeg(c);
  let removed: Verwijderd | null = null;
  switch (actie.soort) {
    case 'laad': {
      const p = c.programmas.find(([x]) => x.id === actie.programma)?.[0];
      const offered = p ? k.suggesties(p.id).filter(c.geldt) : [];
      if (!offered.length || actie.gekozen.some((id) => !offered.some((s) => s.id === id)))
        throw invalid('Deze voorgestelde onderwerpen bestaan niet.');
      laad(l, offered, new Set(actie.gekozen));
      break;
    }
    case 'kopieer': {
      const from = contextOf(k, files, { ...v, vak: actie.vak, schoolsoort: actie.schoolsoort });
      if (from.id === c.id) throw invalid('Kies een andere lijst om van te kopiëren.');
      const bron = loadLijst(files, from.id);
      if (!bron) throw invalid('Die lijst heeft nog geen onderwerpen.');
      kopieer(l, bron, actie.wat, (id) => {
        const i = k.items.get(id);
        return !!i && !i.heeftSubdomeinen && c.programmas.some(([p]) => p === i.programma);
      });
      break;
    }
    case 'verwijder': {
      const used = gebruik(files);
      removed = verwijder(l, actie.id, (id) => !!used[id]);
      if (!removed)
        throw invalid(
          'Dit onderwerp of domein staat niet meer in de lijst: een collega was je voor.',
        );
      break;
    }
    case 'splits':
      splits(files, v.vak, put);
      return null;
    default:
      throw invalid('actie: onbekende soort');
  }
  put(lijstPath(c.id), l);
  return removed;
}

/** As `wijzig::koppelingen_naar`: what goes along to these vakken, and the names of what does not. */
export function koppelingenNaar(
  k: Kennis,
  files: LockFiles,
  ids: readonly string[],
  vakken: readonly string[],
): { mee: string[]; weg: string[] } {
  const school = obj(files.json('school.json')) as VakSchool;
  const gaatMee = (id: string) => {
    const p = k.items.get(id)?.programma;
    return vakken.some((vak) =>
      p?.soorten.some((s) => {
        const code = codeOf(school.vakken?.[vak]?.codes, s);
        return code !== undefined && p.vakcodes.includes(code);
      }),
    );
  };
  const lijsten = files.dir('eindtermen').map((f) => lijstOf(f.data));
  const naam = (id: string) =>
    lijsten.map((l) => naamVan(l, id)).find((n) => n !== undefined) ??
    k.items.get(id)?.naam ??
    'Onbekend onderwerp';
  return {
    mee: ids.filter(gaatMee),
    weg: [...new Set(ids.filter((id) => !gaatMee(id)).map(naam))],
  };
}

/** As `wijzig::namen`; `opdrachten` are those that the login may open. */
export function namen(
  k: Kennis,
  files: LockFiles,
  opdrachten: readonly { id: string; data: unknown }[],
): OpdrachtOnderwerpen[] {
  const lijsten = files.dir('eindtermen').map((f) => lijstOf(f.data));
  const naam = (id: string) =>
    lijsten.map((l) => naamVan(l, id)).find((n) => n !== undefined) ?? k.items.get(id)?.naam;
  return opdrachten
    .filter((o) => links(o.data).size)
    .map((o) => ({
      opdracht: o.id,
      onderwerpen: strList(obj(o.data).onderwerpen).flatMap((id) => {
        const n = naam(id);
        return n === undefined ? [] : [{ id, naam: n }];
      }),
    }));
}

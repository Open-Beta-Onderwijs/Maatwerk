// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's copy of `maatwerk_core::locks::school` and `renumber` (step M3.3) and of the catalogue
// view (`vakken::catalogue::Catalogue::view`). Same rules and Dutch texts; the core is the source and
// its tests are the spec. Not mirrored: the fail-closed paths of unreadable files.

import type { Leerlijn } from '../../domain/eindtermen';
import {
  categorie,
  categorieBadge,
  categorieHeading,
  categorieKey,
  vakkenCombined,
  type Categorie,
  type CategorieItem,
} from '../../domain/categories';
import {
  gebruikText,
  inGebruik,
  uitlegLeeg,
  type CatalogusVak,
  type HernummerPlan,
  type SchoolUsage,
  type VakCatalogue,
} from '../../domain/vak-catalogue';
import { namesText, newInBoth, type LeerlingGroep } from '../../domain/combined-vakken';
import { currentSchoolYear } from '../../domain/ids';
import { aantalPeriodes, PERIODE_AANTALLEN, verlaagReden } from '../../domain/periodes';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import { examVakken, sectieOf, vakNaam, type VakSchool } from '../../domain/vakken';
import { studentLabel, type LockFiles } from './mock-locks';
import bijlage from '../../../../crates/maatwerk-core/assets/vakcodes/bijlage-vi.json';
import paren from '../../../../crates/maatwerk-core/assets/vakcodes/niet-combineerbaar.json';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

const COLUMNS: Record<string, readonly string[]> = {
  havo: ['Havo'],
  vwo: ['Vwo', 'Gymnasium'],
  bb: ['Vmbo-bb'],
  kb: ['Vmbo-kb'],
  gl: ['Vmbo-gl'],
  tl: ['Vmbo-tl'],
};

interface RawVak extends Pick<CatalogusVak, 'code' | 'naam' | 'roepnaam' | 'afkorting'> {
  groep: string;
  beproeving: boolean;
  soorten: Partial<
    Record<string, { vanaf: number | null; tm: number | null; bezemklas: number | null }>
  >;
}

function row(v: RawVak): CatalogusVak {
  const years = Object.values(v.soorten).flatMap((y) => (y ? [y] : []));
  const from = years.map((y) => y.vanaf);
  const last = years.map((y) => y.bezemklas ?? y.tm);
  const offered = Object.keys(v.soorten).flatMap((c) => COLUMNS[c] ?? []);
  return {
    code: v.code,
    naam: v.naam,
    roepnaam: v.roepnaam,
    afkorting: v.afkorting,
    schoolsoorten: SCHOOLSOORTEN.filter((s) => offered.includes(s)),
    vanaf: from.includes(null) ? null : Math.min(...(from as number[])),
    laatsteExamenjaar: last.includes(null) ? null : Math.max(...(last as number[])),
    extra: v.beproeving || v.groep === 'ocwLicentie' || v.groep === 'beroepsgericht',
  };
}

export function vakCatalogue(): VakCatalogue {
  return {
    bron: bijlage.bron,
    havoVwo: (bijlage.havoVwo as RawVak[]).map(row),
    vmbo: (bijlage.vmbo as RawVak[]).map(row),
    nietCombineerbaar: paren.paren as [string, string][],
  };
}

interface Year {
  name: string;
  groups: Obj[];
  exams: Obj[];
}

const yearsOf = (files: LockFiles): Year[] =>
  files.years().map((name) => ({
    name,
    groups: files.dir(`${name}/groups`).map((f) => obj(f.data)),
    exams: files.dir(`${name}/exams`).map((f) => obj(f.data)),
  }));

const hasText = (v: unknown): boolean =>
  typeof v === 'string' ? !!v.trim() : Object.values(obj(v)).some(hasText);

export function schoolUsage(files: LockFiles): SchoolUsage {
  const out: SchoolUsage = { vakken: {}, secties: {}, periodes: {} };
  const vak = (k: string) =>
    (out.vakken[k] ??= {
      groepen: 0,
      toetsen: 0,
      observaties: 0,
      opdrachten: 0,
      uitleg: [],
      onderwerpen: 0,
      hoofdstukken: 0,
    });
  const periode = (p: unknown) =>
    (out.periodes[String(p)] ??= { toetsen: 0, po: 0, eerder: 0, hoofdstukken: 0 });
  const current = currentSchoolYear();
  const sectie = (k: string) =>
    (out.secties[k.toLowerCase()] ??= { gebruikers: 0, scores: 0, items: 0 });
  for (const year of yearsOf(files)) {
    for (const g of year.groups) if (text(g.vak)) vak(text(g.vak)).groepen++;
    for (const e of year.exams) {
      for (const v of new Set(texts(e.vakken))) vak(v).toetsen++;
      if (Number(e.periode))
        periode(e.periode)[year.name < current ? 'eerder' : e.kind === 'po' ? 'po' : 'toetsen']++;
    }
    for (const i of [...year.groups, ...year.exams]) sectie(text(i.subject)).items++;
    for (const s of files.folders(`${year.name}/scores`))
      sectie(s).scores += files.dir(`${year.name}/scores/${s}`).length;
  }
  for (const { data } of files.dir('observaties'))
    for (const v of new Set(texts(obj(data).subjects))) vak(v).observaties++;
  for (const o of files.opdrachten())
    for (const v of new Set(texts(obj(o).vakken))) vak(v).opdrachten++;
  for (const { name, data } of ['rtti', 'obit', 'bloom'].flatMap((t) => [
    ...files.dir(`templates/${t}`),
  ])) {
    const [, key, jaarlaag] = /^(x-.*)_([^_]*)\.json$/.exec(name) ?? [];
    const { uitleg, leeradvies } = obj(data);
    if (!key || !(hasText(uitleg) || hasText(leeradvies))) continue;
    vak(key).uitleg = [...new Set([...vak(key).uitleg, jaarlaag!])].sort();
  }
  const vakOf = (name: string) => vak(name.slice(0, name.indexOf('_')));
  const count = (list: unknown) => (Array.isArray(list) ? list.length : 0);
  for (const { name, data } of files.dir('eindtermen'))
    vakOf(name).onderwerpen += count(obj(data).onderwerpen) + count(obj(data).domeinen);
  for (const { name, data } of files.dir('leerlijn')) {
    const { hoofdstukken } = obj(data) as unknown as Leerlijn;
    vakOf(name).hoofdstukken += hoofdstukken.length;
    for (const h of hoofdstukken) periode(Math.max(...h.periodes)).hoofdstukken++;
  }
  for (const { data } of files.dir('rubrics')) sectie(text(obj(data).subject)).items++;
  for (const { data } of files.dir('gebruikers'))
    for (const s of new Set(texts(obj(data).vakken))) sectie(s).gebruikers++;
  delete out.secties[''];
  return out;
}

const groupsOf = (e: Obj, groups: Obj[]) =>
  groups.filter((g) => texts(e.groepen).includes(text(g.id)));

const item = (e: Obj, soorten: unknown, vakken: string[]): CategorieItem => ({
  jaarlaag: String(e.jaarlaag ?? ''),
  schoolsoorten: texts(soorten),
  vakken,
});

export function examCategorie(school: VakSchool, e: Obj, groups: Obj[]): Categorie {
  const first = groupsOf(e, groups)[0] ?? e;
  return categorie(school, text(e.subject), item(e, first.schoolsoort, examVakken(e as never)));
}

function badge(school: VakSchool, e: Obj, groups: Obj[], nr = Number(e.volgnummer)): string {
  if (!nr) return '';
  const vakken = examVakken(e as never);
  const own = vakken.filter((v) => groupsOf(e, groups).some((g) => g.vak === v));
  const resit = text(e.parent_id)
    ? text(e.description).trim().charAt(0).toUpperCase() || '?'
    : null;
  return categorieBadge(school, text(e.subject), examCategorie(school, e, groups), {
    vakken: own.length ? own : vakken,
    volgnummer: nr,
    ...(resit ? { suffix: resit } : {}),
  });
}

/** As the core's `categories`: more than one, the exam spans what is not combined. */
export function spans(school: VakSchool, e: Obj, groups: Obj[]): number {
  const own = groupsOf(e, groups);
  const vakken = examVakken(e as never);
  const keys = (own.length ? own : [e]).flatMap((g) =>
    (vakken.length ? vakken.map((v) => [v]) : [[]]).map((v) =>
      categorieKey(categorie(school, text(e.subject), item(e, g.schoolsoort, v))),
    ),
  );
  return new Set(keys).size;
}

/** What the locks are about: no names, emoji, CSV names or `combinatiesBevestigd`. */
const locked = (s: VakSchool): string => {
  const byKey = <T>(m: Partial<Record<string, T>> | undefined) =>
    Object.entries(m ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([
    byKey(s.vakken).map(([k, v]) => [k, v?.jaarlagen, v?.schoolsoorten, v?.letter ?? null]),
    byKey(s.secties).map(([k, x]) => [
      k,
      x?.vakken ?? [],
      x?.combinaties?.schoolsoorten ?? [],
      x?.combinaties?.vakken ?? [],
    ]),
  ]);
};

/** Another order of the vakken of a sectie is the same category. */
const keyOf = (school: VakSchool, e: Obj, groups: Obj[]): string => {
  const c = examCategorie(school, e, groups);
  return `${text(e.subject)}|${categorieKey({ ...c, vakken: [...c.vakken].sort() })}`;
};

/** As the 1.5 and 1.6 part of the core's `check_school_write`: a problem that was not there yet. */
export function instellingProblem(files: LockFiles, next: unknown): string | null {
  const problems = (s: Obj): string[] => {
    const { periodes } = s;
    const secties = Object.entries(obj(s.secties));
    const telling = secties.map(([key, x]) => [key, obj(x).onderwerpTelling] as const);
    return [
      ...(periodes === undefined || (PERIODE_AANTALLEN as readonly unknown[]).includes(periodes)
        ? []
        : ['Het aantal periodes is geen getal van 1 tot 5']),
      ...telling
        .filter(([, t]) => t !== undefined && t !== 'verdeeld' && t !== 'vol')
        .map(([key, t]) => `Sectie ${key}: onbekende onderwerptelling ${JSON.stringify(t)}`),
      ...secties.flatMap(([key, x]) => {
        const { taxonomie } = obj(x);
        if (taxonomie === undefined) return [];
        if (typeof taxonomie !== 'object' || taxonomie === null || Array.isArray(taxonomie))
          return [`Sectie ${key}: "taxonomie" is geen object`];
        return Object.entries(taxonomie)
          .filter(([, t]) => !['obit', 'bloom', 'geen'].includes(t as string))
          .map(
            ([vak, t]) => `Sectie ${key}: onbekende taxonomie ${JSON.stringify(t)} voor vak ${vak}`,
          );
      }),
    ];
  };
  const old = obj(files.json('school.json'));
  const now = obj(next);
  const long = Object.keys(obj(now.vakken)).find((k) => k.length > 40 && !obj(old.vakken)[k]);
  if (long) return `De code ${long} is te lang: hoogstens 40 tekens.`;
  const known = problems(old);
  return problems(now).find((p) => !known.includes(p)) ?? null;
}

/** As the core's `guard_school`. */
export function guardSchool(files: LockFiles, next: unknown): string | null {
  const old = obj(files.json('school.json')) as VakSchool;
  const now = obj(next) as VakSchool;
  const held = verlaagReden(
    aantalPeriodes(old as Obj),
    aantalPeriodes(now as Obj),
    schoolUsage(files).periodes,
  );
  if (held) return held;
  if (!old.vakken || !now.vakken || locked(old) === locked(now)) return null;
  const moved = (y: Year) =>
    y.exams.some((e) => keyOf(old, e, y.groups) !== keyOf(now, e, y.groups));
  return (
    schoolProblem(files, old, now) ??
    (yearsOf(files).some(moved)
      ? 'Deze wijziging verandert toetsnummers. Open het scherm opnieuw en bevestig eerst de lijst met nieuwe nummers.'
      : null)
  );
}

/** As the core's `locks::school::problem`. */
function schoolProblem(files: LockFiles, old: VakSchool, now: VakSchool): string | null {
  const usage = schoolUsage(files);
  for (const key of Object.keys(old.vakken ?? {})) {
    const removed = !now.vakken?.[key];
    const was = sectieOf(key, old);
    if (!removed && (!was || sectieOf(key, now) === was)) continue;
    const u = usage.vakken[key];
    if (removed && u && u.onderwerpen + u.hoofdstukken > 0 && !inGebruik(u))
      return (
        `${vakNaam(key, old)} heeft eindtermen of een doorlopende leerlijn van de sectie. De code ` +
        'kan daarom niet wijzigen en het vak kan niet worden verwijderd. Naar een andere sectie ' +
        'kan wel.'
      );
    if (!inGebruik(u)) {
      if (!removed || !u?.uitleg.length) continue;
      return (
        `${vakNaam(key, old)} heeft nog uitleg of leeradvies (klas ${u.uitleg.join(', ')}). ` +
        `${uitlegLeeg(u.uitleg, old.vakken?.[key])} Daarna kun je de code wijzigen of het vak verwijderen.`
      );
    }
    const how = removed ? 'worden verwijderd' : 'naar een andere sectie';
    const used = gebruikText(u).replaceAll(' · ', ', ');
    return `${vakNaam(key, old)} is in gebruik (${used}) en kan niet ${how}.`;
  }
  for (const [key, s] of Object.entries(old.secties ?? {})) {
    if (now.secties?.[key]) continue;
    const u = usage.secties[key];
    const reason = s?.vakken?.length
      ? 'er horen nog vakken bij'
      : u?.gebruikers
        ? 'er zijn nog gebruikers die ervoor inloggen'
        : u?.scores
          ? 'er zijn scores van leerlingen bewaard'
          : u?.items
            ? 'er zijn nog groepen, toetsen of rubrics van deze sectie'
            : null;
    if (reason) return `Sectie ${s?.naam ?? key} kan niet worden verwijderd: ${reason}.`;
  }
  const years = yearsOf(files).sort((a, b) => (a.name < b.name ? 1 : -1));
  for (const y of years) {
    const e = y.exams.find((x) => spans(old, x, y.groups) === 1 && spans(now, x, y.groups) > 1);
    if (e)
      return (
        `Toets ${badge(old, e, y.groups)} "${text(e.title)}" (${y.name}) wordt door de groepen ` +
        `van deze combinatie samen gemaakt: de combinatie kan niet worden opgeheven.`
      );
  }
  return combinedProblem(files, old, now, years);
}

/** As the core's `locks::combined::problem` (M3 decision 109). */
function combinedProblem(
  files: LockFiles,
  old: VakSchool,
  now: VakSchool,
  years: Year[],
): string | null {
  const year = years.find((y) => y.name === currentSchoolYear());
  const groups = (year?.groups ?? []) as LeerlingGroep[];
  const both = newInBoth(now, [], groups).find(({ vakken: [a, b] }) => {
    const sectie = sectieOf(a, now) ?? '';
    return !vakkenCombined(old, sectie, a, b);
  });
  if (!year || !both) return null;
  const file = files.json(`${year.name}/students-${year.name}.json`);
  const names = namesText(both.students.map((s) => studentLabel(file, s)));
  const [a, b] = both.vakken.map((v) => vakNaam(v, now));
  return (
    `${a} en ${b} kunnen niet worden gecombineerd: ${names} ` +
    `${both.students.length === 1 ? 'volgt' : 'volgen'} in ${year.name} beide vakken. ` +
    'Wijzig eerst de groepen.'
  );
}

// ── New numbers (`maatwerk_core::renumber`, M3 decision 90) ────────────────

const ID = (e: Obj) => text(e.id);
const NUMBER = (e: Obj): number | null => (e.volgnummer == null ? null : Number(e.volgnummer));

/** As the core's `number_order` (M3 decision 68). */
function byNumber(a: Obj, b: Obj): number {
  const rank = (e: Obj): [number, number, string, number, string, string] => {
    const p = String(e.periode ?? '').trim();
    const [kind, n] = /^-?\d+$/.test(p) ? [0, Number(p)] : [p ? 1 : 2, 0];
    const made = text(obj(e._meta).createdAt);
    return [kind, n, kind === 1 ? p : '', NUMBER(e) ?? Infinity, made, ID(e)];
  };
  const [x, y] = [rank(a), rank(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! < y[i]! ? -1 : 1;
  return 0;
}

interface Family {
  original: Obj;
  resits: Obj[];
}

function families(exams: Obj[]): Family[] {
  const ids = new Map(exams.map((e) => [ID(e), e]));
  const root = (e: Obj): Obj => {
    for (let i = 0; i < 100; i++) {
      const p = ids.get(text(e.parent_id));
      if (!p) break;
      e = p;
    }
    return e;
  };
  const originals = exams.filter((e) => root(e) === e);
  return originals.map((original) => ({
    original,
    resits: exams.filter((e) => e !== original && root(e) === original),
  }));
}

/** As the core's `numbers`: the exams to number again, or only show with another badge. */
function numbers(
  old: VakSchool,
  now: VakSchool,
  y: Year,
  repair: boolean,
  own: string | null,
): [Obj, number][] {
  const categories = new Map<string, Family[]>();
  const again = new Set<string>();
  for (const f of families(y.exams)) {
    if (own !== null && text(f.original.subject) !== own) continue;
    const key = keyOf(now, f.original, y.groups);
    const list = categories.get(key) ?? [];
    const nr = NUMBER(f.original);
    const redo = repair
      ? nr !== null &&
        (list.some((x) => NUMBER(x.original) === nr) || f.resits.some((r) => NUMBER(r) !== nr))
      : keyOf(old, f.original, y.groups) !== key;
    categories.set(key, [...list, f]);
    if (redo) again.add(key);
  }
  return [...categories].flatMap(([key, list]) => {
    const jaarlaag = Number(key.split('|')[1]);
    const all = (f: Family) => [f.original, ...f.resits];
    if (again.has(key) && jaarlaag)
      return [...list]
        .sort((a, b) => byNumber(a.original, b.original))
        .flatMap((f, i) => all(f).map((e): [Obj, number] => [e, jaarlaag * 100 + i + 1]));
    if (repair) return [];
    return list.flatMap(all).flatMap((e): [Obj, number][] => {
      const nr = NUMBER(e);
      return nr === null ? [] : [[e, nr]];
    });
  });
}

/** The list, and per exam file its new number; a string is the locks' refusal. */
export function renumberDraft(
  files: LockFiles,
  school: unknown,
  schooljaar: string,
  own: string | null,
): { plan: HernummerPlan; writes: [rel: string, nr: number][] } | string {
  const old = obj(files.json('school.json')) as VakSchool;
  const now = school === null ? old : (obj(school) as VakSchool);
  if (school !== null && locked(old) === locked(now))
    return {
      plan: { schooljaar, toetsen: [], andereJaren: 0, controle: 'ongewijzigd' },
      writes: [],
    };
  const problem = school === null ? null : schoolProblem(files, old, now);
  if (problem) return problem;
  const years = yearsOf(files);
  const plan: HernummerPlan = {
    schooljaar,
    toetsen: [],
    andereJaren: years
      .filter((y) => y.name !== schooljaar)
      .flatMap((y) =>
        y.exams.filter(
          (e) => !text(e.parent_id) && badge(old, e, y.groups) !== badge(now, e, y.groups),
        ),
      ).length,
    controle: '',
  };
  const writes: [string, number][] = [];
  const year = years.find((y) => y.name === schooljaar);
  for (const [e, nr] of year ? numbers(old, now, year, school === null, own) : []) {
    const [oud, nieuw] = [badge(old, e, year!.groups), badge(now, e, year!.groups, nr)];
    if (oud !== nieuw) {
      const c = examCategorie(now, e, year!.groups);
      const kop = categorieHeading(now, text(e.subject), c);
      plan.toetsen.push({ id: ID(e), titel: text(e.title), kop, oud, nieuw });
    }
    if (NUMBER(e) !== nr) writes.push([`${schooljaar}/exams/${ID(e)}.json`, nr]);
  }
  plan.controle = JSON.stringify([plan.toetsen, plan.andereJaren, writes]);
  return { plan, writes };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock's copy of the core's edit locks (`maatwerk_core::locks`, step 41, edit-locks.md
// section 6): students, groups, exams (questions, PO scope, delete), observaties (delete,
// scope, toetstype) and the lists of eindtermen (`mock-eindtermen.ts`). Same rules and Dutch texts; the core is the source and its tests are the
// spec. Not mirrored (accepted in step 53, review 41 m2): the herkansing family rule (single
// writes and `saveExamFamily`; the UI saves a family through `saveExamFamily`, whose core rules
// have their own tests) and the fail-closed paths of unreadable files.

import { guardLijst } from './mock-eindtermen';
import { examCategorie, guardSchool, spans } from './mock-school';
import { inBothText, newInBoth, type LeerlingGroep } from '../../domain/combined-vakken';
import { hasData } from '../../domain/has-data';
import { isTotalExam } from '../../domain/total-exam';
import { obsLockedValues, type ObsLinkScopes } from '../../domain/obs-locks';
import {
  examVakken,
  sectieNaam,
  sectieOf,
  takesExam,
  vakkenFit,
  vakkenOf,
  vakNaam,
  type TakerExam,
  type TakerGroup,
  type VakSchool,
} from '../../domain/vakken';

type Obj = Record<string, unknown>;

/** What the guard reads of the mock's files. */
export interface LockFiles {
  /** A parsed JSON file, or null when absent. */
  json(rel: string): unknown;
  /** The parsed JSON files directly in `dir`. */
  dir(dir: string): { name: string; data: unknown }[];
  /** The folders directly in `dir`. */
  folders(dir: string): string[];
  /** The school years with a folder. */
  years(): string[];
  /** Every opdracht record. */
  opdrachten(): unknown[];
}

const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const ids = (v: unknown): string[] => list(v).map(String);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
/** As the core's `same`: `"3"` and `3` are the same jaarlaag; absent and null are equal. */
const same = (a: unknown, b: unknown): boolean =>
  (a ?? null) === (b ?? null) ||
  (typeof a !== 'object' && typeof b !== 'object' && String(a) === String(b)) ||
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function studentsWithData(files: LockFiles, year: string): Set<string> {
  const out = new Set<string>();
  for (const vak of files.folders(`${year}/scores`)) {
    for (const { name, data } of files.dir(`${year}/scores/${vak}`)) {
      const rec = obj(data);
      const exams = ['scores', 'overrides', 'observations', 'po'].flatMap((k) =>
        Object.keys(obj(rec[k])),
      );
      if (exams.some((e) => hasData(rec, e))) out.add(name.replace(/\.json$/, ''));
    }
  }
  return out;
}

function examHasData(files: LockFiles, year: string, vak: string, exam: string): boolean {
  return files.dir(`${year}/scores/${vak}`).some(({ data }) => hasData(obj(data), exam));
}

function attemptsOf(files: LockFiles, year: string, root: string): string[] {
  return files
    .dir(`${year}/exams`)
    .map(({ data }) => obj(data))
    .filter((e) => text(e.parent_id) === root)
    .map((e) => text(e.id));
}

/** As the core's `student_label`: "Jan de Vries (123)", else "Leerling 123" (review 41 n7). */
export function studentLabel(file: unknown, id: string): string {
  const rec = obj(list(obj(file).students).find((s) => String(obj(s).id) === id));
  const name = ['voornaam', 'tussenvoegsel', 'achternaam']
    .map((k) => rec[k])
    .filter((p): p is string => typeof p === 'string' && p.trim() !== '')
    .map((p) => p.trim())
    .join(' ');
  return name ? `${name} (${id})` : `Leerling ${id}`;
}

function guardStudents(files: LockFiles, rel: string, year: string, next: unknown): string | null {
  const idsIn = (f: unknown) => list(obj(f).students).map((s) => String(obj(s).id));
  const kept = new Set(idsIn(next));
  const old = files.json(rel);
  const removed = idsIn(old).filter((id) => !kept.has(id));
  if (!removed.length) return null;
  const withData = studentsWithData(files, year);
  const scored = removed.find((id) => withData.has(id));
  if (scored)
    return `${studentLabel(old, scored)} niet verwijderd: er zijn scores ingevoerd voor deze leerling in ${year}.`;
  const inGroup = new Set(
    files.dir(`${year}/groups`).flatMap(({ data }) => ids(obj(data).student_ids)),
  );
  const grouped = removed.find((id) => inGroup.has(id));
  return grouped
    ? `${studentLabel(old, grouped)} niet verwijderd: de leerling zit in een groep van ${year}.`
    : null;
}

const GROUP_FIELDS: [string, string][] = [
  ['name', 'naam'],
  ['jaarlaag', 'jaarlaag'],
  ['schoolsoort', 'schoolsoort'],
  ['subject', 'sectie'],
  ['vak', 'vak'],
];

function guardGroup(files: LockFiles, rel: string, next: unknown): string | null {
  return guardGroupFields(files, rel, next) ?? (next === null ? null : guardBoth(files, rel, next));
}

/** As the core's `locks::combined::guard_group` (M3 decision 109). */
function guardBoth(files: LockFiles, rel: string, next: unknown): string | null {
  const [year, , file] = rel.split('/');
  const id = file!.replace(/\.json$/, '');
  const others = files
    .dir(`${year}/groups`)
    .filter(({ name }) => name.replace(/\.json$/, '') !== id);
  const groups = others.map(({ data }) => obj(data) as LeerlingGroep);
  const school = schoolOf(files);
  const old = obj(files.json(rel)) as LeerlingGroep;
  const both = newInBoth(school, [...groups, old], [...groups, obj(next) as LeerlingGroep])[0];
  if (!both) return null;
  const students = files.json(`${year}/students-${year}.json`);
  return inBothText(school, both, (s) => studentLabel(students, s));
}

function guardGroupFields(files: LockFiles, rel: string, next: unknown): string | null {
  const old = files.json(rel);
  if (old === null) return null;
  const members = ids(obj(old).student_ids).length;
  if (!members) return null;
  if (next === null)
    return `Deze groep heeft ${members} leerling(en) en kan dus niet worden verwijderd.`;
  // A write that empties the group may change its fields too (the CSV import, D34).
  if (!ids(obj(next).student_ids).length) return null;
  const changed = GROUP_FIELDS.filter(([k]) => !same(obj(old)[k], obj(next)[k]))
    // An unknown vak may be filled in (M3 decision 63).
    .filter(([k]) => k !== 'vak' || !!text(obj(old).vak))
    .map(([, l]) => l);
  return changed.length
    ? `Deze groep heeft leerlingen: ${changed.join(', ')} ligt vast. Haal eerst de leerlingen uit de groep.`
    : null;
}

/** The school of the mock's files (`SchoolVakken::of`). */
const schoolOf = (files: LockFiles): VakSchool => obj(files.json('school.json')) as VakSchool;

/**
 * Decision 189, M3 decision 58, as the core's `exam_vak_problem`: an exam has at least one vak,
 * each of its own sectie. Not checked for a sectie without vakken in `school.json`.
 */
function examVakProblem(school: VakSchool, e: Obj): string | null {
  const sectie = text(e.subject);
  if (!vakkenOf(sectie, school).length) return null;
  const vakken = examVakken(e);
  if (!vakken.length) return 'Een toets heeft minstens één vak nodig.';
  const other = vakken.find((v) => sectieOf(v, school) !== sectie);
  if (!other) return null;
  const its = sectieOf(other, school);
  return its
    ? `Vak ${other} hoort bij sectie ${its}, niet bij ${sectie}`
    : `Vak ${other} hoort bij geen sectie`;
}

/** The vakken have their own rule (decision 188, `guardVakken`). */
const PO_SCOPE_FIELDS: [string, string][] = [
  ['jaarlaag', 'jaarlaag'],
  ['schoolsoort', 'schoolsoort'],
  ['rubric_id', 'rubric'],
];

/**
 * Decision 188, as the core's `guard_vakken`: a vak is removed only while no student of
 * its groups has data for the exam's family.
 */
function guardVakken(
  files: LockFiles,
  year: string,
  vak: string,
  id: string,
  o: Obj,
  n: Obj,
): string | null {
  const after = examVakken(n);
  const removed = examVakken(o).filter((s) => !after.includes(s));
  if (!removed.length) return null;
  const students = new Set(
    files
      .dir(`${year}/groups`)
      .map(({ data }) => obj(data))
      .filter((g) => text(g.subject).toLowerCase() === vak.toLowerCase())
      .filter((g) => removed.includes(text(g.vak)))
      .flatMap((g) => ids(g.student_ids)),
  );
  if (!students.size) return null;
  const root = text(n.parent_id) || text(o.parent_id) || id;
  const family = [root, ...attemptsOf(files, year, root)];
  const scored = files
    .dir(`${year}/scores/${vak}`)
    .some(
      ({ name, data }) =>
        students.has(name.replace(/\.json$/, '')) && family.some((e) => hasData(obj(data), e)),
    );
  if (!scored) return null;
  const names = removed.map((v) => vakNaam(v, schoolOf(files))).join(', ');
  return `Er zijn al scores van leerlingen van ${names}: dat vak kan niet meer worden verwijderd.`;
}

const sameGroepen = (a: Obj, b: Obj): boolean =>
  Array.isArray(a.groepen) && Array.isArray(b.groepen)
    ? [...new Set(ids(a.groepen))].sort().join() === [...new Set(ids(b.groepen))].sort().join()
    : same(a.groepen, b.groepen);

/** M3 decisions 47, 62, as the core's `guard_groepen`. */
function guardGroepen(
  files: LockFiles,
  year: string,
  id: string,
  o: Obj | null,
  n: Obj,
): string | null {
  const moved =
    !o || ['jaarlaag', 'schoolsoort', 'vakken'].some((k) => !same(o[k] ?? null, n[k] ?? null));
  if (!Array.isArray(n.groepen) && !Array.isArray(o?.groepen)) return null;
  if (o && !moved && sameGroepen(o, n)) return null;
  const subject = (text(n.subject) || text(o?.subject)).toLowerCase();
  const groups = files
    .dir(`${year}/groups`)
    .map(({ data }) => obj(data))
    .filter((g) => text(g.subject).toLowerCase() === subject);
  const takes = (e: Obj, g: Obj) => takesExam(g as unknown as TakerGroup, e as TakerExam);
  const name = (g: Obj) => text(g.name) || text(g.id);
  // A new herkansing is compared with its original, whose groups it has to have.
  const root = text(n.parent_id);
  const original = !o && root ? files.json(`${year}/exams/${root}.json`) : null;
  const before = o ?? (original === null ? null : obj(original));
  const school = schoolOf(files);
  // `e` as if it named no groups; a schoolsoort combined with its own fits too.
  const anyone = (e: Obj): Obj => ({
    ...e,
    groepen: undefined,
    schoolsoort: examCategorie(school, { ...e, groepen: [] }, []).schoolsoorten,
  });
  const fitting = anyone(n);
  /** Whoever is in a projectgroep keeps a group that takes the PO. */
  const placedIn = (unticked: Obj[]): string | null => {
    const stay = new Set(groups.filter((g) => takes(n, g)).flatMap((g) => ids(g.student_ids)));
    const placed = new Set(
      list(n.projectgroepen)
        .flatMap((p) => ids(obj(p).student_ids))
        .filter((s) => !stay.has(s)),
    );
    const left = unticked.find((g) => ids(g.student_ids).some((s) => placed.has(s)));
    return left
      ? `Leerlingen van groep ${name(left)} zitten nog in een projectgroep. Haal ze daar eerst uit.`
      : null;
  };
  if (o) {
    const gone = groups.filter((g) => takes(o, g) && !takes(n, g));
    const first = root || text(o.parent_id) || id;
    const family = gone.length ? [first, ...attemptsOf(files, year, first)] : [];
    const vak = text(o.subject) || text(n.subject);
    const scored = new Set(
      gone.length
        ? files
            .dir(`${year}/scores/${vak}`)
            .filter(({ data }) => family.some((e) => hasData(obj(data), e)))
            .map((f) => f.name.replace(/\.json$/, ''))
        : [],
    );
    const locked = gone.find((g) => ids(g.student_ids).some((s) => scored.has(s)));
    if (locked) return `Groep ${name(locked)} heeft al scores voor deze toets en kan er niet uit.`;
    const left = moved ? null : placedIn(gone);
    if (left) return left;
  } else if (!root) {
    const left = placedIn(groups.filter((g) => takes(fitting, g) && !takes(n, g)));
    if (left) return left;
  }
  if (!Array.isArray(n.groepen)) return null;
  const had = ids(before?.groepen);
  if (!n.groepen.length && !root && (!o || had.length))
    return 'Kies minstens één groep voor deze toets.';
  // Also refused: a group that fitted the exam before it moved, and no longer does.
  const fitted = before && anyone(before);
  const wrong = ids(n.groepen).find((g) => {
    const group = groups.find((x) => x.id === g);
    const checked = !had.includes(g) || (!!group && !!fitted && takes(fitted, group));
    return checked && !(group && takes(fitting, group));
  });
  if (wrong !== undefined) {
    const group = groups.find((x) => x.id === wrong);
    return `Groep ${group ? name(group) : wrong} past niet bij de schoolsoort, de jaarlaag en het vak van deze toets.`;
  }
  const after = spans(school, n, groups);
  return after > 1 && (!before || after > spans(school, before, groups))
    ? 'De groepen en vakken van één toets horen bij één categorie. Kies groepen van één schoolsoort en vak, of van een combinatie in Vakken & secties.'
    : null;
}

function guardExam(
  files: LockFiles,
  rel: string,
  year: string,
  id: string,
  next: unknown,
): string | null {
  if (next !== null) {
    const problem = examVakProblem(schoolOf(files), obj(next));
    if (problem) return problem;
  }
  const old = files.json(rel);
  if (old === null) return next === null ? null : guardGroepen(files, year, id, null, obj(next));
  const o = obj(old);
  const vak = text(obj(next).subject) || text(o.subject);
  if (next === null) {
    if (attemptsOf(files, year, id).length)
      return 'Er zijn herkansingen gekoppeld aan deze toets. Verwijder die eerst.';
    return examHasData(files, year, vak, id)
      ? 'Er zijn scores ingevoerd voor deze toets, de toets kan dus niet worden verwijderd.'
      : null;
  }
  const n = obj(next);
  const qids = (e: Obj) => list(e.questions).map((q) => String(obj(q).id));
  const kept = new Set(qids(n));
  if (qids(o).some((q) => !kept.has(q)) && examHasData(files, year, vak, id))
    return 'Er zijn scores ingevoerd voor deze toets: een bestaande vraag kan niet meer worden verwijderd.';
  if (isTotalExam(n) !== isTotalExam(o) && examHasData(files, year, vak, id))
    return 'Er zijn scores ingevoerd voor deze toets: "Alleen puntentotaal" ligt vast.';
  const vakken = guardVakken(files, year, vak, id, o, n);
  if (vakken) return vakken;
  if (n.kind === 'po' || o.kind === 'po') {
    const changed = PO_SCOPE_FIELDS.filter(([k]) => !same(o[k], n[k])).map(([, l]) => l);
    const root = text(n.parent_id) || text(o.parent_id) || id;
    const family = [root, ...attemptsOf(files, year, root)];
    if (changed.length && family.some((e) => examHasData(files, year, vak, e)))
      return `Er zijn al scores voor deze PO: ${changed.join(', ')} ligt vast.`;
  }
  return guardGroepen(files, year, id, o, n);
}

/** Tests (every year), rubrics and opdrachten that link the observatie. */
function obsLinks(files: LockFiles, id: string) {
  const tests = files.years().flatMap((year) =>
    files
      .dir(`${year}/exams`)
      .map(({ data }) => ({ year, e: obj(data) }))
      .filter(({ e }) => ids(e.obs_ids).includes(id)),
  );
  const rubrics = files
    .dir('rubrics')
    .map(({ data }) => obj(data))
    .filter(
      (r) =>
        ids(r.obs_ids).includes(id) ||
        list(r.categories).some((c) => ids(obj(c).obs_ids).includes(id)),
    );
  const opdrachten = files
    .opdrachten()
    .map(obj)
    .filter((o) => ids(o.observaties).includes(id));
  return { tests, rubrics, opdrachten };
}

function guardObs(files: LockFiles, rel: string, id: string, next: unknown): string | null {
  const old = files.json(rel);
  if (old === null) return null;
  const links = obsLinks(files, id);
  if (next === null) {
    const names = [
      ...links.tests.map(({ year, e }) => `toets ${text(e.title) || '?'} (${year})`),
      ...links.rubrics.map((r) => `rubric ${text(r.naam) || '?'}`),
      ...links.opdrachten.map((o) => `opdracht ${text(o.naam) || '?'}`),
    ];
    return names.length
      ? `Deze observatie is gekoppeld en kan dus niet worden verwijderd: ${names.join(', ')}.`
      : null;
  }
  // Decision 12 through the form's rule (domain/obs-locks.ts): a locked value may not go.
  const scope = (v: unknown) => {
    const x = obj(v);
    const subjects = ids(x.subjects);
    return {
      jaarlagen: ids(x.jaarlagen),
      schoolsoort: ids(x.schoolsoort),
      subjects,
    };
  };
  const scopes: ObsLinkScopes = {
    tests: links.tests.map(({ e }) => ({
      jaarlaag: e.jaarlaag as string,
      schoolsoort: ids(e.schoolsoort),
      subject: text(e.subject),
      vakken: examVakken(e),
    })),
    rubrics: links.rubrics.map((r) => ({
      jaarlagen: ids(r.jaarlagen),
      schoolsoort: ids(r.schoolsoort),
      subject: text(r.subject),
    })),
  };
  const now = scope(next);
  const locked = obsLockedValues(scopes, scope(old), now);
  const gone = [
    ...locked.jaarlagen
      .filter((j) => now.jaarlagen.length && !now.jaarlagen.includes(j))
      .map((j) => `jaarlaag ${j}`),
    ...locked.schoolsoort.filter((s) => now.schoolsoort.length && !now.schoolsoort.includes(s)),
  ];
  // A test keeps one of its vakken, a rubric (and a test without) one of its sectie.
  const school = schoolOf(files);
  for (const l of [...scopes.tests, ...scopes.rubrics]) {
    const want = 'vakken' in l ? (l.vakken ?? []) : [];
    const fits = (subjects: readonly string[]) =>
      want.length
        ? subjects.some((x) => want.includes(x))
        : vakkenFit(subjects, l.subject ?? '', school);
    if (!fits(scope(old).subjects) || fits(now.subjects)) continue;
    const label = want.length
      ? `vak ${want.map((v) => vakNaam(v, school)).join('/')}`
      : `vak ${sectieNaam(l.subject ?? '', school)}`;
    if (!gone.includes(label)) gone.push(label);
  }
  // The toetstype rule (decision 23, edit-locks 2.6): a linked test keeps Toets, a linked
  // rubric keeps PO (as the core's `misfits`).
  const tt = (v: unknown) => {
    const t = obj(v).toetstypes;
    return Array.isArray(t) ? t.map(String) : [];
  };
  const had = tt(old);
  const has = tt(next);
  if (links.tests.length && had.includes('toets') && !has.includes('toets'))
    gone.push('toetstype Toets');
  if (links.rubrics.length && had.includes('po') && !has.includes('po')) gone.push('toetstype PO');
  return gone.length
    ? `Deze observatie is gekoppeld, dus dit blijft erin: ${gone.join('; ')}.`
    : null;
}

/**
 * The edit-lock refusal for writing `next` to `rel` (null = deleting it), or null. Only for the
 * files the core guards.
 */
export function lockGuard(files: LockFiles, rel: string, next: unknown): string | null {
  const students = /^(\d{4}-\d{4})\/students-\1\.json$/.exec(rel);
  if (students)
    return next === null
      ? 'Het leerlingenbestand van een schooljaar wordt niet verwijderd.'
      : guardStudents(files, rel, students[1]!, next);
  if (/^\d{4}-\d{4}\/groups\/[^/]+\.json$/.test(rel)) return guardGroup(files, rel, next);
  const exam = /^(\d{4}-\d{4})\/exams\/([^/]+)\.json$/.exec(rel);
  if (exam) return guardExam(files, rel, exam[1]!, exam[2]!, next);
  const obs = /^observaties\/([^/]+)\.json$/.exec(rel);
  if (obs) return guardObs(files, rel, obs[1]!, next);
  if (/^eindtermen\/[^/]+\.json$/.test(rel)) return guardLijst(files, rel, next);
  if (rel === 'school.json' && next !== null) return guardSchool(files, next);
  return null;
}

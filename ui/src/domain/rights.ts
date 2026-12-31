// SPDX-License-Identifier: AGPL-3.0-or-later

// Roles and rights (step 35; ADR-0006 "Roles and rights", PLAN-2 decisions 78-80). The core
// (`maatwerk-core::rights`) refuses a score write the session may not make; this module is the
// same rule for the UI (which cells are locked) and the mock backend. Pure.

import {
  sectieOf,
  takesExam,
  vakkenFit,
  vakSchool,
  type TakerExam,
  type TakerGroup,
} from './vakken';

export interface GroupLike extends TakerGroup {
  subject?: string;
  name?: string;
  docenten?: readonly string[];
  student_ids?: readonly string[];
}

export interface ExamLike extends TakerExam {
  kind?: string;
  obs_ids?: readonly string[];
  projectgroepen?: readonly { id: string; student_ids: readonly string[] }[];
}

type Rec = Record<string, unknown> | null | undefined;

const EXAM_KEYS = ['scores', 'overrides', 'observations', 'po'] as const;
const FREE_KEYS = new Set(['_meta', 'student_id']);

/** The voorzitter and secretaris of `vak` in `school.json`. */
export function bestuurOf(
  school: { secties?: Record<string, { voorzitter?: string | null; secretaris?: string | null }> },
  vak: string,
): string[] {
  const s = school.secties?.[vak];
  return [s?.voorzitter, s?.secretaris].filter((id): id is string => !!id);
}

/**
 * The students of the user's groups of `vak` (groups whose `docenten` name the user); with
 * `exam`, only the groups that take it (`takesExam`).
 */
export function ownStudentIds(
  groups: readonly GroupLike[],
  vak: string,
  userId: string,
  exam?: ExamLike | null,
): Set<string> {
  const out = new Set<string>();
  for (const g of groups) {
    if (g.subject?.toLowerCase() !== vak.toLowerCase()) continue;
    if (exam && !takesExam(g, exam)) continue;
    if (!strList(g.docenten).includes(userId)) continue;
    for (const s of strList(g.student_ids)) out.add(s);
  }
  return out;
}

/** `[year, vak, student]` of `<year>/scores/<vak>/<id>.json`, else null. */
export function scoreFile(relPath: string): [string, string, string] | null {
  const m = /^([^/]+)\/scores\/([^/]+)\/([^/]+)\.json$/i.exec(relPath);
  return m ? [m[1]!, m[2]!, m[3]!] : null;
}

/** As `rights::rtti_template_vak`: the vak key of `templates/rtti/<key>_<jaar>.json`, or of OBIT or Bloom, else null. */
export function rttiTemplateVak(relPath: string): string | null {
  const m = /^templates\/(?:rtti|obit|bloom)\/([^/]+)_([^/_]+)\.json$/i.exec(relPath);
  return m?.[1]?.toLowerCase() ?? null;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const entry = (rec: Rec, key: string, exam: string): unknown => {
  const m = rec?.[key];
  return isObj(m) ? m[exam] : undefined;
};
/** The ids (or texts) in a list: an id is a text, a number is none (as the core's `ids.rs`). */
export const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** Per exam id the entries that differ; `'*'` for any other key. */
export function changedExams(old: Rec, next: Rec): Set<string> {
  const out = new Set<string>();
  const keys = new Set([...Object.keys(old ?? {}), ...Object.keys(next ?? {})]);
  for (const key of keys) {
    if (FREE_KEYS.has(key)) continue;
    const a = old?.[key];
    const b = next?.[key];
    if (
      !(EXAM_KEYS as readonly string[]).includes(key) ||
      (a !== undefined && !isObj(a)) ||
      (b !== undefined && !isObj(b))
    ) {
      if (!same(a, b)) out.add('*');
      continue;
    }
    const am = (a ?? {}) as Record<string, unknown>;
    const bm = (b ?? {}) as Record<string, unknown>;
    for (const exam of new Set([...Object.keys(am), ...Object.keys(bm)]))
      if (!same(am[exam], bm[exam])) out.add(exam);
  }
  return out;
}

const nothingFor = (rec: Rec, exam: string) =>
  EXAM_KEYS.every((k) => entry(rec, k, exam) === undefined);

function keep(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  if (isObj(v)) return Object.keys(v).length > 0;
  return true;
}

function clean(v: unknown): unknown {
  return isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => keep(x))) : v;
}

/** The projectgroep's part of a PO entry, empty values left out (as the core). */
function groupGrading(rec: Rec, exam: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const scores = clean(entry(rec, 'scores', exam));
  if (keep(scores)) out.scores = scores;
  const obs = entry(rec, 'observations', exam);
  if (keep(obs)) out.observations = obs;
  const po = entry(rec, 'po', exam);
  if (isObj(po))
    for (const [k, v] of Object.entries(po))
      if (k !== 'projectgroep' && k !== 'ownLines' && keep(v)) out[`po.${k}`] = clean(v);
  for (const k of Object.keys(out)) if (!keep(out[k])) delete out[k];
  return out;
}

const sortedJson = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );

/**
 * Equal as JSON values, as the core's `same_json`: the key order does not matter, `7` and `7.0`
 * are one number (review 1.0 n41).
 */
const same = (a: unknown, b: unknown) => sortedJson(a) === sortedJson(b);

export interface ScoreWriteContext {
  /** The students of the user's groups of the score file's vak that fit `exam` (null: any). */
  own: (exam: ExamLike | null) => ReadonlySet<string>;
  exam: (examId: string) => ExamLike | null;
  /** Another member's score record of the same vak. */
  record: (studentId: string) => Rec;
}

/**
 * Whether a teacher (not bestuur of the vak, not the admin) may write `next` over `old` for
 * `student`: as `maatwerk_core::rights::check_json_write`.
 */
export function teacherMayWrite(
  student: string,
  old: Rec,
  next: Rec,
  ctx: ScoreWriteContext,
): boolean {
  const changed = changedExams(old, next);
  for (const examId of changed) {
    if (examId === '*') {
      if (!ctx.own(null).has(student)) return false;
      continue;
    }
    // Per exam: only the groups of its vakken count.
    if (ctx.own(ctx.exam(examId)).has(student)) continue;
    if (!examChangeAllowed(student, examId, old, next, ctx)) return false;
  }
  return true;
}

function examChangeAllowed(
  student: string,
  examId: string,
  old: Rec,
  next: Rec,
  ctx: ScoreWriteContext,
): boolean {
  const exam = ctx.exam(examId);
  if (!exam) return nothingFor(next, examId);
  if (exam.kind !== 'po') {
    for (const k of ['scores', 'overrides', 'po'])
      if (!same(entry(old, k, examId), entry(next, k, examId))) return false;
    const before = strList(entry(old, 'observations', examId));
    const after = strList(entry(next, 'observations', examId));
    const listed = strList(exam.obs_ids);
    return (
      after.every((o) => before.includes(o)) &&
      before.filter((o) => !after.includes(o)).every((o) => !listed.includes(o))
    );
  }
  const group = (exam.projectgroepen ?? []).find((g) => strList(g.student_ids).includes(student));
  if (!group) return nothingFor(next, examId);
  // Absent, null and [] are the same: no own lines.
  const own = (r: Rec) => {
    const v = (entry(r, 'po', examId) as Rec)?.ownLines;
    return Array.isArray(v) && v.length === 0 ? undefined : (v ?? undefined);
  };
  if (!same(own(old), own(next))) return false;
  const mine = ctx.own(exam);
  const members = strList(group.student_ids);
  if (members.some((m) => mine.has(m))) return true;
  // Ids only as text, as the core's `as_str` (review 35-36 n4).
  if (typeof group.id !== 'string') return false;
  const pg = (r: Rec): string | undefined => {
    const v = (entry(r, 'po', examId) as Rec)?.projectgroep;
    return typeof v === 'string' ? v : undefined;
  };
  if (pg(old) === group.id) return false;
  const grading = groupGrading(next, examId);
  // Clearing is a move only out of another projectgroep, or when there was nothing (review m3).
  if (!Object.keys(grading).length)
    return pg(old) !== undefined || !Object.keys(groupGrading(old, examId)).length;
  if (pg(next) !== group.id) return false;
  const want = sortedJson(grading);
  return members
    .filter((m) => m !== student)
    .some((m) => sortedJson(groupGrading(ctx.record(m), examId)) === want);
}

/**
 * Which students' scores the session may change (step 35, decision 78): `null` = every student
 * (bestuur of the vak, the admin), else the own students of the vak.
 */
export function editableStudents(
  groups: readonly GroupLike[],
  vak: string,
  userId: string,
  bestuurOrAdmin: boolean,
  exam?: ExamLike | null,
): Set<string> | null {
  return bestuurOrAdmin ? null : ownStudentIds(groups, vak, userId, exam);
}

/**
 * The lock tooltip of a group heading: who may change these scores (the group's teachers, the
 * voorzitter and the secretaris), in Dutch. A bestuur member who is not a teacher of the group
 * gets "(als Sectievoorzitter)" / "(als Sectiesecretaris)": logged in as a teacher, they may not
 * change these scores (manual check 35-36).
 */
export interface BestuurName {
  name: string;
  role: 'voorzitter' | 'secretaris';
}

const BESTUUR_ROLE = { voorzitter: 'Sectievoorzitter', secretaris: 'Sectiesecretaris' } as const;

export function lockTitle(teachers: readonly string[], bestuur: readonly BestuurName[]): string {
  const roles = new Map<string, string[]>();
  for (const b of bestuur) {
    if (teachers.includes(b.name)) continue;
    const list = roles.get(b.name) ?? [];
    if (!list.includes(BESTUUR_ROLE[b.role])) list.push(BESTUUR_ROLE[b.role]);
    roles.set(b.name, list);
  }
  const who = [...teachers, ...[...roles].map(([name, r]) => `${name} (als ${r.join(' of ')})`)];
  if (!who.length)
    return 'Alleen-lezen: alleen de sectievoorzitter of -secretaris kan deze scores wijzigen.';
  const list =
    who.length === 1 ? who[0]! : `${who.slice(0, -1).join(', ')} of ${who[who.length - 1]!}`;
  return `Alleen-lezen: ${list} kan deze scores wijzigen.`;
}

/**
 * The forbidden message (the core's text). `inOwnGroup`: the student is in an own group that
 * does not fit the exam (review 53 m2).
 */
export function forbiddenMessage(student: string, inOwnGroup = false): string {
  const which = inOwnGroup ? ' voor deze toets' : '';
  return (
    `Je mag de scores van leerling ${student} niet wijzigen: die leerling zit niet in een van ` +
    `je groepen${which}. De docent van de leerling, de sectievoorzitter of de sectiesecretaris kan dat wel.`
  );
}

// ── Reads and the other writes (step 55a.3, docs/reference/rights.md) ───────────────────────
// As `maatwerk-core::rights::access`: what a file is, who reads it, who changes the files that
// have no rule of their own above (school, students, groups, exams, rubrics, observaties,
// photos). The mock backend uses these; the core is the rule.

export type PathKind =
  | { kind: 'config' | 'school' | 'settings' | 'user' | 'presence' | 'students' }
  | { kind: 'group' | 'exam' | 'observatie' | 'rubric' | 'berichten' | 'other' }
  | { kind: 'photo'; stem: string }
  | { kind: 'score' | 'rtti' | 'eindtermen' | 'leerlijn'; vak: string }
  | { kind: 'opdracht'; id: string; json: boolean };

/** `eindtermen/<vak>_<soort>.json` and `leerlijn/<vak>_<soort>_<programma>.json`. */
const EINDTERMEN_RE =
  /^(eindtermen|leerlijn)\/(\d{4}|x-[a-z0-9]+(?:-+[a-z0-9]+)*)_(?:vmbo-(?:bb|kb|gl|tl)|havo|vwo)(?:_([a-z0-9]+(?:-+[a-z0-9]+)*))?\.json$/;
const YEAR_RE = /^\d{4}-\d{4}$/;
const isJson = (f: string): boolean => f.length > 5 && f.toLowerCase().endsWith('.json');

/** As `rights::kind_of`. */
export function pathKind(relPath: string): PathKind {
  const parts = relPath.split('/');
  const low = parts.map((p) => p.toLowerCase());
  if (low[0] === 'berichten' || low[0] === 'berichten-gelezen') return { kind: 'berichten' };
  const [a = '', b = '', c = ''] = parts;
  const [la = '', lb = '', lc = ''] = low;
  if (parts.length === 1) {
    if (la === 'config.json') return { kind: 'config' };
    if (la === 'school.json') return { kind: 'school' };
    if (la === 'instellingen.json') return { kind: 'settings' };
  }
  if (parts.length === 2) {
    if (la === 'gebruikers' && isJson(b)) return { kind: 'user' };
    if (la === 'afbeeldingen') {
      // As the core's `rsplit_once('.')`: ".png" has the stem "" (review 1.0 n40).
      const dot = b.lastIndexOf('.');
      return { kind: 'photo', stem: dot >= 0 ? b.slice(0, dot) : b };
    }
    if (la === 'aanwezigheid' && isJson(b)) return { kind: 'presence' };
    if (la === 'observaties' && isJson(b)) return { kind: 'observatie' };
    if (la === 'rubrics' && isJson(b)) return { kind: 'rubric' };
    if (YEAR_RE.test(a) && lb === `students-${a}.json`) return { kind: 'students' };
  }
  if (parts.length === 3 && YEAR_RE.test(a) && isJson(c)) {
    if (lb === 'groups') return { kind: 'group' };
    if (lb === 'exams') return { kind: 'exam' };
  }
  if (la === 'opdrachten' && b && parts.length >= 3)
    return { kind: 'opdracht', id: b, json: parts.length === 3 && lc === 'opdracht.json' };
  const score = scoreFile(relPath);
  if (score) return { kind: 'score', vak: score[1] };
  const rtti = rttiTemplateVak(relPath);
  if (rtti) return { kind: 'rtti', vak: rtti };
  // Only the exact name (`bestand::LijstNaam::of_path`): another spelling is nobody's.
  const [, dir, vak = '', programma] = EINDTERMEN_RE.exec(relPath) ?? [];
  if (dir === 'eindtermen' && !programma) return { kind: 'eindtermen', vak };
  if (dir === 'leerlijn' && programma) return { kind: 'leerlijn', vak };
  return { kind: 'other' };
}

/** A login as the mock holds it: `docent:<vak>`, `bestuur:<vak>`, `beheer`, `gast:<vak>`. */
export interface Login {
  userId: string;
  role: string;
}

/** The vak of a role, as `Access::vak`; a bare `docent` has none. */
export function roleVak(role: string): string | null {
  return /^(?:docent|bestuur|gast):(.+)$/.exec(role)?.[1] ?? null;
}

const readsVak = (role: string, vak: string): boolean =>
  role === 'beheer' || roleVak(role)?.toLowerCase() === vak.toLowerCase();

/** As `Access::reads_eindtermen`: the sectie that has the vak, and the admin (M5 decision 50). */
export function readsEindtermen(role: string, vak: string, school = vakSchool()): boolean {
  const sectie = sectieOf(vak, school)?.toLowerCase();
  return role === 'beheer' || (!!sectie && roleVak(role)?.toLowerCase() === sectie);
}

const subjectOf = (v: unknown): string | null => {
  const s = (v as { subject?: unknown } | null | undefined)?.subject;
  return typeof s === 'string' ? s : null;
};

/**
 * As `Access::may_read`: config, school, users and photos for everyone; the rest after a login.
 * `value` is the file's content (null when it is not known: judged by its path only);
 * `opdrachtVakken` the `vakken` of the opdracht's `opdracht.json` (a gast's reads).
 */
export function mayReadPath(
  login: Login | null,
  relPath: string,
  value: unknown,
  opdrachtVakken: () => readonly string[] | null = () => null,
  school = vakSchool(),
): boolean {
  const k = pathKind(relPath);
  if (k.kind === 'config' || k.kind === 'school' || k.kind === 'user' || k.kind === 'photo')
    return true;
  if (!login) return false;
  const role = login.role;
  switch (k.kind) {
    case 'presence':
    case 'students':
    case 'observatie':
      return true;
    case 'group':
    case 'exam':
    case 'rubric': {
      if (value === null || value === undefined) return true;
      const s = subjectOf(value);
      return s !== null && readsVak(role, s);
    }
    case 'score':
      return readsVak(role, k.vak);
    case 'rtti':
      return readsVak(role, sectieOf(k.vak, school) ?? k.vak);
    case 'eindtermen':
    case 'leerlijn':
      return readsEindtermen(role, k.vak, school);
    case 'settings':
      return role === 'beheer';
    case 'opdracht': {
      if (!role.startsWith('gast:')) return true;
      // As an exam: `opdracht.json` is judged by its content once that is read.
      if (k.json && (value === null || value === undefined)) return true;
      const vakken = k.json ? strList((value as { vakken?: unknown }).vakken) : opdrachtVakken();
      return vakken !== null && vakkenFit(vakken, roleVak(role)!, school);
    }
    default:
      return false;
  }
}

const BESTUUR_GROUP_FIELDS = new Set(['docenten', 'student_ids', '_meta']);
/** The group without the fields the bestuur may change, compared by value (review 1.0 n40). */
const withoutBestuurFields = (v: unknown): string => {
  const o = isObj(v) ? v : {};
  return sortedJson(
    Object.fromEntries(Object.entries(o).filter(([k]) => !BESTUUR_GROUP_FIELDS.has(k))),
  );
};

/** `school.json` without its stamp and the combinations of `sectie`, to compare. */
const withoutCombinaties = (v: unknown, sectie: string): string => {
  const without = (o: object, fields: string[]) =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !fields.includes(k)));
  const school = without(isObj(v) ? v : {}, ['_meta']);
  const secties = isObj(school.secties) ? school.secties : {};
  const own = secties[sectie];
  if (!isObj(own)) return sortedJson(school);
  const rest = without(own, [
    'combinaties',
    'combinatiesBevestigd',
    'onderwerpTelling',
    'taxonomie',
  ]);
  return sortedJson({ ...school, secties: { ...secties, [sectie]: rest } });
};

/**
 * As `check_other_write` for a logged-in writer (not a gast, a deactivated user or a bare
 * `docent`: those the caller refuses first): the refusal message, or null. `old` the stored
 * file (null: new), `next` the new content (null: a delete).
 */
export function otherWriteRefusal(
  login: Login,
  kind: PathKind,
  old: unknown,
  next: unknown,
  school = vakSchool(),
): string | null {
  if (kind.kind === 'config' || kind.kind === 'other')
    return 'Dit bestand wijzigt Maatwerk alleen zelf.';
  if (kind.kind === 'eindtermen' || kind.kind === 'leerlijn') {
    // As `check_eindtermen_write` (M5 decision 50).
    if (next == null)
      return 'Eindtermen en een doorlopende leerlijn worden niet verwijderd: toetsen en opdrachten verwijzen ernaar.';
    const bestuur = login.role === 'beheer' || login.role.startsWith('bestuur:');
    return bestuur && readsEindtermen(login.role, kind.vak, school)
      ? null
      : 'Alleen de sectievoorzitter, de sectiesecretaris of de beheerder wijzigt de eindtermen en de doorlopende leerlijn van een vak.';
  }
  if (login.role === 'beheer') return null;
  const vak = roleVak(login.role) ?? '';
  const fitsVak = (v: unknown) => subjectOf(v)?.toLowerCase() === vak.toLowerCase();
  switch (kind.kind) {
    case 'photo':
      return kind.stem === login.userId
        ? null
        : "Je mag alleen je eigen foto wijzigen; het logo, het watermerk en de foto's van anderen wijzigt de beheerder.";
    case 'school': {
      // M3 decision 57: of a 1.3 school the bestuur changes only its own combinations.
      const ok =
        login.role.startsWith('bestuur:') &&
        next != null &&
        (old as { vakken?: unknown } | null)?.vakken !== undefined &&
        withoutCombinaties(old, vak) === withoutCombinaties(next, vak);
      return ok
        ? null
        : 'Alleen de beheerder mag dit wijzigen; de sectievoorzitter of -secretaris wijzigt alleen de combinaties, de onderwerptelling en de taxonomie van de eigen sectie.';
    }
    case 'students':
    case 'settings':
      return 'Alleen de beheerder mag dit wijzigen.';
    case 'group': {
      const ok =
        login.role.startsWith('bestuur:') &&
        old != null &&
        next != null &&
        fitsVak(old) &&
        withoutBestuurFields(old) === withoutBestuurFields(next);
      return ok
        ? null
        : 'Alleen de beheerder maakt groepen en wijzigt hun gegevens; de sectievoorzitter of -secretaris wijzigt de leerlingen en docenten van een groep van het vak.';
    }
    case 'exam':
    case 'rubric':
      if ((old == null || fitsVak(old)) && (next == null || fitsVak(next))) return null;
      return kind.kind === 'exam'
        ? 'Deze toets hoort bij een ander vak: je wijzigt alleen toetsen van je eigen vak.'
        : 'Deze rubric hoort bij een ander vak: je wijzigt alleen rubrics van je eigen vak.';
    case 'observatie': {
      const subjects = (v: unknown) => strList((v as { subjects?: unknown } | null)?.subjects);
      if (old != null && !vakkenFit(subjects(old), vak))
        return 'Deze observatie hoort bij een ander vak: je wijzigt alleen observaties van je eigen vak.';
      if (next != null)
        return vakkenFit(subjects(next), vak)
          ? null
          : 'Een observatie moet bij je eigen vak blijven horen: kies dat vak bij Vakken.';
      const alone = old == null || subjects(old).every((s) => vakkenFit([s], vak));
      return alone
        ? null
        : 'Deze observatie hoort ook bij een andere sectie. Vraag de beheerder hem te verwijderen.';
    }
    default:
      return 'Dit mag je met je inlog niet wijzigen.';
  }
}

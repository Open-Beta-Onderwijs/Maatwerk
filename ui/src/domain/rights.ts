// SPDX-License-Identifier: AGPL-3.0-or-later

// Roles and rights (step 35; ADR-0006 "Roles and rights", PLAN-2 decisions 78-80). The core
// (`maatwerk-core::rights`) refuses a score write the session may not make; this module is the
// same rule for the UI (which cells are locked) and the mock backend. Pure.

/** The role string the backend gets at login. */
export type BackendRole = 'docent' | 'beheer' | `bestuur:${string}`;

export interface GroupLike {
  subject?: string;
  name?: string;
  subcategory?: string | null;
  docenten?: readonly (string | number)[];
  student_ids?: readonly (string | number)[];
}

export interface ExamLike {
  kind?: string;
  subcategory?: string | null;
  obs_ids?: readonly string[];
  projectgroepen?: readonly { id: string; student_ids: readonly (string | number)[] }[];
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

const WIS_SUBS = ['wisa', 'wisb', 'wisc', 'wisd'];

/** An exam's wiskunde bovenbouw subcategory, lower case; null: every group fits. */
export function examWisSub(
  exam: { subcategory?: string | null } | null | undefined,
): string | null {
  const s = (exam?.subcategory ?? '').toLowerCase();
  return WIS_SUBS.includes(s) ? s : null;
}

/** A group's wiskunde subcategory: the field, else from the name ("4wisB2" -> `wisb`). */
export function groupWisSub(g: { subcategory?: string | null; name?: string }): string | null {
  const field = (g.subcategory ?? '').toLowerCase();
  if (field) return field;
  const name = (g.name ?? '').toLowerCase();
  return ['wisd', 'wisc', 'wisb', 'wisa'].find((s) => name.includes(s)) ?? null;
}

/**
 * Whether a group belongs to an exam's roster and lock (user, 2026-12-09): a wiskunde bovenbouw
 * exam (wisa-wisd) takes only the groups of its subcategory; any other exam every group. A group
 * whose subcategory is unknown (a CSV-imported "4awi") fits every exam (lenient, user
 * 2026-12-09, review 53 M2). As `maatwerk-core::rights::scores`.
 */
export function groupFitsExam(
  g: { subcategory?: string | null; name?: string },
  exam: { subcategory?: string | null } | null | undefined,
): boolean {
  const want = examWisSub(exam);
  const sub = groupWisSub(g);
  return !want || !sub || sub === want;
}

/**
 * The students of the user's groups of `vak` (groups whose `docenten` name the user); with
 * `exam`, only the groups that fit it (`groupFitsExam`).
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
    if (!groupFitsExam(g, exam)) continue;
    if (!(g.docenten ?? []).some((d) => String(d) === userId)) continue;
    for (const s of g.student_ids ?? []) out.add(String(s));
  }
  return out;
}

/** `[year, vak, student]` of `<year>/scores/<vak>/<id>.json`, else null. */
export function scoreFile(relPath: string): [string, string, string] | null {
  const m = /^([^/]+)\/scores\/([^/]+)\/([^/]+)\.json$/i.exec(relPath);
  return m ? [m[1]!, m[2]!, m[3]!] : null;
}

/**
 * As `rights::rtti_template_vak` (step 45): the vak of `templates/rtti/<key>_<jaar>.json`, the
 * key itself or `wi` for the bovenbouw variants `wisa`..`wisd`; else null.
 */
export function rttiTemplateVak(relPath: string): string | null {
  const m = /^templates\/rtti\/([^/]+)_([^/_]+)\.json$/i.exec(relPath);
  if (!m?.[1]) return null;
  const key = m[1].toLowerCase();
  return /^wis[a-d]$/.test(key) ? 'wi' : key;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const entry = (rec: Rec, key: string, exam: string): unknown => {
  const m = rec?.[key];
  return isObj(m) ? m[exam] : undefined;
};
const strList = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x) => typeof x === 'string' || typeof x === 'number').map(String)
    : [];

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
export function groupGrading(rec: Rec, exam: string): Record<string, unknown> {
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

/** Equal as JSON values (key order does not matter, as in the core). */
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
    // Per exam: a wiskunde bovenbouw exam counts only its subcategory's groups.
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
    // As the core's `str_list`: numbers count as their text (review 35-36 n4).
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
  if (group.student_ids.some((m) => mine.has(String(m)))) return true;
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
  return group.student_ids
    .map(String)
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

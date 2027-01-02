// SPDX-License-Identifier: AGPL-3.0-or-later

// Data the rapport dialog builds for the Typst report (business-rules.md
// section 8, typst-contract.md section 2). Ported from modals/rapport.js;
// pinned by tests/golden/logic/rapport.json, except the quirks fixed in the
// port: T26 (non-numeric score), T27 (`$` guard) and B9 (wiskunde advice file).
// The numbers come from the core (crates/maatwerk-grades, decisions 4, 5, 6, 15, 16, 17).

import {
  examTakers,
  examVakken,
  namingGroups,
  sectieKeys,
  sectieNaam,
  vakkenInJaarlaag,
  vakNaam,
} from './vakken';
import { formatCompact, formatGrade, formatNumber } from './format';
import { eigenCijfers, toetsNiveaus } from './cijfer-niveaus';
import { calcResults, qKind, type Points, type RttiCategory } from './grades';
import {
  adviceBracket,
  classQuestions,
  ranking,
  rapportBin,
  rapportBins,
  rapportNiveaus,
  rapportTopics,
  rapportTotals,
  studentGroup,
  type ClassQuestion,
  type RapportTopic,
  pct,
  scorePoints,
  type Telling,
  type TopicLinks,
} from './statistics';
import { compareStudents, fullName, studentJaarlaag } from './ids';
import {
  adviesNiveaus,
  STANDAARD_GRENZEN,
  tekstenPad,
  type AdviesData,
  type Grenzen,
} from './niveau-teksten';
import { marks, normKeuze, normVan } from './norm-keuze';
import type { Onderwerpen } from './onderwerp-keuze';
import { onderwerpIndeling, type Leerling, type OnderwerpIndeling } from './onderwerp-resultaten';
import { examQuestionLabels, examStructureMode } from './question-structure';
import { metNiveaus, niveausVan, niveauVan, TAXONOMIEEN, taxonomieVan } from './taxonomie';
import { isTotalExam } from './total-exam';
import {
  type Exam,
  type Group,
  type Niveau,
  type Observatie,
  type QuestionScores,
  type ScoreRecord,
  type Student,
} from './types';

/**
 * The RTTI colours in the printed rapport (user 2026-11-30). The same shades as the app's fills
 * (`NIVEAU_HEX`), but a list of its own: a change of look in the app never changes a rapport.
 * Until step 43 the rapport kept the reference's #5cb85c/#5bc0de/#f0ad4e/#d9534f.
 */
const RAPPORT_RTTI: Readonly<Record<string, string>> = {
  R: '#3a9a4a',
  T1: '#2a9fc4',
  T2: '#e0922f',
  I: '#d24a45',
};

function lerpHex(hex1: string, hex2: string, t: number): string {
  const h = (hex: string) => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const [r1, g1, b1] = h(hex1) as [number, number, number],
    [r2, g2, b2] = h(hex2) as [number, number, number];
  return (
    '#' +
    [r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t]
      .map((c) => Math.round(c).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Dot colour of a question: grey (not entered), red (0) via yellow to green (full marks). */
export function scoreDotColor(score: number | null, max: number): string {
  // T26: a score that is not a number is shown like an empty one (was "#NaNNaNNaN").
  if (score === null || Number.isNaN(score)) return '#b0b8c1'; // grey — not entered
  if (score <= 0) return '#e57373'; // red — zero
  if (score >= max) return '#66bb6a'; // green — full marks
  const t = score / max;
  return t <= 0.5
    ? lerpHex('#e57373', '#ffd54f', t * 2)
    : lerpHex('#ffd54f', '#66bb6a', (t - 0.5) * 2);
}

export interface Vraag {
  label: string;
  /** The letter of its level, whatever the taxonomie; empty without one. */
  rtti: string;
  kind: string;
  rtti_color: string;
  /** Points, or null when not entered (also for a score that is not a number, T26). */
  score: number | null;
  max: number;
  /** Null when nobody in the exam's groups has a score for it (M3 decision 102, M5 decision 170). */
  class_avg: number | null;
  class_pct: number | null;
  dot_color: string;
}

const isNotEntered = (v: unknown) =>
  v === undefined || v === null || String(v).toUpperCase() === 'N';

/**
 * The per-question data of one student. `classResults` is the class's result per question,
 * from `classQuestions`, null for a question without one. An "alleen puntentotaal" exam (decision 99) has
 * the rows P, B, D, labelled by id, without the bonus or diag. row when its maximum is 0.
 */
function assembleVragen(
  exam: Pick<Exam, 'questions' | 'structureMode' | 'taxonomie'>,
  questionScores: QuestionScores | undefined,
  classResults: (ClassQuestion | null)[],
): Vraag[] {
  const total = isTotalExam(exam);
  const labels = examQuestionLabels(exam);
  const taxonomie = taxonomieVan(exam);
  const rows = exam.questions.map((q, i) => {
    const raw = questionScores?.[q.id];
    // N, empty and invalid (text, negative, over the maximum) earn nothing: shown as "N / max"
    // with a grey dot (T26, decisions 4 and 5). The check is the grade rules' (step 38 answer D).
    const score = isNotEntered(raw) ? null : scorePoints(raw, q.max_points);
    const result = classResults[i];

    const label = total ? q.id : (labels.get(q.id) ?? q.id);

    return {
      label,
      rtti: niveauVan(q, taxonomie),
      kind: qKind(q),
      rtti_color: RAPPORT_RTTI[q.rtti] ?? '#888888',
      score,
      max: q.max_points,
      class_avg: result?.classAvg ?? null,
      class_pct: result?.classPct ?? null,
      dot_color: scoreDotColor(score, q.max_points),
    };
  });
  return total ? rows.filter((v) => v.kind === 'normal' || v.max > 0) : rows;
}

/** A line of the block Onderwerpen (M5 decisions 57, 158 to 162). */
interface RapportOnderwerp {
  naam: string;
  /** The labels of its normal questions: "1, 10", or "1a, 2" (`vragenPerLijn`). */
  vragen: string;
  /** Points with one decimal, for the graph. */
  score: number;
  max: number;
  /** Whole, from the unrounded points. */
  pct: number;
  /** Null ("—", no diamond) when one of its questions has no result of the class. */
  class_avg: number | null;
  class_pct: number | null;
  dot_color: string;
}

export interface RapportOnderwerpen {
  rijen: RapportOnderwerp[];
  /** Verdeelde punten, and a question counts for more than one: a line explains the parts. */
  verdeeld: boolean;
}

/** What the questions of the exam are linked to, and how the sectie counts them. */
export interface OnderwerpInput {
  onderwerpen: Onderwerpen;
  telling: Telling;
}

/** The normal questions per line; of `II3` and `B3` only the number (M5 decision 168). */
function vragenPerLijn(exam: Exam, links: TopicLinks): Map<string, string[]> {
  const labels = ['roman', 'alpha2'].includes(examStructureMode(exam))
    ? new Map(exam.questions.map((q) => [q.id, String(q.number)]))
    : examQuestionLabels(exam);
  const uit = new Map<string, string[]>();
  for (const q of exam.questions.filter((x) => qKind(x) === 'normal'))
    for (const { item } of links[q.id] ?? [])
      uit.set(item, [...(uit.get(item) ?? []), labels.get(q.id) ?? q.id]);
  return uit;
}

/**
 * The block Onderwerpen of one student: the lines of their own schoolsoorten and vak, by the code of
 * their subdomein (M5 decision 172). An unknown onderwerp keeps its part and has no line (M5 decision 159). Null without
 * a line. `punten`: that student's result of `rapportTopics`.
 */
function assembleOnderwerpen(
  exam: Exam,
  indeling: OnderwerpIndeling,
  telling: Telling,
  student: Leerling,
  punten: Record<string, RapportTopic>,
): RapportOnderwerpen | null {
  const links = indeling.links(student);
  const vragen = vragenPerLijn(exam, links);
  const regels = indeling.regels(student).filter((r) => punten[r.key]?.pct != null);
  const vakken = new Set(regels.map((r) => r.vak));
  const rijen = regels.map(({ key, vak, naam }): RapportOnderwerp => {
    const p = punten[key]!;
    return {
      // Only when the student's own vak is not known.
      naam: vakken.size > 1 ? `${naam} (${vakNaam(vak)})` : naam,
      vragen: (vragen.get(key) ?? []).join(', '),
      score: p.scored,
      max: p.max,
      pct: p.pct!,
      class_avg: p.classAvg,
      class_pct: p.classPct,
      dot_color: scoreDotColor(p.scored, p.max),
    };
  });
  if (!rijen.length) return null;
  // The points of a question are divided within one vak.
  const gedeeld = exam.questions.some((q) => {
    const perVak = (links[q.id] ?? []).map((l) => l.vak);
    return qKind(q) === 'normal' && new Set(perVak).size < perVak.length;
  });
  return { rijen, verdeeld: telling === 'verdeeld' && gedeeld };
}

/** The block per student id, in one call. `all`: the scores of the class, as for the Scoretabel. */
function onderwerpBlokken(
  exam: Exam,
  indeling: OnderwerpIndeling,
  telling: Telling,
  students: readonly (Leerling & { id: string; questionScores: QuestionScores })[],
  all: QuestionScores[],
): Map<string, RapportOnderwerpen | null> {
  // The same object for students that share them.
  const links = [...new Set(students.map((s) => indeling.links(s)))];
  const punten = rapportTopics(
    exam,
    links,
    students.map((s) => ({
      questionScores: s.questionScores,
      links: links.indexOf(indeling.links(s)),
    })),
    all,
    telling,
  );
  return new Map(
    students.map((s, i) => [s.id, assembleOnderwerpen(exam, indeling, telling, s, punten[i]!)]),
  );
}

/** The name of a sectie ("Wiskunde") or, for a vak key, of the vak. */
export function subjectDisplayName<S extends string | undefined>(subject: S): string | S {
  if (subject === undefined) return subject;
  return sectieKeys().includes(subject) ? sectieNaam(subject) : vakNaam(subject);
}

export function getScoreBracket(
  scored: number,
  max: number,
  grenzen: Grenzen,
): 'laag' | 'midden' | 'hoog' {
  return adviceBracket(scored, max, grenzen);
}

/**
 * Prepares the rapport payload for JSON (review 5a M1). The reference serialised it with
 * `toTypst` (main.js:558-574): `undefined` became `none` and a non-finite number became `0`.
 * JSON would drop `undefined` keys (the template then fails on the missing key) and turn `NaN`
 * into `null`; this restores the `toTypst` values: `undefined` -> `null`, non-finite -> `0`.
 */
export function normaliseForTypst(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (Array.isArray(value)) return value.map(normaliseForTypst);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normaliseForTypst(v)]));
  }
  return value;
}

/**
 * Guards a text that the template evaluates as Typst markup against an
 * unclosed math delimiter: with an odd number of `$` they are all escaped and
 * a red warning is put in front. T27: the warning's own `$` is escaped too;
 * in the reference it was not, so the guard itself broke the rapport.
 */
export function sanitizeTypstMarkup(text: string): string {
  // An escape (`\` plus any character, so `\$` and `\\`) is matched first and kept as it is;
  // only unescaped `$` count (review 5a M2). Same rule as `_guard_markup` in rapport.typ.
  const escapeOrDollar = /\\[\s\S]|\$/g;
  const dollarCount = (text.match(escapeOrDollar) ?? []).filter((m) => m === '$').length;
  if (dollarCount % 2 !== 0) {
    const escaped = text.replace(escapeOrDollar, (m) => (m === '$' ? '\\$' : m));
    return `#text(fill: red, weight: "bold")[\\$-teken niet gesloten — controleer de tekst: ] ${escaped}`;
  }
  return text;
}

export interface RapportObservatie {
  icon: string;
  naam: string;
  uitleg: unknown;
  leeradvies: string;
}

export interface LeeradviesRow {
  cat: string;
  score_str: string;
  advies: string;
}

/** The categories with an advice row: R, T1, T2 and I (B11, decision 15). */
const ADVICE_CATS: RttiCategory[] = ['R', 'T1', 'T2', 'I'];

/** `cats`: the levels with an advice row, of OBIT and Bloom all but the highest (M6 decision 55). */
export function buildLeeradviesRows(
  totals: Record<string, Points>,
  adviesData: AdviesData | null,
  observaties: RapportObservatie[],
  cats: readonly string[] = ADVICE_CATS,
): LeeradviesRow[] {
  const rows: LeeradviesRow[] = [];

  for (const cat of cats) {
    const { scored, max } = totals[cat] ?? { scored: 0, max: 0 };
    if (max === 0) continue;

    const share = pct(scored, max);
    const score_str = `${formatCompact(scored)} / ${formatNumber(max)} (${share}%)`;

    let advies = '—';
    if (adviesData) {
      // T10: a file without `grenswaarden` (or without this category) uses the defaults;
      // the reference failed on it.
      const grenzen = adviesData.grenswaarden?.[cat] ?? STANDAARD_GRENZEN;
      const bracket = getScoreBracket(scored, max, grenzen);
      const text = (adviesData.leeradvies[cat]?.[bracket] ?? '').trim();
      advies = text ? sanitizeTypstMarkup(text) : '—';
    }

    rows.push({ cat, score_str, advies });
  }

  for (const obs of observaties) {
    const obsAdvies = obs.leeradvies.trim();
    rows.push({
      cat: obs.icon,
      score_str: '',
      advies: obsAdvies ? sanitizeTypstMarkup(obsAdvies) : '—',
    });
  }

  return rows;
}

/**
 * The file with the texts per level for an exam (M3 decision 69), of its taxonomie: of `vak` (a
 * student's own) when given, else of its only vak. Null without levels (Geen), and for an exam of
 * several vakken (decision 188): never the advice of another vak than the student's (decision 189,
 * review 53d M2).
 */
export function niveauTekstenFile(
  exam: Pick<Exam, 'subject' | 'vakken' | 'jaarlaag' | 'taxonomie'>,
  vak?: string | null,
): string | null {
  const taxonomie = taxonomieVan(exam);
  if (!metNiveaus(taxonomie)) return null;
  const vakken = examVakken(exam);
  const own = vakken.length
    ? vakken
    : vakkenInJaarlaag(exam.subject, exam.jaarlaag).map(([k]) => k);
  const key = vak ?? (own.length === 1 ? own[0] : null);
  return key ? tekstenPad(taxonomie, key, exam.jaarlaag) : null;
}

/**
 * The vak whose advice a student's rapport uses for an exam of several (decision 188): that of the
 * student's group for the exam (`groupId`, decision 17) when it is one of the exam's, else of
 * their first group that is; null for an exam of one or none (its own advice).
 */
export function studentAdviesVak(
  studentId: string,
  exam: Exam,
  groups: Group[],
  groupId: string | null,
): string | null {
  const vakken = examVakken(exam);
  if (vakken.length < 2) return null;
  const own = groups.filter(
    (g) => g.subject === exam.subject && g.student_ids.some((s) => String(s) === String(studentId)),
  );
  const fit = (g: Group) => (g.vak && vakken.includes(g.vak) ? g.vak : null);
  const chosen = own.find((g) => g.id === groupId);
  return (chosen && fit(chosen)) ?? own.map(fit).find((s) => s) ?? null;
}

/** The uitleg of these levels in an advice file, as the template reads it. */
const uitlegOf = (advies: AdviesData, letters: readonly string[]): Record<string, string> =>
  Object.fromEntries(letters.map((l) => [l, advies.uitleg?.[l] ?? '']));

/** One of the marks of a student for a toets with two of them. */
interface RapportCijfer {
  niveau: Niveau;
  grade: string;
  grade_num: number | null;
  grade_overridden: boolean;
  grade_bin: number | null;
  ranking: 'top10' | 'top20' | null;
}

/** What the template says of the cijferbepaling; nothing for the N-term with one mark. */
function normInfoOf(exam: Exam, niveaus: readonly Niveau[]): object {
  if (!exam.norm) return {};
  // A damaged norm gives no cijfer, so there is nothing to say about it.
  const onbekend = { methode: 'onbekend' };
  if (niveaus.length)
    return { norms: Object.fromEntries(niveaus.map((n) => [n, normVan(exam, n) ?? onbekend])) };
  return { norm: marks(normKeuze(exam))[0]?.norm ?? onbekend };
}

export interface RapportInput {
  exam: Exam;
  students: Student[];
  groups: Group[];
  recordOf: (student: Student) => ScoreRecord | null | undefined;
  observaties: Observatie[];
  /** The exam's advice (the uitleg; a student without an own vak's file). */
  adviesData: AdviesData;
  /** An exam of several vakken: per vak its own advice file, when it has one. */
  adviesByVak?: Record<string, AdviesData>;
  /** For the block Onderwerpen; without it no student has one. */
  onderwerpen?: OnderwerpInput | null;
}

/**
 * The students and exam info passed to renderRapportPdf (typst-contract.md
 * 2.1). Students of the exam's jaarlaag (by stamklas) and of its groups with any entry, `N`
 * included, or an overwritten grade (B10, decisions 4 and 6), sorted by group, then achternaam. A
 * student in a chosen group may be of another jaarlaag: one vak in a higher year (M3 decision 108).
 *
 * The class results (the average per question, the ranking lines, the histogram) count only the
 * students of the exam's groups, as its card and overview do (M3 decisions 47, 102, 108). A student
 * of the jaarlaag outside the groups has a rapport with their own numbers and those class results,
 * without a ranking line.
 *
 * The group name, and with it the order and the leeradvies of an exam of several vakken, is that of
 * the student's group among the exam's; for a student in none of those, of all their groups (M3
 * decision 110).
 */
export function buildRapportData({
  exam,
  students,
  groups,
  recordOf,
  observaties,
  adviesData,
  adviesByVak = {},
  onderwerpen = null,
}: RapportInput) {
  const examId = exam.id;
  const takers = examTakers(exam, groups);
  const reported = exam?.jaarlaag
    ? students.filter(
        (s) => studentJaarlaag(s) === String(exam.jaarlaag) || takers?.has(String(s.id)),
      )
    : students;

  const niveaus = toetsNiveaus(exam, reported, groups);
  const entries = reported
    .map((s, i) => {
      const rec = recordOf(s);
      const questionScores = rec?.scores?.[examId] ?? {};
      const override = rec?.overrides?.[examId];
      const hasScores = Object.keys(questionScores).length > 0;
      if (!hasScores && !override) return null;
      const res = calcResults(exam, questionScores, override, rec?.po?.[examId]);
      const { scored, normalMax } = res;
      // Of a toets with two marks those that this student gets (M6 decisions 50 and 80 to 82).
      const cijfers = eigenCijfers(res, niveaus?.[i]);
      const { grade, overridden } = cijfers?.[0] ?? res;
      const overschreven =
        cijfers?.some((c) => c.overridden) ?? typeof override?.cijfer === 'number';
      if (!hasScores && !overschreven) return null;
      const own = namingGroups(s.id, exam, groups);
      const groupId = studentGroup(s.id, exam, own);
      const group = groups.find((g) => g.id === groupId);
      const obsIds = rec?.observations?.[examId] ?? [];
      const obs = obsIds
        .map((id) => observaties.find((o) => o.id === id))
        .filter((o): o is Observatie => Boolean(o))
        .map((o) => ({
          icon: o.icon as string,
          naam: o.naam as string,
          uitleg: o.uitleg,
          leeradvies: (o.leeradvies as string | undefined) ?? '',
        }));
      const vak =
        studentAdviesVak(String(s.id), exam, own, groupId) ??
        studentAdviesVak(String(s.id), exam, groups, groupId);
      return {
        student: s,
        advies: (vak && adviesByVak[vak]) || adviesData,
        group,
        scored,
        normalMax,
        grade,
        overridden,
        cijfers,
        hasScores,
        questionScores,
        observaties: obs,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  entries.sort(
    (a, b) =>
      (a.group?.name ?? '').localeCompare(b.group?.name ?? '', 'nl') ||
      compareStudents(a.student, b.student),
  );

  const counts = (e: (typeof entries)[number]) => takers?.has(String(e.student.id)) ?? true;
  const counted = entries.filter(counts);
  const allQuestionScores = counted.filter((e) => e.hasScores).map((e) => e.questionScores);
  const allGrades = counted.flatMap((e) => (e.grade === null ? [] : [e.grade]));
  // Of two marks each over the students that get it (M6 decision 83).
  const gradesAt = (niveau: Niveau) =>
    counted.flatMap((e) => {
      const grade = e.cijfers?.find((c) => c.niveau === niveau)?.grade ?? null;
      return grade === null ? [] : [grade];
    });
  // The levels as the grade rules have them: with one damaged norm the other mark stays.
  const tweeNiveaus = (calcResults(exam, {}).cijfers ?? []).map((c) => c.niveau);
  const perNiveau = new Map(tweeNiveaus.map((n) => [n, gradesAt(n)] as const));
  const taxonomie = taxonomieVan(exam);
  const anders = taxonomie !== 'rtti';
  const letters = niveausVan(taxonomie).map((n) => n.letter);
  // A question nobody who counts has a score for: no average, not one of 0 (M5 decision 170). `N` and
  // an invalid score are scores, as in the average.
  const classResults = classQuestions(exam.questions, allQuestionScores).map((r, i) =>
    allQuestionScores.some((s) => exam.questions[i]!.id in s) ? r : null,
  );
  const noTotals = { scored: 0, max: 0 };
  const globalMax = exam?.questions?.length
    ? Math.max(...exam.questions.map((q) => q.max_points))
    : 1;

  const indeling =
    onderwerpen && !isTotalExam(exam)
      ? onderwerpIndeling(exam.questions, onderwerpen.onderwerpen)
      : null;

  // Under the Scoretabel, so not without scores.
  const blokken = indeling
    ? onderwerpBlokken(
        exam,
        indeling,
        onderwerpen!.telling,
        entries
          .filter((e) => e.hasScores)
          .map((e) => ({
            id: String(e.student.id),
            schoolsoorten: e.student.schoolsoort ?? [],
            vak: e.group?.vak ?? null,
            questionScores: e.questionScores,
          })),
        allQuestionScores,
      )
    : null;

  /** RTTI keeps its key of before 1.6: its rapport did not change. */
  const uitlegVan = (
    advies: AdviesData,
  ): { uitleg?: Record<string, string>; uitleg_rtti?: Record<string, string> } => {
    const uitleg = uitlegOf(advies, letters);
    return anders ? { uitleg } : { uitleg_rtti: uitleg };
  };
  const studentData = entries.map((e) => {
    const blok = blokken?.get(String(e.student.id));
    const vragen = assembleVragen(exam, e.questionScores, classResults);
    const totals = rapportTotals(exam, e.questionScores);
    const standen = anders ? rapportNiveaus(exam, e.questionScores) : [];
    const perLetter = Object.fromEntries(standen.map((n) => [n.niveau, n]));
    // An overwritten grade without scores has no advice per category (decision 6).
    const adviceTotals = e.hasScores
      ? totals
      : { R: noTotals, T1: noTotals, T2: noTotals, I: noTotals };
    return {
      name: fullName(e.student),
      student_nr: String(e.student.id),
      group: e.group?.name ?? '—',
      score: e.scored,
      max_score: e.normalMax,
      grade: formatGrade(e.grade),
      grade_num: e.grade,
      grade_overridden: e.overridden,
      // An overwritten grade without scores: no question table or RTTI charts (decision 6).
      grade_only: !e.hasScores,
      ranking: e.grade === null || !counts(e) ? null : ranking(e.grade, allGrades),
      rtti_points: totals,
      score_pct: e.normalMax > 0 ? pct(e.scored, e.normalMax) : null,
      grade_bin: e.grade === null ? null : rapportBin(e.grade),
      vragen: e.hasScores ? vragen : [],
      ...(blok ? { onderwerpen: blok } : {}),
      observaties: e.observaties,
      leeradvies_rows: anders
        ? buildLeeradviesRows(
            e.hasScores ? perLetter : {},
            e.advies,
            e.observaties,
            metNiveaus(taxonomie) ? adviesNiveaus(taxonomie) : [],
          )
        : buildLeeradviesRows(adviceTotals, e.advies, e.observaties),
      ...(anders ? { niveau_points: perLetter } : {}),
      ...(e.cijfers
        ? {
            cijfers: e.cijfers.map((c): RapportCijfer => ({
              niveau: c.niveau,
              grade: formatGrade(c.grade),
              grade_num: c.grade,
              grade_overridden: c.overridden,
              grade_bin: c.grade === null ? null : rapportBin(c.grade),
              ranking:
                c.grade === null || !counts(e)
                  ? null
                  : ranking(c.grade, perNiveau.get(c.niveau) ?? []),
            })),
          }
        : {}),
      // A test of several vakken: the uitleg of the student's own (decision 188); the
      // template falls back to the exam's.
      ...(Object.keys(adviesByVak).length ? uitlegVan(e.advies) : {}),
    };
  });

  const examInfo = {
    name: exam?.title ?? '',
    // "Alleen puntentotaal" (decision 99): no RTTI column, uitleg or charts in the template. The
    // leeradvies has only the observatie rows (the RTTI totals are all 0).
    total: isTotalExam(exam),
    subject_display: subjectDisplayName(exam.subject),
    global_max_points: globalMax,
    n_term: exam?.n_term ?? 1,
    grade_bins: rapportBins(allGrades),
    ...uitlegVan(adviesData),
    ...(anders
      ? {
          taxonomie: taxonomie ? TAXONOMIEEN[taxonomie].naam : '',
          niveaus: niveausVan(taxonomie).map(({ letter, naam }) => ({ letter, naam })),
        }
      : {}),
    ...normInfoOf(exam, tweeNiveaus),
    ...(perNiveau.size
      ? {
          grade_bins_per: Object.fromEntries(
            [...perNiveau].map(([niveau, grades]) => [niveau, rapportBins(grades)]),
          ),
        }
      : {}),
  };

  return { studentData, examInfo };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// The MockApi's `vakNumbers`: the same selection as `maatwerk_core::numbers` (load.rs,
// compute.rs), every number from the grade rules through WebAssembly. Checked against the Rust
// output by `tools/numbers-parity.mjs`. A PO's rubric comes from the rubric lookup
// (`forGrading`), as everywhere in the UI: the caller sets it (Store does).

import {
  bestAttempt,
  bestAttemptMany,
  compareHistory,
  families,
  type BestGrade,
  type HistoryEntry,
} from '../../domain/attempts';
import { isUpperSchool } from '../../domain/cards';
import {
  gradeAt,
  niveausMany,
  niveauSeenAs,
  schoolsoortNiveaus,
} from '../../domain/cijfer-niveaus';
import { examResultsMany } from '../../domain/grades';
import { studentJaarlaag } from '../../domain/ids';
import {
  type ExamNiveau,
  type ExamNumbers,
  type Formats,
  type GroupNumbers,
  type NumbersBar,
  type Shown,
  type StudentNumbers,
  type VakNumbers,
  type PerVakNumbers,
} from '../../domain/numbers';
import { examTakers, examVakken, type TakerGroup } from '../../domain/vakken';
import { forGrading } from '../../domain/po';
import { summaryObservaties } from '../../domain/summary-obs';
import {
  histogram,
  histogramOfAverages,
  isFailShown,
  seAverageMany,
  shownAverage,
  stats,
  statsOfAverages,
  trend,
  trendMany,
  yearAverage,
  yearAverageMany,
  type AverageFormat,
} from '../../domain/statistics';
import type { Exam, Niveau, ScoreRecord } from '../../domain/types';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** What the numbers read, as the core's Storage gives it. */
export interface NumbersFiles {
  /** A JSON file, null when missing or broken. */
  read(rel: string): any;
  /** Every JSON file directly in `dir`, in directory order, with its name. */
  readAll(dir: string): { name: string; data: any }[];
  /** Year folders, newest first. */
  years(): string[];
}

const idText = (v: unknown): string | null =>
  typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null;

/** `Number(x)` of a jaarlaag, and all of the schoolsoorten vmbo or not, as `is_upper`. */
function isUpper(j: unknown, schoolsoort: unknown): boolean {
  const n =
    typeof j === 'number'
      ? j
      : typeof j === 'string'
        ? j.trim() === ''
          ? 0
          : /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(j.trim())
            ? Number(j.trim())
            : NaN
        : NaN;
  return isUpperSchool(n, soortenVan(schoolsoort));
}

/** As the core's `text_list`. */
const soortenVan = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

interface Year {
  year: string;
  exams: Exam[];
  records: Map<string, any>;
  diagnostic: Set<string>;
}

function loadYear(f: NumbersFiles, year: string, vak: string): Year {
  const diagnostic = new Set<string>();
  const exams: Exam[] = [];
  for (const { data } of f.readAll(`${year}/exams`)) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.subject !== vak) continue;
    if (data.diagnostic === true) {
      const id = idText(data.id);
      if (id) diagnostic.add(id);
    }
    exams.push(forGrading({ ...data, academic_year: year }) as Exam);
  }
  const records = new Map<string, any>();
  for (const { name, data } of f.readAll(`${year}/scores/${vak}`)) {
    const id = name.replace(/\.json$/, '');
    if (id && data && typeof data === 'object' && !Array.isArray(data)) records.set(id, data);
  }
  return { year, exams, records, diagnostic };
}

function loadStudents(f: NumbersFiles, year: string) {
  const file = f.read(`${year}/students-${year}.json`);
  // As the core: only `{ students: [...] }` (the v1 bare array is no longer read, step 42).
  const list: any[] = Array.isArray(file?.students) ? file.students : [];
  return list.flatMap((s) => {
    const id = idText(s?.id);
    if (!id) return [];
    // As the core (decision 230): `jaarlaag` first, the stamklas digits when it has none.
    const j = studentJaarlaag(s);
    return [{ id, upper: isUpper(j, s.schoolsoort), schoolsoort: soortenVan(s.schoolsoort) }];
  });
}

const loadGroups = (f: NumbersFiles, year: string, vak: string) =>
  f
    .readAll(`${year}/groups`)
    .map(({ data }) => data)
    .filter((g) => g && g.subject === vak && Array.isArray(g.student_ids) && g.student_ids.length)
    .map((g) => ({
      // As the crate's `text`: a string, or a number as text.
      id: idText(g.id) ?? '',
      jaarlaag: idText(g.jaarlaag) ?? undefined,
      schoolsoort: g.schoolsoort as unknown,
      members: new Set<string>(g.student_ids.map(idText).filter(Boolean)),
      vak: typeof g.vak === 'string' && g.vak ? g.vak : null,
    }));

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];

function obsOf(rec: any, exam: Exam): string[] {
  if (!rec) return [];
  const out = strings(rec.observations?.[exam.id]);
  const cats = rec.po?.[exam.id]?.categoryObs;
  if (exam.kind === 'po' && cats && typeof cats === 'object' && !Array.isArray(cats))
    for (const v of Object.values(cats)) out.push(...strings(v));
  return [...new Set(out)];
}

function history(
  id: string,
  years: Year[],
  niveau: (e: Exam) => Niveau | undefined,
): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const y of years) {
    const rec = y.records.get(id);
    if (!rec) continue;
    const keys = (o: unknown) =>
      o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o) : [];
    for (const examId of new Set([...keys(rec.scores), ...keys(rec.overrides)])) {
      const exam = y.exams.find((e) => e.id === examId);
      if (!exam) continue;
      const qs = rec.scores?.[examId];
      out.push({
        exam,
        questionScores: qs && typeof qs === 'object' && !Array.isArray(qs) ? qs : {},
        override: rec.overrides?.[examId],
        po: rec.po?.[examId],
        niveau: niveau(exam),
      } as HistoryEntry);
    }
  }
  return out.sort(compareHistory);
}

/**
 * Students per step of the computation (M1.1h): `vakNumbersInSteps` gives the page back to the
 * browser between steps, so a screen shows its placeholders while the numbers come.
 */
const STEP = 50;

/** `run` over `items` a step of `STEP` at a time, the results in order; yields between steps. */
function* stepped<T, R>(items: readonly T[], run: (part: T[]) => R[]): Generator<void, R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += STEP) {
    if (i) yield;
    out.push(...run(items.slice(i, i + STEP)));
  }
  return out;
}

/** The SE averages of the students at indexes `ks`, a step at a time; index -> average. */
function* seAverages(
  ks: number[],
  historyOf: (k: number) => HistoryEntry[],
  exams: Exam[],
): Generator<void, Map<number, number | null>> {
  const ses = yield* stepped(ks, (part) => seAverageMany(part.map(historyOf), exams));
  return new Map(ks.map((k, i) => [k, ses[i] ?? null]));
}

const shown = (raw: number | null, fmt: AverageFormat): Shown | null => {
  if (raw === null) return null;
  const s = shownAverage(raw, fmt);
  return { raw, shown: s, fails: isFailShown(s) };
};

/** The grades of a card; `perNiveau`: per mark of a toets with two of them. */
interface CardGrades {
  grades: number[];
  perNiveau: Map<Niveau, number[]>;
  obs: Map<string, number>;
}

const newCard = (two: readonly Niveau[] = []): CardGrades => ({
  grades: [],
  perNiveau: new Map(two.map((n) => [n, []])),
  obs: new Map(),
});

function card({ grades: one, perNiveau, obs }: CardGrades): ExamNumbers {
  const marks = [...perNiveau].map(([niveau, grades]): ExamNiveau => ({
    niveau,
    grades,
    stats: stats(grades),
    histogram: histogram(grades, 1),
  }));
  const grades = marks[0]?.grades ?? one;
  return {
    grades,
    stats: stats(grades),
    histogram: histogram(grades, 1),
    obs: Object.fromEntries([...obs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    ...(marks.length ? { perNiveau: marks } : {}),
  };
}

const count = (obs: Map<string, number>, ids: string[]) => {
  for (const id of ids) obs.set(id, (obs.get(id) ?? 0) + 1);
};

const byKey = <T>(m: Map<string, T>): Record<string, T> =>
  Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** `maatwerk_core::numbers::vak_numbers`. */
export function vakNumbers(
  f: NumbersFiles,
  year: string,
  vak: string,
  formats: Formats,
): VakNumbers {
  const it = steps(f, year, vak, formats);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** `vakNumbers`, awaiting `pause` between steps (the mock API: the page stays responsive). */
export async function vakNumbersInSteps(
  f: NumbersFiles,
  year: string,
  vak: string,
  formats: Formats,
  pause: () => Promise<void>,
): Promise<VakNumbers> {
  const it = steps(f, year, vak, formats);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    await pause();
  }
}

function* steps(
  f: NumbersFiles,
  year: string,
  vak: string,
  formats: Formats,
): Generator<void, VakNumbers> {
  const current = loadYear(f, year, vak);
  const students = loadStudents(f, year);
  const groups = loadGroups(f, year, vak);
  const upperGroups = groups.filter((g) => isUpper(g.jaarlaag, g.schoolsoort));
  const inUpper = new Set(upperGroups.flatMap((g) => [...g.members]));
  const anyPta = current.exams.some((e) => e.type === 'pta');
  const needAll = students.some((s) => s.upper) || anyPta || upperGroups.length > 0;
  const all: Year[] = [];
  if (needAll)
    for (const y of f.years()) {
      if (y !== year) yield;
      all.push(y === year ? current : loadYear(f, y, vak));
    }
  const allExams = all.flatMap((y) => y.exams);

  const exams = current.exams;
  const examById = new Map(exams.map((e) => [e.id, e]));
  const originals = families(exams)
    .filter((f) => !f.orphan)
    .map((f) => ({
      head: examById.get(f.head)!,
      attempts: f.attempts.map((id) => examById.get(id)!),
    }))
    .sort(
      ({ head: a }, { head: b }) =>
        (a.volgnummer ?? 0) - (b.volgnummer ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

  // The levels of the students, as `numbers/niveaus.rs`: only with a toets with two marks.
  const marksOf = (e: Exam) => (e.norm ? niveausMany([{ id: '' }], [], [e])[0]!.cijfers[0]! : []);
  const twoMarks = new Map(exams.map((e) => [e.id, marksOf(e)]));
  const anyTwo = [...twoMarks.values()].some((two) => two.length > 0);
  /** The vakken of an exam; undefined without one: every class counts. */
  const vakkenOf = (e: Exam) => {
    const vakken = examVakken(e);
    return vakken.length ? vakken : undefined;
  };
  /** Per student the levels in the classes of these vakken, in the year of `classes`. */
  const niveausIn = (
    vakken: string[] | undefined,
    of: Exam[],
    list: readonly { id: string; schoolsoort: string[] }[] = students,
    classes = groups,
  ) =>
    niveausMany(
      list,
      classes
        .filter((g) => !vakken || !g.vak || vakken.includes(g.vak))
        .map((g) => ({ schoolsoort: soortenVan(g.schoolsoort), student_ids: [...g.members] })),
      of,
    );
  const averageNiveaus = (vakken: string[] | undefined, of: Exam[]): Niveau[][] =>
    anyTwo ? niveausIn(vakken, of).map((n) => n.gemiddelden) : students.map(() => []);
  /** The two levels to give apart, else none. */
  const apart = (own: Niveau[]) => (anyTwo && own.length === 2 ? own : []);
  // A class of a vak without a toets says nothing about the marks (M6 decision 82).
  const yearVakken = exams.every(vakkenOf) ? exams.flatMap(examVakken) : undefined;
  const own = averageNiveaus(yearVakken, exams);
  const first = own.map((n): Niveau | undefined => n[0]);
  const levelsOf = new Map(
    exams.filter((e) => twoMarks.get(e.id)!.length).map((e) => [e.id, niveausIn(vakkenOf(e), [e])]),
  );
  const marks = new Map(
    [...levelsOf].map(([id, levels]) => [id, levels.map((n) => n.cijfers[0]!)]),
  );
  /** The level that counts for student `k` in one toets, in the numbers at `niveau`. */
  const ofToets = (k: number, attempts: Exam[], niveau: Niveau | undefined) => {
    const two = attempts.find((e) => levelsOf.has(e.id));
    if (!two || !niveau) return niveau;
    return niveauSeenAs(levelsOf.get(two.id)![k]!.gemiddelden, niveau) ?? undefined;
  };
  /**
   * The mark of a toets that counts in the SE average of student `k`: of two the lower, by the
   * classes of its school year (M6 decision 80). `only`: only the classes of that vak.
   */
  const seMemo = new Map<string, Niveau[][]>();
  const seNiveau = (k: number, only: string | undefined, e: Exam): Niveau | undefined => {
    if (!marksOf(e).length) return undefined;
    const key = JSON.stringify([e.academic_year, e.id, only]);
    let of = seMemo.get(key);
    if (!of) {
      const y = e.academic_year!;
      const then = y === year ? [] : loadStudents(f, y);
      const list = students.map((s) => then.find((t) => t.id === s.id) ?? s);
      const classes = y === year ? groups : loadGroups(f, y, vak);
      const levels = niveausIn(only ? [only] : vakkenOf(e), [e], list, classes);
      seMemo.set(key, (of = levels.map((n) => n.cijfers[0]!)));
    }
    return of[k]![0];
  };

  const recs = students.map((s) => (current.records.get(s.id) ?? null) as ScoreRecord | null);
  yield;
  const results = yield* stepped(recs, (part) => examResultsMany(part, exams));
  const bests: (BestGrade | null)[][] = [];
  for (const o of originals)
    bests.push(
      yield* stepped([...recs.keys()], (ks) =>
        bestAttemptMany(
          ks.map((k) => recs[k]),
          o.attempts,
          ks.map((k) => ofToets(k, o.attempts, first[k])),
        ),
      ),
    );

  const per = new Map(exams.map((e) => [e.id, newCard(twoMarks.get(e.id))]));
  const sums = new Map<string, CardGrades>();
  // As the core (M3 decision 47): a card counts the students of the exam's groups; the student's
  // own numbers count every grade.
  const groupFiles = f
    .readAll(`${year}/groups`)
    .map(({ data }) => data as TakerGroup | null)
    .filter((g) => g?.subject === vak) as TakerGroup[];
  const takers = new Map(exams.map((e) => [e.id, examTakers(e, groupFiles)]));
  const counts = (e: Exam, id: string) => takers.get(e.id)?.has(id) ?? true;
  const outStudents = new Map<string, StudentNumbers>();
  // The averages of every student in three WebAssembly calls, not three per student
  // (decision 40 of M1.1): the same rules, the exams cross once.
  const needSe = (s: (typeof students)[number]) => s.upper || anyPta || inUpper.has(s.id);
  const yearAverages = yield* stepped([...recs.keys()], (ks) =>
    yearAverageMany(
      exams,
      ks.map((k) => recs[k]),
      ks.map((k) => first[k]),
    ),
  );
  const trends = yield* stepped([...recs.keys()], (ks) =>
    trendMany(
      exams,
      ks.map((k) => recs[k]),
      formats.r,
      ks.map((k) => first[k]),
    ),
  );
  const seOf = yield* seAverages(
    students.map((s, k) => (needSe(s) ? k : -1)).filter((k) => k >= 0),
    (k) => history(students[k]!.id, all, (e) => seNiveau(k, undefined, e)),
    allExams,
  );
  for (const [k, s] of students.entries()) {
    if (k && k % STEP === 0) yield;
    const raw = current.records.get(s.id);
    const rec = recs[k];
    const res: Record<string, number> = {};
    const perNiveau = apart(own[k]!).map((niveau) => ({
      niveau,
      results: {} as Record<string, number>,
      bars: [] as NumbersBar[],
      average: shown(yearAverage(exams, rec, niveau), formats.r),
      trend: trend(exams, rec, formats.r, niveau),
    }));
    exams.forEach((e, j) => {
      const r = results[k]?.[j];
      const c = per.get(e.id)!;
      const at = (niveau: Niveau | undefined) => (r ? gradeAt(r, niveau) : null);
      const g = at(ofToets(k, [e], first[k]));
      if (g !== null) {
        res[e.id] = g;
        if (counts(e, s.id) && !c.perNiveau.size) c.grades.push(g);
      }
      for (const of of perNiveau) {
        const own = at(ofToets(k, [e], of.niveau));
        if (own !== null) of.results[e.id] = own;
      }
      if (counts(e, s.id))
        for (const niveau of marks.get(e.id)?.[k] ?? []) {
          const own = at(niveau);
          if (own !== null) c.perNiveau.get(niveau)!.push(own);
        }
      if (counts(e, s.id)) count(c.obs, obsOf(raw, e));
    });
    const bars: NumbersBar[] = [];
    originals.forEach((o, i) => {
      let best: { exam: Exam; grade: number } | null = bests[i]![k] ?? null;
      const bar = (grade: number): NumbersBar => ({
        examId: o.head.id,
        grade,
        diagnostic: current.diagnostic.has(o.head.id),
      });
      if (best) bars.push(bar(best.grade));
      for (const of of perNiveau) {
        const own = bestAttempt(rec, o.attempts, ofToets(k, o.attempts, of.niveau));
        if (own) of.bars.push(bar(own.grade));
      }
      if (o.attempts.length > 1) {
        const two = o.attempts.find((a) => twoMarks.get(a.id)!.length);
        let c = sums.get(o.head.id);
        if (!c) sums.set(o.head.id, (c = newCard(two && twoMarks.get(two.id))));
        if (!o.attempts.some((a) => counts(a, s.id))) return;
        if (two) {
          best = null;
          // The highest level comes last: its attempt gives the observaties (M6 decision 78).
          for (const niveau of marks.get(two.id)![k]!) {
            const own = bestAttempt(rec, o.attempts, ofToets(k, o.attempts, niveau));
            if (own) {
              c.perNiveau.get(niveau)!.push(own.grade);
              best = own;
            }
          }
        } else if (best) c.grades.push(best.grade);
        const byId = new Map(o.attempts.map((a) => [a.id, a]));
        count(
          c.obs,
          summaryObservaties(
            (id) => obsOf(raw, byId.get(id)!),
            best ? best.exam.id : null,
            o.attempts.map((a) => a.id),
          ),
        );
      }
    });
    outStudents.set(s.id, {
      upper: s.upper,
      results: byKey(new Map(Object.entries(res))),
      bars,
      average: shown(yearAverages[k] ?? null, formats.r),
      trend: trends[k] ?? null,
      se: shown(seOf.get(k) ?? null, formats.se),
      ...(perNiveau.length ? { perNiveau } : {}),
    });
  }

  // Per vak of a group (user, 2026-12-10), its members' numbers over the exams of that vak and
  // those without one (an exam of several counts in each). A vak every exam fits is left out when
  // its members have the same levels in it.
  const vakkenOfExam = new Map<string, string[]>();
  for (const y of [...all, current])
    for (const e of y.exams) {
      const vakken = examVakken(e);
      if (vakken.length) vakkenOfExam.set(e.id, vakken);
    }
  const byVak = new Map<string, Record<string, PerVakNumbers>>();
  if (vakkenOfExam.size) {
    const codes = [...new Set(groups.flatMap((g) => (g.vak ? [g.vak] : [])))].sort();
    for (const code of codes) {
      const fits = (e: Exam) => vakkenOfExam.get(e.id)?.includes(code) ?? true;
      const members = new Set(groups.filter((g) => g.vak === code).flatMap((g) => [...g.members]));
      const ks = students.map((s, k) => (members.has(s.id) ? k : -1)).filter((k) => k >= 0);
      if (exams.every(fits) && allExams.every(fits)) {
        const inVak = averageNiveaus([code], exams);
        if (ks.every((k) => String(inVak[k]) === String(own[k]))) continue;
      }
      const examsV = exams.filter(fits);
      const allV = allExams.filter(fits);
      const out = new Map<string, PerVakNumbers>();
      const ownV = averageNiveaus([code], examsV);
      const recsV = ks.map((k) => recs[k]);
      const firstV = ks.map((k) => ownV[k]![0]);
      yield;
      const yearAveragesV = yield* stepped([...recsV.keys()], (is) =>
        yearAverageMany(
          examsV,
          is.map((i) => recsV[i]),
          is.map((i) => firstV[i]),
        ),
      );
      const trendsV = yield* stepped([...recsV.keys()], (is) =>
        trendMany(
          examsV,
          is.map((i) => recsV[i]),
          formats.r,
          is.map((i) => firstV[i]),
        ),
      );
      const seOfV = yield* seAverages(
        ks.filter((k) => needSe(students[k]!)),
        (k) =>
          history(students[k]!.id, all, (e) => seNiveau(k, code, e)).filter((h) => fits(h.exam)),
        allV,
      );
      ks.forEach((k, i) => {
        const perNiveau = apart(ownV[k]!).map((niveau) => ({
          niveau,
          average: shown(yearAverage(examsV, recs[k], niveau), formats.r),
          trend: trend(examsV, recs[k], formats.r, niveau),
        }));
        out.set(students[k]!.id, {
          average: shown(yearAveragesV[i] ?? null, formats.r),
          trend: trendsV[i] ?? null,
          se: shown(seOfV.get(k) ?? null, formats.se),
          ...(perNiveau.length ? { perNiveau } : {}),
        });
      });
      byVak.set(code, byKey(out));
    }
  }

  const outGroups = new Map<string, GroupNumbers>();
  for (const g of groups) {
    const own = g.vak ? byVak.get(g.vak) : undefined;
    const of = (pick: (n: PerVakNumbers) => number | null, fmt: AverageFormat) => {
      const raws = students
        .filter((s) => g.members.has(s.id))
        .flatMap((s) => {
          const n = own ? own[s.id] : outStudents.get(s.id);
          return n ? [pick(n)] : [];
        })
        .filter((x): x is number => x !== null);
      const st = statsOfAverages(raws, fmt);
      return { stats: st, hist: st ? histogramOfAverages(raws, fmt) : null };
    };
    const upper = upperGroups.some((u) => u.id === g.id);
    // Of two averages the one seen as the level given (M6 decision 84).
    const yearAt = (seen: Niveau | undefined) =>
      of((n) => {
        const niveau =
          seen &&
          n.perNiveau &&
          niveauSeenAs(
            n.perNiveau.map((p) => p.niveau),
            seen,
          );
        const at = niveau ? n.perNiveau!.find((p) => p.niveau === niveau) : n;
        return at?.average?.raw ?? null;
      }, formats.r);
    const niveaus = schoolsoortNiveaus(soortenVan(g.schoolsoort));
    const year = yearAt(niveaus[0]);
    const perNiveau = apart(niveaus).map((niveau) => {
      const at = yearAt(niveau);
      return { niveau, year: at.stats, yearHistogram: at.hist };
    });
    const se = upper ? of((n) => n.se?.raw ?? null, formats.se) : { stats: null, hist: null };
    outGroups.set(g.id, {
      upper,
      year: year.stats,
      se: se.stats,
      yearHistogram: year.hist,
      seHistogram: se.hist,
      ...(perNiveau.length ? { perNiveau } : {}),
    });
  }

  return {
    year,
    vak,
    formats,
    students: byKey(outStudents),
    exams: byKey(new Map([...per].map(([id, c]) => [id, card(c)]))),
    summaries: byKey(new Map([...sums].map(([id, c]) => [id, card(c)]))),
    groups: byKey(outGroups),
    ...(byVak.size ? { byVak: byKey(byVak) } : {}),
  };
}

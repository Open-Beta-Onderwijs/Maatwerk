// SPDX-License-Identifier: AGPL-3.0-or-later

// The numbers on the student and group cards (F-07, F-08, F-09; design spec
// 4.3, 4.4). No rules here: the year average, SE average, trend and group
// statistics are computed in Rust (`maatwerk_core::numbers`, step 38; the rules
// are crates/maatwerk-grades, decisions 9, 10, 12, 13, 21, 91-93); this file
// only turns them into what the card draws.

import { bouwVan } from './bouw';
import { atNiveau } from './cijfer-niveaus';
import { formatGrade } from './format';
import {
  numbersInVak,
  type NumbersBar,
  type PerVakNumbers,
  type Shown,
  type VakNumbers,
} from './numbers';
import type { AverageFormat, Histogram, Stats, Trend } from './statistics';
import type { Exam, Niveau } from './types';
import { examNumber } from './exam-info';
import { groupFitsExam } from './vakken';

/** One bar of a student card: one test (its best attempt), in volgnummer order. */
interface CardBar {
  grade: number;
  /** "3 · Elektriciteit: 6,8" (the bar's tooltip). */
  title: string;
  /** A diagnostic test: grey, counts for nothing (decision 6). */
  diagnostic: boolean;
}

/** A student average as the card shows it: the core's shown value under the school's format. */
export interface ShownAverage {
  value: number;
  fails: boolean;
  fmt: AverageFormat;
}

/** What a student card shows of one average: all of it belongs to that average (board 165). */
interface CardGrades {
  bars: CardBar[];
  average: ShownAverage | null;
  /** The grade of the most recent counted test (the trend's "last"). */
  last: number | null;
  trend: Trend | null;
}

/** A student card from the Rust numbers (step 38): what `studentGradesHtml` draws. */
export interface StudentCard extends CardGrades {
  /** Years 4-6 only, on the vmbo 3-6. */
  se: ShownAverage | null;
  /** With two averages that differ on the card: each with its level, the lower first. */
  perNiveau?: readonly [CardNiveau<CardGrades>, CardNiveau<CardGrades>];
}

export type CardNiveau<T> = T & { niveau: Niveau };

/** The two levels of a card that fades between them; undefined when a card shows the same for both. */
export function tweeKanten<T extends object>(
  perNiveau: readonly CardNiveau<T>[] | undefined,
): readonly [CardNiveau<T>, CardNiveau<T>] | undefined {
  const [a, b] = perNiveau ?? [];
  const zonder = (x: CardNiveau<T>) => JSON.stringify({ ...x, niveau: null });
  return a && b && zonder(a) !== zonder(b) ? [a, b] : undefined;
}

/**
 * The card of one student in a group of `vak`: the bars and numbers over that vak's exams, as
 * `numbersInVak` (M3 decision 46); null: over every exam of the sectie. `exams` names the bars.
 */
export function studentCard(
  numbers: VakNumbers,
  studentId: string,
  vak: string | null,
  exams: readonly Exam[],
): StudentCard {
  const { formats } = numbers;
  const n = numbers.students[studentId];
  if (!n) return { bars: [], average: null, last: null, trend: null, se: null };
  const byId = new Map(exams.map((e) => [e.id, e]));
  const own = numbersInVak(numbers, studentId, vak);
  const fits = (id: string) => groupFitsExam({ vak }, byId.get(id));
  const barsOf = (bars: readonly NumbersBar[]) =>
    bars
      .filter((b) => fits(b.examId))
      .map((b) => {
        const exam = byId.get(b.examId);
        const nr = exam?.volgnummer != null ? `${examNumber(exam)} · ` : '';
        return {
          grade: b.grade,
          title: `${nr}${exam?.title ?? ''}: ${formatGrade(b.grade)}`,
          diagnostic: b.diagnostic,
        };
      });
  const shown = (s: Shown | null, fmt: AverageFormat): ShownAverage | null =>
    s ? { value: s.shown, fails: s.fails, fmt } : null;
  const grades = (
    bars: readonly NumbersBar[],
    of: Pick<PerVakNumbers, 'average' | 'trend'> | undefined,
  ): CardGrades => ({
    bars: barsOf(bars),
    average: shown(of?.average ?? null, formats.r),
    last: of?.trend?.last ?? null,
    trend: of?.trend ?? null,
  });
  const perNiveau = tweeKanten(
    own?.perNiveau?.map((of) => ({
      niveau: of.niveau,
      ...grades((atNiveau(n.perNiveau, of.niveau) ?? n).bars, of),
    })),
  );
  return {
    ...grades(n.bars, own),
    se: n.upper ? shown(own?.se ?? null, formats.se) : null,
    ...(perNiveau && { perNiveau }),
  };
}

/** Years 4-6, on the vmbo 3-6: SE averages on the cards (spec 4.3, 4.4; M5 decision 176). */
export function isUpperSchool(
  jaarlaag: string | number | null | undefined,
  schoolsoorten: readonly string[] | null | undefined,
): boolean {
  const n = Number(jaarlaag);
  return n <= 6 && bouwVan(n, schoolsoorten) === 'bovenbouw';
}

export interface GroupCardNumbers {
  /** Mean ± SD and % onvoldoende of the year averages (the line the list showed). */
  year: Stats | null;
  /** The same of the SE averages (upper school only). */
  se: Stats | null;
  /** The distribution of the year averages (step 46, from the crate). */
  yearHistogram: Histogram | null;
  /** The same of the SE averages. */
  seHistogram: Histogram | null;
  /** For a class of two levels with two averages: the year numbers of each, the lower first. */
  perNiveau?: readonly CardNiveau<Pick<GroupCardNumbers, 'year' | 'yearHistogram'>>[];
}

/** % onvoldoende is shown in the danger colour from 20% (spec 4.4). */
export const FAILS_ALARM = 20;

/** The trend levels as words (aria-label, spec 2.4). */
export const TREND_WORDS: Record<Trend['level'], string> = {
  strongUp: 'sterk omhoog',
  slightUp: 'licht omhoog',
  level: 'gelijk',
  slightDown: 'licht omlaag',
  strongDown: 'sterk omlaag',
};

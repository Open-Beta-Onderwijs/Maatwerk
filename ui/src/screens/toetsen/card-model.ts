// SPDX-License-Identifier: AGPL-3.0-or-later

// What an exam card on the Toetsen screen says (design spec 4.7, PLAN-2 decision 42): line 1
// (points, wegingen), line 2 (points per RTTI category), the mini histogram, the most given
// observaties and the average block. Pure; cards.ts makes the HTML.

import { compareNames } from '../../domain/ids';
import { pointTotals } from '../../domain/exam-info';
import { niveauStijlen } from '../../domain/niveau-stijl';
import { taxonomieVan } from '../../domain/taxonomie';
import { isFail } from '../../domain/core';
import { examFailCountText, formatFixed, formatNumber } from '../../domain/format';
import { isPo, rubricOf } from '../../domain/po';
import { checkRubric } from '../../domain/rubric';
import { isTotalExam } from '../../domain/total-exam';
import {
  histogram,
  rapportNiveaus,
  stats,
  type Histogram,
  type Stats,
} from '../../domain/statistics';
import { miniBars, type MiniBar } from '../cards/mini-hist';

export { MINI_HIST_H, type MiniBar } from '../cards/mini-hist';
import type { Exam, Niveau, Observatie } from '../../domain/types';

const punten = (n: number) => `${formatNumber(n)} ${n === 1 ? 'punt' : 'punten'}`;

/** The maximum and bonus points: of the questions, or of the PO's rubric. */
function maxPoints(e: Exam): { normal: number; bonus: number } | null {
  if (!isPo(e)) return pointTotals(e.questions ?? []);
  const r = rubricOf(e);
  return r ? checkRubric(r).totals : null;
}

/**
 * Line 1: "48 punten · weging rapport 2 · SE 10"; no SE part without an SE weging; a diagnostic
 * test "30 punten · telt niet mee". A PO without its rubric says so instead of points.
 */
export function cardLine1(e: Exam): string {
  const pts = maxPoints(e);
  const head = !pts
    ? 'Rubric ontbreekt'
    : pts.bonus > 0
      ? `${punten(pts.normal)} + ${formatNumber(pts.bonus)} bonus`
      : punten(pts.normal);
  if (e.diagnostic) return `${head} · telt niet mee`;
  const parts = [head, `weging rapport ${formatNumber(e.weging ?? 1)}`];
  if (e.type === 'pta') parts.push(`SE ${formatNumber(e.weging_se ?? e.weging ?? 1)}`);
  return parts.join(' · ');
}

interface RttiPart {
  /** The letter of the level. */
  cat: string;
  kleur: string;
  /** "12p" */
  text: string;
}

/** Line 2: the points per level of the taxonomie; null for a PO (rubrics can have many categories) and for Geen. */
export function cardRtti(e: Exam): { parts: RttiPart[]; title: string } | null {
  // No RTTI line for a PO or an "alleen puntentotaal" exam (decision 99).
  if (isPo(e) || isTotalExam(e)) return null;
  const niveaus = niveauStijlen(taxonomieVan(e));
  if (!niveaus.length) return null;
  const max = new Map(rapportNiveaus(e, {}).map((n) => [n.niveau, n.max]));
  const punt = (letter: string) => max.get(letter) ?? 0;
  return {
    parts: niveaus.map(({ letter, kleur }) => ({
      ...{ cat: letter, kleur },
      text: `${formatNumber(punt(letter))}p`,
    })),
    title: niveaus.map((n) => `${n.letter} (${n.naam}): ${punten(punt(n.letter))}`).join('\n'),
  };
}

/** The mini histogram: the bins of spec 3.10 with step 1 and grade colours. */
export function miniHistogram(
  grades: number[],
  given?: Histogram,
): { bars: MiniBar[]; passPct: number } {
  return miniBars(given ?? histogram(grades, 1));
}

export interface TopObs {
  icon: string;
  count: number;
  /** "Eenheid vergeten: 6 leerlingen" */
  title: string;
}

/** The three most given observaties (most first, then by name); unknown ids are left out. */
export function topObservaties(
  counts: ReadonlyMap<string, number>,
  observaties: readonly Observatie[],
  limit = 3,
): TopObs[] {
  const byId = new Map(observaties.map((o) => [o.id, o]));
  return [...counts]
    .flatMap(([id, count]) => {
      const o = byId.get(id);
      return o && count > 0 ? [{ o, count }] : [];
    })
    .sort((a, b) => b.count - a.count || compareNames(a.o.naam, b.o.naam))
    .slice(0, limit)
    .map(({ o, count }) => ({
      icon: o.icon || '•',
      count,
      title: `${o.naam ?? ''}: ${count} ${count === 1 ? 'leerling' : 'leerlingen'}`,
    }));
}

/** The grades of a card, or of one of its two marks. */
export interface CardGrades {
  /** The grades that count (a Verzamelkaart: the best attempt per student). */
  grades: number[];
  /** The core's statistics and mini histogram of those grades, when it sent them (review 38 n4). */
  stats?: Stats | null;
  histogram?: Histogram;
}

/** The numbers behind a card, read from the score files. */
export interface CardNumbers extends CardGrades {
  /** Observatie id -> number of students. */
  obs: Map<string, number>;
  /** For a toets with two marks: those of each, the lower first. */
  perNiveau?: readonly (CardGrades & { niveau: Niveau })[];
}

export interface CardSummary {
  /** "24 leerlingen", "beste poging · 24 leerlingen" */
  countText: string;
  /** null without grades. */
  mean: number | null;
  meanText: string;
  sdText: string;
  failText: string;
}

/** The bottom of a card: the student count and the average block. */
export function cardSummary(numbers: CardGrades, best: boolean): CardSummary {
  const st = numbers.stats !== undefined ? numbers.stats : stats(numbers.grades);
  const n = st?.n ?? 0;
  const count = `${n} ${n === 1 ? 'leerling' : 'leerlingen'}`;
  return {
    countText: best ? `beste poging · ${count}` : count,
    mean: st ? st.mean : null,
    meanText: st ? formatFixed(st.mean) : '—',
    sdText: st ? formatFixed(st.sd) : '—',
    // "2 onvoldoendes (9%)" (decision 195): the count by the crate's rule, its percentage.
    failText: st
      ? examFailCountText(numbers.grades.filter((g) => isFail(g)).length, st.fails)
      : 'nog geen cijfers',
  };
}

/**
 * The warning text of one student on a card: "ongeldige score (vraag 4)", "ongeldige scores
 * (vraag 4, 6)" (user, 2026-12-11), or "onvolledige scores".
 */
export function problemIssueText(p: { issue: 'ongeldig' | 'onvolledig'; vragen?: string[] }) {
  if (p.issue === 'onvolledig') return 'onvolledige scores';
  const vragen = p.vragen ?? [];
  if (!vragen.length) return 'ongeldige score';
  return `${vragen.length === 1 ? 'ongeldige score' : 'ongeldige scores'} (vraag ${vragen.join(', ')})`;
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// What the Toetsen screen and the test modals say about an exam: attempt code
// and label, the meta line, the points line and the RTTI totals with
// percentages (design spec 4.7, 4.11), and how the original's observaties reach
// its attempts (F-12).

import { formatNTerm, formatNumber } from './format';
import { calcResults, type RttiCategory } from './grades';
import { rapportTotals } from './statistics';
import { groupCountText, isPo } from './po';
import type { Exam, Question } from './types';
import { examWisSubs, wisLetters } from './wis-subs';

const RTTI: readonly RttiCategory[] = ['R', 'T1', 'T2', 'I'];

export interface PointTotals {
  /** Points of the normal questions: the maximum, as the grade rules count it (decision 5). */
  normal: number;
  bonus: number;
  byRtti: Record<RttiCategory, number>;
  /** Whole percent of the RTTI points that is this category (0 without any). */
  share: Record<RttiCategory, number>;
}

/** The point totals of a list of questions, from the grade rules (step 38: no sums here). */
export function pointTotals(questions: readonly Question[]): PointTotals {
  const exam = { id: '', n_term: 1, questions: [...questions] };
  const res = calcResults(exam, {});
  const rtti = rapportTotals(exam, {});
  const per = (f: (c: RttiCategory) => number) =>
    Object.fromEntries(RTTI.map((c) => [c, f(c)])) as Record<RttiCategory, number>;
  return {
    normal: res.normalMax,
    bonus: res.bonusMax,
    byRtti: per((c) => rtti[c].max),
    share: per((c) => rtti[c].share ?? 0),
  };
}

/**
 * "12 vragen · 41 punten · R: 3 (7%) · …": the footer of the question editor. The percentages are
 * of the normal points, whole, and need not add up to 100. A total exam (step 47) has no vragen or
 * RTTI: "28 punten (+4 bonus)", and its diagnostic points when it has any.
 */
export function questionSummary(questions: readonly Question[], total = false): string {
  const t = pointTotals(questions);
  const n = questions.length;
  const points = `${formatNumber(t.normal)} punten${t.bonus > 0 ? ` (+${formatNumber(t.bonus)} bonus)` : ''}`;
  if (total) {
    const diag = questions
      .filter((q) => q.kind === 'diag' && q.max_points > 0)
      .map((q) => `${formatNumber(q.max_points)} diagnostisch`);
    return [points, ...diag].join(' · ');
  }
  const cats = RTTI.map((c) => `${c}: ${formatNumber(t.byRtti[c])} (${t.share[c]}%)`);
  return [`${n} ${n === 1 ? 'vraag' : 'vragen'}`, points, ...cats].join(' · ');
}

/**
 * The meta line of a card; a diagnostic test says it does not count instead of its wegingen. A PO
 * has no N-term and ends with its projectgroepen (spec 4.13).
 */
export function metaLine(e: Exam): string {
  const po = isPo(e);
  const parts: string[] = [];
  if (e.schoolsoort?.length) parts.push(e.schoolsoort.join(' / '));
  if (e.periode) parts.push(`Periode ${e.periode}`);
  if (e.diagnostic) {
    parts.push('telt niet mee voor rapport of SE');
  } else {
    if (!po) parts.push(`N-term ${formatNTerm(e.n_term ?? 1)}`);
    parts.push(`Weging ${formatNumber(e.weging ?? 1)}`);
    if (e.type === 'pta') parts.push(`Weging SE ${formatNumber(e.weging_se ?? e.weging ?? 1)}`);
  }
  if (po) parts.push(groupCountText(e.projectgroepen?.length ?? 0));
  return parts.join(' · ');
}

/** The fields of an exam that name an attempt. */
export interface AttemptFields {
  parent_id?: string;
  volgnummer?: number;
  description?: string;
  subject?: string;
  subcategory?: string | null;
  subcategories?: string[];
  jaarlaag?: string | number;
}

/**
 * The exam's number as shown: `501`; a wiskunde bovenbouw exam of a variant shows jaarlaag,
 * variant letter and two digits, `4A01`, `5B12` (user, 2026-12-10; the stored number stays
 * jaarlaag * 100 + sequence, step 54 renumbers the old ones per variant). Several variants show
 * their letters in A-D order, `5AC03` (decision 188). Empty without one.
 */
export function examNumber(e: AttemptFields): string {
  if (e.volgnummer == null) return '';
  const nr = e.volgnummer;
  const letter = e.subject === 'wi' ? wisLetters(examWisSubs(e)) : '';
  const jl = parseInt(String(e.jaarlaag ?? ''), 10);
  const seq = nr - jl * 100;
  if (!letter || !(jl >= 4) || !(seq >= 1 && seq <= 99)) return String(nr);
  return `${jl}${letter}${String(seq).padStart(2, '0')}`;
}

/** The code on an attempt's badge: `501`, or `501-I` for a resit (first letter of its description). */
export function attemptCode(e: AttemptFields): string {
  const nr = examNumber(e);
  if (!e.parent_id) return nr;
  const letter = (e.description ?? '').trim().charAt(0).toUpperCase() || '?';
  return `${nr}-${letter}`;
}

/** The label of an attempt on the tree: Origineel, Inhaal, Herkansing or its own description. */
export function attemptLabel(e: AttemptFields): string {
  if (!e.parent_id) return 'Origineel';
  const description = (e.description ?? '').trim();
  if (description === 'INHAAL') return 'Inhaal';
  if (description === 'HERKANSING') return 'Herkansing';
  return description || 'Poging';
}

/**
 * A resit's observaties after its original's changed: what the original lost goes, what it gained
 * comes. Observaties only the resit has (from before format v3, migration "original's + own") stay.
 * Applying it twice gives the same result, so a save that failed halfway can be repeated.
 */
export function resitObsIds(
  resit: readonly string[],
  before: readonly string[],
  after: readonly string[],
): string[] {
  const kept = resit.filter((id) => !before.includes(id) || after.includes(id));
  return [...kept, ...after.filter((id) => !kept.includes(id))];
}

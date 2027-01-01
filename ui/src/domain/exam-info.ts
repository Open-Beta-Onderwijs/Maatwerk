// SPDX-License-Identifier: AGPL-3.0-or-later

// What the Toetsen screen and the test modals say about an exam: attempt code
// and label, the meta line, the points line and the RTTI totals with
// percentages (design spec 4.7, 4.11), and how the original's observaties reach
// its attempts (F-12).

import { categorieBadge } from './categories';
import { countText, formatNTerm, formatNumber } from './format';
import { calcResults, type RttiCategory } from './grades';
import { normKeuze, normKort } from './norm-keuze';
import { rapportNiveaus, rapportTotals } from './statistics';
import { groupCountText, isPo } from './po';
import type { Exam, OpgeslagenTaxonomie, Question } from './types';
import { examCategorie, examVakken, groupsWithIds, vakSchool } from './vakken';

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
 * RTTI: "28 punten (+4 bonus)", and its diagnostic points when it has any. With another taxonomie
 * its levels, and none for Geen; the questions without a level are counted.
 */
export function questionSummary(
  questions: readonly Question[],
  total = false,
  taxonomie?: OpgeslagenTaxonomie,
): string {
  const t = pointTotals(questions);
  const n = questions.length;
  const points = `${countText(t.normal, 'punt', 'punten')}${t.bonus > 0 ? ` (+${formatNumber(t.bonus)} bonus)` : ''}`;
  if (total) {
    const diag = questions
      .filter((q) => q.kind === 'diag' && q.max_points > 0)
      .map((q) => `${formatNumber(q.max_points)} diagnostisch`);
    return [points, ...diag].join(' · ');
  }
  const cats = rapportNiveaus({ id: '', questions: [...questions], taxonomie }, {}).map(
    (c) => `${c.niveau}: ${formatNumber(c.max)} (${c.share ?? 0}%)`,
  );
  const zonder =
    taxonomie === 'geen' ? 0 : questions.filter((q) => !(taxonomie ? q.niveau : q.rtti)).length;
  return [
    `${n} ${n === 1 ? 'vraag' : 'vragen'}`,
    points,
    ...cats,
    ...(zonder ? [`${countText(zonder, 'vraag', 'vragen')} zonder niveau`] : []),
  ].join(' · ');
}

/** "3 vragen · 9 punten (+2 bonus)": the heading of an opgave; diagnostic points do not count. */
export function opgaveSummary(questions: readonly Question[]): string {
  const t = pointTotals(questions);
  const n = questions.length;
  const points = `${formatNumber(t.normal)} ${t.normal === 1 ? 'punt' : 'punten'}`;
  return `${n} ${n === 1 ? 'vraag' : 'vragen'} · ${points}${t.bonus > 0 ? ` (+${formatNumber(t.bonus)} bonus)` : ''}`;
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
    if (!po) parts.push(e.norm ? normKort(normKeuze(e)) : `N-term ${formatNTerm(e.n_term ?? 1)}`);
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
  vakken?: string[];
  groepen?: string[];
  schoolsoort?: string[];
  jaarlaag?: string | number;
}

/** The badge text of an exam, `suffix` the letter of a resit; empty without a number. */
function badgeText(e: AttemptFields, suffix?: string): string {
  if (e.volgnummer == null) return '';
  const school = vakSchool();
  const sectie = e.subject ?? '';
  const groups = groupsWithIds(e.groepen ?? []);
  const vakken = examVakken(e);
  const own = vakken.filter((v) => groups.some((g) => g.vak === v));
  return categorieBadge(school, sectie, examCategorie(e, school), {
    vakken: own.length ? own : vakken,
    volgnummer: e.volgnummer,
    suffix,
  });
}

/**
 * The exam's number as shown: the badge of its category, `H301`, `VG5AC03` (M3 decisions 40, 54;
 * `maatwerk_core::categories`), with the letters of the vakken of its groups. The stored number is
 * jaarlaag * 100 + the sequence in the category. Empty without one.
 */
export function examNumber(e: AttemptFields): string {
  return badgeText(e);
}

/** The code on an attempt's badge: `H501`, or `H501-I` for a resit (first letter of its description). */
export function attemptCode(e: AttemptFields): string {
  if (!e.parent_id) return badgeText(e);
  return badgeText(e, (e.description ?? '').trim().charAt(0).toUpperCase() || '?');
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
 * comes; a resit has exactly the original's (decision 207). Applying it twice gives the same
 * result, so a save that failed halfway can be repeated.
 */
export function resitObsIds(resit: readonly string[], after: readonly string[]): string[] {
  const kept = resit.filter((id) => after.includes(id));
  return [...kept, ...after.filter((id) => !kept.includes(id))];
}

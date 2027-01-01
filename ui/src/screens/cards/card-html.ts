// SPDX-License-Identifier: AGPL-3.0-or-later

// Markup of the grade parts of the student and group cards (F-07, F-08, F-09;
// design spec 4.3, 4.4, board 1). Colours go through data attributes
// (utils/style-data.ts): strict CSP, no style attributes.

import {
  FAILS_ALARM,
  TREND_WORDS,
  type GroupCardNumbers,
  type ShownAverage,
  type StudentCard,
} from '../../domain/cards';
import {
  GROUP_MEAN_HINT,
  failCountText,
  formatFixed,
  formatGrade,
  formatHint,
  formatShown,
} from '../../domain/format';
import {
  GRADE_BAR,
  gradeBarColor,
  gradeTextColor,
  shownTextColor,
} from '../../domain/grade-colors';
import { failCount, type Histogram, type Stats } from '../../domain/statistics';
import type { Niveau } from '../../domain/types';
import { miniBars, miniHistHtml } from './mini-hist';
import { esc } from '../../utils/html';

/** Bar height (px) for a grade: proportional, 28 px for a 10, at least 3. */
export function barHeight(grade: number): number {
  return Math.max(3, Math.round((28 * Math.min(Math.max(grade, 0), 10)) / 10));
}

const ARROW = `<svg class="trend-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"
  role="img" aria-label="LABEL"><path d="M4 12h15M13 6l6 6-6 6"/></svg>`;

/** The trend arrow (spec 2.4): rotated and coloured by level, labelled; `niveau`: of which of two marks. */
export function trendArrowHtml(
  level: keyof typeof TREND_WORDS,
  niveau: Niveau | null = null,
): string {
  return ARROW.replace(
    'LABEL',
    `Trend${niveau ? ` ${niveau}` : ''}: ${TREND_WORDS[level]}`,
  ).replace('class="trend-arrow"', `class="trend-arrow trend-arrow--${level}"`);
}

function gradeB(g: number): string {
  return `<b data-color="${gradeTextColor(g)}">${formatGrade(g)}</b>`;
}

const shownText = (s: ShownAverage) => formatShown(s.value, s.fmt);

/** A shown student average (decision 93: the hover names the school's format). */
function shownB(s: ShownAverage): string {
  const color = shownTextColor({ shown: s.value, fails: s.fails });
  return `<b data-color="${color}" title="${esc(formatHint(s.fmt))}">${shownText(s)}</b>`;
}

/**
 * The right part of a student card: bars, year average with the trend, and
 * "laatste X,X" (upper school: alternating with "SE X,X").
 */
export function studentGradesHtml(n: StudentCard): string {
  if (n.average === null && n.se === null)
    return `<span class="s-card__none">Nog geen cijfers</span>`;
  if (n.average === null)
    // No grade this year yet, but an SE from earlier years (review 26-28 m5).
    return `<span class="s-card__nums"><span class="s-card__small">SE ${shownB(n.se!)}</span></span>`;
  const avg = n.average;
  const bars = n.bars
    .map(
      (b) =>
        `<span class="s-card__bar" title="${esc(b.title)}" data-h="${barHeight(b.grade)}px"` +
        ` data-bg="${b.diagnostic ? GRADE_BAR.diagnostic : gradeBarColor(b.grade)}"></span>`,
    )
    .join('');
  const barsLabel = `Cijfers: ${n.bars.map((b) => formatGrade(b.grade)).join(', ')}`;
  const last = n.last === null ? '' : `laatste ${gradeB(n.last)}`;
  const se = n.se === null ? '' : `SE ${shownB(n.se)}`;
  const both =
    [n.last === null ? '' : `Laatste ${formatGrade(n.last)}`, se ? `SE ${shownText(n.se!)}` : '']
      .filter(Boolean)
      .join(' · ') + (se ? `\nSE: ${formatHint(n.se!.fmt).toLowerCase()}` : '');
  const small =
    se && last
      ? // Years 4-6 (spec 4.3): the two alternate; reduced motion shows both on one line.
        `<span class="s-card__swap" title="${esc(both)}">
          <span class="s-card__swap-a">${last}</span>
          <span class="s-card__swap-b">${se}</span>
          <span class="s-card__swap-both">${last} · ${se}</span>
        </span>`
      : `<span class="s-card__small" title="${esc(both)}">${last || se}</span>`;
  return `
    <span class="s-card__bars" role="img" aria-label="${esc(barsLabel)}">${bars}</span>
    <span class="s-card__nums">
      <span class="s-card__avg" title="${esc(`Jaargemiddelde\n${formatHint(avg.fmt)}`)}">
        ${n.trend ? trendArrowHtml(n.trend.level) : ''}
        <span class="s-card__avg-value" data-color="${shownTextColor({ shown: avg.value, fails: avg.fails })}">${shownText(avg)}</span>
      </span>
      ${small}
    </span>`;
}

/** "2 onvoldoende (9%)" (user, 2026-12-11); the count from the crate's histogram. */
function failsHtml(l: GroupLayer): string {
  const s = l.stats;
  const alarm = s.fails >= FAILS_ALARM ? ' g-card__fails--alarm' : '';
  const text = l.hist ? failCountText(failCount(l.hist), s.fails) : `${s.fails}% onvoldoende`;
  return `<span class="g-card__fails${alarm}">${text}</span>`;
}

function meanSd(s: Stats, label = ''): string {
  const tag = label ? `<span class="g-card__tag">${label}</span> ` : '';
  return (
    `${tag}<b class="g-card__mean" data-color="${gradeTextColor(s.mean)}" title="${GROUP_MEAN_HINT}">${formatFixed(s.mean)}</b>` +
    ` <span class="g-card__sd">± ${formatFixed(s.sd)}</span>`
  );
}

interface GroupLayer {
  /** "R" or "SE"; empty for a lower-school group (only the year average). */
  tag: string;
  stats: Stats;
  hist: Histogram | null;
  /** The histogram's label. */
  label: string;
}

/** What a group card shows: the year averages, and in the upper school also the SE averages. */
function groupLayers(n: GroupCardNumbers): GroupLayer[] {
  const both = !!(n.year && n.se);
  const out: GroupLayer[] = [];
  if (n.year)
    out.push({
      tag: both ? 'R' : '',
      stats: n.year,
      hist: n.yearHistogram,
      label: 'Verdeling van de rapportcijfers',
    });
  if (n.se)
    out.push({
      tag: 'SE',
      stats: n.se,
      hist: n.seHistogram,
      label: 'Verdeling van de SE-cijfers',
    });
  return out;
}

/**
 * Two layers that fade into each other on the group clock (decision 97, swap-clock.ts). `still`
 * is what reduced motion shows instead, and what a screen reader reads (always: the fading
 * layers are hidden from it, so it does not read a value that is about to change).
 */
function swapHtml(a: string, b: string, still: string): string {
  return `<span class="g-swap"><span class="g-swap-a" aria-hidden="true">${a}</span><span class="g-swap-b" aria-hidden="true">${b}</span><span class="g-swap-still">${still}</span></span>`;
}

function distHtml(l: GroupLayer): string {
  if (!l.hist) return '';
  const { bars, passPct } = miniBars(l.hist);
  return `<span class="tcard-hist" role="img" aria-label="${esc(l.label)}">${miniHistHtml(bars, passPct)}</span>`;
}

function layerStatsHtml(l: GroupLayer): string {
  return `<span class="g-card__line">${meanSd(l.stats, l.tag)}</span>${failsHtml(l)}`;
}

/**
 * The distribution at the top right of a group card (F-35): the exam card's mini histogram of the
 * shown averages. Upper school: Rapport and SE fade into each other; reduced motion keeps Rapport.
 * Applying the style data must follow.
 */
export function groupDistHtml(n: GroupCardNumbers): string {
  const [a, b] = groupLayers(n);
  if (!a) return '';
  return b ? swapHtml(distHtml(a), distHtml(b), distHtml(a)) : distHtml(a);
}

/**
 * Mean ± SD and % onvoldoende at the bottom right of a group card: lower school "7,6 ± 1,4";
 * upper school "R …" and "SE …" fading with the distribution, each with its own % onvoldoende;
 * reduced motion shows "SE … · R …" on one line with the year's % onvoldoende (variant B).
 */
export function groupStatsHtml(n: GroupCardNumbers): string {
  const [a, b] = groupLayers(n);
  if (!a) return `<span class="g-card__fails">nog geen cijfers</span>`;
  if (!b) return layerStatsHtml(a);
  const still =
    `<span class="g-card__line">${meanSd(b.stats, 'SE')} <span class="g-card__sd">·</span> ${meanSd(a.stats, 'R')}</span>` +
    failsHtml(a);
  return swapHtml(layerStatsHtml(a), layerStatsHtml(b), still);
}

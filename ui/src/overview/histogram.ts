// SPDX-License-Identifier: AGPL-3.0-or-later

// Histogram of grades (design spec 3.10, PLAN-2 decision 30): the bins of
// `maatwerk-grades::histogram` (step 1 from 0,5; step 0,5 from 1,0), a count above every bar (0
// muted), the grade colour of the bin centre, an empty bin as a 2 px line and a dashed line at
// the 5,5 boundary. The Stapgrootte toggle belongs to "Alle leerlingen" histograms only.

import { examFailCountText, formatFixed } from '../domain/format';
import { gradeBarColor } from '../domain/grade-colors';
import { histogram } from '../domain/statistics';
import { meanLineHtml, studentCount } from './common';
import { esc } from '../utils/html';
import { inkortbaar } from '../utils/krap';

export type HistStep = 0.5 | 1;

interface HistBar {
  n: number;
  /** Bar height in px (2 for an empty bin). */
  height: number;
  /** Bar colour (hex); null for an empty bin (the border colour). */
  color: string | null;
  /** Axis label: "<1,5" ... "≤10,0". */
  label: string;
  /** Tooltip: "≥5,5 en <6,0: 3". */
  title: string;
}

export interface HistModel {
  bars: HistBar[];
  /** Left of the 5,5 line, in percent of the bar area. */
  passPct: number;
}

/** Room above the highest bar for its count. */
const COUNT_ROOM = 26;

/** The bars of a histogram `height` px high. */
export function histogramModel(grades: number[], step: HistStep, height: number): HistModel {
  const { bins, upper, passBin } = histogram(grades, step);
  const start = step === 0.5 ? 1.0 : 0.5;
  const max = Math.max(1, ...bins);
  const label = (i: number) => (i === upper.length - 1 ? '≤' : '<') + formatFixed(upper[i]!);
  const bars = bins.map((n, i) => ({
    n,
    height: n ? Math.round((n / max) * (height - COUNT_ROOM)) + 6 : 2,
    color: n ? gradeBarColor(start + (i + 0.5) * step) : null,
    label: label(i),
    title: `${i ? `≥${formatFixed(upper[i - 1]!)} en ` : ''}${label(i)}: ${n}`,
  }));
  return { bars, passPct: (passBin / bins.length) * 100 };
}

export interface HistogramOptions {
  /** Bar area height in px (100 on small cards, 160 for "Alle leerlingen"). */
  height?: number;
  /** aria-label of the chart. */
  label: string;
}

/** The chart: bars with counts, the 5,5 line and the axis labels. */
export function histogramHtml(model: HistModel, { height = 100, label }: HistogramOptions): string {
  const bars = model.bars
    .map(
      (b) =>
        `<div class="ov-hist__col"><span class="ov-hist__n${b.n ? '' : ' ov-hist__n--zero'}">${b.n}</span>` +
        `<div class="ov-hist__bar${b.color ? '' : ' ov-hist__bar--empty'}" title="${esc(b.title)}" data-h="${b.height}px"${b.color ? ` data-bg="${b.color}"` : ''}></div></div>`,
    )
    .join('');
  const labels = model.bars.map((b) => `<span>${esc(b.label)}</span>`).join('');
  return (
    `<div class="ov-hist">` +
    `<div class="ov-hist__plot"><div class="ov-hist__bars" role="img" aria-label="${esc(label)}" data-h="${height}px">${bars}</div>` +
    `<div class="ov-pass-line ov-hist__pass" title="Grens voldoende: 5,5" data-left="${model.passPct.toFixed(2)}%"></div></div>` +
    `<div class="ov-hist__labels">${labels}</div></div>`
  );
}

/** The "Stapgrootte: 0,5 punten / 1 punt" toggle (default 0,5). */
function stepToggleHtml(step: HistStep): string {
  const btn = (v: HistStep, text: string) =>
    `<button type="button" class="tog-btn hist-bin-btn${step === v ? ' selected' : ''}" data-bin="${v}" aria-pressed="${step === v}">${text}</button>`;
  return (
    `<div class="ov-step"><span class="ov-step__label">Stapgrootte:</span>` +
    `<div class="btn-toggle-group">${btn(0.5, '0,5 punten')}${btn(1, '1 punt')}</div></div>`
  );
}

/**
 * A histogram card: title, student count, the mean line and the bars. `lead` goes before the
 * title (a test badge). The card is left open: the caller closes it with `</div>`.
 */
export function histCardHtml(
  title: string,
  grades: number[],
  step: HistStep,
  height: number,
  lead = '',
): string {
  return (
    `<div class="ov-card"><div class="ov-card__head" data-krap="0">${lead}<span class="ov-card__title">${esc(title)}</span>` +
    `<span class="ov-card__count">· ${studentCount(grades.length)}</span><span class="ov-card__spacer"></span>${meanLineHtml(grades, examFailCountText)}</div>` +
    histogramHtml(histogramModel(grades, step, height), {
      height,
      label: `Cijferverdeling ${title}`,
    })
  );
}

/** The students who get one of two marks, with the name of the mark: "Havo". */
export interface HistMark {
  naam: string;
  grades: number[];
}

/**
 * A card with a histogram per mark, side by side (M6 decision 62, board 162 A); `n`: the students with a
 * mark, each once. Left open as {@link histCardHtml}.
 */
export function markHistCardHtml(
  title: string,
  n: number,
  marks: readonly HistMark[],
  step: HistStep,
  height: number,
  lead = '',
): string {
  const plot = ({ naam, grades }: HistMark) =>
    histogramHtml(histogramModel(grades, step, height), {
      height,
      label: `Cijferverdeling ${title}, ${naam.toLowerCase()}`,
    });
  const mean = (grades: number[]) =>
    `<span class="ov-card__spacer"></span>${meanLineHtml(grades, examFailCountText)}`;
  const count = `<span class="ov-card__count">· ${studentCount(n)}</span>`;
  const head = `${lead}<span class="ov-card__title">${esc(title)}</span>`;
  const [een] = marks;
  if (een && marks.length === 1)
    return (
      `<div class="ov-card"><div class="ov-card__head" data-krap="0">${head}<span class="ov-card__count">· ${inkortbaar(een.naam.toLowerCase())}</span>${count}${mean(een.grades)}</div>` +
      plot(een)
    );
  const delen = marks.map(
    (m) =>
      `<div class="ov-duo__deel"><div class="ov-card__head" data-krap="0"><span class="ov-duo__naam">${inkortbaar(m.naam)}</span>` +
      `<span class="ov-card__count">· ${studentCount(m.grades.length)}</span>${mean(m.grades)}</div>${plot(m)}</div>`,
  );
  return (
    `<div class="ov-card ov-card--breed"><div class="ov-card__head">${head}${count}</div>` +
    `<div class="ov-duo${step === 0.5 ? ' ov-duo--krap' : ''}" data-krap-samen>${delen.join('')}</div>`
  );
}

/** The "Alle leerlingen" card with its Stapgrootte toggle; re-rendered when the step changes. */
export function allStudentsHistHtml(
  grades: number[],
  step: HistStep,
  lead: string,
  marks?: { n: number; sets: readonly HistMark[] },
): string {
  const card = marks
    ? markHistCardHtml('Alle leerlingen', marks.n, marks.sets, step, 170, lead)
    : histCardHtml('Alle leerlingen', grades, step, 170, lead);
  return `${card}${stepToggleHtml(step)}</div>`;
}

/** The step of a click on a Stapgrootte button, or null when the click was elsewhere. */
export function clickedHistStep(target: Element): HistStep | null {
  const bin = target.closest<HTMLElement>('.hist-bin-btn');
  if (!bin) return null;
  return Number(bin.dataset.bin) === 1 ? 1 : 0.5;
}

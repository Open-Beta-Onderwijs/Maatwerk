// SPDX-License-Identifier: AGPL-3.0-or-later

// The columns of a group's score grid (design spec 4.10, board 13): where each kind of column
// sits, its heading and how its cells look. Row layout: docs at the top of domain/scoregrid.ts.
// The looks are classes in styles/scores.css; only the grade cell's colour is computed.

import { esc } from '../../utils/html';
import type { CellValue, Column } from '../../components/score-grid/score-grid';
import { formatNumber, parseDecimalLoose } from '../../domain/format';
import { gradeCellColor } from '../../domain/grade-colors';
import { qKind } from '../../domain/grades';
import {
  computedColumns,
  gradeInfoOf,
  hasMark,
  markColumns,
  parseScoreNum,
  type GradeInfo,
  type GridData,
} from '../../domain/scoregrid';
import { NIVEAU_NAAM } from '../../domain/norm-keuze';
import { niveausVan, niveauVan, taxonomieVan } from '../../domain/taxonomie';
import { examStructureMode, loneQuestionIds } from '../../domain/question-structure';
import { isTotalExam } from '../../domain/total-exam';
import type { Exam, Observatie, Question } from '../../domain/types';
import { overriddenGradeTip, tipDescription } from '../../overview/overridden-tip';
import type { TipContent } from '../../overview/tooltip';

export type RowStatus = 'ok' | 'partial' | 'invalid';

/** Where the columns and rows of one group's grid are. */
export interface GridLayout {
  /** Questions and observaties. */
  N: number;
  O: number;
  firstQCol: number;
  lastQCol: number;
  /** First observatie column (only meaningful when O > 0). */
  obsStart: number;
  lastObsCol: number;
  /** The first Cijfer column; with two marks there can be a second (M6 decision 61). */
  gradeCol: number;
  gradeCols: number[];
  /** The GEMIDDELDE and STANDAARDDEVIATIE rows. */
  summaryIdx: number;
  stdIdx: number;
  lastDataRow: number;
}

export function gridLayout(exam: Exam, O: number, data: GridData): GridLayout {
  const N = exam.questions.length;
  const summaryIdx = data.findIndex((r) => r[0] === '__avg__');
  const gradeCols = computedColumns(exam, data, O).grades;
  return {
    N,
    O,
    firstQCol: 2,
    lastQCol: N + 1,
    obsStart: N + 3,
    lastObsCol: O > 0 ? N + 3 + O - 1 : -1,
    gradeCol: gradeCols[0]!,
    gradeCols,
    summaryIdx,
    stdIdx: data.findIndex((r) => r[0] === '__std__'),
    lastDataRow: summaryIdx - 1,
  };
}

export const isQCol = (l: GridLayout, col: number) => col >= l.firstQCol && col <= l.lastQCol;
export const isObsCol = (l: GridLayout, col: number) =>
  l.O > 0 && col >= l.obsStart && col <= l.lastObsCol;

export const isGradeCol = (l: Pick<GridLayout, 'gradeCols'>, col: number) =>
  l.gradeCols.includes(col);

/** What the renderers read of the group grid. */
export interface CellContext {
  exam: Exam;
  obs: Observatie[];
  data: GridData;
  layout: GridLayout;
  rowStatus: RowStatus[];
  /** Selection cross-hair, a colleague's flash and the "not saved" mark. */
  decorate(td: HTMLTableCellElement, row: number, col: number): void;
}

export interface GridColumn extends Column {
  render(td: HTMLTableCellElement, row: number, col: number, value: CellValue): void;
}

/** Column widths (board 13); # and Naam stick to the left. */
const COL_WIDTH = { nr: 72, name: 190, question: 38, spacer: 10, obs: 32 } as const;

/** The colours of OBIT (four) and Bloom (six) by level; the classes are in score-grid.css. */
const LEVEL_COLOURS: Record<number, readonly string[]> = {
  4: ['r', 't1', 't2', 'i'],
  6: ['r', 'bloom2', 't1', 'bloom4', 't2', 'i'],
};

// A grid cell's text as a number; null when empty or not a number.
const cellNumber = (v: unknown): number | null => {
  const n = v === '' || v == null ? NaN : parseDecimalLoose(v);
  return Number.isFinite(n) ? n : null;
};

/** Tint of a score cell: full, partial, zero, N (not made) or not a valid score. */
export function scoreTint(value: CellValue, q: Pick<Question, 'max_points'>): string {
  if (value === '' || value === false || value === true) return '';
  if (String(value).toUpperCase().trim() === 'N') return 'sc-n';
  const num = parseScoreNum(value);
  if (isNaN(num) || num < 0 || num > q.max_points) return 'sc-bad';
  if (num === 0) return 'sc-zero';
  return num === q.max_points ? 'sc-full' : 'sc-part';
}

/** Tint of the percentage of a level: ≥ 80 green, ≥ 55 yellow, else red; NVT muted. */
export function pctTint(value: CellValue): string {
  if (value === 'NVT') return 'sc-pct--nvt';
  const pct = cellNumber(value);
  if (pct === null) return '';
  return pct >= 80 ? 'sc-full' : pct >= 55 ? 'sc-part' : 'sc-zero';
}

const ROW_STATUS_TITLE: Record<string, string> = {
  invalid: 'Deze leerling heeft een ongeldige score.',
  partial: 'Nog niet alle scores van deze leerling zijn ingevuld.',
  override: 'Het cijfer van deze leerling is met de hand overschreven.',
};

/** The tooltips of the overwritten grades by cell: a student can be in two groups of one toets. */
const overriddenTips = new WeakMap<HTMLElement, TipContent>();

/** The tooltip of a Cijfer cell; null when its grade is not overwritten. */
export const overriddenTip = (cell: HTMLElement): TipContent | null =>
  overriddenTips.get(cell) ?? null;

/** Gives a Cijfer cell its tooltip, and the same text to a screen reader; or takes both away. */
function setOverriddenTip(td: HTMLTableCellElement, info: GradeInfo | undefined): void {
  if (!info?.overridden) {
    overriddenTips.delete(td);
    delete td.dataset.tip;
    td.removeAttribute('aria-description');
    return;
  }
  const tip = overriddenGradeTip(info, true);
  overriddenTips.set(td, tip);
  td.dataset.tip = 'cijfer';
  td.dataset.tipAlign = 'right';
  td.setAttribute('aria-description', tipDescription(tip));
}

export function gridColumns(ctx: CellContext): GridColumn[] {
  const { exam, obs, data, layout, rowStatus, decorate } = ctx;
  const { summaryIdx, stdIdx, O } = layout;
  const isSummary = (row: number) => row === summaryIdx || row === stdIdx;
  const summaryClass = (td: HTMLTableCellElement, row: number) => {
    td.classList.add('sc-sum');
    if (row === summaryIdx) td.classList.add('sc-sum-first');
  };

  // Question heading: RTTI tag and points (small), then the section and number. A total exam
  // (step 47): points, then P, B or D; no RTTI.
  const total = isTotalExam(exam);
  // A lone vraag in its opgave shows the opgave only: "4", not "4a" (user, 2026-12-10).
  const lone = loneQuestionIds(exam.questions, examStructureMode(exam));
  // Opgaven with and without several vragen: a lone vraag keeps an empty fourth line, so RTTI,
  // points and opgave line up in every column (user, 2026-12-10).
  const mixed = lone.size > 0 && exam.questions.some((q) => !lone.has(q.id));
  const vraagText = (q: Question) =>
    !lone.has(q.id) ? esc(String(q.number ?? '')) : mixed ? '&nbsp;' : '';
  const qHeader = (q: Question) => {
    const kind = qKind(q);
    const title =
      kind === 'bonus'
        ? ' title="Bonusvraag"'
        : kind === 'diag'
          ? ' title="Diagnostische vraag"'
          : '';
    return (
      `<span class="sc-qh"${title}>` +
      // Geen has no levels: no line for one.
      (total || !niveaus.length
        ? ''
        : `<span class="hdr-rtti">${esc(niveauVan(q, taxonomie)) || (taxonomie === 'rtti' ? '' : '&nbsp;')}</span>`) +
      `<span class="hdr-pts">${esc(formatNumber(q.max_points))}p</span>` +
      (total
        ? `<span class="hdr-vraag">${esc(q.id)}</span></span>`
        : `<span class="hdr-opgave">${esc(String(q.section ?? ''))}</span>` +
          `<span class="hdr-vraag">${vraagText(q)}</span></span>`)
    );
  };
  const qHeaderClass = (q: Question) =>
    qKind(q) === 'bonus' ? 'sg-hdr-bonus' : qKind(q) === 'diag' ? 'sg-hdr-diag' : undefined;
  const obsHeader = (o: Observatie, oi: number) =>
    `<span class="hdr-obs" role="img" aria-label="${esc(o.naam ?? '')}" title="${esc(o.naam ?? '')}${oi < 12 ? ` (F${oi + 1})` : ''}">${esc(o.icon ?? '')}</span>`;
  const taxonomie = taxonomieVan(exam);
  const niveaus = niveausVan(taxonomie);
  const pctHeader = ({ letter, naam }: { letter: string; naam: string }, k: number) => {
    const kleur = taxonomie === 'rtti' ? letter.toLowerCase() : LEVEL_COLOURS[niveaus.length]![k]!;
    const html = `<span class="sc-pct-key sc-pct-key--${kleur}" aria-hidden="true"></span>${letter}%`;
    return taxonomie === 'rtti' ? html : `<span title="${esc(naam)}">${html}</span>`;
  };
  // Two marks: "Cijfer" small above the level (board 159 A).
  const marks = markColumns(data);
  const gradeHeader = (niveau: (typeof marks)[number]) =>
    niveau ? `<span class="hdr-cijfer">Cijfer</span> ${NIVEAU_NAAM[niveau]}` : 'Cijfer';

  function nrRenderer(td: HTMLTableCellElement, row: number, col: number): void {
    td.classList.add('sc-stick0');
    if (isSummary(row)) {
      summaryClass(td, row);
      td.textContent = '';
    } else {
      const status = rowStatus[row] ?? 'ok';
      const mark =
        status !== 'ok'
          ? status
          : marks.some((_, m) => gradeInfoOf(data, row, m)?.overridden)
            ? 'override'
            : null;
      if (mark) {
        td.classList.add(`sc-row--${mark}`);
        td.title = ROW_STATUS_TITLE[mark] ?? '';
      }
    }
    decorate(td, row, col);
  }

  function nameRenderer(td: HTMLTableCellElement, row: number, col: number): void {
    td.classList.add('sc-stick1', 'sc-name');
    if (isSummary(row)) {
      summaryClass(td, row);
      td.classList.add('sc-sum-label');
    } else if (rowStatus[row] === 'invalid') {
      td.classList.add('sc-name--invalid');
    }
    decorate(td, row, col);
  }

  function scoreRenderer(
    td: HTMLTableCellElement,
    row: number,
    col: number,
    value: CellValue,
  ): void {
    const q = exam.questions[col - layout.firstQCol];
    if (isSummary(row)) summaryClass(td, row);
    else if (q) {
      const kind = qKind(q);
      if (kind !== 'normal') td.classList.add(kind === 'bonus' ? 'sc-bonus' : 'sc-diag');
      const tint = scoreTint(value, q);
      if (tint) td.classList.add(tint);
    }
    decorate(td, row, col);
  }

  function obsRenderer(td: HTMLTableCellElement, row: number, col: number, value: CellValue): void {
    if (isSummary(row)) {
      summaryClass(td, row);
      // The grid empties read-only checkbox cells: write the ticked count (decision 29).
      td.textContent = typeof value === 'string' ? value : '';
    }
    decorate(td, row, col);
  }

  function totalRenderer(
    td: HTMLTableCellElement,
    row: number,
    col: number,
    value: CellValue,
  ): void {
    td.classList.add('sc-total');
    if (isSummary(row)) summaryClass(td, row);
    if (row === stdIdx && value !== '') td.textContent = `± ${String(value)}`;
    decorate(td, row, col);
  }

  function gradeRenderer(
    td: HTMLTableCellElement,
    row: number,
    col: number,
    value: CellValue,
  ): void {
    td.classList.add('sc-grade');
    if (row === stdIdx) {
      summaryClass(td, row);
      if (value !== '') td.textContent = `± ${String(value)}`;
    } else {
      if (row === summaryIdx) summaryClass(td, row);
      const fill = gradeCellColor(cellNumber(value));
      if (fill) {
        td.style.backgroundColor = fill; // keeps the cross-hair's background-image
        td.classList.add('sc-grade--filled');
      }
    }
    const m = layout.gradeCols.indexOf(col);
    const niveau = marks[m] ?? null;
    if (niveau && !isSummary(row) && !hasMark(data, row, niveau)) {
      td.classList.add('sc-grade--geen');
      td.title = `Deze leerling krijgt geen cijfer voor ${niveau}.`;
    }
    const info = row < summaryIdx ? gradeInfoOf(data, row, m) : undefined;
    const overridden = !!info?.overridden;
    td.classList.toggle('grade-override', overridden);
    td.classList.toggle('grade-override-stale', overridden && !!info?.stale);
    setOverriddenTip(td, info);
    decorate(td, row, col);
  }

  function pctRenderer(td: HTMLTableCellElement, row: number, col: number, value: CellValue): void {
    td.classList.add('sc-pct');
    if (isSummary(row)) summaryClass(td, row);
    else {
      const tint = pctTint(value);
      if (tint) td.classList.add(tint);
    }
    decorate(td, row, col);
  }

  function spacerRenderer(td: HTMLTableCellElement, row: number, col: number): void {
    td.classList.add('sc-spacer');
    decorate(td, row, col);
  }

  // Column order: #, Naam, scores, spacer, observaties + spacer, Totaal, Cijfer, spacer, RTTI.
  const spacer: GridColumn = {
    width: COL_WIDTH.spacer,
    header: '',
    headerClass: 'sc-spacer',
    render: spacerRenderer,
  };
  return [
    { width: COL_WIDTH.nr, header: '#', headerClass: 'sg-left sc-stick0', render: nrRenderer },
    {
      width: COL_WIDTH.name,
      header: 'Naam',
      headerClass: 'sg-left sc-stick1',
      render: nameRenderer,
    },
    ...exam.questions.map((q) => ({
      width: COL_WIDTH.question,
      header: qHeader(q),
      headerClass: qHeaderClass(q),
      render: scoreRenderer,
    })),
    spacer,
    ...(O > 0
      ? [
          ...obs.map((o, oi): GridColumn => ({
            width: COL_WIDTH.obs,
            header: obsHeader(o, oi),
            kind: 'checkbox',
            render: obsRenderer,
          })),
          spacer,
        ]
      : []),
    { width: 76, header: 'Totaal', render: totalRenderer },
    ...marks.map((niveau) => ({ width: 60, header: gradeHeader(niveau), render: gradeRenderer })),
    // A total exam has no RTTI: the row's R%…I% cells stay in the data, not shown. Geen has none.
    ...(total || !niveaus.length
      ? []
      : [
          spacer,
          ...niveaus.map((n, k) => ({
            width: 52,
            header: pctHeader(n, k),
            render: pctRenderer,
          })),
        ]),
  ];
}

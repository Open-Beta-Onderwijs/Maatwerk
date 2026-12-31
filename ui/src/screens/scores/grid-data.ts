// SPDX-License-Identifier: AGPL-3.0-or-later

// The rows of one group's score table (split from build.ts for the CSV export, 0.46.3): per
// student the typed scores, the observaties and the computed columns, then the Gemiddelde and
// Standaarddeviatie rows. Pure: every number from domain/scoregrid (the grade rules).

import {
  computedColumns,
  recomputeRow,
  recomputeSummaryRow,
  scoreCellText,
  type GridCell,
  type GridData,
  type GridMarks,
} from '../../domain/scoregrid';
import type { Exam, Observatie, ScoreRecord, Student } from '../../domain/types';
import { fullName } from '../../domain/ids';

/**
 * Row: [id, naam, ...N scores, spacer1, ...O obs, spacer2?, Totaal, Cijfer, spacer3, R%…I%], with
 * a Cijfer per mark (`marks`) and the levels of the taxonomie of the toets; the last two rows are
 * the average (sentinel `__avg__`) and the standard deviation (`__std__`).
 */
export function scoreGridData(
  exam: Exam,
  students: readonly Student[],
  scoreRecs: readonly (ScoreRecord | null | undefined)[],
  obs: readonly Observatie[],
  marks?: GridMarks,
): GridData {
  const O = obs.length;
  const N = exam.questions.length;
  const gridData: GridData = [];
  if (marks) gridData.marks = marks;
  const { levels, spacer, totaal } = computedColumns(exam, gridData, O);
  const computed = Array<string>((levels.at(-1) ?? spacer) + 1 - totaal).fill('');
  students.forEach((s, si) => {
    const rec = scoreRecs[si];
    const examScores = rec?.scores?.[exam.id] ?? {};
    const examObsIds = rec?.observations?.[exam.id] ?? [];
    const row: GridCell[] = [String(s.id), fullName(s)];
    exam.questions.forEach((q) => {
      const v = examScores[q.id];
      row.push(v === undefined ? '' : v === null ? 'N' : scoreCellText(v));
    });
    row.push(''); // spacer1
    if (O > 0) {
      obs.forEach((o) => row.push(examObsIds.includes(o.id)));
      row.push(''); // spacer2
    }
    row.push(...computed);
    gridData.push(row);
  });

  const trail = ['', ...(O > 0 ? [...Array<string>(O).fill(''), ''] : []), ...computed];
  gridData.push(['__avg__', 'Gemiddelde', ...Array<string>(N).fill(''), ...trail]);
  gridData.push(['__std__', 'Standaarddeviatie', ...Array<string>(N).fill(''), ...trail]);
  const avgIdx = gridData.length - 2;
  const stdIdx = gridData.length - 1;
  // Overwritten grades per student row ({ cijfer, berekend }), and what recomputeRow derived
  // from them (for the Cijfer cell's look and tooltip).
  gridData.overrides = Object.fromEntries(
    scoreRecs.map((rec, i) => [i, rec?.overrides?.[exam.id]]),
  );
  gridData.gradeInfo = {};
  for (let ri = 0; ri < avgIdx; ri++) recomputeRow(gridData, exam, ri, O);
  recomputeSummaryRow(gridData, avgIdx, stdIdx, exam, O);
  return gridData;
}

/**
 * A student who already has a row in an earlier group of the modal gets what that row shows: it can
 * hold a value of which the save still runs or failed (M6 decision 90).
 */
export function adoptShownRows(
  grid: GridData,
  earlier: readonly GridData[],
  exam: Exam,
  O: number,
): void {
  const shown = new Map(earlier.flatMap((g) => g.slice(0, -2).map((r, i) => [r[0], { g, i }])));
  const last = grid.length - 2;
  let adopted = false;
  for (let ri = 0; ri < last; ri++) {
    const from = shown.get(grid[ri]![0]);
    if (!from) continue;
    adopted = true;
    // The columns up to Totaal are the same in every group.
    const end = exam.questions.length + 3 + O;
    for (let col = 2; col < end; col++) grid[ri]![col] = from.g[from.i]![col];
    (grid.overrides ??= {})[ri] = from.g.overrides?.[from.i];
    recomputeRow(grid, exam, ri, O);
  }
  if (adopted) recomputeSummaryRow(grid, last, last + 1, exam, O);
}

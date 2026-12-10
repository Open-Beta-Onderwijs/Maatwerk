// SPDX-License-Identifier: AGPL-3.0-or-later

// The rows of one group's score table (split from build.ts for the CSV export, 0.46.3): per
// student the typed scores, the observaties and the computed columns, then the Gemiddelde and
// Standaarddeviatie rows. Pure: every number from domain/scoregrid (the grade rules).

import {
  recomputeRow,
  recomputeSummaryRow,
  scoreCellText,
  type GridCell,
  type GridData,
} from '../../domain/scoregrid';
import type { Exam, Observatie, ScoreRecord, Student } from '../../domain/types';
import { fullName } from '../../domain/ids';

/**
 * Row: [id, naam, ...N scores, spacer1, ...O obs, spacer2?, Totaal, Cijfer, spacer3, R%…I%];
 * the last two rows are the average (sentinel `__avg__`) and the standard deviation
 * (`__std__`).
 */
export function scoreGridData(
  exam: Exam,
  students: readonly Student[],
  scoreRecs: readonly (ScoreRecord | null | undefined)[],
  obs: readonly Observatie[],
): GridData {
  const O = obs.length;
  const N = exam.questions.length;
  const gridData: GridData = [];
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
    row.push('', '', '', '', '', '', ''); // Totaal, Cijfer, spacer3, R%, T1%, T2%, I%
    gridData.push(row);
  });

  const trail = [
    '',
    ...(O > 0 ? [...Array<string>(O).fill(''), ''] : []),
    ...Array<string>(7).fill(''),
  ];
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

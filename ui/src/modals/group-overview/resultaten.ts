// SPDX-License-Identifier: AGPL-3.0-or-later

// Group overview, tab Resultaten (spec 4.5.1, board 45; decisions 28, 29): rows of 30 px, test
// columns grouped by PERIODE, then JAAR with "gem." and (examendossier groups) "SE". Names as
// links with "· leerlingnummer" and the trend arrow; grade pills with the resit dot and the grade
// tooltip; a sticky tfoot with GEMIDDELDE and STANDAARDDEVIATIE.

import { formatGrade, formatShown } from '../../domain/format';
import { NIVEAU_NAAM } from '../../domain/norm-keuze';
import { testKindLabel } from '../../domain/test-type';
import type { Niveau, Observatie } from '../../domain/types';
import { examBadgeHtml, ovPillHtml, ovShownPillHtml } from '../../overview/common';
import { gradeWithDotHtml, resitSubline } from '../../overview/resit-dot';
import {
  averagesStats,
  columnStats,
  meanSdRowsHtml,
  type FootColumn,
} from '../../overview/sections';
import type { TipContent } from '../../overview/tooltip';
import { trendArrowHtml } from '../../screens/cards/card-html';
import { esc } from '../../utils/html';
import {
  columnGrades,
  columnNiveau,
  isEigen,
  yearAt,
  yearColumns,
  type Cell,
  type Column,
  type GroupModel,
  type Row,
} from './model';
import { byObsName } from '../../overview/obs-bars';
import { classRowHtml, type ClassSection } from './jaarlaag';
import { examNumber } from '../../domain/exam-info';

/** "Havo" under the badge of a toets with two marks, and under "gem.". */
const markHead = (niveau: Niveau | null): string =>
  niveau ? `<span class="gl-niveau"> ${NIVEAU_NAAM[niveau]}</span>` : '';

export interface NameOf {
  (s: GroupModel['rows'][number]['student']): string;
}

function examTitle(c: Column): string {
  return `${c.original.title ?? ''}${c.diagnostic ? ' (telt niet mee)' : ''}`;
}

/** The average of a student at a level; of a student of another level the one there is, muted. */
function jaarCell(m: GroupModel, r: Row, niveau: Niveau | null, cls: string): string {
  const shown = yearAt(r, niveau);
  if (isEigen(r, niveau) || !shown)
    return `<td class="ov-col-jaar${cls}">${ovShownPillHtml(shown, m.formats.r)}</td>`;
  const title = `Deze leerling heeft geen gemiddelde voor ${niveau}. Het ene gemiddelde telt hier ook mee.`;
  return `<td class="ov-col-jaar ${cls}" title="${title}"><span class="ov-pill gl-pill--ander">${formatShown(shown.shown, m.formats.r)}</span></td>`;
}

/** The tooltip of a cell (decision 29); `niveau`: of which of two marks. */
export function cellTip(
  col: Column,
  cell: Cell,
  observaties: ReadonlyMap<string, Observatie>,
  niveau: Niveau | null = null,
): TipContent {
  const head = `${examNumber(col.original)} ${col.original.title ?? ''}${niveau ? `, ${niveau}` : ''}: ${formatGrade(cell.grade)}`;
  let sub: string;
  if (col.po) {
    sub = cell.unplaced
      ? 'Niet ingedeeld in een projectgroep'
      : `Praktische opdracht${cell.projectgroep ? ` · projectgroep ${cell.projectgroep}` : ''}`;
    if (cell.resit) sub = `${resitSubline(cell.resit, cell.originalGrade)} · ${sub}`;
  } else if (col.diagnostic) sub = 'Diagnostisch, telt niet mee';
  else if (cell.resit) sub = resitSubline(cell.resit, cell.originalGrade);
  else sub = testKindLabel(col.kind);
  const obs = cell.obs
    .map((id) => observaties.get(id))
    .filter((o): o is Observatie => !!o)
    .sort(byObsName);
  return { head, sub, obs: cell.grade === null && !obs.length ? null : obs };
}

/**
 * The Resultaten table. `sections` (the jaarlaag overview): the rows per class, each under a row
 * with the class's means (as the toetsoverzicht); the footer stays the whole jaarlaag's.
 */
export function resultatenHtml(m: GroupModel, nameOf: NameOf, sections?: ClassSection[]): string {
  const jaren = yearColumns(m);
  const jaarSpan = jaren.length + (m.showSe ? 1 : 0);
  // A thin line before every periode but the first and before JAAR, through the whole table
  // (U18, user 2026-11-30; the reference meant to draw them).
  const starts = new Set<number>();
  let at = 0;
  m.periodes.forEach((p, i) => {
    if (i > 0) starts.add(at);
    at += p.span;
  });
  const sep = (j: number) => (starts.has(j) ? ' gl-sep' : '');
  const groupRow =
    `<tr class="ov-head-group"><th class="ov-head-gap"></th>` +
    m.periodes
      .map(
        (p, i) =>
          `<th colspan="${p.span}" class="gl-th${i > 0 ? ' gl-sep' : ''}">${esc(p.label)}</th>`,
      )
      .join('') +
    `<th colspan="${jaarSpan}" class="gl-th gl-th--jaar gl-sep">JAAR</th></tr>`;
  const headRow =
    `<tr><th class="ov-name-th">Naam</th>` +
    m.columns
      .map(
        (c, j) =>
          `<th class="gl-col${sep(j)}">${examBadgeHtml(c.original, examTitle(c))}${markHead(columnNiveau(m, c))}</th>`,
      )
      .join('') +
    jaren
      .map(
        (niveau, i) =>
          `<th class="gl-col gl-col--jaar ov-col-jaar${i ? '' : ' gl-sep'}" title="Gewogen jaargemiddelde${niveau ? ` voor ${niveau}` : ''}">gem.${markHead(niveau)}</th>`,
      )
      .join('') +
    (m.showSe
      ? `<th class="gl-col gl-col--jaar ov-col-jaar" title="Gemiddelde examendossier">SE</th>`
      : '') +
    `</tr>`;
  const half = m.columns.length / 2;
  const rowHtml = (r: GroupModel['rows'][number], i: number) => {
    const s = r.student;
    const name =
      `<td class="ov-name-td"><span class="ov-name">` +
      `<button type="button" class="ov-name__link student-name-btn" data-action="open-student-from-group" data-id="${esc(s.id)}">${esc(nameOf(s))}</button>` +
      `<span class="ov-name__nr">· ${esc(s.id)}</span>` +
      (r.trend ? trendArrowHtml(r.trend, m.niveaus?.length ? m.niveau : null) : '') +
      `</span></td>`;
    const cells = r.cells
      .map((cell, j) => {
        const col = m.columns[j]!;
        if (cell.geenCijfer)
          return `<td class="gl-cell gl-cell--geen${sep(j)}" title="Deze leerling krijgt geen cijfer voor ${m.niveau}."></td>`;
        const pill = ovPillHtml(cell.grade, col.diagnostic);
        const align = j >= half && j > 0 ? ' data-tip-align="right"' : '';
        return `<td class="gl-cell${sep(j)}" data-tip="${i}|${j}"${align} tabindex="-1">${gradeWithDotHtml(pill, cell.resit, { dotted: cell.obs.length > 0 })}</td>`;
      })
      .join('');
    const jaar =
      jaren.map((niveau, i) => jaarCell(m, r, niveau, i ? '' : ' gl-sep')).join('') +
      (m.showSe ? `<td class="ov-col-jaar">${ovShownPillHtml(r.se, m.formats.se)}</td>` : '');
    return `<tr class="ov-row">${name}${cells}${jaar}</tr>`;
  };
  const body = sections
    ? sections
        .map(
          (sec) => classRowHtml(m, sec, sep) + sec.rows.map((i) => rowHtml(m.rows[i]!, i)).join(''),
        )
        .join('')
    : m.rows.map(rowHtml).join('');
  const foot: FootColumn[] = [
    ...m.columns.map((c, j) => ({
      cell: columnStats(columnGrades(m, j)),
      diagnostic: c.diagnostic,
      className: sep(j).trim() || undefined,
    })),
    ...jaren.map((niveau, i) => ({
      cell: averagesStats(
        m.rows.map((r) => yearAt(r, niveau)?.raw).filter((g) => g !== undefined),
        m.formats.r,
      ),
      className: `ov-col-jaar${i ? '' : ' gl-sep'}`,
      meanOfShown: true,
    })),
    ...(m.showSe
      ? [
          {
            cell: averagesStats(
              m.rows.map((r) => r.seAvg).filter((g): g is number => g !== null),
              m.formats.se,
            ),
            className: 'ov-col-jaar',
            meanOfShown: true,
          },
        ]
      : []),
  ];
  return (
    `<table class="ov-table gl-table"><thead>${groupRow}${headRow}</thead>` +
    `<tbody>${body}</tbody><tfoot>${meanSdRowsHtml(foot)}</tfoot></table>`
  );
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// Group overview, tabs Cijferverdeling, Boxplot and RTTI-analyse (spec 4.5.2-4.5.4; decisions
// 30-32): a histogram card per test (three per row, step 1), a boxplot row per test in its type
// colour, the RTTI-verloop over the year and an RTTI card per test (PO's left out, with a note). With
// toetsen of more taxonomieën a switch: never two in one graph (M6 decision 53).

import { failCountText } from '../../domain/format';
import { emptyHtml, examBadgeHtml, meanLineHtml, NOTE_ICON } from '../../overview/common';
import { boxplotHtml } from '../../overview/boxplot';
import { histogramHtml, histogramModel } from '../../overview/histogram';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import { TAXONOMIEEN, type TaxonomieKeuze } from '../../domain/taxonomie';
import { rttiCardHtml } from '../../overview/rtti-card';
import { rttiLegendHtml, rttiLineHtml, rttiLineModel } from '../../overview/rtti-line';
import { taxonomieWisselHtml, type TaxonomieAantal } from '../../overview/wissel';
import { esc } from '../../utils/html';
import { columnGrades, columnNiveau, rttiColumns, type Column, type GroupModel } from './model';
import { examNumber } from '../../domain/exam-info';

const NO_TESTS = 'Deze groep heeft nog geen toetsen.';

/** "· havo" after the title of a toets with two marks; else nothing. */
const markHtml = (m: GroupModel, c: Column): string => {
  const niveau = columnNiveau(m, c);
  return niveau ? `<span class="ov-card__count gl-mark">· ${niveau}</span>` : '';
};

export function verdelingHtml(m: GroupModel): string {
  if (!m.columns.length) return emptyHtml(NO_TESTS);
  const cards = m.columns
    .map((c, j) => {
      const grades = columnGrades(m, j);
      const title = c.original.title ?? '';
      return (
        `<div class="ov-card ov-card--small"><div class="ov-card__head">${examBadgeHtml(c.original)}<span class="ov-card__title" title="${esc(title)}">${esc(title)}</span>${markHtml(m, c)}</div>` +
        `<div class="ov-card__sub" data-krap="0">${meanLineHtml(grades, failCountText)}</div>` +
        histogramHtml(histogramModel(grades, 1, 100), {
          height: 100,
          label: `Cijferverdeling ${title}${columnNiveau(m, c) ? `, ${columnNiveau(m, c)}` : ''}`,
        }) +
        `</div>`
      );
    })
    .join('');
  return `<div class="ov-grid ov-grid--3">${cards}</div>`;
}

export function boxHtml(
  m: GroupModel,
  nameOf: (s: GroupModel['rows'][number]['student']) => string,
): string {
  if (!m.columns.length) return emptyHtml(NO_TESTS);
  return boxplotHtml(
    m.columns.map((c, j) => ({
      labelHtml: `${examBadgeHtml(c.original)}<span title="${esc(c.original.title ?? '')}">${esc(c.original.title ?? '')}</span>${markHtml(m, c)}`,
      kind: c.kind,
      points: m.rows
        .filter((r) => r.cells[j]!.grade !== null)
        .map((r) => ({ name: nameOf(r.student), grade: r.cells[j]!.grade! })),
    })),
  );
}

/**
 * The taxonomieën of the toetsen with something to show, the one that the sectie has voorop first,
 * with the number of toetsen.
 */
export function niveauAantallen(m: GroupModel, voorop: TaxonomieKeuze): TaxonomieAantal[] {
  return (['rtti', 'obit', 'bloom'] as const)
    .map((taxonomie) => ({ taxonomie, n: rttiColumns(m, taxonomie).length }))
    .filter(({ n }) => n)
    .sort((a, b) => Number(b.taxonomie === voorop) - Number(a.taxonomie === voorop));
}

/**
 * The note under the RTTI-verloop: PO's and "alleen puntentotaal" tests have no RTTI, students
 * whose counted attempt is such a test are left out of a column, diagnostic tests count for
 * nothing, and the toetsen of another taxonomie are in a graph of their own.
 */
function rttiNote(
  m: GroupModel,
  taxonomie: TaxonomieMetNiveaus,
  cols: ReturnType<typeof rttiColumns>,
  aantallen: readonly TaxonomieAantal[],
): string {
  const { naam } = TAXONOMIEEN[taxonomie];
  const code = (c: Column) => `${examNumber(c.original)} ${c.original.title ?? ''}`.trim();
  const po = m.columns.filter((c) => c.po);
  const shown = new Set(cols.map((c) => c.col));
  const total = m.columns.filter((c) => c.total && !shown.has(c));
  const geen = m.columns.filter((c) => !c.po && !c.total && c.taxonomie === 'geen');
  const mixed = cols.filter((c) => c.skipped > 0);
  const diag = m.columns.filter(
    (c) => c.diagnostic && !c.po && (c.total || c.taxonomie === taxonomie),
  );
  const parts: string[] = [];
  for (const { taxonomie: ander, n } of aantallen.filter((a) => a.taxonomie !== taxonomie)) {
    const van = TAXONOMIEEN[ander].naam;
    parts.push(
      `${n} ${n === 1 ? 'toets' : 'toetsen'} met ${van} ${n === 1 ? 'staat' : 'staan'} bij ${van}.`,
    );
  }
  if (po.length)
    parts.push(
      `${po.map(code).join(', ')} ${po.length === 1 ? 'is een praktische opdracht en heeft' : 'zijn praktische opdrachten en hebben'} geen ${naam}-verdeling.`,
    );
  if (total.length)
    parts.push(
      `${total.map(code).join(', ')} ${total.length === 1 ? 'is een toets met alleen een puntentotaal en heeft' : 'zijn toetsen met alleen een puntentotaal en hebben'} geen ${naam}-verdeling.`,
    );
  if (geen.length)
    parts.push(
      `${geen.map(code).join(', ')} ${geen.length === 1 ? 'heeft' : 'hebben'} geen taxonomie.`,
    );
  for (const c of mixed)
    parts.push(
      `Bij ${code(c.col)} ${c.skipped === 1 ? 'telt 1 leerling' : `tellen ${c.skipped} leerlingen`} met een toets met alleen een puntentotaal niet mee.`,
    );
  if (diag.length)
    parts.push(
      `${diag.map((c) => examNumber(c.original)).join(', ')} ${diag.length === 1 ? 'is' : 'zijn'} diagnostisch.`,
    );
  if (!parts.length) return '';
  return `<div class="ov-note">${NOTE_ICON}` + `<span>${esc(parts.join(' '))}</span></div>`;
}

/**
 * The tab Niveau-analyse. `width`: the chart's width in px (measured from the pane). `voorop`: the
 * choice of the sectie (M6 decision 54); `gekozen`: what the teacher chose here.
 */
export function rttiHtml(
  m: GroupModel,
  width: number,
  voorop: TaxonomieKeuze = 'rtti',
  gekozen: TaxonomieMetNiveaus | null = null,
): string {
  const aantallen = niveauAantallen(m, voorop);
  const taxonomie =
    aantallen.find((a) => a.taxonomie === gekozen)?.taxonomie ??
    aantallen[0]?.taxonomie ??
    (voorop === 'geen' ? 'rtti' : voorop);
  const { naam } = TAXONOMIEEN[taxonomie];
  const cols = rttiColumns(m, taxonomie);
  const note = rttiNote(m, taxonomie, cols, aantallen);
  if (!cols.length) return `${emptyHtml(`Nog geen ${naam}-gegevens voor deze groep.`)}${note}`;
  const wissel = taxonomieWisselHtml(
    aantallen,
    taxonomie,
    taxonomie === voorop ? 'De keuze van de sectie staat voorop.' : '',
  );
  const model = rttiLineModel(
    cols.map((c) => ({ exam: c.col.original, pcts: c.pcts })),
    Math.max(400, Math.round(width)),
    250,
    null,
    taxonomie,
  );
  const line =
    `<div class="ov-card"><h3 class="ov-card__h3">${naam}-verloop over het jaar</h3>${rttiLegendHtml(taxonomie)}` +
    rttiLineHtml(model, `${naam}-verloop over het schooljaar`) +
    note +
    `</div>`;
  const cards = cols
    .map((c) =>
      rttiCardHtml({
        leadHtml: examBadgeHtml(c.col.original),
        title: c.col.original.title ?? '',
        pcts: c.pcts,
        taxonomie,
      }),
    )
    .join('');
  return `<div class="ov-stack">${wissel}${line}<div class="ov-grid ov-grid--2 ov-grid--flush">${cards}</div></div>`;
}

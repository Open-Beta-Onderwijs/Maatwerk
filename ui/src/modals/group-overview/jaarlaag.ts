// SPDX-License-Identifier: AGPL-3.0-or-later

// The jaarlaag overview (step 53b, board 103, decision 162): the group overview over every class
// of a cohort (`domain/cohorts.ts`). One model of all students; these are the parts that tell
// the classes apart: the class rows in Resultaten (as the toetsoverzicht), the boxplot blocks
// per exam with a row per class (collapsed at first) and "Observaties per groep". Classes take
// the toetsoverzicht's colours (`groupColor`). Every number comes from the crate.

import type { Observatie } from '../../domain/types';
import { emptyHtml, examBadgeHtml, ovPillHtml } from '../../overview/common';
import { boxAxisHtml, boxLegendHtml, boxRowHtml } from '../../overview/boxplot';
import { obsGroupBarsHtml } from '../../overview/obs-bars';
import { averagesStats, columnStats } from '../../overview/sections';
import { esc } from '../../utils/html';
import { groupColor } from '../exam-overview/charts';
import { failsSummary, obsRows, type GroupModel } from './model';
import { examNumber } from '../../domain/exam-info';

export interface ClassSection {
  id: string;
  name: string;
  /** "J. Jansen" (the class's docenten), or "Geen docent". */
  docent: string;
  /** Indexes into the model's rows. */
  rows: number[];
}

/** The class header row of Resultaten: name, docent and count, then the class means. */
export function classRowHtml(m: GroupModel, sec: ClassSection, sep: (j: number) => string) {
  const rows = sec.rows.map((i) => m.rows[i]!);
  const n = rows.length;
  const means = m.columns
    .map((c, j) => {
      const grades = rows.map((r) => r.cells[j]!.grade).filter((g): g is number => g !== null);
      return `<td class="gl-class__mean${sep(j)}">${ovPillHtml(columnStats(grades).mean, c.diagnostic)}</td>`;
    })
    .join('');
  const avg = (pick: (r: GroupModel['rows'][number]) => number | null, fmt: typeof m.formats.r) =>
    averagesStats(
      rows.map(pick).filter((g): g is number => g !== null),
      fmt,
    ).mean;
  const jaar =
    `<td class="ov-col-jaar gl-sep gl-class__mean">${ovPillHtml(avg((r) => r.yearAvg, m.formats.r))}</td>` +
    (m.showSe
      ? `<td class="ov-col-jaar gl-class__mean">${ovPillHtml(avg((r) => r.seAvg, m.formats.se))}</td>`
      : '');
  // "· 22 leerlingen · 2 onvoldoende (9%)" (user, 2026-12-11).
  const fails = failsSummary(m, sec.rows);
  return (
    `<tr class="gl-class"><th class="gl-class__head" scope="row">${esc(sec.name)} ` +
    `<span class="ov-section__extra">${esc(sec.docent)} · ${n} ${n === 1 ? 'leerling' : 'leerlingen'}${fails ? ` · ${esc(fails)}` : ''}</span></th>` +
    `${means}${jaar}</tr>`
  );
}

const CHEVRON = `<svg class="gl-boxblock__chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;

/**
 * The Boxplot tab: per exam a block with the box of all students and, expanded, a row per
 * class. All blocks start collapsed; "Alles uitklappen" at the top right (decision 162).
 */
export function boxBlocksHtml(
  m: GroupModel,
  sections: ClassSection[],
  nameOf: (s: GroupModel['rows'][number]['student']) => string,
): string {
  if (!m.columns.length) return emptyHtml('Deze groepen hebben nog geen toetsen.');
  const points = (j: number, rows: number[]) =>
    rows
      .map((i) => m.rows[i]!)
      .filter((r) => r.cells[j]!.grade !== null)
      .map((r) => ({ name: nameOf(r.student), grade: r.cells[j]!.grade! }));
  const everyone = m.rows.map((_, i) => i);
  const blocks = m.columns
    .map((c, j) => {
      const title = c.original.title ?? '';
      const head = boxRowHtml(
        {
          labelHtml:
            `<button type="button" class="gl-boxblock__toggle" data-action="box-toggle" aria-expanded="false">${CHEVRON}` +
            `${examBadgeHtml(c.original)}<span class="gl-boxblock__title"><span title="${esc(title)}">${esc(title)}</span>` +
            `<span class="gl-boxblock__sub">alle klassen · ${points(j, everyone).length}</span></span></button>`,
          kind: c.kind,
          points: points(j, everyone),
        },
        'gl-boxblock__head',
      );
      const classes = sections
        .map((sec, k) =>
          boxRowHtml(
            {
              labelHtml:
                `<span class="ov-legend__key" data-bg="${groupColor(k, sections.length)}"></span>` +
                `<span>${esc(sec.name)} <span class="gl-boxblock__n">· ${points(j, sec.rows).length}</span></span>`,
              kind: c.kind,
              points: points(j, sec.rows),
            },
            'gl-boxblock__class',
          ),
        )
        .join('');
      return `<div class="gl-boxblock" data-box-block>${head}<div class="gl-boxblock__classes" hidden>${classes}</div></div>`;
    })
    .join('');
  return (
    `<div class="gl-boxbar">${boxLegendHtml()}<span class="ov-card__spacer"></span>` +
    `<button type="button" class="btn btn--secondary btn--sm" data-action="box-all">Alles uitklappen</button></div>` +
    `<div class="ov-box gl-boxes">${blocks}${boxAxisHtml()}</div>`
  );
}

/** Opens or closes one block, or all of them; the toolbar button follows. */
export function wireBoxBlocks(pane: HTMLElement): void {
  const blocks = () => [...pane.querySelectorAll<HTMLElement>('[data-box-block]')];
  const set = (block: HTMLElement, open: boolean) => {
    block.classList.toggle('gl-boxblock--open', open);
    block.querySelector('.gl-boxblock__classes')?.toggleAttribute('hidden', !open);
    block.querySelector('[data-action="box-toggle"]')?.setAttribute('aria-expanded', String(open));
  };
  const sync = () => {
    const all = pane.querySelector<HTMLElement>('[data-action="box-all"]');
    if (all)
      all.textContent = blocks().every((b) => b.classList.contains('gl-boxblock--open'))
        ? 'Alles inklappen'
        : 'Alles uitklappen';
  };
  pane.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!b) return;
    if (b.dataset.action === 'box-toggle') {
      const block = b.closest<HTMLElement>('[data-box-block]');
      if (block) set(block, !block.classList.contains('gl-boxblock--open'));
    } else if (b.dataset.action === 'box-all') {
      const open = !blocks().every((x) => x.classList.contains('gl-boxblock--open'));
      blocks().forEach((x) => set(x, open));
    } else return;
    sync();
  });
}

/**
 * "Observaties per groep": per observatie a bar per class. "Alle toetsen" (`column` null): the
 * class's students who got it on at least one test; one exam: those who got it there.
 */
export function obsPerClassHtml(
  m: GroupModel,
  sections: ClassSection[],
  observaties: Observatie[],
  column: number | null,
): string {
  const rows = obsRows(m, observaties).filter((r) => column === null || r.counts[column] !== null);
  const seg =
    `<div class="segmented gl-obs-seg" role="group" aria-label="Toets">` +
    [
      `<button type="button" class="segmented__opt" data-obs-col="" aria-pressed="${column === null}">Alle toetsen</button>`,
      ...m.columns.map(
        (c, j) =>
          `<button type="button" class="segmented__opt" data-obs-col="${j}" aria-pressed="${column === j}" title="${esc(c.original.title ?? '')}">${esc(examNumber(c.original) || String(j + 1))}</button>`,
      ),
    ].join('') +
    `</div>`;
  const has = (i: number, id: string) =>
    column === null
      ? m.rows[i]!.cells.some((c) => c.obs.includes(id))
      : m.rows[i]!.cells[column]!.obs.includes(id);
  const body = rows.length
    ? obsGroupBarsHtml(
        sections.map((s, k) => ({ name: s.name, color: groupColor(k, sections.length) })),
        rows.map((r) => ({
          obs: r.obs,
          values: sections.map((s) => ({
            n: s.rows.filter((i) => has(i, r.obs.id)).length,
            of: s.rows.length,
          })),
        })),
      )
    : emptyHtml('Geen observaties bij deze toets.');
  return (
    `<div class="ov-card gl-obs-classes"><div class="ov-card__head"><h3 class="ov-card__h3">Observaties per groep</h3><span class="ov-card__spacer"></span>${seg}</div>` +
    `<p class="ov-meanline">percentage van de klas${column === null ? '; alle toetsen: minstens één keer' : ''}</p>` +
    `<div data-obs-classes-body>${body}</div></div>`
  );
}

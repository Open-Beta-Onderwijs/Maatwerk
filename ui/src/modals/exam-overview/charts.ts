// SPDX-License-Identifier: AGPL-3.0-or-later

// Exam overview, tabs Cijferverdeling, Boxplot cijfers and Vraaganalyse (spec 4.6.2-4.6.4;
// decisions 30, 31, 36): "Alle leerlingen" with the Stapgrootte toggle and a card per group (two
// per row, step 1); boxplot rows Alle leerlingen and each group in the test's type colour;
// Vraaganalyse restyled only (a bar per question in the colour of its level, then a thin bar per group).
// With two marks (M6 decision 62, board 162 A) a histogram and a boxplot row for each.

import { countText } from '../../domain/format';
import { qKind } from '../../domain/grades';
import { examQuestionLabels } from '../../domain/question-structure';
import { NIVEAU_HEX, niveauStijlen } from '../../domain/niveau-stijl';
import { NIVEAU_NAAM } from '../../domain/norm-keuze';
import { pct, questionStats, type StatAttempt } from '../../domain/statistics';
import { metNiveaus, niveauVan, TAXONOMIEEN, taxonomieVan } from '../../domain/taxonomie';
import { testKind } from '../../domain/test-type';
import type { Exam, Student } from '../../domain/types';
import { emptyHtml, examBadgeHtml, studentCount } from '../../overview/common';
import { boxplotHtml, type BoxRow } from '../../overview/boxplot';
import {
  allStudentsHistHtml,
  histCardHtml,
  markHistCardHtml,
  type HistMark,
  type HistStep,
} from '../../overview/histogram';
import { rttiLegendHtml } from '../../overview/rtti-line';
import { esc } from '../../utils/html';
import {
  gradedCount,
  hasPoints,
  markSets,
  type ExamOverviewData,
  type Graded,
  type Stand,
} from './data';

const NO_SCORES = 'Nog geen scores ingevoerd.';

/** The colour of the i-th of n groups: the accent, lighter for each next group (board 46). */
export function groupColor(i: number, n: number): string {
  const pct = n <= 1 ? 100 : Math.round(100 - (i * 55) / (n - 1));
  return `color-mix(in srgb, var(--accent) ${pct}%, var(--surface))`;
}

/** The "Alle leerlingen" histogram with its toggle; re-rendered when the step changes. */
export function allHistHtml(data: ExamOverviewData, step: HistStep): string {
  const marks = data.niveaus && { n: gradedCount(data), sets: histMarks(data) };
  return allStudentsHistHtml(data.grades, step, examBadgeHtml(data.exam), marks);
}

const histMarks = (stand: Stand): HistMark[] =>
  markSets(stand).map((m) => ({ naam: NIVEAU_NAAM[m.niveau!], grades: m.grades }));

export function verdelingHtml(data: ExamOverviewData, step: HistStep): string {
  if (!gradedCount(data)) return emptyHtml(NO_SCORES);
  const groups = data.groups
    .filter(gradedCount)
    .map((g) =>
      data.niveaus
        ? `${markHistCardHtml(g.group.name, gradedCount(g), histMarks(g), 1, 110)}</div>`
        : `${histCardHtml(g.group.name, g.grades, 1, 110)}</div>`,
    )
    .join('');
  return (
    `<div class="ov-stack"><div class="xo-hist-all">${allHistHtml(data, step)}</div>` +
    (groups
      ? `<div class="ov-grid ov-grid--2 ov-grid--flush${data.niveaus ? ' ov-grid--vul' : ''}">${groups}</div>`
      : '') +
    `</div>`
  );
}

export function boxHtml(data: ExamOverviewData, nameOf: (s: Student) => string): string {
  if (!gradedCount(data)) return emptyHtml(NO_SCORES);
  const kind = testKind(data.exam);
  const byId = new Map(data.students.map((s) => [String(s.id), s]));
  const points = (list: Graded[]) =>
    list.map((x) => ({
      name: byId.has(x.id) ? nameOf(byId.get(x.id)!) : x.id,
      grade: x.grade,
    }));
  const stands = [
    { name: 'Alle leerlingen', stand: data as Stand },
    ...data.groups.filter(gradedCount).map((g) => ({ name: g.group.name, stand: g as Stand })),
  ];
  // A row per mark, the name of the set at the first one (a screen reader hears it at both).
  const rows = stands.flatMap(({ name, stand }) =>
    markSets(stand).map((m, i, sets) => {
      const count = studentCount(m.graded.length);
      if (!m.niveau)
        return {
          labelHtml: `<span class="ov-box__name">${esc(name)}</span><span class="ov-card__count">· ${count}</span>`,
          kind,
          points: points(m.graded),
        };
      const labelHtml =
        `<span class="ov-box__name">${i ? `<span class="ov-lees">${esc(name)}</span>` : esc(name)}</span>` +
        `<span class="ov-card__count ov-box__cijfer"><b>${NIVEAU_NAAM[m.niveau]}</b> · ${count}</span>`;
      const hoog = m.niveau === data.niveaus!.at(-1) && data.niveaus!.length > 1;
      const cijfer: BoxRow['cijfer'] = hoog ? 'hoog' : 'laag';
      const samen = i < sets.length - 1;
      return { labelHtml, kind, points: points(m.graded), cijfer, samen };
    }),
  );
  return boxplotHtml(
    rows,
    data.niveaus?.map((n) => NIVEAU_NAAM[n]),
  );
}

/** The questions of the exam with their label and pooled percentage. */
function questionRows(exam: Exam, attempts: StatAttempt[]) {
  const byId = new Map(questionStats(attempts).map((s) => [s.question, s.points]));
  const labels = examQuestionLabels(exam);
  return exam.questions.map((q) => {
    const p = byId.get(q.id);
    return {
      q,
      label: labels.get(q.id) ?? q.id,
      pct: p && p.max > 0 ? pct(p.scored, p.max) : null,
    };
  });
}

export function vraagHtml(data: ExamOverviewData): string {
  if (!hasPoints(data.attempts)) return emptyHtml('Geen vraagdata beschikbaar.');
  const { exam } = data;
  const all = questionRows(exam, data.attempts);
  const taxonomie = taxonomieVan(exam);
  const stijlen = niveauStijlen(taxonomie);
  const kleuren = new Map(stijlen.map((n) => [n.letter, NIVEAU_HEX[n.kleur]] as const));
  // Geen: one colour, and nothing to explain.
  const normaal = stijlen.length ? 'var(--muted)' : 'var(--accent)';
  const kleurUitleg =
    taxonomie === 'rtti'
      ? 'kleur = RTTI-categorie van de vraag'
      : stijlen.length
        ? `kleur = ${TAXONOMIEEN[taxonomie!].naam}-niveau van de vraag`
        : '';
  const bar = (pct: number | null, color: string, cls: string) =>
    `<div class="xo-q__track ${cls}"><div class="xo-q__bar" data-w="${pct ?? 0}%" data-bg="${color}"></div></div>`;
  const allRows = all
    .map((r) => {
      const niveau = niveauVan(r.q, taxonomie);
      const color = qKind(r.q) === 'normal' ? (kleuren.get(niveau) ?? normaal) : 'var(--muted)';
      const title = `${r.label}${niveau ? ` (${niveau})` : ''}: ${r.pct ?? '—'}%`;
      return (
        `<div class="xo-q" title="${esc(title)}"><span class="xo-q__label">${esc(r.label)}</span>` +
        `<span class="xo-q__max">${r.q.max_points == null ? '' : esc(countText(Number(r.q.max_points), 'punt', 'punten'))}</span>${bar(r.pct, color, '')}` +
        `<span class="xo-q__pct">${r.pct == null ? '—' : `${r.pct}%`}</span></div>`
      );
    })
    .join('');
  const groups = data.groups.filter((g) => hasPoints(g.attempts));
  const perGroup = groups.map((g) => questionRows(exam, g.attempts));
  const legend = groups
    .map(
      (g, i) =>
        `<span><span class="ov-legend__key" data-bg="${groupColor(i, groups.length)}"></span>${esc(g.group.name)}</span>`,
    )
    .join('');
  const groupRows = all
    .map(
      (r, qi) =>
        `<div class="xo-q xo-q--groups"><span class="xo-q__label">${esc(r.label)}</span><div class="xo-q__stack">` +
        perGroup
          .map((rows, gi) => {
            const p = rows[qi]!.pct;
            return `<div class="xo-q__thin" title="${esc(`${groups[gi]!.group.name}: ${p ?? '—'}%`)}">${bar(p, groupColor(gi, groups.length), 'xo-q__track--thin')}<span class="xo-q__gpct">${p == null ? '—' : `${p}%`}</span></div>`;
          })
          .join('') +
        `</div></div>`,
    )
    .join('');
  return (
    `<div class="ov-stack"><div class="ov-card"><div class="ov-card__head"><h3 class="ov-card__h3">Score per vraag, alle leerlingen</h3><span class="ov-card__spacer"></span><span class="ov-meanline">${kleurUitleg}</span></div>` +
    `${metNiveaus(taxonomie) ? rttiLegendHtml(taxonomie) : ''}${allRows}</div>` +
    (groups.length
      ? `<div class="ov-card"><div class="ov-card__head"><h3 class="ov-card__h3">Score per vraag, per groep</h3><span class="ov-card__spacer"></span><div class="ov-legend ov-legend--inline">${legend}</div></div>${groupRows}</div>`
      : '') +
    `</div>`
  );
}

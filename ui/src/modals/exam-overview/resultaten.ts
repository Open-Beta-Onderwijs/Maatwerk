// SPDX-License-Identifier: AGPL-3.0-or-later

// Exam overview, tab Resultaten (spec 4.6.1, board 46; decision 35): one table with a sticky
// thead, a heading row per group ("Groep 5A · 12 leerlingen"), columns Naam, Totaal, Cijfer, an
// icon column per observatie and the levels of the taxonomie (R/T1/T2/I); GEMIDDELDE and STANDAARDDEVIATIE under each group
// with the score grid's rules (step 25, decision 29: totals and grades mean ± SD, the ticked
// count per observatie, per level the mean of the graded rows' percentages). Verzameloverzicht:
// the resit dot right of the grade and an empty column before the icons. A total exam (F-37) has
// no such columns. Two marks (M6 decisions 51 and 62): a Cijfer column for each.

import { formatFixed, formatNumber } from '../../domain/format';
import { niveausOf, type TaxonomieMetNiveaus } from '../../domain/grades';
import { niveauStijlen } from '../../domain/niveau-stijl';
import { NIVEAU_NAAM } from '../../domain/norm-keuze';
import { stats } from '../../domain/statistics';
import { metNiveaus, taxonomieVan } from '../../domain/taxonomie';
import type { Niveau, Student } from '../../domain/types';
import { examFailsText, ovPillHtml } from '../../overview/common';
import { overriddenGradeTip, tipDescription } from '../../overview/overridden-tip';
import { gradeWithDotHtml, resitInfo } from '../../overview/resit-dot';
import { sdText } from '../../overview/sections';
import type { TipContent } from '../../overview/tooltip';
import { isTotalExam } from '../../domain/total-exam';
import { esc } from '../../utils/html';
import { inkortbaar } from '../../utils/krap';
import type { ExamOverviewData, StudentData } from './data';

export interface Section {
  name: string;
  students: Student[];
}

function totaalText(d: StudentData | undefined): string {
  const r = d?.results;
  if (!r || !Object.keys(d.questionScores).length) return '';
  const plus = r.hasBonus && r.scored > r.normalMax ? ' (+)' : '';
  return `${formatNumber(r.scored)} / ${formatNumber(r.normalMax)}${plus}`;
}

/** A level of a student: 'NVT' without points, and for an attempt of another taxonomie. */
function levelPct(d: StudentData, t: TaxonomieMetNiveaus, letter: string): number | 'NVT' {
  if (!d.results || taxonomieVan(d.exam) !== t) return 'NVT';
  return niveausOf(d.results).find((n) => n.niveau === letter)?.pct ?? 'NVT';
}

function levelText(d: StudentData | undefined, t: TaxonomieMetNiveaus, letter: string): string {
  if (!d?.results || !Object.keys(d.questionScores).length) return '';
  const v = levelPct(d, t, letter);
  return v === 'NVT' ? v : `${v}%`;
}

const markOfStudent = (d: StudentData | undefined, niveau: Niveau | null) =>
  niveau ? d?.marks?.find((m) => m.niveau === niveau) : undefined;

const gradeOf = (d: StudentData, niveau: Niveau | null): number | null =>
  (niveau ? markOfStudent(d, niveau)?.grade : d.grade) ?? null;

/** The grades of one Cijfer column. */
const gradesOf = (list: readonly StudentData[], niveau: Niveau | null): number[] =>
  list.map((d) => gradeOf(d, niveau)).filter((g) => g !== null);

/**
 * The tooltip of the grade of a student (Scores invoeren has the same); null when not overwritten.
 * `niveau`: which of two marks.
 */
export function gradeTip(
  d: StudentData | undefined,
  niveau: Niveau | null = null,
): TipContent | null {
  if (niveau) {
    const ov = markOfStudent(d, niveau)?.overschreven;
    return ov ? overriddenGradeTip(ov, false) : null;
  }
  const r = d?.results;
  if (!r?.overridden) return null;
  const { calculatedGrade, overrideStale: stale } = r;
  return overriddenGradeTip(
    { calculatedGrade, stale, berekend: d?.override?.berekend ?? null },
    false,
  );
}

function gradeCell(
  id: string,
  d: StudentData | undefined,
  { isSummary, marksOf }: ExamOverviewData,
  niveau: Niveau | null,
): string {
  if (niveau && !marksOf?.get(id)?.includes(niveau))
    return `<td class="xo-grade--geen" title="Deze leerling krijgt geen cijfer voor ${niveau}."></td>`;
  const grade = d ? gradeOf(d, niveau) : null;
  const mark = markOfStudent(d, niveau);
  const stale = niveau ? mark?.overschreven?.stale : d?.results?.overrideStale;
  const tip = gradeTip(d, niveau);
  const overridden = !!tip;
  // In the tab order: the tooltip is there for the keyboard too.
  const attrs = tip
    ? ` data-tip="${esc(id)}"${niveau ? ` data-niveau="${niveau}"` : ''} tabindex="0" aria-description="${esc(tipDescription(tip))}"`
    : '';
  const cls = `xo-grade${overridden ? ' xo-grade--override' : ''}${stale ? ' grade-override-stale' : ''}`;
  const dot = isSummary ? resitInfo(niveau ? mark?.attempt : d?.attempt) : null;
  const pill = ovPillHtml(grade, false, overridden);
  return `<td class="${cls}"${attrs}>${gradeWithDotHtml(pill, dot)}</td>`;
}

/**
 * The taxonomie of the level columns: none when no attempt shown has levels, i.e. every one is a
 * total exam (decision 99) or has Geen. In the verzameloverzicht the attempts that count decide, so a
 * total original with ordinary resits still shows them; the row of an attempt without them, or with
 * those of another taxonomie, reads NVT (review 47 m2).
 */
function levelTaxonomie(data: ExamOverviewData): TaxonomieMetNiveaus | null {
  const attempts = data.isSummary ? [...data.byStudent.values()].map((d) => d.exam) : [];
  const met = [data.exam, ...attempts].filter((e) => !isTotalExam(e)).map(taxonomieVan);
  return met.find(metNiveaus) ?? null;
}

/** The Cijfer columns: one, or one for every mark that these students get. */
const gradeColumns = (data: ExamOverviewData): readonly (Niveau | null)[] => data.niveaus ?? [null];

function footHtml(data: ExamOverviewData, list: StudentData[], isSummary: boolean): string {
  const taxonomie = levelTaxonomie(data);
  const niveaus = niveauStijlen(taxonomie);
  const cijfers = gradeColumns(data).map((niveau) => gradesOf(list, niveau));
  const graded = list.filter((d) => gradeColumns(data).some((n) => gradeOf(d, n) !== null));
  const totals = list
    .filter((d) => d.results && Object.keys(d.questionScores).length)
    .map((d) => d.results!.scored);
  const ts = totals.length ? stats(totals) : null;
  const perCijfer = cijfers.map((g) => (g.length ? stats(g) : null));
  const obsCells = data.observaties
    .map((o, i) => {
      const n = list.filter((d) => d.obs.includes(o.id)).length;
      return `<td class="xo-num${i === 0 ? ' xo-sep' : ''}">${n}</td>`;
    })
    .join('');
  const rttiCells = niveaus
    .map(({ letter }, i) => {
      const pcts = graded
        .map((d) => levelPct(d, taxonomie!, letter))
        .filter((v): v is number => typeof v === 'number');
      const m = pcts.length ? stats(pcts)!.mean : null;
      const text = m !== null ? `${formatFixed(m, 0)}%` : graded.length ? 'NVT' : '';
      return `<td class="xo-num${i === 0 ? ' xo-sep' : ''}">${text}</td>`;
    })
    .join('');
  const blank = isSummary ? '<td></td>' : '';
  const rest = data.observaties.length + niveaus.length;
  const gemiddelden = perCijfer.map((gs) => `<td>${ovPillHtml(gs?.mean ?? null)}</td>${blank}`);
  const sds = perCijfer.map((gs) => `<td>${gs ? esc(sdText(gs.sd)) : ''}</td>${blank}`);
  return (
    `<tr class="ov-foot ov-foot--mean"><td class="ov-foot__label">GEMIDDELDE</td>` +
    `<td class="xo-num">${ts ? formatFixed(ts.mean) : ''}</td>` +
    `${gemiddelden.join('')}${obsCells}${rttiCells}</tr>` +
    `<tr class="ov-foot ov-foot--sd"><td class="ov-foot__label">STANDAARDDEVIATIE</td>` +
    `<td>${ts ? esc(sdText(ts.sd)) : ''}</td>${sds.join('')}` +
    `${rest ? `<td colspan="${rest}"></td>` : ''}</tr>`
  );
}

/**
 * " · 3 onvoldoendes (25%)" over the graded rows of a group, empty without grades (decision 195); with
 * two marks " · havo: 1 onvoldoende (17%) · vwo: …".
 */
function failsExtra(data: ExamOverviewData, list: readonly StudentData[]): string {
  return gradeColumns(data)
    .map((niveau) => {
      const text = examFailsText(gradesOf(list, niveau));
      return text ? ` · ${inkortbaar(`${niveau ? `${niveau}: ` : ''}${text}`)}` : '';
    })
    .join('');
}

export function resultatenHtml(
  data: ExamOverviewData,
  sections: Section[],
  nameOf: (s: Student) => string,
): string {
  const { observaties, isSummary } = data;
  const taxonomie = levelTaxonomie(data);
  const niveaus = niveauStijlen(taxonomie);
  const cijfers = gradeColumns(data);
  const nCols = 2 + cijfers.length * (isSummary ? 2 : 1) + observaties.length + niveaus.length;
  const cijferHead = cijfers.map(
    (niveau) =>
      `<th class="xo-col-grade">${niveau ? `<span class="xo-cijfer">Cijfer</span> ${NIVEAU_NAAM[niveau]}` : 'Cijfer'}</th>` +
      (isSummary
        ? `<th class="xo-col-dot" title="Poging die telt${niveau ? ` voor ${niveau}` : ''}"></th>`
        : ''),
  );
  const head =
    `<tr><th class="ov-name-th">Naam</th><th class="xo-col-tot">Totaal</th>${cijferHead.join('')}` +
    observaties
      .map(
        (o, i) =>
          `<th class="xo-col-obs${i === 0 ? ' xo-sep' : ''}" title="${esc(o.naam ?? '')}">${esc(o.icon ?? '')}</th>`,
      )
      .join('') +
    niveaus
      .map(
        ({ letter, naam, kleur }, i) =>
          `<th class="xo-col-rtti xo-rtti--${kleur}${i === 0 ? ' xo-sep' : ''}" title="${letter} ${naam}">${letter}</th>`,
      )
      .join('') +
    `</tr>`;
  const body = sections
    .filter((sec) => sec.students.length)
    .map((sec) => {
      const rows = sec.students
        .map((s) => {
          const d = data.byStudent.get(String(s.id));
          const obsCells = observaties
            .map((o, i) => {
              const marked = !!d?.obs.includes(o.id);
              return `<td class="xo-obs${i === 0 ? ' xo-sep' : ''}"${marked ? ` title="${esc(o.naam ?? '')}"` : ''}>${marked ? esc(o.icon ?? '') : ''}</td>`;
            })
            .join('');
          const rtti = niveaus
            .map(
              (n, i) =>
                `<td class="xo-num${i === 0 ? ' xo-sep' : ''}">${levelText(d, taxonomie!, n.letter)}</td>`,
            )
            .join('');
          const cellen = cijfers.map(
            (niveau) => gradeCell(String(s.id), d, data, niveau) + (isSummary ? '<td></td>' : ''),
          );
          return (
            `<tr class="ov-row"><td class="ov-name-td"><button type="button" class="ov-name__link" data-action="open-student-from-exam" data-id="${esc(s.id)}">${esc(nameOf(s))}</button></td>` +
            `<td class="xo-num xo-muted">${totaalText(d)}</td>${cellen.join('')}` +
            `${obsCells}${rtti}</tr>`
          );
        })
        .join('');
      const list = sec.students
        .map((s) => data.byStudent.get(String(s.id)))
        .filter((d): d is StudentData => !!d);
      const n = sec.students.length;
      return (
        `<tbody class="xo-section"><tr class="ov-section"><th class="ov-section__head" colspan="${nCols}" scope="colgroup">` +
        `<div data-krap="0">${esc(sec.name)} <span class="ov-section__extra">· ${n} ${n === 1 ? 'leerling' : 'leerlingen'}${failsExtra(data, list)}</span></div></th></tr>` +
        `${rows}${footHtml(data, list, isSummary)}</tbody>`
      );
    })
    .join('');
  if (!body) return '<p class="hint ov-empty">Geen groepen gevonden voor deze toets.</p>';
  return `<table class="ov-table xo-table"><thead>${head}</thead>${body}</table>`;
}

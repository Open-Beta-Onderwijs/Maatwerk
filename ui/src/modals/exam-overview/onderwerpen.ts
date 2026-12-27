// SPDX-License-Identifier: AGPL-3.0-or-later

// Exam overview, tab Onderwerpen (step M5.9, board 144 A, mock 148 A): bars per onderwerp under its subdomein
// for all students, and a table student by onderwerp with a row per group. Which onderwerpen count
// for a student is `domain/onderwerp-resultaten.ts`, the numbers are the grade rules' (M5 decision
// 144).

import { slantHeadHtml } from '../../components/slant-head';
import { formatCompact } from '../../domain/format';
import {
  onderwerpIndeling,
  TELLING_NAAM,
  type OnderwerpIndeling,
} from '../../domain/onderwerp-resultaten';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import {
  topicResults,
  type Telling,
  type TopicLinks,
  type TopicPoints,
  type TopicResults,
} from '../../domain/statistics';
import type { Exam, Question, Student } from '../../domain/types';
import { examVakken, vakNaam } from '../../domain/vakken';
import { emptyHtml, studentCount } from '../../overview/common';
import { laadOnderwerpen, type OnderwerpStand } from '../../store/onderwerpen';
import { esc } from '../../utils/html';
import type { ExamOverviewData } from './data';
import type { Section } from './resultaten';

/** The lists of the exam, with the names of what its questions have. */
export const laadExamOnderwerpen = (exam: Exam, year: string): Promise<OnderwerpStand> =>
  laadOnderwerpen(
    {
      sectie: exam.subject ?? '',
      vakken: examVakken(exam),
      schoolsoorten: exam.schoolsoort?.length ? exam.schoolsoort : SCHOOLSOORTEN,
      jaarlagen: [String(exam.jaarlaag ?? '')],
      schooljaar: year,
      zonderLeerlijn: true,
    },
    exam.questions.flatMap((q) => q.onderwerpen ?? []),
  );

const vragen = (n: number): string => `${n} ${n === 1 ? 'vraag' : 'vragen'}`;
const pctText = (p: TopicPoints | undefined): string =>
  !p ? '—' : p.pct === 'NVT' ? 'NVT' : `${p.pct}%`;
const puntenText = ({ points }: TopicPoints): string =>
  `${formatCompact(points.scored)} van ${formatCompact(points.max)} punten`;

/** The step of the colour scale of a bar or cell. */
const trede = (pct: number): string => (pct >= 80 ? 'hoog' : pct >= 55 ? 'midden' : 'laag');

const eigenClass = (eigen: boolean): string => (eigen ? ' xo-ow--eigen' : '');

function rijHtml(
  naam: string,
  n: number,
  p: TopicPoints | undefined,
  { plek = false, los = false, eigen = false } = {},
): string {
  const bar =
    p && typeof p.pct === 'number'
      ? `<span class="xo-ow__bar xo-ow__bar--${trede(p.pct)}" data-w="${p.pct}%"></span>`
      : '';
  const tip = p ? ` title="${esc(puntenText(p))}"` : '';
  return (
    `<div class="xo-ow${plek ? ' xo-ow--plek' : ''}${los ? ' xo-ow--los' : ''}${eigenClass(eigen)}"${tip}>` +
    `<span class="xo-ow__naam">${esc(naam)}</span><span class="xo-ow__n">${vragen(n)}</span>` +
    (plek ? '<span></span>' : `<span class="xo-ow__track" aria-hidden="true">${bar}</span>`) +
    `<span class="xo-ow__pct">${pctText(p)}</span></div>`
  );
}

/** "1 vraag (3 punten) heeft geen onderwerp en telt hier niet mee." */
function nietMee(list: readonly Question[], heeft: string, hebben: string): string {
  if (!list.length) return '';
  // Points of the exam, not a grade number: the UI may add them up (grade rules, decision 224).
  const punten = list.reduce((sum, q) => sum + Number(q.max_points ?? 0), 0);
  const punt = `${formatCompact(punten)} ${punten === 1 ? 'punt' : 'punten'}`;
  const rest =
    list.length === 1 ? `${heeft} en telt hier niet mee` : `${hebben} en tellen hier niet mee`;
  return `<p class="xo-ow__rest">${vragen(list.length)} (${punt}) ${rest}.</p>`;
}

/** A column of the table; its result is an item or, for what is unknown, a total. */
interface Kolom {
  key: string;
  code: string;
  naam: string;
  eigen: boolean;
  van: (r: TopicResults) => TopicPoints | undefined;
}

/** What each vak shows: only what a normal question counts for (`n`). */
function regelsVan(d: OnderwerpIndeling, n: Record<string, number>) {
  return d.vakken.flatMap(({ vak, blokken, onbekend }) => {
    const toon = blokken.flatMap((b) => {
      const regels = b.regels.filter((r) => n[r.key]);
      return regels.length ? [{ ...b, regels }] : [];
    });
    return toon.length || n[onbekend]
      ? [{ vak, blokken: toon, onbekend: n[onbekend] ? onbekend : null }]
      : [];
  });
}

const naamVan = (x: { code: string; naam: string }): string =>
  [x.code, x.naam].filter(Boolean).join(' ');
const ONBEKEND = 'Onbekend onderwerp';

/** The slanted heading of a column: the code stays whole, a long name ends in "…". */
const kopHtml = (k: Kolom): string =>
  `<th class="xo-ow-kop${eigenClass(k.eigen)}" scope="col" title="${esc(naamVan(k))}">` +
  `${slantHeadHtml(k.naam, { before: k.code && `<span>${esc(k.code)}</span>` })}</th>`;

export function onderwerpenHtml(
  data: ExamOverviewData,
  sections: readonly Section[],
  { onderwerpen, compleet }: OnderwerpStand,
  telling: Telling = 'verdeeld',
  nameOf: (s: Student) => string,
): string {
  const { exam } = data;
  if (!exam.questions.some((q) => q.onderwerpen?.length))
    return emptyHtml(
      'De vragen van deze toets hebben nog geen onderwerpen. Kies ze bij Toets bewerken, tabblad Vragen.',
    );
  // Without a list its onderwerpen would all be unknown.
  if (!compleet)
    return emptyHtml(
      'Een lijst met onderwerpen kon niet worden gelezen, dus hier staan nu geen resultaten. Sluit het venster en probeer het opnieuw.',
    );
  const indeling = onderwerpIndeling(exam.questions, onderwerpen);
  const met = data.students.filter(
    (s) => Object.keys(data.byStudent.get(String(s.id))?.questionScores ?? {}).length,
  );
  if (!met.length) return emptyHtml('Nog geen scores ingevoerd.');

  const links: TopicLinks[] = [];
  const nr = new Map(met.map((s, i) => [String(s.id), i]));
  const students = met.map((s) => {
    const mine = indeling.links({
      schoolsoorten: s.schoolsoort ?? [],
      vak: data.groupOf(s)?.vak ?? null,
    });
    if (!links.includes(mine)) links.push(mine);
    return {
      questionScores: data.byStudent.get(String(s.id))!.questionScores,
      links: links.indexOf(mine),
    };
  });
  const groepen = sections.filter((s) => s.students.length);
  const r = topicResults(
    exam,
    links,
    students,
    [
      met.map((_, i) => i),
      ...groepen.map((g) => g.students.flatMap((s) => nr.get(String(s.id)) ?? [])),
    ],
    telling,
  );
  const alle = r.groups[0]!;
  const n = r.questions;
  const vakken = regelsVan(indeling, n);
  const rest =
    nietMee(indeling.zonder, 'heeft geen onderwerp', 'hebben geen onderwerp') +
    nietMee(
      indeling.elders,
      'heeft alleen onderwerpen van een ander vak of een andere schoolsoort',
      'hebben alleen onderwerpen van een ander vak of een andere schoolsoort',
    );
  if (!vakken.length)
    return `${emptyHtml('Er zijn geen onderwerpen die meetellen voor deze leerlingen.')}${rest}`;

  const meer = indeling.vakken.length > 1;
  const balken = vakken
    .map(
      ({ vak, blokken, onbekend }) =>
        (meer ? `<h4 class="xo-ow__vak">${esc(vakNaam(vak))}</h4>` : '') +
        blokken
          .map(
            (b) =>
              rijHtml(naamVan(b), n[b.key] ?? 0, alle.totals[b.key], {
                plek: true,
                eigen: b.eigen,
              }) + b.regels.map((x) => rijHtml(x.naam, n[x.key]!, alle.items[x.key])).join(''),
          )
          .join('') +
        (onbekend ? rijHtml(ONBEKEND, n[onbekend]!, alle.totals[onbekend], { los: true }) : ''),
    )
    .join('');

  const kolommen = vakken.map(({ vak, blokken, onbekend }) => ({
    vak,
    list: [
      ...blokken.flatMap((b) => b.regels.map((x): Kolom => ({ ...x, van: (t) => t.items[x.key] }))),
      ...(onbekend
        ? [
            {
              key: onbekend,
              code: '',
              naam: ONBEKEND,
              eigen: false,
              van: (t: TopicResults) => t.totals[onbekend],
            },
          ]
        : []),
    ],
  }));
  const plat = kolommen.flatMap((k) => k.list);
  const cel = (p: TopicPoints | undefined): string =>
    !p
      ? '<td>—</td>'
      : typeof p.pct !== 'number'
        ? `<td>${pctText(p)}</td>`
        : `<td><span class="xo-ow-cel xo-ow-cel--${trede(p.pct)}" title="${esc(puntenText(p))}">${p.pct}%</span></td>`;
  const cellen = (t: TopicResults | undefined): string =>
    plat.map((k) => cel(t && k.van(t))).join('');
  const kop =
    (meer
      ? `<tr class="ov-head-group"><th class="ov-name-th"></th>${kolommen.map((k) => `<th colspan="${k.list.length}" scope="colgroup" title="${esc(vakNaam(k.vak))}">${esc(vakNaam(k.vak))}</th>`).join('')}</tr>`
      : '') + `<tr><th class="ov-name-th" scope="col">Naam</th>${plat.map(kopHtml).join('')}</tr>`;
  const body = groepen
    .map(
      (g, i) =>
        `<tbody><tr class="ov-section"><th class="ov-section__head" scope="rowgroup"><span class="xo-ow-groep">${esc(g.name)} <span class="ov-section__extra">· ${studentCount(g.students.length)}</span></span></th><td colspan="${plat.length}"></td></tr>` +
        g.students
          .map(
            (s) =>
              `<tr class="ov-row"><td class="ov-name-td"><button type="button" class="ov-name__link" data-action="open-student-from-exam" data-id="${esc(s.id)}">${esc(nameOf(s))}</button></td>${cellen(r.students[nr.get(String(s.id)) ?? -1])}</tr>`,
          )
          .join('') +
        `<tr class="ov-foot xo-ow-voet"><td class="ov-foot__label">GROEP</td>${cellen(r.groups[i + 1])}</tr></tbody>`,
    )
    .join('');
  return (
    `<div class="ov-stack"><section class="ov-card" aria-label="Score per onderwerp"><div class="ov-card__head"><h3 class="ov-card__h3">Score per onderwerp, alle leerlingen</h3><span class="ov-card__spacer"></span><span class="ov-meanline">${TELLING_NAAM[telling]} · ${studentCount(met.length)}</span></div>` +
    `${balken}${rest}</section>` +
    `<section class="ov-card" aria-label="Per leerling"><div class="ov-card__head"><h3 class="ov-card__h3">Per leerling</h3></div>` +
    `<div class="xo-ow-scroll" tabindex="0" role="group" aria-label="Resultaten per leerling"><table class="ov-table xo-ow-table"><thead>${kop}</thead>${body}</table></div></section></div>`
  );
}

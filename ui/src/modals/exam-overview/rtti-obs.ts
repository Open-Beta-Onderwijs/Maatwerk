// SPDX-License-Identifier: AGPL-3.0-or-later

// Exam overview, the analysis of the levels and Observaties (spec 4.6.5, 4.6.6; decisions 32, 36), for
// RTTI, OBIT or Bloom (M6 decision 53): cards for Alle leerlingen and each group (three per row), then the RTTI-verloop of the
// jaarlaag over this school year with this test highlighted (PO's left out). Observaties: bars
// for all students, a bar per group under each observatie, and a card per observatie with a
// vertical histogram of the six grade groups (`maatwerk-grades::grade_group`), one shared scale.

import type { HistoryEntry } from '../../domain/attempts';
import { GRADE_BAR, gradeBarColor } from '../../domain/grade-colors';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import { niveauStijlen } from '../../domain/niveau-stijl';
import { isPo } from '../../domain/po';
import { isTotalExam } from '../../domain/total-exam';
import {
  niveauPercents,
  niveausByGradeGroup,
  percentsOf,
  pooledNiveaus,
  type StatAttempt,
} from '../../domain/statistics';
import { metNiveaus, TAXONOMIEEN, taxonomieVan } from '../../domain/taxonomie';
import type { Exam, Group, Niveau, Observatie, ScoreRecord, Student } from '../../domain/types';
import { inGraphsOfClasses } from '../../domain/class-exams';
import { groupFitsExam } from '../../domain/vakken';
import { emptyHtml, NOTE_ICON, studentCount } from '../../overview/common';
import { obsBarsHtml, obsGroupBarsHtml } from '../../overview/obs-bars';
import { rttiCardHtml } from '../../overview/rtti-card';
import {
  rttiLegendHtml,
  rttiLineHtml,
  rttiLineModel,
  type RttiLinePoint,
} from '../../overview/rtti-line';
import { niveauWisselHtml } from '../../overview/wissel';
import { esc } from '../../utils/html';
import { GRADE_GROUP_LABELS, gradeGroupIdx as gradeGroupOf } from '../../utils/grades';
import { groupColor } from './charts';
import { hasPoints, markSets, type ExamOverviewData, type MarkSet } from './data';

/** The cards and an empty verloop card; index.ts draws the chart (`verloopHtml`) once the data is there. */
export function rttiHtml(
  data: ExamOverviewData,
  taxonomie: TaxonomieMetNiveaus,
  niveau: Niveau | null,
): string {
  const { naam } = TAXONOMIEEN[taxonomie];
  if (!hasPoints(data.attempts)) return emptyHtml(`Geen ${naam} data beschikbaar.`);
  const card = (title: string, list: StatAttempt[]) =>
    rttiCardHtml({ title, pcts: niveauPercents(pooledNiveaus(list), taxonomie), taxonomie });
  const cards = [
    card('Alle leerlingen', data.attempts),
    ...data.groups.filter((g) => hasPoints(g.attempts)).map((g) => card(g.group.name, g.attempts)),
  ].join('');
  return (
    `<div class="ov-stack">${rttiLegendHtml(taxonomie)}<div class="ov-grid ov-grid--3 ov-grid--flush">${cards}</div>` +
    `<div class="ov-card xo-verloop"><div class="ov-card__head"><h3 class="ov-card__h3">${naam}-verloop dit schooljaar, jaarlaag ${esc(String(data.exam.jaarlaag ?? ''))}</h3>` +
    `<span class="ov-card__spacer"></span><span class="ov-meanline">deze toets gemarkeerd</span></div>${rttiLegendHtml(taxonomie)}` +
    `<div class="xo-verloop__chart"><p class="hint">Laden…</p></div>` +
    `<div class="ov-note">${NOTE_ICON}` +
    `<span>Praktische opdrachten hebben geen ${naam}-verdeling en staan niet in het verloop.</span></div></div>` +
    `<div class="ov-stack ov-stack--los" data-per="groep">${rttiGradeGroupsHtml(data, taxonomie, niveau)}</div></div>`
  );
}

/** The marks that the cijfergroepen can go by, the lower first; none for a toets with one mark. */
const groepNiveaus = (data: ExamOverviewData): Niveau[] =>
  markSets(data).flatMap((m) => m.niveau ?? []);

/** The one that is shown: what was chosen, else the lowest, so havo as everywhere (M6 decision 99). */
const gekozenSet = (data: ExamOverviewData, niveau: Niveau | null): MarkSet | undefined => {
  const sets = markSets(data);
  return sets.find((m) => m.niveau === niveau) ?? sets[0];
};

const INGEDEELD = { label: 'Cijfer voor de indeling', tekst: 'Ingedeeld op het cijfer' };

/** The heading above the cards per cijfergroep; a student is in one cijfergroep per mark. */
function cijfergroepHead(
  titel: string,
  soort: string,
  data: ExamOverviewData,
  set: MarkSet | undefined,
  uitleg: string,
): string {
  const wissel = niveauWisselHtml(soort, groepNiveaus(data), set?.niveau ?? null, INGEDEELD);
  // With the switch the explanation is on a line of its own.
  return (
    `<div class="ov-card__head xo-gg__head"><h3 class="ov-card__h3">${titel}</h3>${wissel}` +
    `<span class="ov-card__spacer"></span><div class="ov-legend ov-legend--inline">${gradeGroupLegend(set?.grades ?? [])}</div>` +
    `<span class="ov-meanline">${wissel ? '' : '· '}${uitleg}; tussen haakjes de groepsgrootte</span></div>`
  );
}

/** "(n)" per grade group in a legend: the group sizes of the graded students. */
function gradeGroupLegend(grades: readonly number[]): string {
  const sizes = Array(6).fill(0) as number[];
  for (const g of grades) sizes[gradeGroupOf(g)]!++;
  return GRADE_GROUP_LABELS.map(
    (l, i) =>
      `<span><span class="ov-legend__key" data-bg="${GRADE_GROUP_COLORS[i]}"></span>${esc(l)} <span class="ov-meanline">(${sizes[i]})</span></span>`,
  ).join('');
}

/** A card per grade-group histogram: a bar per grade group, `value` its height in 0-100. */
function gradeGroupCard(
  headHtml: string,
  label: string,
  bars: { text: string; v: number | null; title: string }[],
): string {
  const cols = bars
    .map(
      (b, i) =>
        `<div class="ov-hist__col" title="${esc(b.title)}"><span class="ov-hist__n${b.v ? '' : ' ov-hist__n--zero'}">${esc(b.text)}</span>` +
        `<div class="ov-hist__bar${b.v ? '' : ' ov-hist__bar--empty'}" data-h="${b.v ? Math.round(b.v * 0.92) + 4 : 2}px"${b.v ? ` data-bg="${GRADE_GROUP_COLORS[i]}"` : ''}></div></div>`,
    )
    .join('');
  const labels = GRADE_GROUP_LABELS.map((l) => `<span>${esc(l)}</span>`).join('');
  return (
    `<div class="ov-card ov-card--small"><div class="ov-card__head">${headHtml}</div>` +
    `<div class="ov-hist__bars xo-gg" role="img" aria-label="${esc(label)}" data-h="120px">${cols}</div>` +
    `<div class="ov-hist__labels xo-gg__labels">${labels}</div></div>`
  );
}

/**
 * "RTTI per cijfergroep" (user 2026-11-15, back from the old overview): a card per level with the
 * pooled percentage of each grade group, laid out as "Observaties per cijfergroep". The points are
 * the core's (pooled over the normal questions). `niveau`: by which of two marks.
 */
export function rttiGradeGroupsHtml(
  data: ExamOverviewData,
  taxonomie: TaxonomieMetNiveaus,
  niveau: Niveau | null,
): string {
  const set = gekozenSet(data, niveau);
  const graded = set?.attempts.filter((a) => a.grade !== null) ?? [];
  if (!graded.length) return '';
  const groepen = niveausByGradeGroup(graded).find((g) => g.taxonomie === taxonomie)?.groepen;
  const pcts = GRADE_GROUP_LABELS.map((_, i) => percentsOf(groepen?.[i] ?? [], taxonomie));
  const niveaus = niveauStijlen(taxonomie);
  const cards = niveaus
    .map(({ letter, naam, kleur }, ci) =>
      gradeGroupCard(
        `<span class="ov-rtti-key ov-rtti--${kleur}" aria-hidden="true"></span><span class="ov-card__title">${letter} <span class="ov-rtti-legend__name">${naam}</span></span>`,
        `${letter} ${naam} per cijfergroep`,
        pcts.map((row, gi) => {
          const v = row[ci] ?? null;
          return {
            v,
            text: v === null ? '—' : `${v}%`,
            title: `${GRADE_GROUP_LABELS[gi]}: ${v === null ? 'geen punten' : `${v}%`}`,
          };
        }),
      ),
    )
    .join('');
  return (
    cijfergroepHead(
      `${TAXONOMIEEN[taxonomie].naam} per cijfergroep`,
      'groep',
      data,
      set,
      'percentage van de punten',
    ) + `<div class="ov-grid ov-grid--${niveaus.length > 4 ? 3 : 4} ov-grid--flush">${cards}</div>`
  );
}

interface VerloopPoint extends RttiLinePoint {
  taxonomie: TaxonomieMetNiveaus;
}

/**
 * The verloop's points: per original test of the jaarlaag (no PO's), by volgnummer, the levels of
 * the attempts of that test by the students of its groups (`takersOf`), pooled, in the
 * taxonomie of that test. Tests without such points are left out.
 *
 * `classes`: the groepen of the open test. Only the tests they take are shown, and those a student of
 * theirs made elsewhere that fit one of them (M5 decisions 142, 146 and 150); without any there is
 * nothing to go by, so all. `current`: the open test itself (the original), always shown.
 */
export async function verloopPoints(
  exams: Exam[],
  jaarlaag: string,
  students: Student[],
  scoresOf: (s: Student) => Promise<ScoreRecord | null>,
  takersOf: (exam: Exam) => ReadonlySet<string> | null = () => null,
  classes: readonly Group[] = [],
  current?: string,
): Promise<VerloopPoint[]> {
  const recs: (ScoreRecord | null)[] = [];
  for (const s of students) recs.push(await scoresOf(s));
  const ofJaarlaag = exams.filter(
    (e) =>
      String(e.jaarlaag) === jaarlaag &&
      (!classes.length || e.id === current || classes.some((g) => groupFitsExam(g, e))),
  );
  const members = new Set(classes.flatMap((g) => g.student_ids.map(String)));
  const own = recs.filter((_, i) => members.has(String(students[i]!.id)));
  const shown = (e: Exam) =>
    !classes.length ||
    e.id === current ||
    inGraphsOfClasses([e, ...ofJaarlaag.filter((r) => r.parent_id === e.id)], classes, own);
  const tests = ofJaarlaag
    .filter((e) => !e.parent_id && !isPo(e) && !isTotalExam(e) && shown(e))
    .sort((a, b) => (a.volgnummer ?? 0) - (b.volgnummer ?? 0));
  return tests
    .flatMap((exam): VerloopPoint[] => {
      const taxonomie = taxonomieVan(exam);
      if (!metNiveaus(taxonomie)) return [];
      const takers = takersOf(exam);
      const entries: HistoryEntry[] = recs
        .filter((_, i) => !takers || takers.has(String(students[i]!.id)))
        .map((rec) => rec?.scores?.[exam.id])
        .filter((qs): qs is NonNullable<typeof qs> => !!qs)
        .map((questionScores) => ({ exam, questionScores }));
      return [{ exam, taxonomie, pcts: niveauPercents(pooledNiveaus(entries), taxonomie) }];
    })
    .filter((p) => p.pcts.some((v) => v !== null));
}

/** The chart has the toetsen of one taxonomie (M6 decision 53); under it how many others there are. */
export function verloopHtml(
  points: VerloopPoint[],
  width: number,
  currentId: string,
  taxonomie: TaxonomieMetNiveaus,
): string {
  const own = points.filter((p) => p.taxonomie === taxonomie);
  const n = points.length - own.length;
  const anders = n
    ? `<div class="ov-note">${NOTE_ICON}<span>${n === 1 ? '1 toets met een andere taxonomie staat' : `${n} toetsen met een andere taxonomie staan`} niet in dit verloop.</span></div>`
    : '';
  if (!own.length) return `<p class="hint">Geen data voor vergelijking.</p>${anders}`;
  const model = rttiLineModel(own, Math.max(400, Math.round(width)), 240, currentId, taxonomie);
  const label = `${TAXONOMIEEN[taxonomie].naam}-verloop over het schooljaar`;
  return rttiLineHtml(model, label) + anders;
}

/** Colours of the six grade groups (spec 4.6.6): below 4 a darker red, else the bar colour of a
 * grade halfway the group. */
const GRADE_GROUP_COLORS: readonly string[] = [
  GRADE_BAR.deepFail,
  ...[4.5, 5.5, 6.5, 7.5, 9].map(gradeBarColor),
];

export function observatiesHtml(data: ExamOverviewData, niveau: Niveau | null = null): string {
  const { observaties, obs } = data;
  if (!observaties.length) return emptyHtml('Geen observaties gekoppeld aan deze toets.');
  if (!observaties.some((o) => obs[o.id]!.count > 0))
    return emptyHtml('Nog geen observaties ingevoerd voor deze toets.');
  const nScored = data.attempts.length;
  const all = obsBarsHtml(
    observaties.map((o) => ({
      obs: o,
      n: obs[o.id]!.count,
      of: nScored,
    })),
  );
  const groups = data.groups;
  const perGroup = groups.length
    ? `<div class="ov-card"><div class="ov-card__head"><h3 class="ov-card__h3">Observaties per groep</h3><span class="ov-card__spacer"></span><span class="ov-meanline">percentage van de groep</span></div>` +
      obsGroupBarsHtml(
        groups.map((g, i) => ({ name: g.group.name, color: groupColor(i, groups.length) })),
        observaties.map((o) => ({
          obs: o,
          values: groups.map((g) => {
            const n = obs[o.id]!.byGroup[g.group.id] ?? 0;
            return { n, of: g.attempts.length };
          }),
        })),
      ) +
      `</div>`
    : '';
  return (
    `<div class="ov-stack">` +
    `<div class="ov-card"><div class="ov-card__head"><h3 class="ov-card__h3">Observaties, alle leerlingen</h3><span class="ov-card__spacer"></span><span class="ov-meanline">percentage van de ${studentCount(nScored)} met een score</span></div>${all}</div>` +
    perGroup +
    `<div class="ov-stack ov-stack--los" data-per="obs">${obsGradeGroupsHtml(data, niveau)}</div></div>`
  );
}

/** "Observaties per cijfergroep"; `niveau`: by which of two marks. */
export function obsGradeGroupsHtml(data: ExamOverviewData, niveau: Niveau | null): string {
  const { observaties, obs } = data;
  const set = gekozenSet(data, niveau);
  const perGroep = (o: Observatie): number[] =>
    set?.niveau
      ? (obs[o.id]!.perMark?.[set.niveau] ?? Array<number>(6).fill(0))
      : obs[o.id]!.byGradeGroup;
  // One scale for every card.
  const max = Math.max(1, ...observaties.flatMap(perGroep));
  const cards = observaties
    .map((o) => {
      const counts = perGroep(o);
      const bars = counts
        .map(
          (n, i) =>
            `<div class="ov-hist__col" title="${esc(`${GRADE_GROUP_LABELS[i]}: ${n} ${n === 1 ? 'leerling' : 'leerlingen'}`)}"><span class="ov-hist__n${n ? '' : ' ov-hist__n--zero'}">${n}</span>` +
            `<div class="ov-hist__bar${n ? '' : ' ov-hist__bar--empty'}" data-h="${n ? Math.round((n / max) * 92) + 4 : 2}px"${n ? ` data-bg="${GRADE_GROUP_COLORS[i]}"` : ''}></div></div>`,
        )
        .join('');
      const labels = GRADE_GROUP_LABELS.map((l) => `<span>${esc(l)}</span>`).join('');
      return (
        `<div class="ov-card ov-card--small"><div class="ov-card__head"><span class="ov-obs__icon" aria-hidden="true">${esc(o.icon ?? '')}</span><span class="ov-card__title">${esc(o.naam ?? '')}</span></div>` +
        `<div class="ov-hist__bars xo-gg" role="img" aria-label="${esc(`${o.naam ?? ''} per cijfergroep`)}" data-h="120px">${bars}</div>` +
        `<div class="ov-hist__labels xo-gg__labels">${labels}</div></div>`
      );
    })
    .join('');
  return (
    cijfergroepHead('Observaties per cijfergroep', 'obs', data, set, 'aantal leerlingen') +
    `<div class="ov-grid ov-grid--3 ov-grid--flush">${cards}</div>`
  );
}

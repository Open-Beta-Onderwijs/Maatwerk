// SPDX-License-Identifier: AGPL-3.0-or-later

// Profile, tab Onderwerpen (step M5.10, board 145 A): bars per onderwerp under its subdomein, over
// the best attempts of the chosen school year, of the onderbouw or bovenbouw, or of all SE-toetsen,
// without diagnostic toetsen (M5 decisions 54, 56, 158, 166). Which onderwerpen count and on which line is
// `domain/onderwerp-profiel.ts`; the numbers are the grade rules'.

import { originals, type HistoryEntry } from '../../domain/attempts';
import { classVak } from '../../domain/category-sections';
import { attemptCode } from '../../domain/exam-info';
import { inOrder } from '../../domain/exam-order';
import { formatCompact } from '../../domain/format';
import {
  profielOnderwerpen,
  type EigenLijst,
  type ProfielToets,
  type ProfielUitslag,
  type ProfielVak,
} from '../../domain/onderwerp-profiel';
import { verenigd, type Onderwerpen } from '../../domain/onderwerp-keuze';
import { studentJaarlaag } from '../../domain/ids';
import { TELLING_NAAM } from '../../domain/onderwerp-resultaten';
import { isPo } from '../../domain/po';
import { studentGroup, type Telling } from '../../domain/statistics';
import { isSe } from '../../domain/test-type';
import { isTotalExam } from '../../domain/total-exam';
import type { Exam, Group, Student } from '../../domain/types';
import { examVakken, takingGroups, vakNaam } from '../../domain/vakken';
import { emptyHtml } from '../../overview/common';
import { balkHtml, pctText, vragenText } from '../../overview/onderwerp-balk';
import { Store } from '../../store';
import { laadOnderwerpen, laadVoorToetsen } from '../../store/onderwerpen';
import { esc } from '../../utils/html';
import { inBouw, type Bouw } from './cijferverloop';
import type { ProfileData } from './data';

/** The buttons above the results: the school year of the profile, or a part of all years. */
export type OnderwerpKeuze = 'jaar' | Bouw | 'se';

/** An attempt that counts here, with its lists. */
interface OnderwerpToets {
  exam: HistoryEntry['exam'];
  /** An SE-toets, by its original. */
  se: boolean;
  /** Null: its questions have no onderwerpen. */
  toets: ProfielToets | null;
  /** False: one of its lists could not be read. */
  compleet: boolean;
}

export interface ProfielStand {
  /** The school year of the profile. */
  year: string;
  toetsen: OnderwerpToets[];
  /** The vakken of the student's classes in the year of the profile. */
  huidig: string[];
  /** Absent: the student has no schoolsoort, or no toets has onderwerpen. */
  eigen?: EigenLijst;
}

const heeftOnderwerpen = (e: Exam): boolean => e.questions.some((q) => q.onderwerpen?.length);

/** The best attempts of toetsen with questions, in order; a diagnostic original has diagnostic resits. */
function teltMee(d: ProfileData) {
  const exams = d.years.flatMap((yr) =>
    (Store.getExamsSync(yr) as Exam[]).map((e) => ({ ...e, academic_year: yr })),
  );
  const origineel = originals(exams);
  const telt = d.history.filter(
    ({ exam: e }) => !isPo(e) && !isTotalExam(e) && !e.diagnostic && !origineel(e).diagnostic,
  );
  return inOrder(telt, exams).map((h) => ({ ...h, se: isSe(origineel(h.exam)) }));
}

/**
 * The lists of the student's schoolsoorten in the year of the profile, for the names (M5 decision 164).
 * The toetsen can all be of another schoolsoort. One that does not open costs only names.
 */
async function laadEigen(
  { student }: ProfileData,
  year: string,
  met: readonly HistoryEntry[],
): Promise<Onderwerpen | null> {
  const schoolsoorten = student.schoolsoort ?? [];
  const vakken = [...new Set(met.flatMap((h) => examVakken(h.exam)))];
  if (!schoolsoorten.length || !vakken.length) return null;
  const { onderwerpen } = await laadOnderwerpen(
    {
      sectie: met[0]!.exam.subject ?? '',
      vakken,
      schoolsoorten,
      jaarlagen: [studentJaarlaag(student)],
      schooljaar: year,
      zonderLeerlijn: true,
    },
    [],
  );
  return onderwerpen;
}

/** Reads the lists of every year, so that the switch does not read again. */
export async function laadProfielOnderwerpen(d: ProfileData, year: string): Promise<ProfielStand> {
  const id = String(d.student.id);
  const telt = teltMee(d);
  const met = telt.filter((h) => heeftOnderwerpen(h.exam));
  const [standen, eigen] = await Promise.all([
    laadVoorToetsen(met.map(({ exam }) => ({ exam, year: exam.academic_year ?? '' }))),
    laadEigen(d, year, met),
  ]);
  const stand = new Map(met.map((h, i) => [h, standen[i]!]));
  const toetsen = telt.map((h): OnderwerpToets => {
    const s = stand.get(h);
    const { exam, se } = h;
    if (!s) return { exam, se, toets: null, compleet: true };
    // As the student was in the year of the toets (M5 decision 75).
    const yr = h.exam.academic_year ?? '';
    const toen = (Store.getStudentsSync(yr) as Student[]).find((x) => String(x.id) === id);
    const groups = takingGroups(h.exam, Store.getGroupsSync(yr) as Group[]);
    const groep = studentGroup(id, h.exam, groups);
    return {
      exam,
      se,
      compleet: s.compleet,
      toets: {
        exam: h.exam,
        questionScores: h.questionScores,
        onderwerpen: s.onderwerpen,
        leerling: {
          schoolsoorten: toen?.schoolsoort ?? [],
          vak: groups.find((g) => g.id === groep)?.vak ?? null,
        },
      },
    };
  });
  const klassen = (Store.getGroupsSync(year) as Group[]).filter((g) =>
    g.student_ids.some((s) => String(s) === id),
  );
  const huidig = new Set(klassen.map(classVak).filter((v) => v !== null && v !== 'unknown'));
  return {
    year,
    toetsen,
    huidig: [...huidig] as string[],
    ...(eigen && {
      eigen: {
        schoolsoorten: d.student.schoolsoort ?? [],
        onderwerpen: verenigd([
          eigen,
          ...new Set([...standen].reverse().map((s) => s.onderwerpen)),
        ]),
      },
    }),
  };
}

function rijHtml(naam: string, { uitslag, vragen }: ProfielUitslag): string {
  const [punten, max] = [uitslag.points.scored, uitslag.points.max].map(formatCompact);
  return (
    `<li class="xo-ow xo-ow--punten">` +
    `<span class="xo-ow__naam">${esc(naam)}</span>${balkHtml(uitslag)}` +
    `<b class="xo-ow__pct">${pctText(uitslag)}</b><span class="xo-ow__p">${punten} / ${max} p</span>` +
    `<span class="xo-ow__n">${vragenText(vragen)}</span></li>`
  );
}

function vakHtml({ vak, plekken, onbekend }: ProfielVak, metNaam: boolean): string {
  const kop = (naam: string, eigen = false) =>
    `<h4 class="xo-ow__plek${eigen ? ' xo-ow__plek--eigen' : ''}">${esc(
      [metNaam ? vakNaam(vak) : '', naam].filter(Boolean).join(' · '),
    )}</h4>`;
  const lijst = (rijen: string) => `<ul class="xo-ow-lijst">${rijen}</ul>`;
  return (
    plekken
      .map(
        (p) =>
          kop([p.code, p.naam].filter(Boolean).join(' '), p.eigen) +
          lijst(p.regels.map((r) => rijHtml(r.naam, r)).join('')),
      )
      .join('') +
    // Without a heading it would seem to stand under the last subdomein.
    (onbekend ? kop('Niet in de lijst') + lijst(rijHtml('Onbekend onderwerp', onbekend)) : '')
  );
}

/** "1 toets heeft geen onderwerpen en telt hier niet mee: HV301-H Toets H1." */
function zonderHtml(exams: readonly Exam[]): string {
  if (!exams.length) return '';
  const telt =
    exams.length === 1
      ? '1 toets heeft geen onderwerpen en telt hier niet mee'
      : `${exams.length} toetsen hebben geen onderwerpen en tellen hier niet mee`;
  const namen = exams.map((e) => `${attemptCode(e)} ${e.title ?? ''}`.trim()).join(', ');
  return `<p class="xo-ow__rest">${esc(exams.length > 3 ? telt : `${telt}: ${namen}`)}.</p>`;
}

export function profielOnderwerpenHtml(
  { year, toetsen, huidig, eigen }: ProfielStand,
  keuze: OnderwerpKeuze,
  telling: Telling,
): string {
  const se = keuze === 'se';
  const hier = toetsen.filter((t) =>
    keuze === 'jaar' ? t.exam.academic_year === year : se ? t.se : inBouw(t, keuze),
  );
  const soort = se ? 'SE-toets' : 'toets';
  const plek = keuze === 'jaar' ? year : `de ${se ? 'SE-toetsen' : keuze}`;
  const waar = se ? '' : ` in ${plek}`;
  if (!hier.length) return emptyHtml(`Geen ${soort}en met scores per vraag${waar}.`);
  const met = hier.flatMap((t) => t.toets ?? []);
  if (!met.length)
    return emptyHtml(
      `De ${soort}en van deze leerling${waar} hebben nog geen onderwerpen. Kies ze bij Toets bewerken, tabblad Vragen.`,
    );
  // Without a list its onderwerpen would all be unknown.
  if (hier.some((t) => !t.compleet))
    return emptyHtml(
      'Een lijst met onderwerpen kon niet worden gelezen, dus hier staan nu geen resultaten. Sluit het venster en probeer het opnieuw.',
    );
  const r = profielOnderwerpen(met, huidig, telling, eigen);
  const zonder = zonderHtml(hier.flatMap((t) => (t.toets ? [] : [t.exam])));
  if (!r.vakken.length)
    return `${emptyHtml(`Nog geen resultaten per onderwerp voor deze leerling in ${plek}.`)}${zonder}`;
  const n = r.toetsen.length;
  const jaren = new Set(
    hier.filter((t) => r.toetsen.includes(t.exam)).map((t) => t.exam.academic_year),
  ).size;
  const uit = keuze === 'jaar' ? '' : ` uit ${jaren} ${jaren === 1 ? 'schooljaar' : 'schooljaren'}`;
  // The name of a vak stands there unless it is the one that the student has now.
  const nu = r.vakken.filter((v) => huidig.includes(v.vak)).length;
  const metNaam = (v: ProfielVak) =>
    huidig.length ? !(nu === 1 && huidig.includes(v.vak)) : r.vakken.length > 1;
  return (
    `<p class="xo-ow__uitleg">${TELLING_NAAM[telling]} · ${n} ${soort}${n === 1 ? '' : 'en'}${uit} · beste poging, zonder diagnostische toetsen</p>` +
    r.vakken.map((v) => vakHtml(v, metNaam(v))).join('') +
    zonder
  );
}

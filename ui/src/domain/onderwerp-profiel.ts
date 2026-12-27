// SPDX-License-Identifier: AGPL-3.0-or-later

// The results per onderwerp of one student over several toetsen, for the leerlingprofiel (step
// M5.10; M5 decisions 54, 75, 158, 159, 164). Each toets says with its own lists what counts, as in the
// Toetsoverzicht; the lines are those of all lists together. The points are `pooledTopics` of the
// grade rules.

import { verenigd, type Onderwerpen } from './onderwerp-keuze';
import { onderwerpIndeling, type Leerling, type OnderwerpIndeling } from './onderwerp-resultaten';
import { pooledTopics, type Telling, type TopicPoints } from './statistics';
import type { Exam, Question, QuestionScores } from './types';

/** An attempt that counts. */
export interface ProfielToets {
  exam: Exam;
  questionScores: QuestionScores;
  onderwerpen: Onderwerpen;
  /** In the school year of the toets. */
  leerling: Leerling;
}

export interface ProfielUitslag {
  uitslag: TopicPoints;
  /** The normal questions of the toetsen that have a result for it (question 4). */
  vragen: number;
}

interface ProfielRegel extends ProfielUitslag {
  naam: string;
}

/** A subdomein is only a heading here. */
interface ProfielPlek {
  code: string;
  naam: string;
  eigen: boolean;
  regels: ProfielRegel[];
}

export interface ProfielVak {
  vak: string;
  plekken: ProfielPlek[];
  onbekend: ProfielUitslag | null;
}

export interface ProfielOnderwerpen {
  /** Those with a result here. */
  toetsen: Exam[];
  vakken: ProfielVak[];
}

/** What the student calls the onderwerpen now (M5 decision 164). */
export interface EigenLijst {
  schoolsoorten: readonly string[];
  /** The own lists (havo before vwo), then those of all toetsen, so that a copy is recognised. */
  onderwerpen: Onderwerpen;
}

/** Per line the name in the own list. Apart from the lines, so that no number depends on it. */
function eigenNamen(
  questions: readonly Question[],
  lijnen: OnderwerpIndeling,
  { schoolsoorten, onderwerpen }: EigenLijst,
): Map<string, string> {
  const alle = onderwerpIndeling(questions, onderwerpen);
  const namen = new Map(alle.regels({ schoolsoorten, vak: null }).map((r) => [r.key, r.naam]));
  const uit = new Map<string, string>();
  for (const { vak } of lijnen.vakken)
    for (const id of questions.flatMap((q) => q.onderwerpen ?? [])) {
      const key = lijnen.lijn(vak, id)?.item;
      const naam = namen.get(alle.lijn(vak, id)?.item ?? '');
      if (key !== undefined && naam !== undefined && !uit.has(key)) uit.set(key, naam);
    }
  return uit;
}

/** By code, C2 before C10; the own domeinen after the programme's, and last what has no code (M5 decision 172). */
const opCode = (a: ProfielPlek, b: ProfielPlek): number =>
  Number(a.eigen) - Number(b.eigen) ||
  Number(!a.code) - Number(!b.code) ||
  a.code.localeCompare(b.code, 'nl', { numeric: true });

/**
 * @param toetsen in the order of time: an onderwerp stands at its place in the lists of the newest.
 * @param huidig the vakken of the student now, which come first.
 * @param eigen without it a line has the name in the list of the newest toets.
 */
export function profielOnderwerpen(
  toetsen: readonly ProfielToets[],
  huidig: readonly string[],
  telling: Telling,
  eigen?: EigenLijst,
): ProfielOnderwerpen {
  const nieuwste = [...toetsen].reverse();
  const questions = nieuwste.flatMap((t) => t.exam.questions);
  const lijnen = onderwerpIndeling(
    questions,
    verenigd([...new Set(nieuwste.map((t) => t.onderwerpen))]),
  );
  const { pooled, attempts } = pooledTopics(
    toetsen.map(({ exam, questionScores, onderwerpen, leerling }) => ({
      exam,
      questionScores,
      links: onderwerpIndeling(exam.questions, onderwerpen).links(leerling, lijnen),
    })),
    telling,
  );
  const namen = eigen && eigenNamen(questions, lijnen, eigen);
  const uitslag = (soort: 'items' | 'totals', key: string): ProfielUitslag | null => {
    const punten = pooled[soort][key];
    if (!punten) return null;
    const met = attempts.filter((a) => a.results[soort][key]);
    return {
      uitslag: punten,
      vragen: met.reduce((n, a) => n + (a.questions[key] ?? 0), 0),
    };
  };
  const vakken = lijnen.vakken.flatMap(({ vak, blokken, onbekend }): ProfielVak[] => {
    const plekken = blokken.flatMap(({ code, naam, eigen, regels }): ProfielPlek[] => {
      const met = regels.flatMap((r) => {
        const u = uitslag('items', r.key);
        const naam = (!r.heel && namen?.get(r.key)) || r.naam;
        return u ? [{ naam, ...u }] : [];
      });
      return met.length ? [{ code, naam, eigen, regels: met }] : [];
    });
    plekken.sort(opCode);
    const los = uitslag('totals', onbekend);
    return plekken.length || los ? [{ vak, plekken, onbekend: los }] : [];
  });
  const nu = (v: ProfielVak) => huidig.includes(v.vak);
  return {
    toetsen: toetsen.flatMap((t, i) =>
      Object.keys(attempts[i]!.results.items).length ? [t.exam] : [],
    ),
    vakken: [...vakken.filter(nu), ...vakken.filter((v) => !nu(v))],
  };
}

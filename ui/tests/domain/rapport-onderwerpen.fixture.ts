// SPDX-License-Identifier: AGPL-3.0-or-later

// A toets for havo and vwo with onderwerpen, for the block Onderwerpen of the rapport (step M5.10):
// the data of the Typst golden `rapport-onderwerpen`.

import { keuzeVakken, Onderwerpen, type KeuzeBron } from '../../src/domain/onderwerp-keuze';
import { legeTeksten } from '../../src/domain/niveau-teksten';
import { buildRapportData, type RapportInput } from '../../src/domain/rapport';
import type { Telling } from '../../src/domain/statistics';
import type { Exam, ScoreRecord, Student } from '../../src/domain/types';

const deel = (id: string, code: string, naam: string) => ({
  ...{ id, code, naam, keuze: false, examen: null, eindtermen: [] },
  subdomeinen: [] as never[],
});

/** Domein C with C1 and C2; the ids start with `x`. */
export function bron(
  x: string,
  schoolsoort: string,
  onderwerpen: KeuzeBron['lijst']['onderwerpen'],
  vak = '1025',
): KeuzeBron {
  const domein = {
    ...deel(`${x}c`, 'C', 'Differentiëren'),
    subdomeinen: [deel(`${x}c1`, 'C1', 'Afgeleide'), deel(`${x}c2`, 'C2', 'Technieken')],
  };
  const programma = { id: `${x}p`, naam: 'Wiskunde', tm: null, jaarlagen: ['4'], suggesties: [] };
  return {
    ...{ vak, soorten: [schoolsoort], jaarlagen: ['4'], programma: `${x}p`, nummers: {} },
    catalogus: { programmas: [{ ...programma, domeinen: [domein] }] },
    lijst: { id: `${vak}_${x}`, vak, schoolsoorten: [schoolsoort], domeinen: [], onderwerpen },
    plan: { hoofdstukken: [] },
  };
}
const ow = (id: string, onder: string, naam: string, more: object = {}) => ({
  ...{ id, onder, naam },
  ...more,
});

export const HAVO = bron('h', 'Havo', [
  ow('h-ra', 'hc1', 'Raaklijnen'),
  ow('h-op', 'hc1', 'Optimaliseren'),
  ow('h-ke', 'hc2', 'Kettingregel'),
]);
export const VWO = bron('v', 'Vwo', [
  ow('v-op', 'vc1', 'Optimaliseren en buigpunten', { herkomst: 'h-op' }),
  ow('v-ke', 'vc2', 'Kettingregel'),
  ow('v-ci', 'vc2', 'Goniometrische functies'),
]);

const vraag = (
  number: number,
  max_points: number,
  rtti: string,
  onderwerpen?: string[],
  kind?: string,
) => ({
  ...{ id: `q${number}`, section: 'I', number, max_points, rtti },
  ...(onderwerpen && { onderwerpen }),
  ...(kind && { kind }),
});

export const EXAM = {
  ...{ id: 'ow', title: 'Differentiëren', subject: 'wi', jaarlaag: '4', n_term: 1 },
  ...{ vakken: ['1025'], schoolsoort: ['Havo', 'Vwo'], structureMode: 'roman' },
  questions: [
    vraag(1, 4, 'R', ['h-ke', 'v-ke', 'h-ra']),
    vraag(2, 3, 'T1', ['h-op', 'v-op']),
    vraag(3, 5, 'T2', ['h-ke', 'v-ke', 'hc2', 'v-ci']),
    // No list has the second one.
    vraag(4, 2, 'I', ['h-ke', 'v-ke', 'weg']),
    vraag(5, 3, 'I', ['h-ke'], 'bonus'),
    vraag(6, 2, 'R'),
  ],
} as unknown as Exam;

const leerling = (id: string, voornaam: string, achternaam: string, schoolsoort: string) =>
  ({ id, voornaam, achternaam, stamklas: '4a', schoolsoort: [schoolsoort] }) as Student;
const STUDENTS = [
  leerling('900301', 'Anna', 'Bakker', 'Havo'),
  leerling('900302', 'Bram', 'Smit', 'Vwo'),
  leerling('900303', 'Cleo', 'Visser', 'Vwo'),
  leerling('900304', 'Daan', 'de Wit', 'Havo'),
];
export const SCORES: Record<string, ScoreRecord> = {
  '900301': { scores: { ow: { q1: 3, q2: 'N', q3: 2, q5: 1, q6: 2 } } },
  '900302': { scores: { ow: { q1: 4, q2: 3, q3: 4, q4: 2, q6: 1 } } },
  '900303': { scores: { ow: { q1: 1, q2: 2, q4: 1, q6: 0 } } },
  // An overwritten grade without scores.
  '900304': { overrides: { ow: { cijfer: 6.5, berekend: null } } },
};

export function rapport(
  telling: Telling = 'verdeeld',
  more: Partial<RapportInput> = {},
  bronnen: KeuzeBron[] = [HAVO, VWO],
) {
  const adviesData = legeTeksten('rtti');
  for (const cat of ['R', 'T1', 'T2', 'I']) adviesData.uitleg[cat] = `Uitleg ${cat}`;
  const groep = { id: 'g', name: '4 wis B', jaarlaag: '4', subject: 'wi', vak: '1025' };
  return buildRapportData({
    exam: EXAM,
    students: STUDENTS,
    groups: [{ ...groep, student_ids: STUDENTS.map((s) => s.id) }],
    recordOf: (s) => SCORES[String(s.id)],
    observaties: [],
    adviesData,
    onderwerpen: { onderwerpen: new Onderwerpen(keuzeVakken(bronnen)), telling },
    ...more,
  });
}

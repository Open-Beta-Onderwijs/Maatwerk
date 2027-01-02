// SPDX-License-Identifier: AGPL-3.0-or-later

// Toetsen with the choices of 1.6 (M6.5 b, board 167): a taxonomie, a cijferbepaling and two marks.
// The data of the Typst goldens `rapport-obit`, `-bloom`, `-geen` and `-two-marks`.

import { zonderBestand, type AdviesData } from '../../src/domain/niveau-teksten';
import { buildRapportData } from '../../src/domain/rapport';
import { metNiveaus, metNiveau, niveausVan, taxonomieVan } from '../../src/domain/taxonomie';
import type { Exam, Group, ScoreRecord, Student } from '../../src/domain/types';

const NAMEN =
  'Abel Bergsma,Bente Cools,Casper Dijkgraaf,Dora Eshuis,Ezra Feenstra,Fleur Appelboom,Guus Bos,Hedda Cramer,Ivo Dekker,Jet Evers,Kas Faber,Lot Geerts';
const ID = 'niv';

/** Ten in 2hv and two in 2v, from a good to a poor result; nr. 9 missed a question. */
const STUDENTS: Student[] = NAMEN.split(',').map((naam, i) => ({
  id: String(900401 + i),
  voornaam: naam.split(' ')[0]!,
  achternaam: naam.split(' ')[1]!,
  stamklas: i < 10 ? '2hv' : '2v',
  schoolsoort: i < 10 ? ['Havo', 'Vwo'] : ['Vwo'],
})) as Student[];
const GROUPS = [
  ['2hv', ['Havo', 'Vwo'], 0, 10],
  ['2v', ['Vwo'], 10, 12],
].map(([name, schoolsoort, van, tot]) => ({
  ...{ id: name, name: `${name} wis`, jaarlaag: '2', subject: 'wi', vak: '1024', schoolsoort },
  student_ids: STUDENTS.slice(van as number, tot as number).map((s) => s.id),
})) as unknown as Group[];

/** Eight questions of 5 punten and a bonus question, the levels in turn. */
export function toets(more: Partial<Exam> = {}): Exam {
  const taxonomie = taxonomieVan(more)!;
  const letters = niveausVan(taxonomie).map((n) => n.letter);
  const questions = Array.from({ length: 9 }, (_, i) =>
    metNiveau(
      {
        ...{ id: `q${i + 1}`, section: 'I', number: i + 1, max_points: i === 8 ? 2 : 5, rtti: '' },
        ...(i === 8 ? { kind: 'bonus' as const } : {}),
      },
      taxonomie,
      letters[i % letters.length] ?? '',
    ),
  );
  return {
    ...{ id: ID, title: 'H6 Kwadraten', subject: 'wi', vakken: ['1024'], jaarlaag: '2' },
    ...{ schoolsoort: ['Havo', 'Vwo'], n_term: 1, structureMode: 'seq', questions },
    ...more,
  } as unknown as Exam;
}

const scoresOf = (i: number): Record<string, number | string> =>
  Object.fromEntries(
    Array.from({ length: 9 }, (_, q) => {
      if (i === 9 && q === 2) return [`q${q + 1}`, 'N'];
      const share = 1 - ((i * 7) % 12) / 16 - ((q * 5 + i) % 4) / 10;
      return [`q${q + 1}`, Math.max(0, Math.round(share * (q === 8 ? 2 : 5) * 2) / 2)];
    }),
  );

/** An observatie for everyone, so that Geen has a leeradvies. */
const OBSERVATIE = {
  ...{ id: 'o1', naam: 'Rekenfouten', icon: '±', uitleg: 'Controleer je berekening.' },
  leeradvies: 'Schat eerst de uitkomst.',
};

/** `wie`: the students in the result; the class results are of all. */
export function rapport(
  exam: Exam,
  wie: number[] = [0, 4],
  records: Record<string, ScoreRecord> = {},
) {
  const taxonomie = taxonomieVan(exam);
  const adviesData: AdviesData = metNiveaus(taxonomie)
    ? zonderBestand(taxonomie)
    : { uitleg: {}, leeradvies: {}, grenswaarden: {} };
  const record = (i: number): ScoreRecord => ({
    scores: { [ID]: scoresOf(i) },
    ...(i === 0 ? { observations: { [ID]: ['o1'] } } : {}),
    ...records[String(900401 + i)],
  });
  const { studentData, examInfo } = buildRapportData({
    exam,
    students: STUDENTS,
    groups: GROUPS,
    recordOf: (s) => record(Number(s.id) - 900401),
    observaties: [OBSERVATIE] as never,
    adviesData,
  });
  const ids = wie.map((i) => String(900401 + i));
  return { studentData: studentData.filter((s) => ids.includes(s.student_nr)), examInfo };
}

export const cesuur = (percentage: number, cijfer = 5.5) => ({ percentage, cijfer });
const norm = (n: object) => ({ norm: n as Exam['norm'] });
export const TWEE = norm({ methode: 'cesuur', apart: { havo: cesuur(50), vwo: cesuur(60) } });

/** The third student has only an overwritten havo cijfer, the last one is in a vwo class. */
const ALLEEN_CIJFER: Record<string, ScoreRecord> = {
  '900403': { scores: {}, overrides: { [ID]: { apart: { havo: { cijfer: 7, berekend: null } } } } },
};

/** What each golden shows, and its data. */
export const GOLDENS: Record<string, { rule: string; data: () => ReturnType<typeof rapport> }> = {
  'rapport-obit': {
    rule: 'OBIT with Goed per punt',
    data: () => rapport(toets({ taxonomie: 'obit', ...norm({ methode: 'goed', punten: 4 }) })),
  },
  'rapport-bloom': {
    rule: 'Bloom with a Cesuur, six levels',
    data: () =>
      rapport(toets({ taxonomie: 'bloom', ...norm({ methode: 'cesuur', ...cesuur(60) }) })),
  },
  'rapport-geen': {
    rule: 'the taxonomie Geen with Fout per punt',
    data: () => rapport(toets({ taxonomie: 'geen', ...norm({ methode: 'fout', punten: 4 }) })),
  },
  'rapport-two-marks': {
    rule: 'RTTI with a Cesuur for havo and one for vwo: both marks, only an overwritten havo cijfer, a student of a vwo class',
    data: () => rapport(toets(TWEE), [0, 2, 10], ALLEEN_CIJFER),
  },
};

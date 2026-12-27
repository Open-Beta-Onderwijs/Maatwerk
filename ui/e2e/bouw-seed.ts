// SPDX-License-Identifier: AGPL-3.0-or-later

// Noor, with toetsen in the onderbouw and the bovenbouw and SE-toetsen over four school years (step
// M5.10; M5 decision 166): 3, 4 and 5 havo, now 5 vwo. For the buttons Onderbouw, Bovenbouw and SE.

import type { Page } from '@playwright/test';
import type { Exam } from '../src/domain/types';
import { readMockJson, TEACHER, YEAR } from './helpers';
import { onderwerpenSeed } from './onderwerpen-seed';
import { RUBRIC_ID } from './po-seed';

export const NOOR = '900301';
/** Noor and her class, the same four others in every year. */
const KLAS: [id: string, voornaam: string, achternaam: string][] = [
  [NOOR, 'Noor', 'Verbeek'],
  ['900302', 'Daan', 'Postma'],
  ['900303', 'Evi', 'Smeets'],
  ['900304', 'Joris', 'Hofman'],
  ['900305', 'Lotte', 'Kramer'],
];

/** Per student of `KLAS` the scores in order (null: empty), or a grade. */
type Scores = (number | null)[] | number | undefined;
interface SeedToets {
  toets: Partial<Exam> & { id: string; title: string; volgnummer: number };
  vragen?: [max: number, ...onderwerpen: string[]][];
  scores: Scores[];
}
interface Jaar {
  jaar: string;
  klas: string;
  schoolsoort: string;
  toetsen: SeedToets[];
}

const pta = { type: 'pta' } as const;
const JAREN: Jaar[] = [
  {
    jaar: '2022-2023',
    klas: '3h',
    schoolsoort: 'Havo',
    toetsen: [
      {
        toets: { id: 'nr-3-1', title: 'Bewegen', volgnummer: 301, periode: '1' },
        vragen: [
          [5, 'ow-h1'],
          [4, 'ow-h1', 'ow-h2'],
          [3, 'ow-h5'],
        ],
        scores: [
          [2, 3, 3],
          [4, 1, 2],
          [5, 4, 1],
          [3, 2, 2],
          [1, 2, 3],
        ],
      },
      {
        toets: { id: 'nr-3-2', title: 'Kracht en energie', volgnummer: 302, periode: '3' },
        vragen: [
          [4, 'ow-h2'],
          [6, 'ow-h2', 'ow-h3', 'ow-h4'],
          [2, 'ow-h3'],
        ],
        scores: [
          [1, 4, 2],
          [3, 5, 1],
          [4, 3, 2],
          [2, 2, 0],
          [2, 4, 1],
        ],
      },
    ],
  },
  {
    jaar: '2023-2024',
    klas: '4h',
    schoolsoort: 'Havo',
    toetsen: [
      {
        toets: { id: 'nr-4-1', title: 'Krachten', volgnummer: 401, periode: '1' },
        vragen: [
          [6, 'ow-h2'],
          [4, 'ow-h1'],
        ],
        scores: [
          [3, 3],
          [5, 2],
          [4, 4],
          [2, 1],
          [6, 3],
        ],
      },
      {
        toets: { id: 'nr-4-se', title: 'SE Mechanica', volgnummer: 402, periode: '3', ...pta },
        vragen: [
          [5, 'ow-h2', 'ow-h1'],
          [4, 'ow-h3'],
          [3, 'ow-h4'],
        ],
        scores: [
          [4, 1, 2],
          [3, 3, 2],
          [5, 4, 3],
          [2, 2, 1],
          [4, 2, null],
        ],
      },
    ],
  },
  {
    jaar: '2024-2025',
    klas: '5h',
    schoolsoort: 'Havo',
    toetsen: [
      {
        toets: {
          id: 'nr-5-d',
          title: 'Oefentoets',
          volgnummer: 501,
          periode: '1',
          diagnostic: true,
        },
        vragen: [[10, 'ow-h1']],
        scores: [[1], [6], [7], [5], [8]],
      },
      {
        toets: { id: 'nr-5-se', title: 'SE Energie', volgnummer: 502, periode: '2', ...pta },
        vragen: [
          [6, 'ow-h3'],
          [4, 'ow-h4', 'ow-h3'],
        ],
        scores: [
          [1, 1],
          [4, 3],
          [5, 4],
          [3, 2],
          [6, 2],
        ],
      },
      {
        toets: {
          ...{ id: 'nr-5-se-h', title: 'SE Energie — HERKANSING', volgnummer: 502, periode: '4' },
          ...{ parent_id: 'nr-5-se', attempt: 2, description: 'HERKANSING', ...pta },
        },
        vragen: [
          [5, 'ow-h3'],
          [5, 'ow-h4'],
        ],
        scores: [[3, 4], undefined, undefined, [4, 2], undefined],
      },
      {
        toets: {
          ...{ id: 'nr-5-po', title: 'PO Valproef', volgnummer: 503, periode: '3', kind: 'po' },
          ...{ rubric_id: RUBRIC_ID, projectgroepen: [], ...pta },
        } as never,
        scores: [7.6, 6.9, 8.2, 5.4, 7],
      },
    ],
  },
  {
    jaar: YEAR,
    klas: '5v',
    schoolsoort: 'Vwo',
    toetsen: [
      {
        toets: { id: 'nr-v-1', title: 'Newton', volgnummer: 501, periode: '1' },
        vragen: [
          [4, 'ow-v2'],
          [5, 'ow-v1', 'ow-v3'],
        ],
        scores: [
          [3, 2],
          [2, 4],
          [4, 3],
          [1, 3],
          [3, 5],
        ],
      },
      {
        toets: { id: 'nr-v-se', title: 'SE Gravitatie', volgnummer: 502, periode: '2', ...pta },
        vragen: [
          [6, 'ow-v3'],
          [4, 'ow-v2', 'ow-v3'],
        ],
        scores: [
          [5, 2],
          [3, 3],
          [4, 4],
          [2, 1],
          [4, 2],
        ],
      },
    ],
  },
];

const examFile = (j: Jaar, { toets, vragen = [] }: SeedToets) => ({
  ...{ subject: 'nat', kind: 'toets', jaarlaag: j.klas[0], schoolsoort: [j.schoolsoort] },
  ...{ vakken: ['1023'], groepen: [`${j.klas}-nat`], type: 'regular', diagnostic: false },
  ...{ weging: toets.diagnostic ? 0 : 1, weging_se: 1, n_term: 1, structureMode: 'roman' },
  obs_ids: [],
  questions: vragen.map(([max_points, ...onderwerpen], i) => ({
    ...{ id: `q${i + 1}`, section: 'I', number: i + 1, max_points, rtti: 'R', onderwerpen },
  })),
  ...toets,
});

function scoreFile(j: Jaar, student: number) {
  const van = (soort: 'scores' | 'overrides') =>
    Object.fromEntries(
      j.toetsen.flatMap(({ toets, scores }) => {
        const s = scores[student];
        if (s === undefined || Array.isArray(s) !== (soort === 'scores')) return [];
        const uit = Array.isArray(s)
          ? Object.fromEntries(s.flatMap((x, i) => (x === null ? [] : [[`q${i + 1}`, x]])))
          : { cijfer: s };
        return [[toets.id, uit]];
      }),
    );
  return {
    ...{ student_id: KLAS[student]![0], observations: {} },
    ...{ scores: van('scores'), overrides: van('overrides') },
  };
}

export async function bouwSeed(
  page: Page,
  onderwerpTelling?: 'verdeeld' | 'vol',
): Promise<Record<string, unknown>> {
  const files = await onderwerpenSeed(page);
  const rel = `${YEAR}/students-${YEAR}.json`;
  const nu = await readMockJson<{ students: object[] }>(page, rel);
  const school = files['school.json'] as { secties: Record<string, object> };
  const secties = { ...school.secties, nat: { ...school.secties.nat, onderwerpTelling } };
  const uit: Record<string, unknown> = { ...files, 'school.json': { ...school, secties } };
  for (const j of JAREN) {
    const leerlingen = KLAS.map(([id, voornaam, achternaam]) => ({
      ...{ id, voornaam, tussenvoegsel: '', achternaam, stamklas: j.klas, jaarlaag: j.klas[0] },
      schoolsoort: [j.schoolsoort],
    }));
    uit[`${j.jaar}/students-${j.jaar}.json`] = {
      ...(j.jaar === YEAR && nu),
      students: [...(j.jaar === YEAR ? nu.students : []), ...leerlingen],
    };
    uit[`${j.jaar}/groups/${j.klas}-nat.json`] = {
      ...{ id: `${j.klas}-nat`, name: `${j.klas} nat`, jaarlaag: j.klas[0], subject: 'nat' },
      ...{ vak: '1023', schoolsoort: [j.schoolsoort], docenten: [TEACHER] },
      student_ids: KLAS.map(([id]) => id),
    };
    for (const t of j.toetsen) uit[`${j.jaar}/exams/${t.toets.id}.json`] = examFile(j, t);
    KLAS.forEach(([id], i) => {
      uit[`${j.jaar}/scores/nat/${id}.json`] = scoreFile(j, i);
    });
  }
  return uit;
}

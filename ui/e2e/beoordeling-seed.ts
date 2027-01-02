// SPDX-License-Identifier: AGPL-3.0-or-later

// A toets with another cijferbepaling, taxonomie or two marks, with classes of its own (M6.3 f, M6.4 b):
// for the specs of Scores invoeren and of the overviews.

import { expect, type Page } from '@playwright/test';
import type { Exam, Group, ScoreRecord } from '../src/domain/types';
import { EXAMS } from './grid-driver';
import { TEACHER, login, readMockJson, seedFiles, withMock, YEAR } from './helpers';
import { screen } from './views';

export const ID = EXAMS.empty;
export const EXAM = `${YEAR}/exams/${ID}.json`;
export const scoreFile = (id: string) => `${YEAR}/scores/nat/${id}.json`;

// Toets K of M6.2-rules.md: 40 punten; 20 punten are a 5,5 for havo and a 4,8 for vwo.
export const VRAGEN = [
  { id: 'q1', section: 'I', number: 1, max_points: 20, rtti: 'R' },
  { id: 'q2', section: 'I', number: 2, max_points: 20, rtti: 'I' },
];
export const CESUUR = {
  methode: 'cesuur',
  apart: { havo: { percentage: 50, cijfer: 5.5 }, vwo: { percentage: 60, cijfer: 5.5 } },
};
export const HV = ['Havo', 'Vwo'];
export interface Klas {
  soort: string[];
  /** Indexes in the list of students. */
  wie: number[];
  /** "Klas 1", "Klas 2" without it. */
  naam?: string;
}

/** Logs in on Toetsen, with the toets as `change` makes it, taken by these classes; the students' ids. */
export async function startToetsen(
  page: Page,
  change: Record<string, unknown>,
  klassen: Klas[] = [{ soort: HV, wie: [0, 1, 2] }],
  scores: (ids: string[]) => Record<string, Partial<ScoreRecord>> = () => ({}),
  /** A herkansing of it: its id and the fields that differ. */
  poging?: Partial<Exam> & { id: string },
): Promise<string[]> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const groups = await withMock(
    page,
    async (m, y) => (await m.readAllJson(`${y}/groups`)) as unknown as Group[],
    YEAR,
  );
  const ids = [...new Set(groups.flatMap((g) => g.student_ids))].map(String).sort().slice(0, 6);
  const nat = groups.find((g) => g.subject === 'nat')!;
  const exam = await readMockJson<Exam>(page, EXAM);
  const school = await readMockJson<{ secties: Record<string, object> }>(page, 'school.json');
  // One toets for a mixed class and a vwo class: the sectie combines the two (M3 decision 62).
  const combinaties = { schoolsoorten: [HV], vakken: [] };
  const klas = ({ soort, wie, naam }: Klas, i: number) => ({
    ...nat,
    id: `k${i + 1}`,
    name: naam ?? `Klas ${i + 1}`,
    jaarlaag: '3',
    schoolsoort: soort,
    docenten: [TEACHER],
    student_ids: wie.map((n) => ids[n]),
  });
  const toets = {
    ...exam,
    jaarlaag: '3',
    schoolsoort: HV,
    type: 'regular',
    n_term: 1,
    questions: VRAGEN,
    groepen: klassen.map((_, i) => `k${i + 1}`),
    ...change,
  };
  await seedFiles(page, {
    'school.json': {
      ...school,
      secties: { ...school.secties, nat: { ...school.secties['nat'], combinaties } },
    },
    // The students are in no other class: the class decides the marks (M6 decision 82).
    ...Object.fromEntries(
      groups.map((g) => [
        `${YEAR}/groups/${g.id}.json`,
        { ...g, student_ids: g.student_ids.filter((s) => !ids.includes(String(s))) },
      ]),
    ),
    ...Object.fromEntries(klassen.map((k, i) => [`${YEAR}/groups/k${i + 1}.json`, klas(k, i)])),
    // After its groepen: the mock refuses one that is not there.
    [EXAM]: toets,
    ...(poging && {
      [`${YEAR}/exams/${poging.id}.json`]: {
        ...toets,
        ...{ parent_id: ID, description: 'HERKANSING', attempt: 2 },
        ...poging,
      },
    }),
    ...Object.fromEntries(ids.map((id) => [scoreFile(id), { student_id: id, scores: {} }])),
    ...Object.fromEntries(
      Object.entries(scores(ids)).map(([id, rec]) => [
        scoreFile(id),
        { student_id: id, scores: {}, ...rec },
      ]),
    ),
  });
  await login(page);
  await screen(page, 'toetsen');
  return ids;
}

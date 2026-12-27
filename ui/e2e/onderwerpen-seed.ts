// SPDX-License-Identifier: AGPL-3.0-or-later

// The toets without scores (klas 3, periode 2) for havo and vwo, with the lists of natuurkunde for
// both and a leerlijn of klas 3: names that both have, a copy under another name, one of each list
// only, one in the archive. For the column Onderwerpen and its picker.

import type { Page } from '@playwright/test';
import type { EindtermenLijst, Hoofdstuk, Leerlijn } from '../src/domain/eindtermen';
import type { Exam, Opdracht } from '../src/domain/types';
import { itemVan } from './eindtermen-seed';
import {
  examMenuItem,
  login,
  readMockJson,
  schoolWithVakken,
  seedFiles,
  settledBeforeLogin,
  TEACHER,
  toetsTab,
  YEAR,
} from './helpers';

export const TOETS = `nat-lege-toets-${YEAR}`;
export const bestand = (id = TOETS): string => `${YEAR}/exams/${id}.json`;
const C1 = itemVan('C1');
const C2 = itemVan('C2');
const V1 = itemVan('C1', 'natuurkunde-vwo');
const V3 = itemVan('C3', 'natuurkunde-vwo');

const lijst = (soort: string, schoolsoorten: string[], rest: object): EindtermenLijst => ({
  id: `1023_${soort}`,
  vak: '1023',
  schoolsoorten,
  domeinen: [],
  onderwerpen: [],
  ...rest,
});
const plan = (soort: string, schoolsoorten: string[], hoofdstukken: Hoofdstuk[]): Leerlijn => ({
  id: `1023_${soort}_natuurkunde-${soort}`,
  vak: '1023',
  schoolsoorten,
  programma: `natuurkunde-${soort}`,
  hoofdstukken,
});
const VWO = ['Vwo', 'Gymnasium'];

export const HAVO_LIJST = lijst('havo', ['Havo'], {
  domeinen: [{ id: 'dom-p', naam: 'Practicum' }],
  onderwerpen: [
    { id: 'ow-h1', onder: C1, naam: 'Eenparige beweging' },
    { id: 'ow-h2', onder: C1, naam: 'Wetten van Newton' },
    { id: 'ow-h3', onder: C2, naam: 'Arbeid en energie' },
    { id: 'ow-h4', onder: C2, naam: 'Remweg en stopafstand' },
    { id: 'ow-h5', onder: 'dom-p', naam: 'Meetverslag schrijven' },
    { id: 'ow-h6', onder: C1, naam: 'Luchtwrijving', archief: true },
  ],
});
const VWO_LIJST = lijst('vwo', VWO, {
  onderwerpen: [
    { id: 'ow-v1', onder: V1, naam: 'Eenparige beweging' },
    { id: 'ow-v2', onder: V1, naam: 'Newton 1, 2 en 3', herkomst: 'ow-h2' },
    { id: 'ow-v3', onder: V3, naam: 'Cirkelbaan van een satelliet' },
  ],
});

/** The files besides the exam. */
const lijsten = (): Record<string, unknown> => ({
  'eindtermen/1023_havo.json': HAVO_LIJST,
  'eindtermen/1023_vwo.json': VWO_LIJST,
  'leerlijn/1023_havo_natuurkunde-havo.json': plan(
    'havo',
    ['Havo'],
    [
      { id: 'hs-1', naam: 'H1 Meten', jaarlaag: '3', periodes: [1], items: ['dom-p'] },
      { id: 'hs-2', naam: 'H2 Kracht', jaarlaag: '3', periodes: [2, 3], items: ['ow-h1', 'ow-h2'] },
      { id: 'hs-3', naam: 'H3 Energie', jaarlaag: '3', periodes: [4], items: [C2] },
    ],
  ),
  'leerlijn/1023_vwo_natuurkunde-vwo.json': plan('vwo', VWO, [
    { id: 'hs-4', naam: 'H2 Banen', jaarlaag: '3', periodes: [2], items: ['ow-v1', 'ow-v3'] },
  ]),
});

interface SeedOpties {
  id?: string;
  toets?: Partial<Exam>;
  /** Per question id. */
  onderwerpen?: Record<string, string[]>;
  files?: Record<string, unknown>;
  versie?: string;
}

/** The files, with the exam of the fixture and `toets` over it. */
export async function onderwerpenSeed(
  page: Page,
  { id = TOETS, toets, onderwerpen = {}, files = lijsten(), versie = '1.5.0' }: SeedOpties = {},
): Promise<Record<string, unknown>> {
  await page.goto('/');
  await settledBeforeLogin(page);
  const exam = await readMockJson<Exam>(page, bestand(id));
  const school = await readMockJson<object>(page, 'school.json');
  const questions = exam.questions.map((q) =>
    onderwerpen[q.id] ? { ...q, onderwerpen: onderwerpen[q.id]! } : q,
  );
  return {
    ...files,
    [bestand(id)]: { ...exam, questions, schoolsoort: ['Havo', 'Vwo'], ...toets },
    'school.json': { ...school, minAppVersion: versie },
  };
}

/** Puts them in the folder; gives the exam. */
export async function seedOnderwerpen(page: Page, o: SeedOpties = {}): Promise<Exam> {
  const files = await onderwerpenSeed(page, o);
  await seedFiles(page, files);
  return files[bestand(o.id)] as Exam;
}

/** The first natuurkunde opdrachten of the fixture (havo and vwo, klas 3) and one of biologie. */
export const OPDRACHT = 'opdracht_1756713600200';
export const OPDRACHT_2 = 'opdracht_1756713600202';
export const OPDRACHT_3 = 'opdracht_1756713600203';
export const opdrachtBestand = (id = OPDRACHT): string => `opdrachten/${id}/opdracht.json`;

/** What biologie links: its own onderwerp and one of its catalogue. */
const BIO_LIJST: EindtermenLijst = {
  ...lijst('havo', ['Havo'], {
    onderwerpen: [{ id: 'ow-bio', onder: itemVan('B1', 'biologie-havo'), naam: 'Osmose' }],
  }),
  id: '1018_havo',
  vak: '1018',
};

/** The lists, and `opdrachten` (per id) over those of the fixture. */
export async function opdrachtenSeed(
  page: Page,
  opdrachten: Record<string, Partial<Opdracht>> = {},
  o: Pick<SeedOpties, 'files' | 'versie'> = {},
): Promise<Record<string, unknown>> {
  const files = await onderwerpenSeed(page, o);
  for (const [id, over] of Object.entries(opdrachten)) {
    const was = await readMockJson<Opdracht>(page, opdrachtBestand(id));
    files[opdrachtBestand(id)] = { ...was, ...over };
  }
  return { 'eindtermen/1018_havo.json': BIO_LIJST, ...files };
}
export const seedOpdrachten = async (...o: Parameters<typeof opdrachtenSeed>): Promise<void> =>
  seedFiles(o[0], await opdrachtenSeed(...o));

/** The tab Opdrachten. */
export async function openOpdrachten(page: Page): Promise<void> {
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await page.locator('#opdracht-list .icard').first().waitFor();
}

/** Toets bewerken at its questions. */
export async function openVragen(
  page: Page,
  id = TOETS,
  [sectie, user]: [string, string] = ['nat', TEACHER],
): Promise<void> {
  await login(page, sectie, user);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await examMenuItem(page, id, 'Toets bewerken');
  await toetsTab(page, 'vragen');
}

export const WI = { id: 'wi-ac', login: ['wi', 'gebr-1756713600003'] as [string, string] };

/** A toets of klas 5 vwo for wiskunde A and C; only A has onderwerpen, neither has a leerlijn. */
export async function seedWiskunde(page: Page): Promise<void> {
  await page.goto('/');
  await settledBeforeLogin(page);
  const user = await readMockJson<object>(page, `gebruikers/${WI.login[1]}.json`);
  const school = await schoolWithVakken(page, 'wi', [['1024', '1026']]);
  await seedFiles(page, {
    [`gebruikers/${WI.login[1]}.json`]: { ...user, actief: true },
    'school.json': { ...(school['school.json'] as object), minAppVersion: '1.5.0' },
    'eindtermen/1024_vwo.json': {
      ...lijst('vwo', VWO, {
        domeinen: [{ id: 'dom-a', naam: 'Kansrekening' }],
        onderwerpen: [{ id: 'ow-a1', onder: 'dom-a', naam: 'Boomdiagram' }],
      }),
      id: '1024_vwo',
      vak: '1024',
    },
    [bestand(WI.id)]: {
      id: WI.id,
      title: 'Kansrekening',
      subject: 'wi',
      kind: 'toets',
      jaarlaag: '5',
      schoolsoort: ['Vwo'],
      vakken: ['1024', '1026'],
      volgnummer: 501,
      type: 'regular',
      diagnostic: false,
      weging: 1,
      weging_se: 1,
      n_term: 1,
      structureMode: 'roman',
      obs_ids: [],
      questions: [{ id: 'q1', section: 'I', number: 1, max_points: 2, rtti: 'R' }],
    },
  });
}

/** A toets of the fixture with scores, for the tab Onderwerpen of its overview. */
export const RESULTATEN = `nat-toets-h3-${YEAR}`;

/**
 * Its questions linked: a pair, a question with two onderwerpen, a whole subdomein, one in the
 * archive, a bonus question, and one without an onderwerp. The first student is havo only and the
 * second vwo only; the others have both, as their class.
 */
export async function resultatenSeed(
  page: Page,
  onderwerpTelling?: 'verdeeld' | 'vol',
  onderwerpen: Record<string, string[]> = {
    q1: ['ow-h1', 'ow-v1'],
    q2: ['ow-h2', 'ow-v2', 'ow-v3'],
    q3: ['ow-h1', 'ow-v1', 'ow-h3'],
    q4: [C2],
    q5: ['ow-h5', 'ow-h6'],
    q6: ['ow-h1', 'ow-v1'],
    q7: ['ow-h3'],
    q8: ['ow-h2', 'ow-v2'],
    q9: ['ow-v3'],
    q10: ['ow-h3', C2],
    q11: ['ow-h5'],
    q12: ['ow-h6'],
    q15: ['ow-h4'],
  },
): Promise<Record<string, unknown>> {
  const files = await onderwerpenSeed(page, { id: RESULTATEN, onderwerpen });
  const rel = `${YEAR}/students-${YEAR}.json`;
  const list = await readMockJson<{ students: { schoolsoort: string[] }[] }>(page, rel);
  const een = ['Havo', 'Vwo'];
  const students = list.students.map((s, i) => (een[i] ? { ...s, schoolsoort: [een[i]] } : s));
  const school = files['school.json'] as { secties: Record<string, object> };
  const secties = { ...school.secties, nat: { ...school.secties.nat, onderwerpTelling } };
  return { ...files, [rel]: { ...list, students }, 'school.json': { ...school, secties } };
}

/** The tab Onderwerpen of that toets. */
export async function openResultaten(page: Page): Promise<void> {
  await login(page);
  await page.locator('.nav-btn[data-screen="toetsen"]').click();
  await page.locator(`[data-action="exam-overview"][data-examid="${RESULTATEN}"]`).first().click();
  await page.locator('.dlg [data-tab="onderwerpen"]').click();
}

// ── The leerlingprofiel (step M5.10) ──────────────────────────────────────────────────────────

/** Sem: havo in klas 2 last year, vwo now. */
export const SEM = '900004';
const VORIG = '2024-2025';

const vorigeToets = (
  id: string,
  nr: number,
  vragen: [max: number, ...ids: string[]][],
  more: Partial<Exam> = {},
): Exam => ({
  id,
  title: `Toets H${nr}`,
  subject: 'nat',
  kind: 'toets',
  jaarlaag: '2',
  schoolsoort: ['Havo'],
  vakken: ['1023'],
  groepen: ['2h-nat'],
  volgnummer: 200 + nr,
  periode: String(nr),
  type: 'regular',
  diagnostic: false,
  weging: 1,
  weging_se: 1,
  n_term: 1,
  structureMode: 'roman',
  obs_ids: [],
  questions: vragen.map(([max_points, ...onderwerpen], i) => ({
    ...{ id: `q${i + 1}`, section: 'I', number: i + 1, max_points, rtti: 'R', onderwerpen },
  })) as Exam['questions'],
  ...more,
});

/**
 * Two school years of Sem. Last year: an onderwerp in the archive and the new one with its name, and
 * a diagnostic toets. This year: a herkansing that went better and has no onderwerpen, a toets
 * without a periode, and the toets of `resultatenSeed`.
 */
export async function profielSeed(
  page: Page,
  telling?: 'verdeeld' | 'vol',
): Promise<Record<string, unknown>> {
  const files = await resultatenSeed(page, telling);
  const rel = `${YEAR}/students-${YEAR}.json`;
  const nu = files[rel] as { students: { id: string; schoolsoort: string[] }[] };
  const sem = nu.students.find((s) => s.id === SEM)!;
  const h1 = `nat-toets-h1-krachten-nergie`;
  const h2 = `nat-toets-h2-${YEAR}`;
  const origineel = await readMockJson<Exam>(page, bestand(`${h1}-${YEAR}`));
  const tweede = await readMockJson<Exam>(page, bestand(h2));
  const scores = await readMockJson<{
    scores: Record<string, object>;
    overrides: Record<string, object>;
  }>(page, `${YEAR}/scores/nat/${SEM}.json`);
  const met = (e: Exam, per: Record<string, string[]>): Exam => ({
    ...e,
    questions: e.questions.map((q) => (per[q.id] ? { ...q, onderwerpen: per[q.id]! } : q)),
  });
  return {
    ...files,
    'eindtermen/1023_havo.json': {
      ...HAVO_LIJST,
      onderwerpen: [...HAVO_LIJST.onderwerpen, { id: 'ow-h7', onder: C1, naam: 'Luchtwrijving' }],
    },
    [rel]: {
      ...nu,
      students: nu.students.map((s) => (s === sem ? { ...s, schoolsoort: ['Vwo'] } : s)),
    },
    [bestand(`${h1}-${YEAR}`)]: met(origineel, { q1: ['ow-h1', 'ow-v1'], q3: ['ow-v2'] }),
    [bestand(h2)]: {
      ...met(tweede, {
        q1: ['ow-h1', 'ow-v1'],
        q3: ['ow-h2', 'ow-v2', 'ow-v3'],
        q4: ['ow-h3', 'ow-v3'],
        q6: ['ow-h2', 'ow-v2'],
      }),
      periode: undefined,
    },
    [`${YEAR}/scores/nat/${SEM}.json`]: {
      ...scores,
      scores: {
        ...scores.scores,
        [`${h1}-herkansing-${YEAR}`]: { q1: 2, q2: 2, q3: 4, q4: 3, q5: 2.5, q6: 1 },
      },
    },
    [`${VORIG}/students-${VORIG}.json`]: {
      students: [{ ...sem, stamklas: '2h', jaarlaag: '2', schoolsoort: ['Havo'] }],
    },
    [`${VORIG}/groups/2h-nat.json`]: {
      ...{ id: '2h-nat', name: '2h nat', jaarlaag: '2', subject: 'nat', vak: '1023' },
      ...{ schoolsoort: ['Havo'], docenten: [], student_ids: [SEM] },
    },
    [`${VORIG}/exams/nat-oud-h1.json`]: vorigeToets('nat-oud-h1', 1, [
      [4, 'ow-h1', 'ow-h2'],
      [3, 'ow-h6'],
      [5, 'ow-h3', 'ow-h4', 'ow-h2'],
    ]),
    [`${VORIG}/exams/nat-oud-h2.json`]: vorigeToets('nat-oud-h2', 2, [
      [4, 'ow-h7', 'ow-h2'],
      [2, 'ow-h5'],
    ]),
    [`${VORIG}/exams/nat-oud-d.json`]: vorigeToets('nat-oud-d', 3, [[10, 'ow-h1']], {
      title: 'Diagnostische toets',
      diagnostic: true,
      weging: 0,
    }),
    [`${VORIG}/scores/nat/${SEM}.json`]: {
      student_id: SEM,
      scores: {
        'nat-oud-h1': { q1: 3, q2: 1, q3: 4 },
        'nat-oud-h2': { q1: 3, q2: 2 },
        'nat-oud-d': { q1: 1 },
      },
      observations: {},
      overrides: {},
    },
  };
}

/** The leerlingprofiel of Sem or another student, on a tab. */
export async function openProfiel(
  page: Page,
  tab = 'onderwerpen',
  [id, groep] = [SEM, '3a nat'],
): Promise<void> {
  await login(page);
  await page.locator('.nav-btn[data-screen="leerlingen"]').click();
  await page
    .locator(`.cat-sub:has-text("${groep}") + .s-cards [data-action="profile"][data-id="${id}"]`)
    .first()
    .click();
  await page.locator(`.dlg [data-tab="${tab}"]`).click();
}

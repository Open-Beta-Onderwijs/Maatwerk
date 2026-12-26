// SPDX-License-Identifier: AGPL-3.0-or-later

// Natuurkunde with filled-in eindtermen, for the ARIA snapshots, the CSP walkthrough and the
// catalogue: onderwerpen from the suggestions and of the sectie, two own domeinen, a few new
// suggestions, one onderwerp in the leerlijn, and a list of the vwo to copy to. TEACHER is the
// voorzitter.

import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import type { EindtermenLijst, Leerlijn } from '../src/domain/eindtermen';
import type { Exam, Opdracht } from '../src/domain/types';
import {
  chooseVak,
  enterPin,
  openSettings,
  readMockJson,
  settledBeforeLogin,
  TEACHER,
  withRoles,
  YEAR,
} from './helpers';

// Read from disk: the mock answers only after a login.
const asset = <T>(name: string): T =>
  JSON.parse(
    readFileSync(
      new URL(`../../crates/maatwerk-core/assets/eindtermen/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as T;
interface Item {
  id: string;
  code: string;
  subdomeinen?: Item[];
}
const { programmas } = asset<{ programmas: { id: string; domeinen: Item[] }[] }>('programmas');
const { lijsten } = asset<{
  lijsten: { programma: string; onderwerpen: { id: string; onder: string; naam: string }[] }[];
}>('onderwerpen');
const HAVO = 'natuurkunde-havo';

/** The id of a domein or subdomein by its code; of natuurkunde havo. */
export function itemVan(code: string, programma = HAVO): string {
  const { domeinen } = programmas.find((x) => x.id === programma)!;
  const found = domeinen.flatMap((d) => [d, ...(d.subdomeinen ?? [])]).find((x) => x.code === code);
  if (!found) throw new Error(`${code} is not in ${programma}`);
  return found.id;
}

const META = { rev: 1, updatedAt: '2026-10-01T08:00:00.000Z', updatedBy: TEACHER } as never;

export async function eindtermenSeed(
  page: Page,
  minAppVersion = '1.5.0',
): Promise<Record<string, unknown>> {
  await page.goto('/');
  await expect(page.locator('.subject-card').first()).toBeVisible();
  const school = await readMockJson<Record<string, unknown>>(page, 'school.json');
  const domeinen = programmas.find((x) => x.id === HAVO)!.domeinen;
  const suggesties = lijsten.find((x) => x.programma === HAVO)!.onderwerpen;
  const c1 = domeinen.find((d) => d.code === 'C')!.subdomeinen![0]!.id;
  // Two suggestions of C1 are new; of the others the sectie has the first four per place.
  const nieuw = new Set(
    suggesties
      .filter((s) => s.onder === c1)
      .slice(-2)
      .map((s) => s.id),
  );
  // The `school` fixture has a list that its toetsen link to: that stays (the mock refuses else).
  const lijst = 'eindtermen/1023_havo.json';
  const plan = 'leerlijn/1023_havo_natuurkunde-havo.json';
  const eerder = await readMockJson<EindtermenLijst | null>(page, lijst);
  const eerderPlan = await readMockJson<Leerlijn | null>(page, plan);
  const al = new Set(eerder?.onderwerpen.map((o) => o.naam));
  const teller = new Map<string, number>();
  const mee = suggesties.filter((s) => {
    const n = teller.get(s.onder) ?? 0;
    teller.set(s.onder, n + 1);
    return n < 4 && !nieuw.has(s.id) && !al.has(s.naam);
  });
  const havo: EindtermenLijst = {
    id: '1023_havo',
    vak: '1023',
    schoolsoorten: ['Havo'],
    domeinen: [
      ...(eerder?.domeinen ?? []),
      {
        id: 'dom-1',
        naam: 'Rekenen en meten',
        subdomeinen: [
          { id: 'sub-1', naam: 'Eenheden' },
          { id: 'sub-2', naam: 'Grafieken' },
        ],
      },
      { id: 'dom-2', naam: 'Practicum' },
    ],
    onderwerpen: [
      ...(eerder?.onderwerpen ?? []),
      ...mee.map((s, i) => ({ id: `ow-${i + 1}`, onder: s.onder, naam: s.naam, bron: s.id })),
      { id: 'ow-e1', onder: c1, naam: 'Remproef op het schoolplein' },
      { id: 'ow-e2', onder: 'sub-1', naam: 'Voorvoegsels', bereidtVoorOp: [c1] },
      { id: 'ow-e3', onder: 'sub-1', naam: 'Omrekenen van eenheden' },
      { id: 'ow-e4', onder: 'sub-2', naam: 'Raaklijn tekenen' },
      { id: 'ow-e5', onder: 'dom-2', naam: 'Meetverslag' },
    ],
    afgehandeld: Object.fromEntries(
      suggesties
        .filter((s) => !nieuw.has(s.id) && !mee.includes(s))
        .map((s) => [s.id, { nieuw: true }]),
    ),
    _meta: META,
  };
  return {
    [lijst]: havo,
    [plan]: {
      id: '1023_havo_natuurkunde-havo',
      vak: '1023',
      schoolsoorten: ['Havo'],
      programma: 'natuurkunde-havo',
      hoofdstukken: [
        ...(eerderPlan?.hoofdstukken ?? []),
        { id: 'hs-1', naam: 'H2 Beweging', jaarlaag: '4', periodes: [1, 2], items: ['ow-e1'] },
      ],
      _meta: META,
    },
    'school.json': {
      ...withRoles(school, { nat: { voorzitter: TEACHER, gast: true } }),
      minAppVersion,
    },
  };
}

/** "Remproef op het schoolplein" on `toetsen` toetsen, the first with a herkansing, and `opdrachten`. */
export async function gebruikSeed(
  page: Page,
  toetsen = 1,
  opdrachten = 2,
): Promise<Record<string, unknown>> {
  const files = await eindtermenSeed(page);
  await settledBeforeLogin(page);
  const exam = await readMockJson<Exam>(page, `${YEAR}/exams/nat-lege-toets-${YEAR}.json`);
  const opdracht = await readMockJson<Opdracht>(
    page,
    'opdrachten/opdracht_1756713600200/opdracht.json',
  );
  const questions = exam.questions.map((q, i) => (i < 2 ? { ...q, onderwerpen: ['ow-e1'] } : q));
  const toets = (id: string, over: object) =>
    (files[`${YEAR}/exams/${id}.json`] = { ...exam, id, questions, ...over });
  for (let i = 1; i <= toetsen; i++) toets(`gebruik-${i}`, { title: `Remmen en botsen ${i}` });
  if (toetsen)
    toets('gebruik-h', {
      title: 'Remmen en botsen 1',
      parent_id: 'gebruik-1',
      description: 'HERKANSING',
      questions: questions.slice(1),
    });
  for (let i = 1; i <= opdrachten; i++)
    files[`opdrachten/gebruik_${i}/opdracht.json`] = {
      ...opdracht,
      id: `gebruik_${i}`,
      naam: i < 3 ? 'Remweg meten' : `Oefenen met remwegen ${i}`,
      ...(i < 3 ? { versie: 'AB'[i - 1], versieGroep: 'gebruik_1' } : {}),
      onderwerpen: ['ow-e1'],
    };
  return files;
}

/** Opens the use of one onderwerp. */
export async function openGebruik(page: Page, naam = 'Remproef op het schoolplein') {
  const alles = page.getByRole('button', { name: /^Alles (open|dicht)klappen$/ });
  if ((await alles.textContent())?.includes('open')) await alles.click();
  await page.getByRole('button', { name: naam, exact: true }).click();
  const paneel = page.getByRole('region', { name: `Gebruik van ${naam}` });
  await expect(paneel).not.toContainText('Laden');
  return paneel;
}

/** Logs in as the voorzitter of natuurkunde and opens the page (or that of the leerlijn). */
export async function openEindtermen(page: Page, item = 'eindtermen'): Promise<void> {
  await page.goto('/');
  await chooseVak(page, 'nat');
  await page.locator(`.badge-voorzitter[data-voorzitter-id="${TEACHER}"]`).click();
  await enterPin(page);
  await openSettings(page, item);
}

/** The windows of the page, on `eindtermenSeed`; `min` is the version that the folder asks. */
export const VENSTERS: { naam: string; min?: string; open(page: Page): Promise<void> }[] = [
  { naam: 'laden', open: (p) => knop(p, 'Voorgestelde onderwerpen laden…') },
  {
    naam: 'kopieren',
    open: async (p) => {
      await p.getByRole('button', { name: /^Vwo/ }).click();
      await knop(p, 'Kopieer onderwerpen van…');
    },
  },
  { naam: 'wijzigingen', open: (p) => knop(p, 'Wijzigingen bekijken') },
  { naam: 'domein', open: (p) => knop(p, '+ Eigen domein') },
  { naam: 'onderwerp', open: (p) => menu(p, 'Voorvoegsels', 'Bereidt voor op…') },
  {
    naam: 'verwijderen',
    open: async (p) => {
      await knop(p, 'Alles openklappen');
      await menu(p, 'Remproef op het schoolplein', 'Verwijderen');
    },
  },
  {
    naam: 'versie',
    min: '1.3.0',
    open: (p) => menu(p, 'Practicum', 'Naar boven'),
  },
];

const knop = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
async function menu(page: Page, naam: string, item: string): Promise<void> {
  await knop(page, `Menu van ${naam}`);
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

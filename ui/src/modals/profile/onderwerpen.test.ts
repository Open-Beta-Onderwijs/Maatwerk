// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom

// The tab Onderwerpen of the profile: which attempts count, what is said about the rest, and the
// name of a vak (M5 decisions 54, 75, 158, 159, 164, 166, 173).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HistoryEntry } from '../../domain/attempts';
import { keuzeVakken, Onderwerpen, type KeuzeBron } from '../../domain/onderwerp-keuze';
import type { Exam, Group, QuestionScores } from '../../domain/types';
import { useTestSchool } from '../../../tests/test-school';

const store = vi.hoisted(() => ({
  exams: {} as Record<string, Exam[]>,
  students: {} as Record<string, object[]>,
  groups: {} as Record<string, Group[]>,
  compleet: true,
  gelezen: [] as string[],
}));
vi.mock('../../store', () => ({
  Store: {
    getExamsSync: (yr: string) => store.exams[yr] ?? [],
    getStudentsSync: (yr: string) => store.students[yr] ?? [],
    getGroupsSync: (yr: string) => store.groups[yr] ?? [],
  },
}));
/** `Alleen Vwo` is a copy of `Alleen Havo` in a vak where a test puts it. */
const kopie = vi.hoisted(() => ({ van: '' }));
const bron = (vak: string, soort: string): KeuzeBron => ({
  ...{ vak, soorten: [soort], jaarlagen: ['4'], nummers: {}, programma: 'p' },
  catalogus: {
    programmas: [
      {
        ...{ id: 'p', naam: 'Wiskunde', tm: null, jaarlagen: ['4'], suggesties: [] },
        domeinen: [
          {
            ...{ id: `${vak}-c1`, code: 'C1', naam: 'Afgeleide', keuze: false, examen: null },
            ...{ subdomeinen: [], eindtermen: [] },
          },
        ],
      },
    ],
  },
  lijst: {
    ...{ id: `${vak}_${soort}`, vak, schoolsoorten: [soort], domeinen: [] },
    onderwerpen: [
      { id: `${vak}-${soort}-ra`, onder: `${vak}-c1`, naam: 'Raaklijnen' },
      {
        ...{ id: `${vak}-${soort}-los`, onder: `${vak}-c1`, naam: `Alleen ${soort}` },
        ...(kopie.van && soort === 'Vwo' && { herkomst: kopie.van }),
      },
    ],
  },
  plan: { hoofdstukken: [] },
});
vi.mock('../../store/onderwerpen', () => ({
  laadOnderwerpen: async (v: { vakken: string[]; schoolsoorten: string[] }) => {
    const bronnen = v.vakken.flatMap((vak) => v.schoolsoorten.map((s) => bron(vak, s)));
    return { onderwerpen: new Onderwerpen(keuzeVakken(bronnen)), fouten: [], compleet: true };
  },
  laadVoorToetsen: async (toetsen: { exam: Exam; year: string }[]) =>
    toetsen.map(({ exam, year }) => {
      store.gelezen.push(`${year} ${exam.id}`);
      const bronnen = exam.vakken!.flatMap((v) => exam.schoolsoort!.map((s) => bron(v, s)));
      const onderwerpen = new Onderwerpen(keuzeVakken(bronnen));
      return { onderwerpen, fouten: [], compleet: store.compleet };
    }),
}));

import type { ProfileData } from './data';
import { laadProfielOnderwerpen, profielOnderwerpenHtml, type OnderwerpKeuze } from './onderwerpen';

const [A, B] = ['1024', '1025']; // wiskunde A and B
const NU = '2025-2026';
const TOEN = '2024-2025';
const RA = [`${B}-Vwo-ra`];

/** An exam with one question of 4 points, for `groep` (its id is the vak). */
const toets = (id: string, onderwerpen: string[], more: Partial<Exam> = {}): Exam =>
  ({
    ...{ id, title: id, subject: 'wi', jaarlaag: '4', volgnummer: 401, n_term: 1 },
    ...{ schoolsoort: ['Vwo'], vakken: [B], groepen: ['g'] },
    questions: [{ id: 'q1', max_points: 4, rtti: 'R', onderwerpen }],
    ...more,
  }) as Exam;
const groep = (id: string, vak: string, ids = ['1']): Group => ({
  ...{ id, name: id, subject: 'wi', jaarlaag: '4', vak, schoolsoort: ['Vwo'], student_ids: ids },
});

/** The tab for best attempts, each with its score on the one question. */
async function tab(
  best: [year: string, exam: Exam, score: number | null][],
  keuze: OnderwerpKeuze = 'jaar',
  schoolsoort = ['Vwo'],
): Promise<HTMLElement> {
  for (const [yr, e] of best) (store.exams[yr] ??= []).push(e);
  const history = best.map(([yr, e, score]): HistoryEntry => ({
    exam: { ...e, academic_year: yr },
    questionScores: (score === null ? {} : { q1: score }) as QuestionScores,
  }));
  const d = {
    student: { id: '1', stamklas: '4a', schoolsoort },
    history,
    years: [...new Set(best.map(([yr]) => yr))].sort(),
  } as unknown as ProfileData;
  const el = document.createElement('div');
  el.innerHTML = profielOnderwerpenHtml(await laadProfielOnderwerpen(d, NU), keuze, 'verdeeld');
  return el;
}
const tekst = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const koppen = (el: Element) => [...el.querySelectorAll('h4')].map(tekst);
const rijen = (el: Element) =>
  [...el.querySelectorAll('li')].map((r) => [...r.children].map(tekst).filter(Boolean).join(' '));

beforeEach(() => {
  useTestSchool();
  kopie.van = '';
  Object.assign(store, { exams: {}, compleet: true, gelezen: [] });
  const sem = { id: '1', schoolsoort: ['Vwo'] };
  store.students = { [NU]: [sem], [TOEN]: [sem] };
  store.groups = { [NU]: [groep('g', B)], [TOEN]: [groep('g', B)] };
});

describe('what counts', () => {
  it('not a diagnostic toets or its herkansing, a PO or one with only a total', async () => {
    const el = await tab([
      [NU, toets('goed', RA), 3],
      [NU, toets('diag', RA, { diagnostic: true, volgnummer: 402 }), 0],
      [NU, toets('po', RA, { kind: 'po', volgnummer: 403 }), 0],
      [NU, toets('totaal', [], { structureMode: 'total', volgnummer: 404 } as never), 1],
    ]);
    expect(rijen(el)).toEqual(['Raaklijnen 75% 3 / 4 p 1 vraag']);
    expect(el.querySelector('.xo-ow__rest')).toBeNull();
    // The flag is the original's (grade rule 32).
    const origineel = toets('d', RA, { diagnostic: true });
    store.exams = { [NU]: [origineel] };
    const her = await tab([[NU, toets('d-h', RA, { parent_id: 'd', attempt: 2 }), 4]]);
    expect(tekst(her)).toBe('Geen toetsen met scores per vraag in 2025-2026.');
  });

  it('each toets with the schoolsoort of its own year', async () => {
    store.students[TOEN] = [{ id: '1', schoolsoort: ['Havo'] }];
    const beide = [`${B}-Havo-ra`, `${B}-Vwo-ra`, `${B}-Havo-los`, `${B}-Vwo-los`];
    const more = { schoolsoort: ['Havo', 'Vwo'] };
    const el = await tab(
      [
        [TOEN, toets('a', beide, more), 4],
        [NU, toets('b', beide, more), 2],
      ],
      'bovenbouw',
    );
    expect(rijen(el)).toEqual([
      'Raaklijnen 75% 3 / 4 p 2 vragen',
      'Alleen Havo 100% 2 / 2 p 1 vraag',
      'Alleen Vwo 50% 1 / 2 p 1 vraag',
    ]);
  });

  it('the vak of the class; another vak comes below with its name', async () => {
    store.groups[TOEN] = [groep('g', A)];
    const el = await tab(
      [
        [TOEN, toets('a', [`${A}-Vwo-ra`, `${B}-Vwo-ra`], { vakken: [A, B] } as never), 4],
        [NU, toets('b', RA), 1],
      ],
      'bovenbouw',
    );
    expect(koppen(el)).toEqual(['C1 Afgeleide', 'Wiskunde A · C1 Afgeleide']);
    expect(rijen(el)).toEqual([
      'Raaklijnen 25% 1 / 4 p 1 vraag',
      'Raaklijnen 100% 4 / 4 p 1 vraag',
    ]);
  });
});

describe('Onderbouw, Bovenbouw and SE (M5 decision 166)', () => {
  const [EERST, LATER] = ['2022-2023', '2023-2024'];
  const pta = { type: 'pta' } as const;
  const teksten = (el: Element) => [
    ...rijen(el),
    tekst(el.querySelector('.xo-ow__uitleg')).split(' · ')[1],
  ];
  const best = (): Parameters<typeof tab>[0] => {
    const sem = { id: '1', schoolsoort: ['Vwo'] };
    Object.assign(store.students, { [EERST]: [sem], [LATER]: [sem] });
    Object.assign(store.groups, { [EERST]: [groep('g', B)], [LATER]: [groep('g', B)] });
    return [
      [EERST, toets('k2', RA, { jaarlaag: '2' }), 1],
      [LATER, toets('k3', RA, { jaarlaag: '3' }), 2],
      [LATER, toets('k3-se', RA, { jaarlaag: '3', volgnummer: 302, ...pta }), 4],
      [TOEN, toets('k4-se', RA, pta), 3],
      [NU, toets('k5', RA, { jaarlaag: '5' }), 0],
      [NU, toets('k5-se', RA, { jaarlaag: '5', volgnummer: 502, ...pta }), 4],
    ];
  };

  it('by the jaarlaag of the toets; an SE-toets is in its bouw too', async () => {
    const toon = (k: OnderwerpKeuze) => {
      store.exams = {};
      return tab(best(), k).then(teksten);
    };
    expect(await toon('jaar')).toEqual(['Raaklijnen 50% 4 / 8 p 2 vragen', '2 toetsen']);
    expect(await toon('onderbouw')).toEqual([
      'Raaklijnen 58% 7 / 12 p 3 vragen',
      '3 toetsen uit 2 schooljaren',
    ]);
    expect(await toon('bovenbouw')).toEqual([
      'Raaklijnen 58% 7 / 12 p 3 vragen',
      '3 toetsen uit 2 schooljaren',
    ]);
    expect(await toon('se')).toEqual([
      'Raaklijnen 92% 11 / 12 p 3 vragen',
      '3 SE-toetsen uit 3 schooljaren',
    ]);
  });

  it('vmbo klas 3 is bovenbouw; after vmbo klas 4 comes havo klas 4 (M5 decision 173)', async () => {
    const vmbo = { schoolsoort: ['Vmbo-tl'] };
    const toon = (k: OnderwerpKeuze) => {
      store.exams = {};
      const b = best();
      for (const yr of [EERST, LATER, TOEN]) store.students[yr] = [{ id: '1', ...vmbo }];
      store.students[NU] = [{ id: '1', schoolsoort: ['Havo'] }];
      const los = [`${B}-Vmbo-tl-ra`];
      const toetsen = b.map(([yr, e, s]): [string, Exam, number | null] =>
        yr === NU
          ? [
              yr,
              { ...e, schoolsoort: ['Havo'], jaarlaag: '4', questions: vraag(`${B}-Havo-ra`) },
              s,
            ]
          : [yr, { ...e, ...vmbo, questions: vraag(los[0]!) }, s],
      );
      return tab(toetsen, k, ['Havo']).then(teksten);
    };
    const vraag = (id: string) => toets('v', [id]).questions;
    expect(await toon('onderbouw')).toEqual([
      'Raaklijnen 25% 1 / 4 p 1 vraag',
      '1 toets uit 1 schooljaar',
    ]);
    expect(await toon('bovenbouw')).toEqual([
      'Raaklijnen 65% 13 / 20 p 5 vragen',
      '5 toetsen uit 3 schooljaren',
    ]);
    expect((await toon('se'))[1]).toBe('3 SE-toetsen uit 3 schooljaren');
  });

  it('SE goes by the original, as the SE average; a diagnostic toets is never one', async () => {
    store.exams = { [NU]: [toets('t', RA, pta), toets('u', RA, { volgnummer: 402 })] };
    const el = await tab(
      [
        [NU, toets('t-h', RA, { parent_id: 't', attempt: 2 }), 3],
        [NU, toets('u-h', RA, { parent_id: 'u', attempt: 2, volgnummer: 402, ...pta }), 0],
        [NU, toets('d', RA, { diagnostic: true, volgnummer: 403, ...pta }), 0],
      ],
      'se',
    );
    expect(teksten(el)).toEqual(['Raaklijnen 75% 3 / 4 p 1 vraag', '1 SE-toets uit 1 schooljaar']);
  });

  it('nothing to show: of which part', async () => {
    const leeg = async (keuze: OnderwerpKeuze, exam: Exam, score: number | null = 1) => {
      store.exams = {};
      return tekst(await tab([[NU, exam, score]], keuze));
    };
    const k3 = { jaarlaag: '3' };
    expect(await leeg('onderbouw', toets('a', RA))).toBe(
      'Geen toetsen met scores per vraag in de onderbouw.',
    );
    expect(await leeg('bovenbouw', toets('a', RA, k3))).toBe(
      'Geen toetsen met scores per vraag in de bovenbouw.',
    );
    expect(await leeg('se', toets('a', RA))).toBe('Geen SE-toetsen met scores per vraag.');
    expect(await leeg('onderbouw', toets('a', [], k3))).toMatch(
      /^De toetsen van deze leerling in de onderbouw hebben nog geen onderwerpen\./,
    );
    expect(await leeg('se', toets('a', [], pta))).toMatch(
      /^De SE-toetsen van deze leerling hebben nog geen onderwerpen\./,
    );
    expect(await leeg('bovenbouw', toets('a', RA), null)).toBe(
      'Nog geen resultaten per onderwerp voor deze leerling in de bovenbouw.',
    );
    expect(await leeg('se', toets('a', RA, pta), null)).toBe(
      'Nog geen resultaten per onderwerp voor deze leerling in de SE-toetsen.',
    );
  });

  it('names only the toetsen without onderwerpen of the chosen part', async () => {
    const zonder = (id: string, more: Partial<Exam>): [string, Exam, number] => [
      ...([NU, toets(id, [], more), 1] as const),
    ];
    const el = await tab(
      [
        [NU, toets('se', RA, pta), 3],
        zonder('gewoon', { volgnummer: 402 }),
        zonder('ook-se', { volgnummer: 403, ...pta }),
      ],
      'se',
    );
    expect(tekst(el.querySelector('.xo-ow__rest'))).toMatch(/^1 toets heeft .* \S+03 ook-se\.$/);
  });
});

describe('the name of a copied onderwerp (M5 decision 164)', () => {
  beforeEach(() => {
    kopie.van = `${B}-Havo-los`;
    store.students[TOEN] = [{ id: '1', schoolsoort: ['Havo'] }];
  });
  const havo = (): [string, Exam, number] => [
    ...([TOEN, toets('a', [kopie.van], { schoolsoort: ['Havo'] }), 3] as const),
  ];

  it('is that of the list of the student now, also for toetsen of the old schoolsoort', async () => {
    expect(rijen(await tab([havo()], 'bovenbouw'))).toEqual(['Alleen Vwo 75% 3 / 4 p 1 vraag']);
  });

  it('with both schoolsoorten the havo one', async () => {
    const vwo: [string, Exam, number] = [NU, toets('b', [`${B}-Vwo-los`]), 1];
    expect(rijen(await tab([havo(), vwo], 'bovenbouw', ['Havo', 'Vwo']))).toEqual([
      'Alleen Havo 50% 4 / 8 p 2 vragen',
    ]);
  });
});

describe('what it says', () => {
  it('the toetsen, the school years, and a line for a toets without onderwerpen', async () => {
    const best: Parameters<typeof tab>[0] = [
      [TOEN, toets('oud', RA), 4],
      [NU, toets('nieuw', RA), 2],
      [NU, toets('zonder', [], { volgnummer: 402 }), 2],
    ];
    const nu = await tab(best);
    expect(tekst(nu.querySelector('.xo-ow__uitleg'))).toBe(
      'Verdeelde punten · 1 toets · beste poging, zonder diagnostische toetsen',
    );
    expect(tekst(nu.querySelector('.xo-ow__rest'))).toMatch(
      /^1 toets heeft geen onderwerpen en telt hier niet mee: \S+02 zonder\.$/,
    );
    store.exams = {};
    const alle = await tab(best, 'bovenbouw');
    expect(tekst(alle.querySelector('.xo-ow__uitleg'))).toMatch(
      /^Verdeelde punten · 2 toetsen uit 2 schooljaren/,
    );
    // The lists of a toets without onderwerpen are not read.
    expect(store.gelezen).not.toContain(`${NU} zonder`);
  });

  it('many without onderwerpen: only how many', async () => {
    const el = await tab([
      [NU, toets('a', RA), 4],
      ...[2, 3, 4, 5].map((n): [string, Exam, number] => [
        ...([NU, toets(`t${n}`, [], { volgnummer: 400 + n }), 1] as const),
      ]),
    ]);
    expect(tekst(el.querySelector('.xo-ow__rest'))).toBe(
      '4 toetsen hebben geen onderwerpen en tellen hier niet mee.',
    );
  });

  it('nothing to show: why', async () => {
    expect(tekst(await tab([[TOEN, toets('a', RA), 4]]))).toBe(
      'Geen toetsen met scores per vraag in 2025-2026.',
    );
    expect(tekst(await tab([[NU, toets('b', []), 4]]))).toContain('nog geen onderwerpen. Kies ze');
    store.exams = {};
    expect(tekst(await tab([[NU, toets('c', RA), null]]))).toBe(
      'Nog geen resultaten per onderwerp voor deze leerling in 2025-2026.',
    );
    store.compleet = false;
    expect(tekst(await tab([[NU, toets('d', RA), 4]]))).toContain('kon niet worden gelezen');
  });

  it('an unknown onderwerp has a heading of its own', async () => {
    const el = await tab([[NU, toets('a', [...RA, 'weg']), 2]]);
    expect(koppen(el)).toEqual(['C1 Afgeleide', 'Niet in de lijst']);
    expect(rijen(el)[1]).toBe('Onbekend onderwerp 50% 1 / 2 p 1 vraag');
  });
});

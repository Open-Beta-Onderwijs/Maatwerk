// SPDX-License-Identifier: AGPL-3.0-or-later

// Reviews of the steps M5.8 and M5.9: the tab Opdrachten reads the lists once until one of them changes (m4), and
// the two copies to another sectie agree on what stays (m2).

import { expect, it } from 'vitest';
import { TEST_SCHOOL } from '../test-school';
import { openStore } from '../store-session';

const lijst = (naam: string) => ({
  id: '1023_havo',
  vak: '1023',
  schoolsoorten: ['Havo'],
  domeinen: [{ id: 'dom', naam: 'Practicum' }],
  onderwerpen: [{ id: 'ow', onder: 'dom', naam }],
});
const files = Object.fromEntries(
  Object.entries({
    'school.json': { ...TEST_SCHOOL, minAppVersion: '1.5.0' },
    'eindtermen/1023_havo.json': lijst('Meten'),
  }).map(([rel, data]) => [rel, JSON.stringify(data)]),
);
const o = { id: 'opdracht_1', vakken: ['1023'], onderwerpen: ['ow'] };

it('reads the lists again after a change of a list, not after another save', async () => {
  const { Store, api } = await openStore({ files });
  const { opdrachtLijsten } = await import('../../src/screens/opdrachten/lijsten');
  const { applyExternalChange } = await import('../../src/store/external');
  const reads = () => api.calls.filter(([m]) => m === 'eindtermenLijst').length;
  const naam = async () =>
    (await opdrachtLijsten([o]))!.onderwerpen.koppelingen(['ow']).map((k) => k.naam);
  expect(await naam()).toEqual(['Meten']);
  const een = reads();
  expect(een).toBeGreaterThan(0);

  const g = Store.generation!();
  await applyExternalChange({ relPath: 'instellingen.json', kind: 'changed', meta: null });
  expect(Store.generation!()).toBeGreaterThan(g);
  await naam();
  expect(reads()).toBe(een);

  const rel = 'eindtermen/1023_havo.json';
  api.externalWrite(rel, lijst('Meten en schatten') as never);
  await applyExternalChange({ relPath: rel, kind: 'changed', meta: null });
  expect(await naam()).toEqual(['Meten en schatten']);
});

it('keeps the catalogue of the vakcode, also of a schoolsoort that the school does not have', async () => {
  const havo = { ...TEST_SCHOOL.vakken!['1023']!, schoolsoorten: ['Havo'] };
  const school = { ...TEST_SCHOOL, vakken: { ...TEST_SCHOOL.vakken, 1023: havo } };
  const { Store, api } = await openStore({
    files: { ...files, 'school.json': JSON.stringify(school) },
  });
  const vraag = { vak: '1023', schoolsoort: 'Vwo', schooljaar: '2025-2026' };
  const vwo = (await api.eindtermenCatalogus(vraag)).programmas[0]!.domeinen[0]!.id;
  const ids = (await Store.catalogusIds!(['1023'], '2025-2026')) as Set<string>;
  expect(ids.has(vwo)).toBe(true);
});

// Review M5.9 m4.
it('the results per onderwerp do not need the leerlijn', async () => {
  const { api } = await openStore({ files });
  const { laadExamOnderwerpen } = await import('../../src/modals/exam-overview/onderwerpen');
  api.leerlijnLijst = () => Promise.reject(new Error('leerlijn kapot'));
  const vragen = [{ id: 'q1', max_points: 1, onderwerpen: ['ow'] }];
  const toets = { id: 't', subject: 'nat', vakken: ['1023'], jaarlaag: '3', schoolsoort: ['Havo'] };
  const stand = await laadExamOnderwerpen({ ...toets, questions: vragen } as never, '2025-2026');
  expect(stand.fouten).toEqual([]);
  expect(stand.compleet).toBe(true);
  expect(stand.onderwerpen.koppelingen(['ow']).map((k) => k.naam)).toEqual(['Meten']);
});

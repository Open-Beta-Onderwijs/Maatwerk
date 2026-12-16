// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 1.0 m11: a colleague's change whose file cannot be read now (OneDrive still syncing) is
// not a deleted file: the cache keeps the last known version and the next load reads it again.

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockApi } from '../bridge/mock/mock-api';
import type { Json } from '../bridge/api';

const YEAR = '2025-2026';
const FILES: Record<string, Json> = {
  'config.json': { activeYear: YEAR },
  'school.json': { naam: 'School' },
  'gebruikers/gebr-a.json': { id: 'gebr-a', achternaam: 'Aap', vakken: ['nat'] },
  [`${YEAR}/students-${YEAR}.json`]: { students: [{ id: '900001', achternaam: 'Vos' }] },
  [`${YEAR}/exams/t1.json`]: { id: 't1', subject: 'nat', title: 'Krachten', questions: [] },
  [`${YEAR}/groups/g1.json`]: { id: 'g1', subject: 'nat', name: '4nat1', student_ids: [] },
  [`${YEAR}/scores/nat/900001.json`]: { student_id: '900001', scores: { t1: { q1: 1 } } },
  'observaties/o1.json': { id: 'o1', subjects: ['nat'], naam: 'Eenheden' },
  'rubrics/r1.json': { id: 'r1', subject: 'nat', naam: 'Verslag', categories: [] },
  'opdrachten/opdracht_1/opdracht.json': { id: 'opdracht_1', vakken: ['nat'], naam: 'Remweg' },
};

type Store = (typeof import('./index'))['Store'];
let Store: Store;
let mock: MockApi;

beforeAll(async () => {
  await import('./index');
}, 30_000);

beforeEach(async () => {
  vi.resetModules();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const files = Object.entries(FILES).map(([p, v]) => [p, { text: JSON.stringify(v) }]);
  mock = new MockApi({ files: Object.fromEntries(files), dirs: [] });
  await mock.setFirstPin('gebr-a', '12345', 'docent:nat');
  vi.stubGlobal('window', { maatwerk: mock });
  ({ Store } = await import('./index'));
  await Store.preload();
  await Store.loadUsers();
  await Store.initSubject('nat');
  await Store.getOpdrachten();
  await Store.getStudentScores('900001', YEAR, 'nat');
});

const named = (list: readonly unknown[]) => (list[0] as { naam?: unknown } | undefined)?.naam;

/** Per file: what a colleague changes, the sync getter of the screens, and the next load. */
const CASES: [string, object, () => unknown, () => Promise<unknown>][] = [
  ['school.json', { naam: 'Nieuw' }, () => Store.getSchoolSync().naam, () => Store.loadSchool()],
  [
    `${YEAR}/students-${YEAR}.json`,
    { students: [{ id: '900001', achternaam: 'Nieuw' }] },
    () => Store.getStudentsSync(YEAR)[0]?.achternaam,
    () => Store.getStudents(YEAR),
  ],
  [
    `${YEAR}/exams/t1.json`,
    { id: 't1', subject: 'nat', title: 'Nieuw', questions: [] },
    () => Store.getExamsSync(YEAR, 'nat')[0]?.title,
    () => Store.getExams(YEAR, 'nat'),
  ],
  [
    `${YEAR}/groups/g1.json`,
    { id: 'g1', subject: 'nat', name: 'Nieuw', student_ids: [] },
    () => Store.getGroupsSync(YEAR, 'nat')[0]?.name,
    () => Store.getGroups(YEAR, 'nat'),
  ],
  [
    'gebruikers/gebr-a.json',
    { id: 'gebr-a', achternaam: 'Nieuw', vakken: ['nat'] },
    () => Store.getUsersSync()?.[0]?.achternaam,
    () => Store.loadUsers(),
  ],
  [
    'observaties/o1.json',
    { id: 'o1', subjects: ['nat'], naam: 'Nieuw' },
    () => named(Store.getObservatiesSync('nat')),
    () => Store.getObservaties('nat'),
  ],
  [
    'rubrics/r1.json',
    { id: 'r1', subject: 'nat', naam: 'Nieuw', categories: [] },
    () => named(Store.getRubricsSync('nat')),
    () => Store.getRubrics('nat'),
  ],
  [
    'opdrachten/opdracht_1/opdracht.json',
    { id: 'opdracht_1', vakken: ['nat'], naam: 'Nieuw' },
    () => named(Store.getOpdrachtenSync()),
    () => Store.getOpdrachten(),
  ],
];

describe('a changed file that cannot be read now (review 1.0 m11)', () => {
  it.each(CASES)('%s stays as it was and is read again', async (relPath, next, shown, load) => {
    const before = shown();
    expect(before).toBeTruthy();
    mock.externalWrite(relPath, next as Json);
    mock.fail('readJson', relPath);
    const ev = await Store.applyExternalChange({ relPath, kind: 'changed', meta: null });
    expect(shown()).toBe(before);
    expect(ev.after).toEqual(ev.before);

    // Still not readable at the next load: nothing is lost.
    await load();
    expect(shown()).toBe(before);

    mock.clearFaults();
    await load();
    expect(shown()).toBe('Nieuw');
  });

  it('a score file: the next read takes the new version', async () => {
    const relPath = `${YEAR}/scores/nat/900001.json`;
    const q1 = async () =>
      (await Store.getStudentScores('900001', YEAR, 'nat')).scores?.t1?.q1 as unknown;
    mock.externalWrite(relPath, { student_id: '900001', scores: { t1: { q1: 2 } } });
    mock.fail('readJson', relPath);
    await Store.applyExternalChange({ relPath, kind: 'changed', meta: null });
    expect(await q1()).toBe(1);
    mock.clearFaults();
    expect(await q1()).toBe(2);
  });

  it('a deleted file goes, and a file gone after the event too', async () => {
    const t1 = `${YEAR}/exams/t1.json`;
    mock.externalDelete(t1);
    await Store.applyExternalChange({ relPath: t1, kind: 'changed', meta: null });
    expect(Store.getExamsSync(YEAR, 'nat')).toEqual([]);
    const g1 = `${YEAR}/groups/g1.json`;
    mock.fail('readJson', g1);
    await Store.applyExternalChange({ relPath: g1, kind: 'deleted', meta: null });
    expect(Store.getGroupsSync(YEAR, 'nat')).toEqual([]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { TEST_SCHOOL } from '../../../tests/test-school';
import { lockGuard, type LockFiles } from './mock-locks';

// The cases of maatwerk-core `locks::tests` (students, groups, exams, observaties).
const Y = '2025-2026';

function files(map: Record<string, unknown>): LockFiles {
  return {
    json: (rel) => (rel in map ? map[rel] : null),
    dir: (d) =>
      Object.entries(map)
        .filter(([rel]) => rel.startsWith(`${d}/`) && !rel.slice(d.length + 1).includes('/'))
        .map(([rel, data]) => ({ name: rel.slice(d.length + 1), data })),
    folders: (d) => [
      ...new Set(
        Object.keys(map)
          .filter((rel) => rel.startsWith(`${d}/`) && rel.slice(d.length + 1).includes('/'))
          .map((rel) => rel.slice(d.length + 1).split('/')[0]!),
      ),
    ],
    years: () => [Y],
    opdrachten: () =>
      Object.entries(map)
        .filter(([rel]) => /^opdrachten\/[^/]+\/opdracht\.json$/.test(rel))
        .map(([, v]) => v),
  };
}

/** With the vakken of the school. */
const school = { 'school.json': TEST_SCHOOL };

const scored = { scores: { e1: { q1: 'N' } } };

describe('lockGuard: students and groups (2.1, 2.2)', () => {
  const studentsRel = `${Y}/students-${Y}.json`;
  const two = { students: [{ id: '1' }, { id: '2' }] };
  it('refuses removing a student with data or in a group', () => {
    const f = files({
      [studentsRel]: two,
      [`${Y}/scores/nat/1.json`]: scored,
      [`${Y}/groups/g.json`]: { student_ids: ['2'] },
    });
    expect(lockGuard(f, studentsRel, { students: [{ id: '2' }] })).toMatch(/Leerling 1 .*scores/);
    expect(lockGuard(f, studentsRel, { students: [{ id: '1' }] })).toMatch(/Leerling 2 .*groep/);
    expect(lockGuard(f, studentsRel, two)).toBeNull();
    expect(lockGuard(f, studentsRel, null)).toMatch(/leerlingenbestand/);
  });

  it('a group with students keeps name, jaarlaag, schoolsoort, vak and is not deleted', () => {
    const rel = `${Y}/groups/g.json`;
    const g = {
      name: '3a',
      jaarlaag: '3',
      schoolsoort: ['Havo'],
      subject: 'nat',
      student_ids: ['1'],
    };
    const f = files({ [rel]: g });
    expect(lockGuard(f, rel, { ...g, jaarlaag: 3 })).toBeNull(); // "3" and 3 are the same
    expect(lockGuard(f, rel, { ...g, docenten: ['x'] })).toBeNull();
    expect(lockGuard(f, rel, { ...g, name: '3b' })).toMatch(/naam ligt vast/);
    // Emptied in the same write (the CSV import, D34): free.
    expect(lockGuard(f, rel, { ...g, name: '3b', student_ids: [] })).toBeNull();
    expect(lockGuard(f, rel, null)).toMatch(/1 leerling\(en\)/);
    expect(lockGuard(files({ [rel]: { ...g, student_ids: [] } }), rel, null)).toBeNull();
  });

  it('no student gets both vakken of a combination (M3 decision 109)', () => {
    const g = (vak: string | undefined, ids: string[]) => ({
      ...{ name: 'g', jaarlaag: '5', schoolsoort: ['Vwo'], subject: 'wi', vak },
      student_ids: ids,
    });
    const [a, c] = [`${Y}/groups/a.json`, `${Y}/groups/c.json`];
    const students = { students: [{ id: '1', voornaam: 'Jan', achternaam: 'Bos' }] };
    const all = { ...school, [studentsRel]: students, [a]: g('1024', ['1']), [c]: g('1026', []) };
    expect(lockGuard(files(all), c, g('1026', ['1']))).toMatch(
      /^Wiskunde A en Wiskunde C zijn gecombineerd: .* voor Jan Bos \(1\)\. Wijzig de groepen/,
    );
    expect(lockGuard(files(all), c, g('1025', ['1']))).toBeNull();
    const unknown = files({ ...all, [c]: g(undefined, ['1']) });
    expect(lockGuard(unknown, c, g('1026', ['1']))).toMatch(/zijn gecombineerd/);
    // In both already: nothing else is refused.
    const both = files({ ...all, [c]: g('1026', ['1']) });
    expect(lockGuard(both, c, g('1026', ['1', '2']))).toBeNull();
    expect(lockGuard(both, a, g('1024', []))).toBeNull();
  });
});

describe('lockGuard: exams (2.3, 2.4)', () => {
  const rel = `${Y}/exams/e1.json`;
  const exam = { id: 'e1', subject: 'nat', questions: [{ id: 'q1' }, { id: 'q2' }] };
  it('an exam with data or attempts is not deleted; its questions stay', () => {
    const f = files({ [rel]: exam, [`${Y}/scores/nat/1.json`]: scored });
    expect(lockGuard(f, rel, null)).toMatch(/scores ingevoerd/);
    expect(lockGuard(f, rel, { ...exam, questions: [{ id: 'q1' }] })).toMatch(/vraag/);
    expect(lockGuard(f, rel, { ...exam, title: 'x' })).toBeNull();
    const withResit = files({
      [rel]: exam,
      [`${Y}/exams/e1h.json`]: { id: 'e1h', parent_id: 'e1' },
    });
    expect(lockGuard(withResit, rel, null)).toMatch(/herkansingen/);
    expect(lockGuard(files({ [rel]: exam }), rel, null)).toBeNull();
  });

  it("a PO's scope stays once its family has data (decision 8)", () => {
    const po = { id: 'e1', kind: 'po', subject: 'nat', jaarlaag: '3', rubric_id: 'r1' };
    const f = files({
      [rel]: po,
      [`${Y}/exams/e1h.json`]: { id: 'e1h', parent_id: 'e1' },
      [`${Y}/scores/nat/1.json`]: { po: { e1h: { groupLines: [1] } } },
    });
    expect(lockGuard(f, rel, { ...po, jaarlaag: '4' })).toMatch(/jaarlaag ligt vast/);
    expect(lockGuard(f, rel, { ...po, title: 'PO' })).toBeNull();
    expect(lockGuard(files({ [rel]: po }), rel, { ...po, jaarlaag: '4' })).toBeNull();
  });
});

describe('lockGuard: observaties (2.6, decisions 12, 13)', () => {
  const rel = 'observaties/o1.json';
  const obs = {
    id: 'o1',
    jaarlagen: ['3', '4'],
    schoolsoort: ['Havo', 'Vwo'],
    subjects: ['1023', '1024', '1025'],
  };
  const test = {
    id: 'e1',
    title: 'Toets 1',
    jaarlaag: '3',
    schoolsoort: ['Havo'],
    subject: 'nat',
    obs_ids: ['o1'],
  };
  it('a linked observatie is not deleted; the reason names the links', () => {
    expect(lockGuard(files({ [rel]: obs }), rel, null)).toBeNull();
    const f = files({
      [rel]: obs,
      'opdrachten/op/opdracht.json': { naam: 'Breuken', observaties: ['o1'] },
    });
    expect(lockGuard(f, rel, null)).toMatch(/opdracht Breuken/);
    expect(lockGuard(files({ [rel]: obs, [`${Y}/exams/e1.json`]: test }), rel, null)).toMatch(
      /toets Toets 1 \(2025-2026\)/,
    );
  });

  it('what a linked test uses stays; the rest is free', () => {
    const f = files({
      ...school,
      [rel]: obs,
      [`${Y}/exams/e1.json`]: test,
      [`${Y}/exams/e2.json`]: { ...test, id: 'e2', subject: 'wi' },
    });
    expect(lockGuard(f, rel, { ...obs, jaarlagen: ['4'] })).toMatch(/jaarlaag 3/);
    expect(lockGuard(f, rel, { ...obs, schoolsoort: ['Vwo'] })).toMatch(/Havo/);
    expect(lockGuard(f, rel, { ...obs, subjects: ['1024', '1025'] })).toMatch(/vak Natuurkunde/);
    expect(lockGuard(f, rel, { ...obs, subjects: ['1023', '1024'] })).toBeNull();
    expect(lockGuard(f, rel, { ...obs, subjects: ['1023'] })).toMatch(/vak Wiskunde/);
    expect(lockGuard(f, rel, { ...obs, jaarlagen: ['3'], schoolsoort: [] })).toBeNull();
  });
});

// Decision 188, M3 decision 58: as `locks::tests` on the vakken of an exam and its observaties.
describe('lockGuard: vakken', () => {
  const rel = (id: string) => `${Y}/exams/${id}.json`;
  const wi = (id: string, vakken: string[], extra: Record<string, unknown> = {}) => ({
    id,
    subject: 'wi',
    jaarlaag: '5',
    questions: [{ id: 'q1' }],
    vakken,
    ...extra,
  });
  const base = {
    ...school,
    [`${Y}/groups/ga.json`]: { subject: 'wi', vak: '1024', student_ids: ['101'] },
    [`${Y}/groups/gc.json`]: { subject: 'wi', vak: '1026', student_ids: ['201'] },
    [`${Y}/scores/wi/101.json`]: { scores: { w1: { q1: 1 } } },
  };

  it('adds freely; removes only a vak without scores, the family counted', () => {
    const f = files({ ...base, [rel('w1')]: wi('w1', ['1024', '1026']) });
    expect(lockGuard(f, rel('w1'), wi('w1', ['1024', '1025', '1026']))).toBeNull();
    expect(lockGuard(f, rel('w1'), wi('w1', ['1024']))).toBeNull();
    expect(lockGuard(f, rel('w1'), wi('w1', ['1026']))).toMatch(/leerlingen van Wiskunde A/);
    const h = files({
      ...base,
      [rel('w1')]: wi('w1', ['1024', '1026']),
      [rel('w1h')]: wi('w1h', ['1024', '1026'], { parent_id: 'w1' }),
      [`${Y}/scores/wi/201.json`]: { scores: { w1h: { q1: 1 } } },
    });
    expect(lockGuard(h, rel('w1'), wi('w1', ['1024']))).toMatch(/leerlingen van Wiskunde C/);
  });

  it('writes an exam only with vakken of its own sectie', () => {
    const f = files(school);
    expect(lockGuard(f, rel('n'), wi('n', []))).toMatch(/minstens één vak/);
    expect(lockGuard(f, rel('n'), wi('n', ['1023']))).toMatch(/sectie nat, niet bij wi/);
    expect(lockGuard(f, rel('n'), wi('n', ['9999']))).toMatch(/hoort bij geen sectie/);
    expect(lockGuard(f, rel('n'), wi('n', ['x-wisob'], { jaarlaag: '2' }))).toBeNull();
    // A school without vakken yet: not checked.
    expect(lockGuard(files({}), rel('n'), wi('n', []))).toBeNull();
  });

  it('a group with students keeps its vak; an unknown one may be filled in (M3 decision 63)', () => {
    const g = `${Y}/groups/ga.json`;
    const group = { subject: 'wi', student_ids: ['101'] };
    const known = files({ ...school, [g]: { ...group, vak: '1024' } });
    expect(lockGuard(known, g, { ...group, vak: '1025' })).toMatch(/vak ligt vast/);
    expect(lockGuard(files({ ...school, [g]: group }), g, { ...group, vak: '1025' })).toBeNull();
  });

  it('keeps an observatie on one of the vakken of a linked test', () => {
    const obsRel = 'observaties/o1.json';
    const f = files({
      ...school,
      [obsRel]: { id: 'o1', subjects: ['1024', '1026', '1027'] },
      [rel('t')]: { ...wi('t', ['1024', '1026']), obs_ids: ['o1'] },
    });
    expect(lockGuard(f, obsRel, { id: 'o1', subjects: ['1026', '1027'] })).toBeNull();
    expect(lockGuard(f, obsRel, { id: 'o1', subjects: ['1027'] })).toMatch(
      /vak Wiskunde A\/Wiskunde C/,
    );
  });
});

// M3 decisions 47, 62: as `locks::tests` on the groups of an exam.
describe('lockGuard: groepen', () => {
  const rel = `${Y}/exams/w1.json`;
  const scoredW1 = { scores: { w1: { q1: 1 } } };
  const exam = (groepen: string[], extra: Record<string, unknown> = {}) => ({
    id: 'w1',
    subject: 'wi',
    jaarlaag: '5',
    schoolsoort: ['Havo'],
    vakken: ['1024'],
    questions: [],
    groepen,
    ...extra,
  });
  const group = (id: string, soort: string, vak: string | null, jaarlaag: string, s: string) => ({
    [`${Y}/groups/${id}.json`]: {
      id,
      name: id,
      subject: 'wi',
      vak,
      jaarlaag,
      schoolsoort: [soort],
      student_ids: [s],
    },
  });
  const groups = {
    ...school,
    ...group('ga1', 'Havo', '1024', '5', '101'),
    ...group('ga2', 'Havo', '1024', '5', '102'),
    ...group('gb', 'Havo', '1025', '5', '103'),
    ...group('gv', 'Vwo', '1024', '5', '104'),
    ...group('g4', 'Havo', '1024', '4', '105'),
    ...group('gx', 'Havo', null, '5', '106'),
  };

  it('a group with scores stays, another may go, one remains', () => {
    expect(lockGuard(files(groups), rel, exam([]))).toMatch(/minstens één groep/);
    const scores = { [`${Y}/scores/wi/101.json`]: scoredW1 };
    const f = files({ ...groups, ...scores, [rel]: exam(['ga1', 'ga2']) });
    expect(lockGuard(f, rel, exam(['ga2']))).toMatch(/Groep ga1 heeft al scores/);
    expect(lockGuard(f, rel, exam(['ga1']))).toBeNull();
    expect(lockGuard(f, rel, exam(['ga2', 'ga1']))).toBeNull();
    // An exam that named none had every matching group (M3 decision 78).
    const none = exam([], { groepen: undefined });
    const g = files({ ...groups, ...scores, [rel]: none });
    expect(lockGuard(g, rel, exam(['ga2']))).toMatch(/Groep ga1/);
    expect(lockGuard(g, rel, none)).toBeNull();
  });

  it('takes only groups that fit, of one category', () => {
    for (const id of ['gb', 'gv', 'g4', 'nee'])
      expect(lockGuard(files(groups), rel, exam(['ga1', id]))).toMatch(`Groep ${id} past niet`);
    expect(lockGuard(files(groups), rel, exam(['ga1', 'gx']))).toBeNull();
    const both = exam(['ga1', 'gv'], { schoolsoort: ['Havo', 'Vwo'] });
    expect(lockGuard(files(groups), rel, both)).toMatch(/één categorie/);
    const ab = exam(['ga1', 'gb'], { vakken: ['1024', '1025'] });
    expect(lockGuard(files(groups), rel, ab)).toMatch(/één categorie/);
  });

  it('an exam that had no groups stays savable; whoever is in a projectgroep keeps a group', () => {
    const f = files({ ...groups, [rel]: exam([]) });
    expect(lockGuard(f, rel, exam([], { title: 'x' }))).toBeNull();
    const po = (groepen: string[], ids: string[]) =>
      exam(groepen, { kind: 'po', projectgroepen: [{ id: 'p', student_ids: ids }] });
    const p = files({ ...groups, [rel]: po(['ga1', 'ga2'], ['101', '102']) });
    expect(lockGuard(p, rel, po(['ga1'], ['101', '102']))).toMatch(/ga2 zitten nog in/);
    expect(lockGuard(p, rel, po(['ga1'], ['101']))).toBeNull();
    // The same for a new PO, not for a herkansing (its groups are those of its original).
    const fresh = files(groups);
    expect(lockGuard(fresh, rel, po(['ga1'], ['101', '102']))).toMatch(/ga2 zitten nog in/);
    expect(lockGuard(fresh, rel, po(['ga1'], ['101', '105']))).toBeNull();
    const resit = { ...po(['ga1'], ['101', '102']), id: 'w1h', parent_id: 'w1' };
    const q = files({ ...groups, [rel]: po(['ga1'], ['101']) });
    expect(lockGuard(q, `${Y}/exams/w1h.json`, resit)).toBeNull();
  });

  it('a herkansing takes the groups of its original as they are (review M3.4 M3)', () => {
    for (const original of [
      exam(['ga1', 'weg']),
      exam(['ga1', 'gb']),
      exam(['ga1', 'gv'], { schoolsoort: ['Havo', 'Vwo'] }),
    ]) {
      const f = files({ ...groups, [rel]: original });
      const resit = { ...original, id: 'w1h', parent_id: 'w1' };
      expect(lockGuard(f, `${Y}/exams/w1h.json`, resit)).toBeNull();
      const other = { ...resit, groepen: ['ga1', 'g4'] };
      expect(lockGuard(f, `${Y}/exams/w1h.json`, other)).toMatch(/Groep g4 past niet/);
    }
  });

  it('an exam that moves does not keep a group that fitted it (review M3.4 m2)', () => {
    const f = files({ ...groups, [rel]: exam(['ga1', 'weg']) });
    expect(lockGuard(f, rel, exam(['ga1', 'weg'], { jaarlaag: '4' }))).toMatch(
      /Groep ga1 past niet/,
    );
    expect(lockGuard(f, rel, exam(['g4', 'weg'], { jaarlaag: '4' }))).toBeNull();
  });
});

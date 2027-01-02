// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { currentSchoolYear } from '../../domain/ids';
import type { VakSchool } from '../../domain/vakken';
import { TEST_SCHOOL } from '../../../tests/test-school';
import type { LockFiles } from './mock-locks';
import {
  guardSchool,
  instellingProblem,
  renumberDraft,
  schoolUsage,
  vakCatalogue,
} from './mock-school';

// The cases of maatwerk-core `locks::school`, `renumber` and `vakken::catalogue`.
const Y = '2025-2026';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function school(change: (s: VakSchool) => void = () => {}): VakSchool {
  const s = copy(TEST_SCHOOL);
  s.secties!.wi!.combinaties = { schoolsoorten: [], vakken: [] };
  s.secties!.leeg = { naam: 'Leeg', vakken: [] };
  change(s);
  return s;
}

function files(map: Record<string, unknown>): LockFiles {
  const all: Record<string, unknown> = { 'school.json': school(), ...map };
  const under = (d: string) =>
    Object.entries(all).flatMap(([rel, data]) =>
      rel.startsWith(`${d}/`) ? [{ name: rel.slice(d.length + 1), data }] : [],
    );
  return {
    json: (rel) => all[rel] ?? null,
    dir: (d) => under(d).filter((f) => !f.name.includes('/')),
    folders: (d) => [
      ...new Set(under(d).flatMap((f) => (f.name.includes('/') ? [f.name.split('/')[0]!] : []))),
    ],
    years: () => ['2024-2025', Y],
    opdrachten: () => under('opdrachten').map((f) => f.data),
  };
}

const exam = (id: string, soort: string, nr: number, more: object = {}) => ({
  id,
  title: `Toets ${id}`,
  subject: 'wi',
  jaarlaag: '4',
  schoolsoort: [soort],
  vakken: ['1024'],
  volgnummer: nr,
  groepen: [],
  ...more,
});

const combined = (s: VakSchool) => {
  s.secties!.wi!.combinaties = { schoolsoorten: [['Vwo', 'Gymnasium']], vakken: [] };
};

describe('the vak catalogue', () => {
  it('has the rows of the core', () => {
    const c = vakCatalogue();
    const row = (list: typeof c.havoVwo, code: string) => list.find((v) => v.code === code)!;
    expect(row(c.havoVwo, '1018')).toMatchObject({
      schoolsoorten: ['Havo', 'Vwo', 'Gymnasium'],
      vanaf: null,
      laatsteExamenjaar: null,
      extra: false,
    });
    expect(row(c.havoVwo, '1010').laatsteExamenjaar).toBe(2018);
    expect(row(c.havoVwo, '1169').extra).toBe(true);
    expect(row(c.vmbo, '0191').schoolsoorten).toContain('Vmbo-tl');
    expect(c.nietCombineerbaar).toHaveLength(3);
  });
});

describe('instellingProblem', () => {
  it('refuses a new bad value and leaves an old one', () => {
    const change = (f: (s: Record<string, unknown>) => void) =>
      school((s) => f(s as unknown as Record<string, unknown>));
    const of = (next: unknown, old: unknown = school()) =>
      instellingProblem(files({ 'school.json': old }), next);
    const six = change((s) => (s.periodes = 6));
    for (const n of [1, 2, 4]) expect(of(change((s) => (s.periodes = n)))).toBeNull();
    expect(of(six)).toMatch(/^Het aantal periodes/);
    expect(of(six, six)).toBeNull();
    expect(of(change((s) => (s.secties = { wi: { onderwerpTelling: 'half' } })))).toBe(
      'Sectie wi: onbekende onderwerptelling "half"',
    );
    const taxonomie = (t: unknown) => change((s) => (s.secties = { wi: { taxonomie: t } }));
    expect(of(taxonomie({ 1024: 'obit', 1026: 'geen' }))).toBeNull();
    expect(of(taxonomie({ 1024: 'rtti' }))).toBe(
      'Sectie wi: onbekende taxonomie "rtti" voor vak 1024',
    );
    expect(of(taxonomie('obit'))).toBe('Sectie wi: "taxonomie" is geen object');
    expect(of(change((s) => (s.vakken = { ['x-' + 'a'.repeat(39)]: {} })))).toMatch(/te lang/);
  });
});

describe('guardSchool', () => {
  it('keeps a vak in use in its sectie and a sectie that something hangs on', () => {
    const f = files({ [`${Y}/groups/g.json`]: { id: 'g', subject: 'wi', vak: '1024' } });
    const moved = school((s) => {
      s.secties!.wi!.vakken = s.secties!.wi!.vakken!.filter((v) => v !== '1024');
      s.secties!.leeg!.vakken = ['1024'];
    });
    expect(guardSchool(f, moved)).toMatch(/1 groep\) en kan niet naar een andere sectie/);
    const gone = school((s) => void delete s.secties!.leeg);
    expect(guardSchool(f, gone)).toBeNull();
    const used = files({ 'gebruikers/u.json': { id: 'u', vakken: ['leeg'] } });
    expect(guardSchool(used, gone)).toMatch(/gebruikers die ervoor inloggen/);
    expect(schoolUsage(used).secties.leeg?.gebruikers).toBe(1);
  });

  it('keeps an own vak with an uitleg under its code (M3 decision 96)', () => {
    const rel = 'templates/rtti/x-wisob_1.json';
    const gone = school((s) => {
      delete s.vakken!['x-wisob'];
      s.secties!.wi!.vakken = s.secties!.wi!.vakken!.filter((v) => v !== 'x-wisob');
    });
    const full = files({ [rel]: { uitleg: { R: '' }, leeradvies: { R: { laag: 'Oefenen' } } } });
    expect(guardSchool(full, gone)).toMatch(/heeft nog uitleg of leeradvies \(klas 1\)/);
    expect(guardSchool(full, gone)).not.toMatch(/jaarlaag/);
    // Review M3.4 m1: Instellingen has no tab for a jaarlaag the vak does not have; say so.
    const lost = files({ 'templates/rtti/x-wisob_6.json': { uitleg: { R: 'Leren' } } });
    expect(guardSchool(lost, gone)).toMatch(
      /Voor klas 6 moet het vak eerst weer die jaarlaag krijgen\./,
    );
    expect(schoolUsage(full).vakken['x-wisob']?.uitleg).toEqual(['1']);
    const empty = files({ [rel]: { uitleg: { R: ' ' }, grenswaarden: { R: { laag_midden: 4 } } } });
    expect(guardSchool(empty, gone)).toBeNull();
    const elsewhere = school((s) => {
      s.secties!.wi!.vakken = s.secties!.wi!.vakken!.filter((v) => v !== 'x-wisob');
      s.secties!.leeg!.vakken = ['x-wisob'];
    });
    expect(guardSchool(full, elsewhere)).toBeNull();
  });

  it('keeps a vak with onderwerpen or a leerlijn under its code (M5 decision 113)', () => {
    const f = files({
      'eindtermen/1024_vwo.json': { onderwerpen: [{ id: 'ow-1' }], domeinen: [] },
      'leerlijn/1024_vwo_x.json': { hoofdstukken: [{ id: 'hs-1', periodes: [3, 4] }] },
    });
    const elsewhere = school((s) => {
      s.secties!.wi!.vakken = s.secties!.wi!.vakken!.filter((v) => v !== '1024');
      s.secties!.leeg!.vakken = ['1024'];
    });
    expect(guardSchool(f, elsewhere)).toBeNull();
    const gone = school((s) => {
      delete s.vakken!['1024'];
      s.secties!.wi!.vakken = s.secties!.wi!.vakken!.filter((v) => v !== '1024');
    });
    expect(guardSchool(f, gone)).toMatch(/doorlopende leerlijn .*Naar een andere sectie kan wel/);
    const used = schoolUsage(f);
    expect(used.vakken['1024']).toMatchObject({ onderwerpen: 1, hoofdstukken: 1 });
    expect(used.periodes).toEqual({ 4: { toetsen: 0, po: 0, eerder: 0, hoofdstukken: 1 } });
  });

  /** M5 decision 134; the core's tests are the spec. */
  it('keeps a periode with a toets or PO of this school year or later', () => {
    const now = currentSchoolYear();
    const periodes = (n: number) => school((s) => Object.assign(s, { periodes: n }));
    const f = files({
      [`${now}/exams/a.json`]: exam('a', 'Vwo', 401, { periode: '3' }),
      [`${now}/exams/p.json`]: exam('p', 'Vwo', 402, { periode: 3, kind: 'po' }),
      '2024-2025/exams/o.json': exam('o', 'Vwo', 401, { periode: 5 }),
      'leerlijn/1024_vwo_x.json': { hoofdstukken: [{ id: 'hs-1', periodes: [5] }] },
    });
    expect(guardSchool(f, periodes(3))).toBeNull();
    expect(guardSchool(f, periodes(2))).toContain('naar 2: ');
    expect(guardSchool(f, periodes(2))).toContain('(periode 3: 1 toets en 1 PO)');
    expect(schoolUsage(f).periodes).toEqual({
      3: { toetsen: 1, po: 1, eerder: 0, hoofdstukken: 0 },
      5: { toetsen: 0, po: 0, eerder: 1, hoofdstukken: 1 },
    });
  });

  it('refuses a direct write that moves an exam to another category', () => {
    const f = files({ [`2024-2025/exams/v.json`]: exam('v', 'Vwo', 401) });
    expect(guardSchool(f, school(combined))).toMatch(/bevestig eerst de lijst/);
    expect(guardSchool(files({}), school(combined))).toBeNull();
  });

  it('does not combine vakken that a student takes both of this year (M3 decision 109)', () => {
    const group = (id: string, vak: string) => ({
      ...{ id, subject: 'wi', vak, jaarlaag: '5', schoolsoort: ['Vwo'], student_ids: ['7'] },
    });
    const now = currentSchoolYear();
    const inYear = (year: string) => ({
      ...files({
        [`${year}/groups/a.json`]: group('a', '1024'),
        [`${year}/groups/c.json`]: group('c', '1026'),
      }),
      years: () => [year],
    });
    const both = school((s) => {
      s.secties!.wi!.combinaties = { schoolsoorten: [], vakken: [['1024', '1026']] };
    });
    expect(guardSchool(inYear(now), both)).toBe(
      `Wiskunde A en Wiskunde C kunnen niet worden gecombineerd: Leerling 7 volgt in ${now} beide vakken. Wijzig eerst de groepen.`,
    );
    expect(guardSchool(inYear('2020-2021'), both)).toBeNull();
  });
});

describe('renumberDraft', () => {
  const clash = {
    [`${Y}/exams/v1.json`]: exam('v1', 'Vwo', 401, { periode: '1' }),
    [`${Y}/exams/v1h.json`]: exam('v1h', 'Vwo', 401, { parent_id: 'v1', description: 'H' }),
    [`${Y}/exams/v2.json`]: exam('v2', 'Vwo', 402, { periode: '2' }),
    [`${Y}/exams/g1.json`]: exam('g1', 'Gymnasium', 401, { periode: '1' }),
    [`2024-2025/exams/o.json`]: exam('o', 'Vwo', 401),
  };
  const draft = (f: LockFiles, next: unknown) => {
    const d = renumberDraft(f, next, Y, null);
    if (typeof d === 'string') throw new Error(d);
    return d;
  };

  it('numbers the merged category in the order of decision 68', () => {
    const { plan, writes } = draft(files(clash), school(combined));
    expect(plan.toetsen.map((t) => `${t.oud} -> ${t.nieuw}`)).toEqual([
      'G4A01 -> VG4A01',
      'V4A01 -> VG4A02',
      'V4A01-H -> VG4A02-H',
      'V4A02 -> VG4A03',
    ]);
    expect(plan.andereJaren).toBe(1);
    expect(writes.map(([rel]) => rel)).not.toContain('2024-2025/exams/o.json');
  });

  it('keeps the numbers when only the order of the vakken changes', () => {
    const both = (s: VakSchool) =>
      void (s.secties!.wi!.combinaties = { schoolsoorten: [], vakken: [['1024', '1026']] });
    const f = files({ ...clash, 'school.json': school(both) });
    const turned = school((s) => (both(s), void s.secties!.wi!.vakken!.reverse()));
    expect(guardSchool(f, turned)).toBeNull();
    expect(draft(f, turned).writes).toEqual([]);
  });

  it('has no list when only the category changes, or neither', () => {
    // Review M3.3 M1, M2.
    const f = files({ [`${Y}/exams/v1.json`]: exam('v1', 'Vwo', 401) });
    const vakken = school(
      (s) => void (s.secties!.wi!.combinaties = { schoolsoorten: [], vakken: [['1024', '1026']] }),
    );
    expect(guardSchool(f, vakken)).toMatch(/bevestig eerst de lijst/);
    const { plan, writes } = draft(f, vakken);
    expect([plan.toetsen, plan.andereJaren, writes]).toEqual([[], 0, []]);
    const unread: LockFiles = {
      ...f,
      years: () => {
        throw new Error('not needed');
      },
    };
    const role = school((s) => void Object.assign(s.secties!.wi!, { combinatiesBevestigd: true }));
    expect(draft(unread, role).plan.toetsen).toEqual([]);
  });

  it('finds the double numbers of an interrupted change', () => {
    const f = files({ ...clash, 'school.json': school(combined) });
    expect(draft(f, null).plan.toetsen).toHaveLength(3);
    expect(draft(files(clash), null).plan.toetsen).toEqual([]);
  });

  it('refuses to split a combination an exam shares', () => {
    const f = files({
      'school.json': school(combined),
      [`${Y}/groups/a.json`]: { id: 'a', subject: 'wi', vak: '1024', schoolsoort: ['Vwo'] },
      [`${Y}/groups/b.json`]: { id: 'b', subject: 'wi', vak: '1024', schoolsoort: ['Gymnasium'] },
      [`${Y}/exams/e.json`]: exam('e', 'Vwo', 401, { groepen: ['a', 'b'] }),
    });
    expect(renumberDraft(f, school(), Y, null)).toMatch(/samen gemaakt/);
  });
});

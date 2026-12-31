// SPDX-License-Identifier: AGPL-3.0-or-later

// The read rules and the other writes as the core has them (`maatwerk-core/src/rights/access/
// tests.rs`, docs/reference/rights.md). The mock backend uses these functions.

import { describe, expect, it } from 'vitest';
import { mayReadPath, otherWriteRefusal, pathKind } from './rights';

const nat = { userId: 'u1', role: 'docent:nat' };
const bestuur = { userId: 'u1', role: 'bestuur:nat' };
const admin = { userId: 'a', role: 'beheer' };
const gast = { userId: 'g', role: 'gast:wi' };

describe('pathKind (rights::kind_of)', () => {
  it('names every kind of file', () => {
    expect(pathKind('config.json').kind).toBe('config');
    expect(pathKind('Instellingen.json').kind).toBe('settings');
    expect(pathKind('afbeeldingen/u1.png')).toEqual({ kind: 'photo', stem: 'u1' });
    expect(pathKind('2025-2026/students-2025-2026.json').kind).toBe('students');
    expect(pathKind('2025-2026/groups/g.json').kind).toBe('group');
    expect(pathKind('2025-2026/exams/t.json').kind).toBe('exam');
    expect(pathKind('2025-2026/scores/bio/s.json')).toEqual({ kind: 'score', vak: 'bio' });
    expect(pathKind('templates/rtti/1025_4.json')).toEqual({ kind: 'rtti', vak: '1025' });
    expect(pathKind('opdrachten/o1/opdracht.json')).toEqual({
      kind: 'opdracht',
      id: 'o1',
      json: true,
    });
    expect(pathKind('opdrachten/o1/main.typ')).toEqual({ kind: 'opdracht', id: 'o1', json: false });
    expect(pathKind('berichten-gelezen/u1.json').kind).toBe('berichten');
    expect(pathKind('elders/x.json').kind).toBe('other');
  });
});

describe('mayReadPath (Access::may_read)', () => {
  it('reads config, school, users and photos without a login, nothing else', () => {
    for (const p of ['config.json', 'school.json', 'gebruikers/u1.json', 'afbeeldingen/logo.png'])
      expect(mayReadPath(null, p, null)).toBe(true);
    for (const p of ['observaties/o.json', '2025-2026/students-2025-2026.json'])
      expect(mayReadPath(null, p, null)).toBe(false);
  });

  it('reads exams, groups, rubrics, scores and RTTI of the login vak only', () => {
    expect(mayReadPath(nat, '2025-2026/exams/t.json', { subject: 'NAT' })).toBe(true);
    expect(mayReadPath(nat, '2025-2026/exams/t.json', { subject: 'bio' })).toBe(false);
    expect(mayReadPath(nat, 'rubrics/r.json', { subject: 'bio' })).toBe(false);
    expect(mayReadPath(nat, '2025-2026/scores/bio/s.json', null)).toBe(false);
    expect(mayReadPath(nat, 'templates/rtti/1023_3.json', null)).toBe(true);
    expect(mayReadPath(admin, '2025-2026/scores/bio/s.json', null)).toBe(true);
    expect(mayReadPath(nat, 'instellingen.json', null)).toBe(false);
    expect(mayReadPath(admin, 'instellingen.json', null)).toBe(true);
  });

  it('a gast reads only the opdrachten of its vak (every vak of the sectie)', () => {
    expect(mayReadPath(gast, 'opdrachten/o/opdracht.json', { vakken: ['1025'] })).toBe(true);
    expect(mayReadPath(gast, 'opdrachten/o/opdracht.json', { vakken: ['1018'] })).toBe(false);
    // By its path alone, before the content is read (as an exam).
    expect(mayReadPath(gast, 'opdrachten/o/opdracht.json', null)).toBe(true);
    expect(mayReadPath(gast, 'opdrachten/o/opdracht.json', {})).toBe(false);
    expect(mayReadPath(gast, 'opdrachten/o/main.typ', null, () => null)).toBe(false);
    expect(mayReadPath(gast, 'opdrachten/o/main.typ', null, () => ['1018'])).toBe(false);
    expect(mayReadPath(nat, 'opdrachten/o/main.typ', null, () => ['1018'])).toBe(true);
  });
});

describe('eindtermen and leerlijn (M5 decision 50)', () => {
  const school = { vakken: {}, secties: { wi: { vakken: ['1025', 'x-wisob'] }, nat: {} } };
  const as = (role: string) => ({ userId: 'u1', role });
  const LIJST = 'eindtermen/1025_vwo.json';
  const PLAN = 'leerlijn/x-wisob_vmbo-gl_eigen.json';

  it('are known by their exact names only', () => {
    expect(pathKind(LIJST)).toEqual({ kind: 'eindtermen', vak: '1025' });
    expect(pathKind(PLAN)).toEqual({ kind: 'leerlijn', vak: 'x-wisob' });
    expect(pathKind('leerlijn/1025_havo_wiskunde-b-havo.json').kind).toBe('leerlijn');
    for (const p of [
      'Eindtermen/1025_vwo.json',
      'eindtermen/1025_Vwo.json',
      'eindtermen/1025_mavo.json',
      'eindtermen/1025_vwo_eigen.json',
      'leerlijn/1025_vwo.json',
      'eindtermen/a/1025_vwo.json',
      'eindtermen/x-_vwo.json',
    ])
      expect(pathKind(p).kind, p).toBe('other');
  });

  it('are read by the sectie that has the vak, and the admin', () => {
    const reads = (login: Parameters<typeof mayReadPath>[0], p: string) =>
      mayReadPath(login, p, null, () => null, school);
    for (const p of [LIJST, PLAN]) {
      for (const role of ['docent:wi', 'docent:WI', 'bestuur:wi', 'gast:wi', 'beheer'])
        expect(reads(as(role), p), `${role} ${p}`).toBe(true);
      for (const role of ['docent:nat', 'bestuur:nat', 'gast:nat', 'docent', 'docent:1025'])
        expect(reads(as(role), p), `${role} ${p}`).toBe(false);
      expect(reads(null, p)).toBe(false);
    }
  });

  it('are changed by its bestuur and the admin, deleted by nobody', () => {
    const refusal = (role: string, next: unknown) =>
      otherWriteRefusal(as(role), pathKind(LIJST), {}, next, school);
    for (const role of ['bestuur:wi', 'beheer']) {
      expect(refusal(role, {}), role).toBeNull();
      expect(refusal(role, null), role).toMatch(/niet verwijderd/);
    }
    for (const role of ['docent:wi', 'docent:nat', 'bestuur:nat'])
      expect(refusal(role, {}), role).toMatch(/^Alleen de sectievoorzitter/);
  });
});

describe('otherWriteRefusal (check_other_write)', () => {
  const exam = pathKind('2025-2026/exams/t.json');
  const group = pathKind('2025-2026/groups/g.json');
  const obs = pathKind('observaties/o.json');

  it('nobody writes config or unknown files; the admin everything else', () => {
    expect(otherWriteRefusal(admin, pathKind('config.json'), null, {})).toMatch(/alleen zelf/);
    expect(otherWriteRefusal(admin, pathKind('school.json'), {}, {})).toBeNull();
    expect(otherWriteRefusal(nat, pathKind('school.json'), {}, {})).toMatch(/beheerder/);
    // M3 decision 57: the bestuur changes the combinations of its own sectie only.
    const wi = { userId: 'u1', role: 'bestuur:wi' };
    const school = (sectie: object, naam = 'S') => ({
      naam,
      vakken: {},
      secties: { wi: { naam: 'Wiskunde', ...sectie }, kt: { naam: 'Klassieke talen' } },
    });
    const save = (old: unknown, next: unknown, login = wi) =>
      otherWriteRefusal(login, pathKind('school.json'), old, next);
    const combined = school({ combinaties: { vakken: [['1024', '1026']] } });
    expect(save(school({}), combined)).toBeNull();
    expect(save(school({}), school({ combinatiesBevestigd: true }))).toBeNull();
    expect(save(school({}), school({ onderwerpTelling: 'vol' }))).toBeNull();
    expect(save(school({}), school({ taxonomie: { 1024: 'obit' } }))).toBeNull();
    expect(save(school({}), school({ gast: true }))).toMatch(/beheerder/);
    expect(save(school({}), school({}, 'X'))).toMatch(/beheerder/);
    expect(save(school({}), combined, { userId: 'u1', role: 'bestuur:kt' })).toMatch(/beheerder/);
    expect(save({ secties: { wi: {} } }, { secties: { wi: { combinaties: {} } } })).toMatch(
      /beheerder/,
    );
  });

  it('a photo: only the own one', () => {
    expect(otherWriteRefusal(nat, pathKind('afbeeldingen/u1.jpg'), null, null)).toBeNull();
    expect(otherWriteRefusal(nat, pathKind('afbeeldingen/logo.png'), null, null)).toMatch(
      /eigen foto/,
    );
  });

  it('exams of the login vak only, before and after', () => {
    expect(otherWriteRefusal(nat, exam, null, { subject: 'nat' })).toBeNull();
    expect(otherWriteRefusal(nat, exam, { subject: 'bio' }, { subject: 'nat' })).toMatch(
      /ander vak/,
    );
    expect(otherWriteRefusal(nat, exam, { subject: 'nat' }, { subject: 'bio' })).toMatch(
      /ander vak/,
    );
  });

  it('groups: the bestuur of the vak changes docenten and students only', () => {
    const old = { subject: 'nat', name: '4a', docenten: [], student_ids: [] };
    expect(otherWriteRefusal(bestuur, group, old, { ...old, docenten: ['u2'] })).toBeNull();
    expect(otherWriteRefusal(bestuur, group, old, { ...old, name: '4b' })).toMatch(/beheerder/);
    expect(otherWriteRefusal(bestuur, group, null, old)).toMatch(/beheerder/);
    expect(otherWriteRefusal(nat, group, old, { ...old, docenten: ['u2'] })).toMatch(/beheerder/);
  });

  it('review 1.0 n40: nested group fields compare by value, as the core', () => {
    const old = { subject: 'nat', extra: { a: 1, b: 2 }, docenten: [], student_ids: [] };
    const next = { subject: 'nat', extra: { b: 2, a: 1 }, docenten: ['u2'], student_ids: [] };
    expect(otherWriteRefusal(bestuur, group, old, next)).toBeNull();
  });

  it('review 1.0 n40: a photo name of only an extension has an empty stem, as the core', () => {
    expect(pathKind('afbeeldingen/.png')).toEqual({ kind: 'photo', stem: '' });
  });

  it('observaties: any of their vakken (decision 219); a shared one is not deleted', () => {
    expect(
      otherWriteRefusal(nat, obs, { subjects: ['1023', '1018'] }, { subjects: ['1023', '1018'] }),
    ).toBeNull();
    expect(
      otherWriteRefusal(nat, obs, { subjects: ['1018'] }, { subjects: ['1018', '1023'] }),
    ).toMatch(/ander vak/);
    expect(otherWriteRefusal(nat, obs, { subjects: ['1023'] }, { subjects: ['1018'] })).toMatch(
      /eigen vak/,
    );
    expect(otherWriteRefusal(nat, obs, { subjects: ['1023', '1018'] }, null)).toMatch(
      /ook bij een andere sectie/,
    );
    expect(otherWriteRefusal(nat, obs, { subjects: ['1023'] }, null)).toBeNull();
  });
});

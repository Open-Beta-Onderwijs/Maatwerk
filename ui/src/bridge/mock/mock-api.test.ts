// SPDX-License-Identifier: AGPL-3.0-or-later

// Contract of the MockApi against the reference handlers (docs/archive/phase-1/reference/ipc-api.md).

import { beforeEach, describe, expect, it } from 'vitest';
import seed from 'virtual:maatwerk-fixtures';
import { type DataChange } from '../api';
import { MockApi } from './mock-api';
import { BackendError } from '../errors';

let api: MockApi;
beforeEach(() => {
  api = new MockApi(seed);
});

describe('MockApi', () => {
  it('is seeded from the tiny fixture', async () => {
    expect(await api.listYears()).toEqual(['2025-2026']);
    expect(await api.readJson('config.json')).toEqual({
      activeYear: '2025-2026',
      schema_version: 3,
      genormaliseerd: true,
    });
    expect(await api.readOpdrachten()).toHaveLength(7);
    const exams = await api.readAllJson('2025-2026/exams');
    expect(exams.length).toBeGreaterThan(0);
  });

  it('a new folder gets school.json for 1.3.0 with vakken, a seeded one keeps its own (m31)', async () => {
    // As `Storage::seed_initial_data` (decision 228): only a folder with nothing of a school.
    const fresh = new MockApi();
    const school = (await fresh.readJson('school.json')) as Record<string, unknown> & {
      _meta: { rev: number; updatedBy: unknown };
    };
    expect(school.minAppVersion).toBe('1.3.0');
    expect(Object.keys(school.secties as object)).toEqual(['nat', 'bio', 'schk', 'wi']);
    expect(school._meta.rev).toBe(1);
    expect(school._meta.updatedBy).toBeNull();
    expect((await fresh.dataFolderStatus()).readOnly).toBeNull();
    const before = await api.readJson('school.json');
    expect(await new MockApi(seed).readJson('school.json')).toEqual(before);
    const syncing = new MockApi({ files: { 'config.json': { text: '{}' } }, dirs: [] });
    expect(await syncing.readJson('school.json')).toBeNull();
  });

  it('readJson: null for a missing file, corrupt_json with the hash for an unparsable one', async () => {
    expect(await api.readJson('nope.json')).toBeNull();
    expect(await api.readJsonVersioned('nope.json')).toEqual({ data: null, hash: null });
    api.externalWriteText('broken.json', '{');
    const corrupt = {
      code: 'corrupt_json',
      details: { path: 'broken.json', found: expect.stringMatching(/^[0-9a-f]{40}$/) },
    };
    await expect(api.readJson('broken.json')).rejects.toMatchObject(corrupt);
    await expect(api.readJsonVersioned('broken.json')).rejects.toBeInstanceOf(BackendError);
    await expect(api.readJsonVersioned('broken.json')).rejects.toMatchObject(corrupt);
  });

  it('writes JSON like JSON.stringify(x, null, 2) plus a newline (C13), returns the SHA-1', async () => {
    const hash = await api.writeJson('a/b.json', { x: 1 });
    expect(hash).toMatch(/^[0-9a-f]{40}$/);
    expect(api.peek('a/b.json')).toBe('{\n  "x": 1\n}\n');
    expect(await api.readJsonVersioned('a/b.json')).toEqual({ data: { x: 1 }, hash });
  });

  it('CAS: writes only when the expected hash matches; null means "must not exist"', async () => {
    await api.writeJson('c.json', 1, { cas: true, expectedHash: null });
    await expect(
      api.writeJson('c.json', 2, { cas: true, expectedHash: null }),
    ).rejects.toMatchObject({ code: 'conflict', details: { path: 'c.json' } });
    const { hash } = await api.readJsonVersioned('c.json');
    await api.writeJson('c.json', 3, { cas: true, expectedHash: hash });
    expect(await api.readJson('c.json')).toBe(3);
  });

  it('CAS: a write landing while the hash is computed is a conflict, not lost', async () => {
    await api.writeJson('r.json', { v: 1 });
    const { hash } = await api.readJsonVersioned('r.json');
    const pending = api.writeJson('r.json', { v: 2 }, { cas: true, expectedHash: hash });
    api.externalWrite('r.json', { v: 'colleague' }); // synchronous, during the await
    await expect(pending).rejects.toMatchObject({ code: 'conflict' });
    expect(await api.readJson('r.json')).toEqual({ v: 'colleague' });
  });

  it('readAllJson skips unparsable and null files, in NTFS order (B31)', async () => {
    api.externalWriteText('d/b.json', '{"n":"b"}');
    api.externalWriteText('d/A.json', '{"n":"A"}');
    api.externalWriteText('d/c.json', 'null');
    api.externalWriteText('d/e.json', '{');
    api.externalWriteText('d/f.txt', '{"n":"f"}');
    expect(await api.readAllJson('d')).toEqual([{ n: 'A' }, { n: 'b' }]);
    expect(await api.readAllJson('missing')).toEqual([]);
  });

  it('own writes are not echoed; external writes emit data:changed with _meta', async () => {
    const seen: DataChange[][] = [];
    const off = api.onDataChanged((c) => seen.push(c));
    // A gebruiker file: without a login only the login screen's files are announced.
    const x = 'gebruikers/x.json';
    await api.writeJson('gebruikers/own.json', { a: 1 });
    expect(seen).toEqual([]);
    api.externalWrite(x, { _meta: { rev: 2 } });
    api.externalWrite(x, [1]);
    api.externalDelete(x);
    expect(seen).toEqual([
      [{ relPath: x, kind: 'added', meta: { rev: 2 } }],
      [{ relPath: x, kind: 'changed', meta: null }],
      [{ relPath: x, kind: 'deleted', meta: null }],
    ]);
    off();
    api.externalWrite('gebruikers/y.json', {});
    expect(seen).toHaveLength(3);
  });

  it('ensureYear creates the folder skeleton', async () => {
    await api.setFirstPin('admin', '12345', 'beheer');
    await api.ensureYear('2026-2027');
    expect(await api.listYears()).toEqual(['2026-2027', '2025-2026']);
  });

  it('opdracht images: clean names, refuse duplicates, validate ids', async () => {
    const png = 'iVBORw0KGgo=';
    expect(await api.saveOpdrachtImage('op-1', 'Remweg auto!', 'PNG', png)).toEqual({
      status: 'saved',
      file: 'images/Remweg-auto.png',
      name: 'Remweg-auto',
    });
    expect(await api.saveOpdrachtImage('op-1', 'Remweg auto', 'jpg', png)).toEqual({
      status: 'exists',
      name: 'Remweg-auto',
    });
    expect(await api.saveOpdrachtImage('op-1', '!!', 'png', png)).toEqual({
      status: 'rejected',
      message: 'Geef de afbeelding een naam.',
    });
    expect(await api.saveOpdrachtImage('op-1', 'x', 'bmp', png)).toEqual({
      status: 'rejected',
      message: 'Bestandstype .bmp wordt niet ondersteund.',
    });
    await expect(api.listOpdrachtImages('../x')).rejects.toThrow('Ongeldige opdracht.');
    await api.createOpdrachtFolder('op-1');
    await api.copyOpdrachtFolder('op-1', 'op-2');
    expect((await api.listOpdrachtImages('op-2')).map((i) => i.file)).toEqual([
      'images/Remweg-auto.png',
    ]);
    expect(api.peek('opdrachten/op-2/main.typ')).toContain('maatwerk-main');
    await api.deleteOpdrachtFolder('op-1');
    expect(await api.listOpdrachtImages('op-1')).toEqual([]);
    expect(api.peek('opdrachten/op-1/opdracht.typ')).toBeNull();
  });

  it('opdracht text: checked writes (C17) and the folder list', async () => {
    await api.createOpdrachtFolder('op-1');
    const path = 'opdrachten/op-1/opdracht.typ';
    const first = await api.readTextFileVersioned(path);
    const mine = await api.writeTextFile(path, '= mijn', first!.hash);
    expect(mine).toMatch(/^[0-9a-f]{40}$/);
    api.externalWriteText(path, '= collega');
    await expect(api.writeTextFile(path, '= weer mijn', mine)).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(api.peek(path)).toBe('= collega');
    // No blind write (n32).
    await expect(api.writeTextFile(path, '= blind')).rejects.toMatchObject({
      code: 'invalid_argument',
    });
    expect(api.peek(path)).toBe('= collega');
    await expect(api.writeTextFile('opdrachten/x.typ', '')).rejects.toMatchObject({
      code: 'invalid_path',
    });
    await api.writeJson('opdrachten/op-1/opdracht.json', { id: 'op-1' });
    expect((await api.readOpdrachten()).map((o) => (o as { id: string }).id)).toContain('op-1');
  });

  it('presence: switching users marks the previous one offline', async () => {
    await api.updatePresence('u1', { online: true, scoreModal: 'e1' });
    await api.updatePresence('u2', { online: true });
    expect(JSON.parse(api.peek('aanwezigheid/u1.json')!)).toMatchObject({
      online: false,
      scoreModal: null,
    });
    await api.updatePresence(null);
    expect(JSON.parse(api.peek('aanwezigheid/u2.json')!)).toMatchObject({ online: false });
  });

  // Decision 180 (step 53b), as `presence::tidy` and `presence::tidy_report`.
  it('aanwezigheid/ cleans itself at start and in Gegevenscontrole', async () => {
    const text = (v: unknown) => ({ text: JSON.stringify(v) });
    const jan = text({ userId: 'jan', online: true });
    const files = {
      ...seed.files,
      'aanwezigheid/jan.json': jan,
      'aanwezigheid/jan (2).json': jan,
      'aanwezigheid/jan-PC.json': jan,
      'aanwezigheid/kapot.json': { text: '{ "userId": ' },
      'aanwezigheid/notities.txt': { text: 'x' },
    };
    const fresh = new MockApi({ ...seed, files });
    expect(fresh.peek('aanwezigheid/jan.json')).not.toBeNull();
    for (const f of ['jan (2).json', 'jan-PC.json', 'kapot.json', 'notities.txt'])
      expect(fresh.peek(`aanwezigheid/${f}`)).toBeNull();

    fresh.dataCheck = {
      filesChecked: 3,
      issues: [
        { severity: 'warning', kind: 'stray', path: 'aanwezigheid/jan.json', message: 'x' },
        { severity: 'warning', kind: 'stray', path: 'rubrics/r (2).json', message: 'y' },
      ],
    };
    await fresh.setFirstPin('admin', '12345', 'beheer');
    const check = await fresh.validateDataFolder();
    expect(check.issues.map((i) => i.path)).toEqual(['rubrics/r (2).json']);
    expect(fresh.peek('aanwezigheid/jan.json')).toBeNull();
  });

  // As the core's `is_presence` (review 35-36 n4): the folder in any case, a file in it only.
  it('a gast writes its own presence file only, never through writeJson', async () => {
    await api.writeJson('school.json', { naam: 'S', secties: { nat: { gast: true } } });
    await api.loginGast('nat');
    await api.updatePresence('gast-nat', { online: true });
    const refused = { code: 'read_only', details: { found: 'gast' } };
    await expect(api.updatePresence('gebr-a', { online: true })).rejects.toMatchObject(refused);
    // Presence goes through updatePresence only (review 35-36 n2), in any case of the folder.
    for (const p of ['aanwezigheid/gast-nat.json', 'Aanwezigheid/g.json'])
      await expect(api.writeJson(p, {})).rejects.toMatchObject({ code: 'forbidden' });
    await expect(api.writeJson('aanwezigheid', {})).rejects.toMatchObject(refused);
    await expect(api.writeJson('aanwezigheidx/g.json', {})).rejects.toMatchObject(refused);
    await expect(api.writeJson('2025-2026/exams/t.json', {})).rejects.toMatchObject(refused);
  });

  it('batch render validates input and reports progress', async () => {
    await expect(api.renderAssignmentBatch([])).rejects.toMatchObject({
      code: 'invalid_argument',
      message: 'Er is niets om te genereren.',
    });
    await expect(
      api.renderAssignmentBatch([{ key: 'a', opdrachtId: '../x' }]),
    ).rejects.toMatchObject({ code: 'invalid_argument', message: 'Ongeldige opdracht.' });
    const progress: number[] = [];
    api.onAssignmentProgress((p) => progress.push(p.done));
    const res = await api.renderAssignmentBatch([
      { key: 'a', opdrachtId: 'a' },
      { key: 'b', opdrachtId: 'b' },
    ]);
    expect(res).toMatchObject({ pages: 2 });
    expect(progress).toEqual([0, 1, 2]);
  });

  it('render output is a real PDF reachable through pdfUrl', async () => {
    await api.setFirstPin('admin', '12345', 'beheer');
    const res = await api.renderRapportPdf('e1', [{ name: 'Test' }], { title: 'Toets' });
    const url = api.pdfUrl(res.pdfPath);
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 8))).toBe('%PDF-1.4');
  });
});

describe('MockApi accounts (Step 7b, rules of maatwerk-core::auth)', () => {
  const TEACHER = 'gebr-1756713600001';

  it('sets a first PIN once and logs in', async () => {
    expect((await api.verifyPin(TEACHER, '12345')).outcome).toBe('noPin');
    await expect(api.setFirstPin(TEACHER, '1234')).rejects.toThrow('5 tot 8 cijfers');
    const set = await api.setFirstPin(TEACHER, '12345');
    expect(set.recoveryCodes).toBeNull();
    // Step 55a.3: no PIN fields reach the UI, from a PIN command or a read.
    expect(set.user).toMatchObject({ id: TEACHER, hasPin: true });
    expect(set.user).not.toHaveProperty('pinHash');
    const read = (await api.readJson(`gebruikers/${TEACHER}.json`)) as Record<string, unknown>;
    expect(read).toMatchObject({ hasPin: true });
    expect(read).not.toHaveProperty('pinHash');
    const all = (await api.readAllJson('gebruikers')) as Record<string, unknown>[];
    expect(all.some((u) => 'pinHash' in u || 'recoveryCodeHashes' in u)).toBe(false);
    expect(api.loggedIn).toBe(TEACHER);
    // Set on another PC meanwhile: refused with the core's code (review 1.0 m52).
    await expect(api.setFirstPin(TEACHER, '54321')).rejects.toMatchObject({ code: 'conflict' });
    await api.logout();
    expect((await api.verifyPin(TEACHER, '12345')).outcome).toBe('ok');
  });

  it('delays after the second wrong PIN', async () => {
    await api.setFirstPin(TEACHER, '12345');
    expect(await api.verifyPin(TEACHER, '00000')).toMatchObject({
      outcome: 'wrong',
      retryAfterMs: 0,
    });
    expect(await api.verifyPin(TEACHER, '00000')).toMatchObject({
      outcome: 'wrong',
      retryAfterMs: 2000,
    });
    expect((await api.verifyPin(TEACHER, '12345')).outcome).toBe('wait');
  });

  it('lets only the logged-in admin reset a PIN', async () => {
    await api.setFirstPin(TEACHER, '12345');
    await expect(api.resetPin(TEACHER)).rejects.toThrow('beheerder');
    const admin = await api.setFirstPin('admin', '99999');
    expect(admin.recoveryCodes).toHaveLength(10);
    const user = (await api.resetPin(TEACHER)) as { pinHash?: string };
    expect(user.pinHash).toBeUndefined();
    expect((await api.verifyPin(TEACHER, '12345')).outcome).toBe('noPin');
  });

  it('uses a recovery code once', async () => {
    const { recoveryCodes } = await api.setFirstPin('admin', '99999');
    const code = recoveryCodes![0]!;
    await api.logout();
    expect((await api.recoverWithCode('admin', code, '11111')).outcome).toBe('ok');
    expect((await api.recoverWithCode('admin', code, '22222')).outcome).toBe('wrong');
  });
});

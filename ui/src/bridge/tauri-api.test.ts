// SPDX-License-Identifier: AGPL-3.0-or-later

// Contract tests for TauriApi: each method resolves to the command's data and rejects with a
// BackendError carrying Rust's `{ code, message, details }` (step 44b; ADR-0002 section 2).

import { describe, expect, it, vi } from 'vitest';

import type { DataChange } from './api';
import type { CommandError, ErrorCode } from './bindings';
import { BackendError, createTauriApi, type Backend } from './tauri-api';

type Call = { command: string; args: unknown[] };

function err(code: ErrorCode, message = `${code} happened`): CommandError {
  return { code, message, details: { path: 'x.json' } };
}

/** A backend whose every command answers with `reply(command, args)`. */
function fakeBackend(reply: (command: string, args: unknown[]) => unknown) {
  const calls: Call[] = [];
  let listener: ((c: DataChange[]) => void) | null = null;
  let progressListener: ((p: { done: number; total: number }) => void) | null = null;
  const unlisten = vi.fn();
  const commands = new Proxy(
    {},
    {
      get:
        (_t, command: string) =>
        async (...args: unknown[]) => {
          calls.push({ command, args });
          const r = reply(command, args);
          if (r instanceof Error) throw r;
          if (r && typeof r === 'object' && 'code' in r) return { status: 'error', error: r };
          if (typeof r === 'string' && r.startsWith('reject:'))
            return { status: 'error', error: r.slice(7) };
          return { status: 'ok', data: r };
        },
    },
  ) as Backend['commands'];
  const backend: Backend = {
    commands,
    listenDataChanged: async (cb) => {
      listener = cb;
      return unlisten;
    },
    listenAssignmentProgress: async (cb) => {
      progressListener = cb;
      return unlisten;
    },
    listenEditorUpdate: async () => unlisten,
    listenMigration: async () => unlisten,
    closeWindow: async () => {},
    outputUrl: (id) => `http://maatwerk-out.localhost/${id}`,
  };
  return {
    api: createTauriApi(backend),
    calls,
    emit: (c: DataChange[]) => listener?.(c),
    progress: (p: { done: number; total: number }) => progressListener?.(p),
    unlisten,
  };
}

describe('TauriApi', () => {
  it('readJson: data; null when missing; corrupt_json rejects', async () => {
    expect(await fakeBackend(() => ({ a: 1 })).api.readJson('a.json')).toEqual({ a: 1 });
    expect(await fakeBackend(() => null).api.readJson('a.json')).toBeNull();
    await expect(
      fakeBackend(() => err('corrupt_json')).api.readJson('a.json'),
    ).rejects.toMatchObject({ code: 'corrupt_json' });
  });

  it('readJsonVersioned: {data, hash}; {null, null} when missing; corrupt_json with the hash', async () => {
    const ok = fakeBackend(() => ({ data: [1], hash: 'abc' }));
    expect(await ok.api.readJsonVersioned('a.json')).toEqual({ data: [1], hash: 'abc' });
    const missing = fakeBackend(() => null);
    expect(await missing.api.readJsonVersioned('a.json')).toEqual({ data: null, hash: null });
    // Review 4a m4: the hash of the unreadable bytes, for an overwrite the teacher confirms.
    const hashed = fakeBackend(() => ({
      code: 'corrupt_json',
      message: 'corrupt JSON in a.json',
      details: { found: 'f00d' },
    }));
    const e = await hashed.api.readJsonVersioned('a.json').catch((e: unknown) => e);
    expect(e).toBeInstanceOf(BackendError);
    expect(e).toMatchObject({
      code: 'corrupt_json',
      message: 'corrupt JSON in a.json',
      details: { found: 'f00d' },
    });
  });

  it('writeJson: the hash; passes cas and expectedHash; refusals reject with their code', async () => {
    const ok = fakeBackend(() => 'h1');
    expect(await ok.api.writeJson('a.json', { x: 1 })).toBe('h1');
    await ok.api.writeJson('a.json', { x: 1 }, { cas: true, expectedHash: null });
    await ok.api.writeJson('a.json', { x: 1 }, { cas: true, expectedHash: 'h0' });
    expect(ok.calls.map((c) => c.args)).toEqual([
      ['a.json', { x: 1 }, false, null],
      ['a.json', { x: 1 }, true, null],
      ['a.json', { x: 1 }, true, 'h0'],
    ]);
    for (const code of ['conflict', 'locked', 'read_only', 'forbidden', 'tampered'] as const) {
      await expect(fakeBackend(() => err(code)).api.writeJson('a.json', {})).rejects.toMatchObject({
        code,
        details: { path: 'x.json' },
      });
    }
    // A framework rejection (a string) is a BackendError with code `unknown`.
    await expect(
      fakeBackend(() => 'reject:bad args').api.writeJson('a.json', {}),
    ).rejects.toMatchObject({ code: 'unknown', message: 'bad args' });
  });

  it('deleteFile: resolves; a refusal rejects', async () => {
    expect(await fakeBackend(() => null).api.deleteFile('a.json')).toBeUndefined();
    await expect(fakeBackend(() => err('locked')).api.deleteFile('a.json')).rejects.toMatchObject({
      code: 'locked',
    });
  });

  it('every method rejects with a BackendError with the code', async () => {
    const { api } = fakeBackend(() => err('invalid_path', 'invalid path "../x"'));
    const attempts: Promise<unknown>[] = [
      api.readJson('../x'),
      api.listYears(),
      api.ensureYear('x'),
      api.readAllJson('../x'),
      api.getDataDir(),
      api.readTextFileVersioned('../x'),
      api.writeTextFile('../x', ''),
      api.readLocalSession(),
      api.writeLocalSession({}),
      api.readPhotoAsDataUrl('../x'),
      api.savePhoto('../x', ''),
      api.readClipboardImage(),
      api.openPath('../x'),
      api.openDataFolder('../x'),
    ];
    for (const p of attempts) {
      const e = await p.catch((e: unknown) => e);
      expect(e).toBeInstanceOf(BackendError);
      expect((e as BackendError).code).toBe('invalid_path');
      expect((e as BackendError).message).toBe('invalid path "../x"');
    }
  });

  it('the void methods resolve to undefined', async () => {
    const { api } = fakeBackend(() => null);
    expect(await api.writeLocalSession({ a: 1 })).toBeUndefined();
    expect(await api.savePhoto('afbeeldingen/a.png', 'AA==')).toBeUndefined();
    expect(await api.updatePresence('jan', { online: true })).toBeUndefined();
    expect(await api.openPath('1-x.pdf')).toBeUndefined();
    expect(await api.openDataFolder('')).toBeUndefined();
  });

  it('writeTextFile: the new hash; a conflict rejects with its code (C17)', async () => {
    const ok = fakeBackend(() => 'h2');
    expect(await ok.api.writeTextFile('opdrachten/a/opdracht.typ', 'x', 'h1')).toBe('h2');
    expect(ok.calls[0]?.args).toEqual(['opdrachten/a/opdracht.typ', 'x', 'h1']);
    await ok.api.writeTextFile('opdrachten/a/opdracht.typ', 'x');
    expect(ok.calls[1]?.args).toEqual(['opdrachten/a/opdracht.typ', 'x', null]);
    const conflict = fakeBackend(() => err('conflict'));
    await expect(
      conflict.api.writeTextFile('opdrachten/a/opdracht.typ', 'x', 'h1'),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('missing is a value, not an error: readLocalSession, readPhotoAsDataUrl', async () => {
    const { api } = fakeBackend(() => null);
    expect(await api.readLocalSession()).toBeNull();
    expect(await api.readPhotoAsDataUrl('afbeeldingen/a.png')).toBeNull();
    expect(await api.readClipboardImage()).toBeNull();
  });

  it('updatePresence: null user and missing state are sent as null; errors are only logged', async () => {
    const ok = fakeBackend(() => null);
    await ok.api.updatePresence(null);
    expect(ok.calls[0]?.args).toEqual([null, null]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = fakeBackend(() => err('invalid_argument'));
    await expect(bad.api.updatePresence('a/b', {})).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('an unusable data folder rejects with its message (m5)', async () => {
    const { api } = fakeBackend(() => err('unsupported_schema'));
    await expect(api.readJson('config.json')).rejects.toBeInstanceOf(BackendError);
    await expect(api.listYears()).rejects.toThrow('unsupported_schema happened');
  });

  it('presence calls reach the backend in call order (m3)', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const slow = new Promise<void>((r) => (release = r));
    const commands = {
      updatePresence: async (userId: string | null) => {
        if (userId === 'jan') await slow; // the heartbeat is slow
        order.push(String(userId));
        return { status: 'ok', data: null };
      },
    } as unknown as Backend['commands'];
    const api = createTauriApi({
      commands,
      listenDataChanged: async () => () => {},
      listenAssignmentProgress: async () => () => {},
      listenEditorUpdate: async () => () => {},
      listenMigration: async () => () => {},
      closeWindow: async () => {},
      outputUrl: (id) => id,
    });
    const heartbeat = api.updatePresence('jan', { online: true });
    const logout = api.updatePresence(null);
    release();
    await Promise.all([heartbeat, logout]);
    expect(order).toEqual(['jan', 'null']);
  });

  it('onCloseRequested: the handler decides; a throwing one closes (review 37 m5/n7)', async () => {
    let handler: (() => Promise<boolean>) | null = null;
    const unlisten = vi.fn();
    const api = createTauriApi({
      commands: {} as Backend['commands'],
      listenDataChanged: async () => () => {},
      listenAssignmentProgress: async () => () => {},
      listenEditorUpdate: async () => () => {},
      listenMigration: async () => () => {},
      closeWindow: async () => {},
      listenCloseRequested: async (cb) => {
        handler = cb;
        return unlisten;
      },
      outputUrl: (id) => id,
    });
    const answers = [false, true];
    const off = api.onCloseRequested(async () => answers.shift()!);
    await Promise.resolve();
    expect(await handler!()).toBe(false); // the teacher stays
    expect(await handler!()).toBe(true);
    off();
    expect(unlisten).toHaveBeenCalled();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    api.onCloseRequested(async () => {
      throw new Error('kapot');
    });
    await Promise.resolve();
    expect(await handler!()).toBe(true);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('onDataChanged delivers batches and unsubscribes', async () => {
    const f = fakeBackend(() => null);
    const got: DataChange[][] = [];
    const off = f.api.onDataChanged((c) => got.push(c));
    await Promise.resolve();
    const batch: DataChange[] = [{ relPath: 'a.json', kind: 'added', meta: null }];
    f.emit(batch);
    expect(got).toEqual([batch]);
    off();
    expect(f.unlisten).toHaveBeenCalled();
  });

  it('onDataChanged: unsubscribing before the listener is ready still unlistens', async () => {
    const f = fakeBackend(() => null);
    const off = f.api.onDataChanged(() => {});
    off();
    await Promise.resolve();
    await Promise.resolve();
    expect(f.unlisten).toHaveBeenCalled();
  });

  it('opdracht images: the typed {status} result; an invalid id rejects', async () => {
    const stored = { status: 'saved', file: 'images/o1/a.png', name: 'a' };
    const saved = fakeBackend(() => stored);
    expect(await saved.api.saveOpdrachtImage('o1', 'a', 'png', 'AA==')).toEqual(stored);
    expect(saved.calls[0]?.args).toEqual(['o1', 'a', 'png', 'AA==', false]);
    const exists = fakeBackend(() => ({ status: 'exists', name: 'a' }));
    expect(await exists.api.importOpdrachtImage('o1', '1', 'a', true)).toEqual({
      status: 'exists',
      name: 'a',
    });
    expect(exists.calls[0]?.args).toEqual(['o1', '1', 'a', true]);
    const invalid = fakeBackend(() => err('invalid_argument', 'Ongeldige opdracht.'));
    for (const p of [
      invalid.api.listOpdrachtImages('../x'),
      invalid.api.saveOpdrachtImage('../x', 'a', 'png', ''),
      invalid.api.copyOpdrachtFolder('a', '../x'),
      invalid.api.deleteOpdrachtFolder('../x'),
      invalid.api.createOpdrachtFolder('../x'),
    ]) {
      await expect(p).rejects.toThrow('Ongeldige opdracht.');
    }
    const ok = fakeBackend(() => null);
    expect(await ok.api.copyOpdrachtFolder('a', 'b')).toBeUndefined();
    expect(await ok.api.deleteOpdrachtFolder('a')).toBeUndefined();
    expect(await ok.api.createOpdrachtFolder('opdracht_1')).toBeUndefined();
    expect(await ok.api.pickImageFile()).toBeNull();
  });

  it('renderRapportPdf normalises the payload (review 5a M1); a compile error rejects', async () => {
    const f = fakeBackend(() => ({ pdfPath: '1-rapport_preview.pdf', warnings: ['w'] }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const students = [{ name: 'A', score: undefined, pct: Number.NaN }];
    expect(await f.api.renderRapportPdf('t1', students, { name: 'T' })).toEqual({
      pdfPath: '1-rapport_preview.pdf',
      warnings: ['w'],
    });
    warn.mockRestore();
    expect(f.calls[0]?.args).toEqual(['t1', [{ name: 'A', score: null, pct: 0 }], { name: 'T' }]);
    const bad = fakeBackend(() => err('typst', 'error: unknown variable'));
    await expect(bad.api.renderRapportPdf('t1', [], {})).rejects.toMatchObject({
      code: 'typst',
      message: 'error: unknown variable',
    });
  });

  it('renderPoRapportPdf normalises the payload; a compile error rejects (step 24)', async () => {
    const f = fakeBackend(() => ({ pdfPath: '1-rapport_preview.pdf', warnings: [] }));
    const students = [{ name: 'A', score: undefined }];
    expect(await f.api.renderPoRapportPdf('po1', students, { name: 'PO' })).toEqual({
      pdfPath: '1-rapport_preview.pdf',
      warnings: [],
    });
    expect(f.calls[0]?.args).toEqual(['po1', [{ name: 'A', score: null }], { name: 'PO' }]);
    const bad = fakeBackend(() => err('typst', 'error: unknown variable'));
    await expect(bad.api.renderPoRapportPdf('po1', [], {})).rejects.toMatchObject({
      code: 'typst',
    });
  });

  it('renderAssignmentSvg: pages; preview content defaults to null; warnings are logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeBackend(() => ({ pages: ['<svg/>'], warnings: ['warning: tofu'] }));
    expect(await f.api.renderAssignmentSvg('o.typ', 'T')).toEqual({
      pages: ['<svg/>'],
      warnings: ['warning: tofu'],
    });
    expect(f.calls[0]?.args).toEqual(['o.typ', 'T', null]);
    expect(warn).toHaveBeenCalledWith('[typst]', 'warning: tofu');
    warn.mockRestore();
    const bad = fakeBackend(() => err('invalid_argument', 'Ongeldige bestandsnaam: ../o.typ'));
    await expect(bad.api.renderAssignmentSvg('../o.typ', 'T', '')).rejects.toMatchObject({
      code: 'invalid_argument',
      message: 'Ongeldige bestandsnaam: ../o.typ',
    });
  });

  it('renderAssignmentBatch: jobs and options with nulls for missing fields; progress events', async () => {
    const f = fakeBackend(() => ({ pdfPath: '2-opdrachten.pdf', pages: 3, warnings: [] }));
    const seen: unknown[] = [];
    const off = f.api.onAssignmentProgress((p) => seen.push(p));
    await Promise.resolve();
    f.progress({ done: 0, total: 1 });
    const r = await f.api.renderAssignmentBatch([{ key: 's1', opdrachtId: 'o' }], {
      duplex: true,
    });
    expect(r).toEqual({ pdfPath: '2-opdrachten.pdf', pages: 3, warnings: [] });
    expect(f.calls[0]?.args).toEqual([
      [{ key: 's1', opdrachtId: 'o', label: null, header: null, mode: null }],
      { includeAnswers: null, duplex: true, outputName: null },
    ]);
    expect(seen).toEqual([{ done: 0, total: 1 }]);
    off();
    expect(f.unlisten).toHaveBeenCalled();
    await expect(f.api.renderAssignmentBatch([])).rejects.toMatchObject({
      code: 'invalid_argument',
      message: 'Er is niets om te genereren.',
    });
    expect(f.calls).toHaveLength(1);
    const bad = fakeBackend(() => err('typst', 'Fout in opdracht "A":\n\nerror: x'));
    await expect(
      bad.api.renderAssignmentBatch([{ key: 's', opdrachtId: 'o' }]),
    ).rejects.toMatchObject({ code: 'typst', message: 'Fout in opdracht "A":\n\nerror: x' });
  });

  it('outputs: pdfUrl uses the output scheme; openPath and printPdf reject on error', async () => {
    const f = fakeBackend((command) =>
      command === 'printPdf' ? 'rapporten/2025-2026/x.pdf' : null,
    );
    expect(f.api.pdfUrl('1-rapport_preview.pdf')).toBe(
      'http://maatwerk-out.localhost/1-rapport_preview.pdf',
    );
    expect(f.api.emojiFontUrl()).toBe('http://maatwerk-out.localhost/maatwerk-emoji.ttf');
    await f.api.openPath('1-rapport_preview.pdf');
    const name = {
      schooljaar: '2025-2026',
      soort: 'Rapport' as const,
      vak: 'nat',
      groep: '3a',
      toets: 'T',
    };
    expect(await f.api.printPdf('1-rapport_preview.pdf', name)).toBe('rapporten/2025-2026/x.pdf');
    expect(f.calls.at(-1)?.args).toEqual(['1-rapport_preview.pdf', name]);
    const bad = fakeBackend(() => err('not_found', 'not found: 9-x.pdf'));
    await expect(bad.api.openPath('9-x.pdf')).rejects.toMatchObject({ code: 'not_found' });
    await expect(bad.api.printPdf('9-x.pdf', name)).rejects.toThrow('not found: 9-x.pdf');
  });

  it('dataFolderStatus passes the status through; a failed call throws; restartApp', async () => {
    const status = {
      dataDir: 'D:/data',
      error: { code: 'unsupported_schema' as const, message: 'm', details: { found: '9' } },
    };
    const f = fakeBackend((command) => (command === 'dataFolderStatus' ? status : null));
    expect(await f.api.dataFolderStatus()).toEqual(status);
    await f.api.restartApp();
    expect(f.calls.map((c) => c.command)).toEqual(['dataFolderStatus', 'restartApp']);
    const bad = fakeBackend(() => err('internal', 'blocking task failed'));
    await expect(bad.api.dataFolderStatus()).rejects.toThrow(BackendError);
  });
});

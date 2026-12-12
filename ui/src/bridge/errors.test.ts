// SPDX-License-Identifier: AGPL-3.0-or-later

// The error helpers that replaced the compat layer (step 44b, review 44 m3).

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BackendError,
  backendError,
  errorCode,
  isUnusableFolder,
  orFallback,
  refusalReason,
} from './errors';
import { TAMPERED_SAVE_REASON } from '../domain/tampered';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BackendError', () => {
  it('keeps code, message and details of a command error; a string becomes `unknown`', () => {
    const e = new BackendError({ code: 'conflict', message: 'm', details: { path: 'a.json' } });
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ name: 'BackendError', code: 'conflict', message: 'm' });
    expect(e.details).toEqual({ path: 'a.json' });
    expect(new BackendError('bad args')).toMatchObject({ code: 'unknown', message: 'bad args' });
    expect(backendError('io', 'x').details).toEqual({});
  });

  it('errorCode reads a backend error or a plain { code }, else null', () => {
    expect(errorCode(backendError('locked', 'x'))).toBe('locked');
    expect(errorCode({ code: 'read_only' })).toBe('read_only');
    expect(errorCode(new Error('x'))).toBeNull();
    expect(errorCode(null)).toBeNull();
  });
});

describe('orFallback', () => {
  it('the value; the fallback (logged) when the call rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await orFallback(Promise.resolve(1), null, 't')).toBe(1);
    expect(await orFallback(Promise.reject(backendError('io', 'disk')), [], 't')).toEqual([]);
    expect(warn).toHaveBeenCalledWith('[t]', 'disk');
  });

  it('an unusable data folder still throws (review 4b m5)', async () => {
    for (const code of ['unsupported_schema', 'unsupported_folder'] as const) {
      const e = backendError(code, 'folder');
      expect(isUnusableFolder(e)).toBe(true);
      await expect(orFallback(Promise.reject(e), null, 't')).rejects.toBe(e);
    }
    expect(isUnusableFolder(backendError('io', 'x'))).toBe(false);
  });
});

describe('refusalReason', () => {
  it('conflict, locked and read_only by code; tampered as Dutch text; else the message', () => {
    for (const code of ['conflict', 'locked', 'read_only'] as const)
      expect(refusalReason(backendError(code, 'english'))).toBe(code);
    expect(refusalReason(backendError('tampered', 'english'))).toBe(TAMPERED_SAVE_REASON);
    expect(refusalReason(backendError('forbidden', 'Niet in een van je groepen.'))).toBe(
      'Niet in een van je groepen.',
    );
    expect(refusalReason('plain')).toBe('plain');
  });
});

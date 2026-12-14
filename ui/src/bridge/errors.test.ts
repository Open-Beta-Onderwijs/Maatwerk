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
  UNEXPECTED_MESSAGE,
  userMessage,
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
  it('conflict, locked and read_only by code; tampered as Dutch text; else userMessage', () => {
    for (const code of ['conflict', 'locked', 'read_only'] as const)
      expect(refusalReason(backendError(code, 'english'))).toBe(code);
    expect(refusalReason(backendError('tampered', 'english'))).toBe(TAMPERED_SAVE_REASON);
    expect(refusalReason(backendError('forbidden', 'Niet in een van je groepen.'))).toBe(
      'Niet in een van je groepen.',
    );
    // Never the English message with a data path (review 1.0 M9).
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const io = refusalReason(backendError('io', 'I/O error on 2025-2026/scores/nat/123.json'));
    expect(io).toMatch(/^Het bestand kon niet worden gelezen/);
    expect(refusalReason('plain')).toBe(UNEXPECTED_MESSAGE);
  });
});

describe('userMessage', () => {
  it('Dutch per code; never the English message or a data path (review 1.0 M9)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const codes = [
      'io',
      'locked',
      'not_found',
      'corrupt_json',
      'invalid_path',
      'conflict',
      'unsupported_schema',
      'key_file',
      'no_data_folder',
      'internal',
    ] as const;
    for (const code of codes) {
      const text = userMessage(backendError(code, 'error on 2025-2026/scores/nat/123.json'));
      expect(text, code).not.toMatch(/scores|error/);
      expect(text, code).toMatch(/^[A-Z]/);
    }
    expect(userMessage(new BackendError('bad args'))).toBe(UNEXPECTED_MESSAGE);
  });

  it('keeps the Dutch text of the core, a Typst compile and the UI itself', () => {
    for (const code of [
      'forbidden',
      'edit_locked',
      'unsupported_folder',
      'invalid_argument',
    ] as const)
      expect(userMessage(backendError(code, 'Niet in een van je groepen.'))).toBe(
        'Niet in een van je groepen.',
      );
    expect(userMessage(backendError('typst', 'error: unknown variable'))).toBe(
      'error: unknown variable',
    );
    expect(userMessage(new Error('Toets t1 bestaat niet meer.'))).toBe(
      'Toets t1 bestaat niet meer.',
    );
    // The Store's read-only error is Dutch already; a gast's backend refusal gets its own text.
    const storeReadOnly = Object.assign(new Error('Niet opgeslagen: alleen lezen.'), {
      code: 'read_only',
    });
    expect(userMessage(storeReadOnly)).toBe('Niet opgeslagen: alleen lezen.');
    expect(userMessage(backendError('read_only', 'x', { found: 'gast' }))).toMatch(/gast/);
    expect(userMessage(backendError('read_only', 'x', { found: '9.0.0' }))).toMatch(/te oud/);
  });

  it('a refused Store write by its reason; a bug as the general text', () => {
    const failed = (reason: unknown) =>
      Object.assign(new Error('Save failed'), { code: 'save_failed', reason });
    expect(userMessage(failed('locked'))).toMatch(/in gebruik/);
    expect(userMessage(failed('Je mag dit niet.'))).toBe('Je mag dit niet.');
    // The Store's own refusals carry their Dutch text under their own code.
    const refused = Object.assign(new Error('Deze rubric is in gebruik.'), { code: 'refused' });
    expect(userMessage(refused)).toBe('Deze rubric is in gebruik.');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(userMessage(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(
      UNEXPECTED_MESSAGE,
    );
    expect(userMessage('plain')).toBe(UNEXPECTED_MESSAGE);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { asFolderError, startupErrorText } from './startup-error';

describe('startup error screen (review 4b m5)', () => {
  it('names the schema version of a newer data folder', () => {
    const text = startupErrorText({
      code: 'unsupported_schema',
      message: 'x',
      details: { found: '3' },
    });
    expect(text.title).toBe('Maatwerk kan de gegevensmap niet openen');
    expect(text.advice).toContain('nieuwere versie van Maatwerk (schemaversie 3)');
  });

  it('says a folder from before 0.47 must be opened with 0.47 first (decision 201)', () => {
    const text = startupErrorText({ code: 'unsupported_folder', message: 'x', details: {} });
    expect(text.advice).toBe(
      'Deze gegevensmap is van een oudere Maatwerk-versie en wordt niet ondersteund. ' +
        'Open hem eerst met Maatwerk 0.47 om hem bij te werken.',
    );
  });

  it('explains a missing or broken key file (step 41b)', () => {
    const text = startupErrorText({ code: 'key_file', message: 'x', details: {} });
    expect(text.advice).toContain('sleutels.json');
    expect(text.advice).toContain('herstel de sleutel uit een kopie');
  });

  it('gives OneDrive advice for an I/O error and anything unknown', () => {
    for (const code of ['io', 'corrupt_json', 'unknown']) {
      const text = startupErrorText({ code, message: 'x', details: {} });
      expect(text.advice).toContain('OneDrive klaar is met synchroniseren');
    }
  });

  it('keeps the code and message of a rejected read', () => {
    const backend = Object.assign(new Error('cannot read'), { code: 'io', details: {} });
    expect(asFolderError(backend)).toEqual({ code: 'io', message: 'cannot read', details: {} });
    expect(asFolderError('boom')).toEqual({ code: 'unknown', message: 'boom', details: {} });
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { previewVersionsHtml, versionedName } from './header';

const ABC = [
  { id: 'o1', letter: 'A' },
  { id: 'o2', letter: 'B' },
  { id: 'o3', letter: 'C' },
];

describe('versionedName', () => {
  it('adds the letter, or leaves a lone name alone', () => {
    expect(versionedName('Krachten ontbinden', 'B')).toBe('Krachten ontbinden · Versie B');
    expect(versionedName('Krachten ontbinden', null)).toBe('Krachten ontbinden');
  });
});

describe('previewVersionsHtml (step 52 spec 4-5)', () => {
  it('a group: separator, a radio per letter with one Tab stop, then "+ Versie"', () => {
    const html = previewVersionsHtml({ list: ABC, add: true }, 'o2', 'Krachten');
    expect(html.startsWith('<span class="pv-sep"')).toBe(true);
    expect(html).toContain('role="radiogroup"');
    expect(
      [...html.matchAll(/role="radio" aria-checked="(\w+)" tabindex="(-?\d)"/g)].map((m) => [
        m[1],
        m[2],
      ]),
    ).toEqual([
      ['false', '-1'],
      ['true', '0'],
      ['false', '-1'],
    ]);
    expect(html).toContain('aria-label="Versie toevoegen aan Krachten · Versie B"');
    expect(html.indexOf('radiogroup')).toBeLessThan(html.indexOf('add-version'));
  });

  it('one version: no switch, only "+ Versie"', () => {
    const html = previewVersionsHtml({ list: [ABC[0]!], add: true }, 'o1', 'Krachten');
    expect(html).not.toContain('radiogroup');
    expect(html).toContain('data-preview="add-version"');
    const lone = previewVersionsHtml({ list: [], add: true }, 'o9', 'Los');
    expect(lone).toContain('aria-label="Versie toevoegen aan Los"');
  });

  it('after Versie Z: "+ Versie" disabled with the reason (review 52 n3)', () => {
    const html = previewVersionsHtml({ list: ABC, add: true, full: true }, 'o1', 'K');
    expect(html).toContain('disabled');
    expect(html).toContain('Versie Z bestaat al');
    expect(html).not.toContain('data-preview="add-version"');
  });

  it('a read-only session with one version: nothing, not even the separator', () => {
    expect(previewVersionsHtml({ list: [ABC[0]!], add: false }, 'o1', 'K')).toBe('');
    const html = previewVersionsHtml({ list: ABC, add: false }, 'o1', 'K');
    expect(html).toContain('radiogroup');
    expect(html).not.toContain('add-version');
  });

  it('escapes the letters and ids', () => {
    const html = previewVersionsHtml(
      {
        list: [
          { id: 'a"b', letter: 'A' },
          { id: 'c', letter: '<' },
        ],
        add: false,
      },
      'c',
      'x',
    );
    expect(html).toContain('data-version="a&quot;b"');
    expect(html).toContain('&lt;');
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import type { OpdrachtKoppeling } from '../../domain/opdracht-onderwerpen';
import type { Observatie } from '../../domain/types';
import {
  compareOpdrachten,
  fitOf,
  opdCardHtml,
  opdMetaLine,
  trayTitle,
  type OpdFields,
  type StackInfo,
} from './card';

describe('opdMetaLine', () => {
  it('joins schoolsoort and vakken, leaving out what is missing', () => {
    expect(opdMetaLine({ id: 'a', schoolsoort: ['Havo', 'Vwo'], vakken: ['nat'] })).toMatch(
      /^Havo, Vwo · \S/,
    );
    expect(opdMetaLine({ id: 'a', schoolsoort: ['Havo'] })).toBe('Havo');
    expect(opdMetaLine({ id: 'a' })).toBe('');
  });
});

describe('compareOpdrachten', () => {
  it('lowest jaarlaag first, none last, then the name', () => {
    const list: OpdFields[] = [
      { id: '1', naam: 'Zon', jaarlagen: [3] },
      { id: '2', naam: 'Geen' },
      { id: '3', naam: 'Maan', jaarlagen: [5, 2] },
      { id: '4', naam: 'Aarde', jaarlagen: [3, 4] },
      { id: '5', naam: 'Ander' },
    ];
    expect([...list].sort(compareOpdrachten).map((o) => o.id)).toEqual(['3', '4', '1', '5', '2']);
  });
});

describe('opdCardHtml', () => {
  it('shows name, description, meta, jaarlagen and the linked observatie icons', () => {
    const obs = new Map<string, Observatie>([
      ['a', { id: 'a', naam: 'Rekenfout', icon: '🧮' }],
      ['b', { id: 'b', naam: 'Eenheid', icon: '📏' }],
    ]);
    const html = opdCardHtml(
      {
        id: 'op-1',
        naam: 'Machten',
        beschrijving: 'Oefenen.',
        schoolsoort: ['Havo'],
        jaarlagen: ['2'],
        observaties: ['b', 'gone', 'a'],
      },
      { obs },
    );
    expect(html).toMatch(/data-action="preview" data-id="op-1" title="Machten"[^>]*>Machten</);
    expect(html).toContain('<div class="icard-desc">Oefenen.</div>');
    expect(html).toContain('<div class="icard-meta">Havo</div>');
    expect([...html.matchAll(/icard-jl--on">(\d)/g)].map((m) => m[1])).toEqual(['2']);
    expect([...html.matchAll(/<span title="([^"]*)">/g)].map((m) => m[1])).toEqual([
      'Eenheid',
      'Rekenfout',
    ]);
  });

  // M3 decision 89: fit-vakken.ts shortens the line; the card starts with all of it.
  it('names every vak, and gives their names to the fit of the line', () => {
    const o = { id: 'op-1', schoolsoort: ['Havo'], vakken: ['a"<b>', 'c'] };
    const tmp = document.createElement('div');
    tmp.innerHTML = opdCardHtml(o, { obs: new Map() });
    const line = tmp.querySelector<HTMLElement>('.icard-meta')!;
    expect(line.textContent).toBe('Havo · a"<b>, c');
    expect(line.dataset.soorten).toBe('Havo');
    expect(JSON.parse(line.dataset.vakken!)).toEqual(['a"<b>', 'c']);
    expect(opdCardHtml({ ...o, vakken: ['c'] }, { obs: new Map() })).not.toContain('data-vakken');
  });

  it('one chip per onderwerp: whole, own, archived, of another sectie; none without', () => {
    const k = (naam: string, over: Partial<OpdrachtKoppeling> = {}): OpdrachtKoppeling => ({
      sleutel: naam,
      ids: [naam],
      code: 'C1',
      naam,
      eigen: false,
      soort: 'onderwerp',
      archief: false,
      onbekend: false,
      elders: false,
      ...over,
    });
    const onderwerpen = () => [
      k('Kracht <b>'),
      k('Beweging', { soort: 'subdomein' }),
      k('Practicum', { code: '', eigen: true, soort: 'domein' }),
      k('Oud', { archief: true }),
      k('Cel', { code: '', elders: true }),
    ];
    const tmp = document.createElement('div');
    tmp.innerHTML = opdCardHtml({ id: 'op-1' }, { obs: new Map(), onderwerpen });
    expect(
      [...tmp.querySelectorAll<HTMLElement>('li')].map((x) => [
        x.textContent,
        x.title,
        x.className,
      ]),
    ).toEqual([
      ['C1 Kracht <b>', 'C1 Kracht <b>', 'q-chip'],
      ['heel C1 Beweging', 'heel subdomein C1 Beweging', 'q-chip'],
      ['Practicum', 'heel domein Practicum', 'q-chip q-chip--eigen'],
      ['C1 Oud', 'C1 Oud (verwijderd uit de lijst)', 'q-chip q-chip--oud'],
      ['Cel', 'Cel (van een andere sectie)', 'q-chip q-chip--vast'],
    ]);
    const zonder = opdCardHtml({ id: 'op-1' }, { obs: new Map(), onderwerpen: () => [] });
    expect(zonder).not.toContain('icard-ow');
  });

  // Review 34 m6: names, descriptions and icons with < and " stay text.
  it('escapes the name, the description and the observatie names and icons', () => {
    const obs = new Map<string, Observatie>([['a', { id: 'a', naam: 'Fout "x"', icon: '<i>' }]]);
    const html = opdCardHtml(
      { id: 'op-1', naam: '<b>Machten "2"</b>', beschrijving: '<img src=x>', observaties: ['a'] },
      { obs },
    );
    expect(html).not.toMatch(/<(b|img|i)[ >]/);
    expect(html).toContain('title="&lt;b&gt;Machten &quot;2&quot;&lt;/b&gt;"');
    expect(html).toContain('<div class="icard-desc">&lt;img src=x&gt;</div>');
    expect(html).toContain('<span title="Fout &quot;x&quot;">&lt;i&gt;</span>');
  });
});

describe('filter marks of a group (step 52, spec 8)', () => {
  const info: StackInfo = {
    group: 'a',
    n: 3,
    matching: 1,
    trayId: 't',
    ids: ['a', 'b', 'c'],
    matchingIds: new Set(['b']),
  };

  it('marks a version only when not all versions match', () => {
    expect(fitOf(info, 'b')).toBe(true);
    expect(fitOf(info, 'a')).toBe(false);
    expect(fitOf({ ...info, matching: 3 }, 'a')).toBeNull();
  });

  it('names the count in the tray title', () => {
    expect(trayTitle('Vallen', info)).toBe(
      'Versies van Vallen · 1 van 3 versies voldoet aan filters',
    );
    expect(trayTitle('Vallen', { n: 3, matching: 3 })).toBe('Versies van Vallen');
  });

  it('puts the chip in the card, never colour alone', () => {
    const html = opdCardHtml({ id: 'a', naam: 'Vallen' }, { obs: new Map() }, undefined, false);
    expect(html).toContain('vfit--no');
    expect(html).toContain('Past niet bij de filters');
    expect(opdCardHtml({ id: 'a', naam: 'Vallen' }, { obs: new Map() })).not.toContain('vfit');
  });
});

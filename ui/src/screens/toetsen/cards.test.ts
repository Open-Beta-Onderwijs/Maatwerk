// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsen grid (review 33 m4): periode labels, dividers, trays and stacks per row.

import { describe, expect, it } from 'vitest';
import type { Exam } from '../../domain/types';
import { COLUMNS, gridHtml } from './cards';

const exam = (id: string, periode?: number): Exam =>
  ({ id, name: id, subject: 'nat', periode, questions: [] }) as unknown as Exam;

/** The grid's top-level parts in order: `cell:<col>[:stack id][:label]`, `divider`, `tray:<ids>`. */
function parts(html: string): string[] {
  const out: string[] = [];
  const re =
    /<div class="tgrid-cell( tgrid-cell--stack)?" data-col="(\d)"(?: data-stack="([^"]+)")?|<div class="tgrid-divider"|<div class="tgrid-per">([^<]*)<|<div class="ttray" id="[^"]+" data-stacks="([^"]+)"/g;
  for (const m of html.matchAll(re)) {
    if (m[2] !== undefined) out.push(`cell:${m[2]}${m[3] ? `:${m[3]}` : ''}`);
    else if (m[0].includes('tgrid-divider')) out.push('divider');
    else if (m[5] !== undefined) out.push(`tray:${m[5]}`);
    else if (m[4]) out[out.length - 1] += `:${m[4]}`;
  }
  return out;
}

describe('gridHtml', () => {
  it('has three columns', () => expect(COLUMNS).toBe(3));

  it('two columns beside the filter sidebar: rows and trays of two (review 50 M1)', () => {
    const exams = [exam('a', 1), exam('b', 1), exam('c', 1)];
    const html = gridHtml(exams, () => [], 2);
    const cells = html.split('<div class="tgrid-cell').slice(1);
    expect(cells.map((c) => /data-col="(\d)"/.exec(c)?.[1])).toEqual(['0', '1', '0']);
  });

  it('labels the first card of each periode, with a divider only off column 0', () => {
    const exams = [exam('a', 1), exam('b', 1), exam('c', 2), exam('d', 2), exam('e')];
    const html = gridHtml(exams, () => []);
    const cells = html.split('<div class="tgrid-cell').slice(1);
    expect(cells.map((c) => /data-col="(\d)"/.exec(c)?.[1])).toEqual(['0', '1', '2', '0', '1']);
    expect(cells.map((c) => /<div class="tgrid-per">([^<]*)</.exec(c)?.[1])).toEqual([
      'Periode 1',
      '',
      'Periode 2',
      '',
      'Zonder periode',
    ]);
    expect(cells.map((c) => c.includes('tgrid-divider'))).toEqual([
      false,
      false,
      true,
      false,
      true,
    ]);
    expect(html).not.toContain('class="ttray"');
  });

  it('puts one tray after each row with a stack, naming every stack of the row', () => {
    const exams = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => exam(id, 1));
    const resits: Record<string, Exam[]> = {
      a: [exam('a-h1', 1)],
      c: [exam('c-h1', 1), exam('c-h2', 1)],
      g: [exam('g-h1', 1), exam('g-h2', 1), exam('g-h3', 1), exam('g-h4', 1)],
    };
    const html = gridHtml(exams, (e) => resits[e.id] ?? []);
    expect(parts(html)).toEqual([
      'cell:0:a:Periode 1',
      'cell:1',
      'cell:2:c',
      'tray:a c',
      'cell:0',
      'cell:1',
      'cell:2',
      // The last row has one card: its tray still follows it.
      'cell:0:g',
      'tray:g',
    ]);
    // Each stack's toggle points at its row's tray (named after the row's first stack).
    expect(html).toContain('data-examid="c" aria-expanded="false" aria-controls="ttray-a"');
    expect(html).toContain('data-examid="g" aria-expanded="false" aria-controls="ttray-g"');
    // The tray holds every attempt in order, the original first; data-n counts them.
    const tray = html.slice(html.indexOf('id="ttray-g"'));
    expect([...tray.matchAll(/data-stack-of="g" data-k="(\d)"/g)].map((m) => m[1])).toEqual([
      '0',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(html).toContain('data-stack="g" data-n="5"');
    expect(html).toContain('5 pogingen');
  });
});

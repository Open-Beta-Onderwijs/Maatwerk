// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The drawn RTTI-verloop: the dashed lines leave the percentages free.

import { expect, it } from 'vitest';
import type { Exam } from '../domain/types';
import { cutLine, rttiLineHtml, rttiLineModel } from './rtti-line';

it.each([
  ['a few toetsen', 4, 1000, 4],
  ['many toetsen', 18, 1100, 4],
  ['many toetsen in a small window', 14, 800, 2],
])('draws no line through a percentage: %s (M5 decision 200)', (_, n, width, whole) => {
  const points = Array.from({ length: n }, (__, i) => ({
    exam: { id: `t${i}`, volgnummer: 301 + i, questions: [] } as unknown as Exam,
    pcts: [79, 75 + ((i * 7) % 9), 50, 30 + ((i * 13) % 30)],
  }));
  const m = rttiLineModel(points, width, 250);
  const html = rttiLineHtml(m, 'verloop');
  // From the picture itself: points on every line against the text of every percentage.
  const svg = new DOMParser().parseFromString(html, 'text/html');
  const texts = [...svg.querySelectorAll('.ov-rline__value')].map((t) => {
    const [x, y] = [Number(t.getAttribute('x')), Number(t.getAttribute('y'))];
    const letter = { R: 11, I: 7 }[t.textContent!.charAt(0)] ?? 16;
    return { x0: x, x1: x + letter + 22, y0: y - 8, y1: y };
  });
  expect(texts).toHaveLength(4 * n);
  const ends = [...svg.querySelectorAll('[stroke-dasharray]')].flatMap((line) =>
    (line.getAttribute('d') ?? '')
      .split('M')
      .filter(Boolean)
      .map((piece) => piece.split('L').map((p) => p.split(',').map(Number))),
  );
  // Still a line between every two toetsen, in every category. From about 54 px apart: closer than
  // that "T1 75%" takes the whole room between two dots (M6 decision 97), and only R and I have one.
  expect(ends.length).toBeGreaterThanOrEqual(whole * (n - 1));
  const through = ends.filter(([a, b]) =>
    Array.from({ length: 101 }, (__, k) => k / 100).some((k) => {
      const x = a![0]! + k * (b![0]! - a![0]!);
      const y = a![1]! + k * (b![1]! - a![1]!);
      return texts.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1);
    }),
  );
  expect(through).toEqual([]);
});

it('goes on behind a label, and leaves out a speck between two', () => {
  const box = (x0: number, x1: number) => ({ x0, x1, y0: -5, y1: 5 });
  expect(cutLine([0, 0], [100, 0], [box(10, 40), box(30, 60), box(61, 80)])).toEqual([
    [
      [0, 0],
      [10, 0],
    ],
    [
      [80, 0],
      [100, 0],
    ],
  ]);
  // Past the corner of a box: whole.
  expect(cutLine([0, 0], [100, 100], [{ x0: 60, x1: 90, y0: 10, y1: 50 }])).toHaveLength(1);
});

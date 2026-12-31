// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The tooltip of an overwritten grade (review M5.12 m1 to m3).

import { afterEach, expect, it } from 'vitest';
import type { GridData } from '../../domain/scoregrid';
import type { Exam } from '../../domain/types';
import { installGradeTips } from '../../overview/tooltip';
import { gridColumns, gridLayout, overriddenTip } from './cells';

const exam = {
  id: 'e',
  questions: [{ id: 'a', section: 1, number: 'a', max_points: 4, rtti: 'R' }],
} as unknown as Exam;

/** The Cijfer cell of one student, in a grid of its own. */
function gradeCell(info: NonNullable<GridData['gradeInfo']>[number]) {
  const rows = [['211467'], ['__avg__'], ['__std__']];
  const data = rows.map((r) => [...r, ...Array<string>(10).fill('')]) as unknown as GridData;
  data.gradeInfo = { 0: info };
  const layout = gridLayout(exam, 0, data);
  const column = gridColumns({
    exam,
    obs: [],
    data,
    layout,
    rowStatus: [],
    decorate: () => undefined,
  })[layout.gradeCol]!;
  const td = document.createElement('td');
  document.body.appendChild(td);
  const draw = () => column.render(td, 0, layout.gradeCol, '6,0');
  draw();
  return { td, data, draw };
}

const calculated = { calculatedGrade: 5.3, overridden: false, stale: false, berekend: null };
const overwritten = { ...calculated, overridden: true, berekend: 5.3 };

let remove = () => {};
afterEach(() => {
  remove();
  document.body.innerHTML = '';
});

it('says the calculated grade to a screen reader, and stops when it is restored (m1)', () => {
  const { td, data, draw } = gradeCell({ ...overwritten, stale: true, berekend: 4.9 });
  expect(td.getAttribute('aria-description')).toContain('Berekend cijfer: 5,3');
  expect(td.getAttribute('aria-description')).toContain('(was 4,9)');
  data.gradeInfo![0] = calculated;
  draw();
  expect(td.hasAttribute('aria-description')).toBe(false);
  expect(overriddenTip(td)).toBeNull();
});

it('belongs to the cell, for a student in two groups of one toets (m3)', () => {
  const first = gradeCell(calculated);
  const second = gradeCell(overwritten);
  expect(overriddenTip(first.td)).toBeNull();
  expect(overriddenTip(second.td)?.sub).toBe('Berekend cijfer: 5,3');
});

it('keeps the tooltip of a cell chosen with the keys while the grid scrolls under a still pointer', () => {
  const { td } = gradeCell(overwritten);
  const tips = installGradeTips(document.body, (_, cell) => overriddenTip(cell));
  remove = tips;
  const tip = document.querySelector<HTMLElement>('.ov-tip')!;
  const mouse = (type: string, x: number) =>
    td.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 5 }));
  mouse('mousemove', 5);
  tips.point(td);
  expect(tip.hidden).toBe(false);
  // The browser sends these when a cell scrolls away from under the pointer.
  document.body.appendChild(document.createElement('div')).dispatchEvent(new Event('scroll'));
  mouse('mouseout', 5);
  expect(tip.hidden).toBe(false);
  // The pointer really moves.
  mouse('mouseout', 9);
  expect(tip.hidden).toBe(true);
  tips.point(td);
  tips.point(gradeCell(calculated).td);
  expect(tip.hidden).toBe(true);
});

it('follows a cell that is drawn again under the pointer (m2)', async () => {
  const { td, data, draw } = gradeCell(overwritten);
  remove = installGradeTips(document.body, (_, cell) => overriddenTip(cell));
  const tip = document.querySelector<HTMLElement>('.ov-tip')!;
  td.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  expect(tip.hidden).toBe(false);

  data.gradeInfo![0] = { ...overwritten, calculatedGrade: 7.1 };
  draw();
  await Promise.resolve();
  expect(tip.textContent).toContain('Berekend cijfer: 7,1');

  data.gradeInfo![0] = calculated;
  draw();
  await Promise.resolve();
  expect(tip.hidden).toBe(true);
});

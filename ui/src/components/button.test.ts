// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

import { runSave, setSaveReporter } from './button';

const reported: unknown[] = [];
setSaveReporter((e) => reported.push(e));

function button(): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.innerHTML = '<svg></svg>Opslaan';
  document.body.appendChild(btn);
  return btn;
}

describe('runSave (review 1.0 M9)', () => {
  it('a second click while the first save runs saves nothing', async () => {
    const btn = button();
    let finish: () => void = () => {};
    const action = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const first = runSave(btn, action);
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(await runSave(btn, action)).toBe(false);
    finish();
    expect(await first).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
    expect(btn.disabled).toBe(false);
    expect(btn.innerHTML).toBe('<svg></svg>Opslaan');
  });

  it('a refusal restores the form, is reported once and frees the button', async () => {
    reported.length = 0;
    const btn = button();
    const refusal = Object.assign(new Error('conflict'), { code: 'conflict' });
    const order: string[] = [];
    const ok = await runSave(
      btn,
      () => {
        order.push('save');
        return Promise.reject(refusal);
      },
      { onRefused: (e) => order.push(e === refusal ? 'restore' : 'other') },
    );
    expect(ok).toBe(false);
    expect(order).toEqual(['save', 'restore']);
    expect(reported).toEqual([refusal]);
    expect(btn.disabled).toBe(false);
  });

  it('`report` replaces the toast', async () => {
    reported.length = 0;
    const report = vi.fn();
    await runSave(button(), () => Promise.reject(new Error('x')), { report });
    expect(report).toHaveBeenCalledTimes(1);
    expect(reported).toEqual([]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { mirrorPressed } from './pressed';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('mirrorPressed (review 20 m5)', () => {
  it('mirrors the selected class to aria-pressed, now and later', async () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <label>Jaarlaag</label>
      <div class="btn-toggle-group">
        <button class="tog-btn jl-btn selected">1</button>
        <button class="tog-btn jl-btn">2</button>
      </div>
      <button class="btn">Opslaan</button>`;
    document.body.append(root);
    const stop = mirrorPressed(root);
    const [one, two] = root.querySelectorAll('.jl-btn');
    expect(one!.getAttribute('aria-pressed')).toBe('true');
    expect(two!.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('.btn')!.hasAttribute('aria-pressed')).toBe(false);
    const group = root.querySelector('.btn-toggle-group')!;
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Jaarlaag');

    one!.classList.remove('selected');
    two!.classList.add('selected');
    await tick();
    expect(one!.getAttribute('aria-pressed')).toBe('false');
    expect(two!.getAttribute('aria-pressed')).toBe('true');

    // A question row added later.
    root.insertAdjacentHTML(
      'beforeend',
      '<div class="sec-btn-group"><button class="sec-btn selected">A</button></div>',
    );
    await tick();
    expect(root.querySelector('.sec-btn')!.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('.sec-btn-group')!.getAttribute('role')).toBe('group');

    stop();
    two!.classList.remove('selected');
    await tick();
    expect(two!.getAttribute('aria-pressed')).toBe('true');
    root.remove();
  });
});

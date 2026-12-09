// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The login's band mode and scroll track (review 49 m4). jsdom has no layout: the sizes are
// stubbed per element.

import { beforeEach, describe, expect, it } from 'vitest';
import { wireLoginScroll } from './scroll';

let panel: HTMLElement;
let scroll: HTMLElement;
let track: HTMLElement;
let thumb: HTMLElement;

function size(el: HTMLElement, props: Record<string, number>): void {
  for (const [k, v] of Object.entries(props))
    Object.defineProperty(el, k, { configurable: true, writable: true, value: v });
}

beforeEach(() => {
  document.body.innerHTML = `<div class="login-users">
    <div class="login-scroll"><div class="login-row"></div></div>
    <div class="login-row login-row--second" style="margin-top: 24px"></div>
    <div class="login-track" hidden><div class="login-thumb"></div></div>
  </div>`;
  panel = document.querySelector('.login-users')!;
  scroll = panel.querySelector('.login-scroll')!;
  track = panel.querySelector('.login-track')!;
  thumb = panel.querySelector('.login-thumb')!;
  size(panel.querySelector('.login-scroll > .login-row')!, { offsetHeight: 300 });
  size(panel.querySelector('.login-row--second')!, { offsetHeight: 100 });
});

describe('login scroll', () => {
  it('everything fits (the gap counted): no band, no track', () => {
    size(panel, { clientHeight: 424 }); // 300 + 24 + 100
    size(scroll, { clientHeight: 300, scrollHeight: 300, offsetTop: 0, scrollTop: 0 });
    wireLoginScroll(panel).update();
    expect(panel.classList.contains('login-users--band')).toBe(false);
    expect(track.hidden).toBe(true);
    expect(scroll.classList.contains('is-more')).toBe(false);
  });

  it('one pixel short: band mode, the track beside the scroll area, the thumb sized and placed', () => {
    size(panel, { clientHeight: 423 });
    size(scroll, { clientHeight: 200, scrollHeight: 800, offsetTop: 40, scrollTop: 0 });
    const s = wireLoginScroll(panel);
    s.update();
    expect(panel.classList.contains('login-users--band')).toBe(true);
    expect(track.hidden).toBe(false);
    expect(track.style.top).toBe('40px');
    expect(track.style.height).toBe('200px');
    // Thumb = view² / content = 200 * 200 / 800 = 50; at the top: 0; more below.
    expect(thumb.style.height).toBe('50px');
    expect(thumb.style.transform).toBe('translateY(0px)');
    expect(scroll.classList.contains('is-more')).toBe(true);

    // Halfway (300 of 600): (200 - 50) * 300 / 600 = 75.
    scroll.scrollTop = 300;
    scroll.dispatchEvent(new Event('scroll'));
    expect(thumb.style.transform).toBe('translateY(75px)');
    expect(scroll.classList.contains('is-more')).toBe(true);
    // At the end: the thumb at the bottom, no fade.
    scroll.scrollTop = 600;
    scroll.dispatchEvent(new Event('scroll'));
    expect(thumb.style.transform).toBe('translateY(150px)');
    expect(scroll.classList.contains('is-more')).toBe(false);
  });

  it('a very long list keeps the thumb at least 28 px', () => {
    size(panel, { clientHeight: 200 });
    size(scroll, { clientHeight: 100, scrollHeight: 2000, offsetTop: 0, scrollTop: 0 });
    wireLoginScroll(panel).update();
    expect(thumb.style.height).toBe('28px'); // 100 * 100 / 2000 = 5
  });

  it('band mode while nothing overflows inside the scroll area: no track', () => {
    size(panel, { clientHeight: 100 });
    size(scroll, { clientHeight: 300, scrollHeight: 300, offsetTop: 0, scrollTop: 0 });
    wireLoginScroll(panel).update();
    expect(panel.classList.contains('login-users--band')).toBe(true);
    expect(track.hidden).toBe(true);
  });
});

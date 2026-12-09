// SPDX-License-Identifier: AGPL-3.0-or-later

// Many teachers on the login (step 49 design 2.4, board 75). When the lines do not fit the
// panel, the second line (roles, Gast, Beheer) becomes a band pinned at the bottom
// (`.login-users--band`) and the Docenten scroll above it, with a thin track of our own (the
// native scrollbar is hidden) and a fade while there is more below. When everything fits, the
// panel does not scroll. The layout itself is CSS (a flex column); this decides the mode and
// draws the track.

const MIN_THUMB = 28;

export interface LoginScroll {
  /** Re-measure after the panel's content changed. */
  update(): void;
}

export function wireLoginScroll(panel: HTMLElement): LoginScroll {
  const parts = () => ({
    scroll: panel.querySelector<HTMLElement>('.login-scroll'),
    row: panel.querySelector<HTMLElement>('.login-scroll > .login-row'),
    second: panel.querySelector<HTMLElement>('.login-row--second'),
    track: panel.querySelector<HTMLElement>('.login-track'),
    thumb: panel.querySelector<HTMLElement>('.login-thumb'),
  });

  function drawTrack(): void {
    const { scroll, track, thumb } = parts();
    if (!scroll || !track || !thumb) return;
    const view = scroll.clientHeight;
    const content = scroll.scrollHeight;
    const max = Math.max(0, content - view);
    // Only the band mode scrolls (`overflow: visible` otherwise, so the entry animation's
    // transforms never show a track).
    const scrolls = panel.classList.contains('login-users--band') && max > 0;
    track.hidden = !scrolls;
    scroll.classList.toggle('is-more', scrolls && scroll.scrollTop < max - 1);
    if (track.hidden) return;
    const th = Math.max(MIN_THUMB, Math.round((view * view) / Math.max(content, 1)));
    const top = max ? Math.round(((view - th) * Math.min(scroll.scrollTop, max)) / max) : 0;
    track.style.top = `${scroll.offsetTop}px`;
    track.style.height = `${view}px`;
    thumb.style.height = `${th}px`;
    thumb.style.transform = `translateY(${top}px)`;
  }

  function update(): void {
    const { row, second } = parts();
    // The band's own padding is not part of the natural height: measure without it. Layout
    // boxes (offsetHeight), not scrollHeight: the entry animation's transforms would count as
    // overflow.
    panel.classList.remove('login-users--band');
    // The gap is the second line's own margin (review 49 n3: was a copy of the CSS value).
    const gap = second ? parseFloat(getComputedStyle(second).marginTop) || 0 : 0;
    const need = (row?.offsetHeight ?? 0) + (second ? gap + second.offsetHeight : 0);
    const fits = need <= panel.clientHeight;
    panel.classList.toggle('login-users--band', !fits);
    drawTrack();
  }

  panel.addEventListener('scroll', drawTrack, { capture: true, passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => update()).observe(panel);
  return { update };
}

// SPDX-License-Identifier: AGPL-3.0-or-later

// Where the toasts stand: in the lower right corner, or above the bar with the buttons when that
// reaches into the corner: the footer of the window on top, or the save bar of Instellingen (step
// M6.1). An error toast stays until it is closed, so it may never lie over Opslaan.

/** From the edge of the window (as `#toast-container` in style.css), and from the bar. */
const CORNER = 24;
const GAP = 8;

type Rect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/**
 * The distance of the toasts from the bottom of a window `vh` high: `toasts` as they stand now (only
 * their width and height count), `bar` the buttons to stay clear of. Pure.
 */
export function toastBottom(toasts: Rect, bar: Rect | null, vh: number): number {
  if (!bar) return CORNER;
  const beside = bar.right + GAP <= toasts.left || bar.left - GAP >= toasts.right;
  const top = vh - CORNER - (toasts.bottom - toasts.top);
  const above = bar.bottom + GAP <= top;
  const under = bar.top - GAP >= vh - CORNER;
  return beside || above || under ? CORNER : Math.round(vh - bar.top + GAP);
}

/** The bar with the buttons that the teacher can use now, if there is one. */
function shownBar(): Rect | null {
  const windows = document.querySelectorAll('.dlg-backdrop');
  const bar = windows.length
    ? windows[windows.length - 1]!.querySelector('.dlg-footer')
    : document.querySelector('.settings-savebar:not([hidden])');
  const rect = bar?.getBoundingClientRect();
  return rect?.height ? rect : null; // no height: hidden, or on a tab that does not show
}

/** Keeps the toasts of `host` clear of the buttons for as long as there are any. */
export function keepToastsClear(host: HTMLElement): void {
  if (placing.has(host)) return;
  placing.add(host);
  let frame = 0;
  // Only a real change: writing the style wakes the observer below.
  const set = (name: string, value: string) => {
    if (host.style.getPropertyValue(name) !== value) host.style.setProperty(name, value);
  };
  const place = () => {
    frame = 0;
    if (!host.childElementCount) {
      stop();
      return;
    }
    const vh = window.innerHeight;
    const bottom = toastBottom(host.getBoundingClientRect(), shownBar(), vh);
    set('bottom', `${bottom}px`);
    // More toasts than fit above the bar: they scroll.
    const room = Math.max(0, vh - bottom - GAP);
    const tooMany = host.scrollHeight > room;
    set('max-height', tooMany ? `${room}px` : '');
    set('overflow-y', tooMany ? 'auto' : '');
  };
  const later = () => {
    frame ||= requestAnimationFrame(place);
  };
  // A window opens, closes or grows, the save bar appears, the page scrolls.
  const watch = new MutationObserver(later);
  const events = ['scroll', 'transitionend', 'animationend'];
  const stop = () => {
    watch.disconnect();
    window.removeEventListener('resize', later);
    for (const name of events) document.removeEventListener(name, later, true);
    placing.delete(host);
  };
  watch.observe(document.body, {
    childList: true,
    subtree: true,
    attributeFilter: ['hidden', 'class', 'style'],
  });
  window.addEventListener('resize', later);
  for (const name of events) document.addEventListener(name, later, true);
  place();
}

const placing = new WeakSet<HTMLElement>();

// SPDX-License-Identifier: AGPL-3.0-or-later

// Keyboard on the login's user panel (step 49 design 4, board 78). One Tab stop per line
// (roving tabindex, user 2026-12-06): the tile that last had the focus in a `[data-line]` keeps
// tabindex 0, the others -1. Within a line: ← → previous/next (no wrap to another line), ↑ ↓ one
// row up or down in a wrapped line, Home/End, and a letter moves to the next tile whose first
// name starts with it.

const TILE = '.login-user';

function tilesOf(line: Element): HTMLElement[] {
  return [...line.querySelectorAll<HTMLElement>(TILE)];
}

/** The tile in the row above (`dir` -1) or below (+1) whose centre is nearest `from`'s. */
function verticalNeighbour(tiles: HTMLElement[], from: HTMLElement, dir: 1 | -1): HTMLElement {
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const rows = tiles
    .map((t) => ({ t, r: t.getBoundingClientRect() }))
    .filter(({ r }) => (dir > 0 ? r.top > box.top + 1 : r.top < box.top - 1));
  if (!rows.length) return from;
  const rowTop =
    dir > 0 ? Math.min(...rows.map(({ r }) => r.top)) : Math.max(...rows.map(({ r }) => r.top));
  const row = rows.filter(({ r }) => Math.abs(r.top - rowTop) <= 1);
  row.sort(
    (a, b) => Math.abs(a.r.left + a.r.width / 2 - x) - Math.abs(b.r.left + b.r.width / 2 - x),
  );
  return row[0]!.t;
}

/** The first name shown on a tile, for the letter jump. */
function firstName(tile: HTMLElement): string {
  return tile.querySelector('.badge-name')?.textContent?.trim() ?? '';
}

function nextByLetter(tiles: HTMLElement[], from: HTMLElement, letter: string): HTMLElement {
  const start = tiles.indexOf(from);
  const want = letter.normalize('NFD').charAt(0).toLocaleLowerCase('nl'); // é finds Émile
  for (let k = 1; k <= tiles.length; k++) {
    const t = tiles[(start + k) % tiles.length]!;
    const first = firstName(t).normalize('NFD').charAt(0).toLocaleLowerCase('nl');
    if (first === want) return t;
  }
  return from;
}

/** Makes `tile` its line's Tab stop. */
function makeStop(tile: HTMLElement): void {
  const line = tile.closest('[data-line]');
  if (!line) return;
  for (const t of tilesOf(line)) t.setAttribute('tabindex', t === tile ? '0' : '-1');
}

export function wireLoginKeys(panel: HTMLElement): void {
  panel.addEventListener('focusin', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>(TILE);
    if (tile) makeStop(tile);
  });
  panel.addEventListener('keydown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>(TILE);
    const line = tile?.closest('[data-line]');
    if (!tile || !line || e.ctrlKey || e.metaKey || e.altKey) return;
    const tiles = tilesOf(line);
    const i = tiles.indexOf(tile);
    let to: HTMLElement | undefined;
    switch (e.key) {
      case 'ArrowLeft':
        to = tiles[Math.max(0, i - 1)];
        break;
      case 'ArrowRight':
        to = tiles[Math.min(tiles.length - 1, i + 1)];
        break;
      case 'ArrowUp':
        to = verticalNeighbour(tiles, tile, -1);
        break;
      case 'ArrowDown':
        to = verticalNeighbour(tiles, tile, 1);
        break;
      case 'Home':
        to = tiles[0];
        break;
      case 'End':
        to = tiles[tiles.length - 1];
        break;
      default:
        if (e.key.length === 1 && /\p{L}/u.test(e.key)) to = nextByLetter(tiles, tile, e.key);
    }
    if (!to) return;
    e.preventDefault();
    if (to !== tile) to.focus();
    // The scroll area follows (design 4); the band is outside it, so "nearest" is enough.
    to.scrollIntoView?.({ block: 'nearest' });
  });
}

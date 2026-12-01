// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { inMathAt } from './typst-language';

/** inMathAt at the `|` in `marked` (the bar itself is removed). */
function at(marked: string): boolean {
  const pos = marked.indexOf('|');
  return inMathAt(marked.slice(0, pos) + marked.slice(pos + 1), pos);
}

describe('inMathAt', () => {
  it('follows $…$', () => {
    expect(at('tekst |')).toBe(false);
    expect(at('$x|$')).toBe(true);
    expect(at('$|x$')).toBe(true);
    expect(at('|$x$')).toBe(false);
    expect(at('$x$|')).toBe(false);
    expect(at('$a$ en $b + |')).toBe(true);
  });

  it('spans lines', () => {
    expect(at('$ x =\n  y |\n$')).toBe(true);
    expect(at('$x$\n|')).toBe(false);
  });

  it('ignores an escaped dollar', () => {
    expect(at('kost \\$5, dus |')).toBe(false);
    expect(at('$x + \\$ + |y$')).toBe(true);
  });

  it('ignores dollars in comments, strings and raw text', () => {
    expect(at('// kost $5\n|')).toBe(false);
    expect(at('/* $ */ |')).toBe(false);
    expect(at('/* een\n $ \n*/ |')).toBe(false);
    expect(at('#text("$") |')).toBe(false);
    expect(at('`$` |')).toBe(false);
  });

  it('is false at the start and past the end', () => {
    expect(inMathAt('', 0)).toBe(false);
    expect(inMathAt('$x', 10)).toBe(true);
  });
});

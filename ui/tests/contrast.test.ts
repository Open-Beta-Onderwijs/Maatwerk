// SPDX-License-Identifier: AGPL-3.0-or-later

// Text contrast of the design tokens (design spec section 6: at least 4.5:1 in both themes),
// computed from styles/tokens.css itself, so a changed shade is checked.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENTS } from '../src/domain/look';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

type Tokens = Record<string, string>;

/** The hex tokens of every rule whose selector list holds `selector`. */
function tokensOf(selector: string): Tokens {
  const out: Tokens = {};
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors!.split(',').some((s) => s.trim() === selector)) continue;
    for (const [, name, value] of body!.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi))
      out[name!] = value!;
  }
  return out;
}

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi! + 0.05) / (lo! + 0.05);
}

const THEMES = { light: tokensOf(':root'), dark: tokensOf("html[data-theme='dark']") } as const;

/** Every shade under 4.5:1, as "name on --bg: 4.25"; empty when all pass. */
function failing(theme: keyof typeof THEMES, shades: Record<string, string>): string[] {
  return Object.entries(shades).flatMap(([name, shade]) =>
    ['--surface', '--bg']
      .map((on) => ({ on, ratio: contrast(shade, THEMES[theme][on]!) }))
      .filter(({ ratio }) => ratio < 4.5)
      .map(({ on, ratio }) => `${name} on ${on}: ${ratio.toFixed(2)}`),
  );
}

describe('text shades pass 4.5:1 on --surface and --bg', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`accents, ${theme} (review 1.0 m70)`, () => {
      const shades = Object.fromEntries(
        ACCENTS.map((a) => [a, tokensOf(`html[data-accent='${a}']`)[`--accent-text-${theme}`]!]),
      );
      expect(Object.keys(shades)).toHaveLength(21);
      expect(failing(theme, shades)).toEqual([]);
    });
  }
});
